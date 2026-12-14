import { Hono } from 'hono'
import { filmInfoFor, infoCache } from '../felles/filminfo'
import { cleanGenres } from '../felles/sjangre'
import { actAs } from '../felles/tilgang'
import type { Bindings } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Rette sjangre på en film (punkt 245) ----------
// Alle innloggede kan rette, og rettelsen gjelder for alle. Se src/felles/sjangre.ts.

const kindOf = (v: string) => (v === 'tv' ? 'tv' : v === 'movie' ? 'movie' : null)

// Alle sjangrene som finnes i appen (biblioteket, film_info og rettelser), med antall filmer. Engelske navn som lagret.
app.get('/api/genres', async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT genres, COUNT(*) AS n FROM (
		   SELECT media_type, tmdb_id, MAX(genres) AS genres FROM library WHERE genres <> '' AND tmdb_id IS NOT NULL GROUP BY media_type, tmdb_id
		   UNION ALL SELECT media_type, tmdb_id, genres FROM film_info fi WHERE genres <> ''
		     AND NOT EXISTS (SELECT 1 FROM library l WHERE l.media_type = fi.media_type AND l.tmdb_id = fi.tmdb_id AND l.genres <> '')
		 ) GROUP BY genres`,
	).all<{ genres: string; n: number }>()
	const count = new Map<string, number>()
	for (const r of results)
		for (const g of new Set(r.genres.split('|').map((x) => x.trim()).filter(Boolean))) count.set(g, (count.get(g) ?? 0) + r.n)
	const edits = await c.env.DB.prepare(`SELECT genres FROM genre_edits`).all<{ genres: string }>().catch(() => ({ results: [] as { genres: string }[] }))
	for (const r of edits.results) for (const g of r.genres.split('|').map((x) => x.trim()).filter(Boolean)) if (!count.has(g)) count.set(g, 0)
	return c.json({ genres: [...count].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)) })
})

// Lagre sjangrene for en film: { username, genres: ['Drama', 'Krim'] }
app.put('/api/genres/:kind/:id', async (c) => {
	const kind = kindOf(c.req.param('kind'))
	const id = Number(c.req.param('id'))
	if (!kind || !Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	const b = await c.req.json<{ username?: string; genres?: unknown }>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const list = cleanGenres(b.genres)
	if (!list) return c.json({ error: 'Sjangrene mangler' }, 400)
	if (!list.length) return c.json({ error: 'Velg minst én sjanger' }, 400)
	const genres = list.join(' | ')
	await c.env.DB.prepare(
		`INSERT INTO genre_edits (media_type, tmdb_id, genres, edited_by, edited_at) VALUES (?, ?, ?, ?, datetime('now'))
		 ON CONFLICT (media_type, tmdb_id) DO UPDATE SET genres = excluded.genres, edited_by = excluded.edited_by, edited_at = excluded.edited_at`,
	)
		.bind(kind, id, genres, who.user)
		.run()
	// Sørg for at filmen har en rad i film_info (regissør, spilletid osv. fra TMDB), og skriv sjangrene inn der og i biblioteket
	infoCache.delete(`${kind}:${id}`)
	await filmInfoFor(c, kind, id)
	await c.env.DB.batch([
		c.env.DB.prepare(`UPDATE film_info SET genres = ? WHERE media_type = ? AND tmdb_id = ?`).bind(genres, kind, id),
		c.env.DB.prepare(`UPDATE library SET genres = ? WHERE media_type = ? AND tmdb_id = ?`).bind(genres, kind, id),
	])
	const hit = infoCache.get(`${kind}:${id}`)
	if (hit) hit.genres = genres
	return c.json({ ok: true, genres: list, genres_by: who.user })
})

// Tilbake til TMDB: rettelsen slettes, og sjangrene fra TMDB legges inn i film_info og biblioteket
app.delete('/api/genres/:kind/:id', async (c) => {
	const kind = kindOf(c.req.param('kind'))
	const id = Number(c.req.param('id'))
	if (!kind || !Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	const who = await actAs(c, c.req.query('username'))
	if ('error' in who) return c.json({ error: who.error }, who.status)
	await c.env.DB.prepare(`DELETE FROM genre_edits WHERE media_type = ? AND tmdb_id = ?`).bind(kind, id).run()
	infoCache.delete(`${kind}:${id}`)
	const info = await filmInfoFor(c, kind, id)
	if (!info) return c.json({ error: 'Rettelsen er slettet, men TMDB svarte ikke. Prøv igjen senere.' }, 502)
	await c.env.DB.prepare(`UPDATE library SET genres = ? WHERE media_type = ? AND tmdb_id = ?`).bind(info.genres || null, kind, id).run()
	return c.json({ ok: true, genres: info.genres.split('|').map((g) => g.trim()).filter(Boolean), genres_by: null })
})

export default app
