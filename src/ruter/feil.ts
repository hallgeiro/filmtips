// Telling av feil i appen (public/feilfanger.js). Bare dag, filnavn og antall lagres.
import { Hono } from 'hono'
import { isAdmin } from '../felles/tilgang'
import type { Bindings } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()
const DAGER = 30

app.post('/api/feil', async (c) => {
	const body = await c.req.json<{ kilde?: unknown }>().catch(() => ({} as { kilde?: unknown }))
	const kilde = String(body.kilde ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40)
	// Mangler tabellen (SQL ikke kjørt ennå), skal det ikke bli en ny feil av å melde en feil
	await c.env.DB.prepare(`INSERT INTO app_errors (day, source, count) VALUES (date('now'), ?, 1) ON CONFLICT(day, source) DO UPDATE SET count = count + 1`)
		.bind(kilde)
		.run()
		.catch(() => null)
	return c.json({ ok: true })
})

app.get('/api/admin/feil', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const { results } = await c.env.DB.prepare(`SELECT day, source, count FROM app_errors WHERE day >= date('now', ?) ORDER BY day DESC, count DESC`)
		.bind(`-${DAGER} days`)
		.all<{ day: string; source: string; count: number }>()
	return c.json({ days: DAGER, errors: results })
})

export default app
