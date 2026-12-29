// Opplysninger og bilder fra nettbutikken til en utgiver (punkt 377 for Radiance, punkt 381 for andre butikker).
// Eieren 2026-12-15: «lage en funksjon for dette under Admin, så kan jeg legge inn lenke for enkeltfilmer eller box sets
// hos andre labels, Arrow, Criterion og Eureka for eksempel». Tre måter å lese en produktside på:
//  1. Shopify-butikker (Radiance, 88 Films, Vinegar Syndrome …): /products/<navn>.json gir produktet som JSON.
//  2. WooCommerce (Eureka): /wp-json/wc/store/v1/products?slug=<navn> gir omtale og bilder; resten står på siden.
//  3. Andre (Arrow): produktdata i <script type="application/ld+json">, og faktaboksen som «nøkkel / verdi» i siden.
// Criterion stopper automatiske besøk (Cloudflare-utfordring), så der kommer det en feilmelding.

import { kjentLabel } from './labelnavn'

// Butikkene svarer 403 uten User-Agent, og fetch i Workers sender ingen (punkt 379)
export const SHOP_UA = 'Filmtip/1.0 (+https://filmtip.fun)'
const LIM = { description: 6000, extras: 6000 } as const

// Kjente butikker: vertsnavn (uten www.) → label som foreslås
export const STORES: Record<string, string> = {
	'radiancefilms.co.uk': 'Radiance Films',
	'arrowfilms.com': 'Arrow Films',
	'arrowfilms.co.uk': 'Arrow Films',
	'eurekavideo.co.uk': 'Eureka',
	'criterion.com': 'Criterion',
	'88films.co.uk': '88 Films',
	'88-films.myshopify.com': '88 Films',
	'vinegarsyndrome.com': 'Vinegar Syndrome',
	'severinfilms.com': 'Severin Films',
	'powerhouse-films.co.uk': 'Indicator',
	'powerhousefilms.co.uk': 'Indicator',
	'secondsightfilms.co.uk': 'Second Sight',
	'viavision.com.au': 'Imprint',
	'bfi.org.uk': 'BFI',
	'shop.bfi.org.uk': 'BFI',
	'mastersofcinema.org': 'Masters of Cinema',
	'blu-ray.com': 'Blu-ray.com',
}
const bare = (host: string) => host.toLowerCase().replace(/^www\./, '')
const SHOPIFY_PATH = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?(?:\/collections\/[^/]+)?\/products\/([a-z0-9][a-z0-9-]*)/i

