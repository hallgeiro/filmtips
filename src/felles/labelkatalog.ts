// Katalog over utgivelser per label (punkt 423, eieren 2026-12-23: «Kan vi ha utgivelser fra for eksempel criterion være
// et valg man kan ta når filmen er lagt i biblioteket … Dette gjelder for alle såkalte butique labels»).
//
// Tabellen `label_releases` (databaseendring 5) er en felles katalog, ikke brukerdata: den bygges på nytt fra kildene og
// er derfor ikke med i sikkerhetskopien. Filmvinduet slår opp filmen på tittel og år (`finnUtgivelser`), og eieren
// velger utgaven hen har under Utgaver. Kildene (se docs/label-utgaver.md for vilkår):
//  - Criterion: Wikipedia-listen «List of films in the Criterion Collection» (CC BY-SA). criterion.com stopper
//    automatiske besøk, og Letterboxd gir ikke API-tilgang til private prosjekter.
//  - Labelenes egne nettbutikker (Shopify og WooCommerce), hele katalogen. De viser bare det som er i salg nå.
import { SHOP_UA } from './butikk'
import { ARROW } from './arrow-letterboxd'
import { CRITERION_LETTERBOXD } from './criterion-letterboxd'
import { BFI } from './bfi-letterboxd'
import { INDICATOR } from './indicator-letterboxd'
import { KINO_LORBER } from './kino-lorber-letterboxd'
import { WARNER_ARCHIVE } from './warner-archive-letterboxd'
import { EUREKA_CLASSICS, MASTERS_OF_CINEMA, MONTAGE_PICTURES } from './eureka-letterboxd'
import type { Bindings } from './typer'
import { filmtittel, formatAv, tittelNokkel } from './varsler'

export type Utgivelse = {
	key: string // unik innen kilden
	label: string
	title: string
	year: number | null
	director: string | null
	catalog: string | null // «Spine #1350», «Eclipse 12»
	box: string | null // navnet på box setet filmen ligger i
	format: string | null
	url: string | null
	image: string | null
}

// ---------- Wikipedia (wikitekst) ----------

// Maler: {{sortname|Jean|Renoir}} → «Jean Renoir», {{nowrap|x}} → «x», resten (efn, dagger, asterisk, ref …) bort
function maler(s: string): string {
	let forrige = ''
	while (forrige !== s) {
		forrige = s
		s = s.replace(/\{\{([^{}]*)\}\}/g, (_, inni: string) => {
			const [navn, ...deler] = inni.split('|').map((x) => x.trim())
			const n = navn.toLowerCase()
			if (n === 'sortname') return deler.filter((d) => !d.includes('=')).slice(0, 2).join(' ')
			if (['nowrap', 'nobr', 'lang', 'ill', 'interlanguage link', 'nihongo'].includes(n)) return (n === 'lang' ? deler[1] : deler[0]) ?? ''
			return ''
		})
	}
	return s
}

export function wikiTekst(s: string): string {
	return maler(
		s
			.replace(/<ref[^>]*\/>/gi, '')
			.replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
			.replace(/<!--[\s\S]*?-->/g, ''),
	)
		.replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
		.replace(/\[https?:\/\/\S+\s([^\]]*)\]/g, '$1')
		.replace(/'{2,}/g, '')
		.replace(/<br\s*\/?>/gi, ' ')
		.replace(/<[^>]+>/g, '')
		.replace(/&nbsp;/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/\s+/g, ' ')
		.trim()
}

