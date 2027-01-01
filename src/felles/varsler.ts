// Varsel om nytt (punkt 421): nye utgaver av filmer på «Vil se» og kjøpeønsker, og nye filmer fra personer man følger.
// Alt som skal si fra til en bruker, går gjennom `lagVarsler` og blir én rad i `notices`. Tabellen er hendelseslisten
// som også varsler på telefonen (push) skal bruke: én rad = én hendelse for én bruker, med `created_at` og `read_at`.
//
// Nattjobben (cron VARSEL_CRON, se wrangler.jsonc og src/index.ts):
//  1. Leser de nyeste utgivelsene fra kildene i KILDER (Blu-ray.com, Eureka, Shopify-butikkene). Hver vare som ikke er
//     sett før (`release_seen`), sammenlignes med tittel og år på alle filmer på «Vil se» og i kjøpeønskene.
//  2. Slår opp filmene til hver person noen følger (`follows`) hos TMDB. En film som ikke er sett før for personen, og som
//     ikke har kommet ut ennå (eller kom ut siste 60 dager), blir et varsel til alle som følger personen.
import { EDITION_RE, norm } from './matching'
import { SHOP_UA, unHtml } from './butikk'
import { peopleInRole, shownTitle, tmdb, asRole, type Role } from './tmdb'
import type { Bindings, Ctx } from './typer'
import { pushNyeVarsler, sisteVarselId } from './push'
import { hentStrekkoder, oppdaterKatalog } from './labelkatalog'
import { sendteSesonger } from './sesonger'

export const VARSEL_CRON = '29 6 * * *' // 07.29 norsk vintertid; må være lik den fjerde cron-linjen i wrangler.jsonc

export type Kind = 'edition' | 'film' | 'sesong' | 'kopi' // kopi: sikkerhetskopien trenger tilsyn (kopivakt.ts)
export type NyttVarsel = {
	username: string
	kind: Kind
	key: string // unik per bruker: samme hendelse gir aldri to varsler
	media_type?: 'movie' | 'tv'
	tmdb_id?: number | null
	title: string
	year?: number | null
	poster_path?: string | null
	detail?: string | null
	url?: string | null
}

