import { tmdb } from './tmdb'
import type { Bindings, Ctx } from './typer'

// ---------- IMDb-karakterer (punkt 295) ----------
// Snittkarakter og antall stemmer fra IMDbs egne datasett (title.ratings.tsv.gz på datasets.imdbws.com, oppdateres daglig).
// Datasettet er til personlig og ikke-kommersiell bruk, og kilden skal oppgis: «Information courtesy of IMDb
// (https://www.imdb.com). Used with permission.» (står på Hjelp-siden og i filmvinduet).
//
// To tabeller:
//   imdb_ids     – TMDB-id → IMDb-id (tt…), hentet fra TMDB (`/movie/:id/external_ids`). '' = TMDB har ingen IMDb-id.
//   imdb_ratings – karakter og stemmer per IMDb-id. Bare titler som finnes i imdb_ids (filmene i appen og titler som er
//                  vist i Søk eller Stream), pluss titler med minst POPULAR_VOTES stemmer, så vanlige søketreff også får
//                  karakter. Hele datasettet har over 1,5 millioner rader; det lagres ikke.
// Nattjobben (cron 41 4 * * *, se src/index.ts) henter IMDb-id for opptil BACKFILL_PER_RUN filmer som mangler, og laster så
// ned datasettet og oppdaterer imdb_ratings. Admin kan gjøre det samme straks med «⭐ IMDb-karakterer» (admin-raden).

export const IMDB_CRON = '41 4 * * *' // må være lik den andre cron-linjen i wrangler.jsonc
export const IMDB_DATASET = 'https://datasets.imdbws.com/title.ratings.tsv.gz'
export const POPULAR_VOTES = 10000
export const BACKFILL_PER_RUN = 800 // TMDB-oppslag per nattjobb (godt under grensen for deloppslag per kjøring)
const IMDB_ID = /^tt\d{6,10}$/

// Alle filmer i appen: Sett, Vil se, lister, anbefalinger og biblioteket (samme utvalg som «Hent filminfo»)
const APP_FILMS = `SELECT media_type, tmdb_id FROM seen_films UNION SELECT media_type, tmdb_id FROM watchlist
	  UNION SELECT media_type, tmdb_id FROM film_list_items UNION SELECT 'movie', tmdb_id FROM recommendations
	  UNION SELECT media_type, tmdb_id FROM library WHERE tmdb_id IS NOT NULL`
export const IMDB_TODO = `FROM (${APP_FILMS}) x WHERE x.media_type IN ('movie', 'tv') AND x.tmdb_id > 0
	AND NOT EXISTS (SELECT 1 FROM imdb_ids i WHERE i.media_type = x.media_type AND i.tmdb_id = x.tmdb_id)`

type Kind = 'movie' | 'tv'
const envCtx = (env: Bindings) => ({ env }) as unknown as Ctx

// IMDb-id fra TMDB. null = TMDB svarte ikke (prøves igjen senere), '' = TMDB har ingen IMDb-id
export async function imdbIdFromTmdb(env: Bindings, kind: Kind, id: number): Promise<string | null> {
	try {
		const d = await tmdb(envCtx(env), `/${kind}/${id}/external_ids`, {}, 86400)
		const v = String(d?.imdb_id ?? '').toLowerCase()
		return IMDB_ID.test(v) ? v : ''
	} catch {
		return null
	}
}

// Henter og lagrer IMDb-id for titlene, `parallel` om gangen. Gir antallet som ble lagret.
export async function storeImdbIds(env: Bindings, items: { media_type: string; tmdb_id: number }[], parallel = 8): Promise<number> {
	let saved = 0
	for (let i = 0; i < items.length; i += parallel) {
		const part = items.slice(i, i + parallel)
		const found = await Promise.all(
			part.map(async (r) => {
				const kind: Kind = r.media_type === 'tv' ? 'tv' : 'movie'
				const imdb = await imdbIdFromTmdb(env, kind, r.tmdb_id)
				return imdb === null ? null : { kind, id: r.tmdb_id, imdb }
			}),
		)
		const stmts = found
			.filter((f): f is { kind: Kind; id: number; imdb: string } => !!f)
			.map((f) =>
				env.DB.prepare(
					`INSERT INTO imdb_ids (media_type, tmdb_id, imdb_id, fetched_at) VALUES (?, ?, ?, datetime('now'))
					 ON CONFLICT (media_type, tmdb_id) DO UPDATE SET imdb_id = excluded.imdb_id, fetched_at = excluded.fetched_at`,
				).bind(f.kind, f.id, f.imdb),
			)
		if (stmts.length) await env.DB.batch(stmts)
		saved += stmts.length
	}
	return saved
}

export async function backfillImdbIds(env: Bindings, limit: number): Promise<{ done: number; left: number }> {
	const { results } = await env.DB.prepare(`SELECT x.media_type, x.tmdb_id ${IMDB_TODO} LIMIT ?`).bind(limit).all<{ media_type: string; tmdb_id: number }>()
	const done = await storeImdbIds(env, results)
	const left = await env.DB.prepare(`SELECT COUNT(*) AS n ${IMDB_TODO}`).first<{ n: number }>()
	return { done, left: left?.n ?? 0 }
}