// En lenke vi kan hente fra: https uten brukernavn eller port. Alle butikker er lov (eieren 2026-12-15: «flere
// nettbutikker som legger ut Criterion titler»); siden leses som en vanlig produktside når den ikke er kjent.
export function storeUrl(raw: string): URL | null {
	let u: URL
	try {
		u = new URL(raw.trim())
	} catch {
		return null
	}
	if (u.protocol !== 'https:' || u.username || u.password || u.port) return null
	u.hash = ''
	return u
}
// Butikklenkene i en merknad: en kjent butikk, en Shopify-produktsti eller en lenke etter «Kilde:» (fra
// «Utgave fra butikklenke»). Andre lenker i merknader hentes ikke.
function storeLinks(note: string | null): URL[] {
	const out: URL[] = []
	for (const m of (note ?? '').matchAll(/(kilde:\s*)?(https:\/\/[^\s"'<>]+)/gi)) {
		const u = storeUrl(m[2].replace(/[).,;]+$/, ''))
		if (u && (m[1] || bare(u.hostname) in STORES || SHOPIFY_PATH.test(u.pathname))) out.push(u)
	}
	return out
}
const erBluray = (u: URL) => bare(u.hostname) === 'blu-ray.com'
// Hovedkilden: første lenke som ikke er blu-ray.com (labelens egen side går foran, punkt 443), ellers blu-ray.com
export function storeLinkIn(note: string | null): URL | null {
	const alle = storeLinks(note)
	return alle.find((u) => !erBluray(u)) ?? alle[0] ?? null
}
// Utfylling (punkt 445): har utgaven en annen hovedkilde, fyller blu-ray.com inn det som mangler (tomme felt og bildetyper)
export function utfyllLenkeIn(note: string | null): URL | null {
	const alle = storeLinks(note)
	return alle.some((u) => !erBluray(u)) ? (alle.find(erBluray) ?? null) : null
}
// Rarewaves (punkt 450) er en butikk, ikke en label: labelen står i tittelen («… (Criterion Collection») eller i taggene («Arrow Films»)
export function rarewavesLabel(title: string, tags: unknown): string {
	if (/criterion/i.test(title)) return 'Criterion'
	if (/masters of cinema/i.test(title)) return 'Masters of Cinema'
	const liste = Array.isArray(tags) ? tags : String(tags ?? '').split(',')
	for (const t of liste) {
		const l = kjentLabel(String(t).trim())
		if (l) return l
	}
	return ''
}
export const labelFor = (u: URL) => STORES[bare(u.hostname)] ?? bare(u.hostname)

export type ShopInfo = Partial<Record<'description' | 'discs' | 'specs' | 'extras' | 'years' | 'country' | 'cert' | 'region' | 'catalog' | 'barcode' | 'released' | 'limited', string>>

export const unHtml = (s: string) =>
	s
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|h\d)>/gi, '\n\n')
		.replace(/<\/(li|div)>/gi, '\n')
		.replace(/<li[^>]*>/gi, '* ')
		.replace(/<[^>]+>/g, '')
		.replace(/&nbsp;|\u00a0/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&rsquo;/g, '’')
		.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))

// Teksten på en produktside hos Radiance: omtale, så «… SPECIAL FEATURES» med punkter, så Year/Country/Cert/…, katalognummer og EAN
export function parseShop(bodyHtml: string, title: string): ShopInfo {
	// Faktalinjene står noen ganger uten linjeskift mellom seg («Cert: 15Format: Blu-rayRegion: AB…»)
	const text = unHtml(bodyHtml)
		.replace(/(Year|Country|Cert|Format|Region|EAN|Release date)\s*:/g, '\n$1:')
		.replace(/([^\n])((RAD|TX|RARO|FCE)[A-Z]*\d{3}[A-Z]*)(?=\s*\n|\s*EAN)/g, '$1\n$2')
		.replace(/EAN:\s*\n\s*(\d)/g, 'EAN: $1')
	const lines = text.split('\n').map((l) => l.trim())
	const joined: string[] = []
	for (const l of lines) {
		if (joined.length && joined[joined.length - 1] === '*' && l) joined[joined.length - 1] = '* ' + l
		else joined.push(l)
	}
	const info: ShopInfo = {}
	const desc: string[] = []
	const extras: string[] = []
	let stage = 'desc'
	const name = title.replace(/\s*\((UHD ?\+ ?BD LE|LE|SE|SP)\)$/i, '').toLowerCase()
	for (const l of joined) {
		if (!l) {
			if (stage === 'desc') desc.push('')
			continue
		}
		// Sitater og priser («Press:», «Press and Awards:») hoppes over, men faktalinjene kan komme etter dem
		if (/^Press\b/i.test(l)) {
			stage = 'press'
			continue
		}
		if (/SPECIAL FEATURES|BLU-RAY FEATURES/.test(l)) {
			stage = 'extras'
			continue
		}
		const m = /^(Year|Country|Cert|Region|EAN|Release date)\s*:\s*(.+)$/i.exec(l)
		if (m) {
			const v = m[2].trim()
			const k = m[1].toLowerCase()
			if (k === 'year') info.years = v.replace(/(\d)\s*-\s*(\d)/g, '$1–$2')
			else if (k === 'country') info.country = v
			else if (k === 'cert' && !/tbc/i.test(v)) info.cert = v
			else if (k === 'region') info.region = v
			else if (k === 'ean') info.barcode = v.replace(/\D/g, '')
			else if (k === 'release date') {
				const d = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(v)
				if (d) info.released = `${d[3].length === 2 ? '20' + d[3] : d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`
			}
			stage = 'facts'
			continue
		}
		if (/^(RAD|TX|RARO|FCE)[A-Z]*\d{3}[A-Z]*$/.test(l)) {
			info.catalog = l
			stage = 'facts'
			continue
		}
		if (l.startsWith('* ')) {
			const x = l.slice(2).trim()
			if (x && stage === 'extras') extras.push(x)
			continue
		}
		if (/^(Members receive|.*also available in the US|Add all .* to cart)/i.test(l) || /PRE-ORDER/.test(l)) continue
		if (stage === 'desc' && !(!desc.some(Boolean) && name.startsWith(l.toLowerCase()))) desc.push(l)
	}
	const d = desc.join('\n').replace(/\n{3,}/g, '\n\n').trim()
	if (d) info.description = d.slice(0, LIM.description)
	if (extras.length) info.extras = extras.join('\n').slice(0, LIM.extras)
	const lim = extras.map((x) => /^(limited edition of [\d,]+ copies)/i.exec(x)?.[1]).find(Boolean)
	if (lim) info.limited = lim
	return info
}

