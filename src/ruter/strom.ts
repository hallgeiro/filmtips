import type { Bindings, Ctx } from '../felles/typer'
import { Hono } from 'hono'
import { getIdentity } from '../felles/tilgang'
import { fillDirectors } from '../felles/filminfo'
import { discoverParams, sortProviders, TMDB_GENRES } from '../felles/strom'
import { hitFrom, tmdb } from '../felles/tmdb'
import { withLibrary } from '../felles/bibliotek'

const app = new Hono<{ Bindings: Bindings }>()

// Strømmekatalog (punkt 222). Tjenestene i Norge (JustWatch via TMDB), hurtigbufret et døgn.
app.get('/api/stream/providers', async (c) => {
	try {
		const d = await tmdb(c, '/watch/providers/movie', { watch_region: 'NO', language: 'en-US' }, 86400)
		return c.json({ results: sortProviders(d.results ?? []) })
	} catch {
		return c.json({ error: 'Kunne ikke hente strømmetjenestene fra TMDB' }, 502)
	}
})

// Filmene på én tjeneste, 20 per side, med merke for bibliotek, snittkarakter i appen og om du har sett / har på Vil se.
// TMDB-svaret hurtigbufres i seks timer (samme for alle); merkene hentes fra D1 hver gang.
app.get('/api/stream', async (c) => {
	const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' })
	const params = discoverParams(c.req.query(), today)
	if (!params) return c.json({ error: 'Velg en strømmetjeneste' }, 400)
	let d: any
	try {
		d = await tmdb(c, '/discover/movie', params, 21600)
	} catch {
		return c.json({ error: 'Kunne ikke hente filmene fra TMDB' }, 502)
	}
	const raw = (d.results ?? []) as any[]
	const genresById = new Map(raw.map((r) => [r.id as number, ((r.genre_ids ?? []) as number[]).map((g) => TMDB_GENRES[g]).filter(Boolean).join('|')]))
	// Regissør og spilletid fra biblioteket eller film_info (hentes fra TMDB og lagres for filmer som mangler)
	const hits = await fillDirectors(c, (await withLibrary(c, raw.map((r) => hitFrom(r, 'movie')))).map((h) => ({ ...h, genres: genresById.get(h.id) || null })), 'id')
	const m = await myMarks(c, hits.map((h) => h.id))
	return c.json({
		page: Number(d.page) || 1,
		total_pages: Math.min(500, Number(d.total_pages) || 0), // TMDB gir høyst side 500
		total_results: Number(d.total_results) || 0,
		results: hits.map((h) => ({ ...h, ...m(h.id) })),
	})
})

// Merkene alene for noen filmer (høyst 100), når filmvinduet lukkes i Stream
app.get('/api/stream/marks', async (c) => {
	const ids = [...new Set((c.req.query('ids') ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100)
	const m = await myMarks(c, ids)
	return c.json({ results: ids.map((id) => ({ id, ...m(id) })) })
})

// Om den innloggede har sett filmene (eller gitt karakter), har dem på Vil se, og egen karakter
async function myMarks(c: Ctx, ids: number[]) {
	const me = await getIdentity(c)
	const seen = new Set<number>()
	const want = new Set<number>()
	const mine = new Map<number, number>()
	if (me && ids.length) {
		const ph = ids.map(() => '?').join(',')
		const [s, w, r] = await c.env.DB.batch([
			c.env.DB.prepare(`SELECT tmdb_id FROM seen_films WHERE username = ? AND media_type = 'movie' AND tmdb_id IN (${ph})`).bind(me, ...ids),
			c.env.DB.prepare(`SELECT tmdb_id FROM watchlist WHERE username = ? AND media_type = 'movie' AND tmdb_id IN (${ph})`).bind(me, ...ids),
			c.env.DB.prepare(`SELECT tmdb_id, rating FROM ratings WHERE username = ? AND media_type = 'movie' AND tmdb_id IN (${ph})`).bind(me, ...ids),
		])
		for (const x of s.results as { tmdb_id: number }[]) seen.add(x.tmdb_id)
		for (const x of w.results as { tmdb_id: number }[]) want.add(x.tmdb_id)
		for (const x of r.results as { tmdb_id: number; rating: number }[]) mine.set(x.tmdb_id, x.rating)
	}
	return (id: number) => ({ seen: seen.has(id) || mine.has(id), want: want.has(id), my_rating: mine.get(id) ?? null })
}

export default app