// Leser datasettet (gzip-komprimert TSV: tconst, averageRating, numVotes) og gir radene som skal lagres:
// titler i `wanted`, og titler med minst `minVotes` stemmer. Leses som en strøm, så hele filen aldri ligger i minnet.
export async function parseRatings(body: ReadableStream<Uint8Array>, wanted: Set<string>, minVotes = POPULAR_VOTES): Promise<[string, number, number][]> {
	const out: [string, number, number][] = []
	const reader = body.pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader()
	let rest = ''
	let first = true
	const line = (s: string) => {
		if (first) {
			first = false
			if (s.startsWith('tconst')) return
		}
		const a = s.indexOf('\t')
		if (a < 0) return
		const b = s.indexOf('\t', a + 1)
		if (b < 0) return
		const id = s.slice(0, a)
		const votes = parseInt(s.slice(b + 1), 10)
		if (!(votes >= minVotes) && !wanted.has(id)) return
		const rating = parseFloat(s.slice(a + 1, b))
		if (!IMDB_ID.test(id) || !(rating >= 1 && rating <= 10) || !(votes > 0)) return
		out.push([id, rating, votes])
	}
	for (;;) {
		const { done, value } = await reader.read()
		if (done) break
		const text = rest + value
		let start = 0
		for (let nl = text.indexOf('\n'); nl >= 0; nl = text.indexOf('\n', start)) {
			line(text.slice(start, nl).replace(/\r$/, ''))
			start = nl + 1
		}
		rest = text.slice(start)
	}
	if (rest) line(rest)
	return out
}

// Laster ned datasettet og oppdaterer imdb_ratings. Alle rader som leses, får nytt tidsstempel (rundt 50 000 skrivinger per
// natt, godt innenfor D1-kvoten), så rader som ikke var med denne gangen kan fjernes etterpå.
export async function refreshImdbRatings(env: Bindings, source = IMDB_DATASET): Promise<{ rows: number; wanted: number }> {
	const res = await fetch(source)
	if (!res.ok || !res.body) throw new Error(`IMDb-datasettet svarte ${res.status}`)
	const { results } = await env.DB.prepare(`SELECT DISTINCT imdb_id FROM imdb_ids WHERE imdb_id <> ''`).all<{ imdb_id: string }>()
	const wanted = new Set(results.map((r) => r.imdb_id))
	const rows = await parseRatings(res.body, wanted)
	const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ') // samme form som datetime('now')
	const CHUNK = 1000
	const stmts: D1PreparedStatement[] = []
	for (let i = 0; i < rows.length; i += CHUNK)
		stmts.push(
			env.DB.prepare(
				`INSERT INTO imdb_ratings (imdb_id, rating, votes, updated_at)
				 SELECT json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'), json_extract(j.value, '$[2]'), ? FROM json_each(?) j WHERE 1
				 ON CONFLICT (imdb_id) DO UPDATE SET rating = excluded.rating, votes = excluded.votes, updated_at = excluded.updated_at`,
			).bind(stamp, JSON.stringify(rows.slice(i, i + CHUNK))),
		)
	for (let i = 0; i < stmts.length; i += 20) await env.DB.batch(stmts.slice(i, i + 20))
	// Titler som ikke var med denne gangen (falt under grensen, eller borte fra datasettet) og ikke er i appen, fjernes
	await env.DB.prepare(`DELETE FROM imdb_ratings WHERE updated_at < ? AND imdb_id <> '_hentet' AND imdb_id NOT IN (SELECT imdb_id FROM imdb_ids)`).bind(stamp).run()
	await env.DB.prepare(
		`INSERT INTO imdb_ratings (imdb_id, rating, votes, updated_at) VALUES ('_hentet', 0, ?, datetime('now'))
		 ON CONFLICT (imdb_id) DO UPDATE SET votes = excluded.votes, updated_at = excluded.updated_at`,
	)
		.bind(rows.length)
		.run()
	return { rows: rows.length, wanted: wanted.size }
}

// Titlene i Stream-katalogen (punkt 328) som mangler IMDb-id. Tas etter filmene i appen, med det som er igjen av nattens kvote,
// så små strømmefilmer får id og dermed karakter fra datasettet samme natt (de med under 10 000 stemmer lagres bare når id-en er kjent).
const STREAM_TODO = `FROM (SELECT DISTINCT media_type, tmdb_id FROM stream_titles) x WHERE x.media_type IN ('movie', 'tv')
	AND NOT EXISTS (SELECT 1 FROM imdb_ids i WHERE i.media_type = x.media_type AND i.tmdb_id = x.tmdb_id)`
export async function backfillStreamImdbIds(env: Bindings, limit: number): Promise<number> {
	if (limit <= 0) return 0
	const { results } = await env.DB.prepare(`SELECT x.media_type, x.tmdb_id ${STREAM_TODO} LIMIT ?`).bind(limit).all<{ media_type: string; tmdb_id: number }>()
	return storeImdbIds(env, results)
}

