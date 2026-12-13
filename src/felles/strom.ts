// Strømmekatalog (punkt 222): hele utvalget til én strømmetjeneste i Norge, fra TMDB discover (data fra JustWatch).
// Rene hjelpere uten nettverk, så de kan testes: hvilke tjenester som vises først, og parametrene til discover.

// TMDB sine sjanger-id-er for film, med engelske navn (samme navn som i biblioteket og film_info; vises på norsk i appen)
export const TMDB_GENRES: Record<number, string> = {
	28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family',
	14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction',
	10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western',
}

// Originalspråk man kan velge (ISO 639-1, som TMDB bruker). Navnene lages i nettleseren (Intl.DisplayNames).
export const STREAM_LANGS = ['en', 'no', 'sv', 'da', 'fi', 'is', 'fr', 'de', 'it', 'es', 'pt', 'nl', 'pl', 'ru', 'ja', 'ko', 'zh', 'cn', 'hi', 'fa', 'tr', 'ar']

// De norske hovedtjenestene vises som knapper øverst; resten ligger i «Flere tjenester». Varianter med reklame
// eller som «kanal» hos en annen tjeneste (f.eks. «Netflix Standard with Ads», «… Amazon Channel») regnes ikke som hovedtjeneste.
const MAIN = [/^netflix$/i, /^nrk/i, /^viaplay$/i, /^(hbo )?max$/i, /^hbo max$/i, /^amazon prime video$/i, /^disney ?(plus|\+)$/i, /^filmoteket/i, /^skyshowtime$/i, /^tv ?2 play$/i, /^apple tv\+?$/i, /^mubi$/i]
const VARIANT = /with ads|channel|kids|basic/i

export type Provider = { id: number; name: string; logo_path: string | null; main: boolean }

export function sortProviders(raw: any[]): Provider[] {
	const list = (raw ?? [])
		.filter((p) => Number.isInteger(p?.provider_id) && p?.provider_name)
		.map((p) => ({
			id: p.provider_id as number,
			name: String(p.provider_name),
			logo_path: (p.logo_path as string) ?? null,
			prio: Number(p.display_priorities?.NO ?? p.display_priority ?? 999),
			main: !VARIANT.test(p.provider_name) && MAIN.some((re) => re.test(String(p.provider_name).trim())),
		}))
	const order = (p: Provider) => {
		const i = MAIN.findIndex((re) => re.test(p.name.trim()))
		return i < 0 ? 99 : i
	}
	list.sort((a, b) => Number(b.main) - Number(a.main) || (a.main ? order(a) - order(b) : a.prio - b.prio) || a.name.localeCompare(b.name))
	return list.map(({ prio: _p, ...p }) => p)
}

export const STREAM_SORTS = ['popular', 'rating', 'new', 'old'] as const
export type StreamSort = (typeof STREAM_SORTS)[number]

// Parametere til /discover/movie. null = ugyldig tjeneste.
export function discoverParams(q: Record<string, string | undefined>, today: string): Record<string, string> | null {
	const provider = Number(q.provider)
	if (!Number.isInteger(provider) || provider <= 0) return null
	const page = Math.min(500, Math.max(1, Math.floor(Number(q.page) || 1)))
	const sort = (STREAM_SORTS as readonly string[]).includes(q.sort ?? '') ? (q.sort as StreamSort) : 'popular'
	const p: Record<string, string> = {
		watch_region: 'NO',
		with_watch_providers: String(provider),
		// Inkludert i abonnement, gratis (f.eks. NRK TV) eller med reklame; ikke leie og kjøp
		with_watch_monetization_types: 'flatrate|free|ads',
		language: 'en-US',
		include_adult: 'false',
		page: String(page),
	}
	if (sort === 'popular') p.sort_by = 'popularity.desc'
	else if (sort === 'rating') {
		p.sort_by = 'vote_average.desc'
		p['vote_count.gte'] = '200' // ellers kommer filmer med to stemmer øverst
	} else if (sort === 'new') {
		p.sort_by = 'primary_release_date.desc'
		p['primary_release_date.lte'] = today // ikke filmer som kommer senere
	} else p.sort_by = 'primary_release_date.asc'
	const genre = Number(q.genre)
	if (TMDB_GENRES[genre]) p.with_genres = String(genre)
	if (q.lang && STREAM_LANGS.includes(q.lang)) p.with_original_language = q.lang
	return p
}
