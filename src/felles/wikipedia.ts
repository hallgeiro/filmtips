// Omtale fra Wikipedia i filmvinduet (punkt 472, som «Om albumet» i Samler). Riktig artikkel finnes via Wikidata, ikke tittelsøk:
// først TMDB-id-en (P4947 film, P4983 TV-serie), så IMDb-id-en (P345). Fra Wikidata-oppføringen tas lenkene til norsk (bokmål)
// Wikipedia (svensk og dansk for svenske og danske filmer, så norsk og engelsk), og innledningen av artikkelen hentes som ren tekst.
// En tekst som er (nesten) lik omtalen under en utgave av filmen, tas ikke med (eieren 2026-12-28). Ingenting lagres i D1; svarene hurtigbufres hos
// Cloudflare i en uke. Teksten er CC BY-SA, så klienten viser kilde og lenke.
import { tmdb } from './tmdb'
import type { Ctx } from './typer'

const UA = 'Filmtip/1.0 ( https://filmtip.fun )'
const UKE = 604800
export const WIKI_SPRAK = ['sv', 'da', 'no', 'en'] as const
type Sprak = (typeof WIKI_SPRAK)[number]
// Svenske filmer fra svensk Wikipedia og danske fra dansk, ellers norsk; engelsk til slutt (eieren 2026-12-28)
export function sprakFor(originalLanguage: string): Sprak[] {
	if (originalLanguage === 'sv') return ['sv', 'no', 'en']
	if (originalLanguage === 'da') return ['da', 'no', 'en']
	return ['no', 'en']
}

// Ordene i en tekst (små bokstaver, uten aksenter og tegn), for å kjenne igjen samme tekst
const ordIn = (t: string) =>
	new Set(
		String(t ?? '')
			.toLowerCase()
			.normalize('NFKD')
			.replace(/[\u0300-\u036f]/g, '')
			.split(/[^a-z0-9æøå]+/)
			.filter((w) => w.length > 2),
	)
// Nesten lik: minst 80 % av ordene i den korteste teksten finnes i den andre (og den har minst 12 ord)
export function nestenLik(a: string, b: string): boolean {
	const A = ordIn(a)
	const B = ordIn(b)
	const [liten, stor] = A.size <= B.size ? [A, B] : [B, A]
	if (liten.size < 12) return false
	let felles = 0
	for (const w of liten) if (stor.has(w)) felles++
	return felles / liten.size >= 0.8
}
export type WikiOmtale = { lang: Sprak; title: string; text: string; url: string }

async function wikiJson(url: string): Promise<any | null> {
	const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, cf: { cacheTtl: UKE, cacheEverything: true } })
	if (res.status === 429 || res.status === 503) throw new Error('Wikipedia er opptatt')
	if (!res.ok) return null
	try {
		return await res.json()
	} catch {
		return null
	}
}

export const wikiUrl = (lang: string, title: string) =>
	`https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/')}`

// Ren tekst, høyst rundt 4 000 tegn, kuttet ved en setningsslutt. Avsnitt beholdes.
export function kortNed(text: string, max = 4000): string {
	const t = String(text ?? '')
		.replace(/<[^>]*>/g, '')
		.replace(/[ \t]+/g, ' ')
		.replace(/\s*\n\s*/g, '\n\n')
		.trim()
	if (t.length <= max) return t
	const cut = t.slice(0, max)
	const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
	if (end > max * 0.5) return cut.slice(0, end + 1)
	return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:\s]+$/, '') + '…'
}

// Wikidata-oppføringen (Q-nummer) med en bestemt egenskap, f.eks. P4947=603. Bare når nøyaktig én oppføring har den.
async function wikidataMed(egenskap: string, verdi: string): Promise<string | null> {
	const q = encodeURIComponent(`haswbstatement:${egenskap}=${verdi}`)
	const d = await wikiJson(`https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=${q}&srlimit=2&format=json&formatversion=2`)
	const treff = ((d?.query?.search ?? []) as any[]).map((s) => String(s?.title ?? '')).filter((t) => /^Q\d{1,12}$/.test(t))
	return treff.length === 1 ? treff[0] : null
}

async function sitelinks(qid: string): Promise<Partial<Record<Sprak, string>>> {
	const d = await wikiJson(
		`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=sitelinks&sitefilter=${WIKI_SPRAK.map((l) => `${l}wiki`).join('%7C')}&format=json`,
	)
	const links = d?.entities?.[qid]?.sitelinks ?? {}
	const ut: Partial<Record<Sprak, string>> = {}
	for (const lang of WIKI_SPRAK) {
		const t = links[`${lang}wiki`]?.title
		if (typeof t === 'string' && t && t.length <= 250) ut[lang] = t
	}
	return ut
}

