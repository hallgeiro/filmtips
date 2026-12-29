import { genreEdit, genreRules, stripGenres } from './sjangre'
import { tmdb } from './tmdb'
import type { Ctx } from './typer'
import { taggerKolonne } from './alletagger'
import { sendteSesonger } from './sesonger'

// ---------- Regissør, spilletid og sjangre ----------
// Regissør(er), spilletid og sjangre til listevisninger: fra biblioteket når filmen finnes der, ellers fra tabellen `film_info`
// (punkt 180), og til slutt fra TMDB i ett oppslag (`/movie/:id?append_to_response=credits`, eller `/tv/:id` med `created_by`).
// TMDB-svar lagres i `film_info`, så de ikke hentes på nytt. Maks 15 nye TMDB-oppslag per forespørsel; resten fylles ved neste
// innlasting, eller alt på én gang med «🏷 Hent filminfo» (admin).
export type FilmInfo = { director: string; runtime: number | null; genres: string; seasons?: number | null; episodes?: number | null } // director «A|B», genres «A | B» ('' = ingen funnet)
// TV-serier (punkt 248): antall sesonger og episoder, vist i stedet for spilletiden til én episode. NULL = ikke hentet ennå.
// Land, originalspråk og TMDB-snitt (punkt 195) lagres også i film_info. Land og snitt brukes av statistikken (src/statistikk.ts);
// originalspråket også av språknedtrekket over listene og Bibliotek (punkt 219)
export const infoCache = new Map<string, FilmInfo>() // `${kind}:${id}`

// TMDB sine TV-sjangre er sammensatte («Action & Adventure», «Sci-Fi & Fantasy»); de deles, så de passer med filmsjangrene
export const GENRE_SPLIT: Record<string, string[]> = {
	'Action & Adventure': ['Action', 'Adventure'],
	'Sci-Fi & Fantasy': ['Science Fiction', 'Fantasy'],
	'War & Politics': ['War', 'Politics'],
}
export const tmdbGenres = (list: any[] | undefined): string =>
	[...new Set(((list ?? []) as any[]).flatMap((g) => GENRE_SPLIT[g?.name] ?? [String(g?.name ?? '').trim()]).filter(Boolean))].join(' | ')

// Kolonnene runtime, director, genres, language (originalspråk fra film_info, punkt 219), imdb_rating (IMDb-snitt, punkt 300) og info_at til listespørringer (Sett, Vil se, lister): biblioteket først, så film_info.
// Tabellaliaset `a` må ha tmdb_id og media_type, og spørringen må ha `filmInfoJoin(a)`.
export const filmInfoCols = (a: string) => `COALESCE((SELECT MAX(l.runtime) FROM library l WHERE l.tmdb_id = ${a}.tmdb_id AND l.media_type = ${a}.media_type), fi.runtime) AS runtime,
		        COALESCE((SELECT MAX(l.director) FROM library l WHERE l.tmdb_id = ${a}.tmdb_id AND l.media_type = ${a}.media_type AND l.director <> ''), NULLIF(fi.director, '')) AS director,
		        COALESCE((SELECT MAX(l.genres) FROM library l WHERE l.tmdb_id = ${a}.tmdb_id AND l.media_type = ${a}.media_type AND l.genres <> ''), NULLIF(fi.genres, '')) AS genres,
		        NULLIF(fi.language, '') AS language, fi.seasons AS seasons, fi.episodes AS episodes,
		        ${taggerKolonne(`${a}.media_type`, `${a}.tmdb_id`)} AS tags,
		        (SELECT ir.rating FROM imdb_ids ii JOIN imdb_ratings ir ON ir.imdb_id = ii.imdb_id WHERE ii.media_type = ${a}.media_type AND ii.tmdb_id = ${a}.tmdb_id) AS imdb_rating,
		        fi.fetched_at AS info_at,`
export const filmInfoJoin = (a: string) => `LEFT JOIN film_info fi ON fi.media_type = ${a}.media_type AND fi.tmdb_id = ${a}.tmdb_id`

