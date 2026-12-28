// Opprydding i utgavene (punkt 434, egen pull request etter punkt 433). Kjøres i nattjobben etter sikkerhetskopien.
//
// 1. Tomme utgaver: før punkt 433 laget appen en rad i `library_editions` hver gang en film ble vist (bare format, label,
//    strekkode og «Lagt til» kopiert fra filmen). Nå vises det samme som en virtuell utgave, så radene er overflødige. Bare
//    rader som gir nøyaktig det samme tilbake slettes: filmens eneste utgave, ikke i noe box set, ingen andre felt fylt inn,
//    samme format, label, strekkode og dato som filmen, ikke brukt i utlån, og uten bilder i R2. Trygt å kjøre hver natt.
// 2. Gamle CLZ-box set der alle filmene finnes i biblioteket (sjekket i D1 2026-12-25), gjøres om til ekte box set én gang.
//    Finnes ikke raden lenger (allerede gjort om, eller slettet), skjer ingenting.
import type { Bindings, Ctx } from './typer'
import { convertCollection } from '../ruter/utgaver'
import { addToLibrary } from '../ruter/legg-til'
import { matchTitle, norm } from './matching'
import { tmdb } from './tmdb'

const TOMME = `SELECT s.id FROM library_editions s JOIN library l ON l.id = s.library_id
	WHERE s.edition IS NULL AND s.country IS NULL AND s.region IS NULL AND s.discs IS NULL AND s.color IS NULL AND s.released IS NULL
	  AND s.specs IS NULL AND s.extras IS NULL AND s.note IS NULL AND s.description IS NULL AND s.catalog IS NULL AND s.cert IS NULL
	  AND s.years IS NULL AND s.limited IS NULL
	  AND s.id NOT IN (SELECT edition_id FROM edition_films)
	  AND s.library_id NOT IN (SELECT library_id FROM edition_films)
	  AND s.id NOT IN (SELECT edition_id FROM loans WHERE edition_id IS NOT NULL)
	  AND (SELECT COUNT(*) FROM library_editions x WHERE x.library_id = s.library_id) = 1
	  AND s.format = l.formats AND COALESCE(s.label, '') = COALESCE(l.distributor, '')
	  AND (s.barcode IS NULL OR s.barcode = l.barcode) AND s.added_date IS l.added_date`

// Utgaver med bilder i R2 (`utgaver/<id>/…`)
async function medBilder(env: Bindings): Promise<number[] | null> {
	if (!env.IMAGES) return null
	const ids: number[] = []
	let cursor: string | undefined
	do {
		const r = await env.IMAGES.list({ prefix: 'utgaver/', delimiter: '/', cursor })
		for (const p of r.delimitedPrefixes) ids.push(Number(p.split('/')[1]) || 0)
		cursor = r.truncated ? r.cursor : undefined
	} while (cursor)
	return ids
}

