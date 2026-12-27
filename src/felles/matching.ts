import { yearOf } from './sett'
import { shownTitle, tmdb } from './tmdb'
import type { Ctx } from './typer'

export const norm = (s: string) =>
	s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()

// Første regissør som 'Etternavn, Fornavn' (siste ord regnes som etternavn)
export function directorSortKey(d: string | null | undefined): string | null {
	const first = (d ?? '').split('|')[0].trim()
	if (!first) return null
	const i = first.lastIndexOf(' ')
	return i < 0 ? first : `${first.slice(i + 1)}, ${first.slice(0, i).trim()}`
}

export type Match = {
	tmdb_id: number | null
	tmdb_title: string | null
	poster_path: string | null
	media_type: 'movie' | 'tv'
	match: 'exact' | 'fuzzy' | 'none'
}

export const SEASON_RE =
	/^(.+?)\s*[:\-–]\s*(?:the\s+)?(?:complete\s+)?(?:(?:series|collection|seasons?)\b|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th))\s+season\b).*$/i
export const EDITION_RE =
	/\s*[-–:(\[]?\s*(?:the\s+)?(?:extended|unrated|uncut|theatrical|final cut|restored|remastered|director'?s?\s+cut|directors'?\s+cut|black and white|special edition|collector'?s edition|criterion collection|limited edition|ultimate edition|anniversary edition|international (?:cut|version)|redux)\b[^)\]]*[)\]]?\s*$/i

// Treff på IMDb-id hos TMDB (punkt 435: CLZ-eksporten har IMDb-lenke for nesten alle filmer, og IMDb-importen punkt 234).
// `tv`: foretrekk TV-serien når både film og serie har samme IMDb-id. `null` når TMDB ikke kjenner id-en.
export async function imdbMatch(c: Ctx, imdb: string, tv = false): Promise<(Match & { year: string | null }) | null> {
	if (!/^tt\d{6,10}$/.test(imdb)) return null
	const f = await tmdb(c, `/find/${imdb}`, { external_source: 'imdb_id', language: 'en-US' }, 86400).catch(() => null)
	const movie = f?.movie_results?.[0]
	const show = f?.tv_results?.[0]
	const pick = tv ? (show ? { r: show, t: 'tv' as const } : movie ? { r: movie, t: 'movie' as const } : null) : movie ? { r: movie, t: 'movie' as const } : show ? { r: show, t: 'tv' as const } : null
	if (!pick) return null
	return {
		tmdb_id: pick.r.id,
		tmdb_title: shownTitle(pick.r, pick.t) || null,
		poster_path: pick.r.poster_path ?? null,
		media_type: pick.t,
		match: 'exact',
		year: String((pick.t === 'tv' ? pick.r.first_air_date : pick.r.release_date) ?? '').slice(0, 4) || null,
	}
}
// IMDb-id fra en lenke eller kode ('' når det ikke er noen)
export const imdbIdOf = (v: unknown) => (String(v ?? '').match(/tt\d{6,10}/i)?.[0] ?? '').toLowerCase()

// Tittelvarianter til oppslag: uten utgave-tillegg, uten ': Season 4', og undertittel
export function titleVariants(title: string): { variants: string[]; series: boolean } {
	const orig = title.trim()
	let t = orig
	let series = false
	const sm = t.match(SEASON_RE)
	if (sm && sm[1].trim().length >= 2) {
		series = true
		t = sm[1].trim()
	}
	for (let i = 0; i < 3; i++) {
		const stripped = t.replace(EDITION_RE, '').trim()
		if (stripped === t || stripped.length < 3) break
		t = stripped
	}
	const out = [t]
	if (orig !== t && !series) out.push(orig)
	const parts = t.split(/\s*[:–]\s+|\s+-\s+/).map((p) => p.trim())
	if (parts.length > 1) {
		const last = parts[parts.length - 1]
		if (last.length >= 6) out.push(last)
	}
	return { variants: [...new Set(out)].slice(0, 3), series }
}

// Finn film eller TV-serie i TMDB ut fra tittel + år. Maks 5 oppslag per tittel.
// Reserve: spør OMDb (IMDb-basert) om tittelen, og slå opp IMDb-koden i TMDB. Maks 3 oppslag. Treff merkes «fuzzy» så de kan sjekkes.
export async function omdbMatch(c: Ctx, variants: string[], year: number): Promise<Match | null> {
	const key = c.env.OMDB_API_KEY
	if (!key) return null
	const ask = async (title: string, withYear: boolean): Promise<string | null> => {
		const u = new URL('https://www.omdbapi.com/')
		u.searchParams.set('apikey', key)
		u.searchParams.set('t', title)
		if (withYear && year) u.searchParams.set('y', String(year))
		const res = await fetch(u, { cf: { cacheTtl: 2592000, cacheEverything: true } })
		if (!res.ok) return null
		const d = await res.json<any>()
		return d?.Response === 'True' && /^tt\d{6,10}$/.test(d.imdbID ?? '') ? d.imdbID : null
	}
	let imdb = await ask(variants[0], true)
	if (!imdb && year) imdb = await ask(variants[0], false)
	if (!imdb) return null
	const f = await tmdb(c, `/find/${imdb}`, { external_source: 'imdb_id', language: 'en-US' })
	const mv = f.movie_results?.[0]
	if (mv) return { tmdb_id: mv.id, tmdb_title: mv.title ?? null, poster_path: mv.poster_path ?? null, media_type: 'movie', match: 'fuzzy' }
	const tv = f.tv_results?.[0]
	if (tv) return { tmdb_id: tv.id, tmdb_title: tv.name ?? null, poster_path: tv.poster_path ?? null, media_type: 'tv', match: 'fuzzy' }
	return null
}

// moviesOnly: bare filmer (Letterboxd har ikke TV-serier); da tas også beste film fra samme år (±1) som usikkert treff
export async function matchTitle(c: Ctx, rawTitle: string, year: number, useOmdb = false, moviesOnly = false): Promise<Match> {
	const none: Match = { tmdb_id: null, tmdb_title: null, poster_path: null, media_type: 'movie', match: 'none' }
	try {
		const { variants, series } = titleVariants(rawTitle)
		const v0 = variants[0]
		const base = { language: 'en-US', include_adult: 'false' }
		const get = async (path: string, params: Record<string, string>): Promise<any[]> => (await tmdb(c, path, params)).results ?? []
		const nameOf = (r: any, t: 'movie' | 'tv') => (t === 'tv' ? r.name : r.title) ?? ''
		const origOf = (r: any, t: 'movie' | 'tv') => (t === 'tv' ? r.original_name : r.original_title) ?? ''
		const eq = (r: any, t: 'movie' | 'tv', x: string) => norm(nameOf(r, t)) === x || norm(origOf(r, t)) === x
		const mk = (r: any, t: 'movie' | 'tv', m: 'exact' | 'fuzzy'): Match => ({
			tmdb_id: r.id,
			tmdb_title: nameOf(r, t) || null,
			poster_path: r.poster_path ?? null,
			media_type: t,
			match: m,
		})
		const ry = (r: any) => Number((r.release_date ?? '').slice(0, 4)) || 0
		const tvExact = async () => {
			const hit = (await get('/search/tv', { ...base, query: v0 })).find((r) => eq(r, 'tv', norm(v0)))
			return hit ? mk(hit, 'tv', 'exact') : null
		}

		if (series && !moviesOnly) {
			const m = await tvExact()
			if (m) return m
		}

		let first: any[] = []
		let anyFirst: any[] = []
		for (let i = 0; i < variants.length; i++) {
			const v = variants[i]
			if (!year && i > 0) break
			const list = year ? await get('/search/movie', { ...base, query: v, primary_release_year: String(year) }) : []
			if (i === 0) first = list
			const hit = list.find((r) => eq(r, 'movie', norm(v)))
			if (hit) return mk(hit, 'movie', 'exact')
			if (i === 0) {
				const any = await get('/search/movie', { ...base, query: v })
				anyFirst = any
				const near = any.find((r) => eq(r, 'movie', norm(v)) && (!year || Math.abs(ry(r) - year) <= 1))
				if (near) return mk(near, 'movie', 'exact')
			}
		}

		if (!series && !moviesOnly) {
			const m = await tvExact()
			if (m) return m
		}

		// Usikkert treff: samme år, og tittelen ligner (del av tittel)
		const bn = norm(v0.split(/[:(]/)[0])
		const fuzzy = first.find((r) => {
			const t = norm(r.title ?? '')
			return eq(r, 'movie', bn) || (bn.length >= 4 && (t.includes(bn) || bn.includes(t)))
		})
		if (fuzzy) return mk(fuzzy, 'movie', 'fuzzy')
		if (moviesOnly) {
			// Samme tittel, men annet år hos TMDB (f.eks. «Force of Evil»: 1948 på Letterboxd/IMDb, 1950 hos TMDB): nærmeste år
			const same = anyFirst.filter((r) => eq(r, 'movie', norm(v0)))
			if (year) same.sort((a, b) => Math.abs(ry(a) - year) - Math.abs(ry(b) - year))
			const best = first[0] ?? same[0] ?? anyFirst.find((r) => !year || Math.abs(ry(r) - year) <= 1)
			if (best) return mk(best, 'movie', 'fuzzy')
		}
		if (useOmdb) return (await omdbMatch(c, variants, year)) ?? none
		return none
	} catch {
		return none
	}
}

// Bokssett og samlinger kan ikke matches mot én film
export const COLLECTION_RE =
	/\b(collection|trilogy|box ?set|collector'?s set|complete [\w\- ]*(?:series|collection|films|shorts|set)|\d+[- ]film|\d+ films|eighteen films)\b/i
export const isCollection = (t: string) => COLLECTION_RE.test(t)

// Regissørnavn fra CLZ ('A | B') mot TMDB-stab: fullt navn, eller samme etternavn + samme forbokstav
export function directorsMatch(clz: string | null | undefined, crew: string[]): boolean {
	const a = (clz ?? '').split('|').map((x) => norm(x.replace(/\(.*?\)/g, ''))).filter(Boolean)
	const b = crew.map(norm).filter(Boolean)
	return a.some((x) =>
		b.some((y) => {
			if (x === y || [...x.split(' ')].sort().join(' ') === [...y.split(' ')].sort().join(' ')) return true
			const xs = x.split(' ')
			const ys = y.split(' ')
			return xs.length > 1 && ys.length > 1 && xs[xs.length - 1] === ys[ys.length - 1] && xs[0][0] === ys[0][0] && xs[xs.length - 1].length > 3
		}),
	)
}

// Søkevarianter: «2»→«II», «Dr.»→«Dr», del før « / »
export function searchQueries(title: string): string[] {
	const { variants } = titleVariants(title)
	const base = variants[0].split(/\s+\/\s+/)[0].trim()
	const roman = ['', '', 'II', 'III', 'IV', 'V', 'VI']
	const out = [base, base.replace(/\s(\d)$/, (_m, d) => (roman[Number(d)] ? ` ${roman[Number(d)]}` : ` ${d}`)), base.replace(/\./g, '')]
	return [...new Set(out.map((x) => x.trim()).filter((x) => x.length >= 2))].slice(0, 3)
}

// Kontrollert match: kandidater fra TMDB (inkl. alternative titler) godtas bare hvis utgivelsesår (±2) og regissør stemmer.
// Mangler CLZ regissør, godtas bare lik tittel med nøyaktig samme år, og treffet merkes «fuzzy».
export async function verifiedMatch(c: Ctx, title: string, year: number, director: string | null, currentId: number | null): Promise<Match | null> {
	if (!year) return null
	const yearOf = (r: any) => Number((r.release_date ?? '').slice(0, 4)) || 0
	const queries = searchQueries(title)
	const ids: number[] = currentId ? [currentId] : []
	const add = (list: any[]) => {
		for (const r of list.slice(0, 5)) if (Math.abs(yearOf(r) - year) <= 2 && yearOf(r) && !ids.includes(r.id)) ids.push(r.id)
	}
	// Første søk begrenses til årstallet, så nyinnspillinger og andre år ikke overstyrer riktig film
	add((await tmdb(c, '/search/movie', { query: queries[0], language: 'en-US', include_adult: 'false', primary_release_year: String(year) })).results ?? [])
	for (const q of queries) {
		if (ids.length >= 3) break
		add((await tmdb(c, '/search/movie', { query: q, language: 'en-US', include_adult: 'false' })).results ?? [])
	}
	const wanted = new Set(queries.map(norm))
	for (const id of ids.slice(0, 3)) {
		const m = await tmdb(c, `/movie/${id}`, { language: 'en-US', append_to_response: 'credits' })
		const y = yearOf(m)
		if (!y || Math.abs(y - year) > 2) continue
		const crew = ((m.credits?.crew ?? []) as any[]).filter((p) => p.job === 'Director').map((p) => p.name as string)
		const hit = (match: 'exact' | 'fuzzy'): Match => ({ tmdb_id: id, tmdb_title: m.title ?? null, poster_path: m.poster_path ?? null, media_type: 'movie', match })
		if (director) {
			if (directorsMatch(director, crew)) return hit('exact')
		} else if (y === year && (wanted.has(norm(m.title ?? '')) || wanted.has(norm(m.original_title ?? '')))) {
			return hit('fuzzy')
		}
	}
	return null
}

// Siste reserve: Wikidata (titler på mange språk) → IMDb-kode → TMDB. Merkes «fuzzy».
export async function wikidataMatch(c: Ctx, title: string, year: number): Promise<Match | null> {
	const headers = { 'user-agent': 'filmtips/1.0 (https://filmtips.hallgeirolsen.com)', accept: 'application/json' }
	const q = searchQueries(title)[0]
	const s1 = await fetch(
		`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&type=item&limit=5&language=en&search=${encodeURIComponent(q)}`,
		{ headers, cf: { cacheTtl: 2592000, cacheEverything: true } },
	)
	if (!s1.ok) return null
	const ids = ((await s1.json<any>()).search ?? []).map((x: any) => x.id).filter(Boolean)
	if (!ids.length) return null
	const s2 = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=${ids.join('|')}`, {
		headers,
		cf: { cacheTtl: 2592000, cacheEverything: true },
	})
	if (!s2.ok) return null
	const ents = (await s2.json<any>()).entities ?? {}
	for (const id of ids) {
		const imdb = ents[id]?.claims?.P345?.[0]?.mainsnak?.datavalue?.value
		if (typeof imdb !== 'string' || !/^tt\d{6,10}$/.test(imdb)) continue
		const f = await tmdb(c, `/find/${imdb}`, { external_source: 'imdb_id', language: 'en-US' })
		const mv = (f.movie_results ?? []).find((r: any) => !year || Math.abs((Number((r.release_date ?? '').slice(0, 4)) || 0) - year) <= 2)
		if (mv) return { tmdb_id: mv.id, tmdb_title: mv.title ?? null, poster_path: mv.poster_path ?? null, media_type: 'movie', match: 'fuzzy' }
	}
	return null
}

export type RematchRow = { id: number; title: string; year: number; director: string | null; tmdb_id: number | null; match: string }
