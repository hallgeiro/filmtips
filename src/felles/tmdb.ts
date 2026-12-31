import { filmInfoFor } from './filminfo'
import { sesongStatus } from './sesonger'
import { genreEdit } from './sjangre'
import { norm } from './matching'
import { englishTitle, NON_LATIN } from './titler'
import type { Ctx } from './typer'

export async function tmdb(c: Ctx, path: string, params: Record<string, string> = {}, ttl = 3600) {
	const url = new URL('https://api.themoviedb.org/3' + path)
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
	const headers: Record<string, string> = { accept: 'application/json' }
	const key = c.env.TMDB_API_KEY ?? ''
	// v4 Read Access Token er en lang JWT; v3-nøkkel er 32 tegn
	if (key.length > 40) headers.authorization = `Bearer ${key}`
	else url.searchParams.set('api_key', key)

	// Bare gode svar (og 404) bufres; en feil eller «for mange forespørsler» (429) skal ikke huskes i et døgn (punkt 585)
	const res = await fetch(url.toString(), { headers, cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': ttl, '404': ttl, '400-403': -1, '405-599': -1 } } })
	if (!res.ok) throw new Error(`TMDB ${res.status}`)
	return res.json<any>()
}

export type Hit = { id: number; media_type: 'movie' | 'tv'; title: string; original_title: string | null; year: string | null; poster_path: string | null; overview: string; genre_ids?: number[] }

// TMDB sine sjangre for film og TV-serier (id → engelsk navn, samme navn som i biblioteket; vises på norsk i appen).
// Brukes til sjangermenyen i Søk (punkt 284).
export const TMDB_GENRES: Record<number, string> = {
	28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family',
	14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction',
	10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western', 10759: 'Action & Adventure', 10762: 'Kids', 10763: 'News',
	10764: 'Reality', 10765: 'Sci-Fi & Fantasy', 10766: 'Soap', 10767: 'Talk', 10768: 'War & Politics',
}

// Norske, svenske og danske filmer og serier vises med originaltittelen, ikke den engelske (ønsket av eieren
// 2026-12-11, punkt 163). Gjelder søk, personsider og alle lagrede titler (vis-laget og tabellen title_en).
// 'se' er nordsamisk (2026-12-28: «Ellos eatnu – La elva leve» viste den engelske tittelen)
export const NORDIC = new Set(['no', 'nb', 'nn', 'sv', 'da', 'se'])
export function shownTitle(r: any, type: 'movie' | 'tv'): string {
	const orig = String((type === 'tv' ? r?.original_name : r?.original_title) ?? '').trim()
	if (orig && NORDIC.has(String(r?.original_language ?? ''))) return orig
	return String((type === 'tv' ? r?.name : r?.title) ?? '').trim() || orig
}

export const hitFrom = (r: any, type: 'movie' | 'tv'): Hit => ({
	id: r.id,
	media_type: type,
	title: shownTitle(r, type),
	original_title: (type === 'tv' ? r.original_name : r.original_title) ?? null,
	year: ((type === 'tv' ? r.first_air_date : r.release_date) ?? '').slice(0, 4) || null,
	poster_path: r.poster_path ?? null,
	overview: String(r.overview ?? '').slice(0, 2000), // hele beskrivelsen (TMDB-tekster er sjelden over 1 000 tegn)
	genre_ids: ((r.genre_ids ?? []) as unknown[]).filter((g): g is number => Number.isInteger(g)),
})

export const IMDB_RE = /tt\d{6,10}/i
// Gyldig plakatsti: fra TMDB («/abc.jpg»), eget cover («/api/cover/12?v=1700000000000») eller opplastet plakat
// (punkt 583, «/api/plakat/movie/15952/1767000000000.jpg», se src/ruter/plakater.ts)
export const POSTER_RE = /^(?:\/[\w.-]+|\/api\/cover\/\d+\?v=\d+|\/api\/plakat\/(?:movie|tv)\/-?\d+\/\d{10,16}\.(?:jpg|png|webp))$/

// Søk i TMDB. En IMDb-kode (tt1234567) eller IMDb-lenke slås opp direkte. mode 'multi' tar med TV-serier.
// Treffene vises med engelsk tittel (en-US). Søket kjøres også mot norske titler (nb-NO), slik at man
// finner filmen enten man søker på engelsk, norsk eller originaltittel (TMDB søker i alle titler).
// Apostrofer fra mobiltastaturet (’ ‘ ʼ ´ `) gjøres om til vanlig ', slik TMDB skriver titlene («Tarzan’s» → «Tarzan's»),
// og en apostrof alene på slutten av et ord tas bort («Tarzan’» → «Tarzan»). Punkt 242.
export const plainQuery = (q: string) =>
	q
		.replace(/[\u2018\u2019\u02bc\u00b4`]/g, "'")
		.replace(/'(?=\s|$)/g, '')
		.replace(/\s+/g, ' ')
		.trim()

// Filmer per side i Søk: to sider fra TMDB (20 + 20). «Tarzan» har nesten 600 treff hos TMDB, så de 20 første
// manglet f.eks. alle «Tarzan's …»-filmene; nå vises 40 og «Vis flere treff» henter de neste (punkt 242).
export const SEARCH_PAGE_SIZE = 40

export async function searchTmdb(c: Ctx, q: string, mode: 'movie' | 'multi', page = '1'): Promise<Hit[]> {
	return (await searchTmdbPage(c, q, mode, page)).hits
}

export async function searchTmdbPage(c: Ctx, query: string, mode: 'movie' | 'multi', page = '1'): Promise<{ hits: Hit[]; more: boolean }> {
	const q = plainQuery(query)
	const imdb = q.match(IMDB_RE)
	if (imdb) return { hits: await findImdb(c, imdb[0]), more: false }
	const p = Math.min(Math.max(Math.trunc(Number(page)) || 1, 1), 250)
	if (mode === 'movie') return searchKinds(c, q, ['movie'], p)
	return { hits: await searchMulti(c, q, String(p)), more: false }
}

async function findImdb(c: Ctx, code: string): Promise<Hit[]> {
	const data = await tmdb(c, `/find/${code.toLowerCase()}`, { external_source: 'imdb_id', language: 'en-US' })
	return [...(data.movie_results ?? []).map((r: any) => hitFrom(r, 'movie')), ...(data.tv_results ?? []).map((r: any) => hitFrom(r, 'tv'))]
}

// Søk-fanen med avkrysning for filmer og/eller TV-serier (punkt 275), som i Stream. Én type: to TMDB-sider per side i appen
// (40 treff). Begge typer: én side av hver (20 + 20), slått sammen etter popularitet; gruppene etter tittel ordnes i nettleseren.
export async function searchTmdbKinds(c: Ctx, query: string, kinds: ('movie' | 'tv')[], page = '1'): Promise<{ hits: Hit[]; more: boolean }> {
	const q = plainQuery(query)
	const imdb = q.match(IMDB_RE)
	if (imdb) return { hits: (await findImdb(c, imdb[0])).filter((h) => kinds.includes(h.media_type)), more: false }
	return searchKinds(c, q, kinds, Math.min(Math.max(Math.trunc(Number(page)) || 1, 1), 250))
}

async function searchKinds(c: Ctx, q: string, kinds: ('movie' | 'tv')[], p: number): Promise<{ hits: Hit[]; more: boolean }> {
	const per = kinds.length > 1 ? 1 : 2 // TMDB-sider per type og side i appen
	const parts = await Promise.all(kinds.map((k) => searchKindPage(c, q, k, p, per)))
	const failed = parts.filter((x) => x.failed)
	if (failed.length === parts.length) throw failed[0].failed
	const more = parts.some((x) => x.more)
	if (parts.length === 1) return { hits: parts[0].hits, more }
	// Filmer og TV-serier flettet etter popularitet hos TMDB (stabil rekkefølge innen hver type)
	const pop = (h: Hit) => (h as any).pop ?? 0
	const hits = parts
		.flatMap((x) => x.hits.map((h, i) => ({ h, i })))
		.sort((a, b) => pop(b.h) - pop(a.h) || a.i - b.i)
		.map((x) => x.h)
	return { hits, more }
}

// Én type (filmer eller TV-serier): `per` TMDB-sider på engelsk, og norsk søk (nb-NO) bare på første side, der det fanger
// norske titler.
async function searchKindPage(c: Ctx, q: string, kind: 'movie' | 'tv', p: number, per: number): Promise<{ hits: Hit[]; more: boolean; failed?: unknown }> {
	const ask = (language: string, n: number) => tmdb(c, `/search/${kind}`, { query: q, language, include_adult: 'false', page: String(n) })
	const pages = Array.from({ length: per }, (_, i) => per * (p - 1) + i + 1)
	const [nb, ...en] = await Promise.allSettled([p === 1 ? ask('nb-NO', 1) : Promise.resolve({ results: [] }), ...pages.map((n) => ask('en-US', n))])
	const a = en[0]
	if (a.status === 'rejected' && (p > 1 || nb.status === 'rejected')) return { hits: [], more: false, failed: a.reason }
	const total = Math.max(0, ...en.map((r) => (r.status === 'fulfilled' ? Number(r.value.total_pages) || 0 : 0)))
	const toHits = (d: any): Hit[] => ((d?.results ?? []) as any[]).map((x) => ({ ...hitFrom(x, kind), pop: Number(x.popularity) || 0 }))
	const enHits = en.flatMap((r) => (r.status === 'fulfilled' ? toHits(r.value) : []))
	const nbHits = nb.status === 'fulfilled' ? toHits(nb.value) : []
	const hits = await mergeLanguages(c, enHits, nbHits, a.status === 'rejected', per * 20)
	return { hits, more: total > per * p }
}

// Slår sammen engelske og norske treff: engelsk tittel, norsk oversikt når den finnes, og treff som bare kom på norsk
// (med engelsk tittel slått opp, maks 5). Til slutt engelsk tittel for treff med f.eks. kinesiske tegn (maks 5).
async function mergeLanguages(c: Ctx, enHits: Hit[], nbHits: Hit[], enFailed: boolean, max: number): Promise<Hit[]> {
	const nbById = new Map(nbHits.map((h) => [`${h.media_type}:${h.id}`, h]))
	const merged: Hit[] = []
	const seen = new Set<string>()
	for (const h of enHits) {
		const k = `${h.media_type}:${h.id}`
		if (seen.has(k)) continue // samme film på to TMDB-sider (rekkefølgen kan flytte seg mellom oppslagene)
		seen.add(k)
		merged.push({ ...h, overview: nbById.get(k)?.overview || h.overview })
	}
	if (enFailed) return nbHits.slice(0, max)
	const extra = nbHits.filter((h) => !seen.has(`${h.media_type}:${h.id}`)).slice(0, 5)
	const fixed = await Promise.all(
		extra.map(async (h) => {
			try {
				const d = await tmdb(c, `/${h.media_type}/${h.id}`, { language: 'en-US' })
				return { ...h, title: (h.media_type === 'tv' ? d.name : d.title) || h.title }
			} catch {
				return h
			}
		}),
	)
	const all = [...merged, ...fixed].slice(0, max)
	await Promise.all(
		all
			.filter((h) => NON_LATIN.test(h.title))
			.slice(0, 5)
			.map(async (h) => {
				const t = await englishTitle(c, h.media_type, h.id)
				if (t) h.title = t
			}),
	)
	return all
}

async function searchMulti(c: Ctx, q: string, page: string): Promise<Hit[]> {
	// Film + TV: egne søk mot /search/movie og /search/tv (mer pålitelig for TV-serier enn /search/multi, som blander inn
	// personer og rangerer etter popularitet), slått sammen etter hvor godt tittelen passer og så popularitet.
	const ask = (path: string, language: string) => tmdb(c, path, { query: q, language, include_adult: 'false', page })
	const [en, nb, enTv] = await Promise.allSettled([
		ask('/search/movie', 'en-US'),
		ask('/search/movie', 'nb-NO'),
		ask('/search/tv', 'en-US'),
	])
	if (en.status === 'rejected' && nb.status === 'rejected') throw en.reason
	const toHits = (d: any, type: 'movie' | 'tv' = 'movie'): Hit[] => ((d?.results ?? []) as any[]).map((r) => ({ ...hitFrom(r, type), pop: Number(r.popularity) || 0 }))
	const qn = norm(q)
	const fit = (h: Hit) => {
		const t = norm(h.title)
		const o = norm(h.original_title ?? '')
		return t === qn || o === qn ? 3 : t.startsWith(qn) || o.startsWith(qn) ? 2 : t.includes(qn) || o.includes(qn) ? 1 : 0
	}
	let enHits = en.status === 'fulfilled' ? toHits(en.value) : []
	if (enTv.status === 'fulfilled')
		enHits = [...enHits, ...toHits(enTv.value, 'tv')].sort((a, b) => fit(b) - fit(a) || ((b as any).pop ?? 0) - ((a as any).pop ?? 0))
	const nbHits = nb.status === 'fulfilled' ? toHits(nb.value) : []
	return mergeLanguages(c, enHits, nbHits, en.status === 'rejected', 20)
}

// Strømmetjenester i Norge (data fra JustWatch via TMDB), for film og TV
export async function providers(c: Ctx, kind: 'movie' | 'tv') {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	try {
		const data = await tmdb(c, `/${kind}/${id}/watch/providers`)
		const no = data.results?.NO ?? {}
		const pick = (arr: any[] | undefined) => (arr ?? []).map((p) => ({ id: p.provider_id, name: p.provider_name, logo_path: p.logo_path }))
		return c.json({
			link: no.link ?? null,
			flatrate: pick(no.flatrate),
			free: pick(no.free),
			ads: pick(no.ads),
			rent: pick(no.rent),
			buy: pick(no.buy),
		})
	} catch {
		return c.json({ error: 'Kunne ikke hente strømmetjenester' }, 502)
	}
}
// Regissører: søk på navn, og filmene til én regissør (TMDB), sortert etter år.
export type PersonHit = { id: number; name: string; role: Role | 'all'; profile_path: string | null; known_for: string[]; count?: number; in_library?: number; in_library_by?: Record<string, number> }
// Personsider: regi, skuespill, foto og manus. `role` styrer hvilke filmer som tas med fra personens filmografi.
// «all» (alle roller) tas imot av /api/director og bibliotekfilteret, ved siden av de fire rollene.
export type Role = 'director' | 'actor' | 'photo' | 'writer'
export const ROLES: Role[] = ['director', 'actor', 'photo', 'writer']
export const ROLE_DEPT: Record<Role, string> = { director: 'Directing', actor: 'Acting', photo: 'Camera', writer: 'Writing' }
export const DEPT_ROLE: Record<string, Role> = { Directing: 'director', Acting: 'actor', Camera: 'photo', Writing: 'writer' }
export const WRITER_JOBS = ['Screenplay', 'Writer', 'Story', 'Novel', 'Author', 'Characters']
export const asRole = (r: unknown): Role => (r === 'actor' || r === 'photo' || r === 'writer' ? r : 'director')
// Personene med rollen i en films medvirkende (cast for skuespillere, ellers crew med riktig jobb)
export function peopleInRole(cr: any, role: Role): any[] {
	if (role === 'actor') return (cr.cast ?? []) as any[]
	const crew = (cr.crew ?? []) as any[]
	if (role === 'photo') return crew.filter((p) => p.job === 'Director of Photography')
	if (role === 'writer') return crew.filter((p) => WRITER_JOBS.includes(p.job))
	return crew.filter((p) => p.job === 'Director')
}

// Medvirkende: regissør, foto, manus og de ti første skuespillerne (TMDB credits)
export async function credits(c: Ctx, kind: 'movie' | 'tv') {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	try {
		const uniq = (a: (string | undefined)[]) => [...new Set(a.filter((n): n is string => !!n))]
		let directors: string[], photo: string[], writers: string[], cast: { name: string; character: string | null }[]
		if (kind === 'tv') {
			const d = await tmdb(c, `/tv/${id}/aggregate_credits`, {}, 86400)
			const crewWith = (...jobs: string[]) =>
				uniq(((d.crew ?? []) as any[]).filter((p) => (p.jobs ?? []).some((j: any) => jobs.includes(j.job))).map((p) => p.name))
			directors = crewWith('Director')
			photo = crewWith('Director of Photography')
			writers = crewWith('Writer', 'Screenplay', 'Story', 'Creator')
			cast = ((d.cast ?? []) as any[]).slice(0, 10).map((p) => ({ name: p.name, character: p.roles?.[0]?.character || null }))
		} else {
			const d = await tmdb(c, `/movie/${id}/credits`, {}, 86400)
			const crewWith = (...jobs: string[]) => uniq(((d.crew ?? []) as any[]).filter((p) => jobs.includes(p.job)).map((p) => p.name))
			directors = crewWith('Director')
			photo = crewWith('Director of Photography')
			writers = crewWith('Screenplay', 'Writer', 'Story', 'Novel')
			cast = ((d.cast ?? []) as any[]).slice(0, 10).map((p) => ({ name: p.name, character: p.character || null }))
		}
		// Sjangre (punkt 180): fra film_info/TMDB (samme oppslag som i listene), «A | B» som liste
		// Rettet av en bruker (punkt 246): gjelder foran TMDB, og `genres_by` sier hvem som rettet sist
		// Ellers bibliotekets sjangre først, som i listene (filminfo.ts), og så film_info/TMDB
		const [info, edit, lib, rts] = await Promise.all([
			filmInfoFor(c, kind, id),
			genreEdit(c, kind, id),
			c.env.DB.prepare(`SELECT MAX(genres) AS g FROM library WHERE tmdb_id = ? AND media_type = ? AND genres <> ''`).bind(id, kind).first<{ g: string | null }>(),
			c.env.DB.prepare(`SELECT DISTINCT runtime FROM library WHERE tmdb_id = ? AND media_type = ? AND runtime > 0 ORDER BY runtime`).bind(id, kind).all<{ runtime: number }>(),
		])
		// Spilletid til filmvinduet (punkt 589): alle ulike lengder på utgavene i biblioteket (f.eks. 102 og 117 min for
		// kinoversjon og regissørversjon), ellers TMDBs spilletid. Som i søket og listene: biblioteket først, så TMDB.
		const libRt = (rts.results ?? []).map((r) => Number(r.runtime)).filter((n) => n > 0)
		const runtimes = libRt.length ? libRt : info?.runtime ? [info.runtime] : []
		const genres = String(edit?.genres || lib?.g || info?.genres || '').split('|').map((g) => g.trim()).filter(Boolean)
		// TV-serier (punkt 248): antall sesonger og episoder til filmvinduet
		// Bare sesonger som er sendt, og neste sesong med dato (punkt 487); hentes fra TMDB med ett døgns hurtigbuffer
		const ses = kind === 'tv' ? await sesongStatus(c, id) : null
		return c.json({
			directors, photo, writers, cast, genres, genres_by: edit?.edited_by ?? null, runtimes,
			seasons: ses?.utgitt ?? info?.seasons ?? null, episodes: ses?.episoder ?? info?.episodes ?? null, next_season: ses?.kommer ?? null,
		})
	} catch {
		return c.json({ error: 'Kunne ikke hente medvirkende' }, 502)
	}
}

// Trailer i filmvinduet (punkt 260): beste YouTube-video fra TMDB (/videos). Trailer før teaser, offisiell før
// uoffisiell, engelsk eller norsk før andre språk, og den eldste først (den opprinnelige traileren, ikke en
// nyutgivelse). Finnes ingen på engelsk/norsk, prøves filmens originalspråk (f.eks. japansk).
export type Trailer = { key: string; name: string; lang: string | null }
const TRAILER_TYPES = ['Trailer', 'Teaser']
export function pickTrailer(videos: any[]): Trailer | null {
	const ok = (videos ?? []).filter((v) => v?.site === 'YouTube' && /^[\w-]{6,20}$/.test(String(v?.key ?? '')) && TRAILER_TYPES.includes(v?.type))
	if (!ok.length) return null
	const lang = (v: any) => (v.iso_639_1 === 'en' ? 0 : v.iso_639_1 === 'no' || v.iso_639_1 === 'nb' ? 1 : 2)
	ok.sort(
		(a, b) =>
			TRAILER_TYPES.indexOf(a.type) - TRAILER_TYPES.indexOf(b.type) ||
			Number(!!b.official) - Number(!!a.official) ||
			lang(a) - lang(b) ||
			String(a.published_at ?? '').localeCompare(String(b.published_at ?? '')),
	)
	const v = ok[0]
	return { key: String(v.key), name: String(v.name ?? 'Trailer'), lang: v.iso_639_1 ?? null }
}

export async function trailer(c: Ctx, kind: 'movie' | 'tv') {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	try {
		const first = await tmdb(c, `/${kind}/${id}/videos`, { include_video_language: 'en,no,nb,null' }, 86400)
		let t = pickTrailer(first.results)
		if (!t) {
			const d = await tmdb(c, `/${kind}/${id}`, { language: 'en-US' }, 86400)
			const ol = String(d?.original_language ?? '')
			if (/^[a-z]{2}$/.test(ol) && !['en', 'no', 'nb'].includes(ol)) {
				const second = await tmdb(c, `/${kind}/${id}/videos`, { include_video_language: ol }, 86400)
				t = pickTrailer(second.results)
			}
		}
		return c.json({ trailer: t })
	} catch {
		return c.json({ error: 'Kunne ikke hente trailer' }, 502)
	}
}
