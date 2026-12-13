import { type Next } from 'hono'
import { shownTitle, tmdb } from './tmdb'
import type { Ctx } from './typer'

// ---------- Engelske titler ----------
// TMDB gir originaltittelen (f.eks. kinesiske tegn) når en film mangler tittel på språket man spør på.
// `englishTitle` finner en engelsk tittel: først en-US, så oversettelser, så alternative titler.
export const NON_LATIN = /[^\u0000-\u024F\u2000-\u206F]/
export const titleCache = new Map<string, string>() // `${kind}:${id}` -> engelsk tittel (lever så lenge Worker-instansen)

export async function englishTitle(c: Ctx, kind: 'movie' | 'tv', id: number): Promise<string | null> {
	const key = `${kind}:${id}`
	const hit = titleCache.get(key)
	if (hit) return hit
	const DAY = 86400
	let title: string | null = null
	try {
		const d = await tmdb(c, `/${kind}/${id}`, { language: 'en-US' }, DAY)
		title = shownTitle(d, kind) || null // originaltittel for nordiske filmer (punkt 163)
		if (title && NON_LATIN.test(title)) {
			let better: string | null = null
			try {
				const tr = await tmdb(c, `/${kind}/${id}/translations`, {}, DAY)
				const list: any[] = tr.translations ?? []
				const en = list.find((t) => t.iso_639_1 === 'en' && t.iso_3166_1 === 'US') ?? list.find((t) => t.iso_639_1 === 'en')
				const cand = String((kind === 'tv' ? en?.data?.name : en?.data?.title) ?? '').trim()
				if (cand && !NON_LATIN.test(cand)) better = cand
			} catch {}
			if (!better) {
				try {
					const alt = await tmdb(c, `/${kind}/${id}/alternative_titles`, {}, DAY)
					const list: any[] = (kind === 'tv' ? alt.results : alt.titles) ?? []
					const latin = list.filter((t) => t.title && !NON_LATIN.test(t.title))
					better = (latin.find((t) => t.iso_3166_1 === 'US') ?? latin.find((t) => t.iso_3166_1 === 'GB') ?? latin[0])?.title ?? null
				} catch {}
			}
			if (better) title = better
		}
	} catch {
		return null
	}
	if (title) titleCache.set(key, title)
	return title
}

// Engelske titler lagret i D1 (tabellen title_en, punkt 162). Før ble de bare husket i minnet til Worker-instansen,
// så hver ny instans måtte hente dem fra TMDB igjen (høyst 20 per forespørsel), og store lister viste blandede titler
// første gang. Titler eldre enn 180 dager hentes på nytt. Mangler tabellen, går det som før (bare minne og TMDB).
export const TITLE_MAX_AGE = '-180 days'
export async function loadStoredTitles(c: Ctx, slots: TitleSlot[]) {
	// Id-ene sendes som én JSON-verdi (json_each), 1 000 om gangen og i parallell. Før var det 40 per spørring etter
	// hverandre, som ga over 200 D1-runder for «Sett» med 8 000 filmer i en ny Worker-instans (punkt 182).
	const parts: TitleSlot[][] = []
	for (let i = 0; i < slots.length; i += 1000) parts.push(slots.slice(i, i + 1000))
	await Promise.all(
		parts.map(async (part) => {
			try {
				const { results } = await c.env.DB.prepare(
					`SELECT t.kind, t.tmdb_id, t.title FROM json_each(?) j
					 JOIN title_en t ON t.kind = json_extract(j.value, '$[0]') AND t.tmdb_id = json_extract(j.value, '$[1]')
					 WHERE t.fetched_at > datetime('now', '${TITLE_MAX_AGE}')`,
				)
					.bind(JSON.stringify(part.map((sl) => [sl.kind, sl.id])))
					.all<{ kind: string; tmdb_id: number; title: string }>()
				for (const r of results) titleCache.set(`${r.kind}:${r.tmdb_id}`, r.title)
			} catch {}
		}),
	)
}
export async function storeTitles(c: Ctx, slots: TitleSlot[]) {
	const stmts = slots.map((sl) =>
		c.env.DB.prepare(`INSERT OR REPLACE INTO title_en (kind, tmdb_id, title, fetched_at) VALUES (?, ?, ?, datetime('now'))`).bind(
			sl.kind,
			sl.id,
			titleCache.get(`${sl.kind}:${sl.id}`)!,
		),
	)
	if (stmts.length) await c.env.DB.batch(stmts)
}