export async function filmInfoFor(c: Ctx, kind: 'movie' | 'tv', id: number): Promise<FilmInfo | null> {
	const key = `${kind}:${id}`
	const hit = infoCache.get(key)
	if (hit && !(kind === 'tv' && hit.seasons == null)) return hit
	try {
		let names: string[], runtime: number | null, lands: string[]
		let seasons: number | null = null
		let episodes: number | null = null
		let d: any
		if (kind === 'tv') {
			d = await tmdb(c, `/tv/${id}`, {}, 86400)
			names = ((d.created_by ?? []) as any[]).map((p) => p.name)
			runtime = Number(d.episode_run_time?.[0]) || null
			lands = (d.origin_country ?? []) as string[]
			// Bare sesonger som er sendt (punkt 487): TMDB teller også annonserte sesonger i number_of_seasons
			const s = sendteSesonger(d)
			seasons = s.utgitt
			episodes = s.episoder ?? Math.max(0, Math.round(Number(d.number_of_episodes) || 0))
		} else {
			d = await tmdb(c, `/movie/${id}`, { append_to_response: 'credits' }, 86400)
			names = ((d.credits?.crew ?? []) as any[]).filter((p) => p.job === 'Director').map((p) => p.name)
			runtime = Number(d.runtime) || null
			lands = ((d.production_countries ?? []) as any[]).map((p) => p?.iso_3166_1)
		}
		const value: FilmInfo = { director: [...new Set(names.filter(Boolean))].join('|'), runtime, genres: tmdbGenres(d.genres), seasons, episodes }
		// Sjangre som en bruker har rettet (punkt 246), gjelder foran TMDB
		const edit = await genreEdit(c, kind, id)
		if (edit) value.genres = edit.genres
		// Sjangre som er flyttet til tagger eller fjernet (punkt 258)
		const rules = await genreRules(c)
		const stripped = stripGenres(value.genres, rules)
		value.genres = stripped.genres
		for (const t of stripped.tags)
			await c.env.DB.prepare(`INSERT OR IGNORE INTO film_tags (media_type, tmdb_id, tag, added_by) VALUES (?, ?, ?, 'regel')`).bind(kind, id, t).run().catch(() => {})
		// Land som ISO-koder «US|GB» ('' = ingen oppgitt), originalspråk «en», TMDB-snitt 0–10 og antall stemmer
		const countries = [...new Set(lands.map((x) => String(x ?? '').toUpperCase()).filter((x) => /^[A-Z]{2}$/.test(x)))].join('|')
		const language = /^[a-z]{2,3}$/.test(String(d.original_language ?? '')) ? String(d.original_language) : ''
		const votes = Math.max(0, Math.round(Number(d.vote_count) || 0))
		const vote = votes && Number(d.vote_average) > 0 ? Math.round(Number(d.vote_average) * 100) / 100 : null
		infoCache.set(key, value)
		await c.env.DB.prepare(
			`INSERT INTO film_info (media_type, tmdb_id, genres, director, runtime, countries, language, vote, votes, seasons, episodes, fetched_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
			 ON CONFLICT (media_type, tmdb_id) DO UPDATE SET genres = excluded.genres, director = excluded.director, runtime = excluded.runtime,
			   countries = excluded.countries, language = excluded.language, vote = excluded.vote, votes = excluded.votes,
			   seasons = excluded.seasons, episodes = excluded.episodes, fetched_at = excluded.fetched_at`,
		)
			.bind(kind, id, value.genres, value.director, value.runtime, countries, language, vote, votes, seasons, episodes)
			.run()
			.catch(() => {})
		return value
	} catch {
		return null
	}
}

