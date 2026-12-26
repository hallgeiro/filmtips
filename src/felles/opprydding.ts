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

export async function gjorOmKjenteBoxSet(env: Bindings): Promise<number> {
	const c = { env } as unknown as Ctx
	let n = 0
	for (const [row, films] of KJENTE_BOXSET) {
		const finnes = await env.DB.prepare(`SELECT 1 FROM library WHERE id = ? AND collection = 1 AND owner = 'Hallgeir'`).bind(row).first()
		if (!finnes) continue
		const r = await convertCollection(c, row, films)
		if ('id' in r) n++
		else console.error('Box set', row, r.error)
	}
	return n
}

export async function nattOpprydding(env: Bindings) {
	const boxset = await gjorOmKjenteBoxSet(env)
	const tomme = await ryddTommeUtgaver(env)
	return { boxset, tomme }
}