async function innledning(lang: Sprak, title: string): Promise<WikiOmtale | null> {
	const t = encodeURIComponent(title)
	const d = await wikiJson(
		`https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&redirects=1&titles=${t}&format=json&formatversion=2`,
	)
	const side = d?.query?.pages?.[0]
	const text = kortNed(String(side?.extract ?? ''))
	if (!side || side.missing || !text) return null
	const ekteTittel = String(side.title ?? title)
	return { lang, title: ekteTittel, text, url: wikiUrl(lang, ekteTittel) }
}

// Innledningen til artikkelen bak en Wikipedia-lenke, f.eks. https://en.wikipedia.org/wiki/IMDb (punkt 486: «Om listen» i
// referanselistene). Bare norsk, engelsk, svensk og dansk Wikipedia. null når lenken ikke er en artikkel eller artikkelen mangler.
export function lesWikiLenke(lenke: string): { lang: Sprak; title: string } | null {
	let u: URL
	try {
		u = new URL(String(lenke ?? '').trim())
	} catch {
		return null
	}
	const m = /^(no|nb|en|sv|da)(?:\.m)?\.wikipedia\.org$/.exec(u.hostname)
	const t = /^\/wiki\/(.+)$/.exec(u.pathname)
	if (u.protocol !== 'https:' || !m || !t) return null
	let title: string
	try {
		title = decodeURIComponent(t[1]).replace(/_/g, ' ').trim()
	} catch {
		return null
	}
	if (!title || title.length > 250 || title.includes(':')) return null
	return { lang: (m[1] === 'nb' ? 'no' : m[1]) as Sprak, title }
}
export async function wikiFraLenke(lenke: string): Promise<WikiOmtale | null> {
	const a = lesWikiLenke(lenke)
	return a ? innledning(a.lang, a.title) : null
}

// Omtalene under utgavene av filmen (alle bibliotek, også box set filmen er med i)
async function utgaveTekster(c: Ctx, mt: 'movie' | 'tv', id: number): Promise<string[]> {
	try {
		const { results } = await c.env.DB.prepare(
			`SELECT e.description AS d FROM library l JOIN library_editions e ON e.library_id = l.id
			 WHERE l.tmdb_id = ?1 AND l.media_type = ?2 AND length(e.description) > 40
			 UNION
			 SELECT e.description FROM library l JOIN edition_films ef ON ef.library_id = l.id JOIN library_editions e ON e.id = ef.edition_id
			 WHERE l.tmdb_id = ?1 AND l.media_type = ?2 AND length(e.description) > 40
			 LIMIT 60`,
		)
			.bind(id, mt)
			.all<{ d: string }>()
		return results.map((r) => r.d)
	} catch {
		return []
	}
}

// Finner omtalen for en film eller TV-serie, i rekkefølgen fra sprakFor (klienten viser den første og kan bytte).
// lik_utgave: antall tekster som ble tatt bort fordi de står under en utgave.
export async function wikiOmtale(c: Ctx, mt: 'movie' | 'tv', id: number): Promise<{ omtaler: WikiOmtale[]; via: string | null; lik_utgave: number }> {
	let info: any = null
	try {
		info = await tmdb(c, `/${mt}/${id}`, { append_to_response: 'external_ids' }, 86400)
	} catch {
		/* TMDB nede: Wikidata kan likevel ha TMDB-id-en */
	}
	let qid = await wikidataMed(mt === 'movie' ? 'P4947' : 'P4983', String(id))
	let via: string | null = qid ? 'tmdb' : null
	const imdb = String(info?.external_ids?.imdb_id ?? info?.imdb_id ?? '').toLowerCase()
	if (!qid && /^tt\d{6,10}$/.test(imdb)) {
		qid = await wikidataMed('P345', imdb)
		if (qid) via = 'imdb'
	}
	if (!qid) return { omtaler: [], via: null, lik_utgave: 0 }
	const links = await sitelinks(qid)
	const utgaver = await utgaveTekster(c, mt, id)
	const omtaler: WikiOmtale[] = []
	let lik_utgave = 0
	for (const lang of sprakFor(String(info?.original_language ?? ''))) {
		const title = links[lang]
		if (!title) continue
		const o = await innledning(lang, title)
		if (!o) continue
		if (utgaver.some((u) => nestenLik(u, o.text))) lik_utgave++
		else omtaler.push(o)
	}
	return { omtaler, via, lik_utgave }
}
