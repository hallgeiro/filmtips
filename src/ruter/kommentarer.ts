import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { actAs, getIdentity, isAdmin } from '../felles/tilgang'
import { pushIBakgrunn } from '../felles/push'

const app = new Hono<{ Bindings: Bindings }>()

export const MAX_COMMENT = 500

app.get('/api/recommendations/:id/comments', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const { results } = await c.env.DB.prepare(`SELECT id, rec_id, username, body, created_at FROM rec_comments WHERE rec_id = ? ORDER BY created_at, id`)
		.bind(id)
		.all()
	return c.json({ results })
})

app.post('/api/recommendations/:id/comments', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const b = await c.req.json<{ username?: string; body?: string }>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const body = String(b.body ?? '').trim()
	if (!body) return c.json({ error: 'Skriv en kommentar først' }, 400)
	if (body.length > MAX_COMMENT) return c.json({ error: `Kommentaren er for lang (maks ${MAX_COMMENT} tegn)` }, 400)
	const rec = await c.env.DB.prepare(`SELECT username, title, tmdb_id FROM recommendations WHERE id = ?`).bind(id).first<{ username: string; title: string; tmdb_id: number }>()
	if (!rec) return c.json({ error: 'Anbefalingen finnes ikke lenger' }, 404)
	await c.env.DB.prepare(`INSERT INTO rec_comments (rec_id, username, body) VALUES (?, ?, ?)`).bind(id, who.user, body).run()
	// Varsel på telefonen (punkt 422) til den som anbefalte, når noen andre kommenterer
	if (rec.username !== who.user)
		pushIBakgrunn(c, [rec.username], 'comment', { title: `${who.user} kommenterte ${rec.title}`, body: body.slice(0, 160), url: `/?vis=film&id=${rec.tmdb_id}`, tag: `kommentar-${id}` })
	return c.json({ ok: true }, 201)
})

// Egne kommentarer kan slettes av eier, alle av admin
app.delete('/api/comments/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	if (await isAdmin(c)) {
		const res = await c.env.DB.prepare(`DELETE FROM rec_comments WHERE id = ?`).bind(id).run()
		return c.json({ ok: true, deleted: res.meta.changes })
	}
	const me = await getIdentity(c)
	if (!me) return c.json({ error: 'Velg navnet ditt først' }, 403)
	const res = await c.env.DB.prepare(`DELETE FROM rec_comments WHERE id = ? AND username = ?`).bind(id, me).run()
	return c.json({ ok: true, deleted: res.meta.changes })
})

/* ---------- Kommentarer på filmer, uten anbefaling (punkt 173) ---------- */
// Alle innloggede ser og skriver. Bare den som skrev kommentaren (og admin) kan slette den.

export const MAX_FILM_COMMENT = 1000

app.get('/api/film-comments', async (c) => {
	const tmdb_id = Number(c.req.query('tmdb_id'))
	const mt = c.req.query('media_type') === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const { results } = await c.env.DB.prepare(
		`SELECT id, username, body, created_at FROM film_comments WHERE tmdb_id = ? AND media_type = ? ORDER BY created_at, id`,
	)
		.bind(tmdb_id, mt)
		.all()
	return c.json({ results })
})

app.post('/api/film-comments', async (c) => {
	const b = await c.req.json<{ tmdb_id?: number; media_type?: string; username?: string; body?: string }>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const tmdb_id = Number(b.tmdb_id)
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	const mt = b.media_type === 'tv' ? 'tv' : 'movie'
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const body = String(b.body ?? '').trim()
	if (!body) return c.json({ error: 'Skriv en kommentar først' }, 400)
	if (body.length > MAX_FILM_COMMENT) return c.json({ error: `Kommentaren er for lang (maks ${MAX_FILM_COMMENT} tegn)` }, 400)
	const r = await c.env.DB.prepare(`INSERT INTO film_comments (tmdb_id, media_type, username, body) VALUES (?, ?, ?, ?) RETURNING id`)
		.bind(tmdb_id, mt, who.user, body)
		.first<{ id: number }>()
	return c.json({ ok: true, id: r?.id }, 201)
})

app.delete('/api/film-comments/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	if (await isAdmin(c)) {
		const res = await c.env.DB.prepare(`DELETE FROM film_comments WHERE id = ?`).bind(id).run()
		return c.json({ ok: true, deleted: res.meta.changes })
	}
	const me = await getIdentity(c)
	if (!me) return c.json({ error: 'Velg navnet ditt først' }, 403)
	const row = await c.env.DB.prepare(`SELECT username FROM film_comments WHERE id = ?`).bind(id).first<{ username: string }>()
	if (!row) return c.json({ ok: true, deleted: 0 })
	if (row.username !== me) return c.json({ error: 'Du kan bare slette dine egne kommentarer' }, 403)
	const res = await c.env.DB.prepare(`DELETE FROM film_comments WHERE id = ? AND username = ?`).bind(id, me).run()
	return c.json({ ok: true, deleted: res.meta.changes })
})

/* ---------- Filmlister ---------- */


export default app
