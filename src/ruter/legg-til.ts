import { applyGenreEdits } from '../felles/sjangre'
import type { Bindings, Ctx } from '../felles/typer'
import { Hono } from 'hono'
import { libRowDenied, myLib, peopleSoon } from '../felles/bibliotek'
import { directorSortKey, matchTitle } from '../felles/matching'
import type { Match } from '../felles/matching'
import { IMDB_RE, hitFrom, searchTmdb, shownTitle, tmdb } from '../felles/tmdb'
import type { Hit } from '../felles/tmdb'
import { MAX_BOX, cleanEdition, removeEditionFormat, setBoxFilms } from './utgaver'
import { SHOP_UA } from '../felles/butikk'
import { finnStrekkode } from '../felles/labelkatalog'
import { boksnavn, filmerIDisken, finnNorskDisk, rensDiskTittel } from '../felles/norske-disker'
import { fellesLabel, kjentLabel } from '../felles/labelnavn'
import { nfkNummer } from '../felles/norskefilmklassikere'
import { filmInfoFor } from '../felles/filminfo'
import { boksFraNavn, finnKjentBoks, type KjentBoks } from '../felles/kjente-bokser'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Strekkode: legg til enkeltfilmer ----------
export const FORMATS = ['4K UHD', 'Blu-ray', 'DVD', 'Digital']

// Tegn som er lest med feil tegnsett i butikkdata (punkt 483, eieren 2026-12-28: «De Gr°nne Slagtere» hos Rarewaves).
// Windows-1252 lest som CP437/CP850 gjør ø til «°», æ til «µ» og å til «σ». Rettes bare inne i et ord, så ekte tegn står.
const FEILTEGN: Record<string, string> = { '°': 'ø', µ: 'æ', σ: 'å', '┼': 'Å' }
export function rettTegn(t: string): string {
	return t.replace(/(?<=\p{L})[°µσ┼](?=\p{L})|(?<=\p{L})[°µσ](?=\s|$)|(?<=^|\s)[µσ┼](?=\p{L}{2})/gu, (x) => FEILTEGN[x] ?? x)
}

// Butikkenes merknader om språk, tekst og import («Danske Tale Og Tekst», «Notice Only Danish Subtitles», «[EU Import]»)
const MERKNAD = /\b(import|tale og tekst|(norsk|dansk|svensk|danske|norske|svenske) (tale|tekst)|subtitles?|language|audio|dubbed|notice only|region \w+)\b/i
export function utenMerknader(t: string): string {
	const uten = t.replace(/\s*\[[^\]]*\]/g, (m) => (MERKNAD.test(m) ? ' ' : m))
	const deler = uten.split(/\s[-–]\s/)
	const beholdt = [deler[0], ...deler.slice(1).filter((d) => !MERKNAD.test(d))]
	return beholdt.join(' - ').replace(/\s{2,}/g, ' ').trim()
}

