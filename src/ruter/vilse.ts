import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { ownedFormats } from '../felles/bibliotek'
import { fillDirectors, filmInfoCols, filmInfoJoin } from '../felles/filminfo'
import { yearOf } from '../felles/sett'
import { actAs, getUsers } from '../felles/tilgang'
import { POSTER_RE } from '../felles/tmdb'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- «Vil se» (watchlist) ----------
// Én rad per person og film (tabell `watchlist`). Synlig for alle. Filmer fjernes av seg selv når de blir sett (markSeen, unwantStmt).
app.get('/api/watchlist/:username', async (c) => {
	const name = c.req.param('username')
	if (!getUsers(c.env).includes(name)) return c.json({ error: 'Ukjent navn' }, 400)
	if (c.req.query('summary') === '1') {
		const [sum, posters] = await Promise.all([
			c.env.DB.prepare(`SELECT COUNT(*) AS n FROM watchlist WHERE username = ?`).bind(name).first<{ n: number }>(),
			c.env.DB.prepare(`SELECT poster_path FROM watchlist WHERE username = ? AND poster_path IS NOT NULL ORDER BY added_at DESC, id DESC LIMIT 4`)
				.bind(name)
				.all<{ poster_path: string }>(),
		])
		return c.json({ count: sum?.n ?? 0, posters: posters.results.map((p) => p.poster_path) })
	}
	const { results } = await c.env.DB.prepare(
		`SELECT w.id, w.tmdb_id, w.media_type, w.title, w.year, w.poster_path, substr(w.added_at, 1, 10) AS added_day,
		        ${filmInfoCols('w')}
		        (SELECT group_concat(${ownedFormats('l.')}, '|') FROM library l WHERE l.tmdb_id = w.tmdb_id AND l.media_type = w.media_type) AS library_formats,
		        (SELECT ROUND(AVG(r.rating), 1) FROM ratings r WHERE r.tmdb_id = w.tmdb_id AND r.media_type = w.media_type) AS avg_rating
		 FROM watchlist w ${filmInfoJoin('w')} WHERE w.username = ? ORDER BY w.added_at DESC, w.id DESC LIMIT 20000`,
	)
		.bind(name)
		.all<any>()
	await fillDirectors(c, results)
	return c.json({ results })
})

// Legg til (want: true) eller fjern (want: false) en film på «Vil se». Også filmer man har sett (fjernes ved neste visning).
app.post('/api/watchlist', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const tmdb_id = Number(b.tmdb_id)
	const media_type = b.media_type === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	if (b.want === false) {
		await c.env.DB.prepare(`DELETE FROM watchlist WHERE tmdb_id = ? AND media_type = ? AND username = ?`).bind(tmdb_id, media_type, who.user).run()
		return c.json({ ok: true })
	}
	const title = String(b.title ?? '').trim()
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	await c.env.DB.prepare(`INSERT OR IGNORE INTO watchlist (tmdb_id, media_type, title, year, poster_path, username) VALUES (?, ?, ?, ?, ?, ?)`)
		.bind(tmdb_id, media_type, title, yearOf(b.year), poster_path, who.user)
		.run()
	return c.json({ ok: true })
})


export default app
