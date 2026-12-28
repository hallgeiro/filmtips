// Labelens egen nettside går foran blu-ray.com (punkt 443, eieren 2026-12-27: Radiance-siden «er bedre når det gjelder
// omtale og andre opplysninger og skal brukes på alle radiance set», «og extras», «Powerhouse films / indicator har også en
// bra nettside», «Dette gjelder ikke bare box set men alle utgaver fra de lablene», «Også eureka / masters of cinema og
// arrow om det går an»).
//
// Før nattButikk ser nattjobben etter utgaver med en label i LABEL_BUTIKKER som ikke er hentet ennå (description er tom) og
// ikke har lenke til labelens egen butikk. Den finner produktet i butikken og legger lenken i merknaden («Radiance: https://…»).
// En lenke til blu-ray.com blir stående som utfylling («Blu-ray.com: …», punkt 445). Da henter nattButikk omtale, ekstramateriale og bilder fra labelen samme natt.
// Bare sikre treff: navnet må stemme, i box set må minst halvparten av filmene stå i produktteksten (der butikken gir
// teksten), og det må være én tittel (LE og vanlig utgave regnes som én; 4K eller Blu-ray velges etter utgavens format).
// Usikre utgaver beholder lenken de har. Flere labels: legg til en linje i LABEL_BUTIKKER.
import type { Bindings } from './typer'
import { SHOP_UA, unHtml } from './butikk'

type Type = 'shopify' | 'woo' | 'arrow'
export const LABEL_BUTIKKER: { navn: string; sql: string[]; origin: string; type: Type }[] = [
	{ navn: 'Radiance', sql: ['Radiance%'], origin: 'https://www.radiancefilms.co.uk', type: 'shopify' },
	{ navn: 'Indicator', sql: ['Powerhouse%', 'Power House%', 'Indicator%'], origin: 'https://www.powerhousefilms.co.uk', type: 'shopify' },
	{ navn: 'Eureka', sql: ['Eureka%', 'Masters of Cinema%'], origin: 'https://eurekavideo.co.uk', type: 'woo' },
	{ navn: 'Arrow', sql: ['Arrow%'], origin: 'https://www.arrowfilms.com', type: 'arrow' },
]
export type Produkt = { title: string; url: string; tekst?: string | null }

