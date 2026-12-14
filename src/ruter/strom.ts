import type { Bindings, Ctx } from '../felles/typer'
import { Hono } from 'hono'
import { getIdentity } from '../felles/tilgang'
import { fillDirectors } from '../felles/filminfo'
import { catalogRow, SORT_SQL, sortProviders, streamQuery, syncParams, SYNC_MAX_PAGES, TMDB_GENRES } from '../felles/strom'
import { tmdb, type Hit } from '../felles/tmdb'
import { withLibrary } from '../felles/bibliotek'

const app = new Hono<{ Bindings: Bindings }>()

const DAY_MS = 24 * 3600 * 1000
const STALE_RUN_MS = 30 * 60 * 1000 // en henting som ikke er ferdig etter 30 minutter, startes på nytt
const PAGES_PER_CALL = 20 // sider fra TMDB per kall til /api/stream/sync (20 deloppslag)
const PAGE_SIZE = 60 // filmer per side i listen

// Strømmekatalog (punkt 222). Tjenestene i Norge (JustWatch via TMDB), hurtigbufret et døgn.
app.get('/api/stream/providers', async (c) => {
	try {
		const d = await tmdb(c, '/watch/providers/movie', { watch_region: 'NO', language: 'en-US' }, 86400)
		return c.json({ results: sortProviders(d.results ?? []) })
	} catch {
		return c.json({ error: 'Kunne ikke hente strømmetjenestene fra TMDB' }, 502)
	}
})

type SyncRow = { provider_id: number; run_id: string; next_page: number; total_pages: number | null; total_results: number | null; started_at: string; finished_at: string | null }

// Status for katalogen til en tjeneste: ready (hentet siste døgn), stale (eldre, vises mens den fornyes),
// syncing (hentes nå, første gang) eller missing (aldri hentet)
function syncState(s: SyncRow | undefined, now: number) {
	if (!s) return 'missing'
	if (s.finished_at) return now - Date.parse(s.finished_at) > DAY_MS ? 'stale' : 'ready'
	return 'syncing'
}