// Rydd produkttittel fra butikkdatabasen ("Heat (Blu-ray) [1995]" -> "Heat")
export function cleanProductTitle(t: string): string {
	return utenMerknader(rettTegn(t))
		.replace(/[\[(][^\])]*(blu-?ray|dvd|4k|uhd|ultra hd|digital|edition|widescreen|steelbook|region|disc|\b(?:19|20)\d{2}\b)[^\])]*[\])]/gi, ' ')
		.replace(/\b(blu-?ray|dvd|4k ultra hd|4k uhd|4k|uhd|ultra hd|steelbook|widescreen|collector'?s edition|special edition|limited edition|standard edition|combo pack|bluray)\b/gi, ' ')
		.replace(/\s+[-–|:,+]+\s*$/, '')
		.replace(/\s{2,}/g, ' ')
		.trim()
}

// Formatet produktnavnet antyder («Heat (4K Ultra HD + Blu-ray)» → 4K UHD), eller null
export function formatFromTitle(t: string | null | undefined): string | null {
	if (!t) return null
	if (/\b(4k|uhd|ultra hd)\b/i.test(t)) return '4K UHD'
	if (/blu-?ray/i.test(t)) return 'Blu-ray'
	if (/\bdvd\b/i.test(t)) return 'DVD'
	return null
}

// Samme strekkode skrevet som UPC-A (12 siffer) og EAN-13 (13 siffer med 0 foran)
export function barcodeVariants(code: string): string[] {
	const v = new Set([code])
	if (code.length === 12) v.add('0' + code)
	if (code.length === 13 && code.startsWith('0')) v.add(code.slice(1))
	return [...v]
}

type Known = { tmdb_id: number; media_type: string; title: string; year: number | null; poster_path: string | null; format: string | null }

// En film med samme strekkode i noens bibliotek (på filmen eller en utgave). Gir bare filmen, ikke hvem som har den.
async function knownBarcode(c: Ctx, codes: string[]): Promise<Known | null> {
	const q = codes.map(() => '?').join(',')
	return await c.env.DB.prepare(
		`SELECT l.tmdb_id, l.media_type, COALESCE(NULLIF(l.tmdb_title, ''), l.title) AS title, l.year, l.poster_path,
			(SELECT e.format FROM library_editions e WHERE e.library_id = l.id AND e.barcode IN (${q}) LIMIT 1) AS format
		 FROM library l
		 WHERE l.tmdb_id IS NOT NULL AND (l.barcode IN (${q}) OR l.id IN (SELECT library_id FROM library_editions WHERE barcode IN (${q})))
		 ORDER BY l.id LIMIT 1`,
	)
		.bind(...codes, ...codes, ...codes)
		.first<Known>()
}

// Svaret fra én oppslagstjeneste: fant navnet, kjenner ikke koden, dagskvoten er brukt opp, eller feil/nede
export type Kildestatus = 'funnet' | 'ukjent' | 'kvote' | 'feil'
type Kilde = 'biblioteksentralen' | 'rarewaves' | 'upcitemdb' | 'openproductsfacts'
type Produkt = { title: string | null; source: string | null; format: string | null; director: string | null; label?: string | null; utgave?: Skannutgave | null; titles: string[]; status: Record<Kilde, Kildestatus> }

// Biblioteksentralen (punkt 465, 2026-12-28): søket på bibliotekenes.no finner norske film- og musikkutgaver på
// strekkoden (det bibliotekene kjøper, f.eks. Norske Filmklassikere), med tittel, originaltittel, regi, utgivelsesår
// og format. Ingen åpen API; søkesiden har dataene som JSON i siden. robots.txt tillater alt og har
// «Content-Signal: search=yes, ai-train=no». Vi gjør ett søk per skanning, hurtigbufret, og lagrer bare tittelen
// og koden på filmen eieren velger. Britiske og amerikanske utgaver finnes sjelden der.
// Serien varen er utgitt i (f.eks. «Norske filmklassikere (Film)», punkt 470) blir labelen når den er en kjent label.
export function lesBiblioteksentralen(html: string, code: string): { title: string; original_title: string | null; director: string | null; year: number | null; format: string | null; label: string | null; catalog: string | null; released: string | null } | null {
	const s = html.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
	const i = s.search(new RegExp(`"(?:sku|gtin13)":\\[0,"${code}"\\]`))
	if (i < 0) return null
	const start = s.lastIndexOf('"type":[0,"regular_product"]', i)
	const slutt = s.indexOf('"type":[0,"regular_product"]', i)
	const blokk = s.slice(Math.max(0, start), slutt > 0 ? slutt : i + 20000)
	const felt = (k: string) => new RegExp(`"${k}":\\[0,"([^"]*)"\\]`).exec(blokk)?.[1]?.trim() || null
	if (felt('material_type') && felt('material_type') !== 'movie') return null
	const title = felt('title')
	if (!title) return null
	const fmt = /"format":\[0,\{"code":\[0,"([a-z0-9_-]+)"\]/.exec(blokk)?.[1] ?? ''
	const regi = /"directors":\[1,\[\[0,\{[^}]*?"name":\[0,"([^"]+)"\]/.exec(blokk)?.[1] ?? null
	const år = Number(felt('publication_year'))
	return {
		title,
		original_title: felt('original_title'),
		director: regi,
		year: år > 1880 ? år : null,
		format: /uhd|4k/.test(fmt) ? '4K UHD' : /blu/.test(fmt) ? 'Blu-ray' : /dvd/.test(fmt) ? 'DVD' : null,
		...serie(blokk),
		released: /^\d{4}-\d{2}-\d{2}$/.test(felt('publication_date') ?? '') ? felt('publication_date') : null,
	}
}

// Seriene står som samlinger med «collection_category» og tittel; den første som er en kjent label gjelder
// Nummeret i serien («NFK0061», punkt 470) blir katalognummeret på utgaven. Omtale og omslag fra Biblioteksentralen
// lagres ikke: filmdataene er Bibbi-data for bibliotek med abonnement, og siden sier ingenting om bruk av omslagene.
function serie(blokk: string): { label: string | null; catalog: string | null } {
	for (const m of blokk.matchAll(/"collection_category":\[0,"[^"]*"\].{0,400}?"title":\[0,"([^"]+)"\](?:,"number_in_series":\[0,"([^"]{1,30})"\])?/g)) {
		const l = kjentLabel(m[1].replace(/\s*\((?:film|musikk|spill)\)\s*$/i, ''))
		if (l) return { label: l, catalog: m[2]?.trim() || null }
	}
	return { label: null, catalog: null }
}

/** Utgaven skanningen fant (punkt 470): legges inn sammen med filmen når den ikke finnes fra før. */
export type Skannutgave = { label: string; format: string | null; catalog: string | null; released: string | null }

// Rarewaves (punkt 466, 2026-12-28): stor britisk nettbutikk (Shopify) med utgavene fra Arrow, Radiance, BFI, Criterion
// og mange andre. Søkeforslagene (`/search/suggest.json`) finner varen på strekkoden, og varens adresse begynner med
// strekkoden («5027035031507-the-omega-man»), så vi godtar bare en vare med nøyaktig den koden. robots.txt tillater søk.
export function lesRarewaves(data: any, code: string): { title: string; format: string | null } | null {
	const p = ((data?.resources?.results?.products ?? []) as any[]).find((x) => typeof x?.handle === 'string' && x.handle.startsWith(`${code}-`))
	if (!p || typeof p.title !== 'string' || !p.title.trim()) return null
	return { title: p.title.trim(), format: formatFromTitle(`${p.title} ${p.type ?? ''} ${(p.tags ?? []).filter((t: unknown) => typeof t === 'string').join(' ')}`) }
}

// Titlene vi søker på i TMDB: «Ellos eatnu - La elva leve» gir også «La elva leve» og «Ellos eatnu»
export function tittelvarianter(...titler: (string | null | undefined)[]): string[] {
	const ut: string[] = []
	for (const t of titler) {
		if (!t) continue
		const ren = cleanProductTitle(t)
		for (const v of [ren, ...ren.split(/\s[-–]\s/)]) if (v.trim().length >= 2 && !ut.includes(v.trim())) ut.push(v.trim())
	}
	return ut.slice(0, 4)
}

// Produktnavn fra de gratis oppslagstjenestene, i rekkefølge: UPCitemdb (100/dag), så Open Products Facts (åpen
// dugnadsdatabase, ODbL). Gir navnet fra den første som kjenner koden, og hva hver tjeneste svarte.
// UPCitemdb teller 100 oppslag per dag per IP-adresse. Workeren deler adresser med andre nettsteder hos Cloudflare,
// så kvoten er ofte brukt opp av andre før vi spør (sett 2026-12-28: 429 med «EXCEED_LIMIT» uten egne oppslag).
// UPCitemdb via Droplet-proxyen til Samler (punkt 464, eieren valgte «Ja, lag det» 2026-12-28): egen IP-adresse og
// dermed egen kvote. Brukes når UPC_PROXY_URL og UPC_PROXY_KEY er satt; svarer proxyen ikke eller avviser nøkkelen,
// spørres UPCitemdb direkte som før.
async function upcFetch(env: Bindings, code: string, cf: RequestInitCfProperties): Promise<Response> {
	const direkte = () => fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${code}`, { headers: { accept: 'application/json' }, cf })
	if (!env.UPC_PROXY_URL || !env.UPC_PROXY_KEY) return direkte()
	try {
		const res = await fetch(`${env.UPC_PROXY_URL.replace(/\/+$/, '')}/upc/prod/trial/lookup?upc=${code}`, {
			headers: { accept: 'application/json', 'user-agent': SHOP_UA, 'x-proxy-key': env.UPC_PROXY_KEY },
			cf,
		})
		// Gammel proxykode (400 «Ikke tillatt adresse»), feil nøkkel (401) eller proxyen nede (5xx): direkte
		if (res.status === 400 || res.status === 401 || res.status >= 500) return direkte()
		return res
	} catch {
		return direkte()
	}
}

async function productTitle(env: Bindings, code: string): Promise<Produkt> {
	const status: Record<Kilde, Kildestatus> = { biblioteksentralen: 'feil', rarewaves: 'feil', upcitemdb: 'feil', openproductsfacts: 'feil' }
	const tom = { format: null, director: null, titles: [] as string[] }
	const cf = { cacheTtlByStatus: { '200-299': 2592000, '404': 86400, '400-599': 0 } }
	try {
		const res = await fetch(`https://www.bibliotekenes.no/sok?q=${code}`, { headers: { accept: 'text/html', 'user-agent': SHOP_UA }, cf })
		if (res.ok) {
			const b = lesBiblioteksentralen(await res.text(), code)
			if (b && !b.label) {
				// Biblioteksentralen oppgir ikke alltid serien (punkt 565): kjent strekkode og tittel fra serielisten
				const nr = nfkNummer(code, b.title) ?? nfkNummer(code, b.original_title)
				if (nr) Object.assign(b, { label: 'Norske Filmklassikere', catalog: b.catalog ?? nr })
			}
			if (b) return { title: b.title, source: 'Biblioteksentralen', format: b.format, director: b.director, label: b.label, utgave: b.label ? { label: b.label, format: b.format, catalog: b.catalog, released: b.released } : null, titles: tittelvarianter(b.original_title, b.title), status: { ...status, biblioteksentralen: 'funnet' } }
			status.biblioteksentralen = 'ukjent'
		} else if (res.status === 404) status.biblioteksentralen = 'ukjent'
		else if (res.status === 429) status.biblioteksentralen = 'kvote'
	} catch {}
	try {
		const res = await fetch(`https://www.rarewaves.com/search/suggest.json?q=${code}&resources[type]=product&resources[limit]=5`, { headers: { accept: 'application/json', 'user-agent': SHOP_UA }, cf })
		if (res.ok) {
			const r = lesRarewaves(await res.json<any>(), code)
			if (r) return { title: r.title, source: 'Rarewaves', format: r.format, director: null, titles: tittelvarianter(r.title), status: { ...status, rarewaves: 'funnet' } }
			status.rarewaves = 'ukjent'
		} else if (res.status === 429) status.rarewaves = 'kvote'
	} catch {}
	try {
		const res = await upcFetch(env, code, cf)
		if (res.status === 429) status.upcitemdb = 'kvote'
		else if (res.ok || res.status === 400 || res.status === 404) {
			const t = res.ok ? (await res.json<any>())?.items?.[0]?.title : null
			if (typeof t === 'string' && t.trim()) return { title: t.trim(), source: 'UPCitemdb', ...tom, format: formatFromTitle(t), titles: tittelvarianter(t), status: { ...status, upcitemdb: 'funnet' } }
			status.upcitemdb = 'ukjent'
		}
	} catch {}
	try {
		const res = await fetch(`https://world.openproductsfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_en,product_name_no,generic_name`, {
			headers: { accept: 'application/json', 'user-agent': SHOP_UA },
			cf,
		})
		if (res.ok || res.status === 404) {
			const p = res.ok ? (await res.json<any>())?.product : null
			const t = [p?.product_name_no, p?.product_name, p?.product_name_en, p?.generic_name].find((x) => typeof x === 'string' && x.trim())
			if (t) return { title: t.trim(), source: 'Open Products Facts', ...tom, format: formatFromTitle(t), titles: tittelvarianter(t), status: { ...status, openproductsfacts: 'funnet' } }
			status.openproductsfacts = 'ukjent'
		} else if (res.status === 429) status.openproductsfacts = 'kvote'
	} catch {}
	return { title: null, source: null, ...tom, status }
}

// Regissøren fra kilden (punkt 481, eieren 2026-12-28: «X» av Oddvar Einarson druknet i Doctor X, X-Men og Sonic X).
// Filmene regissøren har laget hos TMDB, med samme tittel som produktet, kommer øverst. Med kjent regissør
// legges TV-serier sist, siden kilden da beskriver en film.
const enkel = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9æøå]+/g, ' ').trim()
export async function regiTreff(c: Ctx, regissor: string | null | undefined, titler: string[]): Promise<Hit[]> {
	const navn = (regissor ?? '').split(/,|&| og /)[0].trim()
	if (!navn || !titler.length) return []
	try {
		const s = await tmdb(c, '/search/person', { query: navn, language: 'en-US', include_adult: 'false' }, 86400)
		const liste = (s.results ?? []) as any[]
		const lik = (p: any) => enkel(String(p.name ?? '')) === enkel(navn)
		const person = liste.find((p) => lik(p) && p.known_for_department === 'Directing') ?? liste.find(lik) ?? liste.find((p) => p.known_for_department === 'Directing')
		if (!person?.id) return []
		const cr = await tmdb(c, `/person/${person.id}/movie_credits`, { language: 'en-US' }, 86400)
		const filmer = ((cr.crew ?? []) as any[]).filter((f) => f?.job === 'Director' && f.id)
		const ønsket = new Set(titler.map(enkel).filter(Boolean))
		const treff = filmer.filter((f) => ønsket.has(enkel(String(f.title ?? ''))) || ønsket.has(enkel(String(f.original_title ?? ''))))
		return [...new Map(treff.map((f) => [f.id, hitFrom(f, 'movie')])).values()]
	} catch {
		return []
	}
}
function medRegi(regi: Hit[], results: Hit[], harRegissor: boolean): Hit[] {
	const sett = new Set(regi.map((h) => `${h.media_type}:${h.id}`))
	const resten = results.filter((h) => !sett.has(`${h.media_type}:${h.id}`))
	if (harRegissor) resten.sort((a, b) => Number(a.media_type === 'tv') - Number(b.media_type === 'tv'))
	return [...regi, ...resten]
}
// Merknaden når ingen tjeneste ga et navn: sier ærlig hva hver svarte (2026-12-28: «opptatt» ble vist også når
// koden bare var ukjent hos Open Products Facts og UPCitemdb-kvoten var brukt opp av andre).
export function ingenTreffMerknad(st: Record<Kilde, Kildestatus>): string {
	const navn = { biblioteksentralen: 'Biblioteksentralen', rarewaves: 'Rarewaves', upcitemdb: 'UPCitemdb', openproductsfacts: 'Open Products Facts' } as const
	const deler = (Object.keys(navn) as (keyof typeof navn)[]).map((k) =>
		st[k] === 'ukjent' ? `${navn[k]} kjenner den ikke` : st[k] === 'kvote' ? `${navn[k]} har brukt opp dagskvoten (den deles med andre nettsteder)` : `${navn[k]} svarte ikke`,
	)
	return `Fant ikke strekkoden: ${deler.slice(0, -1).join(', ')} og ${deler[deler.length - 1]}. Søk på tittel under. Strekkoden lagres på filmen, så neste skanning treffer.`
}

// Admin: slå opp strekkode (punkt 427). Rekkefølge: eget bibliotek, andres bibliotek (filmen, ikke hvem), de gratis
// oppslagstjenestene, og TMDB-treff på produktnavnet (film og TV). Ellers søker eieren på tittel.
app.get('/api/admin/barcode/:code', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const code = c.req.param('code').replace(/\D/g, '')
	if (code.length < 8 || code.length > 14) return c.json({ error: 'Ugyldig strekkode' }, 400)
	const codes = barcodeVariants(code)
	const q = codes.map(() => '?').join(',')

	const own = await c.env.DB.prepare(
		`SELECT id, title, year, formats, tmdb_id, poster_path FROM library
		 WHERE owner = ? AND (barcode IN (${q}) OR id IN (SELECT library_id FROM library_editions WHERE barcode IN (${q}))) LIMIT 1`,
	)
		.bind(owner, ...codes, ...codes)
		.first()
	if (own) {
		// Strekkoden er et box set i biblioteket (punkt 613): navnet og alle filmene, ikke bare filmen det står under
		const box = await c.env.DB.prepare(
			`SELECT e.id, e.edition FROM library_editions e JOIN library l ON l.id = e.library_id
			 WHERE l.owner = ? AND e.barcode IN (${q}) AND e.id IN (SELECT edition_id FROM edition_films) ORDER BY e.id LIMIT 1`,
		)
			.bind(owner, ...codes)
			.first<{ id: number; edition: string | null }>()
		if (box) {
			const { results: films } = await c.env.DB.prepare(
				`SELECT COALESCE(NULLIF(l.tmdb_title, ''), l.title) AS title, l.year FROM edition_films f JOIN library l ON l.id = f.library_id WHERE f.edition_id = ? ORDER BY f.ord, l.title`,
			)
				.bind(box.id)
				.all<{ title: string; year: number | null }>()
			return c.json({ code, own: { ...own, boxset: { id: box.id, name: box.edition, films } }, product_title: null, results: [] })
		}
		// Strekkoden står på én film, men er trolig en boks (punkt 616, eieren 2027-01-02: Chaplin, Tati og Melville fra
		// CLZ sto som én film): labelkatalogen alltid, oppslagstjenestene bare med ?boks=1 («Er det en boks?»), så
		// vanlige skanninger av egne filmer er raske og uten eksterne kall
		const forslag = await boksForslag(c, codes, own, c.req.query('boks') === '1').catch(() => null)
		return c.json({ code, own, product_title: null, results: [], ...(forslag ? { boks_forslag: forslag } : {}) })
	}

	const known = await knownBarcode(c, codes)
	if (known) {
		const hit = { id: known.tmdb_id, media_type: known.media_type === 'tv' ? 'tv' : 'movie', title: known.title, year: known.year ? String(known.year) : null, poster_path: known.poster_path }
		return c.json({ code, own: null, known: hit, product_title: null, format_guess: known.format && FORMATS.includes(known.format) ? known.format : null, results: [hit] })
	}

	// Kjent boks (punkt 614): produktnavnet passer med en boks i referanselistene eller Criterion-katalogen
	const kjentBoksSvar = (k: KjentBoks & { velg?: boolean }, kilde: string | null, fmt: string | null) =>
		c.json({
			code,
			own: null,
			known: null,
			product_title: k.navn,
			source: kilde ? `${kilde}, filmene fra ${k.kilde}` : k.kilde,
			clean_title: null,
			format_guess: fmt ?? k.format,
			director: null,
			boks: k.films.length,
			boks_label: k.label,
			boks_year: null,
			boks_velg: !!k.velg, // punkt 615: filmene er et forslag, eieren krysser av
			results: k.films,
			note: null,
		})
	// «Norske filmer på disk» (punkt 480): IMDb-id gir riktig film direkte, ellers tittelsøk. En boks viser alle filmene.
	const disk = finnNorskDisk(codes)
	if (disk.length) {
		const filmer = filmerIDisken(disk)
		// Én rad som er en boks («Fritt Vilt Trilogien», punkt 615): samlingen hos TMDB
		if (filmer.length === 1) {
			const nb = await boksFraNavn(c, [disk[0].title]).catch(() => null)
			if (nb) return kjentBoksSvar({ ...nb, label: disk[0].publisher ?? null }, 'Norske filmer på disk', disk[0].format && FORMATS.includes(disk[0].format) ? disk[0].format : null)
		}
		const boks = filmer.length > 1
		const results: Hit[] = []
		const sett = new Set<string>()
		const legg = (h: Hit) => !sett.has(`${h.media_type}:${h.id}`) && (sett.add(`${h.media_type}:${h.id}`), results.push(h))
		// Alle filmene i boksen samtidig; rekkefølgen fra lista beholdes
		const svar = await Promise.all(filmer.slice(0, 25).map((f) => searchTmdb(c, f.imdb ?? rensDiskTittel(f.title), 'multi').catch(() => [] as Hit[])))
		svar.forEach((treff, i) => treff.slice(0, boks || filmer[i].imdb ? 1 : 8).forEach(legg))
		const navn = boks ? (boksnavn(disk) ?? `boks med ${filmer.length} filmer`) : rensDiskTittel(disk[0].title)
		return c.json({
			code,
			own: null,
			known: null,
			product_title: navn,
			source: 'Norske filmer på disk',
			clean_title: boks ? null : navn,
			format_guess: disk[0].format && FORMATS.includes(disk[0].format) ? disk[0].format : null,
			director: boks ? null : disk[0].director,
			boks: boks ? filmer.length : null,
			// Til «Legg til alle som bokssett» (punkt 613): utgiveren og året fra lista
			boks_label: boks ? (disk[0].publisher ?? null) : null,
			boks_year: boks ? (disk[0].year ?? null) : null,
			results,
			note: results.length ? null : 'TMDB fant ikke filmen. Søk på tittel under.',
		})
	}

	// Labelkatalogen (punkt 467): strekkodene fra labelenes nettbutikker
	const lab = await finnStrekkode(c.env.DB, codes).catch(() => null)
	if (lab) {
		const kb = (await finnKjentBoks(c, [lab.box, lab.title]).catch(() => null)) ?? (await boksFraNavn(c, [lab.box, lab.title]).catch(() => null))
		if (kb) return kjentBoksSvar({ ...kb, label: kb.label ?? lab.label }, lab.label, lab.barcode_format)
		const titles = tittelvarianter(lab.title)
		const results: Hit[] = []
		const sett = new Set<string>()
		try {
			for (const t of titles) {
				for (const h of await searchTmdb(c, t, 'movie')) {
					if (!sett.has(`${h.media_type}:${h.id}`)) (sett.add(`${h.media_type}:${h.id}`), results.push(h))
				}
				if (results.length >= 8) break
			}
		} catch {}
		// Året fra Criterion-listen skiller nyinnspillinger fra originalen
		if (lab.year) {
			const avstand = (h: Hit) => Math.abs((Number(h.year) || 9999) - lab.year!)
			results.sort((a, b) => avstand(a) - avstand(b))
		}
		const regiL = await regiTreff(c, lab.director, titles)
		const ferdigL = medRegi(regiL, results, !!lab.director)
		results.splice(0, results.length, ...ferdigL)
		return c.json({
			code,
			own: null,
			known: null,
			product_title: lab.title,
			source: lab.label,
			label: lab.label,
			clean_title: titles[0] ?? lab.title,
			format_guess: lab.barcode_format,
			director: lab.director,
			results: results.slice(0, 8),
			note: results.length ? null : 'TMDB fant ikke filmen. Søk på tittel under.',
		})
	}

	const p = await productTitle(c.env, code)
	let note: string | null = null
	if (!p.title) note = ingenTreffMerknad(p.status)
	if (p.title) {
		const kb = await finnKjentBoks(c, [rettTegn(p.title), cleanProductTitle(p.title), ...p.titles]).catch(() => null)
		if (kb) return kjentBoksSvar(kb, p.source, p.format)
	}
	let results: Hit[] = []
	if (p.title) {
		try {
			// Hver titelvariant for seg, i rekkefølge, uten doble treff
			const sett = new Set<string>()
			for (const t of p.titles.length ? p.titles : [cleanProductTitle(p.title)]) {
				for (const h of await searchTmdb(c, t, 'multi')) {
					const k = `${h.media_type}:${h.id}`
					if (!sett.has(k)) (sett.add(k), results.push(h))
				}
				if (results.length >= 8) break
			}
			results = results.slice(0, 8)
		} catch {
			note = 'TMDB-søket feilet.'
		}
		if (p.director) results = medRegi(await regiTreff(c, p.director, p.titles.length ? p.titles : [cleanProductTitle(p.title)]), results, true).slice(0, 9)
	}
	// Boks der bare navnet er kjent (punkt 615): samling eller person hos TMDB, med avkrysning
	if (p.title) {
		const nb = await boksFraNavn(c, [rettTegn(p.title), ...p.titles], results.map((h) => h.title)).catch(() => null)
		if (nb) return kjentBoksSvar({ ...nb, label: p.label ?? null }, p.source, p.format)
	}
	return c.json({
		code,
		own: null,
		known: null,
		product_title: p.title ? rettTegn(p.title) : null,
		source: p.source,
		clean_title: p.titles[0] ?? (p.title ? cleanProductTitle(p.title) : null),
		format_guess: p.format,
		director: p.director,
		label: p.label ?? null,
		utgave: p.utgave ?? null,
		results,
		note,
	})
})

// Admin: legg til én film eller serie (valgt i TMDB) i biblioteket med ett eller flere formater
// Fjern en film (eller bare ett format) fra biblioteket. Enten `id` (bibliotekrad) eller `tmdb_id` + `media_type`.
// Med `format` fjernes bare det formatet; er det siste formatet, slettes hele raden. Uten `format` slettes raden(e).
app.post('/api/admin/library/remove', async (c) => {
	const b = await c.req.json<{ id?: number; tmdb_id?: number; media_type?: string; format?: string }>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const id = Math.trunc(Number(b.id)) || 0
	const tmdbId = Math.trunc(Number(b.tmdb_id)) || 0
	const mt: 'movie' | 'tv' = b.media_type === 'tv' ? 'tv' : 'movie'
	const format = b.format && FORMATS.includes(b.format) ? b.format : null
	if (!id && !tmdbId) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	// Med id: raden (eierens eller admin). Med TMDB-id: filmen i ditt eget bibliotek.
	if (id) {
		const denied = await libRowDenied(c, id)
		if (denied) return denied
	}
	const owner = await myLib(c)
	if (!id && !owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const { results: rows } = id
		? await c.env.DB.prepare(`SELECT id, formats FROM library WHERE id = ?`).bind(id).all<{ id: number; formats: string }>()
		: await c.env.DB.prepare(`SELECT id, formats FROM library WHERE tmdb_id = ? AND media_type = ? AND owner = ?`).bind(tmdbId, mt, owner).all<{ id: number; formats: string }>()
	if (!rows.length) return c.json({ ok: true, formats: '', removed: 0 })
	const remaining = new Set<string>()
	const stmts: D1PreparedStatement[] = []
	for (const r of rows) {
		const left = format ? r.formats.split('|').filter((f) => f && f !== format) : []
		if (left.length) {
			left.forEach((f) => remaining.add(f))
			stmts.push(c.env.DB.prepare(`UPDATE library SET formats = ? WHERE id = ?`).bind(left.sort().join('|'), r.id))
		} else stmts.push(c.env.DB.prepare(`DELETE FROM library WHERE id = ?`).bind(r.id), c.env.DB.prepare(`DELETE FROM covers WHERE library_id = ?`).bind(r.id), c.env.DB.prepare(`DELETE FROM library_people WHERE media_type = 'episode' AND tmdb_id = ?`).bind(r.id))
	}
	await c.env.DB.batch(stmts)
	for (const r of rows) await removeEditionFormat(c, r.id, format && r.formats.split('|').some((f) => f && f !== format) ? format : null) // utgavene (punkt 348)
	return c.json({ ok: true, formats: [...remaining].sort().join('|'), removed: rows.length })
})

app.post('/api/admin/library/add', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const b = await c.req.json<{ tmdb_id?: number; media_type?: string; formats?: string[]; barcode?: string; label?: string; utgave?: any }>().catch(() => null)
	// label: fra strekkodeoppslaget (labelkatalogen eller serien hos Biblioteksentralen, punkt 470)
	const label = typeof b?.label === 'string' ? (kjentLabel(b.label.slice(0, 100)) ?? fellesLabel(b.label.slice(0, 100))) : null
	const r = await addToLibrary(c, owner, Number(b?.tmdb_id), b?.media_type === 'tv' ? 'tv' : 'movie', b?.formats ?? [], String(b?.barcode ?? ''), undefined, label, rensUtgave(b?.utgave))
	if ('error' in r) return c.json({ error: r.error }, r.status)
	const { id, ...out } = r
	return c.json({ ok: true, ...out, library_id: id }) // library_id: til box set-velgeren (punkt 433)
})

// Boksforslag for en strekkode som står på én film i biblioteket (punkt 616). Labelkatalogen først, så oppslagstjenestene.
// Filmen strekkoden står på, er alltid med (først hvis forslaget ikke har den).
async function boksForslag(c: Ctx, codes: string[], own: Record<string, unknown>, ekstern: boolean) {
	const lab = await finnStrekkode(c.env.DB, codes).catch(() => null)
	let titler: (string | null)[] = []
	let kilde: string | null = null
	let label: string | null = null
	let format: string | null = null
	if (lab) (titler = [lab.box, lab.title]), (kilde = lab.label), (label = lab.label), (format = lab.barcode_format)
	else {
		if (!ekstern) return null
		const p = await productTitle(c.env, codes[0])
		if (!p.title) return null
		titler = [rettTegn(p.title), cleanProductTitle(p.title), ...p.titles]
		;(kilde = p.source), (label = p.label ?? null), (format = p.format)
	}
	const ownTitle = String(own.title ?? '')
	const kb = (await finnKjentBoks(c, titler).catch(() => null)) ?? (await boksFraNavn(c, titler, [ownTitle]).catch(() => null))
	if (!kb) return null
	const ownId = Number(own.tmdb_id)
	const films = kb.films.some((f) => f.id === ownId) || !ownId ? kb.films : [{ id: ownId, media_type: 'movie' as const, title: ownTitle, original_title: null, year: own.year ? String(own.year) : null, poster_path: (own.poster_path as string) ?? null, overview: '' }, ...kb.films]
	return { navn: kb.navn, label: kb.label ?? label, format: format ?? kb.format, velg: !!(kb as { velg?: boolean }).velg, kilde: kilde ? `${kilde}, filmene fra ${kb.kilde}` : kb.kilde, films, own_tmdb_id: ownId || null }
}

// Admin: hele boksen fra strekkoden på én gang (punkt 613, eieren 2027-01-02: «her bør det være et valg å ta med alle og
// legge bokssettet som en utgave»). Hver film legges til (eller får formatet) som med «Legg til i biblioteket», og boksen
// blir ett box set (én utgave i `library_editions` med filmene i `edition_films`) med navn, format, label, år og strekkode.
// Tomme automatiske utgaver med samme format hos filmene slettes av `setBoxFilms`, så platen ikke står to ganger.
app.post('/api/admin/library/add-boks', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const b = await c.req.json<{ films?: { id?: number; media_type?: string }[]; formats?: string[]; barcode?: string; navn?: string; label?: string; year?: number }>().catch(() => null)
	const films = (Array.isArray(b?.films) ? b!.films : []).slice(0, MAX_BOX)
	if (!films.length) return c.json({ error: 'Ingen filmer i boksen' }, 400)
	const formats = [...new Set((b?.formats ?? []).filter((f) => FORMATS.includes(f)))]
	if (!formats.length) return c.json({ error: 'Velg minst ett format' }, 400)
	const navn = String(b?.navn ?? '').trim()
	if (!navn) return c.json({ error: 'Boksen mangler navn' }, 400)
	const code = String(b?.barcode ?? '').replace(/\D/g, '')
	const label = typeof b?.label === 'string' && b.label.trim() ? (kjentLabel(b.label.slice(0, 100)) ?? fellesLabel(b.label.slice(0, 100))) : null
	const year = Math.trunc(Number(b?.year))
	// Samme boks to ganger (dobbelttrykk, eller fra bokslisten etter skanning): samme navn eller strekkode i biblioteket
	const fins = await c.env.DB.prepare(
		`SELECT e.id FROM library_editions e JOIN library l ON l.id = e.library_id WHERE l.owner = ? AND e.id IN (SELECT edition_id FROM edition_films)
		 AND (e.edition = ? COLLATE NOCASE OR (? <> '' AND e.barcode = ?)) LIMIT 1`,
	)
		.bind(owner, navn, code, code)
		.first<number>('id')
	if (fins) return c.json({ error: `«${navn}» er allerede i biblioteket ditt som bokssett`, id: fins }, 409)
	const ids: number[] = []
	const lagt: { title: string; year: number; existed: boolean }[] = []
	const feil: string[] = []
	for (const f of films) {
		const r = await addToLibrary(c, owner, Number(f?.id), f?.media_type === 'tv' ? 'tv' : 'movie', formats, '', undefined, label)
		if ('error' in r) feil.push(r.error)
		else if (!ids.includes(r.id)) ids.push(r.id), lagt.push({ title: r.title, year: r.year, existed: r.existed })
	}
	if (!ids.length) return c.json({ error: feil[0] ?? 'Fant ingen av filmene' }, 400)
	const e = cleanEdition({ format: formats.join('|'), label, edition: navn, barcode: code.length >= 8 && code.length <= 14 ? code : null, released: year > 1880 && year < 2100 ? String(year) : null })!
	const ins = await c.env.DB.prepare(
		`INSERT INTO library_editions (library_id, format, label, edition, barcode, released, added_date) VALUES (?, ?, ?, ?, ?, ?, date('now'))`,
	)
		.bind(ids[0], e.format, e.label, e.edition, e.barcode, e.released)
		.run()
	const eid = Number(ins.meta.last_row_id)
	const err = await setBoxFilms(c, { id: eid, library_id: ids[0] }, ids)
	if (err) return c.json({ error: err }, 400)
	return c.json({ ok: true, id: eid, library_id: ids[0], films: lagt, feil })
})

// Utgaven fra skanningen slik nettleseren sender den tilbake: bare kjente felt, korte og i riktig form
function rensUtgave(u: any): Skannutgave | null {
	if (!u || typeof u !== 'object' || typeof u.label !== 'string') return null
	const label = kjentLabel(u.label.slice(0, 100)) ?? fellesLabel(u.label.slice(0, 100))
	if (!label) return null
	const tekst = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null)
	const released = tekst(u.released, 10)
	return { label, format: FORMATS.includes(u.format) ? u.format : null, catalog: tekst(u.catalog, 30), released: released && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(released) ? released : null }
}

// Legger utgaven fra skanningen på filmen hvis filmen ikke har en utgave med samme strekkode (punkt 470).
// `ny`: filmen fantes fra før og fikk en ny strekkode; da lages utgaven også uten opplysninger fra kilden, med format,
// strekkode og label, så den får dagens dato og kommer øverst i «Lagt til» (punkt 484).
async function leggInnSkannutgave(c: Ctx, libraryId: number, code: string | null, u: Skannutgave | null | undefined, formats: string[], ny = false, label: string | null = null) {
	if (!code || (!u && !ny)) return
	const finnes = await c.env.DB.prepare(`SELECT 1 FROM library_editions WHERE library_id = ? AND barcode = ? LIMIT 1`).bind(libraryId, code).first()
	if (finnes) return
	const format = u?.format && formats.includes(u.format) ? u.format : formats[0]
	await c.env.DB.prepare(`INSERT INTO library_editions (library_id, format, label, barcode, catalog, released, added_date) VALUES (?, ?, ?, ?, ?, ?, date('now'))`)
		.bind(libraryId, format, u?.label ?? label, code, u?.catalog ?? null, u?.released ?? null)
		.run()
}

export type AddResult = { id: number; title: string; year: number; formats: string; existed: boolean } | { error: string; status: 400 | 404 }

// Legger en TMDB-tittel i biblioteket til `owner`, eller legger formatene til raden som finnes. Brukes av «Legg til i mitt
// bibliotek» og «Kjøpt» i kjøpeønsker (punkt 378). `fallback`: tittel, år og plakat hvis TMDB ikke svarer (bare kjøpeønsker).
export async function addToLibrary(
	c: Ctx,
	owner: string,
	tmdbId: number,
	mt: 'movie' | 'tv',
	fmts: string[],
	barcodeIn = '',
	fallback?: { title: string; year: number; poster_path: string | null },
	label: string | null = null,
	utgave: Skannutgave | null = null,
): Promise<AddResult> {
	const formats = [...new Set(fmts.filter((f) => FORMATS.includes(f)))]
	const barcode = barcodeIn.replace(/\D/g, '')
	if (!Number.isInteger(tmdbId) || tmdbId <= 0) return { error: 'Ugyldig tittel', status: 400 }
	if (!formats.length) return { error: 'Velg minst ett format', status: 400 }

	let m: any
	try {
		m = await tmdb(c, `/${mt}/${tmdbId}`, { language: 'en-US', ...(mt === 'movie' ? { append_to_response: 'credits' } : {}) })
	} catch {
		if (!fallback) return { error: 'Fant ikke tittelen i TMDB', status: 404 }
		m = mt === 'tv' ? { name: fallback.title, first_air_date: `${fallback.year}`, poster_path: fallback.poster_path } : { title: fallback.title, release_date: `${fallback.year}`, poster_path: fallback.poster_path }
	}
	// Nordiske filmer med originaltittelen (punkt 163), og originaltittelen lagret så den kan søkes på (2026-12-28)
	const title = shownTitle(m, mt).slice(0, 200)
	const orig = String((mt === 'tv' ? m.original_name : m.original_title) ?? '').trim().slice(0, 200)
	const year = Number(String((mt === 'tv' ? m.first_air_date : m.release_date) ?? '').slice(0, 4)) || 0
	const director =
		(mt === 'tv'
			? ((m.created_by ?? []) as any[]).map((p) => p.name)
			: ((m.credits?.crew ?? []) as any[]).filter((p) => p.job === 'Director').map((p) => p.name)
		).join(' | ') || null
	const runtime = mt === 'tv' ? Number(m.episode_run_time?.[0]) || null : Number(m.runtime) || null
	const code = barcode.length >= 8 && barcode.length <= 14 ? barcode : null

	const row = await c.env.DB.prepare(
		`SELECT id, formats FROM library WHERE ((tmdb_id = ? AND media_type = ?) OR (title = ? AND year = ?)) AND owner = ? ORDER BY (tmdb_id = ? AND media_type = ?) DESC LIMIT 1`,
	)
		.bind(tmdbId, mt, title, year, owner, tmdbId, mt)
		.first<{ id: number; formats: string }>()

	if (row) {
		const merged = [...new Set([...row.formats.split('|'), ...formats])].filter(Boolean).sort().join('|')
		await c.env.DB.prepare(
			`UPDATE library SET formats = ?, barcode = COALESCE(?, barcode), tmdb_id = ?, tmdb_title = ?, poster_path = COALESCE(?, poster_path), media_type = ?, director = COALESCE(NULLIF(director, ''), ?), director_sort = COALESCE(NULLIF(director_sort, ''), ?), match = 'exact', original_title = COALESCE(NULLIF(original_title, ''), ?), distributor = COALESCE(NULLIF(distributor, ''), ?) WHERE id = ?`,
		)
			.bind(merged, code, tmdbId, title, m.poster_path ?? null, mt, director, directorSortKey(director), orig, label, row.id)
			.run()
		await leggInnSkannutgave(c, row.id, code, utgave, formats, true, label)
		peopleSoon(c, tmdbId, mt)
		return { id: row.id, title, year, formats: merged, existed: true }
	}
	const merged = formats.sort().join('|')
	const ins = await c.env.DB.prepare(
		// Dagens dato som «Lagt til» (2026-12-28: nye filmer manglet dato og havnet nederst i «Lagt til (nyest)»)
		`INSERT INTO library (title, year, formats, genres, runtime, director, director_sort, tmdb_id, tmdb_title, poster_path, barcode, media_type, match, owner, added_date, original_title, distributor)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'exact', ?, date('now'), ?, ?)`,
	)
		.bind(title, year, merged, (m.genres ?? []).map((g: any) => g.name).join(' | ') || null, runtime, director, directorSortKey(director), tmdbId, title, m.poster_path ?? null, code, mt, owner, orig, label)
		.run()
	await leggInnSkannutgave(c, Number(ins.meta.last_row_id), code, utgave, formats)
	// Språk, land og TMDB-snitt (film_info) med en gang (punkt 565); før ble de bare hentet med admin-knappen
	try {
		c.executionCtx.waitUntil(filmInfoFor(c, mt, tmdbId).catch(() => null))
	} catch {}
	await applyGenreEdits(c) // rettede sjangre (punkt 246)
	peopleSoon(c, tmdbId, mt)
	return { id: Number(ins.meta.last_row_id), title, year, formats: merged, existed: false }
}

// ---------- Plex-import (admin) ----------
// Eieren lagrer Plex-listen som XML (`/library/sections/<nr>/all?includeGuids=1`) og velger filen under Admin.
// Nettleseren leser XML-en og sender filmene i små bolker. Filmer som finnes fra før (TMDB-id, ellers tittel + år),
// får formatet «Digital» (vises som «Fil»). Nye filmer hentes fra TMDB (tittel, plakat, regissør, spilletid).
// Plex-id lagres ikke (bestemt 2026-12-09).

// Oversikt til forhåndsvisningen: alt i biblioteket, kort form
app.get('/api/admin/library/plex-index', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const { results } = await c.env.DB.prepare(`SELECT tmdb_id, media_type, title, tmdb_title, year, formats FROM library WHERE owner = ?`).bind(owner).all()
	return c.json({ results })
})

