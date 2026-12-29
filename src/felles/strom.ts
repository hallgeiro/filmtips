import { sortTitleSql } from './tittelsortering'
import { idsOf, parseLabels } from './sjangergrupper'
import { sprakKode } from './sprak'

// Strømmekatalog (punkt 222): hele utvalget til én strømmetjeneste i Norge, fra TMDB discover (data fra JustWatch).
// Filmer og TV-serier (punkt 243) hentes og lagres hver for seg.
// Rene hjelpere uten nettverk, så de kan testes: hvilke tjenester som vises først, og parametrene til discover.

// TMDB sine sjanger-id-er for film, med engelske navn (samme navn som i biblioteket og film_info; vises på norsk i appen)
export const TMDB_GENRES: Record<number, string> = {
	28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family',
	14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction',
	10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western',
}
// TMDB har egne sjangre for TV-serier (punkt 243). Noen id-er er felles med film (Animasjon, Komedie, Krim …).
export const TMDB_TV_GENRES: Record<number, string> = {
	10759: 'Action & Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family',
	10762: 'Kids', 9648: 'Mystery', 10763: 'News', 10764: 'Reality', 10765: 'Sci-Fi & Fantasy', 10766: 'Soap', 10767: 'Talk',
	10768: 'War & Politics', 37: 'Western',
}
export type Kind = 'movie' | 'tv'
export const KINDS: Kind[] = ['movie', 'tv']
export const genreNameOf = (kind: Kind, id: number) => (kind === 'tv' ? TMDB_TV_GENRES : TMDB_GENRES)[id]

// Originalspråk man kan velge (ISO 639-1, som TMDB bruker). Navnene lages i nettleseren (Intl.DisplayNames).
export const STREAM_LANGS = ['en', 'no', 'sv', 'da', 'fi', 'is', 'fr', 'de', 'it', 'es', 'pt', 'nl', 'pl', 'ru', 'ja', 'ko', 'zh', 'cn', 'hi', 'fa', 'tr', 'ar']

// De mest brukte tjenestene i Norge vises som knapper øverst (punkt 276: de 10 mest populære, 12 med MUBI og YouTube Premium i punkt 278); resten vises når man
// krysser av for «Vis alle tjenester». Kjente abonnementstjenester (MAIN) kommer først, sortert etter JustWatch sin
// rekkefølge for Norge (display_priorities.NO); er det færre enn 12, fylles det på med de neste i den rekkefølgen.
// Varianter med reklame eller som «kanal» hos en annen tjeneste (f.eks. «Netflix Standard with Ads», «… Amazon Channel»)
// regnes ikke med blant de 12.
const MAIN = [/^netflix$/i, /^nrk/i, /^viaplay$/i, /^(hbo )?max$/i, /^hbo max$/i, /^amazon prime video$/i, /^disney ?(plus|\+)$/i, /^filmoteket/i, /^skyshowtime$/i, /^tv ?2 play$/i, /^apple tv\+?$/i, /^mubi$/i, /^youtube premium$/i]
const VARIANT = /with ads|channel|kids|basic/i
export const TOP_COUNT = 12

export type Provider = { id: number; name: string; logo_path: string | null; top: boolean }

export function sortProviders(raw: any[]): Provider[] {
	const list = (raw ?? [])
		.filter((p) => Number.isInteger(p?.provider_id) && p?.provider_name)
		.map((p) => {
			const name = String(p.provider_name)
			const variant = VARIANT.test(name)
			const i = MAIN.findIndex((re) => re.test(name.trim()))
			return { id: p.provider_id as number, name, logo_path: (p.logo_path as string) ?? null, prio: Number(p.display_priorities?.NO ?? p.display_priority ?? 999), variant, mainAt: variant || i < 0 ? 99 : i, top: false }
		})
	// Rangering: kjente tjenester først, så JustWatch-rekkefølgen i Norge, så rekkefølgen i MAIN og navnet
	const rank = (a: (typeof list)[number], b: (typeof list)[number]) => Number(a.mainAt === 99) - Number(b.mainAt === 99) || a.prio - b.prio || a.mainAt - b.mainAt || a.name.localeCompare(b.name)
	const top = list.filter((p) => !p.variant).sort(rank).slice(0, TOP_COUNT)
	top.forEach((p) => (p.top = true))
	const rest = list.filter((p) => !p.top).sort((a, b) => a.name.localeCompare(b.name, 'nb'))
	return [...top, ...rest].map(({ prio: _p, variant: _v, mainAt: _m, ...p }) => p)
}

