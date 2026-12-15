import { Hono } from 'hono'
import { filmInfoFor, infoCache } from '../felles/filminfo'
import { applyGenreRules, cleanGenres, forgetGenreRules, genreRules, stripGenres } from '../felles/sjangre'
import { actAs, getIdentity, isAdmin } from '../felles/tilgang'
import { groupLabels, storedName } from '../felles/sjangergrupper'
import type { Bindings } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Rette sjangre på en film (punkt 246) ----------
// Alle innloggede kan rette, og rettelsen gjelder for alle. Se src/felles/sjangre.ts.

const kindOf = (v: string) => (v === 'tv' ? 'tv' : v === 'movie' ? 'movie' : null)

// Alle sjangrene som finnes i appen (biblioteket, film_info og rettelser), med antall filmer. Engelske navn som lagret med
// ?raw=1 (admin, «Sjangre → tagger»); ellers de felles sjangrene (punkt 327), slik redigeringen i filmvinduet viser dem.
app.get('/api/genres', async (c) => {
	const raw = c.req.query('raw') === '1'
	const { results } = await c.env.DB.prepare(
		`SELECT genres, COUNT(*) AS n FROM (
		   SELECT media_type, tmdb_id, MAX(genres) AS genres FROM library WHERE genres <> '' AND tmdb_id IS NOT NULL GROUP BY media_type, tmdb_id
		   UNION ALL SELECT media_type, tmdb_id, genres FROM film_info fi WHERE genres <> ''
		     AND NOT EXISTS (SELECT 1 FROM library l WHERE l.media_type = fi.media_type AND l.tmdb_id = fi.tmdb_id AND l.genres <> '')
		 ) GROUP BY genres`,
	).all<{ genres: string; n: number }>()
	const count = new Map<string, number>()
	for (const r of results)
		for (const g of raw ? new Set(r.genres.split('|').map((x) => x.trim()).filter(Boolean)) : groupLabels(r.genres)) count.set(g, (count.get(g) ?? 0) + r.n)
	const edits = await c.env.DB.prepare(`SELECT genres FROM genre_edits`).all<{ genres: string }>().catch(() => ({ results: [] as { genres: string }[] }))
	for (const r of edits.results) for (const g of raw ? r.genres.split('|').map((x) => x.trim()).filter(Boolean) : groupLabels(r.genres)) if (!count.has(g)) count.set(g, 0)
	const rules = await genreRules(c)
	for (const r of rules) for (const k of [...count.keys()]) if (k.toLowerCase() === r.genre.toLowerCase()) count.delete(k)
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
	// Felles sjangre (punkt 327): «Krim og thriller» lagres som «Crime»; ukjente navn lagres som de er
	const list = cleanGenres(Array.isArray(b.genres) ? b.genres.map((g) => storedName(String(g ?? ''))) : b.genres)
	if (!list) return c.json({ error: 'Sjangrene mangler' }, 400)
	if (!list.length) return c.json({ error: 'Velg minst én sjanger' }, 400)
	// Sjangre som er flyttet til tagger eller fjernet (punkt 258), blir tagger her også
	const stripped = stripGenres(list.join(' | '), await genreRules(c))
	if (!stripped.genres) return c.json({ error: 'Velg minst én sjanger (de valgte er tagger nå)' }, 400)
	for (const t of stripped.tags)
		await c.env.DB.prepare(`INSERT OR IGNORE INTO film_tags (media_type, tmdb_id, tag, added_by) VALUES (?, ?, ?, ?)`).bind(kind, id, t, who.user).run()
	const genres = stripped.genres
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
	return c.json({ ok: true, genres: genres.split(' | '), genres_by: who.user })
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

// ---------- Flytte sjangre til tagger (admin, punkt 258) ----------
// Forslag fra Claude, godtatt av eieren 2026-12-14: selskaper, serier og utgaver er tagger; «Foreign» fjernes (språkmenyen viser det)
export const RULE_SUGGESTIONS: { genre: string; tag: string | null }[] = [
	{ genre: 'Criterion', tag: 'Criterion' },
	{ genre: 'Special Interest', tag: 'Special Interest' },
	{ genre: 'Late Night', tag: 'Late Night' },
	{ genre: 'Dir cut', tag: "Director's cut" },
	{ genre: 'Noir Archive', tag: 'Noir Archive' },
	{ genre: 'filmonFilm', tag: 'Film om film' },
	{ genre: 'Elvis film', tag: 'Elvis' },
	{ genre: 'Foreign', tag: null },
	// Felles sjangre (punkt 327, godtatt av eieren 2026-12-15): undersjangre som ellers forsvinner i sammenslåingen, blir tagger.
	// Filmene beholder gruppens sjanger (stripGenres i src/felles/sjangre.ts), og alle som hadde sjangeren, får taggen.
	{ genre: 'Film Noir', tag: 'Film noir' },
	{ genre: 'British Noir', tag: 'Film noir' },
	{ genre: 'French Noir', tag: 'Film noir' },
	{ genre: 'Neo Noir', tag: 'Film noir' },
	{ genre: 'Western Noir', tag: 'Film noir' },
	{ genre: 'Silent', tag: 'Stumfilm' },
	{ genre: 'Anime', tag: 'Anime' },
	{ genre: 'Adult', tag: 'Adult' }, // «Adult», ikke «Voksen» (eieren 2026-12-15)
	{ genre: 'Giallo', tag: 'Giallo' },
	{ genre: 'Samurai', tag: 'Samurai' },
	{ genre: 'Martial Arts', tag: 'Kampsport' },
	{ genre: 'Biography', tag: 'Biografi' },
	{ genre: 'Musical', tag: 'Musikal' },
	{ genre: 'Satire', tag: 'Satire' },
	{ genre: 'Sports', tag: 'Sport' },
	{ genre: 'Opera', tag: 'Opera' },
	{ genre: 'Ballet', tag: 'Ballett' },
	{ genre: 'Concert', tag: 'Konsert' },
	{ genre: 'Gangster', tag: 'Gangster' },
	{ genre: 'Police', tag: 'Politi' },
	{ genre: 'Euro Western', tag: 'Eurowestern' },
	{ genre: 'Comic', tag: 'Tegneserie' },
	{ genre: 'Play', tag: 'Teater' },
	{ genre: 'Religious', tag: 'Religion' },
	{ genre: 'Exercise', tag: 'Trening' },
]

app.get('/api/admin/genre-rules', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const { results } = await c.env.DB.prepare(`SELECT genre, tag, created_by, created_at FROM genre_rules ORDER BY created_at DESC, genre`).all()
	return c.json({ rules: results, suggestions: RULE_SUGGESTIONS })
})

// Flytt en sjanger til en tagg ({ genre, tag }) eller fjern den ({ genre, tag: null }), for alle filmer nå og senere
app.post('/api/admin/genre-rules', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const b = await c.req.json<{ genre?: string; tag?: string | null }>().catch(() => null)
	const genre = String(b?.genre ?? '').trim()
	const tag = b?.tag == null ? null : String(b.tag).replace(/[|\s]+/g, ' ').trim() || null
	if (!genre || genre.length > 60) return c.json({ error: 'Velg en sjanger' }, 400)
	if (tag && tag.length > 40) return c.json({ error: 'Taggen er for lang (maks 40 tegn)' }, 400)
	const who = (await getIdentity(c)) ?? 'admin'
	await c.env.DB.prepare(
		`INSERT INTO genre_rules (genre, tag, created_by) VALUES (?, ?, ?) ON CONFLICT (genre) DO UPDATE SET tag = excluded.tag, created_by = excluded.created_by, created_at = datetime('now')`,
	)
		.bind(genre, tag, who)
		.run()
	forgetGenreRules()
	const res = await applyGenreRules(c, [{ genre, tag }])
	return c.json({ ok: true, ...res })
})

// Glem en regel. Sjangeren kommer ikke tilbake på filmene som er endret, men nye importer beholder den igjen.
app.delete('/api/admin/genre-rules', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	await c.env.DB.prepare(`DELETE FROM genre_rules WHERE genre = ?`).bind(String(c.req.query('genre') ?? '')).run()
	forgetGenreRules()
	return c.json({ ok: true })
})

export default app