const norm = (s: string) =>
	s
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/<[^>]+>/g, ' ')
		.replace(/\[[^\]]*\]/g, ' ')
		.replace(/[^a-z0-9]+/g, ' ')
		.replace(/\b(?:the|uhd|ultra hd|bd|4k|blu ray|dvd|limited edition|standard edition|special edition|box set|le|se|and)\b/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()

// Navnet foran «:», « - » eller «(» («Underworld Chronicles: Three Yakuza Fables …» → «underworld chronicles»)
const hoved = (s: string) => norm(s.split(/:|\s[-–]\s|\(/)[0])
const er4k = (s: string) => /4k|uhd/i.test(s)
const erLe = (p: Produkt) => /limited|[-\s(]le\b|-le\/?$/i.test(`${p.title} ${p.url}`)

// Adressen til et sikkert treff, eller null. format: utgavens format («4K UHD|Blu-ray», «Blu-ray» …)
export function labelTreff(navn: string, filmer: string[], produkter: Produkt[], format = ''): string | null {
	const n = norm(navn)
	const nh = hoved(navn)
	if (!n) return null
	const treff = produkter.filter((p) => {
		const t = norm(p.title)
		const th = hoved(p.title)
		const navnOk = t === n || th === n || t === nh || (th === nh && nh.split(' ').length >= 2)
		// «Stockholm After Dark» for «Stockholm After Dark Swedish Noir»: bare når filmene kan sjekkes
		const starten = filmer.length > 1 && p.tekst != null && t.split(' ').length >= 2 && n.startsWith(`${t} `)
		if (!navnOk && !starten) return false
		if (!filmer.length || p.tekst == null) return true
		const tekst = ` ${norm(`${p.title} ${p.tekst}`)} `
		const funnet = filmer.filter((f) => norm(f) && tekst.includes(` ${norm(f)} `)).length
		return funnet * 2 >= filmer.length
	})
	if (new Set(treff.map((p) => norm(p.title))).size !== 1) return null
	// 4K eller Blu-ray etter formatet, så LE eller vanlig etter navnet
	const vil4k = er4k(format)
	const iFormat = treff.filter((p) => er4k(`${p.title} ${p.url}`) === vil4k)
	// Den britiske utgaven før den amerikanske («[US]»)
	const valg = (iFormat.length ? iFormat : treff).sort((a, b) => Number(/\[us\]|-us\/?$/i.test(`${a.title} ${a.url}`)) - Number(/\[us\]|-us\/?$/i.test(`${b.title} ${b.url}`)))
	const vilLe = /\b(le|limited)\b/i.test(navn)
	return (valg.find((p) => erLe(p) === vilLe) ?? valg[0]).url
}

const hent = async (url: string) => {
	const res = await fetch(url, { headers: { accept: 'application/json, text/html', 'user-agent': SHOP_UA }, redirect: 'follow' })
	if (!res.ok) throw new Error(`${new URL(url).hostname} svarte ${res.status}`)
	return res
}

// Hele produktlisten (Shopify og WooCommerce), én gang per natt
async function alle(origin: string, type: Type): Promise<Produkt[]> {
	const ut: Produkt[] = []
	for (let side = 1; side <= 10; side++) {
		if (type === 'shopify') {
			const liste = (((await (await hent(`${origin}/products.json?limit=250&page=${side}`)).json()) as any)?.products ?? []) as any[]
			ut.push(...liste.map((p) => ({ title: String(p.title ?? ''), url: `${origin}/products/${p.handle}`, tekst: unHtml(String(p.body_html ?? '')) })))
			if (liste.length < 250) break
		} else {
			const liste = ((await (await hent(`${origin}/wp-json/wc/store/v1/products?per_page=100&page=${side}`)).json()) ?? []) as any[]
			ut.push(...liste.map((p) => ({ title: unHtml(String(p.name ?? '')), url: String(p.permalink ?? ''), tekst: unHtml(`${p.description ?? ''} ${p.short_description ?? ''}`) })))
			if (liste.length < 100) break
		}
	}
	return ut.filter((p) => p.title && p.url.startsWith('https://'))
}

// Arrow (THG) har ingen åpen produktliste: søk på navnet og les produktene fra søkesiden
export function arrowSok(html: string, origin = 'https://www.arrowfilms.com'): Produkt[] {
	const s = html.replace(/&quot;/g, '"').replace(/&amp;/g, '&')
	const ut = new Map<string, Produkt>()
	for (const m of s.matchAll(/"url":\[0,"(\/p\/[a-z0-9-]+\/[a-z0-9-]+\/\d+\/)"\],"title":\[0,"([^"]+)"\]/g)) if (!ut.has(m[1])) ut.set(m[1], { title: m[2], url: origin + m[1], tekst: null })
	return [...ut.values()]
}

type Rad = { id: number; edition: string; title: string; format: string; note: string | null; filmer: string }

export async function labelLenker(env: Bindings, maksSok = 30, pauseMs = 1000): Promise<Record<string, { lagt: number; usikre: number }>> {
	const ut: Record<string, { lagt: number; usikre: number }> = {}
	for (const b of LABEL_BUTIKKER) {
		const host = new URL(b.origin).hostname.replace(/^www\./, '')
		const { results } = await env.DB.prepare(
			`SELECT e.id, COALESCE(e.edition, '') AS edition, l.title, e.format, e.note,
			        (SELECT json_group_array(fl.title) FROM edition_films f JOIN library fl ON fl.id = f.library_id WHERE f.edition_id = e.id) AS filmer
			 FROM library_editions e JOIN library l ON l.id = e.library_id
			 WHERE (${b.sql.map(() => 'e.label LIKE ?').join(' OR ')}) AND e.description IS NULL
			   AND (e.note IS NULL OR e.note NOT LIKE ?)
			   AND (e.note IS NULL OR e.note NOT LIKE '%https://%' OR e.note LIKE '%blu-ray.com%')
			 ORDER BY e.id`,
		)
			.bind(...b.sql, `%${host}%`)
			.all<Rad>()
		if (!results.length) continue
		let liste: Produkt[] = []
		try {
			if (b.type !== 'arrow') liste = await alle(b.origin, b.type)
		} catch (err) {
			console.error('Labelbutikk', b.navn, err)
			continue
		}
		let lagt = 0
		let prøvd = 0
		for (const r of results) {
			const filmer = (JSON.parse(r.filmer || '[]') as (string | null)[]).filter(Boolean) as string[]
			// Box set: navnet på box setet og filmene i det. Vanlig utgave: filmens tittel.
			const navn = filmer.length ? r.edition : r.title
			let kilde = liste
			if (b.type === 'arrow') {
				if (prøvd++ >= maksSok) break
				if (prøvd > 1 && pauseMs) await new Promise((r) => setTimeout(r, pauseMs))
				try {
					kilde = arrowSok(await (await hent(`${b.origin}/search/?q=${encodeURIComponent(hoved(navn) || navn)}`)).text(), b.origin)
				} catch {
					continue
				}
			}
			const url = labelTreff(navn, filmer, kilde, r.format)
			if (!url) continue
			const lenke = `${b.navn}: ${url}`
			// blu-ray.com blir utfylling (punkt 445): lenken står igjen som «Blu-ray.com: …» og fyller inn det labelen mangler
			const resten = (r.note ?? '')
				.split('\n')
				.filter((l: string) => l.trim())
				.map((l: string) => (/blu-ray\.com/i.test(l) ? l.replace(/^\s*kilde:\s*/i, 'Blu-ray.com: ') : l))
				.join('\n')
			await env.DB.prepare(`UPDATE library_editions SET note = ? WHERE id = ?`)
				.bind(resten ? `${resten}\n${lenke}` : lenke, r.id)
				.run()
			lagt++
		}
		ut[b.navn] = { lagt, usikre: results.length - lagt }
	}
	return ut
}