app.post('/api/admin/library/plex', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const body = await c.req.json<{ items?: any[] }>().catch(() => ({ items: undefined }))
	// Maks 8 per kall: D1 tillater et begrenset antall spørringer per forespørsel (inntil 4 per film her)
	const items = (Array.isArray(body.items) ? body.items.slice(0, 8) : [])
		.map((i) => ({
			title: String(i?.title ?? '').trim().slice(0, 200),
			year: Math.min(Math.max(Math.trunc(Number(i?.year)) || 0, 0), 2100),
			tmdb_id: Math.trunc(Number(i?.tmdb_id)) || 0,
			imdb: IMDB_RE.test(String(i?.imdb ?? '')) ? String(i.imdb).match(IMDB_RE)![0] : '',
			runtime: Math.trunc(Number(i?.runtime)) || null,
			director: String(i?.director ?? '').slice(0, 200) || null,
			added_date: /^\d{4}-\d{2}-\d{2}$/.test(String(i?.added_date ?? '')) ? String(i.added_date) : null,
		}))
		.filter((i) => i.title)

	const out = { added: 0, updated: 0, already: 0, fuzzy: 0, none: 0, failed: [] as string[] }
	for (const i of items) {
		try {
			// 1) TMDB-id: fra Plex, ellers via IMDb-id, ellers tittelsøk (som CLZ-importen)
			let tmdbId = i.tmdb_id
			let match: 'exact' | 'fuzzy' | 'none' = tmdbId ? 'exact' : 'none'
			if (!tmdbId && i.imdb) {
				const f = await tmdb(c, `/find/${i.imdb}`, { external_source: 'imdb_id' }, 86400).catch(() => null)
				const hit = f?.movie_results?.[0]
				if (hit?.id) {
					tmdbId = hit.id
					match = 'exact'
				}
			}
			let m: Match | null = null
			if (!tmdbId) {
				m = await matchTitle(c, i.title, i.year)
				if (m.media_type === 'movie' && m.tmdb_id) {
					tmdbId = m.tmdb_id
					match = m.match
				}
			}
			// 2) Finnes filmen fra før? Legg til «Digital»
			const row = await c.env.DB.prepare(
				`SELECT id, formats FROM library WHERE ((? > 0 AND tmdb_id = ? AND media_type = 'movie') OR (title = ? AND year = ?) OR source_title = ?) AND owner = ? ORDER BY (tmdb_id = ?) DESC LIMIT 1`,
			)
				.bind(tmdbId, tmdbId, i.title, i.year, i.title, owner, tmdbId)
				.first<{ id: number; formats: string }>()
			if (row) {
				const fm = row.formats.split('|').filter(Boolean)
				if (fm.includes('Digital')) out.already++
				else {
					await c.env.DB.prepare(`UPDATE library SET formats = ? WHERE id = ?`).bind([...fm, 'Digital'].sort().join('|'), row.id).run()
					out.updated++
				}
				continue
			}
			// 3) Ny film
			if (!tmdbId) {
				await c.env.DB.prepare(
					`INSERT INTO library (title, source_title, year, formats, runtime, director, director_sort, added_date, media_type, match, owner) VALUES (?, ?, ?, 'Digital', ?, ?, ?, COALESCE(?, date('now')), 'movie', 'none', ?)`,
				)
					.bind(i.title, i.title, i.year, i.runtime, i.director, directorSortKey(i.director), i.added_date, owner)
					.run()
				out.none++
				out.added++
				continue
			}
			const d = await tmdb(c, `/movie/${tmdbId}`, { language: 'en-US', append_to_response: 'credits' }, 86400)
			const title = (shownTitle(d, 'movie') || i.title).slice(0, 200)
			const year = Number(String(d.release_date ?? '').slice(0, 4)) || i.year
			const director = ((d.credits?.crew ?? []) as any[]).filter((p) => p.job === 'Director').map((p) => p.name).join(' | ') || i.director
			// Tittel + år kan finnes fra før med en annen TMDB-id (sjeldent): da legges «Digital» til der i stedet
			const twin = await c.env.DB.prepare(`SELECT id, formats FROM library WHERE title = ? AND year = ? AND owner = ?`).bind(title, year, owner).first<{ id: number; formats: string }>()
			if (twin) {
				const fm = twin.formats.split('|').filter(Boolean)
				if (fm.includes('Digital')) out.already++
				else {
					await c.env.DB.prepare(`UPDATE library SET formats = ? WHERE id = ?`).bind([...fm, 'Digital'].sort().join('|'), twin.id).run()
					out.updated++
				}
				continue
			}
			await c.env.DB.prepare(
				`INSERT INTO library (title, source_title, year, formats, genres, runtime, director, director_sort, added_date, tmdb_id, tmdb_title, poster_path, media_type, match, owner, original_title)
				 VALUES (?, ?, ?, 'Digital', ?, ?, ?, COALESCE(?, date('now')), ?, ?, ?, ?, 'movie', ?, ?, ?)`,
			)
				.bind(
					title,
					i.title,
					year,
					((d.genres ?? []) as any[]).map((g) => g.name).join(' | ') || null,
					Number(d.runtime) || i.runtime,
					director,
					directorSortKey(director),
					i.added_date,
					tmdbId,
					title,
					d.poster_path ?? null,
					match,
					owner,
					String(d.original_title ?? '').trim().slice(0, 200) || null,
				)
				.run()
			peopleSoon(c, tmdbId, 'movie')
			out.added++
			if (match === 'fuzzy') out.fuzzy++
		} catch {
			out.failed.push(i.year ? `${i.title} (${i.year})` : i.title)
		}
	}
	if (out.added) await applyGenreEdits(c) // rettede sjangre (punkt 246)
	return c.json(out)
})


export default app