// ---------- Generell produktside ----------

const decode = (s: string) =>
	s
		.replace(/&nbsp;|\u00a0/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#0?39;|&apos;|&rsquo;|&lsquo;/g, '’')
		.replace(/&ldquo;|&rdquo;/g, '"')
		.replace(/&ndash;/g, '–')
		.replace(/&mdash;/g, '—')
		.replace(/&hellip;/g, '…')
		.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
		.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))

// Synlig tekst i en side, én linje per blokk
export function pageLines(html: string): string[] {
	const body = html
		.replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, '\n')
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<(br|\/p|\/div|\/li|\/h\d|\/dt|\/dd|\/tr|\/td|\/th|\/span|\/a|\/strong|\/b)\b[^>]*>/gi, '\n')
		.replace(/<[^>]+>/g, ' ')
	return decode(body)
		.split('\n')
		.map((l) => l.replace(/\s+/g, ' ').trim())
		.filter(Boolean)
}

const FEATURE_HEAD =
	/^(special features|bonus (features|materials?|content)|extras|product features|special edition contents|limited edition (contents|packaging|exclusive contents|features)|(4k (ultra hd|uhd)|uhd|blu-ray|dvd)( limited| special| standard)?( edition)? (contents|features|special features)|disc \w+( \(.*\))?|features)\s*:?$/i
const STOP_HEAD =
	/^(technical (details|specifications|specs)|specifications|product (details|overview|information)|you may also like|related products|customer reviews|reviews|delivery|shipping|share|frequently bought together|recently viewed)\b/i

type FactKey = 'years' | 'country' | 'cert' | 'region' | 'discs' | 'barcode' | 'released' | 'catalog'
const FACTS: [RegExp, FactKey][] = [
	[/^(year( of production)?|production year|theatrical release year|original release year)$/i, 'years'],
	[/^(country( of origin| of production)?)$/i, 'country'],
	[/^((bbfc |age )?(certificate|cert|rating|classification))$/i, 'cert'],
	[/^((disc )?region( code)?)$/i, 'region'],
	[/^(disc count|number of discs|no\.? of discs|discs)$/i, 'discs'],
	[/^(ean|barcode|upc|ean code)$/i, 'barcode'],
	[/^(release date|released|street date)$/i, 'released'],
	[/^(catalogue|catalog)( number| no\.?| #)?$/i, 'catalog'],
]
const factOf = (k: string) => FACTS.find(([re]) => re.test(k.replace(/:$/, '').trim()))?.[1]

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
export function isoDate(v: string): string | undefined {
	let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v)
	if (m) return `${m[1]}-${m[2]}-${m[3]}`
	m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/.exec(v)
	if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
	m = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+),? (\d{4})$/i.exec(v)
	const mon = m ? MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) : -1
	if (m && mon >= 0) return `${m[3]}-${String(mon + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`
	// Amerikansk rekkefølge: «Nov 16, 2021»
	m = /^([a-z]+)\.? (\d{1,2}),? (\d{4})$/i.exec(v)
	const mo = m ? MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) : -1
	if (m && mo >= 0) return `${m[3]}-${String(mo + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`
	return undefined
}

