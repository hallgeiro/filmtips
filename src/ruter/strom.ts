import type { Bindings, Ctx } from '../felles/typer'
import { Hono } from 'hono'
import { getIdentity } from '../felles/tilgang'
import { fillDirectors } from '../felles/filminfo'
import { knownGroups, onlyFits } from '../felles/sjangergrupper'
import { catalogRow, onlySql, genreNameOf, KINDS, SORT_SQL, sortProviders, streamQuery, syncParams, SYNC_MAX_PAGES, type Kind } from '../felles/strom'
import { peopleInRole, ROLES } from '../felles/tmdb'
import { tmdb, type Hit } from '../felles/tmdb'
import { withLibrary } from '../felles/bibliotek'

const app = new Hono<{ Bindings: Bindings }>()

const DAY_MS = 24 * 3600 * 1000
const STALE_RUN_MS = 30 * 60 * 1000 // en henting som ikke er ferdig etter 30 minutter, startes på nytt
const PAGES_PER_CALL = 20 // sider fra TMDB per kall til /api/stream/sync (20 deloppslag)
const PAGE_SIZE = 60 // filmer per side i listen

// Strømmekatalog (punkt 222). Tjenestene i Norge (JustWatch via TMDB), hurtigbufret et døgn. Tjenester for film og
// TV-serier slås sammen (punkt 243); samme tjeneste har samme id i begge listene.
app.get('/api/stream/providers', async (c) => {
	try {
		const [m, t] = await Promise.all(KINDS.map((k) => tmdb(c, `/watch/providers/${k}`, { watch_region: 'NO', language: 'en-US' }, 86400)))
		const seen = new Set<number>()
		const all = [...(m.results ?? []), ...(t.results ?? [])].filter((p: any) => !seen.has(p?.provider_id) && seen.add(p?.provider_id))
		return c.json({ results: sortProviders(all) })
	} catch {
		return c.json({ error: 'Kunne ikke hente strømmetjenestene fra TMDB' }, 502)
	}
})

type SyncRow = { provider_id: number; media_type: Kind; run_id: string; next_page: number; total_pages: number | null; total_results: number | null; started_at: string; finished_at: string | null }

// Status for katalogen til en tjeneste: ready (hentet siste døgn), stale (eldre, vises mens den fornyes),
// syncing (hentes nå, første gang) eller missing (aldri hentet)
function syncState(s: SyncRow | undefined, now: number) {
	if (!s) return 'missing'
	if (s.finished_at) return now - Date.parse(s.finished_at) > DAY_MS ? 'stale' : 'ready'
	return 'syncing'
}

