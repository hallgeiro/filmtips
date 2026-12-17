// Henting av strømmekatalogene fra TMDB (punkt 229, 243), brukt både av /api/stream/sync (nettleseren) og av
// nattjobben (punkt 393). Nattjobben fornyer katalogene som er over 20 timer gamle, så ingen må vente på dem om dagen.
// Nettleseren henter selv bare kataloger som mangler eller er over tre døgn gamle (natthentingen har da feilet).
import type { Bindings, Ctx } from './typer'
import { catalogRow, syncParams, SYNC_MAX_PAGES, type Kind } from './strom'
import { tmdb } from './tmdb'

const HOUR_MS = 3600 * 1000
export const CLIENT_MAX_AGE_MS = 72 * HOUR_MS // eldre enn dette: nettleseren henter katalogen selv
export const NIGHT_MAX_AGE_MS = 20 * HOUR_MS // eldre enn dette: nattjobben fornyer katalogen
export const STALE_RUN_MS = 30 * 60 * 1000 // en henting som ikke er ferdig etter 30 minutter, startes på nytt
export const PAGES_PER_CALL = 20 // sider fra TMDB per steg (20 deloppslag)
// Sider fra TMDB per nattkjøring. Workers Paid tillater 1000 deloppslag per kjøring; D1-kallene kommer i tillegg.
export const NIGHT_PAGES_PER_RUN = 600
// Nattjobben kjører hver time kl. 00:53–05:53 UTC (wrangler.jsonc). Må være lik cron-linjen der.
export const STREAM_CRON = '53 0-5 * * *'

export type SyncRow = { provider_id: number; media_type: Kind; run_id: string; next_page: number; total_pages: number | null; total_results: number | null; started_at: string; finished_at: string | null }
export type SyncReply = { done: boolean; pages: number | null; fetched: number | null; total_results: number | null }

// Status for katalogen til en tjeneste: ready (hentet siste tre døgn), stale (eldre, vises mens den fornyes),
// syncing (hentes nå, første gang) eller missing (aldri hentet)
export function syncState(s: SyncRow | undefined, now: number) {
	if (!s) return 'missing'
	if (s.finished_at) return now - Date.parse(s.finished_at) > CLIENT_MAX_AGE_MS ? 'stale' : 'ready'
	return 'syncing'
}

export function syncReply(s: SyncRow, done: boolean): SyncReply {
	const pages = s.total_pages ?? null
	return { done, pages, fetched: done ? pages : pages == null ? 0 : Math.min(pages, Math.max(0, s.next_page - 1)), total_results: s.total_results ?? null }
}