function setFact(info: ShopInfo, k: FactKey, v: string) {
	v = v.trim()
	if (!v || /^(tbc|tba|n\/a|-)$/i.test(v)) return
	if (k === 'years') {
		// Flere år («1989 1990 1991 1994», Arrow-box set) blir et spenn: «1989–1994» (punkt 390)
		const ys = v.match(/\b(19|20)\d{2}\b/g)?.map(Number) ?? []
		info.years ??= ys.length > 1 && !/\d\s*[-–]\s*\d/.test(v) ? `${Math.min(...ys)}–${Math.max(...ys)}` : v.replace(/(\d)\s*-\s*(\d)/g, '$1–$2').slice(0, 20)
	}
	else if (k === 'country') info.country ??= v.slice(0, 40)
	else if (k === 'cert') info.cert ??= v.slice(0, 20)
	else if (k === 'region') info.region ??= v.replace(/^region[\s-]*/i, '').slice(0, 20)
	else if (k === 'discs') {
		const n = /\d+/.exec(v)
		if (n) info.discs ??= n[0]
	} else if (k === 'barcode') {
		const d = v.replace(/\D/g, '')
		if (d.length >= 8) info.barcode ??= d
	} else if (k === 'released') {
		const d = isoDate(v)
		if (d) info.released ??= d
	} else if (k === 'catalog') info.catalog ??= v.slice(0, 40)
}

