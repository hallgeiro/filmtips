// Felles sjangre for film og TV (punkt 327, valgt av eieren 2026-12-15): 14 sjangre i stedet for rundt 60 navn fra TMDB,
// CLZ og egne rettelser. Sjangrene lagres som før (engelske navn i library/film_info/genre_edits, TMDB-id-er i
// stream_titles); tabellen under oversetter dem når de vises, telles og filtreres. Import gir derfor ingen konflikter:
// et kjent navn havner i sin gruppe, et ukjent vises som det er.
// SAMME TABELL står i public/js/felles.js (GENRE_GROUPS) – endre begge.
// label = navnet i appen (og verdien i filtrene), names = navn som hører til (første = det som lagres ved redigering),
// movie/tv = TMDB-sjanger-id-er for film og TV-serier.
export type GenreGroup = { label: string; names: string[]; movie: number[]; tv: number[] }
export const GENRE_GROUPS: GenreGroup[] = [
	{ label: 'Action og eventyr', names: ['Action', 'Adventure', 'Action & Adventure', 'Martial Arts', 'Samurai'], movie: [28, 12], tv: [10759] },
	{ label: 'Animasjon', names: ['Animation', 'Anime'], movie: [16], tv: [16] },
	{ label: 'Barn og familie', names: ['Family', 'Kids', 'Children'], movie: [10751], tv: [10751, 10762] },
	{ label: 'Dokumentar', names: ['Documentary', 'Exercise'], movie: [99], tv: [99] },
	{ label: 'Drama', names: ['Drama', 'Biography', 'Soap', 'Historical Drama', 'Play', 'Religious'], movie: [18], tv: [18, 10766] },
	{ label: 'Historie og krig', names: ['History', 'War', 'Politics', 'War & Politics'], movie: [36, 10752], tv: [10768] },
	{ label: 'Komedie', names: ['Comedy', 'Satire', 'Comic'], movie: [35], tv: [35] },
	{ label: 'Krim og thriller', names: ['Crime', 'Thriller', 'Mystery', 'Suspense', 'Film Noir', 'British Noir', 'French Noir', 'Neo Noir', 'Gangster', 'Police'], movie: [80, 53, 9648], tv: [80, 9648] },
	{ label: 'Musikk', names: ['Music', 'Musical', 'Opera', 'Concert', 'Ballet'], movie: [10402], tv: [] },
	{ label: 'Reality og underholdning', names: ['Reality', 'Sports', 'Talk', 'Talk-Show', 'News'], movie: [], tv: [10764, 10767, 10763] },
	{ label: 'Romantikk', names: ['Romance'], movie: [10749], tv: [10749] },
	{ label: 'Science fiction og fantasy', names: ['Science Fiction', 'Fantasy', 'Sci-Fi & Fantasy'], movie: [878, 14], tv: [10765] },
	{ label: 'Skrekk', names: ['Horror', 'Giallo'], movie: [27], tv: [] },
	{ label: 'Western', names: ['Western', 'Western Noir', 'Euro Western'], movie: [37], tv: [37] },
]
export const GENRE_LABELS = GENRE_GROUPS.map((g) => g.label)
const byName = new Map<string, GenreGroup>()
for (const g of GENRE_GROUPS) for (const n of [g.label, ...g.names]) byName.set(n.toLowerCase(), g)

// Gruppen til et sjangernavn (engelsk, norsk etikett, uansett store/små bokstaver), eller undefined for ukjente navn
export const groupOf = (name: string) => byName.get(String(name).trim().toLowerCase())
// «Action | Adventure | Police | Egen» → ['Action og eventyr', 'Krim og thriller', 'Egen'] (ukjente navn beholdes)
export function groupLabels(genres: string | string[] | null | undefined): string[] {
	const list = Array.isArray(genres) ? genres : String(genres ?? '').split('|')
	return [...new Set(list.map((x) => String(x).trim()).filter(Boolean).map((x) => groupOf(x)?.label ?? x))]
}
// Bare de kjente gruppene for en tittel (ukjente navn telles ikke i «bare disse sjangrene»)
export const knownGroups = (genres: string | string[] | null | undefined) => groupLabels(genres).filter((l) => byName.has(l.toLowerCase()))
// Sjangernavnene i en gruppe (for LIKE-søk i library/film_info), og navnet som lagres når en gruppe velges i redigeringen
export const namesOf = (label: string) => {
	const g = groupOf(label)
	return g ? [g.label, ...g.names] : [label]
}
// Bare etikettene byttes («Krim og thriller» → «Crime»); engelske navn («Thriller») lagres som de er
export const storedName = (label: string) => GENRE_GROUPS.find((g) => g.label.toLowerCase() === String(label).trim().toLowerCase())?.names[0] ?? label
// TMDB-id-er for en type
export const idsOf = (label: string, kind: 'movie' | 'tv') => groupOf(label)?.[kind] ?? []
export const allIds = (kind: 'movie' | 'tv') => GENRE_GROUPS.flatMap((g) => g[kind])
export const groupOfId = (kind: 'movie' | 'tv', id: number) => GENRE_GROUPS.find((g) => g[kind].includes(id))?.label
// Gyldige etiketter fra en kommaseparert parameter (høyst 20)
export const parseLabels = (v: string | undefined) => [...new Set((v ?? '').split(',').map((x) => groupOf(x)?.label).filter((x): x is string => !!x))].slice(0, 20)

// «Bare disse sjangrene» (punkt 322) med grupper: tittelen må ha minst én kjent gruppe, og alle må være valgt
// Sjangerlisten (punkt 329/330): «Vis» = minst én av disse (tom = alle), «Skjul» = ingen av disse.
export const onlyFits = (groups: string[], selected: string[], hide: string[] = []) =>
	(!selected.length || groups.some((g) => selected.includes(g))) && !groups.some((g) => hide.includes(g))
