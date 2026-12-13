import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { listProgress, parseStatsQuery, statsFor, watchlistStreaming } from '../statistikk'
import { getIdentity, getUsers } from '../felles/tilgang'
import { providers, tmdb } from '../felles/tmdb'

const app = new Hono<{ Bindings: Bindings }>()

// Statistikk-dashboardet (punkt 189): tall for de valgte personene, se src/statistikk.ts. Alle innloggede ser alle.
app.get('/api/stats', async (c) => {
	const { users, period } = parseStatsQuery(c.req.query(), getUsers(c.env), await getIdentity(c))
	const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' })
	return c.json(await statsFor(c.env.DB, users, period, today))
})

// Oppdag (punkt 201): hvor mye de valgte har sett av en liste i appen, og Vil se på strømmetjenester i Norge
app.get('/api/stats/list', async (c) => {
	const { users } = parseStatsQuery(c.req.query(), getUsers(c.env), await getIdentity(c))
	return c.json(await listProgress(c.env.DB, users, Number(c.req.query('id')) || null))
})
app.get('/api/stats/streaming', async (c) => {
	const { users } = parseStatsQuery(c.req.query(), getUsers(c.env), await getIdentity(c))
	return c.json(
		await watchlistStreaming(c.env.DB, users, async (kind, id) => {
			const data = await tmdb(c, `/${kind}/${id}/watch/providers`, {}, 86400)
			return ((data.results?.NO?.flatrate ?? []) as any[]).map((p) => ({ id: p.provider_id, name: p.provider_name, logo_path: p.logo_path ?? null }))
		}),
	)
})

// Mål for året (punkt 199): hver person setter sitt eget mål for antall filmer (og ev. timer) i et år. 0 eller tomt fjerner målet.
app.put('/api/stats/goal', async (c) => {
	const me = await getIdentity(c)
	if (!me) return c.json({ error: 'Ikke innlogget' }, 401)
	const b = await c.req.json<{ year?: unknown; films?: unknown; hours?: unknown }>().catch(() => ({}) as { year?: unknown; films?: unknown; hours?: unknown })
	const year = Number(b.year)
	const films = Math.round(Number(b.films) || 0)
	const hours = Math.round(Number(b.hours) || 0)
	if (!Number.isInteger(year) || year < 2000 || year > 2100) return c.json({ error: 'Ugyldig år' }, 400)
	if (films < 0 || films > 5000 || hours < 0 || hours > 10000) return c.json({ error: 'Ugyldig mål' }, 400)
	if (!films && !hours) await c.env.DB.prepare(`DELETE FROM stat_goals WHERE username = ? AND year = ?`).bind(me, year).run()
	else
		await c.env.DB.prepare(
			`INSERT INTO stat_goals (username, year, films, hours) VALUES (?, ?, ?, ?)
			 ON CONFLICT (username, year) DO UPDATE SET films = excluded.films, hours = excluded.hours, updated_at = datetime('now')`,
		)
			.bind(me, year, films || null, hours || null)
			.run()
	return c.json({ ok: true })
})


export default app
