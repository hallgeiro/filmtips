import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { ownedFormats } from '../felles/bibliotek'
import { fillDirectors } from '../felles/filminfo'
import { markSeen, validRating, yearOf } from '../felles/sett'
import { getIdentity, getUsers, isAdmin } from '../felles/tilgang'
import { POSTER_RE } from '../felles/tmdb'
import { alleSperrer } from '../felles/omrader'
import { pushIBakgrunn } from '../felles/push'

const app = new Hono<{ Bindings: Bindings }>()

app.get('/api/recommendations', async (c) => {
	const tmdbId = c.req.query('tmdb_id')
	const limit = Math.min(Math.max(Number(c.req.query('limit')) || 100, 1), 200)
	const offset = Math.max(Number(c.req.query('offset')) || 0, 0)

	const select = `SELECT r.*, (SELECT group_concat(${ownedFormats('l.')}, '|') FROM library l WHERE l.tmdb_id = r.tmdb_id AND l.media_type = 'movie') AS library_formats, (SELECT MAX(l.runtime) FROM library l WHERE l.tmdb_id = r.tmdb_id AND l.media_type = 'movie') AS runtime, (SELECT MAX(l.director) FROM library l WHERE l.tmdb_id = r.tmdb_id AND l.media_type = 'movie' AND l.director <> '') AS director, (SELECT COUNT(*) FROM rec_comments cm WHERE cm.rec_id = r.id) AS comment_count FROM recommendations r`
	const stmt = tmdbId
		? c.env.DB.prepare(`${select} WHERE r.tmdb_id = ? ORDER BY r.created_at DESC LIMIT ? OFFSET ?`).bind(Number(tmdbId), limit, offset)
		: c.env.DB.prepare(`${select} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?`).bind(limit, offset)
	const { results } = await stmt.all()
	await fillDirectors(c, results)
	return c.json({ results })
})

app.post('/api/recommendations', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)

	const tmdb_id = Number(b.tmdb_id)
	const title = String(b.title ?? '').trim()
	const username = String(b.username ?? '').trim()
	const rating = Number(b.rating)
	const comment = String(b.comment ?? '').trim()
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null

	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	if (!getUsers(c.env).includes(username)) return c.json({ error: 'Ukjent navn' }, 400)
	// Uten admin kan man bare anbefale som seg selv
	if (!(await isAdmin(c))) {
		const me = await getIdentity(c)
		if (!me) return c.json({ error: 'Velg navnet ditt først' }, 403)
		if (username !== me) return c.json({ error: `Du kan bare anbefale som ${me}` }, 403)
	}
	if (!validRating(rating)) return c.json({ error: 'Karakter må være 1–10, i halve steg' }, 400)
	if (comment.length > 1000) return c.json({ error: 'Kommentaren er for lang (maks 1000 tegn)' }, 400)

	const fantes = await c.env.DB.prepare(`SELECT 1 AS ok FROM recommendations WHERE tmdb_id = ? AND username = ?`).bind(tmdb_id, username).first()
	await c.env.DB.prepare(
		`INSERT INTO recommendations (tmdb_id, title, poster_path, username, rating, comment)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (tmdb_id, username) DO UPDATE SET
       title = excluded.title,
       poster_path = excluded.poster_path,
       rating = excluded.rating,
       comment = excluded.comment,
       created_at = datetime('now')`,
	)
		.bind(tmdb_id, title, poster_path, username, rating, comment || null)
		.run()
	// Karakteren i anbefalingen er også brukerens karakter på filmen
	await c.env.DB.prepare(
		`INSERT INTO ratings (tmdb_id, media_type, title, poster_path, username, rating) VALUES (?, 'movie', ?, ?, ?, ?)
		 ON CONFLICT (tmdb_id, media_type, username) DO UPDATE SET title = excluded.title, poster_path = excluded.poster_path, rating = excluded.rating, updated_at = datetime('now')`,
	)
		.bind(tmdb_id, title, poster_path, username, rating)
		.run()
	await markSeen(c, { tmdb_id, media_type: 'movie', title, year: yearOf(b.year), poster_path, username })
	// Varsel på telefonen (punkt 422) til alle andre som ser Lister, bare første gang filmen anbefales av denne brukeren
	if (!fantes) {
		const off = await alleSperrer(c)
		const til = getUsers(c.env).filter((u) => u !== username && !off[u]?.includes('lists'))
		const år = yearOf(b.year)
		pushIBakgrunn(c, til, 'rec', {
			title: `${username} anbefaler ${title}${år ? ` (${år})` : ''}`,
			body: `${String(rating).replace('.', ',')}/10${comment ? ` · ${comment.slice(0, 120)}` : ''}`,
			url: `/?vis=film&id=${tmdb_id}`,
			tag: `rec-${tmdb_id}`,
		})
	}

	return c.json({ ok: true }, 201)
})

app.delete('/api/recommendations/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	// Admin kan slette alle. Andre kan bare slette egne (tillitsbasert på navn).
	if (await isAdmin(c)) {
		const res = await c.env.DB.prepare(`DELETE FROM recommendations WHERE id = ?`).bind(id).run()
		if (res.meta.changes) await c.env.DB.prepare(`DELETE FROM rec_comments WHERE rec_id = ?`).bind(id).run()
		return c.json({ ok: true, deleted: res.meta.changes })
	}
	const username = await getIdentity(c)
	if (!username) return c.json({ error: 'Velg navnet ditt først' }, 403)
	const res = await c.env.DB.prepare(`DELETE FROM recommendations WHERE id = ? AND username = ?`).bind(id, username).run()
	if (res.meta.changes) await c.env.DB.prepare(`DELETE FROM rec_comments WHERE rec_id = ?`).bind(id).run()
	return c.json({ ok: true, deleted: res.meta.changes })
})

/* ---------- Karakterer (1–10, alle brukere, film og TV) ---------- */


export default app
