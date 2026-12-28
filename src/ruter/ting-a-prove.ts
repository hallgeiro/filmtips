// «Ting å prøve» (punkt 509): nyhetene som ikke er bekreftet, med eierens svar «Virker» eller «Feil». Bare admin.
// Listen står fast i koden (src/data/ting-a-prove.ts); bare svarene lagres (tabellen prove_svar, D1-endring 14).
import { Hono } from 'hono'
import { TING_A_PROVE } from '../data/ting-a-prove'
import { getIdentity, isAdmin } from '../felles/tilgang'
import type { Bindings } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()
type Rad = { id: string; svar: 'virker' | 'feil'; merknad: string | null; svart_av: string | null; svart_at: string }

app.get('/api/admin/prove', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const { results } = await c.env.DB.prepare('SELECT id, svar, merknad, svart_av, svart_at FROM prove_svar').all<Rad>()
	const svar = new Map(results.map((r) => [r.id, r]))
	return c.json({
		ting: TING_A_PROVE.map((t) => {
			const s = svar.get(t.id)
			return { ...t, svar: s?.svar ?? null, merknad: s?.merknad ?? null, svart_at: s?.svart_at ?? null }
		}),
	})
})

// Svar på én ting. svar = 'virker' | 'feil' | null (null angrer svaret).
app.put('/api/admin/prove/:id', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const id = c.req.param('id')
	if (!TING_A_PROVE.some((t) => t.id === id)) return c.json({ error: 'Ukjent ting' }, 404)
	const body = await c.req.json<{ svar?: unknown; merknad?: unknown }>().catch(() => ({} as { svar?: unknown; merknad?: unknown }))
	if (body.svar === null) {
		await c.env.DB.prepare('DELETE FROM prove_svar WHERE id = ?').bind(id).run()
		return c.json({ ok: true })
	}
	if (body.svar !== 'virker' && body.svar !== 'feil') return c.json({ error: 'Svaret må være «virker» eller «feil»' }, 400)
	const merknad = body.svar === 'feil' ? String(body.merknad ?? '').trim().slice(0, 1000) || null : null
	await c.env.DB.prepare(
		`INSERT INTO prove_svar (id, svar, merknad, svart_av, svart_at) VALUES (?, ?, ?, ?, datetime('now'))
		 ON CONFLICT (id) DO UPDATE SET svar = excluded.svar, merknad = excluded.merknad, svart_av = excluded.svart_av, svart_at = excluded.svart_at`,
	)
		.bind(id, body.svar, merknad, await getIdentity(c))
		.run()
	return c.json({ ok: true })
})

export default app
