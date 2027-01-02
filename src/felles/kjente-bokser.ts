// Kjente bokser (punkt 614, eieren 2027-01-02: «vil de bli tilgjengelige som box set når vi skanner»). Når produktnavnet
// fra strekkoden (labelkatalogen, Biblioteksentralen, Rarewaves …) passer med en boks vi kjenner, tilbys hele boksen:
// 1) boksene i de låste referanselistene (DVDBeaver), der filmene har TMDB-id og utgaven er «Navn (Label)» eller
//    «Navn (Label, 4K UHD)» (punkt 590/595), og 2) Criterion-boksene i labelkatalogen (`label_releases.box`), der
//    filmene bare har tittel og år og slås opp i TMDB. Leser bare; ingen D1-endring.
import type { Ctx } from './typer'
import { hitFrom, searchTmdb, tmdb, type Hit } from './tmdb'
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

// ---------- Boks der bare navnet er kjent (punkt 615) ----------
// Eieren 2027-01-02 skannet «Essential Jacques Tati» (StudioCanal): UPCitemdb kjente navnet, men TMDB hadde ingen film med
// det navnet og ingen kjent boks het det samme. Ser navnet ut som en boks, prøves 1) en samling hos TMDB («Fritt Vilt
// Trilogien» → samlingen med de tre filmene) og 2) en person («Jacques Tati» → filmene han har regissert, ellers spilt i).
// Fra en person vet vi ikke hvilke filmer boksen har, så eieren krysser av (`velg: true`).
export const BOKSORD =
	/\b(collection|complete|essential|essentials|box ?set|boxset|boks|box|trilogy|trilogien|trilogi|quadrilogy|anthology|samleboks|samlebox|samling|samlingen|filmsamling|the films of|films of|\d+ films?|\d+ filmer|double feature|volume \w+|vol\.? ?\d+|masterpiece|masterworks|legacy|ultimate|definitive)\b/i

// Navnet uten boksord, format og parenteser: «Essential Jacques Tati (Blu-ray)» → «Jacques Tati»
export function kjerneNavn(t: string): string {
	return t
		.replace(/[\[(][^\])]*[\])]/g, ' ')
		.replace(/\b(blu-?ray|dvd|4k|uhd|ultra hd|limited edition|special edition|edition|remastered|restored)\b/gi, ' ')
		.replace(new RegExp(BOKSORD.source, 'gi'), ' ')
		.replace(/^\s*(the|a)\s+/i, '')
		.replace(/\s+(the|of|and|&)\s*$/i, '')
		.replace(/[:\-–,&+]+/g, ' ')
		.replace(/\s{2,}/g, ' ')
		.trim()
}

export const CRITERION = /\(?\s*the criterion collection\s*\)?|criterion collection\s*:?/gi

export type NavnBoks = KjentBoks & { velg: boolean }

// Ord som alene sier at det er en boks. «Complete», «Essential» o.l. kan også stå på én film («The Complete Metropolis»).
const STERKE = /\b(collection|box ?set|boxset|boks|trilogy|trilogien|trilogi|quadrilogy|anthology|samleboks|samlebox|samling|samlingen|filmsamling|films of|\d+ films|\d+ filmer|double feature|volume \w+|vol\.? ?\d+)\b/i

// `filmtitler`: titlene TMDB fant på produktnavnet. Er kjernen selv en film og boksordet svakt, er det én film.
export async function boksFraNavn(c: Ctx, titler: (string | null | undefined)[], filmtitler: string[] = []): Promise<NavnBoks | null> {
	// «Stalker - The Criterion Collection» er én film: serienavnet hos butikken teller ikke som boksord (punkt 616)
	const navn = titler.map((t) => (t ?? '').replace(CRITERION, ' ').replace(/\s{2,}/g, ' ').trim()).find((t) => !!t && BOKSORD.test(t))
	if (!navn) return null
	const kjerne = kjerneNavn(navn)
	if (kjerne.length < 3) return null
	const k = tittelNokkel(kjerne)
	if (!STERKE.test(navn) && filmtitler.some((t) => tittelNokkel(t) === k)) return null
	const lik = (a: string) => {
		const x = tittelNokkel(a.replace(/\s*[-–]?\s*(collection|samling|samlingen|filmsamling)$/i, ''))
		return x === k || ` ${x} `.includes(` ${k} `) || ` ${k} `.includes(` ${x} `)
	}
	// 1) Samling
	try {
		const s = await tmdb(c, '/search/collection', { query: kjerne, language: 'en-US' })
		const treff = ((s.results ?? []) as any[]).find((r) => lik(String(r.name ?? '')) || lik(String(r.original_name ?? '')))
		if (treff) {
			const col = await tmdb(c, `/collection/${treff.id}`, { language: 'en-US' })
			const films = ((col.parts ?? []) as any[])
				.filter((p) => p.release_date)
				.sort((a, b) => String(a.release_date).localeCompare(String(b.release_date)))
				.map((p) => hitFrom(p, 'movie'))
			if (films.length > 1) return { navn: rensNavn(navn), label: null, format: null, films, kilde: 'samlingen hos TMDB', velg: false }
		}
	} catch {}
	// 2) Person: regi først, ellers roller
	try {
		const s = await tmdb(c, '/search/person', { query: kjerne, language: 'en-US' })
		const p = ((s.results ?? []) as any[]).find((r) => tittelNokkel(String(r.name ?? '')) === k)
		if (!p) return null
		const cr = await tmdb(c, `/person/${p.id}/movie_credits`, { language: 'en-US' })
		const regi = ((cr.crew ?? []) as any[]).filter((m) => m.job === 'Director')
		const liste = regi.length >= 2 ? regi : ((cr.cast ?? []) as any[])
		const sett = new Set<number>()
		const films = liste
			.filter((m) => m.release_date && !sett.has(m.id) && (sett.add(m.id), true))
			.sort((a, b) => String(a.release_date).localeCompare(String(b.release_date)))
			.slice(0, 50)
			.map((m) => hitFrom(m, 'movie'))
		if (films.length > 1) return { navn: rensNavn(navn), label: null, format: null, films, kilde: `${regi.length >= 2 ? 'filmene regissert av' : 'filmene med'} ${p.name} hos TMDB`, velg: true }
	} catch {}
	return null
}

// Boksnavnet slik det vises: uten format og butikkmerknader i parentes
const rensNavn = (t: string) => t.replace(/\s*[\[(][^\])]*(blu-?ray|dvd|4k|uhd|edition|region|disc)[^\])]*[\])]/gi, '').replace(/\s{2,}/g, ' ').trim()