// Omtale, ekstramateriale og fakta fra en produkttekst (linjer). `desc` er omtalen fra JSON-LD/WooCommerce når den finnes.
export function parsePage(lines: string[], desc = ''): ShopInfo {
	const info: ShopInfo = {}
	// Omtalen: teksten før første «Special Features»-overskrift; ekstramaterialet etter den
	const descLines = desc ? desc.split('\n').map((l) => l.trim()) : []
	const cut = descLines.findIndex((l) => FEATURE_HEAD.test(l))
	const extras: string[] = []
	const grab = (src: string[], from: number) => {
		for (let i = from; i < src.length && extras.length < 80; i++) {
			const l = src[i].replace(/^[*•·\-–]\s*/, '').trim()
			if (!l) continue
			if (STOP_HEAD.test(l) || factOf(l)) break
			if (FEATURE_HEAD.test(l) || /^product features$/i.test(l)) continue
			if (l.length > 400) continue
			extras.push(l)
		}
	}
	const d = (cut >= 0 ? descLines.slice(0, cut) : descLines).filter((l) => !/^product features$/i.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim()
	if (d) info.description = d.slice(0, LIM.description)
	if (cut >= 0) grab(descLines, cut + 1)
	if (!extras.length) {
		const at = lines.findIndex((l) => FEATURE_HEAD.test(l))
		if (at >= 0) grab(lines, at + 1)
	}
	if (extras.length) info.extras = [...new Set(extras)].join('\n').slice(0, LIM.extras)
	// Fakta: «Nøkkel» på én linje og verdien på neste, eller «Nøkkel: verdi»
	for (let i = 0; i < lines.length; i++) {
		const kv = /^([A-Za-z .#]{2,30}):\s*(.+)$/.exec(lines[i])
		const k1 = kv && factOf(kv[1])
		if (k1) setFact(info, k1, kv![2])
		else {
			const k = factOf(lines[i])
			if (k && i + 1 < lines.length && !factOf(lines[i + 1])) setFact(info, k, lines[i + 1])
		}
	}
	const all = [desc, ...lines].join('\n')
	const lim = /limited edition of ([\d,.]+) copies/i.exec(all) ?? /limited[^\n]{0,60}\[([\d,.]+) copies\]/i.exec(all)
	if (lim) info.limited = `Limited Edition of ${lim[1]} copies`
	return info
}

export type Product = { title: string; info: ShopInfo; images: string[]; label?: string; format?: string; edition?: string }

// ---------- blu-ray.com (punkt 384) ----------
// Eieren 2026-12-15: «Bluray.com linken på Mulholland drive ble veldig rotete». Siden er en database, ikke en butikk, og
// har både anmeldelse, brukerkarakterer og menyer, så den leses for seg: undertittelen («DigiPack / 4K Ultra HD + Blu-ray»,
// «Criterion | 2001 | 147 min | Rated R | Nov 16, 2021»), handlingen, faktaboksen (Video, Audio, Subtitles, Discs,
// Packaging, Playback), ekstramaterialet fra anmeldelsen og omslagene (front, back, slip, slipback).
const WORDS: Record<string, number> = { single: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
export function parseBluray(html: string, id: string): Product {
	const lines = pageLines(html)
	const title = meta(html, 'og:title') || lines[0] || ''
	const info: ShopInfo = {}
	// Undertittelen: «<pakning> / <format>», «<studio>», «| <år>», «| <min>», «| Rated X | <dato>» (delt over flere linjer)
	const y = lines.findIndex((l) => /^\|\s*\d{4}$/.test(l))
	let label: string | undefined
	let pack = ''
	if (y > 0) {
		label = lines[y - 1] || undefined
		pack = /\//.test(lines[y - 2] ?? '') ? lines[y - 2] : ''
		const parts: string[] = []
		for (let i = y; i < y + 6 && /^\|/.test(lines[i] ?? ''); i++) parts.push(...lines[i].split('|').map((x) => x.trim()).filter(Boolean))
		const year = parts.find((x) => /^\d{4}$/.test(x))
		if (year) info.years = year
		const cert = parts.find((x) => /^Rated |^Unrated|^Not rated/i.test(x))
		if (cert) info.cert = cert.replace(/^Rated /, '')
		const date = parts.map((x) => isoDate(x)).find(Boolean)
		if (date) info.released = date
	}
	// Faktaboksen: overskrift og linjene under til neste overskrift. «(less)» og duplikater (kort/lang liste) fjernes.
	const HEADS = ['Video', 'Audio', 'Subtitles', 'Discs', 'Packaging', 'Playback', 'Price']
	const start = lines.findIndex((l, i) => l === 'Video' && lines.slice(i, i + 40).includes('Playback'))
	const box: Record<string, string[]> = {}
	if (start >= 0) {
		let cur = ''
		for (const l of lines.slice(start, start + 120)) {
			if (HEADS.includes(l)) {
				if (l === 'Price') break
				cur = l
				box[cur] = []
				continue
			}
			if (/^\(?\s*(less|more)\s*\)?$|^\)$/.test(l)) continue
			const v = l.replace(/\s*\(\s*(less|more)\s*\)?$/, '').trim()
			if (cur && v && !box[cur].includes(v)) box[cur].push(v)
		}
	}
	const specs = ['Video', 'Audio', 'Subtitles'].filter((k) => box[k]?.length).map((k) => `${k === 'Video' ? 'Bilde' : k === 'Audio' ? 'Lyd' : 'Undertekster'}: ${box[k].join('; ')}`)
	if (box.Packaging?.length) specs.push(`Emballasje: ${box.Packaging.join(', ')}`)
	if (specs.length) info.specs = specs.join('\n').slice(0, 2000)
	const discs = box.Discs?.find((d) => /disc set|single disc/i.test(d))
	const n = discs && (/(\d+)-disc/i.exec(discs)?.[1] ?? WORDS[/^(\w+)[- ]disc/i.exec(discs)?.[1]?.toLowerCase() ?? ''])
	if (n) info.discs = String(n)
	if (box.Playback?.length) info.region = box.Playback.map((p) => p.replace(/^(4K|2K) Blu-ray: /, '$1: ').replace(/Region /, '').replace(/\s*\(.*$/, '')).join(', ').slice(0, 20)
	// Handlingen: «Tittel» + «(år)», så blu-ray.com sitt sammendrag av anmeldelsen, så handlingen til «For more about …»
	const head = lines.findIndex((l, i) => /^\(\d{4}\)$/.test(l) && i > 0 && lines[i + 1]?.length > 40)
	if (head >= 0) {
		const end = lines.findIndex((l, i) => i > head && /^(For more about|Director:|Starring:)/.test(l))
		const body = lines.slice(head + 1, end > head ? Math.min(end, head + 8) : head + 3)
		const plot = body.length > 1 ? body.slice(1) : body
		if (plot.join('').length > 40) info.description = plot.join('\n\n').slice(0, LIM.description)
	}
	// Ekstramaterialet fra anmeldelsen: punktene (<li>) i delen «…, Special Features and Extras»
	const sec = /Special Features and Extras<\/h3>([\s\S]*?)(?:<div id="movie_review_overall"|Overall Score and Recommendation)/i.exec(html)?.[1]
	if (sec) {
		const clean = (t: string) =>
			unHtml(t.replace(/<script[\s\S]*?<\/script>|<noscript[\s\S]*?<\/noscript>/gi, '').replace(/\s*\n\s*/g, ' '))
				.split('\n')
				.map((l) => l.replace(/\s+/g, ' ').replace(/\s+([.,;:)])/g, '$1').trim())
				.filter(Boolean)
		// Punktene og plateoverskriftene («4K BLU-RAY DISC», «BLU-RAY DISC») i rekkefølge
		const items = [...sec.matchAll(/<li[^>]*>([\s\S]*?)(?=<li[^>]*>|<\/ul>)|<u>([^<]*\bDIS[CK]\b[^<]*)/gi)].map((m) =>
			m[2] ? [m[2].replace(/\s+/g, ' ').trim().toUpperCase()] : clean(m[1]).map((l) => l.replace(/^\*\s*/, '')),
		)
		const out: string[] = []
		for (const it of items.length ? items : [clean(sec)]) {
			const [first, ...rest] = it
			if (!first) continue
			out.push(rest.length ? first.replace(/\s*-$/, ':') : first, ...rest.map((l) => '  ' + l))
		}
		const cut = out.map((l) => (l.length > 1200 ? l.slice(0, 1197).replace(/\s+\S*$/, '') + ' …' : l))
		if (cut.length) info.extras = cut.join('\n').slice(0, LIM.extras)
	}
	const imgs = ['front', 'back', 'slip', 'slipback']
		.map((k) => `https://images.static-bluray.com/movies/covers/${id}_${k}.jpg`)
		.filter((u) => html.includes(u))
	if (!imgs.length) {
		const og = meta(html, 'og:image')
		if (og) imgs.push(og)
	}
	const fmtTxt = pack.split('/').pop()?.trim() ?? ''
	const format = /4K/i.test(fmtTxt || title) ? (/Blu-ray/i.test(fmtTxt) ? '4K UHD|Blu-ray' : '4K UHD') : /DVD/i.test(fmtTxt) && !/Blu-ray/i.test(fmtTxt) ? 'DVD' : 'Blu-ray'
	const packName = pack.split('/')[0]?.trim()
	const fmtName = format === '4K UHD|Blu-ray' ? '4K UHD + Blu-ray' : format
	return { title, info, images: imgs, label, format, edition: packName ? `${packName} (${fmtName})` : fmtName }
}

async function get(url: string, accept: string) {
	const res = await fetch(url, { headers: { accept, 'user-agent': SHOP_UA }, redirect: 'follow' })
	if (res.status === 403 || res.status === 503) {
		const t = await res.text().catch(() => '')
		if (/just a moment|cf-chl|challenge/i.test(t)) throw new Error('Butikken stopper automatisk henting')
		throw new Error(`HTTP ${res.status}`)
	}
	if (!res.ok) throw new Error(`HTTP ${res.status}`)
	return res
}

const ldProducts = (html: string): any[] => {
	const out: any[] = []
	for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
		try {
			const x = JSON.parse(m[1])
			for (const o of [x, ...(Array.isArray(x) ? x : []), ...(Array.isArray(x?.['@graph']) ? x['@graph'] : [])])
				if (o && /Product/.test(String(o['@type']))) out.push(o)
		} catch {}
	}
	return out
}
const meta = (html: string, prop: string) =>
	decode(
		new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=(?:"([^"]*)"|'([^']*)')`, 'i').exec(html)?.slice(1, 3).find((x) => x != null) ??
			new RegExp(`<meta[^>]+content=(?:"([^"]*)"|'([^']*)')[^>]*(?:property|name)=["']${prop}["']`, 'i').exec(html)?.slice(1, 3).find((x) => x != null) ??
			'',
	)

// THG-butikkene (Arrow) viser bildene gjennom main.thgimages.com/?url=<original>
const unproxy = (src: string) => {
	try {
		const u = new URL(src)
		if (u.hostname === 'main.thgimages.com' && u.searchParams.get('url')) return u.searchParams.get('url')!
	} catch {}
	return src
}

// 88films.co.uk viser butikken fra myshopify.com i en ramme og gir 404 på /products/….json (punkt 575)
const SHOP_VERT: Record<string, string> = { '88films.co.uk': '88-films.myshopify.com' }
export const shopOrigin = (u: URL) => (SHOP_VERT[bare(u.hostname)] ? `https://${SHOP_VERT[bare(u.hostname)]}` : u.origin)

// Hent og les en produktside
export async function fetchProduct(u: URL): Promise<Product> {
	const shop = SHOPIFY_PATH.exec(u.pathname)
	if (shop) {
		const res = await get(`${shopOrigin(u)}/products/${shop[1]}.json`, 'application/json')
		const p = ((await res.json()) as any)?.product
		if (!p) throw new Error('fant ikke produktet')
		const title = String(p.title ?? '')
		const info = parseShop(String(p.body_html ?? ''), title)
		if (!info.extras || !info.years) {
			const more = parsePage(unHtml(String(p.body_html ?? '')).split('\n').map((l) => l.trim()).filter(Boolean))
			for (const [k, v] of Object.entries(more)) if (v && !(info as any)[k] && k !== 'description') (info as any)[k] = v
		}
		const images = (p.images ?? []).map((i: any) => String(i?.src ?? '')).filter(Boolean).map((s: string) => {
			const x = new URL(s.startsWith('//') ? 'https:' + s : s)
			x.searchParams.set('width', '1600')
			return x.toString()
		})
		return { title, info, images, ...(bare(u.hostname) === 'rarewaves.com' ? { label: rarewavesLabel(title, p.tags) } : {}) }
	}
	const html = await (await get(u.toString(), 'text/html')).text()
	const br = bare(u.hostname) === 'blu-ray.com' && /\/(\d+)\/?$/.exec(u.pathname)
	if (br) return parseBluray(html, br[1])
	const ld = ldProducts(html)[0]
	let title = String(ld?.name ?? '') || meta(html, 'og:title').replace(/\s*[|–-]\s*[^|–-]+$/, '')
	let desc = ld?.description ? decode(String(ld.description)) : ''
	const images: string[] = []
	let sku = ''
	// WooCommerce (Eureka): omtale og bilder fra butikkens API
	const slug = /\/(?:movie|product|products|film)\/([a-z0-9-]+)\/?$/i.exec(u.pathname)?.[1]
	if (slug && /\/wp-json\/|wp-content/.test(html)) {
		try {
			const r = await get(`${u.origin}/wp-json/wc/store/v1/products?slug=${encodeURIComponent(slug)}`, 'application/json')
			const w = ((await r.json()) as any[])?.[0]
			if (w) {
				title = decode(String(w.name ?? title))
				if (w.description) desc = unHtml(String(w.description)).trim()
				for (const i of w.images ?? []) if (i?.src) images.push(String(i.src))
				sku = String(w.sku ?? '')
			}
		} catch {}
	}
	const lines = pageLines(html)
	const info = parsePage(lines, desc || meta(html, 'og:description') || meta(html, 'description'))
	// Strekkode fra produktdata i siden
	const bc = /"(?:barcode|gtin13|gtin|ean)"\s*:\s*(?:\[0,\s*)?"(\d{12,14})"/i.exec(decode(html))?.[1] ?? (ld?.gtin13 ? String(ld.gtin13) : '')
	if (bc && !info.barcode) info.barcode = bc
	// Arrow (THG): utgivelsesdatoen ligger i produktdataene som preorderReleaseDate (punkt 389)
	const rel = /preorderReleaseDate&quot;:\[0,&quot;(\d{4}-\d{2}-\d{2})|"preorderReleaseDate":\[0,"(\d{4}-\d{2}-\d{2})/.exec(html)
	if (rel && !info.released) info.released = rel[1] ?? rel[2]
	// Katalognummeret hos Eureka er varenummeret (EKA70640)
	if (sku && !/^\d+$/.test(sku) && !info.catalog) info.catalog = sku.slice(0, 40)
	for (const i of [ld?.image].flat()) if (i) images.push(String(typeof i === 'object' ? i.url ?? '' : i))
	const og = meta(html, 'og:image')
	if (og) images.push(og)
	// Arrow: alle produktbildene ligger som productimg/original/<sku>-<tall>.jpg
	const id = /\/(\d{6,})\/?$/.exec(u.pathname)?.[1]
	if (id) for (const m of html.matchAll(new RegExp(`https://static\\.thcdn\\.com/productimg/original/${id}-\\d+\\.(?:jpg|png|webp)`, 'g'))) images.push(m[0])
	const uniq = [...new Set(images.map(unproxy).filter((s) => /^https:\/\//.test(s)))]
	if (!title && !info.description) throw new Error('fant ingen produktopplysninger på siden')
	return { title: title.trim(), info, images: uniq }
}

// Forslag til format og utgavenavn ut fra produktnavnet
export function guessEdition(title: string, boxset: boolean): { format: string; edition: string } {
	const t = title.toLowerCase()
	const uhd = /\b(4k|uhd)\b/.test(t)
	const bd = /blu-?ray|\bbd\b/.test(t)
	const format = uhd ? (bd || /\+/.test(t) ? '4K UHD|Blu-ray' : '4K UHD') : /\bdvd\b/.test(t) && !bd ? 'DVD' : 'Blu-ray'
	if (boxset) return { format, edition: title.replace(/\s*\((limited edition|le)\)/i, '').trim() || title }
	const kind = /limited|\(le\)/.test(t) ? 'Limited Edition' : /special/.test(t) ? 'Special Edition' : /collector/.test(t) ? "Collector's Edition" : /standard/.test(t) ? 'Standard Edition' : ''
	const fmt = format === '4K UHD|Blu-ray' ? '4K UHD + Blu-ray' : format
	return { format, edition: kind ? `${kind} (${fmt})` : fmt }
}

// ---------- Rarewaves som supplement (punkt 450) ----------
// Eieren 2026-12-28: «Jeg vil ikke at rarewaves skal sjekkes før bluray.com, men være et supplement». Rarewaves er en
// britisk Shopify-butikk der produktnavnet i lenken begynner med strekkoden (/products/0715515286619-seven-samurai-3pc).
// Søket gir dermed et sikkert treff på strekkode; tittelsøk brukes ikke (for mange utgaver med samme navn).
const RAREWAVES = 'https://www.rarewaves.com'
const utenNuller = (s: string) => s.replace(/\D/g, '').replace(/^0+/, '')
export async function rarewavesLenke(barcode: string | null): Promise<URL | null> {
	const ean = utenNuller(barcode ?? '')
	if (ean.length < 8) return null
	const q = new URLSearchParams({ q: ean, 'resources[type]': 'product', 'resources[limit]': '5' })
	const d = (await (await get(`${RAREWAVES}/search/suggest.json?${q}`, 'application/json')).json()) as any
	for (const p of d?.resources?.results?.products ?? []) {
		const handle = new URL(String(p?.url ?? ''), RAREWAVES).pathname.split('/').pop() ?? ''
		if (/^[a-z0-9-]+$/i.test(handle) && utenNuller(handle.split('-')[0]) === ean) return new URL(`${RAREWAVES}/products/${handle}`)
	}
	return null
}