// Filmene på valgte tjenester fra den lagrede katalogen (punkt 229), 60 om gangen, sortert og filtrert i SQL over hele
// katalogen. «Skjul sette» utelater filmer den innloggede har sett eller gitt karakter. Med merker for bibliotek,
// snittkarakter i appen, Sett / Vil se og hvilke av de valgte tjenestene filmen ligger på.
app.get('/api/stream', async (c) => {
	const q = streamQuery(c.req.query())
	if (!q) return c.json({ error: 'Velg en strømmetjeneste' }, 400)
	const me = (await getIdentity(c)) ?? ''
	const now = Date.now()
	// Tjenester, sjanger og språk er kontrollert av streamQuery (heltall og språkkoder fra en fast liste), så de kan stå
	// rett i SQL-en. D1 krever at antall bundne verdier stemmer med spørringen, så bare brukernavnet (?1) bindes.
	const ids = q.providers.join(',')
	const where = [`c.provider_id IN (${ids})`]
	if (q.genre) where.push(`c.genre_ids LIKE '%|${q.genre}|%'`)
	if (q.lang) where.push(`c.lang = '${q.lang}'`)
	const seenSql = `(EXISTS (SELECT 1 FROM seen_films s WHERE s.username = ?1 AND s.media_type = 'movie' AND s.tmdb_id = f.id)
		OR EXISTS (SELECT 1 FROM ratings r WHERE r.username = ?1 AND r.media_type = 'movie' AND r.tmdb_id = f.id))`
	const films = `SELECT c.tmdb_id AS id, MAX(c.title) AS title, MAX(c.original_title) AS original_title, MAX(c.year) AS year,
		MAX(c.release_date) AS release_date, MAX(c.poster_path) AS poster_path, MAX(c.genre_ids) AS genre_ids,
		MAX(c.popularity) AS pop, MAX(c.vote_average) AS vote, MAX(c.vote_count) AS votes, group_concat(c.provider_id) AS providers
		FROM stream_catalog c WHERE ${where.join(' AND ')} GROUP BY c.tmdb_id`
	const list = c.env.DB.prepare(`SELECT f.* FROM (${films}) f ${q.hideSeen ? `WHERE NOT ${seenSql}` : ''} ORDER BY ${SORT_SQL[q.sort]}, f.id LIMIT ${PAGE_SIZE} OFFSET ${q.offset}`)
	const [syncRes, countRes, listRes] = await c.env.DB.batch([
		c.env.DB.prepare(`SELECT * FROM stream_sync WHERE provider_id IN (${ids})`),
		c.env.DB.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(${seenSql}), 0) AS seen FROM (${films}) f`).bind(me),
		q.hideSeen ? list.bind(me) : list,
	])
	const syncs = new Map((syncRes.results as SyncRow[]).map((s) => [s.provider_id, s]))
	const catalog = q.providers.map((id) => {
		const s = syncs.get(id)
		return { provider: id, state: syncState(s, now), synced_at: s?.finished_at ?? null, total_results: s?.total_results ?? null, pages: s?.total_pages ?? null }
	})
	const counts = countRes.results[0] as { total: number; seen: number }
	const raw = listRes.results as any[]
	const genreNames = (ids: string | null) => (ids ?? '').split('|').map((g) => TMDB_GENRES[Number(g)]).filter(Boolean).join('|') || null
	const hits: Hit[] = raw.map((r) => ({ id: r.id, media_type: 'movie', title: r.title, original_title: r.original_title, year: r.year ? String(r.year) : null, poster_path: r.poster_path, overview: '' }))
	const byId = new Map(raw.map((r) => [r.id as number, r]))
	// Regissør og spilletid fra biblioteket eller film_info (hentes fra TMDB og lagres for filmer som mangler)
	const rows = await fillDirectors(c, (await withLibrary(c, hits)).map((h) => ({ ...h, genres: genreNames(byId.get(h.id)?.genre_ids) })), 'id')
	const m = await myMarks(c, rows.map((h) => h.id))
	const total = q.hideSeen ? counts.total - counts.seen : counts.total
	return c.json({
		catalog,
		total, // antall filmer som vises med filtrene (uten sette når de skjules)
		all: counts.total, // antall filmer med filtrene, sette medregnet
		seen: counts.seen,
		offset: q.offset,
		more: q.offset + raw.length < total,
		results: rows.map((h) => {
			const r = byId.get(h.id)
			return { ...h, ...m(h.id), providers: String(r?.providers ?? '').split(',').map(Number).filter(Boolean), vote: r?.vote ?? null, release_date: r?.release_date ?? null }
		}),
	})
})

// Henter katalogen til én tjeneste fra TMDB, 20 sider per kall. Nettleseren kaller igjen til done = true. Flere kan hente
// samtidig: hvert kall tar neste ledige bolk med sider. Når alle sider er hentet, slettes filmer som ikke lenger er med.
app.post('/api/stream/sync', async (c) => {
	const body = await c.req.json().catch(() => ({}))
	const provider = Number((body as any).provider)
	if (!Number.isInteger(provider) || provider <= 0) return c.json({ error: 'Velg en strømmetjeneste' }, 400)
	const DB = c.env.DB
	const now = new Date()
	let s = (await DB.prepare(`SELECT * FROM stream_sync WHERE provider_id = ?`).bind(provider).first<SyncRow>()) ?? undefined
	const fresh = s?.finished_at && now.getTime() - Date.parse(s.finished_at) <= DAY_MS
	if (fresh) return c.json(syncReply(s!, true))
	const abandoned = s && !s.finished_at && now.getTime() - Date.parse(s.started_at) > STALE_RUN_MS
	if (!s || s.finished_at || abandoned) {
		// Ny henting. WHERE hindrer at to som starter samtidig begge nullstiller.
		const run = now.toISOString()
		await DB.prepare(
			`INSERT INTO stream_sync (provider_id, run_id, next_page, total_pages, total_results, started_at, finished_at) VALUES (?1, ?2, 1, NULL, NULL, ?2, NULL)
			 ON CONFLICT (provider_id) DO UPDATE SET run_id = ?2, next_page = 1, total_pages = NULL, total_results = NULL, started_at = ?2, finished_at = NULL
			 WHERE stream_sync.run_id = ?3`,
		)
			.bind(provider, run, s?.run_id ?? '')
			.run()
		s = (await DB.prepare(`SELECT * FROM stream_sync WHERE provider_id = ?`).bind(provider).first<SyncRow>())!
	}
	const run = s.run_id
	// Første side alene, så vi vet hvor mange sider det er
	if (s.total_pages == null) {
		const claimed = await DB.prepare(`UPDATE stream_sync SET next_page = 2 WHERE provider_id = ? AND run_id = ? AND next_page = 1 AND total_pages IS NULL RETURNING run_id`).bind(provider, run).first()
		if (claimed) {
			let d: any
			try {
				d = await tmdb(c, '/discover/movie', syncParams(provider, 1), 3600)
			} catch {
				await DB.prepare(`UPDATE stream_sync SET next_page = 1 WHERE provider_id = ? AND run_id = ?`).bind(provider, run).run()
				return c.json({ error: 'Kunne ikke hente filmene fra TMDB' }, 502)
			}
			const pages = Math.min(SYNC_MAX_PAGES, Number(d.total_pages) || 0)
			await storeRows(c, provider, run, d.results)
			s = (await DB.prepare(`UPDATE stream_sync SET total_pages = ?, total_results = ? WHERE provider_id = ? AND run_id = ? RETURNING *`).bind(pages, Number(d.total_results) || 0, provider, run).first<SyncRow>())!
		} else {
			return c.json(syncReply(s, false)) // en annen holder på med første side
		}
	}
	// Ta neste bolk med sider
	const claim = await DB.prepare(`UPDATE stream_sync SET next_page = next_page + ? WHERE provider_id = ? AND run_id = ? AND finished_at IS NULL RETURNING next_page - ? AS start, total_pages`)
		.bind(PAGES_PER_CALL, provider, run, PAGES_PER_CALL)
		.first<{ start: number; total_pages: number }>()
	if (claim && claim.start <= claim.total_pages) {
		const last = Math.min(claim.total_pages, claim.start + PAGES_PER_CALL - 1)
		const pages = Array.from({ length: last - claim.start + 1 }, (_, i) => claim.start + i)
		const got = await Promise.allSettled(pages.map((p) => tmdb(c, '/discover/movie', syncParams(provider, p), 3600)))
		await storeRows(c, provider, run, got.flatMap((g) => (g.status === 'fulfilled' ? (g.value.results ?? []) : [])))
	}
	s = (await DB.prepare(`SELECT * FROM stream_sync WHERE provider_id = ?`).bind(provider).first<SyncRow>())!
	if (s.run_id === run && !s.finished_at && s.total_pages != null && s.next_page > s.total_pages) {
		// Alle sider er tatt: filmer fra eldre hentinger som ikke kom med nå, er borte fra tjenesten
		await DB.batch([
			DB.prepare(`UPDATE stream_sync SET finished_at = ? WHERE provider_id = ? AND run_id = ?`).bind(new Date().toISOString(), provider, run),
			DB.prepare(`DELETE FROM stream_catalog WHERE provider_id = ? AND run_id <> ?`).bind(provider, run),
		])
		return c.json(syncReply(s, true))
	}
	return c.json(syncReply(s, false))
})

function syncReply(s: SyncRow, done: boolean) {
	const pages = s.total_pages ?? null
	return { done, pages, fetched: done ? pages : pages == null ? 0 : Math.min(pages, Math.max(0, s.next_page - 1)), total_results: s.total_results ?? null }
}

async function storeRows(c: Ctx, provider: number, run: string, results: any[]) {
	const rows = (results ?? []).map(catalogRow).filter((r): r is NonNullable<typeof r> => !!r)
	if (!rows.length) return
	const stmt = c.env.DB.prepare(
		`INSERT INTO stream_catalog (provider_id, tmdb_id, title, original_title, year, release_date, poster_path, genre_ids, lang, popularity, vote_average, vote_count, run_id)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (provider_id, tmdb_id) DO UPDATE SET title = excluded.title, original_title = excluded.original_title, year = excluded.year,
		 release_date = excluded.release_date, poster_path = excluded.poster_path, genre_ids = excluded.genre_ids, lang = excluded.lang,
		 popularity = excluded.popularity, vote_average = excluded.vote_average, vote_count = excluded.vote_count, run_id = excluded.run_id`,
	)
	await c.env.DB.batch(rows.map((r) => stmt.bind(provider, r.tmdb_id, r.title, r.original_title, r.year, r.release_date, r.poster_path, r.genre_ids, r.lang, r.popularity, r.vote_average, r.vote_count, run)))
}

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
