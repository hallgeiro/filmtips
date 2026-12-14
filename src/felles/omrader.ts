// Tilgang per bruker (punkt 263): admin kan krysse av hvilke deler av appen hver bruker ser, f.eks. Søk, Lister og
// Stream, men ikke Bibliotek, Filmkveld og Statistikk. Ønsket av eieren 2026-12-14, for å kunne invitere brukere som ikke
// skal se bibliotekene eller være med på filmkvelder.
//
// Tabellen `user_access` lagrer bare det som er slått AV for en bruker (`blocked`, f.eks. «library,nights»). Ingen rad =
// full tilgang, så alle som fantes før beholder alt. Admin ser alltid alt. Søk og filmvinduet er alltid med.
//
// Sperren gjelder på serveren også, ikke bare i appen: kallene til en del som er slått av, får 403 (omradeSperre), og for
// brukere uten Bibliotek fjernes bibliotekmerkene (📀, «i biblioteket») fra alle JSON-svar (utenBibliotek).
import { type Next } from 'hono'
import { getIdentity, getUsers, isAdmin } from './tilgang'
import type { Ctx } from './typer'

export const OMRADER = [
	{ key: 'stream', label: 'Stream' },
	{ key: 'library', label: 'Bibliotek' },
	{ key: 'lists', label: 'Lister' },
	{ key: 'nights', label: 'Filmkveld' },
	{ key: 'stats', label: 'Statistikk' },
	{ key: 'chat', label: 'Chat' },
] as const
export type Omrade = (typeof OMRADER)[number]['key']
const KEYS = new Set<string>(OMRADER.map((o) => o.key))

// API-stier per del. Prefiks: «/api/lists» gjelder også «/api/lists/12/items». Admin-rutene sperres ikke her (krever admin uansett).
const STIER: [string, Omrade][] = [
	['/api/stream', 'stream'],
	['/api/library', 'library'],
	['/api/lists', 'lists'],
	['/api/nights', 'nights'],
	['/api/wishes', 'nights'],
	['/api/stats', 'stats'],
	['/api/chat', 'chat'],
]
export function omradeFor(path: string): Omrade | null {
	for (const [p, o] of STIER) if (path === p || path.startsWith(p + '/') || path.startsWith(p + '?')) return o
	return null
}

export const parseBlocked = (raw: unknown): Omrade[] =>
	[...new Set(String(raw ?? '').split(',').map((s) => s.trim()).filter((s) => KEYS.has(s)))] as Omrade[]

// Alle brukere med noe slått av: { navn: ['library', …] }
export async function alleSperrer(c: Ctx): Promise<Record<string, Omrade[]>> {
	// .catch: mangler tabellen (SQL ikke kjørt ennå), har alle full tilgang i stedet for at appen feiler
	const { results } = await c.env.DB.prepare(`SELECT username, blocked FROM user_access`)
		.all<{ username: string; blocked: string }>()
		.catch(() => ({ results: [] as { username: string; blocked: string }[] }))
	const users = getUsers(c.env)
	const out: Record<string, Omrade[]> = {}
	for (const r of results) {
		const b = parseBlocked(r.blocked)
		if (b.length && users.includes(r.username)) out[r.username] = b
	}
	return out
}

export async function sperrerFor(c: Ctx, name: string): Promise<Omrade[]> {
	const r = await c.env.DB.prepare(`SELECT blocked FROM user_access WHERE username = ?`)
		.bind(name)
		.first<{ blocked: string }>()
		.catch(() => null)
	return parseBlocked(r?.blocked)
}

// Det som er slått av for den som er innlogget nå. Admin: ingenting. Svaret huskes for resten av forespørselen.
const MINNE = new WeakMap<object, Promise<Omrade[]>>()
export function mineSperrer(c: Ctx): Promise<Omrade[]> {
	let p = MINNE.get(c.req.raw)
	if (!p) {
		p = (async () => {
			if (await isAdmin(c)) return []
			const me = await getIdentity(c)
			return me ? sperrerFor(c, me) : []
		})()
		MINNE.set(c.req.raw, p)
	}
	return p
}

// Mellomvare: kall til en del som er slått av, får 403
export const omradeSperre = async (c: Ctx, next: Next) => {
	const o = omradeFor(c.req.path)
	if (o && (await mineSperrer(c)).includes(o)) {
		const label = OMRADER.find((x) => x.key === o)!.label
		return c.json({ error: `Du har ikke tilgang til ${label}. Spør admin.` }, 403)
	}
	await next()
}

// Feltene som viser hvem som har filmen i biblioteket (withLibrary, personsøk, lister, Sett, Vil se, filmkveld …)
const BIBLIOTEKFELT = ['library_formats', 'in_library', 'in_library_by']
function fjernBibliotek(v: unknown): boolean {
	let changed = false
	if (Array.isArray(v)) {
		for (const x of v) if (fjernBibliotek(x)) changed = true
	} else if (v && typeof v === 'object') {
		const o = v as Record<string, unknown>
		for (const k of BIBLIOTEKFELT)
			if (k in o) {
				delete o[k]
				changed = true
			}
		for (const x of Object.values(o)) if (x && typeof x === 'object' && fjernBibliotek(x)) changed = true
	}
	return changed
}

// Mellomvare: uten Bibliotek fjernes bibliotekmerkene fra JSON-svarene
export const utenBibliotek = async (c: Ctx, next: Next) => {
	await next()
	if (!(c.res.headers.get('content-type') ?? '').includes('application/json')) return
	if (!(await mineSperrer(c)).includes('library')) return
	try {
		const data = await c.res.clone().json()
		if (!fjernBibliotek(data)) return
		const headers = new Headers(c.res.headers)
		headers.delete('content-length')
		c.res = new Response(JSON.stringify(data), { status: c.res.status, headers })
	} catch {}
}