// Ett steg i hentingen av katalogen til én tjeneste, filmer eller TV-serier (kind): første side alene, deretter 20 sider
// om gangen. Kalles igjen til done = true. Flere kan hente samtidig: hvert steg tar neste ledige bolk med sider. Når alle
// sider er hentet, slettes titler som ikke lenger er med. En katalog hentet innen maxAge regnes som ferdig.
// pages = antall sider hentet fra TMDB i steget (nattjobben teller dem).
export async function syncStep(c: Ctx, provider: number, kind: Kind, maxAge: number): Promise<{ reply: SyncReply; pages: number } | { error: string }> {
	const DB = c.env.DB
	const one = `SELECT * FROM stream_progress WHERE provider_id = ?1 AND media_type = ?2`
	const now = new Date()
	let s = (await DB.prepare(one).bind(provider, kind).first<SyncRow>()) ?? undefined
	const fresh = s?.finished_at && now.getTime() - Date.parse(s.finished_at) <= maxAge
	if (fresh) return { reply: syncReply(s!, true), pages: 0 }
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
	let pages = 0
	// Første side alene, så vi vet hvor mange sider det er
	if (s.total_pages == null) {
		const claimed = await DB.prepare(`UPDATE stream_progress SET next_page = 2 WHERE provider_id = ? AND media_type = ? AND run_id = ? AND next_page = 1 AND total_pages IS NULL RETURNING run_id`).bind(provider, kind, run).first()
		if (!claimed) return { reply: syncReply(s, false), pages: 0 } // en annen holder på med første side
		let d: any
		try {
			d = await tmdb(c, `/discover/${kind}`, syncParams(provider, 1), 3600)
		} catch {
			await DB.prepare(`UPDATE stream_progress SET next_page = 1 WHERE provider_id = ? AND media_type = ? AND run_id = ?`).bind(provider, kind, run).run()
			return { error: `Kunne ikke hente ${kind === 'tv' ? 'TV-seriene' : 'filmene'} fra TMDB` }
		}
		pages = 1
		const total = Math.min(SYNC_MAX_PAGES, Number(d.total_pages) || 0)
		await storeRows(c, provider, kind, run, d.results)
		s = (await DB.prepare(`UPDATE stream_progress SET total_pages = ?, total_results = ? WHERE provider_id = ? AND media_type = ? AND run_id = ? RETURNING *`).bind(total, Number(d.total_results) || 0, provider, kind, run).first<SyncRow>())!
	}
	// Ta neste bolk med sider
	const claim = await DB.prepare(`UPDATE stream_progress SET next_page = next_page + ? WHERE provider_id = ? AND media_type = ? AND run_id = ? AND finished_at IS NULL RETURNING next_page - ? AS start, total_pages`)
		.bind(PAGES_PER_CALL, provider, kind, run, PAGES_PER_CALL)
		.first<{ start: number; total_pages: number }>()
	if (claim && claim.start <= claim.total_pages) {
		const last = Math.min(claim.total_pages, claim.start + PAGES_PER_CALL - 1)
		const list = Array.from({ length: last - claim.start + 1 }, (_, i) => claim.start + i)
		const got = await Promise.allSettled(list.map((p) => tmdb(c, `/discover/${kind}`, syncParams(provider, p), 3600)))
		pages += list.length
		await storeRows(c, provider, kind, run, got.flatMap((g) => (g.status === 'fulfilled' ? (g.value.results ?? []) : [])))
	}
	s = (await DB.prepare(one).bind(provider, kind).first<SyncRow>())!
	if (s.run_id === run && !s.finished_at && s.total_pages != null && s.next_page > s.total_pages) {
		// Alle sider er tatt: titler fra eldre hentinger som ikke kom med nå, er borte fra tjenesten
		await DB.batch([
			DB.prepare(`UPDATE stream_progress SET finished_at = ? WHERE provider_id = ? AND media_type = ? AND run_id = ?`).bind(new Date().toISOString(), provider, kind, run),
			DB.prepare(`DELETE FROM stream_titles WHERE provider_id = ? AND media_type = ? AND run_id <> ?`).bind(provider, kind, run),
		])
		return { reply: syncReply(s, true), pages }
	}
	return { reply: syncReply(s, false), pages }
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

// Nattjobben (punkt 393): fornyer katalogene som noen har åpnet i Stream (har en rad i stream_progress) og som er over
// 20 timer gamle, eldste først, til `budget` sider fra TMDB er brukt. En katalog som ikke blir ferdig, fortsetter neste
// time (den står da som påbegynt, og steget tar neste bolk). Returnerer antall sider hentet og kataloger fornyet.
export async function nightlyStream(env: Bindings, budget = NIGHT_PAGES_PER_RUN): Promise<{ pages: number; finished: number }> {
	const c = { env } as unknown as Ctx
	const cutoff = new Date(Date.now() - NIGHT_MAX_AGE_MS).toISOString()
	const { results } = await env.DB.prepare(
		`SELECT provider_id, media_type FROM stream_progress WHERE finished_at IS NULL OR finished_at < ? ORDER BY finished_at IS NOT NULL, COALESCE(finished_at, started_at)`,
	)
		.bind(cutoff)
		.all<{ provider_id: number; media_type: Kind }>()
	let pages = 0
	let finished = 0
	for (const r of results) {
		// Hvert steg bruker høyst 21 sider; stopp før budsjettet sprenges
		for (let i = 0; i < 100 && pages + PAGES_PER_CALL + 1 <= budget; i++) {
			const step = await syncStep(c, r.provider_id, r.media_type, NIGHT_MAX_AGE_MS).catch((e) => ({ error: String(e) }))
			if ('error' in step) {
				console.error('Stream-natt', r.provider_id, r.media_type, step.error)
				break
			}
			pages += step.pages
			if (step.reply.done) {
				finished++
				break
			}
			if (!step.pages) break // en annen (nettleseren) holder på med katalogen
		}
		if (pages + PAGES_PER_CALL + 1 > budget) break
	}
	return { pages, finished }
}
