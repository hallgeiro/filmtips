import { type Next } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import type { Bindings, Ctx } from './typer'

export const ADMIN_COOKIE = 'filmtips_admin'
export const IDENTITY_COOKIE = 'filmtips_user'
// Ny versjon i signaturene logger alle ut (punkt 214: v2 → v3 for brukere, v1 → v2 for admin, ved bytte til filmtip.fun).
export const ADMIN_LABEL = 'filmtips-admin-v3'
// Admin-økten varer 7 dager og gjelder bare for navnet som skrev passordet (punkt 325, eierens valg 2026-12-15)
export const ADMIN_MAX_AGE = 60 * 60 * 24 * 7
export const COOKIE_MAX_AGE = 60 * 60 * 24 * 90 // 90 dager
export const enc = new TextEncoder()

/* ---------- Passord / økt ---------- */

export async function sha256(s: string): Promise<ArrayBuffer> {
	return crypto.subtle.digest('SHA-256', enc.encode(s))
}

export async function safeEqual(a: string, b: string): Promise<boolean> {
	const [ha, hb] = await Promise.all([sha256(a), sha256(b)])
	return crypto.subtle.timingSafeEqual(ha, hb)
}

// Økt-token = HMAC(passord, fast streng). Bytter du passord, logges alle ut.
export async function sessionToken(password: string, label = 'filmtips-session-v1'): Promise<string> {
	const key = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
	const sig = await crypto.subtle.sign('HMAC', key, enc.encode(label))
	return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Alt under her krever innlogging: gyldig PIN-identitet (cookie signert med PIN-hashen) eller admin-cookie.
// APP_PASSWORD brukes bare som hemmelig signeringsnøkkel, ikke som innloggingspassord.
export const kreverInnlogging = async (c: Ctx, next: Next) => {
	if (!c.env.APP_PASSWORD) return c.json({ error: 'Ikke innlogget' }, 401)
	if (!(await getIdentity(c)) && !(await isAdmin(c))) return c.json({ error: 'Ikke innlogget' }, 401)
	await next()
}

// Initialer til 📀-merket (vars.INITIALS i wrangler.jsonc: «Hallgeir=HO,Roy=RR»). Mangler et navn, brukes forbokstavene.
export const getInitials = (env: Bindings): Record<string, string> => {
	const set = new Map([
		...ekstraBrukere.filter((e) => e.initials).map((e) => [e.username, e.initials!] as [string, string]),
		...(String(env.INITIALS ?? '')
			.split(',')
			.map((p) => p.split('=').map((x) => x.trim()))
			.filter((p) => p.length === 2 && p[0] && p[1]) as [string, string][]),
	])
	return Object.fromEntries(getUsers(env).map((u) => [u, set.get(u) ?? u.split(/\s+/).map((w) => w[0]?.toUpperCase() ?? '').join('')]))
}

// Brukerne: navnene i vars.USERS (wrangler.jsonc) og de admin har lagt til i appen (tabellen `app_users`, punkt 268).
// Tabellen leses av mellomvaren lastBrukere først i hver forespørsel til /api/*, så getUsers kan fortsatt være synkron.
let ekstraBrukere: { username: string; initials: string | null }[] = []
export const lastBrukere = async (c: Ctx, next: Next) => {
	ekstraBrukere = await c.env.DB.prepare(`SELECT username, initials FROM app_users ORDER BY created_at, username`)
		.all<{ username: string; initials: string | null }>()
		.then((r) => r.results)
		.catch(() => ekstraBrukere) // mangler tabellen (SQL ikke kjørt ennå): bare vars.USERS
	await next()
}
const envUsers = (env: Bindings) => (env.USERS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
export const getUsers = (env: Bindings) => {
	const base = envUsers(env)
	return [...base, ...ekstraBrukere.map((e) => e.username).filter((u) => !base.includes(u))]
}

// Admin: eget passord (secret ADMIN_PASSWORD). Gir lov til å slette andres anbefalinger.
// Cookien er «<utløp>.<HMAC(passord, label:navn:utløp)>» (punkt 325): den går ut etter 7 dager, gjelder bare for
// navnet som er innlogget (PIN-cookien), og fjernes ved utlogging. Bytte av passord logger alle ut av admin.
export const adminToken = async (pw: string, name: string, exp: number) => `${exp}.${await sessionToken(pw, `${ADMIN_LABEL}:${name}:${exp}`)}`
const adminCache = new WeakMap<Request, Promise<boolean>>() // isAdmin kalles mange ganger per forespørsel
export function isAdmin(c: Ctx): Promise<boolean> {
	let p = adminCache.get(c.req.raw)
	if (!p) {
		p = sjekkAdmin(c)
		adminCache.set(c.req.raw, p)
	}
	return p
}
async function sjekkAdmin(c: Ctx): Promise<boolean> {
	const pw = c.env.ADMIN_PASSWORD
	const m = (getCookie(c, ADMIN_COOKIE) ?? '').match(/^(\d{9,11})\.([0-9a-f]{64})$/)
	if (!pw || !m || Number(m[1]) <= Math.floor(Date.now() / 1000)) return false
	const name = await getIdentity(c)
	if (!name) return false
	return safeEqual(`${m[1]}.${m[2]}`, await adminToken(pw, name, Number(m[1])))
}

// ---------- PIN og identitet ----------
export const PIN_RE = /^\d{6}$/ // PIN er alltid nøyaktig 6 siffer (eldre 4–5-sifrede PIN-er godtas ikke lenger, punkt 153)

// ---------- Sperre ved feil innlogging (punkt 153) ----------
// To tellere per forsøk, i tabellen `login_locks`:
//  - per nett-adresse («pin:Roy@1.2.3.4», «admin@1.2.3.4»): 5 feil låser bare den adressen. Den som gjetter, sperrer seg
//    selv ute, ikke den ekte brukeren, som logger inn fra et annet sted (eller allerede er innlogget med cookie).
//  - samlet for navnet («pin:Roy», «admin»): 20 feil fra alle adresser til sammen låser navnet. Det stopper gjetting
//    fra mange adresser samtidig.
// Låsetiden dobles for hver ny runde: 15 min, 30 min, 1 t, 2 t … opptil 24 t. Riktig PIN/passord nullstiller begge
// tellerne. Tellere uten aktivitet siste døgn begynner på nytt. Admin kan oppheve PIN-sperren med «Nullstill PIN».
export const LOCK_PER_ADDRESS = 5
export const LOCK_PER_NAME = 20
export const LOCK_BASE_MINUTES = 15
export const LOCK_MAX_MINUTES = 24 * 60

// Avsenderens nett-adresse (fra Cloudflare). IPv6 forkortes til de første fire gruppene (/64), siden én tilkobling
// ofte har mange adresser der.
export function clientAddress(c: Ctx): string {
	const ip = (c.req.header('cf-connecting-ip') ?? '').trim()
	if (!ip) return 'ukjent'
	return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip
}

// SQL-biter for reserveAttempt. Feil som er eldre enn et døgn glemmes, og en runde teller bare hvis den forrige låsen
// gikk ut for under et døgn siden. Låsetiden er 15 << runder minutter, høyst 24 t. Minutter igjen rundes opp.
export const FRESH_FAILED = `(CASE WHEN login_locks.updated_at <= datetime('now', '-1 day') THEN 0 ELSE login_locks.failed END)`
export const PREV_ROUNDS = `(CASE WHEN login_locks.locked_until IS NULL OR login_locks.locked_until <= datetime('now', '-1 day') THEN 0 ELSE login_locks.rounds END)`
export const LOCK_MINUTES_SQL = `min(${LOCK_MAX_MINUTES}, ${LOCK_BASE_MINUTES} << min(${PREV_ROUNDS}, 7))`
export const MINUTES_LEFT_SQL = `CAST((julianday(locked_until) - julianday('now')) * 1440 + 0.999 AS INTEGER)`

// Reserverer ett forsøk på hver teller atomisk FØR passordet/PIN-en sjekkes, så samtidige gjetninger ikke kan dele
// samme teller. Forsøket som når grensen, låser med en gang (blir det riktig, oppheves låsen i loginSucceeded).
// `blocked`: minutter igjen hvis en teller allerede var låst (da sjekkes ikke PIN-en i det hele tatt).
// `lockedNow`: minutter hvis akkurat dette forsøket låste. `left`: forsøk igjen før neste lås.
export async function reserveAttempt(c: Ctx, keys: [string, number][]): Promise<{ blocked: number; lockedNow: number; left: number }> {
	const stmts = keys.map(([key, max]) =>
		c.env.DB.prepare(
			`INSERT INTO login_locks (key, failed, rounds, locked_until, updated_at) VALUES (?1, 1, 0, NULL, datetime('now'))
			 ON CONFLICT(key) DO UPDATE SET
			   failed = CASE WHEN ${FRESH_FAILED} + 1 >= ?2 THEN 0 ELSE ${FRESH_FAILED} + 1 END,
			   rounds = CASE WHEN ${FRESH_FAILED} + 1 >= ?2 THEN ${PREV_ROUNDS} + 1 ELSE login_locks.rounds END,
			   locked_until = CASE WHEN ${FRESH_FAILED} + 1 >= ?2 THEN datetime('now', '+' || ${LOCK_MINUTES_SQL} || ' minutes') ELSE login_locks.locked_until END,
			   updated_at = datetime('now')
			 WHERE login_locks.locked_until IS NULL OR login_locks.locked_until <= datetime('now')
			 RETURNING failed, CASE WHEN locked_until > datetime('now') THEN ${MINUTES_LEFT_SQL} ELSE 0 END AS minutes`,
		).bind(key, max),
	)
	const res = await c.env.DB.batch<{ failed: number; minutes: number }>(stmts)
	let blocked = 0
	let lockedNow = 0
	let left = Infinity
	for (let i = 0; i < res.length; i++) {
		const row = res[i].results?.[0]
		if (!row) {
			// Telleren var allerede låst: finn hvor lenge låsen varer
			const r = await c.env.DB.prepare(
				`SELECT max(1, ${MINUTES_LEFT_SQL}) AS minutes FROM login_locks WHERE key = ?`,
			)
				.bind(keys[i][0])
				.first<{ minutes: number }>()
			blocked = Math.max(blocked, r?.minutes ?? LOCK_BASE_MINUTES)
		} else if (row.minutes > 0) lockedNow = Math.max(lockedNow, row.minutes)
		else left = Math.min(left, keys[i][1] - row.failed)
	}
	return { blocked, lockedNow, left: Number.isFinite(left) ? left : 0 }
}

// Riktig PIN/passord: nullstill tellerne (også en lås som ble satt av akkurat dette forsøket)
export const loginSucceeded = (c: Ctx, keys: [string, number][]) =>
	c.env.DB.prepare(`DELETE FROM login_locks WHERE key IN (${keys.map(() => '?').join(',')})`)
		.bind(...keys.map((k) => k[0]))
		.run()

export const lockText = (minutes: number) =>
	`For mange feil forsøk. Prøv igjen om ${minutes >= 90 ? `${Math.round(minutes / 60)} timer` : `${minutes} minutter`}.`

export const pinKeys = (c: Ctx, name: string): [string, number][] => [
	[`pin:${name}@${clientAddress(c)}`, LOCK_PER_ADDRESS],
	[`pin:${name}`, LOCK_PER_NAME],
]
export const adminKeys = (c: Ctx): [string, number][] => [
	[`admin@${clientAddress(c)}`, LOCK_PER_ADDRESS],
	['admin', LOCK_PER_NAME],
]

export const toHex = (buf: ArrayBuffer | Uint8Array) => [...new Uint8Array(buf as ArrayBuffer)].map((b) => b.toString(16).padStart(2, '0')).join('')

export async function hashPin(pin: string, saltHex: string): Promise<string> {
	const salt = Uint8Array.from((saltHex.match(/../g) ?? []).map((h) => parseInt(h, 16)))
	const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits'])
	const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256)
	return toHex(bits)
}

export type PinRow = { pin_hash: string; salt: string }
export const getPinRow = (c: Ctx, name: string) =>
	c.env.DB.prepare(`SELECT pin_hash, salt FROM user_pins WHERE username = ?`).bind(name).first<PinRow>()

// Cookie = navn.signatur. Signaturen avhenger av PIN-hashen, så en nullstilt PIN ugyldiggjør gamle cookies.
export const identitySig = (c: Ctx, name: string, pinHash: string) => sessionToken(c.env.APP_PASSWORD, `filmtips-user-v3:${name}:${pinHash}`)

export async function getIdentity(c: Ctx): Promise<string | null> {
	const raw = getCookie(c, IDENTITY_COOKIE)
	if (!raw) return null
	const i = raw.lastIndexOf('.')
	if (i < 1) return null
	const name = raw.slice(0, i)
	if (!getUsers(c.env).includes(name)) return null
	const row = await getPinRow(c, name)
	if (!row) return null
	return (await safeEqual(raw.slice(i + 1), await identitySig(c, name, row.pin_hash))) ? name : null
}

// Sjekker PIN mot lagret hash med sperre ved for mange feil (se reserveAttempt). Returnerer feilsvar, eller null hvis PIN er riktig.
export async function checkPin(c: Ctx, name: string, row: PinRow, pin: string): Promise<Response | null> {
	const keys = pinKeys(c, name)
	const slot = await reserveAttempt(c, keys)
	if (slot.blocked) return c.json({ error: lockText(slot.blocked) }, 429)
	if (await safeEqual(await hashPin(pin, row.salt), row.pin_hash)) {
		await loginSucceeded(c, keys) // opphever også en lås som akkurat dette forsøket satte
		return null
	}
	if (slot.lockedNow) return c.json({ error: lockText(slot.lockedNow) }, 429)
	return c.json({ error: `Feil PIN (${slot.left} forsøk igjen)` }, 403)
}

export async function setIdentityCookie(c: Ctx, name: string, pinHash: string) {
	setCookie(c, IDENTITY_COOKIE, `${name}.${await identitySig(c, name, pinHash)}`, {
		httpOnly: true,
		secure: new URL(c.req.url).protocol === 'https:',
		sameSite: 'Lax',
		path: '/',
		maxAge: 60 * 60 * 24 * 365,
	})
}

// Navnet man handler som: uten admin må det være ens egen bekreftede identitet
export async function actAs(c: Ctx, name: unknown): Promise<{ user: string } | { error: string; status: 400 | 403 }> {
	const user = String(name ?? '').trim()
	if (!getUsers(c.env).includes(user)) return { error: 'Ukjent navn', status: 400 }
	if (!(await isAdmin(c))) {
		const me = await getIdentity(c)
		if (!me) return { error: 'Velg navnet ditt først', status: 403 }
		if (user !== me) return { error: `Du kan bare handle som ${me}`, status: 403 }
	}
	return { user }
}
