import { Hono } from 'hono'
import { myLib } from '../felles/bibliotek'
import { isAdmin } from '../felles/tilgang'
import { asRole, POSTER_RE } from '../felles/tmdb'
import type { Bindings } from '../felles/typer'
import { forsteSjekk, nattligeVarsler } from '../felles/varsler'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Varsler (punkt 421) ----------
// Hver bruker ser bare sine egne varsler. Se src/felles/varsler.ts for hvor de kommer fra.
const COLS = 'id, kind, media_type, tmdb_id, title, year, poster_path, detail, url, created_at, read_at'
const LOGG_INN = 'Logg inn med navn og PIN for å se varslene dine'

app.get('/api/notices', async (c) => {
	const me = await myLib(c)
	if (!me) return c.json({ notices: [], unread: 0 })
	const unread = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM notices WHERE username = ? AND read_at IS NULL`).bind(me).first<{ n: number }>())?.n ?? 0
	if (c.req.query('count') === '1') return c.json({ unread })
	const { results } = await c.env.DB.prepare(`SELECT ${COLS} FROM notices WHERE username = ? ORDER BY id DESC LIMIT 200`).bind(me).all()
	return c.json({ notices: results, unread })
})

// Merk som lest: { ids: [..] } eller { all: true }
app.post('/api/notices/read', async (c) => {
	const me = await myLib(c)
	if (!me) return c.json({ error: LOGG_INN }, 403)
	const b = await c.req.json<any>().catch(() => ({}))
	const ids = (Array.isArray(b?.ids) ? b.ids : []).map((x: unknown) => Math.trunc(Number(x))).filter((x: number) => x > 0).slice(0, 200)
	if (b?.all) await c.env.DB.prepare(`UPDATE notices SET read_at = datetime('now') WHERE username = ? AND read_at IS NULL`).bind(me).run()
	else if (ids.length)
		await c.env.DB.prepare(`UPDATE notices SET read_at = datetime('now') WHERE username = ? AND read_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`)
			.bind(me, ...ids)
			.run()
	return c.json({ ok: true })
})

app.delete('/api/notices/:id', async (c) => {
	const me = await myLib(c)
	if (!me) return c.json({ error: LOGG_INN }, 403)
	await c.env.DB.prepare(`DELETE FROM notices WHERE id = ? AND username = ?`).bind(Math.trunc(Number(c.req.param('id'))) || 0, me).run()
	return c.json({ ok: true })
})

// Personer du følger. ?person_id= gir om du følger den ene.
app.get('/api/follows', async (c) => {
	const me = await myLib(c)
	if (!me) return c.json({ follows: [] })
	const pid = Math.trunc(Number(c.req.query('person_id'))) || 0
	const { results } = await (pid
		? c.env.DB.prepare(`SELECT person_id, name, profile_path, role, added_at FROM follows WHERE username = ? AND person_id = ?`).bind(me, pid)
		: c.env.DB.prepare(`SELECT person_id, name, profile_path, role, added_at FROM follows WHERE username = ? ORDER BY name COLLATE NOCASE`).bind(me)
	).all()
	return c.json({ follows: results })
})

// Følg (follow: true) eller slutt å følge en person i en rolle
app.post('/api/follows', async (c) => {
	const me = await myLib(c)
	if (!me) return c.json({ error: 'Logg inn med navn og PIN for å følge noen' }, 403)
	const b = await c.req.json<any>().catch(() => null)
	const pid = Math.trunc(Number(b?.person_id)) || 0
	if (pid <= 0) return c.json({ error: 'Ugyldig person' }, 400)
	if (b.follow === false) {
		await c.env.DB.prepare(`DELETE FROM follows WHERE username = ? AND person_id = ?`).bind(me, pid).run()
		return c.json({ ok: true, following: false })
	}
	const name = String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 150)
	if (!name) return c.json({ error: 'Mangler navn' }, 400)
	const role = asRole(b.role)
	const profile = typeof b.profile_path === 'string' && POSTER_RE.test(b.profile_path) ? b.profile_path : null
	const antall = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM follows WHERE username = ?`).bind(me).first<{ n: number }>())?.n ?? 0
	if (antall >= 300) return c.json({ error: 'Du kan følge høyst 300 personer' }, 400)
	await c.env.DB.prepare(
		`INSERT INTO follows (username, person_id, name, profile_path, role, checked_at) VALUES (?, ?, ?, ?, ?, datetime('now'))
		 ON CONFLICT (username, person_id) DO UPDATE SET name = excluded.name, profile_path = excluded.profile_path, role = excluded.role`,
	)
		.bind(me, pid, name, profile, role)
		.run()
	// Filmene personen alt har, skal ikke bli varsler i natt; de som kommer senere, varsles med en gang
	let varsler = 0
	try {
		varsler = await forsteSjekk(c.env, me, pid, name, role)
	} catch (e) {
		console.error('Følg: TMDB', (e as Error).message)
	}
	return c.json({ ok: true, following: true, notices: varsler })
})

// Admin: kjør nattjobben nå (for å prøve kildene)
app.post('/api/admin/notices/run', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	return c.json(await nattligeVarsler(c.env))
})

export default app
