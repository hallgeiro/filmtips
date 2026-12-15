import { Hono } from 'hono'
import { backfillImdbIds, ratingsMedVenter, refreshImdbRatings } from '../felles/imdb'
import { isAdmin } from '../felles/tilgang'
import type { Bindings } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- IMDb-karakterer (punkt 295), se src/felles/imdb.ts ----------
// GET /api/imdb?k=movie:603,tv:1399 → { ratings: { «movie:603»: { imdb, rating, votes } }, pending: [«tv:1399»] }. Høyst 300
// titler per kall. `pending`: titler som ikke ble slått opp hos TMDB denne gangen (høyst 24 nye per kall); klienten spør igjen.
app.get('/api/imdb', async (c) => {
	const keys: { kind: 'movie' | 'tv'; id: number }[] = []
	const seen = new Set<string>()
	for (const part of String(c.req.query('k') ?? '').split(',')) {
		const m = /^(movie|tv):(\d{1,9})$/.exec(part.trim())
		if (!m || seen.has(part)) continue
		seen.add(part)
		keys.push({ kind: m[1] as 'movie' | 'tv', id: Number(m[2]) })
		if (keys.length >= 300) break
	}
	if (!keys.length) return c.json({ ratings: {}, pending: [] })
	return c.json(await ratingsMedVenter(c.env, keys))
})

// Admin: status, IMDb-id for filmer som mangler (40 per kall, klienten kaller i løkke) og nedlasting av datasettet nå
app.get('/api/admin/imdb', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const s = await c.env.DB.prepare(
		`SELECT (SELECT updated_at FROM imdb_ratings WHERE imdb_id = '_hentet') AS fetched_at,
		        (SELECT COUNT(*) FROM imdb_ratings WHERE imdb_id <> '_hentet') AS ratings,
		        (SELECT COUNT(*) FROM imdb_ids WHERE imdb_id <> '') AS ids`,
	).first<{ fetched_at: string | null; ratings: number; ids: number }>()
	return c.json(s)
})
app.post('/api/admin/imdb/ids', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	return c.json(await backfillImdbIds(c.env, 40))
})
app.post('/api/admin/imdb/refresh', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	try {
		return c.json(await refreshImdbRatings(c.env))
	} catch (e) {
		return c.json({ error: `Kunne ikke hente IMDb-datasettet: ${(e as Error).message}` }, 502)
	}
})

export default app