// Setter `director` («A|B»), `runtime` (minutter) og `genres` («A | B», bare der feltet finnes i raden) på rader som mangler dem.
// `idKey` er feltet med TMDB-id (`id` i søketreff, ellers `tmdb_id`). Rader med feltet `info_at` er allerede slått sammen med
// `film_info` i spørringen; har den en verdi, er filmen hentet før og hentes ikke på nytt.
export async function fillDirectors(c: Ctx, rows: any[], idKey: 'id' | 'tmdb_id' = 'tmdb_id') {
	const kindOf = (r: any): 'movie' | 'tv' => (r.media_type === 'tv' ? 'tv' : 'movie')
	// TV-serier uten antall sesonger/episoder hentes også, selv om de er hentet før (punkt 248)
	const lacksTv = (r: any) => kindOf(r) === 'tv' && r.seasons == null
	const lacks = (r: any) => typeof r[idKey] === 'number' && r[idKey] > 0 && (((!r.director || !r.runtime || ('genres' in r && !r.genres)) && !r.info_at) || lacksTv(r))
	const apply = (r: any, v: FilmInfo) => {
		if (kindOf(r) === 'tv' && r.seasons == null && v.seasons != null) Object.assign(r, { seasons: v.seasons, episodes: v.episodes ?? null })
		if (!r.director && v.director) r.director = v.director
		if (!r.runtime && v.runtime) r.runtime = v.runtime
		if ('genres' in r && !r.genres && v.genres) r.genres = v.genres
		if ('info_at' in r) r.info_at = r.info_at || 'cache'
	}
	// Først fra film_info for rader som ikke er slått sammen med tabellen i spørringen (søk, personsider, anbefalinger)
	const unjoined = rows.filter((r) => lacks(r) && !('info_at' in r) && !infoCache.has(`${kindOf(r)}:${r[idKey]}`))
	for (const kind of ['movie', 'tv'] as const) {
		const ids = [...new Set(unjoined.filter((r) => kindOf(r) === kind).map((r) => r[idKey] as number))].slice(0, 2000)
		if (!ids.length) continue
		const { results } = await c.env.DB.prepare(`SELECT tmdb_id, genres, director, runtime, seasons, episodes FROM film_info WHERE media_type = ? AND tmdb_id IN (SELECT value FROM json_each(?))`)
			.bind(kind, JSON.stringify(ids))
			.all<{ tmdb_id: number; genres: string | null; director: string | null; runtime: number | null; seasons: number | null; episodes: number | null }>()
			.catch(() => ({ results: [] as any[] }))
		for (const f of results) infoCache.set(`${kind}:${f.tmdb_id}`, { director: f.director ?? '', runtime: f.runtime ?? null, genres: f.genres ?? '', seasons: f.seasons ?? null, episodes: f.episodes ?? null })
	}
	const todo = new Map<string, any>()
	for (const r of rows) {
		if (!lacks(r)) continue
		const k = `${kindOf(r)}:${r[idKey]}`
		const known = infoCache.get(k)
		if (!known || (lacksTv(r) && known.seasons == null)) todo.set(k, r)
	}
	await Promise.all([...todo.values()].slice(0, 15).map((r) => filmInfoFor(c, kindOf(r), r[idKey])))
	for (const r of rows) {
		if (!lacks(r)) continue
		const v = infoCache.get(`${kindOf(r)}:${r[idKey]}`)
		if (v) apply(r, v)
	}
	for (const r of rows) delete r.info_at // bare til bruk her
	return rows
}

// Nattjobben (punkt 565): filmene i biblioteket uten rad i film_info (eller uten land) får den hentet fra TMDB, `max` om gangen.
// TMDB 404 og andre feil lagrer countries = '', så filmen ikke prøves hver natt (sett NULL for å prøve på nytt).
export async function fyllFilmInfo(env: Ctx['env'], max = 40): Promise<{ filmer: number; failed: number }> {
	const c = { env } as unknown as Ctx
	const { results } = await env.DB.prepare(
		`SELECT DISTINCT l.media_type, l.tmdb_id FROM library l WHERE l.tmdb_id > 0 AND l.media_type IN ('movie', 'tv')
		 AND NOT EXISTS (SELECT 1 FROM film_info fi WHERE fi.media_type = l.media_type AND fi.tmdb_id = l.tmdb_id AND fi.countries IS NOT NULL) LIMIT ?`,
	)
		.bind(max)
		.all<{ media_type: 'movie' | 'tv'; tmdb_id: number }>()
	let failed = 0
	await Promise.all(
		results.map(async (r) => {
			infoCache.delete(`${r.media_type}:${r.tmdb_id}`)
			if (await filmInfoFor(c, r.media_type, r.tmdb_id)) return
			failed++
			await env.DB.prepare(
				`INSERT INTO film_info (media_type, tmdb_id, countries, fetched_at) VALUES (?, ?, '', datetime('now'))
				 ON CONFLICT (media_type, tmdb_id) DO UPDATE SET countries = COALESCE(film_info.countries, '')`,
			)
				.bind(r.media_type, r.tmdb_id)
				.run()
		}),
	)
	return { filmer: results.length, failed }
}