// Lagrer varslene. Et varsel brukeren alt har fått (samme key), hoppes over. Gir antallet nye.
export async function lagVarsler(db: D1Database, rader: NyttVarsel[]): Promise<number> {
	let n = 0
	for (let i = 0; i < rader.length; i += 50) {
		const res = await db.batch(
			rader.slice(i, i + 50).map((v) =>
				db
					.prepare(
						`INSERT OR IGNORE INTO notices (username, kind, key, media_type, tmdb_id, title, year, poster_path, detail, url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
					)
					.bind(v.username, v.kind, v.key.slice(0, 300), v.media_type ?? 'movie', v.tmdb_id ?? null, v.title.slice(0, 300), v.year ?? null, v.poster_path ?? null, v.detail?.slice(0, 300) ?? null, v.url?.slice(0, 500) ?? null),
			),
		)
		n += res.reduce((s, r) => s + (r.meta.changes ?? 0), 0)
	}
	return n
}

// ---------- Nye utgaver ----------

export type Vare = { key: string; title: string; year: number | null; format: string | null; label: string | null; date: string | null; url: string }

// Format ut fra varenavnet
export function formatAv(s: string): string | null {
	if (/\b(4k|uhd)\b/i.test(s)) return '4K UHD'
	if (/blu-?ray/i.test(s)) return 'Blu-ray'
	if (/\bdvd\b/i.test(s)) return 'DVD'
	return null
}

const PAREN_UTGAVE = /\s*[([][^)\]]*\b(?:blu-?ray|4k|uhd|dvd|limited|edition|standard|collector'?s?|steelbook|special|box ?set|remaster(?:ed)?|restored|criterion)\b[^)\]]*[)\]]/gi
const SLUTT_FORMAT = /\s*[-–:|]?\s*(?:(?:4k(?:\s+ultra\s+hd)?|uhd|blu-?ray|dvd|3d|steelbook|limited edition|standard edition|\+|and|&)\s*)+$/i

// Filmtittelen i et varenavn: «The Gentlemen 4K (Blu-ray)» → «The Gentlemen», «Scarlet Street (4K UHD and Blu-ray)» → «Scarlet Street»
export function filmtittel(navn: string): string {
	let t = unHtml(navn).replace(/\bthe criterion collection\b|\bcriterion collection\b/gi, '').replace(PAREN_UTGAVE, ' ').replace(/\s+/g, ' ').trim()
	for (let i = 0; i < 3; i++) t = t.replace(SLUTT_FORMAT, '').replace(EDITION_RE, '').trim()
	return t.replace(/[\s:–-]+$/, '').trim()
}

// Nøkkelen titler sammenlignes på: uten aksenter, tegnsetting og innledende «The»/«A»
export const tittelNokkel = (s: string) => norm(s).replace(/^(?:the|a|an) /, '')

// Blu-ray.com «New Releases» (RSS, de 40 nyeste): «Studio | 2019 | 113 mins | Rated R | Dec 22, 2026» først i omtalen
export function lesBlurayRss(xml: string): Vare[] {
	const ut: Vare[] = []
	for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
		const felt = (k: string) => unHtml(new RegExp(`<${k}>([\\s\\S]*?)</${k}>`).exec(m[1])?.[1] ?? '').trim()
		const navn = felt('title')
		const url = felt('link')
		if (!navn || !/^https:\/\/www\.blu-ray\.com\//.test(url)) continue
		const fakta = unHtml(felt('description')).split('\n')[0].split('|').map((s) => s.trim())
		const år = fakta.find((s) => /^(18|19|20)\d\d$/.test(s))
		const dato = fakta.find((s) => /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(s))
		ut.push({
			key: url.match(/\/(\d+)\/?$/)?.[1] ?? url,
			title: filmtittel(navn.replace(/\s*\((?:blu-ray|dvd|4k[^)]*)\)\s*$/i, '')),
			year: år ? Number(år) : null,
			format: formatAv(navn),
			label: fakta[0] && !/^\d/.test(fakta[0]) ? fakta[0] : null,
			date: dato ? new Date(dato + ' UTC').toISOString().slice(0, 10) : null,
			url,
		})
	}
	return ut
}

// Shopify-butikker: /products.json gir varene som JSON (de nyeste først med sort_by=created-descending)
export function lesShopify(data: any, base: string, label: string): Vare[] {
	return ((data?.products ?? []) as any[])
		.filter((p) => p?.handle && p?.title)
		.map((p) => ({
			key: String(p.handle),
			title: filmtittel(String(p.title)),
			year: null,
			format: formatAv(`${p.title} ${p.product_type ?? ''} ${(p.tags ?? []).join(' ')}`),
			label,
			date: String(p.published_at ?? p.created_at ?? '').slice(0, 10) || null,
			url: `${base}/products/${p.handle}`,
		}))
}

// WooCommerce (Eureka): /wp-json/wc/store/v1/products, nyeste først
export function lesWoo(data: any, label: string): Vare[] {
	return ((Array.isArray(data) ? data : []) as any[])
		.filter((p) => p?.slug && p?.name && typeof p.permalink === 'string' && p.permalink.startsWith('https://'))
		.map((p) => ({ key: String(p.slug), title: filmtittel(String(p.name)), year: null, format: formatAv(String(p.name)), label, date: null, url: p.permalink }))
}

type Kilde = { id: string; navn: string; url: string; les: (body: string) => Vare[]; grunnlinje: boolean }
const json = (s: string) => {
	try {
		return JSON.parse(s)
	} catch {
		return null
	}
}
const shopify = (id: string, host: string, label: string): Kilde => ({
	id,
	navn: label,
	url: `https://${host}/collections/all/products.json?limit=60&sort_by=created-descending`,
	les: (b) => lesShopify(json(b), `https://${host}`, label),
	grunnlinje: true,
})
// Kildene som sjekkes. `grunnlinje`: første gang en kilde leses, lagres varene som sett uten varsel (en butikk viser
// mange gamle varer). Blu-ray.com viser bare ukens utgivelser, så der varsles det med en gang.
export const KILDER: Kilde[] = [
	{ id: 'bluray', navn: 'Blu-ray.com', url: 'https://www.blu-ray.com/rss/newreleasesfeed.xml', les: lesBlurayRss, grunnlinje: false },
	{ id: 'eureka', navn: 'Eureka', url: 'https://www.eurekavideo.co.uk/wp-json/wc/store/v1/products?per_page=50&orderby=date&order=desc', les: (b) => lesWoo(json(b), 'Eureka'), grunnlinje: true },
	shopify('radiance', 'www.radiancefilms.co.uk', 'Radiance Films'),
	// 88films.co.uk er bare en ramme rundt butikken på myshopify.com og gir 404 på JSON (punkt 575; som labelkatalogen)
	shopify('88films', '88-films.myshopify.com', '88 Films'),
	shopify('vinegar', 'vinegarsyndrome.com', 'Vinegar Syndrome'),
	shopify('severin', 'severinfilms.com', 'Severin Films'),
	shopify('secondsight', 'secondsightfilms.co.uk', 'Second Sight'),
]

export type Onske = { kilde: 'watch' | 'buy'; username: string; tmdb_id: number; media_type: 'movie' | 'tv'; title: string; en: string | null; year: number | null; poster_path: string | null; want_format: string | null }

// Alle filmer på «Vil se» og i kjøpeønskene, med engelsk tittel når den er lagret
export async function onsker(db: D1Database): Promise<Onske[]> {
	const { results } = await db
		.prepare(
			`SELECT 'watch' AS kilde, w.username, w.tmdb_id, w.media_type, w.title, CAST(w.year AS INTEGER) AS year, w.poster_path, NULL AS want_format,
			        (SELECT t.title FROM title_en t WHERE t.kind = w.media_type AND t.tmdb_id = w.tmdb_id) AS en
			 FROM watchlist w WHERE w.media_type = 'movie'
			 UNION ALL
			 SELECT 'buy', b.owner, b.tmdb_id, b.media_type, b.title, b.year, b.poster_path, b.format,
			        (SELECT t.title FROM title_en t WHERE t.kind = b.media_type AND t.tmdb_id = b.tmdb_id)
			 FROM buy_wishes b WHERE b.media_type = 'movie'`,
		)
		.all<Onske>()
	return results
}

// Varsler for nye varer: tittelen må være lik, og året innenfor ett år når begge har år. Uten år hos butikken kreves
// en tittel på minst seks tegn, så korte titler («Hope», «Heat») ikke treffer en annen film med samme navn.
export function treff(varer: (Vare & { kilde: string })[], liste: Onske[]): NyttVarsel[] {
	const etterTittel = new Map<string, Onske[]>()
	for (const o of liste)
		for (const t of new Set([o.title, o.en].filter(Boolean).map((s) => tittelNokkel(s!)))) {
			if (!t) continue
			etterTittel.set(t, [...(etterTittel.get(t) ?? []), o])
		}
	const ut = new Map<string, NyttVarsel>()
	for (const v of varer) {
		const k = tittelNokkel(v.title)
		if (!k || (!v.year && k.replace(/ /g, '').length < 6)) continue
		for (const o of etterTittel.get(k) ?? []) {
			if (v.year && o.year && Math.abs(v.year - o.year) > 1) continue
			const key = `edition:${v.kilde}:${v.key}:${o.tmdb_id}`
			const fra = ut.get(`${o.username}|${key}`)
			const grunn = o.kilde === 'buy' ? `kjøpeønske${o.want_format ? ` (${o.want_format})` : ''}` : 'på Vil se'
			if (fra) {
				if (o.kilde === 'buy') fra.detail = fra.detail!.replace(/på Vil se$/, grunn)
				continue
			}
			const dato = v.date ? ` · ${v.date.split('-').reverse().join('.')}` : ''
			ut.set(`${o.username}|${key}`, {
				username: o.username,
				kind: 'edition',
				key,
				media_type: 'movie',
				tmdb_id: o.tmdb_id,
				title: o.title,
				year: o.year,
				poster_path: o.poster_path,
				detail: `${[v.format, v.label].filter(Boolean).join(' fra ') || 'Ny utgave'}${dato} · ${grunn}`,
				url: v.url,
			})
		}
	}
	return [...ut.values()]
}

/** Svar som betyr at butikken sperrer automatiske oppslag (ikke en feil hos oss). */
export const SPERRET = [401, 403, 429]
/** «Vinegar Syndrome (HTTP 401)» for kildene som svarte `sperret: …`. */
export function sperrede(svar: Record<string, string> | { feil: string } | undefined, kilder: { id: string; navn: string }[]): string[] {
	if (!svar || 'feil' in svar) return []
	return Object.entries(svar)
		.filter(([, v]) => typeof v === 'string' && v.startsWith('sperret:'))
		.map(([id, v]) => `${kilder.find((k) => k.id === id)?.navn ?? id} (${v.replace(/^sperret:\s*/, '')})`)
}

// Henter kildene og lager varsler for nye varer. Gir antall varer lest og varsler laget per kilde.
export async function sjekkUtgaver(env: Bindings, kilder = KILDER, hent: typeof fetch = fetch): Promise<Record<string, string>> {
	const svar: Record<string, string> = {}
	let liste: Onske[] | null = null
	for (const k of kilder) {
		try {
			const res = await hent(k.url, { headers: { 'user-agent': SHOP_UA, accept: 'application/json, application/xml, text/xml' } })
			// En butikk som sperrer automatiske oppslag (Vinegar Syndrome svarte 401 fra 2027-01-01), er ikke en feil i appen:
			// den står som «sperret» i nattrapporten uten rød linje, og nye utgaver derfra kommer fortsatt via Blu-ray.com (punkt 604)
			if (SPERRET.includes(res.status)) {
				svar[k.id] = `sperret: HTTP ${res.status}`
				continue
			}
			if (!res.ok) throw new Error(`HTTP ${res.status}`)
			const varer = k.les(await res.text())
			if (!varer.length) {
				svar[k.id] = '0 varer'
				continue
			}
			const kjent = new Set<string>()
			const keys = varer.map((v) => v.key)
			for (let i = 0; i < keys.length; i += 90) {
				const del = keys.slice(i, i + 90)
				const { results } = await env.DB.prepare(`SELECT key FROM release_seen WHERE source = ? AND key IN (${del.map(() => '?').join(',')})`)
					.bind(k.id, ...del)
					.all<{ key: string }>()
				for (const r of results) kjent.add(r.key)
			}
			const forste = k.grunnlinje && !(await env.DB.prepare(`SELECT 1 FROM release_seen WHERE source = ? LIMIT 1`).bind(k.id).first())
			const nye = varer.filter((v) => !kjent.has(v.key))
			let n = 0
			if (nye.length && !forste) {
				liste ??= await onsker(env.DB)
				n = await lagVarsler(env.DB, treff(nye.map((v) => ({ ...v, kilde: k.id })), liste))
			}
			for (let i = 0; i < nye.length; i += 50)
				await env.DB.batch(nye.slice(i, i + 50).map((v) => env.DB.prepare(`INSERT OR IGNORE INTO release_seen (source, key) VALUES (?, ?)`).bind(k.id, v.key)))
			svar[k.id] = `${varer.length} varer, ${nye.length} nye${forste ? ' (første gang: bare lagret)' : ''}, ${n} varsler`
		} catch (e) {
			svar[k.id] = `feil: ${(e as Error).message}`
		}
	}
	return svar
}

// ---------- Personer man følger ----------

const envCtx = (env: Bindings) => ({ env }) as unknown as Ctx
const DAG = 86400_000

export type PersonFilm = { id: number; title: string; year: number | null; date: string | null; poster_path: string | null }

// Filmene til en person i rollen, fra TMDB
export async function personFilmer(env: Bindings, personId: number, role: Role): Promise<PersonFilm[]> {
	const cr = await tmdb(envCtx(env), `/person/${personId}/movie_credits`, { language: 'en-US' }, 43200)
	const sett = new Map<number, PersonFilm>()
	for (const f of peopleInRole(cr, role))
		if (f?.id && !sett.has(f.id)) {
			const date = /^\d{4}-\d\d-\d\d$/.test(f.release_date ?? '') ? f.release_date : null
			sett.set(f.id, { id: f.id, title: shownTitle(f, 'movie'), year: date ? Number(date.slice(0, 4)) : null, date, poster_path: f.poster_path ?? null })
		}
	return [...sett.values()]
}

// Kommende: uten dato eller med dato fra `dager` siden og framover
export const kommer = (f: PersonFilm, now: number, dager: number) => !f.date || Date.parse(f.date) >= now - dager * DAG

const ROLLE_NAVN: Record<Role, string> = { director: 'regi', actor: 'med', writer: 'manus', photo: 'foto' }

function filmVarsel(username: string, person: string, role: Role, f: PersonFilm): NyttVarsel {
	return {
		username,
		kind: 'film',
		key: `film:${f.id}`,
		tmdb_id: f.id,
		title: f.title,
		year: f.year,
		poster_path: f.poster_path,
		detail: `Ny film (${ROLLE_NAVN[role]}: ${person})${f.date ? ` · ${f.date.split('-').reverse().join('.')}` : ' · dato ikke satt'}`,
		url: null,
	}
}

// Når noen begynner å følge en person: filmene personen alt har, lagres som sett, og de som har dato fram i tid blir varsler med en gang
export async function forsteSjekk(env: Bindings, username: string, personId: number, name: string, role: Role, now = Date.now()): Promise<number> {
	const filmer = await personFilmer(env, personId, role)
	const kilde = `person:${personId}:${role}`
	for (let i = 0; i < filmer.length; i += 50)
		await env.DB.batch(filmer.slice(i, i + 50).map((f) => env.DB.prepare(`INSERT OR IGNORE INTO release_seen (source, key) VALUES (?, ?)`).bind(kilde, String(f.id))))
	return lagVarsler(env.DB, filmer.filter((f) => f.date && Date.parse(f.date) >= now).map((f) => filmVarsel(username, name, role, f)))
}

// Nattjobben: personene som er sjekket lengst siden først, høyst `maks` per natt
export async function sjekkPersoner(env: Bindings, maks = 150, now = Date.now()): Promise<{ personer: number; varsler: number; feil: number }> {
	const { results } = await env.DB.prepare(
		`SELECT person_id, role, MIN(name) AS name, group_concat(username, '|') AS users, MIN(COALESCE(checked_at, '')) AS c
		 FROM follows GROUP BY person_id, role ORDER BY c LIMIT ?`,
	)
		.bind(maks)
		.all<{ person_id: number; role: string; name: string; users: string }>()
	let varsler = 0
	let feil = 0
	for (const p of results) {
		const role = asRole(p.role)
		const kilde = `person:${p.person_id}:${role}`
		try {
			const filmer = await personFilmer(env, p.person_id, role)
			const kjent = new Set((await env.DB.prepare(`SELECT key FROM release_seen WHERE source = ?`).bind(kilde).all<{ key: string }>()).results.map((r) => r.key))
			const nye = filmer.filter((f) => !kjent.has(String(f.id)))
			const varsle = kjent.size ? nye.filter((f) => kommer(f, now, 60)) : nye.filter((f) => f.date && Date.parse(f.date) >= now)
			varsler += await lagVarsler(env.DB, varsle.flatMap((f) => p.users.split('|').map((u) => filmVarsel(u, p.name, role, f))))
			const skriv = nye.map((f) => env.DB.prepare(`INSERT OR IGNORE INTO release_seen (source, key) VALUES (?, ?)`).bind(kilde, String(f.id)))
			skriv.push(env.DB.prepare(`UPDATE follows SET checked_at = datetime('now') WHERE person_id = ? AND role = ?`).bind(p.person_id, role))
			for (let i = 0; i < skriv.length; i += 50) await env.DB.batch(skriv.slice(i, i + 50))
		} catch (e) {
			feil++
			console.error('Varsel: person', p.person_id, (e as Error).message)
		}
	}
	return { personer: results.length, varsler, feil }
}

// ---------- Nye sesonger (punkt 490) ----------
// Hver natt: alle TV-serier i bibliotekene slås opp hos TMDB (svaret hurtigbufres ett døgn). Sesongene som er sendt,
// huskes i `release_seen` (kilde `sesong:<tmdb-id>`). Første gang en serie sjekkes, lagres sesongene uten varsel. En sesong
// som ikke er sett før, og som hadde premiere de siste 60 dagene, blir et varsel til hver som har serien i biblioteket.
export async function sjekkSesonger(env: Bindings, maks = 400, idag = new Date().toISOString().slice(0, 10)): Promise<{ serier: number; varsler: number; feil: number }> {
	const { results } = await env.DB.prepare(
		`SELECT tmdb_id, group_concat(DISTINCT owner) AS eiere, MIN(COALESCE(tmdb_title, title)) AS tittel, MIN(year) AS year, MAX(poster_path) AS poster_path
		 FROM library WHERE media_type = 'tv' AND tmdb_id IS NOT NULL GROUP BY tmdb_id ORDER BY tmdb_id LIMIT ?`,
	)
		.bind(maks)
		.all<{ tmdb_id: number; eiere: string; tittel: string; year: number | null; poster_path: string | null }>()
	const grense = new Date(Date.parse(idag) - 60 * DAG).toISOString().slice(0, 10)
	let varsler = 0
	let feil = 0
	for (const r of results) {
		const kilde = `sesong:${r.tmdb_id}`
		try {
			const d = await tmdb(envCtx(env), `/tv/${r.tmdb_id}`, {}, 86400)
			const s = sendteSesonger(d, idag)
			const sendte = ((d?.seasons ?? []) as any[]).filter((x) => Number(x?.season_number) > 0 && Number(x.season_number) <= s.utgitt)
			const kjent = new Set((await env.DB.prepare(`SELECT key FROM release_seen WHERE source = ?`).bind(kilde).all<{ key: string }>()).results.map((k) => k.key))
			const nye = sendte.filter((x) => !kjent.has(String(x.season_number)))
			if (kjent.size) {
				const varsle = nye.filter((x) => String(x.air_date || '') >= grense)
				varsler += await lagVarsler(
					env.DB,
					varsle.flatMap((x) =>
						r.eiere.split(',').map((u) => ({
							username: u,
							kind: 'sesong' as const,
							key: `sesong:${r.tmdb_id}:${x.season_number}`,
							media_type: 'tv' as const,
							tmdb_id: r.tmdb_id,
							title: String(d?.name || r.tittel),
							year: r.year,
							poster_path: d?.poster_path ?? r.poster_path,
							detail: `Sesong ${x.season_number} hadde premiere på TV ${String(x.air_date).split('-').reverse().join('.')}`,
						})),
					),
				)
			}
			const skriv = nye.map((x) => env.DB.prepare(`INSERT OR IGNORE INTO release_seen (source, key) VALUES (?, ?)`).bind(kilde, String(x.season_number)))
			for (let i = 0; i < skriv.length; i += 50) await env.DB.batch(skriv.slice(i, i + 50))
		} catch (e) {
			feil++
			console.error('Varsel: sesong', r.tmdb_id, (e as Error).message)
		}
	}
	return { serier: results.length, varsler, feil }
}

export async function nattligeVarsler(env: Bindings) {
	const før = await sisteVarselId(env.DB)
	const utgaver = await sjekkUtgaver(env)
	const personer = await sjekkPersoner(env)
	const sesonger = await sjekkSesonger(env).catch((e) => ({ feil: (e as Error).message }))
	// Labelkatalogen (punkt 423): hver kilde leses på nytt når den er en uke gammel
	const katalog = await oppdaterKatalog(env).catch((e) => ({ feil: (e as Error).message }))
	// Strekkodene i labelkatalogen (punkt 467): 200 nye varer per butikk hver natt (høyst 2 000 kall av 10 000 tillatte)
	const strekkoder = await hentStrekkoder(env).catch((e) => ({ feil: (e as Error).message }))
	// Varsler på telefonen (punkt 422): ett per bruker for det som kom i natt
	const push = await pushNyeVarsler(env, før).catch((e) => (console.error('Push', (e as Error).message), 0))
	// Leste varsler eldre enn et år ryddes bort
	await env.DB.prepare(`DELETE FROM notices WHERE read_at IS NOT NULL AND created_at < datetime('now', '-365 days')`).run()
	console.log('Varsler', JSON.stringify({ utgaver, personer, sesonger, push, katalog, strekkoder }))
	return { utgaver, personer, sesonger, push, katalog, strekkoder }
}