// Deler en tabellcelle i attributter og innhold: «rowspan="3" |66» → { rowspan: 3, tekst: '66' }.
// Skilletegnet er første | utenfor [[ ]] og {{ }}, og bare når delen foran ser ut som attributter.
function celle(rå: string): { tekst: string; rowspan: number; skjult: boolean } {
	let dybde = 0
	for (let i = 0; i < rå.length; i++) {
		const to = rå.slice(i, i + 2)
		if (to === '[[' || to === '{{') (dybde++, i++)
		else if (to === ']]' || to === '}}') (dybde--, i++)
		else if (rå[i] === '|' && dybde === 0) {
			const attr = rå.slice(0, i)
			if (/^\s*(?:[a-z-]+\s*=\s*("[^"]*"|\S+)\s*)+$/i.test(attr)) {
				const rs = Number(/rowspan\s*=\s*"?(\d+)/i.exec(attr)?.[1] ?? 1)
				return { tekst: rå.slice(i + 1), rowspan: rs > 0 ? rs : 1, skjult: false }
			}
			break
		}
	}
	return { tekst: rå, rowspan: 1, skjult: false }
}

// Splitter på || utenfor [[ ]] og {{ }}
function delCeller(linje: string, skille: string): string[] {
	const ut: string[] = []
	let dybde = 0
	let start = 0
	for (let i = 0; i < linje.length; i++) {
		const to = linje.slice(i, i + 2)
		if (to === '[[' || to === '{{') (dybde++, i++)
		else if (to === ']]' || to === '}}') (dybde--, i++)
		else if (dybde === 0 && to === skille) {
			ut.push(linje.slice(start, i))
			start = i + 2
			i++
		}
	}
	ut.push(linje.slice(start))
	return ut
}

export type WikiTabell = { seksjon: string; hoder: string[]; rader: { celler: string[]; rå: string[] }[] }

// Alle wikitable-tabellene i teksten, med rowspan fylt ut, så hver rad har én celle per kolonne
export function wikiTabeller(tekst: string): WikiTabell[] {
	const ut: WikiTabell[] = []
	let seksjon = ''
	const linjer = tekst.split('\n')
	for (let i = 0; i < linjer.length; i++) {
		const h = /^(={2,})\s*(.*?)\s*\1\s*$/.exec(linjer[i])
		if (h) seksjon = wikiTekst(h[2])
		if (!linjer[i].startsWith('{|')) continue
		const hoder: string[] = []
		const rader: { celler: string[]; rå: string[] }[] = []
		let rad: string[] | null = null
		const ventende: { rå: string; igjen: number }[] = []
		const lukk = () => {
			if (!rad || !rad.length) return (rad = null)
			const ferdig: string[] = []
			const kø = [...rad]
			for (let k = 0; kø.length || (ventende[k]?.igjen ?? 0) > 0; k++) {
				if ((ventende[k]?.igjen ?? 0) > 0) {
					ferdig.push(ventende[k].rå)
					ventende[k].igjen--
					continue
				}
				const c = celle(kø.shift()!)
				ferdig.push(c.tekst)
				ventende[k] = { rå: c.tekst, igjen: c.rowspan - 1 }
			}
			rader.push({ celler: ferdig.map(wikiTekst), rå: ferdig })
			rad = null
		}
		for (i++; i < linjer.length && !linjer[i].startsWith('|}'); i++) {
			const l = linjer[i]
			if (l.startsWith('|-')) {
				lukk()
				rad = []
			} else if (l.startsWith('!')) {
				for (const d of delCeller(l.slice(1), '!!')) hoder.push(wikiTekst(celle(d).tekst).toLowerCase())
			} else if (l.startsWith('|+')) continue
			else if (l.startsWith('|')) (rad ??= []).push(...delCeller(l.slice(1), '||'))
			else if (rad?.length) rad[rad.length - 1] += '\n' + l // celle over flere linjer
		}
		lukk()
		ut.push({ seksjon, hoder, rader })
	}
	return ut
}

const år = (s: string | undefined) => {
	const m = /\b(18|19|20)\d\d\b/.exec(s ?? '')
	return m ? Number(m[0]) : null
}
const spine = (s: string | undefined) => (/^\d{1,4}$/.test((s ?? '').trim()) ? (s ?? '').trim() : null)

// Criterion fra Wikipedia: enkeltfilmer, box set, regissørbokser og Eclipse. Rader merket {{asterisk}} kom bare på LaserDisc.
export function lesCriterionWiki(tekst: string): Utgivelse[] {
	const ut = new Map<string, Utgivelse>()
	for (const t of wikiTabeller(tekst)) {
		const kol = (...navn: string[]) => t.hoder.findIndex((h) => navn.some((n) => h === n || h.startsWith(n)))
		const iFilm = kol('film', 'included films')
		const iÅr = kol('film release year', 'year')
		if (iFilm < 0 || iÅr < 0) continue
		const eclipse = /eclipse/i.test(t.seksjon)
		const iSpine = kol('spine', 'series')
		const iFilmSpine = kol('spine number (of film)')
		const iBox = kol('name of box set', 'name of eclipse series', 'name of')
		const iReg = kol('director')
		for (const r of t.rader) {
			const c = r.celler
			if (/\{\{\s*asterisk/i.test(r.rå[iFilm] ?? '')) continue
			const title = c[iFilm]
			if (!title || title.length > 200) continue
			const box = iBox >= 0 ? c[iBox] || null : null
			const nr = iBox < 0 ? spine(c[iSpine]) : iFilmSpine >= 0 ? spine(c[iFilmSpine]) : null
			const boxNr = iBox >= 0 && iSpine >= 0 && iSpine !== iFilmSpine ? spine(c[iSpine]) : null
			const catalog = eclipse ? (boxNr ? `Eclipse ${boxNr}` : 'Eclipse') : nr ? `Spine #${nr}` : boxNr ? `Spine #${boxNr} (box set)` : null
			const u: Utgivelse = {
				key: `${eclipse ? 'e' : box ? 'b' : 's'}:${nr ?? boxNr ?? ''}:${tittelNokkel(box ?? '')}:${tittelNokkel(title)}`,
				label: eclipse ? 'Eclipse (Criterion)' : 'The Criterion Collection',
				title,
				year: år(c[iÅr]),
				director: iReg >= 0 ? c[iReg] || null : null,
				catalog,
				box,
				format: null,
				url: null,
				image: null,
			}
			ut.set(u.key, u)
		}
	}
	return [...ut.values()]
}

// Punkt 473: Criterion-filmene fra eierens Letterboxd-liste som Wikipedia mangler, uten spine-nummer. En film som
// Wikipedia har fått med (samme tittel, året innenfor ett år), tas ikke med, så katalogen ikke får dubletter.
export function medLetterboxd(wiki: Utgivelse[], liste: [string, number | null][] = CRITERION_LETTERBOXD): Utgivelse[] {
	const finnes = new Map<string, (number | null)[]>()
	for (const u of wiki) finnes.set(tittelNokkel(u.title), [...(finnes.get(tittelNokkel(u.title)) ?? []), u.year])
	const ut = [...wiki]
	for (const [title, year] of liste) {
		const k = tittelNokkel(title)
		if (!k || (finnes.get(k) ?? []).some((y) => !y || !year || Math.abs(y - year) <= 1)) continue
		ut.push({ key: `l:${k}:${year ?? ''}`, label: 'The Criterion Collection', title, year, director: null, catalog: null, box: null, format: null, url: null, image: null })
	}
	return ut
}

type ListeRad = [string, number | null, string | null, string | null]
const listeRad = (serie: string, label: string, [title, year, catalog, box]: ListeRad): Utgivelse => ({
	key: `l:${serie}:${tittelNokkel(title)}:${year ?? ''}`, label, title, year, director: null, catalog, box, format: null, url: null, image: null,
})

// Punkt 474: Eurekas serier fra eierens Letterboxd-lister. En butikkvare med samme tittel (uten «(Dual format)»,
// «[Sold Out]» o.l.) får året og Masters of Cinema-nummeret fra listen; filmene som mangler i butikken blir egne rader.
const VARETILLEGG = / (?:dual format|sold out|3000 copies|single disc|reissue|webstore exclusive|blu ray|region free|limited edition)$/
const vareNokkel = (t: string) => tittelNokkel(t).replace(VARETILLEGG, '').replace(VARETILLEGG, '')
export function medEurekaLister(
	butikk: Utgivelse[],
	lister: { serie: string; label: string; rader: ListeRad[] }[] = [
		{ serie: 'moc', label: 'Masters of Cinema', rader: MASTERS_OF_CINEMA },
		{ serie: 'ec', label: 'Eureka', rader: EUREKA_CLASSICS },
		{ serie: 'mon', label: 'Eureka', rader: MONTAGE_PICTURES },
	],
): Utgivelse[] {
	const varer = new Map<string, Utgivelse[]>()
	for (const u of butikk) varer.set(vareNokkel(u.title), [...(varer.get(vareNokkel(u.title)) ?? []), u])
	const ut = [...butikk]
	for (const l of lister)
		for (const r of l.rader) {
			const like = varer.get(tittelNokkel(r[0]))
			if (!like) {
				ut.push(listeRad(l.serie, l.label, r))
				continue
			}
			for (const u of like) {
				u.year ??= r[1]
				if (r[2] && !u.catalog?.includes(r[2])) u.catalog = u.catalog ? `${u.catalog} · ${r[2]}` : r[2]
			}
		}
	return ut
}

// Punkt 474: Arrow Video har ingen nettbutikk vi kan lese, så kilden er bare eierens Letterboxd-liste (Blu-ray-
// utgivelser, men formatet settes ikke, så 4K UHD også kan velges)
// Indicator (Powerhouse Films) fra eierens Letterboxd-liste, med utgavenummer
export const indicatorListe = (): Utgivelse[] => INDICATOR.map(([t, y, nr]) => listeRad('indicator', 'Powerhouse Films', [t, y, nr, null]))
// BFI fra eierens Letterboxd-liste (punkt 475)
export const bfiListe = (): Utgivelse[] => BFI.map(([t, y, , f]) => ({ ...listeRad('bfi', 'BFI', [t, y, null, null]), format: f }))
// Kino Lorber (4K og Blu-ray) fra eierens Letterboxd-lister, med Raro Video og Cohen Media (punkt 476)
export const kinoLorberListe = (): Utgivelse[] =>
	KINO_LORBER.map(([t, y, label, serie, box, format]) => ({ ...listeRad('kino', label, [t, y, serie, box]), format }))
// Warner Archive fra eierens Letterboxd-liste (punkt 478)
export const warnerArchiveListe = (): Utgivelse[] => WARNER_ARCHIVE.map(([t, y, box]) => listeRad('warner', 'Warner Archive', [t, y, null, box]))
export const arrowListe = (): Utgivelse[] => ARROW.map(([t, y, serie]) => listeRad('arrow', 'Arrow', [t, y, serie, null]))

// Punkt 474 (eieren 2026-12-28: «ja lag oppslag mot rarewaves»): strekkodene til Arrow-filmene fra Rarewaves (Shopify).
// Søket er på tittel + «Arrow», og bare sikre treff tas med: varen er merket Arrow, tittelen er lik (uten «Limited
// Edition», «Dual Format» o.l.), og lenken begynner med strekkoden. Formatet står i varetypen. Kjøres med strekkodene
// kl. 07.29, mens utgavejobben bruker Rarewaves etter sikkerhetskopien kl. 03.17, så de går ikke samtidig.
const RAREWAVES_SOK = 'https://www.rarewaves.com/search/suggest.json'
export function lesArrowKoder(data: any, title: string): Record<string, string | null> {
	const ut: Record<string, string | null> = {}
	const k = tittelNokkel(title)
	for (const p of (data?.resources?.results?.products ?? []) as any[]) {
		if (!(p?.tags ?? []).some((t: unknown) => /^arrow( films| video| academy)?$/i.test(String(t)))) continue
		const navn = filmtittel(String(p?.title ?? '').replace(/\s*[-–]?\s*\bdual format\b/gi, ''))
		if (tittelNokkel(navn) !== k) continue
		const kode = /^(\d{8,14})-/.exec(String(p?.handle ?? ''))?.[1]
		const format = formatAv(String(p?.type ?? ''))
		if (kode && format) ut[kode] = format
	}
	return ut
}
async function arrowKoder(title: string, hent: typeof fetch): Promise<Record<string, string | null> | null> {
	const q = new URLSearchParams({ q: `${title} Arrow`, 'resources[type]': 'product', 'resources[limit]': '10' })
	const res = await hent(`${RAREWAVES_SOK}?${q}`, { headers: { 'user-agent': SHOP_UA, accept: 'application/json' } })
	if (res.status === 429 || res.status === 403) throw new Error(`stopp ${res.status}`)
	return res.ok ? lesArrowKoder(json(await res.text()), title) : null
}

// ---------- Nettbutikkene ----------

const bilde = (s: unknown) => (typeof s === 'string' && s.startsWith('https://') ? s.slice(0, 500) : null)

export function lesShopifyKatalog(data: any, base: string, label: string): Utgivelse[] {
	return ((data?.products ?? []) as any[])
		.filter((p) => p?.handle && p?.title && !/\b(t-?shirt|poster|tote|book|magazine|gift card|hoodie|mug|vinyl|soundtrack|cd)\b/i.test(`${p.product_type ?? ''} ${p.title}`))
		.map((p) => ({
			key: String(p.handle),
			label,
			title: filmtittel(String(p.title)),
			year: null,
			director: null,
			catalog: (p.variants ?? []).map((v: any) => v?.sku).find((s: unknown) => typeof s === 'string' && s.trim())?.trim().slice(0, 40) ?? null,
			box: null,
			format: formatAv(`${p.title} ${p.product_type ?? ''} ${(p.tags ?? []).join(' ')}`),
			url: `${base}/products/${p.handle}`,
			image: bilde(p.images?.[0]?.src),
		}))
}

export function lesWooKatalog(data: any, label: string): Utgivelse[] {
	return ((Array.isArray(data) ? data : []) as any[])
		.filter((p) => p?.slug && p?.name && typeof p.permalink === 'string' && p.permalink.startsWith('https://'))
		.map((p) => ({
			key: String(p.slug),
			label,
			title: filmtittel(String(p.name).replace(/&#8211;|&#8217;/g, (m) => (m === '&#8211;' ? '–' : '’'))),
			year: null,
			director: null,
			catalog: typeof p.sku === 'string' && p.sku.trim() ? p.sku.trim().slice(0, 40) : null,
			box: null,
			format: formatAv(String(p.name)),
			url: p.permalink,
			image: bilde(p.images?.[0]?.src),
		}))
}

// varekode: adressen til én vare med strekkodene (Shopify `/products/<handle>.js`, punkt 467)
// etter: legger til eller endrer rader etter at alle sidene er lest (punkt 474). En kilde uten sider er bare en liste.
type Kilde = { id: string; navn: string; sider: (side: number) => string | null; les: (body: string) => Utgivelse[]; varekode?: (key: string) => string; kodesok?: (title: string, hent: typeof fetch) => Promise<Record<string, string | null> | null>; etter?: (alle: Utgivelse[]) => Utgivelse[] }
const json = (s: string) => {
	try {
		return JSON.parse(s)
	} catch {
		return null
	}
}
const WIKI = 'https://en.wikipedia.org/w/index.php?title=List_of_films_in_the_Criterion_Collection&action=raw'
const shopify = (id: string, host: string, label: string): Kilde => ({
	id,
	navn: label,
	sider: (n) => (n <= 20 ? `https://${host}/products.json?limit=250&page=${n}` : null),
	les: (b) => lesShopifyKatalog(json(b), `https://${host}`, label),
	varekode: (key) => `https://${host}/products/${encodeURIComponent(key)}.js`,
})
export const KATALOGER: Kilde[] = [
	{ id: 'criterion', navn: 'The Criterion Collection (Wikipedia)', sider: (n) => (n === 1 ? WIKI : null), les: (b) => {
		// Uten Wikipedia-rader (feil side) gis 0 rader, så kilden beholder det den hadde
		const wiki = lesCriterionWiki(b)
		return wiki.length ? medLetterboxd(wiki) : []
	} },
	{ id: 'eureka', navn: 'Eureka', sider: (n) => (n <= 20 ? `https://www.eurekavideo.co.uk/wp-json/wc/store/v1/products?per_page=100&page=${n}` : null), les: (b) => lesWooKatalog(json(b), 'Eureka'), etter: medEurekaLister },
	{ id: 'arrow', navn: 'Arrow (Letterboxd-lister)', sider: () => null, les: () => [], etter: arrowListe, kodesok: arrowKoder },
	{ id: 'indicator', navn: 'Indicator / Powerhouse Films (Letterboxd-liste)', sider: () => null, les: () => [], etter: indicatorListe },
	{ id: 'bfi', navn: 'BFI (Letterboxd-liste)', sider: () => null, les: () => [], etter: bfiListe },
	{ id: 'kino', navn: 'Kino Lorber (Letterboxd-lister)', sider: () => null, les: () => [], etter: kinoLorberListe },
	{ id: 'warner', navn: 'Warner Archive (Letterboxd-liste)', sider: () => null, les: () => [], etter: warnerArchiveListe },
	shopify('radiance', 'www.radiancefilms.co.uk', 'Radiance Films'),
	// 88films.co.uk er bare en ramme rundt butikken på myshopify.com (sett 2026-12-28; kilden ga 0 rader før det)
	shopify('88films', '88-films.myshopify.com', '88 Films'),
	shopify('vinegar', 'vinegarsyndrome.com', 'Vinegar Syndrome'),
	shopify('severin', 'severinfilms.com', 'Severin Films'),
	shopify('secondsight', 'secondsightfilms.co.uk', 'Second Sight'),
]

const KATALOG_DAGER = 7 // hver kilde leses på nytt når den er en uke gammel

// Leser kildene som er eldre enn en uke (eller alle med `alle`). En kilde som feiler eller gir 0 rader, beholder det
// den hadde. Utgivelser som ikke lenger finnes hos kilden, tas bort.
export async function oppdaterKatalog(env: Bindings, opt: { alle?: boolean; kilder?: Kilde[]; hent?: typeof fetch } = {}): Promise<Record<string, string>> {
	const hent = opt.hent ?? fetch
	const svar: Record<string, string> = {}
	for (const k of opt.kilder ?? KATALOGER) {
		if (!opt.alle) {
			const sist = await env.DB.prepare(`SELECT MAX(seen_at) AS t FROM label_releases WHERE source = ?`).bind(k.id).first<{ t: string | null }>()
			if (sist?.t && Date.parse(sist.t + 'Z') > Date.now() - KATALOG_DAGER * 86400_000) {
				svar[k.id] = 'oppdatert nylig'
				continue
			}
		}
		try {
			const alle = new Map<string, Utgivelse>()
			for (let n = 1; ; n++) {
				const url = k.sider(n)
				if (!url) break
				const res = await hent(url, { headers: { 'user-agent': SHOP_UA, accept: 'application/json, text/plain' } })
				if (!res.ok) {
					if (n > 1 && (res.status === 400 || res.status === 404)) break // WooCommerce svarer 400 etter siste side
					// Butikken sperrer oss (punkt 604): det gamle i katalogen beholdes, og nattrapporten viser «sperret» uten rød linje
					if ([401, 403, 429].includes(res.status)) throw new Sperret(res.status)
					throw new Error(`HTTP ${res.status}`)
				}
				const del = k.les(await res.text())
				for (const u of del) alle.set(u.key, u)
				if (!del.length) break
			}
			let lest = [...alle.values()]
			// Listen legges bare til når butikken svarte med varer (ellers beholdes det gamle), eller når kilden bare er en liste
			if (k.etter && (lest.length || !k.sider(1))) lest = [...new Map(k.etter(lest).map((u) => [u.key, u])).values()]
			const rader = lest.filter((u) => tittelNokkel(u.title))
			if (!rader.length) {
				svar[k.id] = '0 utgivelser (beholdt det gamle)'
				continue
			}
			const stempel = new Date().toISOString().slice(0, 19).replace('T', ' ')
			for (let i = 0; i < rader.length; i += 50)
				await env.DB.batch(
					rader.slice(i, i + 50).map((u) =>
						env.DB.prepare(
							`INSERT INTO label_releases (source, key, label, title, tkey, year, director, catalog, box, format, url, image, seen_at)
							 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
							 ON CONFLICT (source, key) DO UPDATE SET label = excluded.label, title = excluded.title, tkey = excluded.tkey, year = excluded.year,
							   director = excluded.director, catalog = excluded.catalog, box = excluded.box, format = excluded.format, url = excluded.url,
							   image = excluded.image, seen_at = excluded.seen_at`,
						).bind(k.id, u.key.slice(0, 300), u.label, u.title.slice(0, 300), tittelNokkel(u.title).slice(0, 300), u.year, u.director?.slice(0, 200) ?? null, u.catalog, u.box?.slice(0, 300) ?? null, u.format, u.url, u.image, stempel),
					),
				)
			const borte = await env.DB.prepare(`DELETE FROM label_releases WHERE source = ? AND seen_at < ?`).bind(k.id, stempel).run()
			svar[k.id] = `${rader.length} utgivelser${borte.meta.changes ? `, ${borte.meta.changes} borte` : ''}`
		} catch (e) {
			svar[k.id] = e instanceof Sperret ? `sperret: HTTP ${e.status}` : `feil: ${(e as Error).message}`
		}
	}
	return svar
}
class Sperret extends Error {
	constructor(readonly status: number) {
		super(`HTTP ${status}`)
	}
}

// ---------- Strekkoder (punkt 467) ----------

// Strekkodene i én Shopify-vare (`/products/<handle>.js`): { strekkode: format }. Formatet fra variantnavnet
// («4K UHD», «Blu-ray»), ellers fra varenavnet.
export function lesVarekoder(data: any): Record<string, string | null> {
	const ut: Record<string, string | null> = {}
	for (const v of (data?.variants ?? []) as any[]) {
		const kode = String(v?.barcode ?? '').replace(/\D/g, '')
		if (![8, 12, 13, 14].includes(kode.length)) continue
		ut[kode] = formatAv(`${v?.title ?? ''} ${v?.name ?? ''}`) ?? formatAv(`${data?.title ?? ''} ${data?.type ?? ''}`)
	}
	return ut
}

// Henter strekkodene for varer som ikke er sjekket ennå, høyst `per` varer per kilde (nattjobben tar 200 per butikk hver natt,
// så hele katalogen er sjekket etter rundt en uke). En vare uten strekkode får '{}' og hentes ikke igjen.
export async function hentStrekkoder(env: Bindings, opt: { per?: number; kilder?: Kilde[]; hent?: typeof fetch; pause?: number } = {}): Promise<Record<string, string>> {
	const hent = opt.hent ?? fetch
	const per = opt.per ?? 200
	const svar: Record<string, string> = {}
	for (const k of (opt.kilder ?? KATALOGER).filter((x) => x.varekode || x.kodesok)) {
		const { results } = await env.DB.prepare(`SELECT id, key, title FROM label_releases WHERE source = ? AND barcodes IS NULL ORDER BY id LIMIT ?`)
			.bind(k.id, per)
			.all<{ id: number; key: string; title: string }>()
		let med = 0
		let feil = 0
		const start = Date.now()
		for (const r of results) {
			try {
				let koder: Record<string, string | null> | null
				if (k.kodesok) {
					// Tittelsøk hos en butikk (punkt 474): ett kall i sekundet og høyst seks minutter
					if (Date.now() - start > 6 * 60_000) break
					if (r !== results[0]) await new Promise((ok) => setTimeout(ok, opt.pause ?? 1000))
					koder = await k.kodesok(r.title, hent).catch((e: Error) => {
						if (e.message.startsWith('stopp')) throw e
						return null
					})
				} else {
					const res = await hent(k.varekode!(r.key), { headers: { 'user-agent': SHOP_UA, accept: 'application/json' } })
					if (res.status === 429) break // prøv resten neste natt
					koder = res.ok ? lesVarekoder(json(await res.text())) : res.status === 404 ? {} : null
				}
				if (!koder) {
					feil++
					continue
				}
				if (Object.keys(koder).length) med++
				await env.DB.prepare(`UPDATE label_releases SET barcodes = ? WHERE id = ?`).bind(JSON.stringify(koder), r.id).run()
			} catch (e) {
				if ((e as Error).message?.startsWith('stopp')) break // butikken avviser oss; prøv resten neste natt
				feil++
			}
		}
		svar[k.id] = `${results.length} sjekket, ${med} med strekkode${feil ? `, ${feil} feil` : ''}`
	}
	return svar
}

// Utgivelsen med denne strekkoden (eller samme kode som UPC-A/EAN-13), med formatet for akkurat den koden
export async function finnStrekkode(db: D1Database, koder: string[]): Promise<(Treff & { barcode_format: string | null }) | null> {
	for (const kode of koder) {
		const r = await db
			.prepare(
				`SELECT id, source, key, label, title, year, director, catalog, box, format, url, image, barcodes FROM label_releases
				 WHERE barcodes LIKE ? LIMIT 1`,
			)
			.bind(`%"${kode}"%`)
			.first<Treff & { barcodes: string }>()
		if (r) {
			const { barcodes, ...rest } = r
			const f = (json(barcodes) ?? {})[kode]
			return { ...rest, barcode_format: typeof f === 'string' ? f : r.format }
		}
	}
	return null
}

export type Treff = Utgivelse & { id: number; source: string }

// Utgivelsene av én film: lik tittel (norsk, engelsk eller original) og året innenfor ett år. Uten år hos kilden
// (butikkene) kreves en tittel på minst seks tegn, som for varslene.
export async function finnUtgivelser(db: D1Database, titler: (string | null | undefined)[], year: number | null): Promise<Treff[]> {
	const keys = [...new Set(titler.filter(Boolean).map((t) => tittelNokkel(t!)).filter(Boolean))].slice(0, 5)
	if (!keys.length) return []
	const { results } = await db
		.prepare(
			`SELECT id, source, key, label, title, tkey, year, director, catalog, box, format, url, image FROM label_releases
			 WHERE tkey IN (${keys.map(() => '?').join(',')}) ORDER BY label, catalog LIMIT 100`,
		)
		.bind(...keys)
		.all<Treff & { tkey: string }>()
	const treff = results.filter((r) => (r.year && year ? Math.abs(r.year - year) <= 1 : r.year ? true : r.tkey.replace(/ /g, '').length >= 6))
	// Punkt 473–474: en rad fra en Letterboxd-liste vises ikke når kilden har filmen fra før (Wikipedia under en annen
	// tittel, eller en vare i butikken)
	const egne = new Set(treff.filter((r) => !r.key.startsWith('l:')).map((r) => r.source))
	return treff.filter((r) => !(r.key.startsWith('l:') && egne.has(r.source))).map(({ tkey: _t, ...r }) => r)
}