// Søk på tittel i Stream (punkt 276): ordene i søket, høyst 6, som hver må finnes i tittelen eller originaltittelen.
// Krøllete apostrofer gjøres om til vanlige, og % og _ har ingen spesiell betydning. LIKE i SQLite skiller bare store og
// små bokstaver likt for a–z, så hvert ord får varianter (små, store, stor forbokstav) slik at «ærlig» finner «Ærlig talt».
export function titleWords(q: string | null | undefined): string[][] {
	const s = String(q ?? '').replace(/[‘’ʼ`´]/g, "'").trim().slice(0, 100)
	const like = (w: string) => `%${w.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`
	return [...new Set(s.toLocaleLowerCase('nb').split(/\s+/).filter(Boolean))]
		.slice(0, 6)
		.map((w) => [...new Set([w, w.toLocaleUpperCase('nb'), w.charAt(0).toLocaleUpperCase('nb') + w.slice(1)])].map(like))
}

// Sortering i Stream (punkt 229): gjelder hele den lagrede katalogen, ikke bare det som er hentet
export const STREAM_SORTS = ['popular', 'rating', 'new', 'old', 'title'] as const
export type StreamSort = (typeof STREAM_SORTS)[number]

// Hele katalogen hentes side for side fra /discover/movie (punkt 229). Sortert etter popularitet, som TMDB bare
// oppdaterer en gang i døgnet, så rekkefølgen holder seg mens sidene hentes. TMDB gir høyst side 500 (10 000 filmer).
export const SYNC_MAX_PAGES = 500
export function syncParams(provider: number, page: number): Record<string, string> {
	return {
		watch_region: 'NO',
		with_watch_providers: String(provider),
		// Inkludert i abonnement, gratis (f.eks. NRK TV) eller med reklame; ikke leie og kjøp
		with_watch_monetization_types: 'flatrate|free|ads',
		language: 'en-US',
		include_adult: 'false',
		sort_by: 'popularity.desc',
		page: String(Math.min(SYNC_MAX_PAGES, Math.max(1, Math.floor(page)))),
	}
}

export type CatalogRow = {
	media_type: Kind
	tmdb_id: number
	title: string
	original_title: string | null
	year: number | null
	release_date: string | null
	poster_path: string | null
	genre_ids: string | null // «|28|18|», så én sjanger kan finnes med LIKE '%|18|%'
	lang: string | null
	popularity: number
	vote_average: number
	vote_count: number
}

// Ett treff fra discover som rad i stream_titles. Tittelen vises som i søket: engelsk, eller original for nordiske titler.
// TV-serier har name, original_name og first_air_date i stedet for title, original_title og release_date.
// SQL for sjangerlisten (punkt 322/327/331) på stream_titles c: per type minst én av de valgte gruppenes TMDB-id-er
// (fra punkt 331 «minst én», før måtte alle titlens sjangre være valgt), og ingen id fra gruppene i hide («Skjul titler med»,
// punkt 332). Tom only = alle. Typer der ingen av de valgte gruppene finnes (Skrekk for TV), gir ingen treff.
export function onlySql(only: string[], kinds: Kind[], hide: string[] = []): string {
	const part = (k: Kind) => {
		const allowed = [...new Set(only.flatMap((l) => idsOf(l, k)))]
		if (only.length && !allowed.length) return ''
		const forbidden = [...new Set(hide.flatMap((l) => idsOf(l, k)))]
		const any = allowed.length ? ` AND (${allowed.map((id) => `c.genre_ids LIKE '%|${id}|%'`).join(' OR ')})` : ''
		const none = forbidden.map((id) => ` AND (c.genre_ids IS NULL OR c.genre_ids NOT LIKE '%|${id}|%')`).join('')
		return `(c.media_type = '${k}'${any}${none})`
	}
	return `(${kinds.map(part).filter(Boolean).join(' OR ') || '0'})`
}

export function catalogRow(r: any, kind: Kind = 'movie'): CatalogRow | null {
	if (!Number.isInteger(r?.id) || r.id <= 0) return null
	const tv = kind === 'tv'
	const nordic = ['no', 'nb', 'nn', 'sv', 'da'].includes(String(r.original_language ?? ''))
	const orig = String((tv ? r.original_name : r.original_title) ?? '').trim()
	const title = (nordic && orig) || String((tv ? r.name : r.title) ?? '').trim() || orig
	if (!title) return null
	const rawDate = tv ? r.first_air_date : r.release_date
	const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate ?? '') ? (rawDate as string) : null
	const genres = ((r.genre_ids ?? []) as unknown[]).filter((g) => Number.isInteger(g))
	return {
		media_type: kind,
		tmdb_id: r.id,
		title: title.slice(0, 300),
		original_title: orig ? orig.slice(0, 300) : null,
		year: date ? Number(date.slice(0, 4)) : null,
		release_date: date,
		poster_path: typeof r.poster_path === 'string' && /^\/[\w.-]+$/.test(r.poster_path) ? r.poster_path : null,
		genre_ids: genres.length ? `|${genres.join('|')}|` : null,
		lang: typeof r.original_language === 'string' ? r.original_language.slice(0, 5) : null,
		popularity: Number(r.popularity) || 0,
		vote_average: Number(r.vote_average) || 0,
		vote_count: Number(r.vote_count) || 0,
	}
}

// Valgene i Stream fra adressen: tjenester (kommaseparert, høyst 20), filmer og/eller TV-serier (kinds, standard filmer),
// sjangre, språk, sortering, skjul sette, en person (TMDB-id), ord i tittelen (punkt 276) og hvor langt man har bladd.
// Sjangre (punkt 301): genre = sjangre som må være med (kommaseparert, alle må finnes på tittelen), no_genre = sjangre som
// ikke får være med. Bare sjangre som finnes for de valgte typene (film/TV) godtas, høyst 20 av hver.
// only (punkt 322/327/331) = sjangerlisten «Vis»: titler med minst én av de avkryssede; hide (punkt 332) = «Skjul titler med».
// Verdiene er etikettene i src/felles/sjangergrupper.ts («Action og eventyr»).
export type StreamQuery = { providers: number[]; kinds: Kind[]; genres: number[]; without: number[]; only: string[]; hide: string[]; lang: string | null; sort: StreamSort; hideSeen: boolean; person: number | null; title: string[][]; offset: number }
export function streamQuery(q: Record<string, string | undefined>): StreamQuery | null {
	const providers = [...new Set((q.providers ?? q.provider ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20)
	if (!providers.length) return null
	const wanted = (q.kinds ?? '').split(',')
	const kinds = KINDS.filter((k) => wanted.includes(k))
	if (!kinds.length) kinds.push('movie')
	const person = Number(q.person)
	const genreList = (v: string | undefined) => [...new Set((v ?? '').split(',').map(Number).filter((g) => Number.isInteger(g) && kinds.some((k) => genreNameOf(k, g))))].slice(0, 20)
	const genres = genreList(q.genre)
	const without = genreList(q.no_genre).filter((g) => !genres.includes(g))
	return {
		providers,
		kinds,
		genres,
		without,
		only: parseLabels(q.only),
		hide: parseLabels(q.hide).filter((l) => !parseLabels(q.only).includes(l)),
		lang: q.lang && STREAM_LANGS.includes(q.lang) ? sprakKode(q.lang) : null, // «cn» (kantonesisk) og «zh» er ett språk
		sort: (STREAM_SORTS as readonly string[]).includes(q.sort ?? '') ? (q.sort as StreamSort) : 'popular',
		hideSeen: q.hide_seen === '1',
		person: Number.isInteger(person) && person > 0 ? person : null,
		title: titleWords(q.q),
		offset: Math.min(20000, Math.max(0, Math.floor(Number(q.offset) || 0))),
	}
}

// ORDER BY for hver sortering. Filmer uten dato havner sist; «Best karakter» krever minst 200 stemmer for å komme øverst.
export const SORT_SQL: Record<StreamSort, string> = {
	popular: 'pop DESC',
	rating: 'CASE WHEN votes >= 200 THEN 0 ELSE 1 END, vote DESC',
	new: 'release_date IS NULL, release_date DESC',
	old: 'release_date IS NULL, release_date ASC',
	title: `${sortTitleSql('title')} COLLATE NOCASE ASC`, // ordet etter «The» (2026-12-28)
}