// Gir et sammendrag til nattrapporten (punkt 508): nye IMDb-id-er, hvor mange som gjenstår, karakterer lest og feil
export async function nightlyImdb(env: Bindings) {
	const feil: string[] = []
	const app = await backfillImdbIds(env, BACKFILL_PER_RUN).catch((e) => (console.error('IMDb-id', e), feil.push(`IMDb-id: ${(e as Error).message}`), { done: BACKFILL_PER_RUN, left: 0 }))
	const strom = await backfillStreamImdbIds(env, BACKFILL_PER_RUN - app.done).catch((e) => (console.error('IMDb-id (Stream)', e), feil.push(`IMDb-id (Stream): ${(e as Error).message}`), 0))
	const karakterer = await refreshImdbRatings(env).catch((e) => (console.error('IMDb-karakterer', e), feil.push(`IMDb-karakterer: ${(e as Error).message}`), null))
	return { ider: app.done, igjen: app.left, strom, karakterer: karakterer?.rows ?? 0, ...(feil.length ? { feil: feil.join(' ') } : {}) }
}

// Karakterer for titlene i `keys` («movie:603»). Titler uten kjent IMDb-id slås opp hos TMDB (høyst `fresh` nye), så
// søketreff og strømmetitler også får karakter. Gir { «movie:603»: { imdb: 'tt0133093', rating: 8.7, votes: 2100000 } }.
export type ImdbRating = { imdb: string; rating: number | null; votes: number | null }
export async function ratingsFor(env: Bindings, keys: { kind: Kind; id: number }[], fresh = 24): Promise<Record<string, ImdbRating>> {
	return (await ratingsMedVenter(env, keys, fresh)).ratings
}

// Som ratingsFor, men sier også hvilke titler som ikke ble slått opp hos TMDB i dette kallet (`pending`: over grensen på
// `fresh` nye, eller TMDB svarte ikke). Klienten spør om dem igjen (punkt 328). Før ble de regnet som «uten karakter»,
// så lange lister som Stream fikk merke bare på de 24 første ukjente titlene.
export async function ratingsMedVenter(env: Bindings, keys: { kind: Kind; id: number }[], fresh = 24): Promise<{ ratings: Record<string, ImdbRating>; pending: string[] }> {
	const q = () =>
		env.DB.prepare(
			`SELECT i.media_type, i.tmdb_id, i.imdb_id, r.rating, r.votes FROM json_each(?) j
			 JOIN imdb_ids i ON i.media_type = json_extract(j.value, '$[0]') AND i.tmdb_id = json_extract(j.value, '$[1]')
			 LEFT JOIN imdb_ratings r ON r.imdb_id = i.imdb_id
			 WHERE i.imdb_id <> ''`,
		)
			.bind(JSON.stringify(keys.map((k) => [k.kind, k.id])))
			.all<{ media_type: string; tmdb_id: number; imdb_id: string; rating: number | null; votes: number | null }>()
	const known = await env.DB.prepare(
		`SELECT i.media_type, i.tmdb_id FROM json_each(?) j JOIN imdb_ids i ON i.media_type = json_extract(j.value, '$[0]') AND i.tmdb_id = json_extract(j.value, '$[1]')`,
	)
		.bind(JSON.stringify(keys.map((k) => [k.kind, k.id])))
		.all<{ media_type: string; tmdb_id: number }>()
	const have = new Set(known.results.map((r) => `${r.media_type}:${r.tmdb_id}`))
	const missing = keys.filter((k) => !have.has(`${k.kind}:${k.id}`)).slice(0, fresh)
	const tried = new Set(missing.map((k) => `${k.kind}:${k.id}`))
	let stored = missing.length
	if (missing.length) stored = await storeImdbIds(env, missing.map((k) => ({ media_type: k.kind, tmdb_id: k.id })), 12)
	const { results } = await q()
	const out: Record<string, ImdbRating> = {}
	for (const r of results) out[`${r.media_type}:${r.tmdb_id}`] = { imdb: r.imdb_id, rating: r.rating ?? null, votes: r.votes ?? null }
	// Ikke prøvd ennå, eller prøvd uten svar fra TMDB (da ble færre lagret enn prøvd)
	const failed = stored < tried.size ? await env.DB.prepare(
		`SELECT i.media_type, i.tmdb_id FROM json_each(?) j JOIN imdb_ids i ON i.media_type = json_extract(j.value, '$[0]') AND i.tmdb_id = json_extract(j.value, '$[1]')`,
	)
		.bind(JSON.stringify(missing.map((k) => [k.kind, k.id])))
		.all<{ media_type: string; tmdb_id: number }>()
		.then((r) => { const ok = new Set(r.results.map((x) => `${x.media_type}:${x.tmdb_id}`)); return [...tried].filter((k) => !ok.has(k)) }) : []
	const pending = [...keys.map((k) => `${k.kind}:${k.id}`).filter((k) => !have.has(k) && !tried.has(k)), ...failed]
	return { ratings: out, pending }
}