// Gå gjennom et JSON-svar og finn filmer med `tmdb_id` + `title` (og nattens `winner_tmdb_id` + `winner_title`)
export type TitleSlot = { obj: any; field: string; kind: 'movie' | 'tv'; id: number }
export function collectTitleSlots(node: any, out: TitleSlot[]) {
	if (Array.isArray(node)) return node.forEach((n) => collectTitleSlots(n, out))
	if (!node || typeof node !== 'object') return
	// Biblioteksrader har egen `tmdb_title` og beholder CLZ-tittelen i `title`. Den viste tittelen (`tmdb_title`) byttes
	// også, så nordiske filmer får originaltittelen (punkt 163), men ikke på rader eieren har rettet for hånd (`manual`).
	if (typeof node.tmdb_id === 'number' && typeof node.tmdb_title === 'string' && node.manual === 0)
		out.push({ obj: node, field: 'tmdb_title', kind: node.media_type === 'tv' ? 'tv' : 'movie', id: node.tmdb_id })
	if (typeof node.tmdb_id === 'number' && typeof node.title === 'string' && !('tmdb_title' in node))
		out.push({ obj: node, field: 'title', kind: node.media_type === 'tv' ? 'tv' : 'movie', id: node.tmdb_id })
	if (typeof node.winner_tmdb_id === 'number' && typeof node.winner_title === 'string')
		out.push({ obj: node, field: 'winner_title', kind: 'movie', id: node.winner_tmdb_id })
	for (const v of Object.values(node)) if (v && typeof v === 'object') collectTitleSlots(v, out)
}

// Alle lagrede filmtitler vises automatisk med engelsk tittel, uansett hva som ble lagret da filmen ble lagt til
export const engelskeTitler = async (c: Ctx, next: Next) => {
	await next()
	const path = c.req.path
	if (c.req.method !== 'GET' || c.res.status !== 200 || path.startsWith('/api/search') || path.startsWith('/api/admin')) return
	if (!(c.res.headers.get('content-type') ?? '').includes('application/json')) return
	try {
		const data = await c.res.clone().json()
		const slots: TitleSlot[] = []
		collectTitleSlots(data, slots)
		if (!slots.length) return
		const missing = new Map<string, TitleSlot>()
		for (const sl of slots) if (!titleCache.has(`${sl.kind}:${sl.id}`)) missing.set(`${sl.kind}:${sl.id}`, sl)
		// Først fra D1 (tabellen title_en, punkt 162), så bare de som mangler der fra TMDB
		if (missing.size) await loadStoredTitles(c, [...missing.values()])
		for (const key of [...missing.keys()]) if (titleCache.has(key)) missing.delete(key)
		// Maks 40 nye TMDB-oppslag per forespørsel (Workers Paid tillater 1 000 deloppslag; hver tittel kan bruke tre).
		// Resten tas ved neste innlasting. Nye titler lagres i D1, så de ikke må hentes igjen.
		const fresh = [...missing.values()].slice(0, 40)
		await Promise.all(fresh.map((sl) => englishTitle(c, sl.kind, sl.id)))
		const found = fresh.filter((sl) => titleCache.has(`${sl.kind}:${sl.id}`))
		if (found.length) c.executionCtx.waitUntil(storeTitles(c, found).catch(() => {}))
		let changed = false
		for (const sl of slots) {
			const t = titleCache.get(`${sl.kind}:${sl.id}`)
			if (t && t !== sl.obj[sl.field]) (sl.obj[sl.field] = t, (changed = true))
		}
		if (!changed) return
		const headers = new Headers(c.res.headers)
		headers.delete('content-length')
		c.res = new Response(JSON.stringify(data), { status: c.res.status, headers })
	} catch {}
}