// Titlene på valgte tjenester fra den lagrede katalogen (punkt 229), 60 om gangen, sortert og filtrert i SQL over hele
// katalogen. Filmer og/eller TV-serier (punkt 243), og eventuelt bare titlene til én person (regi, skuespill, manus,
// foto). «Skjul sette» utelater titler den innloggede har sett eller gitt karakter. Med merker for bibliotek,
// snittkarakter i appen, Sett / Vil se og hvilke av de valgte tjenestene tittelen ligger på.
app.get('/api/stream', async (c) => {
	const q = streamQuery(c.req.query())
	if (!q) return c.json({ error: 'Velg en strømmetjeneste' }, 400)
	const me = (await getIdentity(c)) ?? ''
	const now = Date.now()
	// Tjenester, typer, sjanger, språk og personens titler er kontrollert (heltall og koder fra faste lister), så de kan stå
	// rett i SQL-en. D1 krever at antall bundne verdier stemmer med spørringen, så bare brukernavnet (?1) og ordene i
	// tittelsøket (?2 …) bindes, og bare i spørringer som bruker dem.
	const ids = q.providers.join(',')
	const kinds = q.kinds.map((k) => `'${k}'`).join(',')
	const where = [`c.provider_id IN (${ids})`, `c.media_type IN (${kinds})`]
	// Sjangre med og uten (punkt 301): alle valgte må finnes, ingen av de bortvalgte. Titler uten sjanger regnes som «uten».
	for (const g of q.genres) where.push(`c.genre_ids LIKE '%|${g}|%'`)
	// Én sjangerliste (punkt 322) med de felles sjangrene (punkt 327). Sjangre rettet i filmvinduet (genre_edits) går foran
	// TMDB sine: titler med rettelse tas med eller utelates etter de rettede sjangrene.
	if (q.only.length || q.hide.length) {
		const edits = await c.env.DB.prepare(`SELECT media_type, tmdb_id, genres FROM genre_edits LIMIT 5000`)
			.all<{ media_type: string; tmdb_id: number; genres: string }>()
			.catch(() => ({ results: [] as { media_type: string; tmdb_id: number; genres: string }[] }))
		const key = (r: { media_type: string; tmdb_id: number }) => `'${r.media_type === 'tv' ? 'tv' : 'movie'}:${Math.trunc(Number(r.tmdb_id))}'`
		const ok = edits.results.filter((r) => q.kinds.includes(r.media_type as Kind))
		const pass = ok.filter((r) => onlyFits(knownGroups(r.genres), q.only, q.hide)).map(key)
		const fail = ok.filter((r) => !onlyFits(knownGroups(r.genres), q.only, q.hide)).map(key)
		const k = `(c.media_type || ':' || c.tmdb_id)`
		const byIds = `${fail.length ? `${k} NOT IN (${fail.join(',')}) AND ` : ''}${onlySql(q.only, q.kinds, q.hide)}`
		where.push(pass.length ? `(${k} IN (${pass.join(',')}) OR (${byIds}))` : `(${byIds})`)
	}
	for (const g of q.without) where.push(`(c.genre_ids IS NULL OR c.genre_ids NOT LIKE '%|${g}|%')`)
	if (q.lang) where.push(`c.lang = '${q.lang}'`)
	// Søk på tittel (punkt 276): hvert ord (i én av variantene) må finnes i tittelen eller originaltittelen.
	// Variantene bindes som ?2, ?3 …
	const words = q.title.flat()
	const txt = `replace(c.title || ' ' || COALESCE(c.original_title, ''), '’', '''')`
	let n = 2
	for (const variants of q.title) where.push(`(${variants.map(() => `${txt} LIKE ?${n++} ESCAPE '\\'`).join(' OR ')})`)
	let person: { name: string } | null = null
	if (q.person) {
		const p = await personTitles(c, q.person)
		if (!p) return c.json({ error: 'Fant ikke personen hos TMDB' }, 502)
		person = { name: p.name }
		const part = (k: Kind) => (p.ids[k].length ? `(c.media_type = '${k}' AND c.tmdb_id IN (${p.ids[k].join(',')}))` : '')
		where.push(`(${KINDS.map(part).filter(Boolean).join(' OR ') || '0'})`)
	}
	const seenSql = `(EXISTS (SELECT 1 FROM seen_films s WHERE s.username = ?1 AND s.media_type = f.media_type AND s.tmdb_id = f.id)
		OR EXISTS (SELECT 1 FROM ratings r WHERE r.username = ?1 AND r.media_type = f.media_type AND r.tmdb_id = f.id))`
	const films = `SELECT c.media_type, c.tmdb_id AS id, MAX(c.title) AS title, MAX(c.original_title) AS original_title, MAX(c.year) AS year,
		MAX(c.release_date) AS release_date, MAX(c.poster_path) AS poster_path, MAX(c.genre_ids) AS genre_ids,
		MAX(c.popularity) AS pop, MAX(c.vote_average) AS vote, MAX(c.vote_count) AS votes, group_concat(c.provider_id) AS providers
		FROM stream_titles c WHERE ${where.join(' AND ')} GROUP BY c.media_type, c.tmdb_id`
	const list = c.env.DB.prepare(`SELECT f.* FROM (${films}) f ${q.hideSeen ? `WHERE NOT ${seenSql}` : ''} ORDER BY ${SORT_SQL[q.sort]}, f.media_type, f.id LIMIT ${PAGE_SIZE} OFFSET ${q.offset}`)
	const args = [me, ...words]
	const [syncRes, countRes, listRes] = await c.env.DB.batch([
		c.env.DB.prepare(`SELECT * FROM stream_progress WHERE provider_id IN (${ids}) AND media_type IN (${kinds})`),
		c.env.DB.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(${seenSql}), 0) AS seen FROM (${films}) f`).bind(...args),
		q.hideSeen || words.length ? list.bind(...args) : list,
	])
	const syncs = new Map((syncRes.results as SyncRow[]).map((s) => [`${s.media_type}:${s.provider_id}`, s]))
	const catalog = q.providers.flatMap((id) =>
		q.kinds.map((kind) => {
			const s = syncs.get(`${kind}:${id}`)
			return { provider: id, kind, state: syncState(s, now), synced_at: s?.finished_at ?? null, total_results: s?.total_results ?? null, pages: s?.total_pages ?? null }
		}),
	)
	const counts = countRes.results[0] as { total: number; seen: number }
	const raw = listRes.results as any[]
	const genreNames = (kind: Kind, ids: string | null) => (ids ?? '').split('|').map((g) => genreNameOf(kind, Number(g))).filter(Boolean).join('|') || null
	const hits: Hit[] = raw.map((r) => ({ id: r.id, media_type: r.media_type, title: r.title, original_title: r.original_title, year: r.year ? String(r.year) : null, poster_path: r.poster_path, overview: '' }))
	const key = (h: { media_type: string; id: number }) => `${h.media_type}:${h.id}`
	const byId = new Map(raw.map((r) => [key(r), r]))
	// Regissør og spilletid fra biblioteket eller film_info (hentes fra TMDB og lagres for titler som mangler)
	// Sjangre rettet i filmvinduet vises i stedet for katalogens (punkt 327)
	const edited = new Map<string, string>()
	if (hits.length) {
		const { results } = await c.env.DB.prepare(
			`SELECT media_type, tmdb_id, genres FROM genre_edits WHERE (media_type, tmdb_id) IN (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?))`,
		)
			.bind(JSON.stringify(hits.map((h) => [h.media_type, h.id])))
			.all<{ media_type: string; tmdb_id: number; genres: string }>()
			.catch(() => ({ results: [] as { media_type: string; tmdb_id: number; genres: string }[] }))
		for (const e of results) edited.set(`${e.media_type}:${e.tmdb_id}`, e.genres.split('|').map((g) => g.trim()).filter(Boolean).join('|'))
	}
	const rows = await fillDirectors(c, (await withLibrary(c, hits)).map((h) => ({ ...h, genres: edited.get(key(h)) ?? genreNames(h.media_type as Kind, byId.get(key(h))?.genre_ids) })), 'id')
	const m = await myMarks(c, rows.map((h) => ({ media_type: h.media_type as Kind, id: h.id })))
	const total = q.hideSeen ? counts.total - counts.seen : counts.total
	return c.json({
		catalog,
		total, // antall filmer som vises med filtrene (uten sette når de skjules)
		all: counts.total, // antall filmer med filtrene, sette medregnet
		seen: counts.seen,
		offset: q.offset,
		more: q.offset + raw.length < total,
		person,
		results: rows.map((h) => {
			const r = byId.get(key(h))
			return { ...h, ...m(h.media_type as Kind, h.id), providers: String(r?.providers ?? '').split(',').map(Number).filter(Boolean), vote: r?.vote ?? null, release_date: r?.release_date ?? null }
		}),
	})
})

// Henter katalogen til én tjeneste fra TMDB, filmer eller TV-serier (kind), 20 sider per kall. Nettleseren kaller igjen til done = true. Flere kan hente
// samtidig: hvert kall tar neste ledige bolk med sider. Når alle sider er hentet, slettes filmer som ikke lenger er med.
app.post('/api/stream/sync', async (c) => {
	const body = await c.req.json().catch(() => ({}))
	const provider = Number((body as any).provider)
	if (!Number.isInteger(provider) || provider <= 0) return c.json({ error: 'Velg en strømmetjeneste' }, 400)
	const kind: Kind = (body as any).kind === 'tv' ? 'tv' : 'movie'
	const DB = c.env.DB
	const one = `SELECT * FROM stream_progress WHERE provider_id = ?1 AND media_type = ?2`
	const now = new Date()
	let s = (await DB.prepare(one).bind(provider, kind).first<SyncRow>()) ?? undefined
	const fresh = s?.finished_at && now.getTime() - Date.parse(s.finished_at) <= DAY_MS
	if (fresh) return c.json(syncReply(s!, true))
	const abandoned = s && !s.finished_at && now.getTime() - Date.parse(s.started_at) > STALE_RUN_MS
	if (!s || s.finished_at || abandoned) {
		// Ny henting. WHERE hindrer at to som starter samtidig begge nullstiller.
		const run = now.toISOString()
		await DB.prepare(
			`INSERT INTO stream_progress (provider_id, media_type, run_id, next_page, total_pages, total_results, started_at, finished_at) VALUES (?1, ?4, ?2, 1, NULL, NULL, ?2, NULL)
			 ON CONFLICT (provider_id, media_type) DO UPDATE SET run_id = ?2, next_page = 1, total_pages = NULL, total_results = NULL, started_at = ?2, finished_at = NULL
			 WHERE stream_progress.run_id = ?3`,
		)
			.bind(provider, run, s?.run_id ?? '', kind)
			.run()
		s = (await DB.prepare(one).bind(provider, kind).first<SyncRow>())!
	}
	const run = s.run_id
	// Første side alene, så vi vet hvor mange sider det er
	if (s.total_pages == null) {
		const claimed = await DB.prepare(`UPDATE stream_progress SET next_page = 2 WHERE provider_id = ? AND media_type = ? AND run_id = ? AND next_page = 1 AND total_pages IS NULL RETURNING run_id`).bind(provider, kind, run).first()
		if (claimed) {
			let d: any
			try {
				d = await tmdb(c, `/discover/${kind}`, syncParams(provider, 1), 3600)
			} catch {
				await DB.prepare(`UPDATE stream_progress SET next_page = 1 WHERE provider_id = ? AND media_type = ? AND run_id = ?`).bind(provider, kind, run).run()
				return c.json({ error: `Kunne ikke hente ${kind === 'tv' ? 'TV-seriene' : 'filmene'} fra TMDB` }, 502)
			}
			const pages = Math.min(SYNC_MAX_PAGES, Number(d.total_pages) || 0)
			await storeRows(c, provider, kind, run, d.results)
			s = (await DB.prepare(`UPDATE stream_progress SET total_pages = ?, total_results = ? WHERE provider_id = ? AND media_type = ? AND run_id = ? RETURNING *`).bind(pages, Number(d.total_results) || 0, provider, kind, run).first<SyncRow>())!
		} else {
			return c.json(syncReply(s, false)) // en annen holder på med første side
		}
	}
	// Ta neste bolk med sider
	const claim = await DB.prepare(`UPDATE stream_progress SET next_page = next_page + ? WHERE provider_id = ? AND media_type = ? AND run_id = ? AND finished_at IS NULL RETURNING next_page - ? AS start, total_pages`)
		.bind(PAGES_PER_CALL, provider, kind, run, PAGES_PER_CALL)
		.first<{ start: number; total_pages: number }>()
	if (claim && claim.start <= claim.total_pages) {
		const last = Math.min(claim.total_pages, claim.start + PAGES_PER_CALL - 1)
		const pages = Array.from({ length: last - claim.start + 1 }, (_, i) => claim.start + i)
		const got = await Promise.allSettled(pages.map((p) => tmdb(c, `/discover/${kind}`, syncParams(provider, p), 3600)))
		await storeRows(c, provider, kind, run, got.flatMap((g) => (g.status === 'fulfilled' ? (g.value.results ?? []) : [])))
	}
	s = (await DB.prepare(one).bind(provider, kind).first<SyncRow>())!
	if (s.run_id === run && !s.finished_at && s.total_pages != null && s.next_page > s.total_pages) {
		// Alle sider er tatt: filmer fra eldre hentinger som ikke kom med nå, er borte fra tjenesten
		await DB.batch([
			DB.prepare(`UPDATE stream_progress SET finished_at = ? WHERE provider_id = ? AND media_type = ? AND run_id = ?`).bind(new Date().toISOString(), provider, kind, run),
			DB.prepare(`DELETE FROM stream_titles WHERE provider_id = ? AND media_type = ? AND run_id <> ?`).bind(provider, kind, run),
		])
		return c.json(syncReply(s, true))
	}
	return c.json(syncReply(s, false))
})

function syncReply(s: SyncRow, done: boolean) {
	const pages = s.total_pages ?? null
	return { done, pages, fetched: done ? pages : pages == null ? 0 : Math.min(pages, Math.max(0, s.next_page - 1)), total_results: s.total_results ?? null }
}

async function storeRows(c: Ctx, provider: number, kind: Kind, run: string, results: any[]) {
	const rows = (results ?? []).map((r) => catalogRow(r, kind)).filter((r): r is NonNullable<typeof r> => !!r)
	if (!rows.length) return
	const stmt = c.env.DB.prepare(
		`INSERT INTO stream_titles (provider_id, media_type, tmdb_id, title, original_title, year, release_date, poster_path, genre_ids, lang, popularity, vote_average, vote_count, run_id)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (provider_id, media_type, tmdb_id) DO UPDATE SET title = excluded.title, original_title = excluded.original_title, year = excluded.year,
		 release_date = excluded.release_date, poster_path = excluded.poster_path, genre_ids = excluded.genre_ids, lang = excluded.lang,
		 popularity = excluded.popularity, vote_average = excluded.vote_average, vote_count = excluded.vote_count, run_id = excluded.run_id`,
	)
	await c.env.DB.batch(rows.map((r) => stmt.bind(provider, kind, r.tmdb_id, r.title, r.original_title, r.year, r.release_date, r.poster_path, r.genre_ids, r.lang, r.popularity, r.vote_average, r.vote_count, run)))
}

// Merkene alene for noen titler (høyst 100), når filmvinduet lukkes i Stream. TV-serier har type=tv.
app.get('/api/stream/marks', async (c) => {
	const kind: Kind = c.req.query('type') === 'tv' ? 'tv' : 'movie'
	const ids = [...new Set((c.req.query('ids') ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100)
	const m = await myMarks(c, ids.map((id) => ({ media_type: kind, id })))
	return c.json({ results: ids.map((id) => ({ id, ...m(kind, id) })) })
})

// «Strømmes nå» på personsiden (punkt 243): personens filmer og TV-serier som ligger i en lagret katalog,
// med tjenestene de ligger på. Bare tjenester som noen har åpnet i Stream er med.
app.get('/api/stream/person/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	const p = await personTitles(c, id)
	if (!p) return c.json({ error: 'Fant ikke personen hos TMDB' }, 502)
	const part = (k: Kind) => (p.ids[k].length ? `(media_type = '${k}' AND tmdb_id IN (${p.ids[k].join(',')}))` : '')
	const cond = KINDS.map(part).filter(Boolean).join(' OR ')
	if (!cond) return c.json({ results: [] })
	const { results } = await c.env.DB.prepare(
		`SELECT media_type, tmdb_id AS id, MAX(title) AS title, MAX(year) AS year, MAX(poster_path) AS poster_path, MAX(popularity) AS pop, group_concat(provider_id) AS providers
		 FROM stream_titles WHERE ${cond} GROUP BY media_type, tmdb_id ORDER BY pop DESC LIMIT 200`,
	).all<any>()
	return c.json({ results: results.map(({ pop: _p, ...r }) => ({ ...r, year: r.year ? String(r.year) : null, providers: String(r.providers ?? '').split(',').map(Number).filter(Boolean) })) })
})

// Filmene og TV-seriene en person har regissert, spilt i, skrevet eller fotografert (TMDB combined_credits, et døgn).
// Opptredener som seg selv (talkshow, dokumentarer om andre) regnes ikke med.
async function personTitles(c: Ctx, id: number): Promise<{ name: string; ids: Record<Kind, number[]> } | null> {
	try {
		const [d, info] = await Promise.all([tmdb(c, `/person/${id}/combined_credits`, { language: 'en-US' }, 86400), tmdb(c, `/person/${id}`, { language: 'en-US' }, 86400)])
		const ids: Record<Kind, Set<number>> = { movie: new Set(), tv: new Set() }
		const self = /^(self|himself|herself|themselves)\b/i
		for (const role of ROLES)
			for (const t of peopleInRole(d, role)) {
				if (role === 'actor' && self.test(String(t.character ?? ''))) continue
				if ((t.media_type === 'movie' || t.media_type === 'tv') && Number.isInteger(t.id) && t.id > 0) ids[t.media_type as Kind].add(t.id)
			}
		return { name: String(info?.name ?? ''), ids: { movie: [...ids.movie], tv: [...ids.tv] } }
	} catch {
		return null
	}
}

// Om den innloggede har sett titlene (eller gitt karakter), har dem på Vil se, og egen karakter
async function myMarks(c: Ctx, items: { media_type: Kind; id: number }[]) {
	const me = await getIdentity(c)
	const seen = new Set<string>()
	const want = new Set<string>()
	const mine = new Map<string, number>()
	const k = (t: string, id: number) => `${t}:${id}`
	if (me && items.length) {
		const ids = JSON.stringify(items.map((i) => [i.media_type, i.id]))
		const pick = `(media_type, tmdb_id) IN (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?2))`
		const [s, w, r] = await c.env.DB.batch([
			c.env.DB.prepare(`SELECT media_type, tmdb_id FROM seen_films WHERE username = ?1 AND ${pick}`).bind(me, ids),
			c.env.DB.prepare(`SELECT media_type, tmdb_id FROM watchlist WHERE username = ?1 AND ${pick}`).bind(me, ids),
			c.env.DB.prepare(`SELECT media_type, tmdb_id, rating FROM ratings WHERE username = ?1 AND ${pick}`).bind(me, ids),
		])
		for (const x of s.results as any[]) seen.add(k(x.media_type, x.tmdb_id))
		for (const x of w.results as any[]) want.add(k(x.media_type, x.tmdb_id))
		for (const x of r.results as any[]) mine.set(k(x.media_type, x.tmdb_id), x.rating)
	}
	return (t: Kind, id: number) => ({ seen: seen.has(k(t, id)) || mine.has(k(t, id)), want: want.has(k(t, id)), my_rating: mine.get(k(t, id)) ?? null })
}

export default app
