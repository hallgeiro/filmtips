// Kjente bokser (punkt 614, eieren 2027-01-02: «vil de bli tilgjengelige som box set når vi skanner»). Når produktnavnet
// fra strekkoden (labelkatalogen, Biblioteksentralen, Rarewaves …) passer med en boks vi kjenner, tilbys hele boksen:
// 1) boksene i de låste referanselistene (DVDBeaver), der filmene har TMDB-id og utgaven er «Navn (Label)» eller
//    «Navn (Label, 4K UHD)» (punkt 590/595), og 2) Criterion-boksene i labelkatalogen (`label_releases.box`), der
//    filmene bare har tittel og år og slås opp i TMDB. Leser bare; ingen D1-endring.
import type { Ctx } from './typer'
import { searchTmdb, type Hit } from './tmdb'
import { tittelNokkel } from './varsler'

export type KjentBoks = { navn: string; label: string | null; format: string | null; films: Hit[]; kilde: string }

// «Radical Japan: Survival and Desire (Radiance)» → navn, label og format
export function boksFraUtgave(t: string): { navn: string; label: string; format: string } | null {
	const m = /^(.+) \(([^(),]+)(?:, ([^()]+))?\)$/.exec(t.trim())
	if (!m || /^(4K UHD|Blu-ray|DVD)$/.test(m[2])) return null
	return { navn: m[1].trim(), label: m[2].trim(), format: /4K/.test(m[3] ?? '') ? '4K UHD' : 'Blu-ray' }
}

// Passer produktnavnet med boksnavnet? Hele ord, og boksnavnet må være langt nok til ikke å treffe tilfeldig.
export function passerBoks(produkt: string, boks: string): boolean {
	const p = ` ${tittelNokkel(produkt)} `
	const b = ` ${tittelNokkel(boks)} `
	if (b.trim().length < 8 || p.trim().length < 8) return false
	return p.includes(b) || (b.includes(p) && p.trim().length >= 14)
}

// Den kjente boksen produktnavnene passer med (lengste boksnavn vinner), eller null
export async function finnKjentBoks(c: Ctx, titler: (string | null | undefined)[]): Promise<KjentBoks | null> {
	const navn = [...new Set(titler.filter((t): t is string => !!t && t.trim().length >= 8))]
	if (!navn.length) return null
	const passer = (boks: string) => navn.some((t) => passerBoks(t, boks))

	// 1) Referanselistene
	const { results: rader } = await c.env.DB.prepare(
		`SELECT i.edition, i.tmdb_id, i.media_type, i.title, i.year, i.poster_path, MIN(i.position) AS pos FROM film_list_items i JOIN film_lists l ON l.id = i.list_id
		 WHERE l.locked = 1 AND i.tmdb_id > 0 AND i.edition LIKE '%(%)' GROUP BY i.edition, i.tmdb_id, i.media_type ORDER BY i.edition, pos`,
	).all<{ edition: string; tmdb_id: number; media_type: string; title: string; year: number | null; poster_path: string | null }>()
	let best: { edition: string; b: NonNullable<ReturnType<typeof boksFraUtgave>> } | null = null
	for (const ed of new Set(rader.map((r) => r.edition))) {
		const b = boksFraUtgave(ed)
		if (b && passer(b.navn) && (!best || b.navn.length > best.b.navn.length)) best = { edition: ed, b }
	}
	if (best) {
		const films = rader
			.filter((r) => r.edition === best!.edition)
			.map((r): Hit => ({ id: r.tmdb_id, media_type: r.media_type === 'tv' ? 'tv' : 'movie', title: r.title, original_title: null, year: r.year ? String(r.year) : null, poster_path: r.poster_path, overview: '' }))
		if (films.length > 1) return { navn: best.b.navn, label: best.b.label, format: best.b.format, films, kilde: 'referanselistene' }
	}

	// 2) Criterion-boksene i labelkatalogen
	const { results: bokser } = await c.env.DB.prepare(`SELECT DISTINCT box FROM label_releases WHERE source = 'criterion' AND box IS NOT NULL AND box <> ''`).all<{ box: string }>()
	const boks = bokser.map((r) => r.box).filter(passer).sort((a, b) => b.length - a.length)[0]
	if (!boks) return null
	const { results: filmer } = await c.env.DB.prepare(`SELECT title, year FROM label_releases WHERE source = 'criterion' AND box = ? ORDER BY id LIMIT 30`)
		.bind(boks)
		.all<{ title: string; year: number | null }>()
	const svar = await Promise.all(filmer.map((f) => searchTmdb(c, f.title, 'movie').catch(() => [] as Hit[])))
	const films: Hit[] = []
	const sett = new Set<number>()
	svar.forEach((treff, i) => {
		const y = filmer[i].year
		const h = (y ? treff.find((t) => Math.abs((Number(t.year) || 0) - y) <= 1) : null) ?? treff[0]
		if (h && !sett.has(h.id)) sett.add(h.id), films.push(h)
	})
	return films.length > 1 ? { navn: boks, label: 'Criterion', format: null, films, kilde: 'labelkatalogen (Criterion)' } : null
}