export async function ryddTommeUtgaver(env: Bindings): Promise<number> {
	const bilder = await medBilder(env)
	if (!bilder) return 0 // uten bildebøtta vet vi ikke hvilke som har bilder
	const r = await env.DB.prepare(`DELETE FROM library_editions WHERE id IN (${TOMME}) AND id NOT IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(bilder)).run()
	return r.meta.changes ?? 0
}

// CLZ-raden (library.id) → filmene i box setet, i rekkefølge (library.id, alle i Hallgeirs bibliotek)
export const KJENTE_BOXSET: [number, number[]][] = [
	[1892, [2282, 2058, 2178]], // Before Trilogy: Before Sunrise, Before Sunset, Before Midnight
	[2173, [6721, 6724, 6720]], // The Human Condition I–III
	[2578, [1876, 2600, 2372, 1795, 2205, 1727]], // Lone Wolf and Cub: alle seks filmene
	[2648, [2405, 1968, 2086]], // Mission: Impossible 1–3
]

// Punkt 437: de andre CLZ-samlingene. Filmene står i settets rekkefølge: tall er library.id for filmer som finnes, et objekt
// er en film som mangler og legges i biblioteket med box setets format. `id` er TMDB-id (sjekkes mot året), ellers søkes
// tittel og år hos TMDB, og bare et eksakt treff godtas. Finnes ikke alle filmene, venter hele settet til neste natt
// (feilen står i loggen), så ingenting blir halvveis. Innholdet er sjekket mot utgiverne 2026-12-27.
// `key` og `regi` (punkt 438): søk hos TMDB, og godta et treff fra året ±1 der tittelen eller originaltittelen inneholder
// `key` og regissøren inneholder `regi` (begge som `norm`). Brukes der TMDB-tittelen ikke er kjent nøyaktig.
export type BoxFilm = number | { t: string; y: number; id?: number; key?: string; regi?: string }
export const FLERE_BOXSET: [number, BoxFilm[]][] = [
	[2193, [2784, 2745, 2469]], // Buster Keaton: 3 Films (Eureka 2017): Sherlock Jr., The General, Steamboat Bill, Jr.
	// Jim Jarmusch: The Complete Collection (Arthaus 2014, 12 filmer)
	[1700, [2501, 2616, 2115, 2337, 2070, 2318, 1854, 2136, 2083, 2267, 2574, 2611]],
	[2339, [2654, 2160, 2264, 2669, 1744, 2473]], // The Almodóvar Collection (StudioCanal 2016, seks filmer)
	// The Werner Herzog Collection (BFI 2014, 18 filmer)
	[
		1720,
		[
			{ t: 'The Unprecedented Defence of the Fortress Deutschkreuz', y: 1967, key: 'deutschkreuz', regi: 'herzog' },
			{ t: 'Last Words', y: 1968, key: 'last words', regi: 'herzog' },
			{ t: 'Precautions Against Fanatics', y: 1969, key: 'fanatics', regi: 'herzog' },
			{ t: 'Handicapped Future', y: 1971, key: 'handicapped future', regi: 'herzog' },
			1843, // Fata Morgana
			2198, // Land of Silence and Darkness
			2563, // Aguirre
			{ t: 'The Great Ecstasy of Woodcarver Steiner', y: 1974, key: 'steiner', regi: 'herzog' },
			1990, // Kaspar Hauser
			1681, // Heart of Glass
			{ t: 'How Much Wood Would a Woodchuck Chuck', y: 1976, key: 'woodchuck', regi: 'herzog' },
			2710, // Stroszek
			2508, // Nosferatu
			1722, // Woyzeck
			{ t: "Huie's Sermon", y: 1981, key: 'sermon', regi: 'herzog' },
			{ t: "God's Angry Man", y: 1980, key: 'angry man', regi: 'herzog' },
			2186, // Fitzcarraldo
			2528, // Cobra Verde
		],
	],
	[1718, [6726, { t: 'The Lord of the Rings: The Two Towers', y: 2002, id: 121 }, 6722]],
	[
		2283,
		[
			{ t: "Harry Potter and the Philosopher's Stone", y: 2001, id: 671 },
			{ t: 'Harry Potter and the Chamber of Secrets', y: 2002, id: 672 },
			{ t: 'Harry Potter and the Prisoner of Azkaban', y: 2004, id: 673 },
			{ t: 'Harry Potter and the Goblet of Fire', y: 2005, id: 674 },
			{ t: 'Harry Potter and the Order of the Phoenix', y: 2007, id: 675 },
			{ t: 'Harry Potter and the Half-Blood Prince', y: 2009, id: 767 },
			2584, // Deathly Hallows: Part 1
			{ t: 'Harry Potter and the Deathly Hallows: Part 2', y: 2011, id: 12445 },
		],
	],
	[
		2365,
		[
			{ t: 'Ice Age', y: 2002, id: 425 },
			{ t: 'Ice Age: The Meltdown', y: 2006, id: 950 },
			{ t: 'Ice Age: Dawn of the Dinosaurs', y: 2009, id: 8355 },
		],
	],
	[
		2482,
		[
			{ t: 'Cold Prey', y: 2006, key: 'cold prey', regi: 'uthaug' },
			{ t: 'Cold Prey 2', y: 2008, key: 'cold prey', regi: 'stenberg' },
			{ t: 'Cold Prey 3', y: 2010, key: 'cold prey', regi: 'sandemose' },
		],
	],
	[
		2030,
		[
			{ t: 'Samurai I Musashi Miyamoto', y: 1954, key: 'musashi', regi: 'inagaki' },
			{ t: 'Samurai II Duel at Ichijoji Temple', y: 1955, key: 'ichijoji', regi: 'inagaki' },
			{ t: 'Samurai III Duel at Ganryu Island', y: 1956, key: 'ganryu', regi: 'inagaki' },
		],
	],
	[
		2063,
		[
			{ t: 'Female Prisoner 701 Scorpion', y: 1972, key: '701 scorpion', regi: 'ito' },
			{ t: 'Female Prisoner Scorpion Jailhouse 41', y: 1972, key: 'jailhouse 41', regi: 'ito' },
			{ t: 'Female Prisoner Scorpion Beast Stable', y: 1973, key: 'beast stable', regi: 'ito' },
			{ t: 'Female Prisoner Scorpion Grudge Song', y: 1973, key: 'grudge song', regi: 'hasebe' },
		],
	],
]

// TMDB-id for en film som mangler, eller null når den ikke kan bekreftes
export async function finnTmdb(c: Ctx, f: Exclude<BoxFilm, number>): Promise<number | null> {
	if (f.id) {
		try {
			const m = await tmdb(c, `/movie/${f.id}`, { language: 'en-US' })
			const y = Number(String(m.release_date ?? '').slice(0, 4)) || 0
			return Math.abs(y - f.y) <= 1 ? f.id : null
		} catch {
			return null
		}
	}
	const m = await matchTitle(c, f.t, f.y, false, true)
	if (m.match === 'exact' && m.tmdb_id) return m.tmdb_id
	if (!f.key || !f.regi) return null
	const { key, regi } = f
	try {
		const sett = new Map<number, any>()
		for (const q of [f.t, key])
			for (const r of (await tmdb(c, '/search/movie', { query: q, language: 'en-US', include_adult: 'false' })).results ?? []) sett.set(r.id, r)
		for (const r of sett.values()) {
			const y = Number(String(r.release_date ?? '').slice(0, 4)) || 0
			if (Math.abs(y - f.y) > 1 || !(norm(r.title ?? '').includes(key) || norm(r.original_title ?? '').includes(key))) continue
			const d = await tmdb(c, `/movie/${r.id}/credits`, {})
			if (((d.crew ?? []) as any[]).some((p) => p.job === 'Director' && norm(p.name ?? '').includes(regi))) return r.id
		}
	} catch {}
	return null
}

export async function gjorOm(c: Ctx, row: number, films: BoxFilm[]): Promise<boolean> {
	const r0 = await c.env.DB.prepare(`SELECT formats FROM library WHERE id = ? AND collection = 1 AND owner = 'Hallgeir'`).bind(row).first<{ formats: string }>()
	if (!r0) return false // allerede gjort om, eller slettet
	const tmdbIds = new Map<number, number>()
	for (const [i, f] of films.entries()) {
		if (typeof f === 'number') continue
		const id = await finnTmdb(c, f)
		if (!id) {
			console.error('Box set', row, 'fant ikke', f.t, f.y)
			return false
		}
		tmdbIds.set(i, id)
	}
	const fmt = (r0.formats || 'Blu-ray').split('|')[0]
	const ids: number[] = []
	for (const [i, f] of films.entries()) {
		if (typeof f === 'number') ids.push(f)
		else {
			const a = await addToLibrary(c, 'Hallgeir', tmdbIds.get(i)!, 'movie', [fmt])
			if ('error' in a) {
				console.error('Box set', row, f.t, a.error)
				return false
			}
			ids.push(a.id)
		}
	}
	const r = await convertCollection(c, row, ids)
	if ('error' in r) console.error('Box set', row, r.error)
	return 'id' in r
}

export async function gjorOmKjenteBoxSet(env: Bindings): Promise<number> {
	const c = { env } as unknown as Ctx
	let n = 0
	for (const [row, films] of [...KJENTE_BOXSET, ...FLERE_BOXSET]) if (await gjorOm(c, row, films)) n++
	return n
}

export async function nattOpprydding(env: Bindings) {
	const boxset = await gjorOmKjenteBoxSet(env)
	const tomme = await ryddTommeUtgaver(env)
	return { boxset, tomme }
}
