import { Hono, type Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { listProgress, parseStatsQuery, statsFor, watchlistStreaming } from './statistikk'
import { ChatRoom } from './chat'

export { ChatRoom }

type Bindings = {
	DB: D1Database
	ASSETS: Fetcher
	APP_PASSWORD: string
	ADMIN_PASSWORD?: string
	TMDB_API_KEY: string
	OMDB_API_KEY?: string
	USERS: string
	INITIALS?: string
	BACKUP?: R2Bucket // R2-bøtta filmtips-backup: nattlige sikkerhetskopier
	CHAT: DurableObjectNamespace // chatten (punkt 187), se src/chat.ts
	CF_VERSION_METADATA?: { id: string; tag?: string; timestamp?: string } // versjonen som kjører (punkt 160)
}
type Ctx = Context<{ Bindings: Bindings }>

const app = new Hono<{ Bindings: Bindings }>()

// Sikkerhetshoder på alle API-svar (punkt 161). Sidene og filene i public/ får sine fra public/_headers.
app.use('/api/*', async (c, next) => {
	await next()
	c.res.headers.set('X-Content-Type-Options', 'nosniff')
	c.res.headers.set('X-Frame-Options', 'DENY')
	c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
	c.res.headers.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; frame-ancestors 'none'")
})

const ADMIN_COOKIE = 'filmtips_admin'
const IDENTITY_COOKIE = 'filmtips_user'
const COOKIE_MAX_AGE = 60 * 60 * 24 * 90 // 90 dager
const enc = new TextEncoder()

/* ---------- Passord / økt ---------- */

async function sha256(s: string): Promise<ArrayBuffer> {
	return crypto.subtle.digest('SHA-256', enc.encode(s))
}

async function safeEqual(a: string, b: string): Promise<boolean> {
	const [ha, hb] = await Promise.all([sha256(a), sha256(b)])
	return crypto.subtle.timingSafeEqual(ha, hb)
}

// Økt-token = HMAC(passord, fast streng). Bytter du passord, logges alle ut.
async function sessionToken(password: string, label = 'filmtips-session-v1'): Promise<string> {
	const key = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
	const sig = await crypto.subtle.sign('HMAC', key, enc.encode(label))
	return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

app.post('/api/logout', (c) => {
	deleteCookie(c, IDENTITY_COOKIE, { path: '/' })
	return c.json({ ok: true })
})

// Innlogging med navn + PIN (6 siffer). Har navnet ingen PIN, og `create` er satt, lages PIN-en nå
// (første som velger et ledig navn får det; admin kan nullstille).
app.post('/api/pin-login', async (c) => {
	if (!c.env.APP_PASSWORD) return c.json({ error: 'Serverfeil: secret APP_PASSWORD (signeringsnøkkel) er ikke satt på denne Workeren' }, 500)
	const body = await c.req.json<{ username?: string; pin?: string; create?: boolean }>().catch(() => ({} as { username?: string; pin?: string; create?: boolean }))
	const name = String(body.username ?? '').trim()
	const pin = String(body.pin ?? '').trim()
	if (!getUsers(c.env).includes(name)) return c.json({ error: 'Ukjent navn' }, 400)
	let row = await getPinRow(c, name)
	if (!row) {
		if (!body.create) return c.json({ error: 'Dette navnet har ingen PIN ennå. Last siden på nytt og lag en.' }, 409)
		if (!PIN_RE.test(pin)) return c.json({ error: 'PIN må være 6 siffer' }, 400)
		const salt = toHex(crypto.getRandomValues(new Uint8Array(16)))
		const pinHash = await hashPin(pin, salt)
		await c.env.DB.prepare(`INSERT OR IGNORE INTO user_pins (username, pin_hash, salt) VALUES (?, ?, ?)`).bind(name, pinHash, salt).run()
		row = await getPinRow(c, name)
		if (!row || row.pin_hash !== pinHash) return c.json({ error: 'Navnet ble tatt av noen andre akkurat nå. Last siden på nytt.' }, 409)
	} else {
		if (!PIN_RE.test(pin)) return c.json({ error: 'PIN må være 6 siffer. Har du en eldre PIN med færre siffer, be admin nullstille den.' }, 400)
		const err = await checkPin(c, name, row, pin)
		if (err) return err
	}
	await setIdentityCookie(c, name, row.pin_hash)
	return c.json({ ok: true, identity: name })
})

// Navn med PIN, til innloggingsskjermen (navnene står uansett i det åpne repoet)
app.get('/api/login-info', async (c) => {
	const { results } = await c.env.DB.prepare(`SELECT username FROM user_pins`).all<{ username: string }>()
	const users = getUsers(c.env)
	return c.json({ users, pinUsers: users.filter((u) => results.some((r) => r.username === u)) })
})

// Versjonen som kjører nå (ny for hver utrulling). Appen spør når den kommer i forgrunnen igjen og hvert 10. minutt,
// og viser «Ny versjon – trykk for å oppdatere» når den er en annen enn da siden ble lastet (punkt 160).
app.get('/api/version', (c) => {
	c.header('cache-control', 'no-store')
	return c.json({ version: c.env.CF_VERSION_METADATA?.id ?? 'lokal' })
})

// Alt under her krever innlogging: gyldig PIN-identitet (cookie signert med PIN-hashen) eller admin-cookie.
// APP_PASSWORD brukes bare som hemmelig signeringsnøkkel, ikke som innloggingspassord.
app.use('/api/*', async (c, next) => {
	if (!c.env.APP_PASSWORD) return c.json({ error: 'Ikke innlogget' }, 401)
	if (!(await getIdentity(c)) && !(await isAdmin(c))) return c.json({ error: 'Ikke innlogget' }, 401)
	await next()
})

// Chat mellom brukerne (punkt 187): WebSocket til det felles chatrommet (Durable Object `ChatRoom` i src/chat.ts).
// Krever et navn bekreftet med PIN; admin uten navn kan ikke skrive (meldingene må ha en avsender).
app.get('/api/chat', async (c) => {
	const user = await getIdentity(c)
	if (!user) return c.json({ error: 'Velg navnet ditt øverst for å bruke chatten' }, 403)
	if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') return c.json({ error: 'Forventer WebSocket' }, 426)
	const headers = new Headers(c.req.raw.headers)
	headers.set('x-chat-user', user)
	headers.set('x-chat-admin', (await isAdmin(c)) ? '1' : '0')
	const stub = c.env.CHAT.get(c.env.CHAT.idFromName('felles'))
	const res = await stub.fetch(new Request(c.req.raw.url, { headers }))
	// Nytt svar, så sikkerhetshodene over kan settes (svar fra stub.fetch har låste headere)
	return new Response(res.body, { status: res.status, webSocket: res.webSocket })
})

// Initialer til 📀-merket (vars.INITIALS i wrangler.jsonc: «Hallgeir=HO,Roy=RR»). Mangler et navn, brukes forbokstavene.
const getInitials = (env: Bindings): Record<string, string> => {
	const set = new Map(
		String(env.INITIALS ?? '')
			.split(',')
			.map((p) => p.split('=').map((x) => x.trim()))
			.filter((p) => p.length === 2 && p[0] && p[1]) as [string, string][],
	)
	return Object.fromEntries(getUsers(env).map((u) => [u, set.get(u) ?? u.split(/\s+/).map((w) => w[0]?.toUpperCase() ?? '').join('')]))
}

const getUsers = (env: Bindings) =>
	(env.USERS ?? '').split(',').map((s) => s.trim()).filter(Boolean)

// Admin: eget passord (secret ADMIN_PASSWORD). Gir lov til å slette andres anbefalinger.
async function isAdmin(c: Ctx): Promise<boolean> {
	const pw = c.env.ADMIN_PASSWORD
	const cookie = getCookie(c, ADMIN_COOKIE)
	if (!pw || !cookie) return false
	return safeEqual(cookie, await sessionToken(pw, 'filmtips-admin-v1'))
}

// ---------- Egne biblioteker (punkt 148) ----------
// Hver rad i `library` har en eier (`owner`, et navn fra USERS). Alle innloggede ser alle biblioteker, men bare eieren
// endrer sitt eget. Admin kan i tillegg rette enkeltrader i andres biblioteker (Rett match, cover, fjern).
// Klienten sender biblioteket som er valgt i Bibliotek-menyen i headeren `x-bibliotek` (URI-kodet). Det styrer listen i
// Bibliotek og «N i biblioteket» i personsøket. 📀-merkene i Søk, lister, Sett, Vil se og filmkveld viser derimot alle
// bibliotekene med eierens initialer (ownedFormats, punkt 151). Medvirkende (library_people) deles av alle.
const FIRST_LIB = 'Hallgeir' // eieren av det opprinnelige biblioteket (alle rader fra før 2026-12-11)

// Biblioteket som vises: ?owner=, ellers headeren, ellers ditt eget
async function viewLib(c: Ctx): Promise<string> {
	const users = getUsers(c.env)
	let want = (c.req.query('owner') ?? '').trim()
	if (!want) {
		try {
			want = decodeURIComponent(c.req.header('x-bibliotek') ?? '').trim()
		} catch {}
	}
	if (users.includes(want)) return want
	return (await myLib(c)) ?? FIRST_LIB
}

// Ditt eget bibliotek (det du kan legge til i og importere til). Admin uten PIN-identitet regnes som eieren av det første.
async function myLib(c: Ctx): Promise<string | null> {
	return (await getIdentity(c)) ?? ((await isAdmin(c)) ? FIRST_LIB : null)
}

// Feilsvar hvis bibliotekraden ikke finnes eller ikke kan endres av den innloggede, ellers null
async function libRowDenied(c: Ctx, id: number): Promise<Response | null> {
	if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	const r = await c.env.DB.prepare(`SELECT owner FROM library WHERE id = ?`).bind(id).first<{ owner: string }>()
	if (!r) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	if (r.owner === (await myLib(c)) || (await isAdmin(c))) return null
	return c.json({ error: 'Du kan bare endre ditt eget bibliotek' }, 403)
}

// 📀-merket viser alle bibliotekene som har filmen, med eieren foran hvert format: «Hallgeir:Blu-ray|Roy:DVD»
// (ønsket av eieren 2026-12-11; klienten viser initialene). `a` er tabellaliaset med punktum, f.eks. 'l.'.
const ownedFormats = (a = '') => `${a}owner || ':' || replace(${a}formats, '|', '|' || ${a}owner || ':')`


// ---------- PIN og identitet ----------
const PIN_RE = /^\d{6}$/ // PIN er alltid nøyaktig 6 siffer (eldre 4–5-sifrede PIN-er godtas ikke lenger, punkt 153)

// ---------- Sperre ved feil innlogging (punkt 153) ----------
// To tellere per forsøk, i tabellen `login_locks`:
//  - per nett-adresse («pin:Roy@1.2.3.4», «admin@1.2.3.4»): 5 feil låser bare den adressen. Den som gjetter, sperrer seg
//    selv ute, ikke den ekte brukeren, som logger inn fra et annet sted (eller allerede er innlogget med cookie).
//  - samlet for navnet («pin:Roy», «admin»): 20 feil fra alle adresser til sammen låser navnet. Det stopper gjetting
//    fra mange adresser samtidig.
// Låsetiden dobles for hver ny runde: 15 min, 30 min, 1 t, 2 t … opptil 24 t. Riktig PIN/passord nullstiller begge
// tellerne. Tellere uten aktivitet siste døgn begynner på nytt. Admin kan oppheve PIN-sperren med «Nullstill PIN».
const LOCK_PER_ADDRESS = 5
const LOCK_PER_NAME = 20
const LOCK_BASE_MINUTES = 15
const LOCK_MAX_MINUTES = 24 * 60

// Avsenderens nett-adresse (fra Cloudflare). IPv6 forkortes til de første fire gruppene (/64), siden én tilkobling
// ofte har mange adresser der.
function clientAddress(c: Ctx): string {
	const ip = (c.req.header('cf-connecting-ip') ?? '').trim()
	if (!ip) return 'ukjent'
	return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip
}

// SQL-biter for reserveAttempt. Feil som er eldre enn et døgn glemmes, og en runde teller bare hvis den forrige låsen
// gikk ut for under et døgn siden. Låsetiden er 15 << runder minutter, høyst 24 t. Minutter igjen rundes opp.
const FRESH_FAILED = `(CASE WHEN login_locks.updated_at <= datetime('now', '-1 day') THEN 0 ELSE login_locks.failed END)`
const PREV_ROUNDS = `(CASE WHEN login_locks.locked_until IS NULL OR login_locks.locked_until <= datetime('now', '-1 day') THEN 0 ELSE login_locks.rounds END)`
const LOCK_MINUTES_SQL = `min(${LOCK_MAX_MINUTES}, ${LOCK_BASE_MINUTES} << min(${PREV_ROUNDS}, 7))`
const MINUTES_LEFT_SQL = `CAST((julianday(locked_until) - julianday('now')) * 1440 + 0.999 AS INTEGER)`

// Reserverer ett forsøk på hver teller atomisk FØR passordet/PIN-en sjekkes, så samtidige gjetninger ikke kan dele
// samme teller. Forsøket som når grensen, låser med en gang (blir det riktig, oppheves låsen i loginSucceeded).
// `blocked`: minutter igjen hvis en teller allerede var låst (da sjekkes ikke PIN-en i det hele tatt).
// `lockedNow`: minutter hvis akkurat dette forsøket låste. `left`: forsøk igjen før neste lås.
async function reserveAttempt(c: Ctx, keys: [string, number][]): Promise<{ blocked: number; lockedNow: number; left: number }> {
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
const loginSucceeded = (c: Ctx, keys: [string, number][]) =>
	c.env.DB.prepare(`DELETE FROM login_locks WHERE key IN (${keys.map(() => '?').join(',')})`)
		.bind(...keys.map((k) => k[0]))
		.run()

const lockText = (minutes: number) =>
	`For mange feil forsøk. Prøv igjen om ${minutes >= 90 ? `${Math.round(minutes / 60)} timer` : `${minutes} minutter`}.`

const pinKeys = (c: Ctx, name: string): [string, number][] => [
	[`pin:${name}@${clientAddress(c)}`, LOCK_PER_ADDRESS],
	[`pin:${name}`, LOCK_PER_NAME],
]
const adminKeys = (c: Ctx): [string, number][] => [
	[`admin@${clientAddress(c)}`, LOCK_PER_ADDRESS],
	['admin', LOCK_PER_NAME],
]

const toHex = (buf: ArrayBuffer | Uint8Array) => [...new Uint8Array(buf as ArrayBuffer)].map((b) => b.toString(16).padStart(2, '0')).join('')

async function hashPin(pin: string, saltHex: string): Promise<string> {
	const salt = Uint8Array.from((saltHex.match(/../g) ?? []).map((h) => parseInt(h, 16)))
	const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits'])
	const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256)
	return toHex(bits)
}

type PinRow = { pin_hash: string; salt: string }
const getPinRow = (c: Ctx, name: string) =>
	c.env.DB.prepare(`SELECT pin_hash, salt FROM user_pins WHERE username = ?`).bind(name).first<PinRow>()

// Cookie = navn.signatur. Signaturen avhenger av PIN-hashen, så en nullstilt PIN ugyldiggjør gamle cookies.
const identitySig = (c: Ctx, name: string, pinHash: string) => sessionToken(c.env.APP_PASSWORD, `filmtips-user-v2:${name}:${pinHash}`)

async function getIdentity(c: Ctx): Promise<string | null> {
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

app.get('/api/config', async (c) => {
	const { results } = await c.env.DB.prepare(`SELECT username FROM user_pins`).all<{ username: string }>()
	return c.json({
		users: getUsers(c.env),
		admin: await isAdmin(c),
		identity: await getIdentity(c),
		my_library: await myLib(c),
		initials: getInitials(c.env),
		hasPin: results.map((r) => r.username),
	})
})

// Statistikk-dashboardet (punkt 189): tall for de valgte personene, se src/statistikk.ts. Alle innloggede ser alle.
app.get('/api/stats', async (c) => {
	const { users, period } = parseStatsQuery(c.req.query(), getUsers(c.env), await getIdentity(c))
	const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' })
	return c.json(await statsFor(c.env.DB, users, period, today))
})

// Oppdag (punkt 201): hvor mye de valgte har sett av en liste i appen, og Vil se på strømmetjenester i Norge
app.get('/api/stats/list', async (c) => {
	const { users } = parseStatsQuery(c.req.query(), getUsers(c.env), await getIdentity(c))
	return c.json(await listProgress(c.env.DB, users, Number(c.req.query('id')) || null))
})
app.get('/api/stats/streaming', async (c) => {
	const { users } = parseStatsQuery(c.req.query(), getUsers(c.env), await getIdentity(c))
	return c.json(
		await watchlistStreaming(c.env.DB, users, async (kind, id) => {
			const data = await tmdb(c, `/${kind}/${id}/watch/providers`, {}, 86400)
			return ((data.results?.NO?.flatrate ?? []) as any[]).map((p) => ({ id: p.provider_id, name: p.provider_name, logo_path: p.logo_path ?? null }))
		}),
	)
})

// Mål for året (punkt 199): hver person setter sitt eget mål for antall filmer (og ev. timer) i et år. 0 eller tomt fjerner målet.
app.put('/api/stats/goal', async (c) => {
	const me = await getIdentity(c)
	if (!me) return c.json({ error: 'Ikke innlogget' }, 401)
	const b = await c.req.json<{ year?: unknown; films?: unknown; hours?: unknown }>().catch(() => ({}) as { year?: unknown; films?: unknown; hours?: unknown })
	const year = Number(b.year)
	const films = Math.round(Number(b.films) || 0)
	const hours = Math.round(Number(b.hours) || 0)
	if (!Number.isInteger(year) || year < 2000 || year > 2100) return c.json({ error: 'Ugyldig år' }, 400)
	if (films < 0 || films > 5000 || hours < 0 || hours > 10000) return c.json({ error: 'Ugyldig mål' }, 400)
	if (!films && !hours) await c.env.DB.prepare(`DELETE FROM stat_goals WHERE username = ? AND year = ?`).bind(me, year).run()
	else
		await c.env.DB.prepare(
			`INSERT INTO stat_goals (username, year, films, hours) VALUES (?, ?, ?, ?)
			 ON CONFLICT (username, year) DO UPDATE SET films = excluded.films, hours = excluded.hours, updated_at = datetime('now')`,
		)
			.bind(me, year, films || null, hours || null)
			.run()
	return c.json({ ok: true })
})

// Sjekker PIN mot lagret hash med sperre ved for mange feil (se reserveAttempt). Returnerer feilsvar, eller null hvis PIN er riktig.
async function checkPin(c: Ctx, name: string, row: PinRow, pin: string): Promise<Response | null> {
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

async function setIdentityCookie(c: Ctx, name: string, pinHash: string) {
	setCookie(c, IDENTITY_COOKIE, `${name}.${await identitySig(c, name, pinHash)}`, {
		httpOnly: true,
		secure: new URL(c.req.url).protocol === 'https:',
		sameSite: 'Lax',
		path: '/',
		maxAge: 60 * 60 * 24 * 365,
	})
}

// Velg navn med PIN. Finnes ingen PIN for navnet ennå, opprettes den (første som velger navnet får det).
app.post('/api/identity', async (c) => {
	const body = await c.req.json<{ username?: string; pin?: string }>().catch(() => ({} as { username?: string; pin?: string }))
	const name = String(body.username ?? '').trim()
	const pin = String(body.pin ?? '').trim()
	if (!getUsers(c.env).includes(name)) return c.json({ error: 'Ukjent navn' }, 400)

	let row = await getPinRow(c, name)
	if (!row) {
		if (!PIN_RE.test(pin)) return c.json({ error: 'PIN må være 6 siffer' }, 400)
		const salt = toHex(crypto.getRandomValues(new Uint8Array(16)))
		const pinHash = await hashPin(pin, salt)
		await c.env.DB.prepare(`INSERT OR IGNORE INTO user_pins (username, pin_hash, salt) VALUES (?, ?, ?)`).bind(name, pinHash, salt).run()
		row = await getPinRow(c, name)
		if (!row || row.pin_hash !== pinHash) return c.json({ error: 'Navnet ble tatt av noen andre akkurat nå. Prøv igjen.' }, 409)
	} else {
		if (!PIN_RE.test(pin)) return c.json({ error: 'PIN må være 6 siffer. Har du en eldre PIN med færre siffer, be admin nullstille den.' }, 400)
		const err = await checkPin(c, name, row, pin)
		if (err) return err
	}

	await setIdentityCookie(c, name, row.pin_hash)
	return c.json({ ok: true, identity: name })
})

// Admin: fjern PIN slik at personen kan lage en ny (ugyldiggjør også gamle innlogginger for navnet)
app.post('/api/admin/reset-pin', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const body = await c.req.json<{ username?: string }>().catch(() => ({} as { username?: string }))
	const name = String(body.username ?? '').trim()
	if (!getUsers(c.env).includes(name)) return c.json({ error: 'Ukjent navn' }, 400)
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM user_pins WHERE username = ?`).bind(name),
		// Fjern også sperrer for navnet (samlet og per adresse), så personen kan lage ny PIN med en gang
		c.env.DB.prepare(`DELETE FROM login_locks WHERE key = ?1 OR substr(key, 1, length(?1) + 1) = ?1 || '@'`).bind(`pin:${name}`),
	])
	return c.json({ ok: true })
})

app.post('/api/admin/login', async (c) => {
	if (!c.env.ADMIN_PASSWORD) return c.json({ error: 'Serverfeil: secret ADMIN_PASSWORD er ikke satt på denne Workeren' }, 500)
	const body = await c.req.json<{ password?: string }>().catch(() => ({} as { password?: string }))
	// Samme sperre som for PIN (punkt 153): 5 feil per adresse, 20 til sammen, låsetiden dobles for hver runde
	const keys = adminKeys(c)
	const slot = await reserveAttempt(c, keys)
	if (slot.blocked) return c.json({ error: lockText(slot.blocked) }, 429)
	if (!(await safeEqual(String(body.password ?? ''), c.env.ADMIN_PASSWORD))) {
		if (slot.lockedNow) return c.json({ error: lockText(slot.lockedNow) }, 429)
		return c.json({ error: `Feil admin-passord (${slot.left} forsøk igjen)` }, 401)
	}
	await loginSucceeded(c, keys)
	setCookie(c, ADMIN_COOKIE, await sessionToken(c.env.ADMIN_PASSWORD, 'filmtips-admin-v1'), {
		httpOnly: true,
		secure: new URL(c.req.url).protocol === 'https:',
		sameSite: 'Lax',
		path: '/',
		maxAge: COOKIE_MAX_AGE,
	})
	return c.json({ ok: true })
})

app.post('/api/admin/logout', (c) => {
	deleteCookie(c, ADMIN_COOKIE, { path: '/' })
	return c.json({ ok: true })
})

/* ---------- TMDB ---------- */

async function tmdb(c: Ctx, path: string, params: Record<string, string> = {}, ttl = 3600) {
	const url = new URL('https://api.themoviedb.org/3' + path)
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
	const headers: Record<string, string> = { accept: 'application/json' }
	const key = c.env.TMDB_API_KEY ?? ''
	// v4 Read Access Token er en lang JWT; v3-nøkkel er 32 tegn
	if (key.length > 40) headers.authorization = `Bearer ${key}`
	else url.searchParams.set('api_key', key)

	const res = await fetch(url.toString(), { headers, cf: { cacheTtl: ttl, cacheEverything: true } })
	if (!res.ok) throw new Error(`TMDB ${res.status}`)
	return res.json<any>()
}

type Hit = { id: number; media_type: 'movie' | 'tv'; title: string; original_title: string | null; year: string | null; poster_path: string | null; overview: string }

// Norske, svenske og danske filmer og serier vises med originaltittelen, ikke den engelske (ønsket av eieren
// 2026-12-11, punkt 163). Gjelder søk, personsider og alle lagrede titler (vis-laget og tabellen title_en).
const NORDIC = new Set(['no', 'nb', 'nn', 'sv', 'da'])
function shownTitle(r: any, type: 'movie' | 'tv'): string {
	const orig = String((type === 'tv' ? r?.original_name : r?.original_title) ?? '').trim()
	if (orig && NORDIC.has(String(r?.original_language ?? ''))) return orig
	return String((type === 'tv' ? r?.name : r?.title) ?? '').trim() || orig
}

const hitFrom = (r: any, type: 'movie' | 'tv'): Hit => ({
	id: r.id,
	media_type: type,
	title: shownTitle(r, type),
	original_title: (type === 'tv' ? r.original_name : r.original_title) ?? null,
	year: ((type === 'tv' ? r.first_air_date : r.release_date) ?? '').slice(0, 4) || null,
	poster_path: r.poster_path ?? null,
	overview: String(r.overview ?? '').slice(0, 2000), // hele beskrivelsen (TMDB-tekster er sjelden over 1 000 tegn)
})

const IMDB_RE = /tt\d{6,10}/i
// Gyldig plakatsti: fra TMDB («/abc.jpg») eller eget cover («/api/cover/12?v=1700000000000»)
const POSTER_RE = /^(?:\/[\w.-]+|\/api\/cover\/\d+\?v=\d+)$/

// ---------- Regissør, spilletid og sjangre ----------
// Regissør(er), spilletid og sjangre til listevisninger: fra biblioteket når filmen finnes der, ellers fra tabellen `film_info`
// (punkt 180), og til slutt fra TMDB i ett oppslag (`/movie/:id?append_to_response=credits`, eller `/tv/:id` med `created_by`).
// TMDB-svar lagres i `film_info`, så de ikke hentes på nytt. Maks 15 nye TMDB-oppslag per forespørsel; resten fylles ved neste
// innlasting, eller alt på én gang med «🏷 Hent filminfo» (admin).
type FilmInfo = { director: string; runtime: number | null; genres: string } // director «A|B», genres «A | B» ('' = ingen funnet)
// Land, originalspråk og TMDB-snitt (punkt 195) lagres også i film_info, men brukes bare av statistikken (src/statistikk.ts)
const infoCache = new Map<string, FilmInfo>() // `${kind}:${id}`

// TMDB sine TV-sjangre er sammensatte («Action & Adventure», «Sci-Fi & Fantasy»); de deles, så de passer med filmsjangrene
const GENRE_SPLIT: Record<string, string[]> = {
	'Action & Adventure': ['Action', 'Adventure'],
	'Sci-Fi & Fantasy': ['Science Fiction', 'Fantasy'],
	'War & Politics': ['War', 'Politics'],
}
const tmdbGenres = (list: any[] | undefined): string =>
	[...new Set(((list ?? []) as any[]).flatMap((g) => GENRE_SPLIT[g?.name] ?? [String(g?.name ?? '').trim()]).filter(Boolean))].join(' | ')

// Kolonnene runtime, director, genres og info_at til listespørringer (Sett, Vil se, lister): biblioteket først, så film_info.
// Tabellaliaset `a` må ha tmdb_id og media_type, og spørringen må ha `filmInfoJoin(a)`.
const filmInfoCols = (a: string) => `COALESCE((SELECT MAX(l.runtime) FROM library l WHERE l.tmdb_id = ${a}.tmdb_id AND l.media_type = ${a}.media_type), fi.runtime) AS runtime,
		        COALESCE((SELECT MAX(l.director) FROM library l WHERE l.tmdb_id = ${a}.tmdb_id AND l.media_type = ${a}.media_type AND l.director <> ''), NULLIF(fi.director, '')) AS director,
		        COALESCE((SELECT MAX(l.genres) FROM library l WHERE l.tmdb_id = ${a}.tmdb_id AND l.media_type = ${a}.media_type AND l.genres <> ''), NULLIF(fi.genres, '')) AS genres,
		        fi.fetched_at AS info_at,`
const filmInfoJoin = (a: string) => `LEFT JOIN film_info fi ON fi.media_type = ${a}.media_type AND fi.tmdb_id = ${a}.tmdb_id`

async function filmInfoFor(c: Ctx, kind: 'movie' | 'tv', id: number): Promise<FilmInfo | null> {
	const key = `${kind}:${id}`
	const hit = infoCache.get(key)
	if (hit) return hit
	try {
		let names: string[], runtime: number | null, lands: string[]
		let d: any
		if (kind === 'tv') {
			d = await tmdb(c, `/tv/${id}`, {}, 86400)
			names = ((d.created_by ?? []) as any[]).map((p) => p.name)
			runtime = Number(d.episode_run_time?.[0]) || null
			lands = (d.origin_country ?? []) as string[]
		} else {
			d = await tmdb(c, `/movie/${id}`, { append_to_response: 'credits' }, 86400)
			names = ((d.credits?.crew ?? []) as any[]).filter((p) => p.job === 'Director').map((p) => p.name)
			runtime = Number(d.runtime) || null
			lands = ((d.production_countries ?? []) as any[]).map((p) => p?.iso_3166_1)
		}
		const value = { director: [...new Set(names.filter(Boolean))].join('|'), runtime, genres: tmdbGenres(d.genres) }
		// Land som ISO-koder «US|GB» ('' = ingen oppgitt), originalspråk «en», TMDB-snitt 0–10 og antall stemmer
		const countries = [...new Set(lands.map((x) => String(x ?? '').toUpperCase()).filter((x) => /^[A-Z]{2}$/.test(x)))].join('|')
		const language = /^[a-z]{2,3}$/.test(String(d.original_language ?? '')) ? String(d.original_language) : ''
		const votes = Math.max(0, Math.round(Number(d.vote_count) || 0))
		const vote = votes && Number(d.vote_average) > 0 ? Math.round(Number(d.vote_average) * 100) / 100 : null
		infoCache.set(key, value)
		await c.env.DB.prepare(
			`INSERT INTO film_info (media_type, tmdb_id, genres, director, runtime, countries, language, vote, votes, fetched_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
			 ON CONFLICT (media_type, tmdb_id) DO UPDATE SET genres = excluded.genres, director = excluded.director, runtime = excluded.runtime,
			   countries = excluded.countries, language = excluded.language, vote = excluded.vote, votes = excluded.votes, fetched_at = excluded.fetched_at`,
		)
			.bind(kind, id, value.genres, value.director, value.runtime, countries, language, vote, votes)
			.run()
			.catch(() => {})
		return value
	} catch {
		return null
	}
}

// Setter `director` («A|B»), `runtime` (minutter) og `genres` («A | B», bare der feltet finnes i raden) på rader som mangler dem.
// `idKey` er feltet med TMDB-id (`id` i søketreff, ellers `tmdb_id`). Rader med feltet `info_at` er allerede slått sammen med
// `film_info` i spørringen; har den en verdi, er filmen hentet før og hentes ikke på nytt.
async function fillDirectors(c: Ctx, rows: any[], idKey: 'id' | 'tmdb_id' = 'tmdb_id') {
	const kindOf = (r: any): 'movie' | 'tv' => (r.media_type === 'tv' ? 'tv' : 'movie')
	const lacks = (r: any) => (!r.director || !r.runtime || ('genres' in r && !r.genres)) && typeof r[idKey] === 'number' && !r.info_at
	const apply = (r: any, v: FilmInfo) => {
		if (!r.director && v.director) r.director = v.director
		if (!r.runtime && v.runtime) r.runtime = v.runtime
		if ('genres' in r && !r.genres && v.genres) r.genres = v.genres
		if ('info_at' in r) r.info_at = r.info_at || 'cache'
	}
	// Først fra film_info for rader som ikke er slått sammen med tabellen i spørringen (søk, personsider, anbefalinger)
	const unjoined = rows.filter((r) => lacks(r) && !('info_at' in r) && !infoCache.has(`${kindOf(r)}:${r[idKey]}`))
	for (const kind of ['movie', 'tv'] as const) {
		const ids = [...new Set(unjoined.filter((r) => kindOf(r) === kind).map((r) => r[idKey] as number))].slice(0, 500)
		if (!ids.length) continue
		const { results } = await c.env.DB.prepare(`SELECT tmdb_id, genres, director, runtime FROM film_info WHERE media_type = ? AND tmdb_id IN (SELECT value FROM json_each(?))`)
			.bind(kind, JSON.stringify(ids))
			.all<{ tmdb_id: number; genres: string | null; director: string | null; runtime: number | null }>()
			.catch(() => ({ results: [] as any[] }))
		for (const f of results) infoCache.set(`${kind}:${f.tmdb_id}`, { director: f.director ?? '', runtime: f.runtime ?? null, genres: f.genres ?? '' })
	}
	const todo = new Map<string, any>()
	for (const r of rows) {
		if (!lacks(r)) continue
		const k = `${kindOf(r)}:${r[idKey]}`
		if (!infoCache.has(k)) todo.set(k, r)
	}
	await Promise.all([...todo.values()].slice(0, 15).map((r) => filmInfoFor(c, kindOf(r), r[idKey])))
	for (const r of rows) {
		if (!lacks(r)) continue
		const v = infoCache.get(`${kindOf(r)}:${r[idKey]}`)
		if (v) apply(r, v)
	}
	for (const r of rows) delete r.info_at // bare til bruk her
	return rows
}

// ---------- Engelske titler ----------
// TMDB gir originaltittelen (f.eks. kinesiske tegn) når en film mangler tittel på språket man spør på.
// `englishTitle` finner en engelsk tittel: først en-US, så oversettelser, så alternative titler.
const NON_LATIN = /[^\u0000-\u024F\u2000-\u206F]/
const titleCache = new Map<string, string>() // `${kind}:${id}` -> engelsk tittel (lever så lenge Worker-instansen)

async function englishTitle(c: Ctx, kind: 'movie' | 'tv', id: number): Promise<string | null> {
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
const TITLE_MAX_AGE = '-180 days'
async function loadStoredTitles(c: Ctx, slots: TitleSlot[]) {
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
async function storeTitles(c: Ctx, slots: TitleSlot[]) {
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
type TitleSlot = { obj: any; field: string; kind: 'movie' | 'tv'; id: number }
function collectTitleSlots(node: any, out: TitleSlot[]) {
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
app.use('/api/*', async (c, next) => {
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
})

// Søk i TMDB. En IMDb-kode (tt1234567) eller IMDb-lenke slås opp direkte. mode 'multi' tar med TV-serier.
// Treffene vises med engelsk tittel (en-US). Søket kjøres også mot norske titler (nb-NO), slik at man
// finner filmen enten man søker på engelsk, norsk eller originaltittel (TMDB søker i alle titler).
async function searchTmdb(c: Ctx, q: string, mode: 'movie' | 'multi', page = '1'): Promise<Hit[]> {
	const imdb = q.match(IMDB_RE)
	if (imdb) {
		const data = await tmdb(c, `/find/${imdb[0].toLowerCase()}`, { external_source: 'imdb_id', language: 'en-US' })
		return [...(data.movie_results ?? []).map((r: any) => hitFrom(r, 'movie')), ...(data.tv_results ?? []).map((r: any) => hitFrom(r, 'tv'))]
	}
	// Film + TV: egne søk mot /search/movie og /search/tv (mer pålitelig for TV-serier enn /search/multi, som blander inn
	// personer og rangerer etter popularitet), slått sammen etter hvor godt tittelen passer og så popularitet.
	const ask = (path: string, language: string) => tmdb(c, path, { query: q, language, include_adult: 'false', page })
	const [en, nb, enTv] = await Promise.allSettled([
		ask('/search/movie', 'en-US'),
		ask('/search/movie', 'nb-NO'),
		mode === 'multi' ? ask('/search/tv', 'en-US') : Promise.resolve({ results: [] }),
	])
	if (en.status === 'rejected' && nb.status === 'rejected') throw en.reason
	const toHits = (d: any, type: 'movie' | 'tv' = 'movie'): Hit[] => ((d?.results ?? []) as any[]).map((r) => ({ ...hitFrom(r, type), pop: Number(r.popularity) || 0 }))
	const qn = norm(q)
	const fit = (h: Hit) => {
		const t = norm(h.title)
		const o = norm(h.original_title ?? '')
		return t === qn || o === qn ? 3 : t.startsWith(qn) || o.startsWith(qn) ? 2 : t.includes(qn) || o.includes(qn) ? 1 : 0
	}
	let enHits = en.status === 'fulfilled' ? toHits(en.value) : []
	if (mode === 'multi' && enTv.status === 'fulfilled')
		enHits = [...enHits, ...toHits(enTv.value, 'tv')].sort((a, b) => fit(b) - fit(a) || ((b as any).pop ?? 0) - ((a as any).pop ?? 0))
	const nbHits = nb.status === 'fulfilled' ? toHits(nb.value) : []
	const nbById = new Map(nbHits.map((h) => [`${h.media_type}:${h.id}`, h]))
	// Engelsk tittel først, men behold norsk oversikt når den finnes
	const merged: Hit[] = enHits.map((h) => ({ ...h, overview: nbById.get(`${h.media_type}:${h.id}`)?.overview || h.overview }))
	if (en.status === 'rejected') return nbHits.slice(0, 20)
	// Treff som bare kom på norsk søk: hent engelsk tittel (maks 5, for å spare oppslag)
	const seen = new Set(merged.map((h) => `${h.media_type}:${h.id}`))
	const extra = nbHits.filter((h) => !seen.has(`${h.media_type}:${h.id}`)).slice(0, 5)
	const fixed = await Promise.all(
		extra.map(async (h) => {
			try {
				const d = await tmdb(c, `/${h.media_type}/${h.id}`, { language: 'en-US' })
				return { ...h, title: (h.media_type === 'tv' ? d.name : d.title) || h.title }
			} catch {
				return h
			}
		}),
	)
	const all = [...merged, ...fixed].slice(0, 20)
	// Titler som fortsatt er originaltittel med f.eks. kinesiske tegn: finn engelsk tittel (maks 5 oppslag)
	await Promise.all(
		all
			.filter((h) => NON_LATIN.test(h.title))
			.slice(0, 5)
			.map(async (h) => {
				const t = await englishTitle(c, h.media_type, h.id)
				if (t) h.title = t
			}),
	)
	return all
}

// Legger `library_formats` på treff som finnes i biblioteket (samme TMDB-id og type), slik at klienten kan merke dem
async function withLibrary(c: Ctx, hits: Hit[]): Promise<(Hit & { library_formats: string | null; avg_rating: number | null; director: string | null; runtime: number | null })[]> {
	const ids = [...new Set(hits.map((h) => h.id))]
	if (!ids.length) return []
	// D1 tillater høyst 100 bundne parametere per spørring, så lange lister (f.eks. en regissør med over 100 filmer)
	// deles i bolker og kjøres som ett batch-kall.
	const chunks: number[][] = []
	for (let i = 0; i < ids.length; i += 90) chunks.push(ids.slice(i, i + 90))
	const marks = (n: number[]) => n.map(() => '?').join(',')
	const stmts = [
		...chunks.map((n) =>
			c.env.DB.prepare(`SELECT tmdb_id, media_type, group_concat(${ownedFormats()}, '|') AS formats, MAX(director) AS director, MAX(runtime) AS runtime FROM library WHERE tmdb_id IN (${marks(n)}) GROUP BY tmdb_id, media_type`).bind(...n),
		),
		// Snittkarakter fra brukerne i appen (1–10), for filmer noen har gitt karakter
		...chunks.map((n) =>
			c.env.DB.prepare(`SELECT tmdb_id, media_type, ROUND(AVG(rating), 1) AS avg FROM ratings WHERE tmdb_id IN (${marks(n)}) GROUP BY tmdb_id, media_type`).bind(...n),
		),
	]
	const out = await c.env.DB.batch(stmts)
	const libRows = out.slice(0, chunks.length).flatMap((r) => r.results as { tmdb_id: number; media_type: string; formats: string; director: string | null; runtime: number | null }[])
	const avgRows = out.slice(chunks.length).flatMap((r) => r.results as { tmdb_id: number; media_type: string; avg: number }[])
	const byKey = new Map(libRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.formats]))
	const dirByKey = new Map(libRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.director]))
	const rtByKey = new Map(libRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.runtime]))
	const avgByKey = new Map(avgRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.avg]))
	return hits.map((h) => ({ ...h, library_formats: byKey.get(`${h.media_type}:${h.id}`) ?? null, avg_rating: avgByKey.get(`${h.media_type}:${h.id}`) ?? null, director: dirByKey.get(`${h.media_type}:${h.id}`) || null, runtime: rtByKey.get(`${h.media_type}:${h.id}`) || null }))
}

app.get('/api/search', async (c) => {
	const q = (c.req.query('q') ?? '').trim()
	if (q.length < 2) return c.json({ results: [] })
	try {
		const hits = await searchTmdb(c, q, c.req.query('type') === 'multi' ? 'multi' : 'movie', c.req.query('page') ?? '1')
		return c.json({ results: await fillDirectors(c, await withLibrary(c, hits), 'id') })
	} catch {
		return c.json({ error: 'Søket mot TMDB feilet' }, 502)
	}
})

// Strømmetjenester i Norge (data fra JustWatch via TMDB), for film og TV
async function providers(c: Ctx, kind: 'movie' | 'tv') {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	try {
		const data = await tmdb(c, `/${kind}/${id}/watch/providers`)
		const no = data.results?.NO ?? {}
		const pick = (arr: any[] | undefined) => (arr ?? []).map((p) => ({ id: p.provider_id, name: p.provider_name, logo_path: p.logo_path }))
		return c.json({
			link: no.link ?? null,
			flatrate: pick(no.flatrate),
			free: pick(no.free),
			ads: pick(no.ads),
			rent: pick(no.rent),
			buy: pick(no.buy),
		})
	} catch {
		return c.json({ error: 'Kunne ikke hente strømmetjenester' }, 502)
	}
}
// Regissører: søk på navn, og filmene til én regissør (TMDB), sortert etter år.
type PersonHit = { id: number; name: string; role: Role | 'all'; profile_path: string | null; known_for: string[]; count?: number; in_library?: number; in_library_by?: Record<string, number> }
// Personsider: regi, skuespill, foto og manus. `role` styrer hvilke filmer som tas med fra personens filmografi.
// «all» (alle roller) tas imot av /api/director og bibliotekfilteret, ved siden av de fire rollene.
type Role = 'director' | 'actor' | 'photo' | 'writer'
const ROLES: Role[] = ['director', 'actor', 'photo', 'writer']
const ROLE_DEPT: Record<Role, string> = { director: 'Directing', actor: 'Acting', photo: 'Camera', writer: 'Writing' }
const DEPT_ROLE: Record<string, Role> = { Directing: 'director', Acting: 'actor', Camera: 'photo', Writing: 'writer' }
const WRITER_JOBS = ['Screenplay', 'Writer', 'Story', 'Novel', 'Author', 'Characters']
const asRole = (r: unknown): Role => (r === 'actor' || r === 'photo' || r === 'writer' ? r : 'director')
// Personene med rollen i en films medvirkende (cast for skuespillere, ellers crew med riktig jobb)
function peopleInRole(cr: any, role: Role): any[] {
	if (role === 'actor') return (cr.cast ?? []) as any[]
	const crew = (cr.crew ?? []) as any[]
	if (role === 'photo') return crew.filter((p) => p.job === 'Director of Photography')
	if (role === 'writer') return crew.filter((p) => WRITER_JOBS.includes(p.job))
	return crew.filter((p) => p.job === 'Director')
}

app.get('/api/search/people', async (c) => {
	const q = (c.req.query('q') ?? '').trim()
	if (q.length < 3 || IMDB_RE.test(q)) return c.json({ results: [] })
	try {
		const d = await tmdb(c, '/search/person', { query: q, language: 'en-US', include_adult: 'false' }, 3600)
		const people = ((d.results ?? []) as any[]).filter((p) => DEPT_ROLE[p.known_for_department]).slice(0, 5)
		// Én rad per rolle personen har (f.eks. Clint Eastwood: skuespiller, regissør), flest filmer først.
		// Filmografien slås opp for de tre første treffene; resten får bare hovedrollen sin.
		const filmIds = new Map<PersonHit, number[]>()
		const expanded = await Promise.all(
			people.map(async (p, i): Promise<PersonHit[]> => {
				const main: PersonHit = {
					id: p.id,
					name: p.name,
					role: DEPT_ROLE[p.known_for_department],
					profile_path: p.profile_path ?? null,
					known_for: ((p.known_for ?? []) as any[]).map((k) => k.title ?? k.name).filter(Boolean).slice(0, 3),
				}
				if (i >= 3) return [main]
				try {
					const cr = await tmdb(c, `/person/${p.id}/movie_credits`, { language: 'en-US' }, 86400)
					const rows: PersonHit[] = []
					const all = new Map<number, any>()
					const knownFor = (films: Map<number, any>) =>
						[...films.values()]
							.sort((a, b) => (Number(b.vote_count) || 0) - (Number(a.vote_count) || 0))
							.map((f) => shownTitle(f, 'movie'))
							.filter(Boolean)
							.slice(0, 3)
					for (const role of ROLES) {
						const films = new Map<number, any>()
						for (const f of peopleInRole(cr, role)) if (f?.id && !films.has(f.id)) (films.set(f.id, f), all.set(f.id, f))
						if (!films.size) continue
						rows.push({ ...main, role, count: films.size, known_for: knownFor(films) })
					}
					rows.sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
					// Flere roller: egen rad øverst med alle filmene personen har vært med på
					if (rows.length > 1) rows.unshift({ ...main, role: 'all', count: all.size, known_for: knownFor(all) })
					// Film-id-ene per rad, så «i biblioteket» telles mot biblioteket som på personsiden
					for (const r of rows) filmIds.set(r, r.role === 'all' ? [...all.keys()] : peopleInRole(cr, r.role as Role).map((f) => f?.id).filter(Boolean))
					return rows.length ? rows : [main]
				} catch {
					return [main]
				}
			}),
		)
		const results = expanded.flat()
		// Hvor mange av filmene som står i bibliotekene, per person, rolle og eier (punkt 165: `in_library_by` { eier: antall },
		// samme telling som personsiden). Først fra medvirkende i bibliotekene («Hent medvirkende»).
		if (results.length) {
			type Cnt = { person_id: number; role: string; owner: string; n: number }
			// library_people knyttet til bibliotekraden: episoderader peker på library.id, de andre på TMDB-id + type
			const join = `FROM library_people lp JOIN library lo ON (lp.media_type = 'episode' AND lo.id = lp.tmdb_id)
				OR (lp.media_type <> 'episode' AND lo.tmdb_id = lp.tmdb_id AND lo.media_type = lp.media_type)`
			const perOwner = (extra: string) =>
				`SELECT lp.person_id, lp.role, lo.owner, COUNT(DISTINCT lp.media_type || lp.tmdb_id) AS n ${join}
				  WHERE lp.person_id IN (SELECT value FROM json_each(?1))${extra} GROUP BY lp.person_id, lp.role, lo.owner
				 UNION ALL
				 SELECT lp.person_id, 'all', lo.owner, COUNT(DISTINCT lp.media_type || lp.tmdb_id) ${join}
				  WHERE lp.person_id IN (SELECT value FROM json_each(?1))${extra} GROUP BY lp.person_id, lo.owner`
			const byKey = (rows: Cnt[]) => {
				const m = new Map<string, Record<string, number>>()
				for (const r of rows) {
					const k = `${r.person_id}:${r.role}`
					m.set(k, { ...(m.get(k) ?? {}), [r.owner]: r.n })
				}
				return m
			}
			const { results: inLib } = await c.env.DB.prepare(perOwner(''))
				.bind(JSON.stringify([...new Set(results.map((r) => r.id))]))
				.all<Cnt>()
				.catch(() => ({ results: [] as Cnt[] }))
			const m = byKey(inLib)
			const total = (o: Record<string, number>) => Object.values(o).reduce((a, n) => a + n, 0)
			for (const r of results) {
				r.in_library_by = m.get(`${r.id}:${r.role}`) ?? {}
				r.in_library = total(r.in_library_by)
			}
			// Har vi filmografien fra TMDB (de tre første treffene), telles det som på personsiden: filmene som står i
			// bibliotekene med samme TMDB-id. Da stemmer tallet også for filmer som ikke har fått medvirkende ennå.
			const ids = [...new Set([...filmIds.values()].flat())]
			if (ids.length) {
				const chunks: number[][] = []
				for (let i = 0; i < ids.length; i += 90) chunks.push(ids.slice(i, i + 90))
				const owned = new Map<string, Set<number>>()
				try {
					const out = await c.env.DB.batch(
						chunks.map((n) => c.env.DB.prepare(`SELECT DISTINCT owner, tmdb_id FROM library WHERE media_type = 'movie' AND tmdb_id IN (${n.map(() => '?').join(',')})`).bind(...n)),
					)
					for (const r of out)
						for (const x of r.results as { owner: string; tmdb_id: number }[]) owned.set(x.owner, (owned.get(x.owner) ?? new Set()).add(x.tmdb_id))
					// Filmer koblet til en TV-episode finnes ikke i filmografien; de telles fra medvirkende i bibliotekene
					const { results: eps } = await c.env.DB.prepare(perOwner(" AND lp.media_type = 'episode'"))
						.bind(JSON.stringify([...new Set([...filmIds.keys()].map((r) => r.id))]))
						.all<Cnt>()
					const epN = byKey(eps)
					for (const [r, list] of filmIds) {
						const by: Record<string, number> = {}
						const ep = epN.get(`${r.id}:${r.role}`) ?? {}
						for (const o of new Set([...owned.keys(), ...Object.keys(ep)])) {
							const n = new Set(list.filter((id) => owned.get(o)?.has(id))).size + (ep[o] ?? 0)
							if (n) by[o] = n
						}
						r.in_library_by = by
						r.in_library = total(by)
					}
				} catch {}
			}
		}
		return c.json({ results })
	} catch {
		return c.json({ results: [] })
	}
})

app.get('/api/director', async (c) => {
	let id = Math.trunc(Number(c.req.query('id'))) || 0
	const name = (c.req.query('name') ?? '').trim()
	const filmId = Math.trunc(Number(c.req.query('film'))) || 0
	const all = c.req.query('role') === 'all' // alle roller, hver film merket med rollene
	// hint: rollen navnet ble trykket fra (f.eks. skuespiller i filmvinduet); brukes til å finne riktig person når role=all
	const role = asRole(all ? c.req.query('hint') : c.req.query('role'))
	const roles: Role[] = all ? [role, ...ROLES.filter((r) => r !== role)] : [role]
	if (!id && name.length < 2) return c.json({ error: 'Mangler navn' }, 400)
	// Navn sammenlignes uten store/små bokstaver, aksenter og tegnsetting («Issa López» = «issa lopez»)
	const norm = (n: unknown) => String(n ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
	const last = (n: string) => norm(n).split(' ').pop() ?? ''
	try {
		if (!id && filmId && c.req.query('kind') !== 'tv') {
			// Trykket fra en film: finn regissøren i filmens medvirkende. Sikrere enn navnesøk når navnet i
			// biblioteket skrives annerledes enn hos TMDB (f.eks. «Thomas McCarthy» / «Tom McCarthy»).
			try {
				const cr = await tmdb(c, `/movie/${filmId}/credits`, {}, 86400)
				const dirs = roles.flatMap((r) => peopleInRole(cr, r))
				const person = dirs.find((p) => norm(p.name) === norm(name)) ?? dirs.find((p) => last(p.name) === last(name)) ?? (dirs.length === 1 ? dirs[0] : null)
				if (person) id = person.id
			} catch {}
		}
		if (!id) {
			// Uten id: finn regissøren på navn (helst med regi som hovedyrke og eksakt navn)
			const s = await tmdb(c, '/search/person', { query: name, language: 'en-US', include_adult: 'false' }, 86400)
			const list = (s.results ?? []) as any[]
			const dirs = list.filter((p) => p.known_for_department === ROLE_DEPT[role])
			const exact = (a: any[]) => a.find((p) => norm(p.name) === norm(name))
			const person = exact(dirs) ?? dirs[0] ?? exact(list) ?? list[0]
			if (!person) return c.json({ error: 'Fant ikke personen' }, 404)
			id = person.id
		}
		const [p, cr] = await Promise.all([
			tmdb(c, `/person/${id}`, { language: 'en-US' }, 86400),
			tmdb(c, `/person/${id}/movie_credits`, { language: 'en-US' }, 86400),
		])
		type PersonFilm = Hit & { as?: string | null; roles: Role[]; character?: string | null; jobs?: string | null }
		const byId = new Map<number, PersonFilm>()
		const jobs = new Map<number, string[]>() // manus: alle jobbene per film («Screenplay, Novel»)
		for (const r of roles) {
			for (const f of peopleInRole(cr, r)) {
				if (!f?.id) continue
				let h = byId.get(f.id)
				if (!h) {
					h = {
						id: f.id,
						media_type: 'movie',
						title: shownTitle(f, 'movie'),
						original_title: f.original_title ?? null,
						year: String(f.release_date ?? '').slice(0, 4) || null,
						poster_path: f.poster_path ?? null,
						overview: '',
						roles: [],
					}
					byId.set(f.id, h)
				}
				if (!h.roles.includes(r)) h.roles.push(r)
				if (r === 'actor' && !h.character) h.character = f.character || null
				if (r === 'writer') jobs.set(f.id, [...(jobs.get(f.id) ?? []), f.job])
			}
		}
		const hits = [...byId.values()]
		for (const h of hits) {
			if (jobs.has(h.id)) h.jobs = [...new Set(jobs.get(h.id))].join(', ')
			// Én rolle: «som …» eller manusjobbene, som før
			if (!all) h.as = role === 'actor' ? h.character ?? null : role === 'writer' ? h.jobs ?? null : null
		}
		// Nyeste først; filmer uten år til slutt
		hits.sort((a, b) => (b.year ?? '').localeCompare(a.year ?? '') || a.title.localeCompare(b.title))
		const films = await fillDirectors(c, await withLibrary(c, hits.slice(0, 200)), 'id')
		return c.json({ role: all ? 'all' : role, person: { id, name: p.name, profile_path: p.profile_path ?? null, born: p.birthday ?? null, place: p.place_of_birth ?? null }, films })
	} catch {
		return c.json({ error: 'Kunne ikke hente personen' }, 502)
	}
})

// Medvirkende: regissør, foto, manus og de ti første skuespillerne (TMDB credits)
async function credits(c: Ctx, kind: 'movie' | 'tv') {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	try {
		const uniq = (a: (string | undefined)[]) => [...new Set(a.filter((n): n is string => !!n))]
		let directors: string[], photo: string[], writers: string[], cast: { name: string; character: string | null }[]
		if (kind === 'tv') {
			const d = await tmdb(c, `/tv/${id}/aggregate_credits`, {}, 86400)
			const crewWith = (...jobs: string[]) =>
				uniq(((d.crew ?? []) as any[]).filter((p) => (p.jobs ?? []).some((j: any) => jobs.includes(j.job))).map((p) => p.name))
			directors = crewWith('Director')
			photo = crewWith('Director of Photography')
			writers = crewWith('Writer', 'Screenplay', 'Story', 'Creator')
			cast = ((d.cast ?? []) as any[]).slice(0, 10).map((p) => ({ name: p.name, character: p.roles?.[0]?.character || null }))
		} else {
			const d = await tmdb(c, `/movie/${id}/credits`, {}, 86400)
			const crewWith = (...jobs: string[]) => uniq(((d.crew ?? []) as any[]).filter((p) => jobs.includes(p.job)).map((p) => p.name))
			directors = crewWith('Director')
			photo = crewWith('Director of Photography')
			writers = crewWith('Screenplay', 'Writer', 'Story', 'Novel')
			cast = ((d.cast ?? []) as any[]).slice(0, 10).map((p) => ({ name: p.name, character: p.character || null }))
		}
		// Sjangre (punkt 180): fra film_info/TMDB (samme oppslag som i listene), «A | B» som liste
		const info = await filmInfoFor(c, kind, id)
		const genres = String(info?.genres ?? '').split('|').map((g) => g.trim()).filter(Boolean)
		return c.json({ directors, photo, writers, cast, genres })
	} catch {
		return c.json({ error: 'Kunne ikke hente medvirkende' }, 502)
	}
}
app.get('/api/movie/:id/credits', (c) => credits(c, 'movie'))
app.get('/api/tv/:id/credits', (c) => credits(c, 'tv'))

app.get('/api/movie/:id/providers', (c) => providers(c, 'movie'))
app.get('/api/tv/:id/providers', (c) => providers(c, 'tv'))

/* ---------- Anbefalinger (D1) ---------- */

app.get('/api/recommendations', async (c) => {
	const tmdbId = c.req.query('tmdb_id')
	const limit = Math.min(Math.max(Number(c.req.query('limit')) || 100, 1), 200)
	const offset = Math.max(Number(c.req.query('offset')) || 0, 0)

	const select = `SELECT r.*, (SELECT group_concat(${ownedFormats('l.')}, '|') FROM library l WHERE l.tmdb_id = r.tmdb_id AND l.media_type = 'movie') AS library_formats, (SELECT MAX(l.runtime) FROM library l WHERE l.tmdb_id = r.tmdb_id AND l.media_type = 'movie') AS runtime, (SELECT MAX(l.director) FROM library l WHERE l.tmdb_id = r.tmdb_id AND l.media_type = 'movie' AND l.director <> '') AS director, (SELECT COUNT(*) FROM rec_comments cm WHERE cm.rec_id = r.id) AS comment_count FROM recommendations r`
	const stmt = tmdbId
		? c.env.DB.prepare(`${select} WHERE r.tmdb_id = ? ORDER BY r.created_at DESC LIMIT ? OFFSET ?`).bind(Number(tmdbId), limit, offset)
		: c.env.DB.prepare(`${select} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?`).bind(limit, offset)
	const { results } = await stmt.all()
	await fillDirectors(c, results)
	return c.json({ results })
})

// Karakter 1–10 i halve steg (10 stjerner med halve). Kolonnen er INTEGER, men SQLite/D1 lagrer 7.5 som desimaltall og CHECK 1–10 holder.
const validRating = (r: number) => Number.isInteger(r * 2) && r >= 1 && r <= 10

app.post('/api/recommendations', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)

	const tmdb_id = Number(b.tmdb_id)
	const title = String(b.title ?? '').trim()
	const username = String(b.username ?? '').trim()
	const rating = Number(b.rating)
	const comment = String(b.comment ?? '').trim()
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null

	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	if (!getUsers(c.env).includes(username)) return c.json({ error: 'Ukjent navn' }, 400)
	// Uten admin kan man bare anbefale som seg selv
	if (!(await isAdmin(c))) {
		const me = await getIdentity(c)
		if (!me) return c.json({ error: 'Velg navnet ditt først' }, 403)
		if (username !== me) return c.json({ error: `Du kan bare anbefale som ${me}` }, 403)
	}
	if (!validRating(rating)) return c.json({ error: 'Karakter må være 1–10, i halve steg' }, 400)
	if (comment.length > 1000) return c.json({ error: 'Kommentaren er for lang (maks 1000 tegn)' }, 400)

	await c.env.DB.prepare(
		`INSERT INTO recommendations (tmdb_id, title, poster_path, username, rating, comment)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (tmdb_id, username) DO UPDATE SET
       title = excluded.title,
       poster_path = excluded.poster_path,
       rating = excluded.rating,
       comment = excluded.comment,
       created_at = datetime('now')`,
	)
		.bind(tmdb_id, title, poster_path, username, rating, comment || null)
		.run()
	// Karakteren i anbefalingen er også brukerens karakter på filmen
	await c.env.DB.prepare(
		`INSERT INTO ratings (tmdb_id, media_type, title, poster_path, username, rating) VALUES (?, 'movie', ?, ?, ?, ?)
		 ON CONFLICT (tmdb_id, media_type, username) DO UPDATE SET title = excluded.title, poster_path = excluded.poster_path, rating = excluded.rating, updated_at = datetime('now')`,
	)
		.bind(tmdb_id, title, poster_path, username, rating)
		.run()
	await markSeen(c, { tmdb_id, media_type: 'movie', title, year: yearOf(b.year), poster_path, username })

	return c.json({ ok: true }, 201)
})

app.delete('/api/recommendations/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	// Admin kan slette alle. Andre kan bare slette egne (tillitsbasert på navn).
	if (await isAdmin(c)) {
		const res = await c.env.DB.prepare(`DELETE FROM recommendations WHERE id = ?`).bind(id).run()
		if (res.meta.changes) await c.env.DB.prepare(`DELETE FROM rec_comments WHERE rec_id = ?`).bind(id).run()
		return c.json({ ok: true, deleted: res.meta.changes })
	}
	const username = await getIdentity(c)
	if (!username) return c.json({ error: 'Velg navnet ditt først' }, 403)
	const res = await c.env.DB.prepare(`DELETE FROM recommendations WHERE id = ? AND username = ?`).bind(id, username).run()
	if (res.meta.changes) await c.env.DB.prepare(`DELETE FROM rec_comments WHERE rec_id = ?`).bind(id).run()
	return c.json({ ok: true, deleted: res.meta.changes })
})

/* ---------- Karakterer (1–10, alle brukere, film og TV) ---------- */

// «Vil se» kan også ha filmer man har sett (for å se dem igjen). Filmen fjernes fra «Vil se» når
// (a) den blir sett for første gang (ingen «sett» eller karakter fra før), eller
// (b) det kommer en visning med dato samme dag eller etter at filmen ble lagt på listen (`sinceDay`, YYYY-MM-DD).
// Må kjøres FØR raden i seen_films legges inn (i samme batch), ellers ser (a) filmen som sett allerede.
const unwantStmt = (c: Ctx, tmdb_id: number, media_type: string, username: string, sinceDay: string | null = null) =>
	c.env.DB.prepare(
		`DELETE FROM watchlist WHERE tmdb_id = ?1 AND media_type = ?2 AND username = ?3 AND (
		   (NOT EXISTS (SELECT 1 FROM seen_films s WHERE s.tmdb_id = ?1 AND s.media_type = ?2 AND s.username = ?3)
		    AND NOT EXISTS (SELECT 1 FROM ratings r WHERE r.tmdb_id = ?1 AND r.media_type = ?2 AND r.username = ?3))
		   OR (?4 IS NOT NULL AND substr(added_at, 1, 10) <= ?4))`,
	).bind(tmdb_id, media_type, username, sinceDay)

// Å gi karakter regnes alltid som å ha sett filmen
// Merker som sett, og fjerner filmen fra personens «Vil se» hvis den ikke var sett før (som Letterboxd).
// Står en film man alt har sett på «Vil se», blir den stående til man legger inn en ny visning.
const markSeen = (c: Ctx, f: { tmdb_id: number; media_type: string; title: string; year: string | null; poster_path: string | null; username: string }) =>
	c.env.DB.batch([
		unwantStmt(c, f.tmdb_id, f.media_type, f.username),
		c.env.DB.prepare(`INSERT OR IGNORE INTO seen_films (tmdb_id, media_type, title, year, poster_path, username) VALUES (?, ?, ?, ?, ?, ?)`).bind(
			f.tmdb_id,
			f.media_type,
			f.title,
			f.year,
			f.poster_path,
			f.username,
		),
	])
const yearOf = (v: unknown) => String(v ?? '').trim().slice(0, 4) || null
// Hvordan filmen ble sett (valgfritt)
const SEEN_HOW = ['kino', 'streaming', 'bluray', '4k', 'dvd', 'fil', 'tv', 'annet']

app.get('/api/ratings', async (c) => {
	const tmdbId = Number(c.req.query('tmdb_id'))
	const mediaType = c.req.query('media_type') === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdbId) || tmdbId <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	const { results } = await c.env.DB.prepare(`SELECT username, rating FROM ratings WHERE tmdb_id = ? AND media_type = ? ORDER BY updated_at DESC, id DESC`)
		.bind(tmdbId, mediaType)
		.all<{ username: string; rating: number }>()
	const count = results.length
	const avg = count ? Math.round((results.reduce((a, r) => a + r.rating, 0) / count) * 10) / 10 : null
	// Hvem har sett filmen (avkrysset «sett» eller gitt karakter)
	const { results: seenRows } = await c.env.DB.prepare(`SELECT username FROM seen_films WHERE tmdb_id = ? AND media_type = ?`)
		.bind(tmdbId, mediaType)
		.all<{ username: string }>()
	const { results: viewings } = await c.env.DB.prepare(
		`SELECT id, username, how, seen_on FROM viewings WHERE tmdb_id = ? AND media_type = ? ORDER BY COALESCE(seen_on, '') DESC, id DESC`,
	)
		.bind(tmdbId, mediaType)
		.all<{ id: number; username: string; how: string | null; seen_on: string | null }>()
	const seen = [...new Set([...seenRows.map((r) => r.username), ...results.map((r) => r.username)])]
	const { results: wantRows } = await c.env.DB.prepare(`SELECT username FROM watchlist WHERE tmdb_id = ? AND media_type = ?`)
		.bind(tmdbId, mediaType)
		.all<{ username: string }>()
	return c.json({ results, count, avg, seen, viewings, want: wantRows.map((r) => r.username) })
})

// Gi (eller fjern, med rating: null) din karakter på en film eller serie
app.post('/api/ratings', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const tmdb_id = Number(b.tmdb_id)
	const media_type = b.media_type === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)

	if (b.rating === null || b.rating === 0) {
		// Har du en anbefaling på filmen, hører karakteren til den. Slett anbefalingen først.
		if (media_type === 'movie') {
			const rec = await c.env.DB.prepare(`SELECT 1 AS ok FROM recommendations WHERE tmdb_id = ? AND username = ?`).bind(tmdb_id, who.user).first()
			if (rec) return c.json({ error: 'Du har en anbefaling på denne filmen. Endre karakteren der, eller slett anbefalingen først.' }, 400)
		}
		await c.env.DB.prepare(`DELETE FROM ratings WHERE tmdb_id = ? AND media_type = ? AND username = ?`).bind(tmdb_id, media_type, who.user).run()
		return c.json({ ok: true })
	}

	const rating = Number(b.rating)
	const title = String(b.title ?? '').trim()
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	if (!validRating(rating)) return c.json({ error: 'Karakter må være 1–10, i halve steg' }, 400)
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	await c.env.DB.prepare(
		`INSERT INTO ratings (tmdb_id, media_type, title, poster_path, username, rating) VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT (tmdb_id, media_type, username) DO UPDATE SET title = excluded.title, poster_path = excluded.poster_path, rating = excluded.rating, updated_at = datetime('now')`,
	)
		.bind(tmdb_id, media_type, title, poster_path, who.user, rating)
		.run()
	await markSeen(c, { tmdb_id, media_type, title, year: yearOf(b.year), poster_path, username: who.user })
	// Hold en eventuell anbefaling i samsvar med karakteren
	if (media_type === 'movie') {
		await c.env.DB.prepare(`UPDATE recommendations SET rating = ? WHERE tmdb_id = ? AND username = ?`).bind(rating, tmdb_id, who.user).run()
	}
	return c.json({ ok: true })
})

/* ---------- Sett film (uten karakter) og oversikt per bruker ---------- */

// Kryss av (seen: true) eller fjern (seen: false) «sett». Har du gitt karakter, må den fjernes først.
app.post('/api/seen', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const tmdb_id = Number(b.tmdb_id)
	const media_type = b.media_type === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)

	if (b.seen === false) {
		const rated = await c.env.DB.prepare(`SELECT 1 AS ok FROM ratings WHERE tmdb_id = ? AND media_type = ? AND username = ?`).bind(tmdb_id, media_type, who.user).first()
		if (rated) return c.json({ error: 'Du har gitt karakter på denne. Fjern karakteren først.' }, 400)
		await c.env.DB.prepare(`DELETE FROM seen_films WHERE tmdb_id = ? AND media_type = ? AND username = ?`).bind(tmdb_id, media_type, who.user).run()
		return c.json({ ok: true })
	}

	const title = String(b.title ?? '').trim()
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	await markSeen(c, { tmdb_id, media_type, title, year: yearOf(b.year), poster_path, username: who.user })
	return c.json({ ok: true })
})

// Visninger: en film kan sees flere ganger, hver med egen måte (how) og dato (seen_on). Å legge til en visning markerer filmen som sett.
function viewingFields(b: { how?: unknown; seen_on?: unknown }): { how: string | null; seen_on: string | null } | string {
	const how = b.how ? String(b.how) : null
	if (how && !SEEN_HOW.includes(how)) return 'Ugyldig valg for hvordan filmen ble sett'
	const seen_on = b.seen_on ? String(b.seen_on) : null
	if (seen_on && (!/^\d{4}-\d{2}-\d{2}$/.test(seen_on) || Number.isNaN(Date.parse(seen_on)))) return 'Ugyldig dato'
	if (seen_on && (Number(seen_on.slice(0, 4)) < 1900 || Number(seen_on.slice(0, 4)) > new Date().getFullYear() + 1)) return 'Ugyldig år'
	return { how, seen_on }
}

app.post('/api/viewings', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const tmdb_id = Number(b.tmdb_id)
	const media_type = b.media_type === 'tv' ? 'tv' : 'movie'
	const title = String(b.title ?? '').trim()
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	const f = viewingFields(b)
	if (typeof f === 'string') return c.json({ error: f }, 400)
	const count = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM viewings WHERE tmdb_id = ? AND media_type = ? AND username = ?`)
		.bind(tmdb_id, media_type, who.user)
		.first<{ n: number }>()
	if ((count?.n ?? 0) >= 50) return c.json({ error: 'For mange visninger på samme film (maks 50)' }, 400)
	// En ny visning fjerner filmen fra «Vil se», også om den var sett før (den er registrert etter at filmen kom på listen)
	await c.env.DB.prepare(`DELETE FROM watchlist WHERE tmdb_id = ? AND media_type = ? AND username = ?`).bind(tmdb_id, media_type, who.user).run()
	await markSeen(c, { tmdb_id, media_type, title, year: yearOf(b.year), poster_path, username: who.user })
	const res = await c.env.DB.prepare(`INSERT INTO viewings (tmdb_id, media_type, username, how, seen_on) VALUES (?, ?, ?, ?, ?)`)
		.bind(tmdb_id, media_type, who.user, f.how, f.seen_on)
		.run()
	return c.json({ ok: true, id: res.meta.last_row_id }, 201)
})

// Egne visninger kan endres og slettes av eier, alle av admin
async function ownViewing(c: Ctx, id: number) {
	const row = await c.env.DB.prepare(`SELECT id, username FROM viewings WHERE id = ?`).bind(id).first<{ id: number; username: string }>()
	if (!row) return { error: 'Visningen finnes ikke', status: 404 as const }
	if (!(await isAdmin(c)) && (await getIdentity(c)) !== row.username) return { error: 'Bare eieren kan endre visningen', status: 403 as const }
	return { row }
}

app.patch('/api/viewings/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const own = await ownViewing(c, id)
	if ('error' in own) return c.json({ error: own.error }, own.status)
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const f = viewingFields(b)
	if (typeof f === 'string') return c.json({ error: f }, 400)
	await c.env.DB.prepare(`UPDATE viewings SET how = ?, seen_on = ? WHERE id = ?`).bind(f.how, f.seen_on, id).run()
	return c.json({ ok: true })
})

app.delete('/api/viewings/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const own = await ownViewing(c, id)
	if ('error' in own) return c.json({ error: own.error }, own.status)
	await c.env.DB.prepare(`DELETE FROM viewings WHERE id = ?`).bind(id).run()
	return c.json({ ok: true })
})

// Alle filmer en bruker har sett, med karakter hvis gitt. Åpent for alle innloggede.
app.get('/api/films/:username', async (c) => {
	const name = c.req.param('username')
	if (!getUsers(c.env).includes(name)) return c.json({ error: 'Ukjent navn' }, 400)
	// ?summary=1: bare tall og fire plakater (til «Sett»-kortet i Lister), uten å hente alle filmene
	if (c.req.query('summary') === '1') {
		const [sum, posters] = await Promise.all([
			c.env.DB.prepare(
				`SELECT COUNT(*) AS n, COUNT(r.rating) AS rated, ROUND(AVG(r.rating), 1) AS avg FROM seen_films s
				 LEFT JOIN ratings r ON r.tmdb_id = s.tmdb_id AND r.media_type = s.media_type AND r.username = s.username WHERE s.username = ?`,
			)
				.bind(name)
				.first<{ n: number; rated: number; avg: number | null }>(),
			c.env.DB.prepare(`SELECT poster_path FROM seen_films WHERE username = ? AND poster_path IS NOT NULL ORDER BY seen_at DESC, id DESC LIMIT 4`)
				.bind(name)
				.all<{ poster_path: string }>(),
		])
		return c.json({ count: sum?.n ?? 0, rated: sum?.rated ?? 0, avg: sum?.avg ?? null, posters: posters.results.map((p) => p.poster_path) })
	}
	// ?limit=&offset=: én side om gangen (punkt 182). Appen henter de 200 nyeste først og resten etterpå, så første visning
	// kommer raskt også med 8 000+ filmer. Uten limit kommer alle. Sorteringen (siste visning, ellers dagen den ble markert)
	// gjøres i SQL, så sidene henger sammen.
	const limit = Math.min(Math.max(Number(c.req.query('limit')) || 0, 0), 20000) || 20000
	const offset = Math.max(Number(c.req.query('offset')) || 0, 0)
	const [films, views, sum] = await Promise.all([
		c.env.DB.prepare(
			`WITH s AS (
			   SELECT s.*, COALESCE((SELECT MAX(v.seen_on) FROM viewings v WHERE v.tmdb_id = s.tmdb_id AND v.media_type = s.media_type
			                           AND v.username = s.username AND v.seen_on IS NOT NULL), substr(s.seen_at, 1, 10)) AS date
			   FROM seen_films s WHERE s.username = ? ORDER BY date DESC, s.id DESC LIMIT ? OFFSET ?
			 )
			 SELECT s.id, s.tmdb_id, s.media_type, s.title, s.year, s.poster_path, substr(s.seen_at, 1, 10) AS seen_day, s.date, r.rating,
			        ${filmInfoCols('s')}
			        (SELECT group_concat(${ownedFormats('l.')}, '|') FROM library l WHERE l.tmdb_id = s.tmdb_id AND l.media_type = s.media_type) AS library_formats
			 FROM s ${filmInfoJoin('s')}
			 LEFT JOIN ratings r ON r.tmdb_id = s.tmdb_id AND r.media_type = s.media_type AND r.username = s.username
			 ORDER BY s.date DESC, s.id DESC`,
		)
			.bind(name, limit, offset)
			.all<any>(),
		c.env.DB.prepare(`SELECT id, tmdb_id, media_type, how, seen_on FROM viewings WHERE username = ? ORDER BY COALESCE(seen_on, '') DESC, id DESC`)
			.bind(name)
			.all<{ id: number; tmdb_id: number; media_type: string; how: string | null; seen_on: string | null }>(),
		// Totalt antall og antall med karakter, så appen kan vise riktige tall før alle sidene er hentet
		c.env.DB.prepare(
			`SELECT COUNT(*) AS n, COUNT(r.rating) AS rated FROM seen_films s
			 LEFT JOIN ratings r ON r.tmdb_id = s.tmdb_id AND r.media_type = s.media_type AND r.username = s.username WHERE s.username = ?`,
		)
			.bind(name)
			.first<{ n: number; rated: number }>(),
	])
	const byFilm = new Map<string, typeof views.results>()
	for (const v of views.results) {
		const k = `${v.media_type}:${v.tmdb_id}`
		byFilm.set(k, [...(byFilm.get(k) ?? []), v])
	}
	// `date` = siste visningsdato, ellers dagen filmen ble markert som sett. Nyeste først (sortert i SQL).
	const results = films.results.map((f) => ({ ...f, viewings: byFilm.get(`${f.media_type}:${f.tmdb_id}`) ?? [] }))
	await fillDirectors(c, results)
	return c.json({ results, total: sum?.n ?? results.length, rated: sum?.rated ?? 0, offset })
})

/* ---------- Kommentarer på anbefalinger ---------- */

const MAX_COMMENT = 500

app.get('/api/recommendations/:id/comments', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const { results } = await c.env.DB.prepare(`SELECT id, rec_id, username, body, created_at FROM rec_comments WHERE rec_id = ? ORDER BY created_at, id`)
		.bind(id)
		.all()
	return c.json({ results })
})

app.post('/api/recommendations/:id/comments', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const b = await c.req.json<{ username?: string; body?: string }>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const body = String(b.body ?? '').trim()
	if (!body) return c.json({ error: 'Skriv en kommentar først' }, 400)
	if (body.length > MAX_COMMENT) return c.json({ error: `Kommentaren er for lang (maks ${MAX_COMMENT} tegn)` }, 400)
	const exists = await c.env.DB.prepare(`SELECT 1 AS ok FROM recommendations WHERE id = ?`).bind(id).first()
	if (!exists) return c.json({ error: 'Anbefalingen finnes ikke lenger' }, 404)
	await c.env.DB.prepare(`INSERT INTO rec_comments (rec_id, username, body) VALUES (?, ?, ?)`).bind(id, who.user, body).run()
	return c.json({ ok: true }, 201)
})

// Egne kommentarer kan slettes av eier, alle av admin
app.delete('/api/comments/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	if (await isAdmin(c)) {
		const res = await c.env.DB.prepare(`DELETE FROM rec_comments WHERE id = ?`).bind(id).run()
		return c.json({ ok: true, deleted: res.meta.changes })
	}
	const me = await getIdentity(c)
	if (!me) return c.json({ error: 'Velg navnet ditt først' }, 403)
	const res = await c.env.DB.prepare(`DELETE FROM rec_comments WHERE id = ? AND username = ?`).bind(id, me).run()
	return c.json({ ok: true, deleted: res.meta.changes })
})

/* ---------- Kommentarer på filmer, uten anbefaling (punkt 173) ---------- */
// Alle innloggede ser og skriver. Bare den som skrev kommentaren (og admin) kan slette den.

const MAX_FILM_COMMENT = 1000

app.get('/api/film-comments', async (c) => {
	const tmdb_id = Number(c.req.query('tmdb_id'))
	const mt = c.req.query('media_type') === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const { results } = await c.env.DB.prepare(
		`SELECT id, username, body, created_at FROM film_comments WHERE tmdb_id = ? AND media_type = ? ORDER BY created_at, id`,
	)
		.bind(tmdb_id, mt)
		.all()
	return c.json({ results })
})

app.post('/api/film-comments', async (c) => {
	const b = await c.req.json<{ tmdb_id?: number; media_type?: string; username?: string; body?: string }>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const tmdb_id = Number(b.tmdb_id)
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	const mt = b.media_type === 'tv' ? 'tv' : 'movie'
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const body = String(b.body ?? '').trim()
	if (!body) return c.json({ error: 'Skriv en kommentar først' }, 400)
	if (body.length > MAX_FILM_COMMENT) return c.json({ error: `Kommentaren er for lang (maks ${MAX_FILM_COMMENT} tegn)` }, 400)
	const r = await c.env.DB.prepare(`INSERT INTO film_comments (tmdb_id, media_type, username, body) VALUES (?, ?, ?, ?) RETURNING id`)
		.bind(tmdb_id, mt, who.user, body)
		.first<{ id: number }>()
	return c.json({ ok: true, id: r?.id }, 201)
})

app.delete('/api/film-comments/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	if (await isAdmin(c)) {
		const res = await c.env.DB.prepare(`DELETE FROM film_comments WHERE id = ?`).bind(id).run()
		return c.json({ ok: true, deleted: res.meta.changes })
	}
	const me = await getIdentity(c)
	if (!me) return c.json({ error: 'Velg navnet ditt først' }, 403)
	const row = await c.env.DB.prepare(`SELECT username FROM film_comments WHERE id = ?`).bind(id).first<{ username: string }>()
	if (!row) return c.json({ ok: true, deleted: 0 })
	if (row.username !== me) return c.json({ error: 'Du kan bare slette dine egne kommentarer' }, 403)
	const res = await c.env.DB.prepare(`DELETE FROM film_comments WHERE id = ? AND username = ?`).bind(id, me).run()
	return c.json({ ok: true, deleted: res.meta.changes })
})

/* ---------- Filmlister ---------- */

const MAX_LIST_ITEMS = 200
type ListRow = { id: number; username: string; title: string; description: string | null; ranked: number; created_at: string; updated_at: string }

const getList = (c: Ctx, id: number) => c.env.DB.prepare(`SELECT * FROM film_lists WHERE id = ?`).bind(id).first<ListRow>()
// Eier eller admin kan endre en liste
async function canEditList(c: Ctx, list: ListRow): Promise<boolean> {
	return (await isAdmin(c)) || (await getIdentity(c)) === list.username
}
// Medlemmer (samarbeid): kan legge til, fjerne og flytte filmer, men ikke endre navn, slette eller styre medlemmer
const listMembers = async (c: Ctx, id: number): Promise<string[]> =>
	(await c.env.DB.prepare(`SELECT username FROM film_list_members WHERE list_id = ? ORDER BY added_at, username`).bind(id).all<{ username: string }>()).results.map((r) => r.username)
async function canEditItems(c: Ctx, list: ListRow): Promise<boolean> {
	if (await canEditList(c, list)) return true
	const me = await getIdentity(c)
	return !!me && (await listMembers(c, list.id)).includes(me)
}
const touchList = (c: Ctx, id: number) => c.env.DB.prepare(`UPDATE film_lists SET updated_at = datetime('now') WHERE id = ?`).bind(id).run()

function listFields(b: { title?: unknown; description?: unknown; ranked?: unknown }): { title: string; description: string | null; ranked: number } | string {
	const title = String(b.title ?? '').trim()
	const description = String(b.description ?? '').trim()
	if (!title) return 'Gi listen et navn'
	if (title.length > 100) return 'Navnet er for langt (maks 100 tegn)'
	if (description.length > 500) return 'Beskrivelsen er for lang (maks 500 tegn)'
	return { title, description: description || null, ranked: b.ranked ? 1 : 0 }
}

app.get('/api/lists', async (c) => {
	// Valgfritt ?tmdb_id=&media_type= gir `has_item`, `item_id` og `item_rank` (plass i listen) per liste (finnes filmen allerede i listen?)
	const tmdbId = Number(c.req.query('tmdb_id')) || 0
	const mediaType = c.req.query('media_type') === 'tv' ? 'tv' : 'movie'
	const { results } = await c.env.DB.prepare(
		`SELECT l.*, (SELECT COUNT(*) FROM film_list_items i WHERE i.list_id = l.id) AS item_count,
		        (SELECT group_concat(m.username, '|') FROM film_list_members m WHERE m.list_id = l.id) AS members,
		        EXISTS (SELECT 1 FROM film_list_items i WHERE i.list_id = l.id AND i.tmdb_id = ? AND i.media_type = ?) AS has_item,
		        (SELECT i.id FROM film_list_items i WHERE i.list_id = l.id AND i.tmdb_id = ? AND i.media_type = ?) AS item_id,
		        (SELECT COUNT(*) + 1 FROM film_list_items j WHERE j.list_id = l.id
		           AND j.position < (SELECT i.position FROM film_list_items i WHERE i.list_id = l.id AND i.tmdb_id = ? AND i.media_type = ?)) AS item_rank
		 FROM film_lists l ORDER BY l.updated_at DESC, l.id DESC LIMIT 200`,
	)
		.bind(tmdbId, mediaType, tmdbId, mediaType, tmdbId, mediaType)
		.all<ListRow & { item_count: number; members: string | null; has_item: number; item_id: number | null; item_rank: number }>()
	// De fire første plakatene per liste, til forhåndsvisning
	const { results: posters } = await c.env.DB.prepare(
		`SELECT i.list_id, i.poster_path FROM film_list_items i
		 WHERE i.poster_path IS NOT NULL
		   AND (SELECT COUNT(*) FROM film_list_items j WHERE j.list_id = i.list_id AND j.poster_path IS NOT NULL AND j.position < i.position) < 4
		 ORDER BY i.list_id, i.position`,
	).all<{ list_id: number; poster_path: string }>()
	const byList = new Map<number, string[]>()
	for (const p of posters) byList.set(p.list_id, [...(byList.get(p.list_id) ?? []), p.poster_path])
	return c.json({ results: results.map((l) => ({ ...l, members: l.members ? String(l.members).split('|') : [], posters: byList.get(l.id) ?? [] })) })
})

app.post('/api/lists', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const f = listFields(b)
	if (typeof f === 'string') return c.json({ error: f }, 400)
	const res = await c.env.DB.prepare(`INSERT INTO film_lists (username, title, description, ranked) VALUES (?, ?, ?, ?)`)
		.bind(who.user, f.title, f.description, f.ranked)
		.run()
	return c.json({ ok: true, id: res.meta.last_row_id }, 201)
})

// Letterboxd-import av én liste (lists/<navn>.csv fra Letterboxd-eksporten). Appen leser CSV-filen i nettleseren,
// finner filmene her i bolker på 8 (samme treff-logikk som CLZ-importen), og lagrer så hele listen med ett kall.
app.post('/api/import/letterboxd/match', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	const items = Array.isArray(b?.items) ? (b.items as any[]).slice(0, 8) : null
	if (!items) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const results = await Promise.all(
		items.map(async (it) => {
			const name = String(it?.name ?? '').trim().slice(0, 200)
			const year = Math.trunc(Number(it?.year)) || 0
			if (!name) return { match: 'none' }
			const m = await matchTitle(c, name, year, false, true)
			return m.tmdb_id ? { tmdb_id: m.tmdb_id, media_type: m.media_type, title: m.tmdb_title || name, year: year ? String(year) : null, poster_path: m.poster_path, match: m.match } : { match: 'none' }
		}),
	)
	return c.json({ results })
})

// Letterboxd: sett, karakterer og dagbok (watched.csv, ratings.csv, diary.csv), opptil 25 filmer per kall.
// Filmen merkes som sett (dato fra Letterboxd), karakter (1–10) legges inn bare hvis personen ikke har gitt karakter fra før,
// og hver dagbokdato blir en visning, men ikke hvis samme dato finnes fra før. Alt i én batch.
app.post('/api/import/letterboxd/seen', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const DAY = /^\d{4}-\d{2}-\d{2}$/
	const okDay = (d: unknown) => typeof d === 'string' && DAY.test(d) && !Number.isNaN(Date.parse(d)) && Number(d.slice(0, 4)) >= 1900
	const stmts: D1PreparedStatement[] = []
	const kinds: ('seen' | 'unwant' | 'rating' | 'viewing')[] = []
	for (const it of (Array.isArray(b.items) ? (b.items as any[]) : []).slice(0, 25)) {
		const tmdb_id = Number(it?.tmdb_id)
		const media_type = it?.media_type === 'tv' ? 'tv' : 'movie'
		const title = String(it?.title ?? '').trim().slice(0, 200)
		if (!Number.isInteger(tmdb_id) || tmdb_id <= 0 || !title) continue
		const poster_path = typeof it?.poster_path === 'string' && POSTER_RE.test(it.poster_path) ? it.poster_path : null
		const dates = [...new Set((Array.isArray(it?.dates) ? (it.dates as unknown[]) : []).filter(okDay) as string[])].slice(0, 50)
		const first = okDay(it?.seen_at) ? (it.seen_at as string) : dates.slice().sort()[0]
		// Fjern fra «Vil se» hvis filmen ikke var sett før, eller en visning i dagboken er fra etter at den kom på listen
		stmts.push(unwantStmt(c, tmdb_id, media_type, who.user, dates.slice().sort().pop() ?? null))
		kinds.push('unwant')
		stmts.push(
			c.env.DB.prepare(
				`INSERT OR IGNORE INTO seen_films (tmdb_id, media_type, title, year, poster_path, username, seen_at) VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
			).bind(tmdb_id, media_type, title, yearOf(it?.year), poster_path, who.user, first ? `${first} 12:00:00` : null),
		)
		kinds.push('seen')
		const rating = Math.trunc(Number(it?.rating))
		if (rating >= 1 && rating <= 10) {
			stmts.push(
				c.env.DB.prepare(`INSERT OR IGNORE INTO ratings (tmdb_id, media_type, title, poster_path, username, rating) VALUES (?, ?, ?, ?, ?, ?)`).bind(
					tmdb_id,
					media_type,
					title,
					poster_path,
					who.user,
					rating,
				),
			)
			kinds.push('rating')
		}
		for (const d of dates) {
			stmts.push(
				c.env.DB.prepare(
					`INSERT INTO viewings (tmdb_id, media_type, username, how, seen_on) SELECT ?, ?, ?, NULL, ?
					 WHERE NOT EXISTS (SELECT 1 FROM viewings WHERE tmdb_id = ? AND media_type = ? AND username = ? AND seen_on = ?)`,
				).bind(tmdb_id, media_type, who.user, d, tmdb_id, media_type, who.user, d),
			)
			kinds.push('viewing')
		}
	}
	if (!stmts.length) return c.json({ error: 'Ingen filmer å lagre' }, 400)
	const out = await c.env.DB.batch(stmts)
	const n = { seen: 0, unwant: 0, rating: 0, viewing: 0 }
	out.forEach((r, i) => (n[kinds[i]] += r.meta.changes ?? 0))
	return c.json({ ok: true, new_seen: n.seen, new_ratings: n.rating, new_viewings: n.viewing })
})

// ---------- «Vil se» (watchlist) ----------
// Én rad per person og film (tabell `watchlist`). Synlig for alle. Filmer fjernes av seg selv når de blir sett (markSeen, unwantStmt).
app.get('/api/watchlist/:username', async (c) => {
	const name = c.req.param('username')
	if (!getUsers(c.env).includes(name)) return c.json({ error: 'Ukjent navn' }, 400)
	if (c.req.query('summary') === '1') {
		const [sum, posters] = await Promise.all([
			c.env.DB.prepare(`SELECT COUNT(*) AS n FROM watchlist WHERE username = ?`).bind(name).first<{ n: number }>(),
			c.env.DB.prepare(`SELECT poster_path FROM watchlist WHERE username = ? AND poster_path IS NOT NULL ORDER BY added_at DESC, id DESC LIMIT 4`)
				.bind(name)
				.all<{ poster_path: string }>(),
		])
		return c.json({ count: sum?.n ?? 0, posters: posters.results.map((p) => p.poster_path) })
	}
	const { results } = await c.env.DB.prepare(
		`SELECT w.id, w.tmdb_id, w.media_type, w.title, w.year, w.poster_path, substr(w.added_at, 1, 10) AS added_day,
		        ${filmInfoCols('w')}
		        (SELECT group_concat(${ownedFormats('l.')}, '|') FROM library l WHERE l.tmdb_id = w.tmdb_id AND l.media_type = w.media_type) AS library_formats,
		        (SELECT ROUND(AVG(r.rating), 1) FROM ratings r WHERE r.tmdb_id = w.tmdb_id AND r.media_type = w.media_type) AS avg_rating
		 FROM watchlist w ${filmInfoJoin('w')} WHERE w.username = ? ORDER BY w.added_at DESC, w.id DESC LIMIT 20000`,
	)
		.bind(name)
		.all<any>()
	await fillDirectors(c, results)
	return c.json({ results })
})

// Legg til (want: true) eller fjern (want: false) en film på «Vil se». Også filmer man har sett (fjernes ved neste visning).
app.post('/api/watchlist', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const tmdb_id = Number(b.tmdb_id)
	const media_type = b.media_type === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	if (b.want === false) {
		await c.env.DB.prepare(`DELETE FROM watchlist WHERE tmdb_id = ? AND media_type = ? AND username = ?`).bind(tmdb_id, media_type, who.user).run()
		return c.json({ ok: true })
	}
	const title = String(b.title ?? '').trim()
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	await c.env.DB.prepare(`INSERT OR IGNORE INTO watchlist (tmdb_id, media_type, title, year, poster_path, username) VALUES (?, ?, ?, ?, ?, ?)`)
		.bind(tmdb_id, media_type, title, yearOf(b.year), poster_path, who.user)
		.run()
	return c.json({ ok: true })
})

// Letterboxd watchlist.csv → «Vil se», opptil 50 filmer per kall. Filmer som står på listen fra før, hoppes over (sette filmer tas med).
app.post('/api/import/letterboxd/watchlist', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const stmts: D1PreparedStatement[] = []
	for (const it of (Array.isArray(b.items) ? (b.items as any[]) : []).slice(0, 50)) {
		const tmdb_id = Number(it?.tmdb_id)
		const media_type = it?.media_type === 'tv' ? 'tv' : 'movie'
		const title = String(it?.title ?? '').trim().slice(0, 200)
		if (!Number.isInteger(tmdb_id) || tmdb_id <= 0 || !title) continue
		const poster_path = typeof it?.poster_path === 'string' && POSTER_RE.test(it.poster_path) ? it.poster_path : null
		const added = typeof it?.added === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(it.added) ? `${it.added} 12:00:00` : null
		stmts.push(
			c.env.DB.prepare(
				`INSERT OR IGNORE INTO watchlist (tmdb_id, media_type, title, year, poster_path, username, added_at)
				 VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
			).bind(tmdb_id, media_type, title, yearOf(it?.year), poster_path, who.user, added),
		)
	}
	if (!stmts.length) return c.json({ error: 'Ingen filmer å lagre' }, 400)
	const out = await c.env.DB.batch(stmts)
	return c.json({ ok: true, added: out.reduce((a, r) => a + (r.meta.changes ?? 0), 0), sent: stmts.length })
})

// ---------- «Å rette»: filmer som ikke ble funnet ved import (tabell `import_fix`) ----------
// kind: 'list' (list_id + position: plassen den skal inn på), 'seen' (rating, dates, seen_at) eller 'want' (added).
// Når personen velger riktig film, gjøres det importen skulle gjort, og raden slettes. Hver person ser bare sine egne.
type FixRow = { id: number; username: string; kind: string; name: string; year: number; list_id: number; position: number | null; rating: number | null; dates: string | null; seen_at: string | null; added: string | null; source: string | null }
const FIX_KINDS = ['list', 'seen', 'want']
async function fixUser(c: Ctx, name: unknown) {
	return actAs(c, name)
}

app.post('/api/import/fix', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await fixUser(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const kind = String(b.kind ?? '')
	if (!FIX_KINDS.includes(kind)) return c.json({ error: 'Ugyldig type' }, 400)
	const listId = kind === 'list' ? Math.trunc(Number(b.list_id)) || 0 : 0
	if (kind === 'list') {
		const list = listId ? await getList(c, listId) : null
		if (!list || !(await canEditItems(c, list))) return c.json({ error: 'Listen finnes ikke' }, 404)
	}
	const DAY = /^\d{4}-\d{2}-\d{2}$/
	const day = (d: unknown) => (typeof d === 'string' && DAY.test(d) ? d : null)
	const stmts = (Array.isArray(b.items) ? (b.items as any[]) : []).slice(0, 200).flatMap((it) => {
		const name = String(it?.name ?? '').trim().slice(0, 200)
		if (!name) return []
		const rating = Math.trunc(Number(it?.rating))
		const dates = (Array.isArray(it?.dates) ? (it.dates as unknown[]) : []).map(day).filter(Boolean).slice(0, 50)
		return [
			c.env.DB.prepare(
				`INSERT OR IGNORE INTO import_fix (username, kind, name, year, list_id, position, rating, dates, seen_at, added, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			).bind(
				who.user,
				kind,
				name,
				Math.trunc(Number(it?.year)) || 0,
				listId,
				kind === 'list' ? Math.max(1, Math.trunc(Number(it?.position)) || 1) : null,
				rating >= 1 && rating <= 10 ? rating : null,
				dates.length ? JSON.stringify(dates) : null,
				day(it?.seen_at),
				day(it?.added),
				String(it?.source ?? b.source ?? '').slice(0, 120) || null,
			),
		]
	})
	if (!stmts.length) return c.json({ ok: true, added: 0 })
	const out = await c.env.DB.batch(stmts)
	return c.json({ ok: true, added: out.reduce((a, r) => a + (r.meta.changes ?? 0), 0) })
})

app.get('/api/import/fix', async (c) => {
	const who = await fixUser(c, c.req.query('username'))
	if ('error' in who) return c.json({ error: who.error }, who.status)
	if (c.req.query('summary') === '1') {
		const r = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM import_fix WHERE username = ?`).bind(who.user).first<{ n: number }>()
		return c.json({ count: r?.n ?? 0 })
	}
	const { results } = await c.env.DB.prepare(
		`SELECT f.*, l.title AS list_title FROM import_fix f LEFT JOIN film_lists l ON l.id = f.list_id
		 WHERE f.username = ? ORDER BY f.kind, f.list_id, f.position, f.id LIMIT 5000`,
	)
		.bind(who.user)
		.all<FixRow & { list_title: string | null }>()
	return c.json({ results })
})

async function ownFix(c: Ctx, id: number, username: unknown) {
	const who = await fixUser(c, username)
	if ('error' in who) return who
	const row = await c.env.DB.prepare(`SELECT * FROM import_fix WHERE id = ? AND username = ?`).bind(id, who.user).first<FixRow>()
	if (!row) return { error: 'Finnes ikke lenger', status: 404 as const }
	return { row }
}

app.delete('/api/import/fix/:id', async (c) => {
	const r = await ownFix(c, Number(c.req.param('id')), c.req.query('username'))
	if ('error' in r) return c.json({ error: r.error }, r.status)
	await c.env.DB.prepare(`DELETE FROM import_fix WHERE id = ?`).bind(r.row.id).run()
	return c.json({ ok: true })
})

// Riktig film valgt: gjør det importen skulle gjort (liste på riktig plass, sett med karakter og datoer, eller «Vil se»)
app.post('/api/import/fix/:id/resolve', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const r = await ownFix(c, Number(c.req.param('id')), b.username)
	if ('error' in r) return c.json({ error: r.error }, r.status)
	const f = r.row
	const tmdb_id = Number(b.tmdb_id)
	const media_type = b.media_type === 'tv' ? 'tv' : 'movie'
	const title = String(b.title ?? '').trim().slice(0, 200)
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0 || !title) return c.json({ error: 'Ugyldig film' }, 400)
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	// Året fra importen beholdes når TMDB har et litt annet år (som i importvinduet)
	const tmdbYear = Number(yearOf(b.year)) || 0
	const year = f.year && (!tmdbYear || Math.abs(tmdbYear - f.year) <= 3) ? String(f.year) : yearOf(b.year)
	const del = c.env.DB.prepare(`DELETE FROM import_fix WHERE id = ?`).bind(f.id)
	const u = f.username
	if (f.kind === 'want') {
		await c.env.DB.batch([
			c.env.DB.prepare(
				`INSERT OR IGNORE INTO watchlist (tmdb_id, media_type, title, year, poster_path, username, added_at) VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
			).bind(tmdb_id, media_type, title, year, poster_path, u, f.added ? `${f.added} 12:00:00` : null),
			del,
		])
		return c.json({ ok: true })
	}
	if (f.kind === 'seen') {
		const dates: string[] = f.dates ? JSON.parse(f.dates) : []
		const first = f.seen_at ?? dates.slice().sort()[0] ?? null
		const stmts = [
			unwantStmt(c, tmdb_id, media_type, u, dates.slice().sort().pop() ?? null),
			c.env.DB.prepare(
				`INSERT OR IGNORE INTO seen_films (tmdb_id, media_type, title, year, poster_path, username, seen_at) VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
			).bind(tmdb_id, media_type, title, year, poster_path, u, first ? `${first} 12:00:00` : null),
			...(f.rating
				? [c.env.DB.prepare(`INSERT OR IGNORE INTO ratings (tmdb_id, media_type, title, poster_path, username, rating) VALUES (?, ?, ?, ?, ?, ?)`).bind(tmdb_id, media_type, title, poster_path, u, f.rating)]
				: []),
			...dates.map((d) =>
				c.env.DB.prepare(
					`INSERT INTO viewings (tmdb_id, media_type, username, how, seen_on) SELECT ?, ?, ?, NULL, ?
					 WHERE NOT EXISTS (SELECT 1 FROM viewings WHERE tmdb_id = ? AND media_type = ? AND username = ? AND seen_on = ?)`,
				).bind(tmdb_id, media_type, u, d, tmdb_id, media_type, u, d),
			),
			del,
		]
		await c.env.DB.batch(stmts)
		return c.json({ ok: true })
	}
	// Liste: sett inn på plassen den hadde, flytt resten ned. Andre filmer som venter på samme liste, flyttes like mye,
	// slik at de også havner riktig uansett hvilken rekkefølge de rettes i (lik plass: lavest id først).
	const list = await getList(c, f.list_id)
	if (!list) {
		await del.run()
		return c.json({ error: 'Listen finnes ikke lenger; filmen er fjernet fra «Å rette»' }, 404)
	}
	if (!(await canEditItems(c, list))) return c.json({ error: 'Du kan ikke endre denne listen' }, 403)
	const exists = await c.env.DB.prepare(`SELECT 1 AS x FROM film_list_items WHERE list_id = ? AND tmdb_id = ? AND media_type = ?`).bind(f.list_id, tmdb_id, media_type).first()
	if (exists) {
		await del.run()
		return c.json({ ok: true, note: 'Filmen sto alt i listen' })
	}
	const count = await c.env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS maxpos FROM film_list_items WHERE list_id = ?`).bind(f.list_id).first<{ n: number; maxpos: number }>()
	if ((count?.n ?? 0) >= MAX_LIST_ITEMS) return c.json({ error: `Listen er full (maks ${MAX_LIST_ITEMS} filmer)` }, 400)
	const p = Math.min(f.position ?? (count?.maxpos ?? 0) + 1, (count?.maxpos ?? 0) + 1)
	await c.env.DB.batch([
		c.env.DB.prepare(`UPDATE film_list_items SET position = position + 1 WHERE list_id = ? AND position >= ?`).bind(f.list_id, p),
		c.env.DB.prepare(`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, year, poster_path, position) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
			f.list_id,
			tmdb_id,
			media_type,
			title,
			year,
			poster_path,
			p,
		),
		c.env.DB.prepare(`UPDATE import_fix SET position = position + 1 WHERE kind = 'list' AND list_id = ? AND id <> ? AND (position > ? OR (position = ? AND id > ?))`).bind(
			f.list_id,
			f.id,
			p,
			p,
			f.id,
		),
		del,
	])
	await touchList(c, f.list_id)
	return c.json({ ok: true })
})

app.post('/api/lists/import', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const f = listFields(b)
	if (typeof f === 'string') return c.json({ error: f }, 400)
	const seen = new Set<string>()
	const items: { tmdb_id: number; media_type: 'movie' | 'tv'; title: string; year: string | null; poster_path: string | null }[] = []
	for (const it of Array.isArray(b.items) ? (b.items as any[]) : []) {
		const tmdb_id = Number(it?.tmdb_id)
		const media_type = it?.media_type === 'tv' ? 'tv' : 'movie'
		const title = String(it?.title ?? '').trim().slice(0, 200)
		if (!Number.isInteger(tmdb_id) || tmdb_id <= 0 || !title || seen.has(`${media_type}:${tmdb_id}`)) continue
		seen.add(`${media_type}:${tmdb_id}`)
		items.push({
			tmdb_id,
			media_type,
			title,
			year: String(it?.year ?? '').trim().slice(0, 4) || null,
			poster_path: typeof it?.poster_path === 'string' && POSTER_RE.test(it.poster_path) ? it.poster_path : null,
		})
		if (items.length >= MAX_LIST_ITEMS) break
	}
	if (!items.length) return c.json({ error: 'Ingen filmer å lagre' }, 400)
	const res = await c.env.DB.prepare(`INSERT INTO film_lists (username, title, description, ranked) VALUES (?, ?, ?, ?)`)
		.bind(who.user, f.title, f.description, f.ranked)
		.run()
	const listId = res.meta.last_row_id
	await c.env.DB.batch(
		items.map((m, i) =>
			c.env.DB.prepare(`INSERT OR IGNORE INTO film_list_items (list_id, tmdb_id, media_type, title, year, poster_path, position) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
				listId,
				m.tmdb_id,
				m.media_type,
				m.title,
				m.year,
				m.poster_path,
				i + 1,
			),
		),
	)
	return c.json({ ok: true, id: listId, count: items.length }, 201)
})

// Felles «Best 2026»: lister med samme navn fra flere lister slås sammen til en levende, rangert visning.
// Poeng per liste: plass 1 = 1, synker jevnt til 1/N for siste plass (uordnet liste gir 0,5), pluss 0,25 per liste filmen er med på.
// Plassering teller mest, men en film som er på flere lister vinner over en som bare er nr. 1 på én.
const COMBINED_VOTE_BONUS = 0.25
async function combinedLists(c: Ctx) {
	const { results: lists } = await c.env.DB.prepare(`SELECT id, username, title, ranked FROM film_lists`).all<{ id: number; username: string; title: string; ranked: number }>()
	const { results: rows } = await c.env.DB.prepare(
		`SELECT list_id, tmdb_id, media_type, title, year, poster_path, position FROM film_list_items ORDER BY list_id, position, id`,
	).all<{ list_id: number; tmdb_id: number; media_type: string; title: string; year: string | null; poster_path: string | null; position: number }>()
	const { results: mem } = await c.env.DB.prepare(`SELECT list_id, username FROM film_list_members`).all<{ list_id: number; username: string }>()
	const itemsByList = new Map<number, typeof rows>()
	for (const r of rows) itemsByList.set(r.list_id, [...(itemsByList.get(r.list_id) ?? []), r])
	const membersByList = new Map<number, string[]>()
	for (const m of mem) membersByList.set(m.list_id, [...(membersByList.get(m.list_id) ?? []), m.username])

	const groups = new Map<string, typeof lists>()
	for (const l of lists) {
		const key = normListTitle(l.title)
		if (key) groups.set(key, [...(groups.get(key) ?? []), l])
	}
	const out = []
	for (const [key, ls] of groups) {
		const withItems = ls.filter((l) => (itemsByList.get(l.id)?.length ?? 0) > 0)
		if (withItems.length < 2) continue
		type Film = { tmdb_id: number; media_type: string; title: string; year: string | null; poster_path: string | null; genres: string | null; score: number; lists: number; places: { user: string; place: number | null }[] }
		const films = new Map<string, Film>()
		for (const l of withItems) {
			const items = itemsByList.get(l.id) ?? []
			const n = items.length
			items.forEach((it, idx) => {
				const k = `${it.media_type}:${it.tmdb_id}`
				const f = films.get(k) ?? { tmdb_id: it.tmdb_id, media_type: it.media_type, title: it.title, year: it.year, poster_path: it.poster_path, genres: null, score: 0, lists: 0, places: [] }
				f.score += (l.ranked ? (n - idx) / n : 0.5) + COMBINED_VOTE_BONUS
				f.lists += 1
				f.places.push({ user: [l.username, ...(membersByList.get(l.id) ?? [])].join(' + '), place: l.ranked ? idx + 1 : null })
				if (!f.poster_path && it.poster_path) f.poster_path = it.poster_path
				films.set(k, f)
			})
		}
		const ranked = [...films.values()]
			.map((f) => ({ ...f, score: Math.round(f.score * 100) / 100 }))
			.sort((a, b) => b.score - a.score || b.lists - a.lists || a.title.localeCompare(b.title))
		out.push({
			key,
			title: withItems[0].title.trim(),
			list_count: withItems.length,
			contributors: [...new Set(withItems.flatMap((l) => [l.username, ...(membersByList.get(l.id) ?? [])]))],
			film_count: ranked.length,
			films: ranked,
		})
	}
	out.sort((a, b) => b.list_count - a.list_count || a.title.localeCompare(b.title))
	return out
}
const normListTitle = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ')

app.get('/api/lists/combined', async (c) => {
	const out = (await combinedLists(c)).map((g) => ({ ...g, films: g.films.slice(0, 100) }))
	await fillDirectors(c, out.flatMap((g) => g.films))
	return c.json({ results: out })
})

// Lagre en fellesliste som en vanlig, rangert liste (et øyeblikksbilde som ikke endres når de andre listene endres).
// Navnet må være et annet enn fellesnavnet, ellers ville den nye listen selv bli slått sammen med de andre.
app.post('/api/lists/combined/save', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const g = (await combinedLists(c)).find((x) => x.key === String(b.key ?? ''))
	if (!g) return c.json({ error: 'Felleslisten finnes ikke lenger' }, 404)
	const f = listFields({ title: b.title, description: b.description, ranked: true })
	if (typeof f === 'string') return c.json({ error: f }, 400)
	if (normListTitle(f.title) === g.key) return c.json({ error: 'Velg et annet navn enn felleslisten, ellers blir den slått sammen med de andre' }, 400)
	const res = await c.env.DB.prepare(`INSERT INTO film_lists (username, title, description, ranked) VALUES (?, ?, ?, 1)`)
		.bind(who.user, f.title, f.description)
		.run()
	const listId = res.meta.last_row_id
	const films = g.films.slice(0, MAX_LIST_ITEMS)
	if (films.length)
		await c.env.DB.batch(
			films.map((m, i) =>
				c.env.DB.prepare(`INSERT OR IGNORE INTO film_list_items (list_id, tmdb_id, media_type, title, year, poster_path, position) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
					listId,
					m.tmdb_id,
					m.media_type,
					m.title,
					m.year,
					m.poster_path,
					i + 1,
				),
			),
		)
	return c.json({ ok: true, id: listId, count: films.length }, 201)
})

app.get('/api/lists/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	const { results } = await c.env.DB.prepare(
		`SELECT i.id, i.tmdb_id, i.media_type, i.title, i.year, i.poster_path, i.position, substr(i.added_at, 1, 10) AS added_day,
		        (SELECT ROUND(AVG(r.rating), 1) FROM ratings r WHERE r.tmdb_id = i.tmdb_id AND r.media_type = i.media_type) AS avg_rating,
		        ${filmInfoCols('i')}
		        (SELECT group_concat(${ownedFormats('l.')}, '|') FROM library l WHERE l.tmdb_id = i.tmdb_id AND l.media_type = i.media_type) AS library_formats
		 FROM film_list_items i ${filmInfoJoin('i')} WHERE i.list_id = ? ORDER BY i.position, i.id`,
	)
		.bind(id)
		.all()
	await fillDirectors(c, results)
	return c.json({ list, items: results, members: await listMembers(c, id), can_edit: await canEditItems(c, list), is_owner: await canEditList(c, list), max_items: MAX_LIST_ITEMS })
})

app.patch('/api/lists/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	if (!(await canEditList(c, list))) return c.json({ error: 'Bare eieren kan endre listen' }, 403)
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const f = listFields(b)
	if (typeof f === 'string') return c.json({ error: f }, 400)
	await c.env.DB.prepare(`UPDATE film_lists SET title = ?, description = ?, ranked = ?, updated_at = datetime('now') WHERE id = ?`)
		.bind(f.title, f.description, f.ranked, id)
		.run()
	return c.json({ ok: true })
})

app.delete('/api/lists/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ ok: true, deleted: 0 })
	if (!(await canEditList(c, list))) return c.json({ error: 'Bare eieren kan slette listen' }, 403)
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM film_list_items WHERE list_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM film_list_members WHERE list_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM film_lists WHERE id = ?`).bind(id),
	])
	return c.json({ ok: true, deleted: 1 })
})

app.post('/api/lists/:id/items', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	if (!(await canEditItems(c, list))) return c.json({ error: 'Bare eieren og medlemmene kan legge til filmer' }, 403)
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const tmdb_id = Number(b.tmdb_id)
	const title = String(b.title ?? '').trim()
	const media_type = b.media_type === 'tv' ? 'tv' : 'movie'
	const year = String(b.year ?? '').trim().slice(0, 4) || null
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	const count = await c.env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS maxpos FROM film_list_items WHERE list_id = ?`)
		.bind(id)
		.first<{ n: number; maxpos: number }>()
	if ((count?.n ?? 0) >= MAX_LIST_ITEMS) return c.json({ error: `Listen er full (maks ${MAX_LIST_ITEMS} filmer)` }, 400)
	const res = await c.env.DB.prepare(
		`INSERT OR IGNORE INTO film_list_items (list_id, tmdb_id, media_type, title, year, poster_path, position) VALUES (?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(id, tmdb_id, media_type, title, year, poster_path, (count?.maxpos ?? 0) + 1)
		.run()
	await touchList(c, id)
	return c.json({ ok: true, added: res.meta.changes }, 201)
})

app.delete('/api/lists/:id/items/:itemId', async (c) => {
	const id = Number(c.req.param('id'))
	const itemId = Number(c.req.param('itemId'))
	if (!Number.isInteger(id) || !Number.isInteger(itemId)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	if (!(await canEditItems(c, list))) return c.json({ error: 'Bare eieren og medlemmene kan endre listen' }, 403)
	await c.env.DB.prepare(`DELETE FROM film_list_items WHERE id = ? AND list_id = ?`).bind(itemId, id).run()
	await touchList(c, id)
	return c.json({ ok: true })
})

// Flytt en film ett steg opp eller ned
app.post('/api/lists/:id/items/:itemId/move', async (c) => {
	const id = Number(c.req.param('id'))
	const itemId = Number(c.req.param('itemId'))
	if (!Number.isInteger(id) || !Number.isInteger(itemId)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	if (!(await canEditItems(c, list))) return c.json({ error: 'Bare eieren og medlemmene kan endre listen' }, 403)
	const b = await c.req.json<{ direction?: string }>().catch(() => ({} as { direction?: string }))
	const dir = b.direction === 'up' ? -1 : b.direction === 'down' ? 1 : 0
	if (!dir) return c.json({ error: 'Ugyldig retning' }, 400)
	const { results } = await c.env.DB.prepare(`SELECT id FROM film_list_items WHERE list_id = ? ORDER BY position, id`).bind(id).all<{ id: number }>()
	const ids = results.map((r) => r.id)
	const i = ids.indexOf(itemId)
	const j = i + dir
	if (i < 0 || j < 0 || j >= ids.length) return c.json({ ok: true })
	;[ids[i], ids[j]] = [ids[j], ids[i]]
	await c.env.DB.batch(ids.map((x, k) => c.env.DB.prepare(`UPDATE film_list_items SET position = ? WHERE id = ?`).bind(k + 1, x)))
	await touchList(c, id)
	return c.json({ ok: true })
})


// Samarbeid: eieren (eller admin) legger til og fjerner medlemmer. Et medlem kan også forlate listen selv.
app.post('/api/lists/:id/members', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	if (!(await canEditList(c, list))) return c.json({ error: 'Bare eieren kan invitere til listen' }, 403)
	const b = await c.req.json<{ username?: string }>().catch(() => ({} as { username?: string }))
	const user = String(b.username ?? '').trim()
	if (!getUsers(c.env).includes(user)) return c.json({ error: 'Ukjent navn' }, 400)
	if (user === list.username) return c.json({ error: 'Eieren er allerede med' }, 400)
	await c.env.DB.prepare(`INSERT OR IGNORE INTO film_list_members (list_id, username) VALUES (?, ?)`).bind(id, user).run()
	await touchList(c, id)
	return c.json({ ok: true, members: await listMembers(c, id) }, 201)
})

app.delete('/api/lists/:id/members/:username', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	const user = decodeURIComponent(c.req.param('username'))
	const me = await getIdentity(c)
	if (!(await canEditList(c, list)) && me !== user) return c.json({ error: 'Bare eieren kan fjerne medlemmer' }, 403)
	await c.env.DB.prepare(`DELETE FROM film_list_members WHERE list_id = ? AND username = ?`).bind(id, user).run()
	await touchList(c, id)
	return c.json({ ok: true, members: await listMembers(c, id) })
})

/* ---------- Filmkveld ---------- */

const MAX_WISHES = 3 // ønsker per person per kveld
const RSVP_STATUSER = ['yes', 'maybe', 'no'] // påmelding til filmkveld

// Navnet man handler som: uten admin må det være ens egen bekreftede identitet
async function actAs(c: Ctx, name: unknown): Promise<{ user: string } | { error: string; status: 400 | 403 }> {
	const user = String(name ?? '').trim()
	if (!getUsers(c.env).includes(user)) return { error: 'Ukjent navn', status: 400 }
	if (!(await isAdmin(c))) {
		const me = await getIdentity(c)
		if (!me) return { error: 'Velg navnet ditt først', status: 403 }
		if (user !== me) return { error: `Du kan bare handle som ${me}`, status: 403 }
	}
	return { user }
}

// ---------- Inviterte til filmkveld (punkt 167) ----------
// Den som oppretter en kveld kan velge hvem som er invitert (tabellen `night_invites`). Ingen rader = alle er invitert
// (slik er alle kvelder fra før). Andre ser verken kvelden, varselet eller ønskene: alle ruter under sjekker dette på
// serveren. Den som opprettet kvelden ser den alltid. Admin ser alle kvelder (eieren 2026-12-11: «som admin skal jeg
// kunne se alle filmkvelder»).
const NIGHT_VISIBLE = `(NOT EXISTS (SELECT 1 FROM night_invites i WHERE i.night_id = n.id) OR n.created_by = ? OR EXISTS (SELECT 1 FROM night_invites i WHERE i.night_id = n.id AND i.username = ?))`

// Hvem filmkveldene vises for: navnet ditt, eller null for admin (ser alt)
const nightViewer = async (c: Ctx) => ((await isAdmin(c)) ? null : getIdentity(c))

// Kvelden hvis den finnes og du kan se den, ellers null (samme svar for begge, så skjulte kvelder ikke avsløres)
async function visibleNight<T = Record<string, unknown>>(c: Ctx, id: number): Promise<T | null> {
	if (!Number.isInteger(id)) return null
	const me = await nightViewer(c)
	if (!me) return c.env.DB.prepare(`SELECT * FROM movie_nights WHERE id = ?`).bind(id).first<T>()
	return c.env.DB.prepare(`SELECT n.* FROM movie_nights n WHERE n.id = ? AND ${NIGHT_VISIBLE}`).bind(id, me, me).first<T>()
}

async function nightInvites(c: Ctx, id: number): Promise<string[]> {
	const { results } = await c.env.DB.prepare(`SELECT username FROM night_invites WHERE night_id = ? ORDER BY username`).bind(id).all<{ username: string }>()
	return results.map((r) => r.username)
}

// Gyldig invitasjonsliste fra klienten: null/ikke sendt = alle. Den som oppretter er alltid med. Er alle krysset av, regnes
// det som «alle» (ingen rader), så nye brukere også ser kvelden.
function parseInvites(c: Ctx, raw: unknown, by: string | null): { invited: string[] } | { error: string } {
	if (raw === undefined || raw === null) return { invited: [] }
	if (!Array.isArray(raw)) return { error: 'Ugyldig liste over inviterte' }
	const users = getUsers(c.env)
	const set = new Set(raw.map((x) => String(x).trim()))
	for (const u of set) if (!users.includes(u)) return { error: `Ukjent navn: ${u}` }
	if (by) set.add(by)
	if (set.size < (by ? 2 : 1)) return { error: 'Velg minst én å invitere' }
	if (users.every((u) => set.has(u))) return { invited: [] }
	return { invited: users.filter((u) => set.has(u)) }
}

app.get('/api/nights', async (c) => {
	const me = await nightViewer(c)
	const { results } = await c.env.DB.prepare(
		`SELECT n.*, (SELECT COUNT(*) FROM wishes w WHERE w.night_id = n.id) AS wish_count,
		        (SELECT group_concat(i.username, '|') FROM night_invites i WHERE i.night_id = n.id) AS invited,
		        (SELECT w.title FROM wishes w WHERE w.id = n.winner_wish_id) AS winner_title,
		        (SELECT w.tmdb_id FROM wishes w WHERE w.id = n.winner_wish_id) AS winner_tmdb_id,
		        (SELECT w.poster_path FROM wishes w WHERE w.id = n.winner_wish_id) AS winner_poster,
		        (SELECT COUNT(*) FROM night_rsvps r WHERE r.night_id = n.id AND r.status = 'yes') AS yes_count,
		        (SELECT group_concat(r.username || ':' || r.status, '|') FROM night_rsvps r WHERE r.night_id = n.id) AS rsvps,
		        (SELECT group_concat(v.username, '|') FROM wish_votes v JOIN wishes w ON w.id = v.wish_id WHERE w.night_id = n.id) AS vote_users
		 FROM movie_nights n
		 ${me ? `WHERE ${NIGHT_VISIBLE}` : ''}
		 ORDER BY (n.status = 'open') DESC, CASE WHEN n.status = 'open' THEN n.date END ASC, n.date DESC`,
	)
		.bind(...(me ? [me, me] : []))
		.all<Record<string, unknown>>()
	return c.json({ results: results.map((n) => ({ ...n, invited: n.invited ? String(n.invited).split('|') : [] })) })
})

app.get('/api/nights/:id', async (c) => {
	const id = Number(c.req.param('id'))
	const night = await visibleNight(c, id)
	if (!night) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	const invited = await nightInvites(c, id)
	const { results } = await c.env.DB.prepare(
		`SELECT w.*, (SELECT group_concat(v.username, '|') FROM wish_votes v WHERE v.wish_id = w.id) AS voters,
		        (SELECT group_concat(${ownedFormats('l.')}, '|') FROM library l WHERE l.tmdb_id = w.tmdb_id AND l.media_type = 'movie') AS library_formats
		 FROM wishes w WHERE w.night_id = ?`,
	)
		.bind(id)
		.all<any>()
	const wishes = results
		.map((w) => ({ ...w, voters: w.voters ? String(w.voters).split('|') : [] }))
		.sort((a, b) => b.voters.length - a.voters.length || a.id - b.id)
	const rsvps = await c.env.DB.prepare(`SELECT username, status FROM night_rsvps WHERE night_id = ?`).bind(id).all<{ username: string; status: string }>()
	// users = de som er invitert (alle når listen er tom); brukes til «Ikke svart»
	return c.json({ night, wishes, max_wishes: MAX_WISHES, rsvps: rsvps.results, invited, users: invited.length ? invited : getUsers(c.env) })
})

// Endre hvem som er invitert: den som opprettet kvelden, eller admin. invited: null = alle.
app.put('/api/nights/:id/invites', async (c) => {
	const id = Number(c.req.param('id'))
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const night = await visibleNight<{ created_by: string | null }>(c, id)
	if (!night) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	if (!(await isAdmin(c)) && (await getIdentity(c)) !== night.created_by)
		return c.json({ error: 'Bare den som opprettet kvelden (eller admin) kan endre hvem som er invitert' }, 403)
	const p = parseInvites(c, b.invited, night.created_by)
	if ('error' in p) return c.json({ error: p.error }, 400)
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM night_invites WHERE night_id = ?`).bind(id),
		...p.invited.map((u) => c.env.DB.prepare(`INSERT INTO night_invites (night_id, username) VALUES (?, ?)`).bind(id, u)),
	])
	return c.json({ ok: true, invited: p.invited })
})

// Svar på om du kommer (yes / maybe / no), eller ta svaret tilbake (status: null). Virker også etter at vinneren er valgt.
app.post('/api/nights/:id/rsvp', async (c) => {
	const id = Number(c.req.param('id'))
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const status = b.status === null ? null : String(b.status)
	if (status !== null && !RSVP_STATUSER.includes(status)) return c.json({ error: 'Ugyldig svar' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const night = await visibleNight(c, id)
	if (!night) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	if (status === null) await c.env.DB.prepare(`DELETE FROM night_rsvps WHERE night_id = ? AND username = ?`).bind(id, who.user).run()
	else
		await c.env.DB.prepare(
			`INSERT INTO night_rsvps (night_id, username, status) VALUES (?, ?, ?)
			 ON CONFLICT (night_id, username) DO UPDATE SET status = excluded.status, updated_at = datetime('now')`,
		)
			.bind(id, who.user, status)
			.run()
	return c.json({ ok: true, status })
})

// Opprett en filmkveld: admin via /api/admin/nights, alle andre (med bekreftet navn) via /api/nights
async function createNight(c: Ctx, b: any, by: string | null) {
	const title = String(b?.title ?? '').trim()
	const date = String(b?.date ?? '').trim()
	const note = String(b?.note ?? '').trim()
	if (!title || title.length > 100) return c.json({ error: 'Gi kvelden en tittel (maks 100 tegn)' }, 400)
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return c.json({ error: 'Velg en dato' }, 400)
	if (note.length > 500) return c.json({ error: 'Notatet er for langt (maks 500 tegn)' }, 400)
	const p = parseInvites(c, b?.invited, by)
	if ('error' in p) return c.json({ error: p.error }, 400)
	// Kvelden og invitasjonene i én batch (én transaksjon), så en kveld aldri står synlig for alle uten invitasjonene sine.
	// MAX(id) er kvelden som nettopp ble lagt inn (AUTOINCREMENT, og batchen kjører samlet).
	const [res] = await c.env.DB.batch([
		c.env.DB.prepare(`INSERT INTO movie_nights (title, date, note, created_by) VALUES (?, ?, ?, ?)`).bind(title, date, note || null, by),
		...p.invited.map((u) => c.env.DB.prepare(`INSERT INTO night_invites (night_id, username) SELECT MAX(id), ? FROM movie_nights`).bind(u)),
	])
	return c.json({ ok: true, id: res.meta.last_row_id, invited: p.invited }, 201)
}

app.post('/api/admin/nights', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	return createNight(c, await c.req.json<any>().catch(() => null), await getIdentity(c))
})

// Alle brukere kan foreslå en filmkveld. Admin velger fortsatt vinner og kan slette kvelder.
app.post('/api/nights', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	return createNight(c, b, who.user)
})

// Ta med ønskene som ikke vant til en annen åpen kveld. Hvert ønske får forslagsstillerens stemme, som et nytt ønske.
// Filmer som allerede er ønsket der, og ønsker over grensen per person, hoppes over.
app.post('/api/nights/:id/carry', async (c) => {
	const from = Number(c.req.param('id'))
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const to = Number(b.to)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	if (!Number.isInteger(to) || to === from) return c.json({ error: 'Velg en annen kveld' }, 400)
	const src = await visibleNight<{ id: number; winner_wish_id: number | null }>(c, from)
	const dst = await visibleNight<{ status: string }>(c, to)
	if (!src || !dst) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	if (dst.status !== 'open') return c.json({ error: 'Den kvelden er avsluttet' }, 409)
	const { results: wishes } = await c.env.DB.prepare(`SELECT id, tmdb_id, title, year, poster_path, username, comment FROM wishes WHERE night_id = ? AND id IS NOT ? ORDER BY id`)
		.bind(from, src.winner_wish_id)
		.all<{ id: number; tmdb_id: number; title: string; year: number | null; poster_path: string | null; username: string; comment: string | null }>()
	const { results: existing } = await c.env.DB.prepare(`SELECT tmdb_id, username FROM wishes WHERE night_id = ?`).bind(to).all<{ tmdb_id: number; username: string }>()
	const have = new Set(existing.map((e) => e.tmdb_id))
	const perUser = new Map<string, number>()
	for (const e of existing) perUser.set(e.username, (perUser.get(e.username) ?? 0) + 1)
	const stmts: D1PreparedStatement[] = []
	let skipped = 0
	for (const w of wishes) {
		if (have.has(w.tmdb_id) || (perUser.get(w.username) ?? 0) >= MAX_WISHES) {
			skipped++
			continue
		}
		have.add(w.tmdb_id)
		perUser.set(w.username, (perUser.get(w.username) ?? 0) + 1)
		stmts.push(
			c.env.DB.prepare(`INSERT INTO wishes (night_id, tmdb_id, title, year, poster_path, username, comment) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(to, w.tmdb_id, w.title, w.year, w.poster_path, w.username, w.comment),
			c.env.DB.prepare(`INSERT OR IGNORE INTO wish_votes (wish_id, username) SELECT id, ? FROM wishes WHERE night_id = ? AND tmdb_id = ?`).bind(w.username, to, w.tmdb_id),
		)
	}
	if (stmts.length) await c.env.DB.batch(stmts)
	return c.json({ ok: true, copied: stmts.length / 2, skipped })
})

app.patch('/api/admin/nights/:id', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const id = Number(c.req.param('id'))
	const b = await c.req.json<{ winner_wish_id?: number | null }>().catch(() => ({} as { winner_wish_id?: number | null }))
	if (b.winner_wish_id === null) {
		await c.env.DB.prepare(`UPDATE movie_nights SET winner_wish_id = NULL, status = 'open' WHERE id = ?`).bind(id).run()
		return c.json({ ok: true })
	}
	const wid = Number(b.winner_wish_id)
	const wish = await c.env.DB.prepare(`SELECT id FROM wishes WHERE id = ? AND night_id = ?`).bind(wid, id).first()
	if (!wish) return c.json({ error: 'Ønsket hører ikke til denne kvelden' }, 400)
	await c.env.DB.prepare(`UPDATE movie_nights SET winner_wish_id = ?, status = 'closed' WHERE id = ?`).bind(wid, id).run()
	return c.json({ ok: true })
})

// Slett en filmkveld: admin, eller den som opprettet den (`created_by`)
app.delete('/api/nights/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const night = await visibleNight<{ created_by: string | null }>(c, id)
	if (!night) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	if (!(await isAdmin(c))) {
		const me = await getIdentity(c)
		if (!me || me !== night.created_by) return c.json({ error: 'Bare den som opprettet kvelden (eller admin) kan slette den' }, 403)
	}
	return deleteNight(c, id)
})

app.delete('/api/admin/nights/:id', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	return deleteNight(c, Number(c.req.param('id')))
})

async function deleteNight(c: Ctx, id: number) {
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM wish_votes WHERE wish_id IN (SELECT id FROM wishes WHERE night_id = ?)`).bind(id),
		c.env.DB.prepare(`DELETE FROM wishes WHERE night_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM night_rsvps WHERE night_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM night_invites WHERE night_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM movie_nights WHERE id = ?`).bind(id),
	])
	return c.json({ ok: true })
}

// Legg inn et ønske (en film) på en åpen filmkveld. Ønsket får automatisk din stemme.
app.post('/api/nights/:id/wishes', async (c) => {
	const nightId = Number(c.req.param('id'))
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const tmdbId = Number(b.tmdb_id)
	const title = String(b.title ?? '').trim()
	const year = Number(b.year) || null
	const comment = String(b.comment ?? '').trim()
	const poster = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	if (!Number.isInteger(tmdbId) || tmdbId <= 0 || !title || title.length > 200) return c.json({ error: 'Ugyldig film' }, 400)
	if (comment.length > 300) return c.json({ error: 'Kommentaren er for lang (maks 300 tegn)' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)

	const night = await visibleNight<{ status: string }>(c, nightId)
	if (!night) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	if (night.status !== 'open') return c.json({ error: 'Denne kvelden er avsluttet' }, 409)
	const dup = await c.env.DB.prepare(`SELECT id FROM wishes WHERE night_id = ? AND tmdb_id = ?`).bind(nightId, tmdbId).first()
	if (dup) return c.json({ error: 'Denne filmen er allerede ønsket. Gi den en stemme i stedet.' }, 409)
	const mine = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM wishes WHERE night_id = ? AND username = ?`).bind(nightId, who.user).first<{ n: number }>()
	if ((mine?.n ?? 0) >= MAX_WISHES) return c.json({ error: `Maks ${MAX_WISHES} ønsker per person. Slett et for å legge til et nytt.` }, 409)

	// INSERT OR IGNORE: to samtidige ønsker av samme film ga før 500-feil (UNIQUE), funnet i lasttesten 2026-12-11.
	// Stemmen legges bare inn når ønsket faktisk ble lagt inn nå (changes() > 0); ellers får den andre «allerede ønsket».
	const [ins] = await c.env.DB.batch([
		c.env.DB.prepare(`INSERT OR IGNORE INTO wishes (night_id, tmdb_id, title, year, poster_path, username, comment) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
			nightId,
			tmdbId,
			title,
			year,
			poster,
			who.user,
			comment || null,
		),
		c.env.DB.prepare(`INSERT OR IGNORE INTO wish_votes (wish_id, username) SELECT id, ? FROM wishes WHERE night_id = ? AND tmdb_id = ? AND changes() > 0`).bind(
			who.user,
			nightId,
			tmdbId,
		),
	])
	if (!ins.meta.changes) return c.json({ error: 'Denne filmen er allerede ønsket. Gi den en stemme i stedet.' }, 409)
	return c.json({ ok: true }, 201)
})

// Admin kan slette alle ønsker. Andre bare egne.
app.delete('/api/wishes/:id', async (c) => {
	const id = Number(c.req.param('id'))
	const wish = await c.env.DB.prepare(`SELECT id, username FROM wishes WHERE id = ?`).bind(id).first<{ id: number; username: string }>()
	if (!wish) return c.json({ ok: true, deleted: 0 })
	if (!(await isAdmin(c))) {
		const me = await getIdentity(c)
		if (!me) return c.json({ error: 'Velg navnet ditt først' }, 403)
		if (wish.username !== me) return c.json({ error: 'Du kan bare slette dine egne ønsker' }, 403)
	}
	await c.env.DB.batch([
		c.env.DB.prepare(`UPDATE movie_nights SET winner_wish_id = NULL, status = 'open' WHERE winner_wish_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM wish_votes WHERE wish_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM wishes WHERE id = ?`).bind(id),
	])
	return c.json({ ok: true, deleted: 1 })
})

// Gi eller ta tilbake stemmen din på et ønske
app.post('/api/wishes/:id/vote', async (c) => {
	const id = Number(c.req.param('id'))
	const b = await c.req.json<any>().catch(() => null)
	const who = await actAs(c, b?.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const wn = await c.env.DB.prepare(`SELECT night_id FROM wishes WHERE id = ?`).bind(id).first<{ night_id: number }>()
	const row = wn ? await visibleNight<{ status: string }>(c, wn.night_id) : null
	if (!row) return c.json({ error: 'Fant ikke ønsket' }, 404)
	if (row.status !== 'open') return c.json({ error: 'Denne kvelden er avsluttet' }, 409)
	const del = await c.env.DB.prepare(`DELETE FROM wish_votes WHERE wish_id = ? AND username = ?`).bind(id, who.user).run()
	if (del.meta.changes) return c.json({ ok: true, voted: false })
	// OR IGNORE: dobbelttrykk (to samtidige kall) ga før 500-feil (PRIMARY KEY), funnet i lasttesten 2026-12-11. Nå står stemmen på.
	await c.env.DB.prepare(`INSERT OR IGNORE INTO wish_votes (wish_id, username) VALUES (?, ?)`).bind(id, who.user).run()
	return c.json({ ok: true, voted: true })
})

/* ---------- Bibliotek (importert fra CLZ Movies) ---------- */

const norm = (s: string) =>
	s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()

// Første regissør som 'Etternavn, Fornavn' (siste ord regnes som etternavn)
function directorSortKey(d: string | null | undefined): string | null {
	const first = (d ?? '').split('|')[0].trim()
	if (!first) return null
	const i = first.lastIndexOf(' ')
	return i < 0 ? first : `${first.slice(i + 1)}, ${first.slice(0, i).trim()}`
}

type Match = {
	tmdb_id: number | null
	tmdb_title: string | null
	poster_path: string | null
	media_type: 'movie' | 'tv'
	match: 'exact' | 'fuzzy' | 'none'
}

const SEASON_RE =
	/^(.+?)\s*[:\-–]\s*(?:the\s+)?(?:complete\s+)?(?:(?:series|collection|seasons?)\b|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th))\s+season\b).*$/i
const EDITION_RE =
	/\s*[-–:(\[]?\s*(?:the\s+)?(?:extended|unrated|uncut|theatrical|final cut|restored|remastered|director'?s?\s+cut|directors'?\s+cut|black and white|special edition|collector'?s edition|criterion collection|limited edition|ultimate edition|anniversary edition|international (?:cut|version)|redux)\b[^)\]]*[)\]]?\s*$/i

// Tittelvarianter til oppslag: uten utgave-tillegg, uten ': Season 4', og undertittel
function titleVariants(title: string): { variants: string[]; series: boolean } {
	const orig = title.trim()
	let t = orig
	let series = false
	const sm = t.match(SEASON_RE)
	if (sm && sm[1].trim().length >= 2) {
		series = true
		t = sm[1].trim()
	}
	for (let i = 0; i < 3; i++) {
		const stripped = t.replace(EDITION_RE, '').trim()
		if (stripped === t || stripped.length < 3) break
		t = stripped
	}
	const out = [t]
	if (orig !== t && !series) out.push(orig)
	const parts = t.split(/\s*[:–]\s+|\s+-\s+/).map((p) => p.trim())
	if (parts.length > 1) {
		const last = parts[parts.length - 1]
		if (last.length >= 6) out.push(last)
	}
	return { variants: [...new Set(out)].slice(0, 3), series }
}

// Finn film eller TV-serie i TMDB ut fra tittel + år. Maks 5 oppslag per tittel.
// Reserve: spør OMDb (IMDb-basert) om tittelen, og slå opp IMDb-koden i TMDB. Maks 3 oppslag. Treff merkes «fuzzy» så de kan sjekkes.
async function omdbMatch(c: Ctx, variants: string[], year: number): Promise<Match | null> {
	const key = c.env.OMDB_API_KEY
	if (!key) return null
	const ask = async (title: string, withYear: boolean): Promise<string | null> => {
		const u = new URL('https://www.omdbapi.com/')
		u.searchParams.set('apikey', key)
		u.searchParams.set('t', title)
		if (withYear && year) u.searchParams.set('y', String(year))
		const res = await fetch(u, { cf: { cacheTtl: 2592000, cacheEverything: true } })
		if (!res.ok) return null
		const d = await res.json<any>()
		return d?.Response === 'True' && /^tt\d{6,10}$/.test(d.imdbID ?? '') ? d.imdbID : null
	}
	let imdb = await ask(variants[0], true)
	if (!imdb && year) imdb = await ask(variants[0], false)
	if (!imdb) return null
	const f = await tmdb(c, `/find/${imdb}`, { external_source: 'imdb_id', language: 'en-US' })
	const mv = f.movie_results?.[0]
	if (mv) return { tmdb_id: mv.id, tmdb_title: mv.title ?? null, poster_path: mv.poster_path ?? null, media_type: 'movie', match: 'fuzzy' }
	const tv = f.tv_results?.[0]
	if (tv) return { tmdb_id: tv.id, tmdb_title: tv.name ?? null, poster_path: tv.poster_path ?? null, media_type: 'tv', match: 'fuzzy' }
	return null
}

// moviesOnly: bare filmer (Letterboxd har ikke TV-serier); da tas også beste film fra samme år (±1) som usikkert treff
async function matchTitle(c: Ctx, rawTitle: string, year: number, useOmdb = false, moviesOnly = false): Promise<Match> {
	const none: Match = { tmdb_id: null, tmdb_title: null, poster_path: null, media_type: 'movie', match: 'none' }
	try {
		const { variants, series } = titleVariants(rawTitle)
		const v0 = variants[0]
		const base = { language: 'en-US', include_adult: 'false' }
		const get = async (path: string, params: Record<string, string>): Promise<any[]> => (await tmdb(c, path, params)).results ?? []
		const nameOf = (r: any, t: 'movie' | 'tv') => (t === 'tv' ? r.name : r.title) ?? ''
		const origOf = (r: any, t: 'movie' | 'tv') => (t === 'tv' ? r.original_name : r.original_title) ?? ''
		const eq = (r: any, t: 'movie' | 'tv', x: string) => norm(nameOf(r, t)) === x || norm(origOf(r, t)) === x
		const mk = (r: any, t: 'movie' | 'tv', m: 'exact' | 'fuzzy'): Match => ({
			tmdb_id: r.id,
			tmdb_title: nameOf(r, t) || null,
			poster_path: r.poster_path ?? null,
			media_type: t,
			match: m,
		})
		const ry = (r: any) => Number((r.release_date ?? '').slice(0, 4)) || 0
		const tvExact = async () => {
			const hit = (await get('/search/tv', { ...base, query: v0 })).find((r) => eq(r, 'tv', norm(v0)))
			return hit ? mk(hit, 'tv', 'exact') : null
		}

		if (series && !moviesOnly) {
			const m = await tvExact()
			if (m) return m
		}

		let first: any[] = []
		let anyFirst: any[] = []
		for (let i = 0; i < variants.length; i++) {
			const v = variants[i]
			if (!year && i > 0) break
			const list = year ? await get('/search/movie', { ...base, query: v, primary_release_year: String(year) }) : []
			if (i === 0) first = list
			const hit = list.find((r) => eq(r, 'movie', norm(v)))
			if (hit) return mk(hit, 'movie', 'exact')
			if (i === 0) {
				const any = await get('/search/movie', { ...base, query: v })
				anyFirst = any
				const near = any.find((r) => eq(r, 'movie', norm(v)) && (!year || Math.abs(ry(r) - year) <= 1))
				if (near) return mk(near, 'movie', 'exact')
			}
		}

		if (!series && !moviesOnly) {
			const m = await tvExact()
			if (m) return m
		}

		// Usikkert treff: samme år, og tittelen ligner (del av tittel)
		const bn = norm(v0.split(/[:(]/)[0])
		const fuzzy = first.find((r) => {
			const t = norm(r.title ?? '')
			return eq(r, 'movie', bn) || (bn.length >= 4 && (t.includes(bn) || bn.includes(t)))
		})
		if (fuzzy) return mk(fuzzy, 'movie', 'fuzzy')
		if (moviesOnly) {
			// Samme tittel, men annet år hos TMDB (f.eks. «Force of Evil»: 1948 på Letterboxd/IMDb, 1950 hos TMDB): nærmeste år
			const same = anyFirst.filter((r) => eq(r, 'movie', norm(v0)))
			if (year) same.sort((a, b) => Math.abs(ry(a) - year) - Math.abs(ry(b) - year))
			const best = first[0] ?? same[0] ?? anyFirst.find((r) => !year || Math.abs(ry(r) - year) <= 1)
			if (best) return mk(best, 'movie', 'fuzzy')
		}
		if (useOmdb) return (await omdbMatch(c, variants, year)) ?? none
		return none
	} catch {
		return none
	}
}

const LIB_SORTS: Record<string, string> = {
	title: 'title COLLATE NOCASE',
	year_desc: '(year = 0), year DESC, title COLLATE NOCASE',
	year_asc: '(year = 0), year ASC, title COLLATE NOCASE',
	director: "(director_sort IS NULL OR director_sort = ''), director_sort COLLATE NOCASE, year, title COLLATE NOCASE",
}

app.get('/api/library', async (c) => {
	const q = (c.req.query('q') ?? '').trim()
	const format = (c.req.query('format') ?? '').trim()
	const director = (c.req.query('director') ?? '').trim()
	const decade = Math.trunc(Number(c.req.query('decade'))) || 0
	const tmdbId = Number(c.req.query('tmdb_id')) || 0
	// ids: kommaliste med TMDB-id-er (filmer), f.eks. filmene til en skuespiller fra personsiden. json_each gir én bundet verdi.
	const ids = (c.req.query('ids') ?? '').split(',').map((x) => Math.trunc(Number(x))).filter((x) => x > 0).slice(0, 500)
	const unmatched = c.req.query('unmatched') === '1'
	const orderBy = LIB_SORTS[c.req.query('sort') ?? ''] ?? LIB_SORTS.title
	const limit = Math.min(Math.max(Number(c.req.query('limit')) || 60, 1), 200)
	const offset = Math.max(Number(c.req.query('offset')) || 0, 0)

	// Filmvinduet (tmdb_id + all=1): radene fra alle bibliotekene, så merket kan vise hvem som har filmen
	const allLibs = c.req.query('all') === '1' && tmdbId > 0
	const where: string[] = allLibs ? [] : ['owner = ?']
	const args: (string | number)[] = allLibs ? [] : [await viewLib(c)]
	if (q) {
		const imdb = q.match(IMDB_RE)
		if (imdb) {
			// IMDb-kode: finn TMDB-id(er) og se om de finnes i biblioteket
			let hits: Hit[] = []
			try {
				hits = await searchTmdb(c, imdb[0], 'multi')
			} catch {}
			if (!hits.length) where.push('0')
			else (where.push('(' + hits.map(() => '(tmdb_id = ? AND media_type = ?)').join(' OR ') + ')'), hits.forEach((h) => args.push(h.id, h.media_type)))
		} else {
			// Tittel, regissør, eller en person i medvirkende (skuespiller, foto, manus) fra `library_people`. I tillegg søkenøklene:
			// hvert ord i søket (uten aksenter og tegn) må finnes i tittel/regissør, eller i navnet til én og samme person.
			await fillSearchKeys(c.env.DB, 200, 500).catch(() => 0) // nye og endrede rader; resten fylles av «Hent medvirkende»
			const words = [...new Set(q.split(/\s+/).map(searchKey).filter(Boolean))].slice(0, 6)
			const all = (col: string) => words.map(() => `${col} LIKE ?`).join(' AND ')
			// Medvirkende sjekkes i ett EXISTS (navn eller søkenøkkel), så hver film leser sine medvirkende bare én gang.
			// Lasttesten 2026-12-11: to EXISTS og egen telling ga ca. 500 000 leste D1-rader per søk (gratisplanen: 5 mill. per døgn).
			where.push(
				`(title LIKE ? OR tmdb_title LIKE ? OR director LIKE ?` +
					(words.length ? ` OR (${all('search_key')})` : '') +
					` OR EXISTS (SELECT 1 FROM library_people p WHERE ${LP_MATCH} AND (p.name LIKE ?` +
					(words.length ? ` OR (${all('p.name_key')})` : '') +
					')))',
			)
			args.push(`%${q}%`, `%${q}%`, `%${q}%`)
			for (const w of words) args.push(`%${w}%`)
			args.push(`%${q}%`)
			for (const w of words) args.push(`%${w}%`)
		}
	}
	if (KIND_SQL[c.req.query('kind') ?? '']) where.push(KIND_SQL[c.req.query('kind') ?? ''])
	if (format) (where.push('formats LIKE ?'), args.push(`%${format}%`))
	if (director) {
		// Også uten aksenter, så «Shōhei Imamura» finner «Shohei Imamura» fra CLZ
		const plain = director.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
		where.push('(director LIKE ? OR director LIKE ?)')
		args.push(`%${director}%`, `%${plain}%`)
	}
	if (decade > 0) (where.push('(year >= ? AND year < ?)'), args.push(decade, decade + 10))
	// Sjanger (punkt 180): hele navnet mellom skilletegnene, så «Drama» ikke treffer «Historical Drama»
	const genre = (c.req.query('genre') ?? '').trim()
	if (genre) (where.push("(' | ' || genres || ' | ') LIKE ?"), args.push(`% | ${genre} | %`))
	// Karakter (punkt 180): snittet vårt i [lo, hi), eller «none» for filmer uten karakter
	const rating = (c.req.query('rating') ?? '').trim()
	const avgSql = '(SELECT ROUND(AVG(r.rating), 1) FROM ratings r WHERE r.tmdb_id = library.tmdb_id AND r.media_type = library.media_type)'
	const rr = rating.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/)
	if (rating === 'none') where.push(`${avgSql} IS NULL`)
	else if (rr) (where.push(`${avgSql} >= ? AND ${avgSql} < ?`), args.push(Number(rr[1]), Number(rr[2])))
	if (tmdbId) (where.push('tmdb_id = ?'), args.push(tmdbId))
	// Personfilter fra personsiden: filmene med personen i rollen (library_people), og/eller TMDB-id-ene fra personsiden (ids)
	const personId = Math.trunc(Number(c.req.query('person'))) || 0
	const personRole = c.req.query('role') && c.req.query('role') !== 'all' ? asRole(c.req.query('role')) : null
	if (personId || c.req.query('ids') !== undefined) {
		const parts: string[] = []
		if (personId)
			(parts.push(`EXISTS (SELECT 1 FROM library_people p WHERE ${LP_MATCH} AND p.person_id = ?${personRole ? ' AND p.role = ?' : ''})`),
			args.push(personId),
			personRole && args.push(personRole))
		if (c.req.query('ids') !== undefined) (parts.push("(media_type = 'movie' AND tmdb_id IN (SELECT value FROM json_each(?)))"), args.push(JSON.stringify(ids)))
		// Regissør etter navn for filmer uten regi fra TMDB (uten treff, eller tomme TMDB-oppføringer som Small Axe-filmene).
		// Sendes bare når personen har regi blant bidragene, så en skuespiller med samme navn ikke får dem.
		const dirName = (c.req.query('dirname') ?? '').trim()
		if (dirName.length >= 3) {
			const plain = dirName.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
			parts.push(
				`((director LIKE ? OR director LIKE ?) AND NOT EXISTS (SELECT 1 FROM library_people p WHERE ${LP_MATCH} AND p.role = 'director'))`,
			)
			args.push(`%${dirName}%`, `%${plain}%`)
		}
		where.push('(' + parts.join(' OR ') + ')')
	}
	const mediaType = c.req.query('media_type')
	if (mediaType === 'movie' || mediaType === 'tv') (where.push('media_type = ?'), args.push(mediaType))
	if (unmatched) where.push('tmdb_id IS NULL AND episode IS NULL AND collection = 0')
	// Søk-fanen: filmer som ikke finnes som film hos TMDB (uten treff eller koblet til en episode), så de også kan søkes opp der
	if (c.req.query('notmdb') === '1') where.push('tmdb_id IS NULL AND collection = 0')
	if (c.req.query('review') === '1') where.push("((tmdb_id IS NULL AND episode IS NULL AND collection = 0) OR match = 'fuzzy')")
	const w = where.length ? 'WHERE ' + where.join(' AND ') : ''

	// Antallet telles bare for første side, og ikke når klienten ber om å slippe (count=0). Tellingen leser like mange rader som
	// selve søket, så «Vis flere» og hurtigsøkene i Søk og Lister sparer halvparten. total = null betyr «uendret».
	const wantCount = offset === 0 && c.req.query('count') !== '0'
	const [rows, count] = await Promise.all([
		c.env.DB.prepare(
			`SELECT id, owner, title, year, director, genres, formats, runtime, added_date, tmdb_id, tmdb_title, poster_path, media_type, collection, match, episode, manual,
		        (SELECT ROUND(AVG(r.rating), 1) FROM ratings r WHERE r.tmdb_id = library.tmdb_id AND r.media_type = library.media_type) AS avg_rating
		 FROM library ${w} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
		)
			.bind(...args, limit, offset)
			.all(),
		wantCount ? c.env.DB.prepare(`SELECT COUNT(*) AS n FROM library ${w}`).bind(...args).first<{ n: number }>() : Promise.resolve(null),
	])
	return c.json({ results: rows.results, total: wantCount ? (count?.n ?? 0) : null })
})

// Tiår som finnes i biblioteket (til filterknapper)
// Fysisk bibliotek (plater) eller filsamling (Digital). En film kan være i begge.
const KIND_SQL: Record<string, string> = {
	physical: `(formats LIKE '%Blu-ray%' OR formats LIKE '%4K UHD%' OR formats LIKE '%DVD%')`,
	files: `formats LIKE '%Digital%'`,
}

// Tiår, sjangre og regissører (med antall filmer) i valgt bibliotek og type, til nedtrekkene over listen (punkt 180).
// Sjangre og regissører telles per navn: «A | B» og «A|B» deles opp.
app.get('/api/library/facets', async (c) => {
	const kind = KIND_SQL[c.req.query('kind') ?? ''] ?? '1'
	const owner = await viewLib(c)
	const [dec, rows] = await Promise.all([
		c.env.DB.prepare(`SELECT (year / 10) * 10 AS decade, COUNT(*) AS n FROM library WHERE owner = ? AND year > 0 AND ${kind} GROUP BY decade ORDER BY decade`)
			.bind(owner)
			.all(),
		c.env.DB.prepare(`SELECT genres, director, COUNT(*) AS n FROM library WHERE owner = ? AND ${kind} GROUP BY genres, director`)
			.bind(owner)
			.all<{ genres: string | null; director: string | null; n: number }>(),
	])
	const genres = new Map<string, number>()
	const directors = new Map<string, number>()
	for (const r of rows.results) {
		for (const g of new Set(String(r.genres ?? '').split('|').map((x) => x.trim()).filter(Boolean))) genres.set(g, (genres.get(g) ?? 0) + r.n)
		for (const d of new Set(String(r.director ?? '').split('|').map((x) => x.trim()).filter(Boolean))) directors.set(d, (directors.get(d) ?? 0) + r.n)
	}
	const sorted = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nb')).map(([name, n]) => ({ name, n }))
	return c.json({ decades: dec.results, genres: sorted(genres), directors: sorted(directors) })
})

// Last ned ditt eget bibliotek som CSV (punkt 165; hele databasen kan bare admin ta kopi av og gjenopprette).
// Semikolon som skilletegn og BOM først, så filen åpnes riktig i Excel med norske innstillinger.
app.get('/api/library/export', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN' }, 403)
	const cols = ['title', 'year', 'formats', 'director', 'runtime', 'genres', 'media_type', 'tmdb_id', 'tmdb_title', 'episode', 'barcode', 'added_date', 'source_title'] as const
	const { results } = await c.env.DB.prepare(`SELECT ${cols.join(', ')} FROM library WHERE owner = ? ORDER BY title COLLATE NOCASE, year`).bind(owner).all<Record<string, unknown>>()
	const cell = (v: unknown) => {
		const t = v == null ? '' : String(v)
		return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
	}
	const csv = '\ufeff' + [cols.join(';'), ...results.map((r) => cols.map((k) => cell(r[k])).join(';'))].join('\r\n') + '\r\n'
	const day = new Date().toISOString().slice(0, 10)
	const file = `filmtips-bibliotek-${owner.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '-')}-${day}.csv`
	return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${file}"` } })
})

// Bibliotekene som finnes (eier og antall titler), til menyen øverst i Bibliotek
app.get('/api/library/owners', async (c) => {
	const { results } = await c.env.DB.prepare(`SELECT owner, COUNT(*) AS n FROM library GROUP BY owner ORDER BY n DESC`).all<{ owner: string; n: number }>()
	const users = getUsers(c.env)
	return c.json({ owners: results.filter((r) => users.includes(r.owner)), mine: await myLib(c) })
})

// Admin: importer en bunke (maks 8) filmer fra CLZ. Kan kjøres på nytt uten å lage duplikater.
app.post('/api/admin/library/import', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const body = await c.req.json<{ items?: any[] }>().catch(() => ({ items: undefined }))
	const raw = Array.isArray(body.items) ? body.items.slice(0, 8) : []

	const items = raw
		.map((i) => ({
			title: String(i?.title ?? '').trim().slice(0, 200),
			year: Math.min(Math.max(Math.trunc(Number(i?.year)) || 0, 0), 2100),
			formats: String(i?.formats ?? '').trim().slice(0, 100),
			genres: String(i?.genres ?? '').slice(0, 200) || null,
			runtime: Math.trunc(Number(i?.runtime)) || null,
			director: String(i?.director ?? '').slice(0, 200) || null,
			distributor: String(i?.distributor ?? '').slice(0, 200) || null,
			added_date: String(i?.added_date ?? '').slice(0, 30) || null,
		}))
		.filter((i) => i.title && i.formats)

	// Hopp over filmer som allerede er matchet (sparer TMDB-oppslag ved ny import)
	const { results: done } = await c.env.DB.prepare(`SELECT COALESCE(source_title, title) AS title, year FROM library WHERE owner = ? AND tmdb_id IS NOT NULL`).bind(owner).all<{ title: string; year: number }>()
	const matched = new Set(done.map((r) => `${r.title}\u0000${r.year}`))

	const matches = await Promise.all(
		items.map((i) =>
			matched.has(`${i.title}\u0000${i.year}`)
				? Promise.resolve(null)
				: matchTitle(c, i.title, i.year),
		),
	)

	// Finn raden fra forrige import på importtittelen (`source_title`), så titler som er rettet for hånd ikke gir dobbeltrader.
	// Rader merket `manual` (rettet for hånd) får bare nye formater og det som mangler; tittel, år og regissør beholdes.
	for (const [k, i] of items.entries()) {
		const m = matches[k] ?? { tmdb_id: null, tmdb_title: null, poster_path: null, media_type: 'movie' as const, match: 'none' as const }
		const row = await c.env.DB.prepare(
			`SELECT id FROM library WHERE COALESCE(source_title, title) = ? AND (year = ? OR manual = 1) AND owner = ? ORDER BY (year = ?) DESC, manual DESC LIMIT 1`,
		)
			.bind(i.title, i.year, owner, i.year)
			.first<{ id: number }>()
		if (row) {
			await c.env.DB.prepare(
				`UPDATE library SET formats = ?, genres = COALESCE(?, genres), runtime = COALESCE(runtime, ?), distributor = ?, added_date = ?,
				   director = CASE WHEN manual = 1 AND director IS NOT NULL AND director <> '' THEN director ELSE ? END,
				   director_sort = CASE WHEN manual = 1 AND director IS NOT NULL AND director <> '' THEN director_sort ELSE ? END,
				   tmdb_id = COALESCE(tmdb_id, ?), tmdb_title = COALESCE(tmdb_title, ?), poster_path = COALESCE(poster_path, ?),
				   media_type = CASE WHEN tmdb_id IS NULL THEN ? ELSE media_type END, match = CASE WHEN tmdb_id IS NULL THEN ? ELSE match END
				 WHERE id = ?`,
			)
				.bind(i.formats, i.genres, i.runtime, i.distributor, i.added_date, i.director, directorSortKey(i.director), m.tmdb_id, m.tmdb_title, m.poster_path, m.media_type, m.match, row.id)
				.run()
		} else {
			await c.env.DB.prepare(
				`INSERT INTO library (title, source_title, year, formats, genres, runtime, director, director_sort, distributor, added_date, tmdb_id, tmdb_title, poster_path, media_type, match, owner)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			)
				.bind(i.title, i.title, i.year, i.formats, i.genres, i.runtime, i.director, directorSortKey(i.director), i.distributor, i.added_date, m.tmdb_id, m.tmdb_title, m.poster_path, m.media_type, m.match, owner)
				.run()
		}
	}

	const count = (k: string) => matches.filter((m) => m?.match === k).length
	return c.json({
		imported: items.length,
		exact: count('exact'),
		fuzzy: count('fuzzy'),
		none: count('none'),
		skipped: matches.filter((m) => m === null).length,
	})
})

// Admin: rett (eller fjern) TMDB-match for en film/serie i biblioteket. Tittel og plakat hentes fra TMDB.
// Admin: rett tittel, år og regissør for hånd (f.eks. Plex-filer der filnavnet ble tittel, eller titler uten treff hos TMDB).
// Har tittelen treff hos TMDB, settes også den viste tittelen (tmdb_title). En ny «Rett match» kan bytte den tilbake.
app.patch('/api/admin/library/:id/info', async (c) => {
	const id = Number(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const b = await c.req.json<any>().catch(() => ({}))
	const title = String(b.title ?? '').trim()
	const year = b.year === '' || b.year == null ? 0 : Math.trunc(Number(b.year))
	const director = String(b.director ?? '').trim() || null
	if (!title || title.length > 200) return c.json({ error: 'Skriv en tittel (maks 200 tegn)' }, 400)
	if (!Number.isInteger(year) || (year !== 0 && (year < 1880 || year > new Date().getFullYear() + 2))) return c.json({ error: 'Ugyldig år' }, 400)
	if (director && director.length > 200) return c.json({ error: 'Regissørnavnet er for langt' }, 400)
	const res = await c.env.DB.prepare(
		`UPDATE library SET title = ?, year = ?, director = ?, director_sort = ?, manual = 1, source_title = COALESCE(source_title, title),
		   tmdb_title = CASE WHEN tmdb_id IS NULL THEN tmdb_title ELSE ? END WHERE id = ?`,
	)
		.bind(title, year, director, directorSortKey(director), title, id)
		.run()
	return res.meta.changes ? c.json({ ok: true }) : c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
})

app.patch('/api/admin/library/:id', async (c) => {
	const id = Number(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const body = await c.req.json<{ tmdb_id?: number | null; media_type?: string }>().catch(() => ({} as { tmdb_id?: number | null; media_type?: string }))

	if (body.tmdb_id === null) {
		// Eget cover («/api/cover/…») beholdes; bare plakaten fra TMDB fjernes
		const res = await c.env.DB.prepare(
			`UPDATE library SET tmdb_id = NULL, tmdb_title = NULL, poster_path = CASE WHEN poster_path LIKE '/api/cover/%' THEN poster_path ELSE NULL END, media_type = 'movie', match = 'none', episode = NULL WHERE id = ?`,
		)
			.bind(id)
			.run()
		await c.env.DB.prepare(`DELETE FROM library_people WHERE media_type = 'episode' AND tmdb_id = ?`).bind(id).run()
		return res.meta.changes ? c.json({ ok: true }) : c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	}
	const tmdbId = Number(body.tmdb_id)
	const mt: 'movie' | 'tv' = body.media_type === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdbId) || tmdbId <= 0) return c.json({ error: 'Ugyldig TMDB-id' }, 400)

	let d: TmdbDetails
	try {
		d = await tmdbDetails(c, mt, tmdbId)
	} catch {
		return c.json({ error: 'Fant ikke denne tittelen i TMDB' }, 404)
	}
	const res = await c.env.DB.prepare(`UPDATE library SET tmdb_id = ?, tmdb_title = ?, poster_path = CASE WHEN poster_path LIKE '/api/cover/%' THEN poster_path ELSE ? END, media_type = ?, match = 'exact', manual = 1, people_at = NULL, episode = NULL WHERE id = ?`)
		.bind(tmdbId, d.title, d.poster_path, mt, id)
		.run()
	if (!res.meta.changes) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	await c.env.DB.prepare(`DELETE FROM library_people WHERE media_type = 'episode' AND tmdb_id = ?`).bind(id).run()
	await fillMissing(c, id, d)
	peopleSoon(c, tmdbId, mt)
	return c.json({ ok: true })
})

// ---------- Eget cover (admin) ----------
// For titler uten plakat hos TMDB. Nettleseren gjør bildet lite (ca. 342 px bredt, JPEG) og sender det som data-URL.
// Bildet lagres i tabellen `covers` (D1), og `library.poster_path` settes til `/api/cover/<id>?v=<tid>`.
// posterTag i app.js bruker slike stier direkte i stedet for TMDB-adressen. En senere TMDB-match beholder eget cover.
const COVER_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/
app.post('/api/admin/library/:id/cover', async (c) => {
	const id = Number(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const b = await c.req.json<{ data?: string }>().catch(() => ({} as { data?: string }))
	const m = COVER_RE.exec(String(b.data ?? ''))
	if (!m) return c.json({ error: 'Ugyldig bilde (bruk JPEG, PNG eller WebP)' }, 400)
	if (m[2].length > 400_000) return c.json({ error: 'Bildet er for stort' }, 400)
	const row = await c.env.DB.prepare(`SELECT id FROM library WHERE id = ?`).bind(id).first()
	if (!row) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	const path = `/api/cover/${id}?v=${Date.now()}`
	await c.env.DB.batch([
		c.env.DB.prepare(`INSERT INTO covers (library_id, mime, data) VALUES (?, ?, ?) ON CONFLICT (library_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = datetime('now')`).bind(id, m[1], m[2]),
		c.env.DB.prepare(`UPDATE library SET poster_path = ?, manual = 1 WHERE id = ?`).bind(path, id),
	])
	return c.json({ ok: true, poster_path: path })
})

// Fjern eget cover: plakaten fra TMDB brukes igjen (hvis filmen har treff)
app.delete('/api/admin/library/:id/cover', async (c) => {
	const id = Number(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const r = await c.env.DB.prepare(`SELECT tmdb_id, media_type FROM library WHERE id = ?`).bind(id).first<{ tmdb_id: number | null; media_type: string }>()
	if (!r) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	let poster: string | null = null
	if (r.tmdb_id) poster = (await tmdbDetails(c, r.media_type === 'tv' ? 'tv' : 'movie', r.tmdb_id).catch(() => null))?.poster_path ?? null
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM covers WHERE library_id = ?`).bind(id),
		c.env.DB.prepare(`UPDATE library SET poster_path = ? WHERE id = ?`).bind(poster, id),
	])
	return c.json({ ok: true, poster_path: poster })
})

app.get('/api/cover/:id', async (c) => {
	const r = await c.env.DB.prepare(`SELECT mime, data FROM covers WHERE library_id = ?`).bind(Number(c.req.param('id'))).first<{ mime: string; data: string }>()
	if (!r) return c.json({ error: 'Ikke funnet' }, 404)
	const bytes = Uint8Array.from(atob(r.data), (ch) => ch.charCodeAt(0))
	// Adressen har ?v=<tid>, så et nytt bilde får ny adresse og kan hurtigbufres lenge
	return new Response(bytes, { headers: { 'content-type': r.mime, 'cache-control': 'private, max-age=31536000, immutable' } })
})

// Opplysninger fra TMDB til biblioteket: tittel, år, regissør (TV: skaper), spilletid, sjangre og plakat
type TmdbDetails = { title: string | null; year: number; director: string | null; runtime: number | null; genres: string | null; poster_path: string | null }
async function tmdbDetails(c: Ctx, mt: 'movie' | 'tv', id: number): Promise<TmdbDetails> {
	const m = await tmdb(c, `/${mt}/${id}`, { language: 'en-US', ...(mt === 'movie' ? { append_to_response: 'credits' } : {}) }, 86400)
	const names = mt === 'tv' ? ((m.created_by ?? []) as any[]).map((p) => p.name) : ((m.credits?.crew ?? []) as any[]).filter((p) => p.job === 'Director').map((p) => p.name)
	return {
		title: (mt === 'tv' ? m.name : m.title) ?? null,
		year: Number(String((mt === 'tv' ? m.first_air_date : m.release_date) ?? '').slice(0, 4)) || 0,
		director: [...new Set(names.filter(Boolean))].join(' | ') || null,
		runtime: (mt === 'tv' ? Number(m.episode_run_time?.[0]) : Number(m.runtime)) || null,
		genres: ((m.genres ?? []) as any[]).map((g) => g.name).join(' | ') || null,
		poster_path: m.poster_path ?? null,
	}
}
// Fyll bare inn det som mangler (år 0, tom regissør, spilletid, sjangre, plakat). Endrer aldri det som finnes.
// OR IGNORE: hvis nytt år gir samme tittel + år som en annen rad (UNIQUE), hoppes raden over.
const fillMissing = (c: Ctx, id: number, d: TmdbDetails) =>
	c.env.DB.prepare(
		`UPDATE OR IGNORE library SET year = CASE WHEN year = 0 THEN ? ELSE year END, director = COALESCE(NULLIF(director, ''), ?),
		   director_sort = COALESCE(NULLIF(director_sort, ''), ?), runtime = COALESCE(runtime, ?), genres = COALESCE(NULLIF(genres, ''), ?),
		   poster_path = COALESCE(poster_path, ?) WHERE id = ?`,
	)
		.bind(d.year, d.director, directorSortKey(d.director), d.runtime, d.genres, d.poster_path, id)
		.run()

// Medvirkende for en bibliotekrad: vanlige filmer via TMDB-id, filmer koblet til en TV-episode via bibliotekets id
// (`media_type = 'episode'`, `tmdb_id = library.id`). Brukes i søk og personfilter i Bibliotek.
const LP_MATCH = `((p.tmdb_id = library.tmdb_id AND p.media_type = library.media_type) OR (library.episode IS NOT NULL AND p.media_type = 'episode' AND p.tmdb_id = library.id))`

// Søkenøkkel: små bokstaver uten aksenter, mellomrom og tegn, så «almodovar» finner «Almodóvar», «koreeda» «Kore-eda»,
// «oconnor» «O'Connor» og «detoth» «André de Toth». Lagres i library.search_key (tittel + TMDB-tittel + regissør) og
// library_people.name_key. Fylles av fillSearchKeys (NULL = ikke laget ennå; en trigger i D1 nullstiller library.search_key
// når tittel eller regissør endres).
const KEY_FOLD: Record<string, string> = { ø: 'o', ł: 'l', æ: 'ae', ß: 'ss', đ: 'd', œ: 'oe', ı: 'i', ð: 'd', þ: 'th', ħ: 'h', ĸ: 'k', ŋ: 'n' }
function searchKey(s: string | null | undefined): string {
	return String(s ?? '')
		.toLowerCase()
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.replace(/[øłæßđœıðþħĸŋ]/g, (ch) => KEY_FOLD[ch] ?? ch)
		.replace(/[^\p{L}\p{N}]/gu, '')
}
const libKey = (r: { title?: string | null; tmdb_title?: string | null; director?: string | null }) =>
	searchKey(r.title) + searchKey(r.tmdb_title) + searchKey(r.director)

// Lager søkenøkler for rader som mangler dem (nye, endrede eller fra før kolonnene fantes). Én spørring per 1000 rader.
async function fillSearchKeys(db: D1Database, libLimit: number, peopleLimit: number): Promise<number> {
	const stmts: D1PreparedStatement[] = []
	const lib = (
		await db.prepare(`SELECT id, title, tmdb_title, director FROM library WHERE search_key IS NULL LIMIT ?`).bind(libLimit).all<{ id: number; title: string; tmdb_title: string | null; director: string | null }>()
	).results
	const ppl = (await db.prepare(`SELECT rowid AS id, name FROM library_people WHERE name_key IS NULL LIMIT ?`).bind(peopleLimit).all<{ id: number; name: string }>()).results
	const upd = (table: string, col: string, idCol: string, pairs: [number, string][]) => {
		for (let i = 0; i < pairs.length; i += 1000)
			stmts.push(
				db
					.prepare(`UPDATE ${table} SET ${col} = j.k FROM (SELECT value ->> 0 AS id, value ->> 1 AS k FROM json_each(?)) AS j WHERE ${table}.${idCol} = j.id`)
					.bind(JSON.stringify(pairs.slice(i, i + 1000))),
			)
	}
	upd('library', 'search_key', 'id', lib.map((r) => [r.id, libKey(r)]))
	upd('library_people', 'name_key', 'rowid', ppl.map((r) => [r.id, searchKey(r.name)]))
	if (stmts.length) await db.batch(stmts)
	return lib.length + ppl.length
}

// Medvirkende i biblioteket (`library_people`): regi, foto, manus og de 15 første skuespillerne per film, fra TMDB.
// Brukes til søk på skuespillere i Bibliotek og til «Vis i biblioteket» fra personsiden. `library.people_at` markerer
// rader som er hentet. TV-serier hentes ikke (markeres bare). Nøkkel er TMDB-id, så dobbeltrader deler medvirkende.
async function fillPeople(c: Ctx, tmdbId: number, mt: string): Promise<number> {
	if (mt === 'tv') return 0
	const cr = await tmdb(c, `/movie/${tmdbId}/credits`, {}, 86400)
	const rows: [number, string, Role, string | null, number][] = []
	const seen = new Set<string>()
	const add = (p: any, role: Role, note: string | null, ord: number) => {
		const k = `${p.id}:${role}`
		if (!p?.id || !p.name || seen.has(k)) return
		seen.add(k)
		rows.push([p.id, String(p.name).slice(0, 200), role, note ? String(note).slice(0, 200) : null, ord])
	}
	for (const r of ['director', 'photo', 'writer'] as Role[]) peopleInRole(cr, r).forEach((p, i) => add(p, r, r === 'writer' ? p.job : null, i))
	;((cr.cast ?? []) as any[]).slice(0, 15).forEach((p, i) => add(p, 'actor', p.character || null, i))
	const stmts = [c.env.DB.prepare(`DELETE FROM library_people WHERE tmdb_id = ? AND media_type = 'movie'`).bind(tmdbId)]
	// Inntil 14 rader per INSERT (7 bundne verdier per rad = 98; D1 tillater høyst 100)
	for (let i = 0; i < rows.length; i += 14) {
		const part = rows.slice(i, i + 14)
		stmts.push(
			c.env.DB.prepare(`INSERT OR IGNORE INTO library_people (tmdb_id, media_type, person_id, name, role, note, ord, name_key) VALUES ${part.map(() => "(?, 'movie', ?, ?, ?, ?, ?, ?)").join(', ')}`).bind(
				...part.flatMap((r) => [tmdbId, ...r, searchKey(r[1])]),
			),
		)
	}
	await c.env.DB.batch(stmts)
	return rows.length
}

// Nye eller rettede filmer får medvirkende med en gang (i bakgrunnen), så personsøket og «Vis i biblioteket»
// finner dem uten at «Hent medvirkende» må kjøres på nytt. Feiler det, tar «Hent medvirkende» dem senere.
function peopleSoon(c: Ctx, tmdbId: number | null | undefined, mt: string) {
	if (!tmdbId || mt === 'tv') return
	const job = (async () => {
		const row = await c.env.DB.prepare(`SELECT 1 FROM library WHERE tmdb_id = ? AND media_type = ? AND people_at IS NULL LIMIT 1`).bind(tmdbId, mt).first()
		if (!row) return
		await fillPeople(c, tmdbId, mt)
		await c.env.DB.prepare(`UPDATE library SET people_at = datetime('now') WHERE tmdb_id = ? AND media_type = ?`).bind(tmdbId, mt).run()
	})().catch(() => {})
	try {
		c.executionCtx.waitUntil(job)
	} catch {}
}

// ---------- Film koblet til en TV-episode (f.eks. Small Axe) ----------
// Noen filmer finnes hos TMDB bare som en episode i en serie. Raden blir stående som egen film uten TMDB-id
// (tittel, år, regissør og cover fra biblioteket), og `library.episode` = '<serie-id>/<sesong>/<episode>'.
// Medvirkende lagres i `library_people` med `media_type = 'episode'` og `tmdb_id = library.id`.
const EPISODE_RE = /^(\d+)\/(\d+)\/(\d+)$/
function parseEpisode(v: unknown): [number, number, number] | null {
	const s = String(v ?? '').trim()
	const m = s.match(/tv\/(\d+)[^/]*\/season\/(\d+)\/episode\/(\d+)/) ?? s.match(EPISODE_RE)
	if (!m) return null
	const n = [Number(m[1]), Number(m[2]), Number(m[3])] as [number, number, number]
	return n[0] > 0 && n[1] >= 0 && n[2] > 0 ? n : null
}
const episodeCredits = (c: Ctx, [tv, se, ep]: [number, number, number]) => tmdb(c, `/tv/${tv}/season/${se}/episode/${ep}`, { language: 'en-US', append_to_response: 'credits' }, 86400)

// Regi, foto, manus og skuespillere fra episoden (gjester først, så faste), samme regler som fillPeople
async function fillEpisodePeople(c: Ctx, libId: number, d: any): Promise<number> {
	const crew = ((d.crew ?? d.credits?.crew ?? []) as any[])
	const cast = [...((d.guest_stars ?? d.credits?.guest_stars ?? []) as any[]), ...((d.credits?.cast ?? []) as any[])]
	const cr = { crew, cast }
	const rows: [number, string, Role, string | null, number][] = []
	const seen = new Set<string>()
	const add = (p: any, role: Role, note: string | null, ord: number) => {
		const k = `${p?.id}:${role}`
		if (!p?.id || !p.name || seen.has(k)) return
		seen.add(k)
		rows.push([p.id, String(p.name).slice(0, 200), role, note ? String(note).slice(0, 200) : null, ord])
	}
	for (const r of ['director', 'photo', 'writer'] as Role[]) peopleInRole(cr, r).forEach((p, i) => add(p, r, r === 'writer' ? p.job : null, i))
	cast.slice(0, 15).forEach((p, i) => add(p, 'actor', p.character || null, i))
	const stmts = [c.env.DB.prepare(`DELETE FROM library_people WHERE tmdb_id = ? AND media_type = 'episode'`).bind(libId)]
	for (let i = 0; i < rows.length; i += 14) {
		const part = rows.slice(i, i + 14)
		stmts.push(
			c.env.DB.prepare(`INSERT OR IGNORE INTO library_people (tmdb_id, media_type, person_id, name, role, note, ord, name_key) VALUES ${part.map(() => "(?, 'episode', ?, ?, ?, ?, ?, ?)").join(', ')}`).bind(
				...part.flatMap((r) => [libId, ...r, searchKey(r[1])]),
			),
		)
	}
	stmts.push(c.env.DB.prepare(`UPDATE library SET people_at = datetime('now') WHERE id = ?`).bind(libId))
	await c.env.DB.batch(stmts)
	return rows.length
}

// Admin: koble en bibliotekrad til en episode (lenke fra themoviedb.org eller '90705/1/2')
app.post('/api/admin/library/:id/episode', async (c) => {
	const id = Number(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const b = await c.req.json<{ episode?: string }>().catch(() => ({} as { episode?: string }))
	const ep = parseEpisode(b.episode)
	if (!ep) return c.json({ error: 'Lim inn en episodelenke som themoviedb.org/tv/90705/season/1/episode/2' }, 400)
	let d: any
	try {
		d = await episodeCredits(c, ep)
	} catch {
		return c.json({ error: 'Fant ikke episoden hos TMDB' }, 404)
	}
	const res = await c.env.DB.prepare(
		`UPDATE library SET episode = ?, tmdb_id = NULL, tmdb_title = NULL, media_type = 'movie', match = 'none', manual = 1,
		   poster_path = CASE WHEN poster_path LIKE '/api/cover/%' THEN poster_path ELSE COALESCE(poster_path, ?) END WHERE id = ?`,
	)
		.bind(ep.join('/'), d.still_path ?? null, id)
		.run()
	if (!res.meta.changes) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	const people = await fillEpisodePeople(c, id, d)
	return c.json({ ok: true, episode: ep.join('/'), name: d.name ?? null, people })
})

// Filmvinduet for en film koblet til en episode: beskrivelse og medvirkende fra episoden
app.get('/api/episode/:tv/:season/:episode', async (c) => {
	const ep = parseEpisode(`${c.req.param('tv')}/${c.req.param('season')}/${c.req.param('episode')}`)
	if (!ep) return c.json({ error: 'Ugyldig episode' }, 400)
	try {
		const d = await episodeCredits(c, ep)
		const uniq = (a: (string | undefined)[]) => [...new Set(a.filter((n): n is string => !!n))]
		const crew = (d.crew ?? []) as any[]
		const crewWith = (...jobs: string[]) => uniq(crew.filter((p) => jobs.includes(p.job)).map((p) => p.name))
		const cast = [...((d.guest_stars ?? []) as any[]), ...((d.credits?.cast ?? []) as any[])]
		const seen = new Set<number>()
		return c.json({
			name: d.name ?? null,
			overview: d.overview ?? '',
			air_date: d.air_date ?? null,
			runtime: d.runtime ?? null,
			directors: crewWith('Director'),
			photo: crewWith('Director of Photography'),
			writers: crewWith(...WRITER_JOBS),
			cast: cast.filter((p) => p?.id && !seen.has(p.id) && seen.add(p.id)).slice(0, 10).map((p) => ({ name: p.name, character: p.character || null })),
		})
	} catch {
		return c.json({ error: 'Kunne ikke hente episoden' }, 502)
	}
})

app.post('/api/admin/library/people', async (c) => {
	if (!(await myLib(c))) return c.json({ error: 'Ikke innlogget' }, 403)
	const { results } = await c.env.DB.prepare(
		`SELECT MIN(id) AS id, tmdb_id, media_type FROM library WHERE tmdb_id IS NOT NULL AND people_at IS NULL GROUP BY tmdb_id, media_type ORDER BY MIN(id) LIMIT 8`,
	).all<{ id: number; tmdb_id: number; media_type: string }>()
	let people = 0
	let failed = 0
	for (const r of results) {
		try {
			people += await fillPeople(c, r.tmdb_id, r.media_type)
		} catch {
			failed++
		}
		// Merkes også ved feil, så én film som ikke finnes hos TMDB ikke stopper resten (kan hentes på nytt via «Rett match»)
		await c.env.DB.prepare(`UPDATE library SET people_at = datetime('now') WHERE tmdb_id = ? AND media_type = ?`).bind(r.tmdb_id, r.media_type).run()
	}
	// Filmer koblet til en TV-episode (uten TMDB-id): medvirkende fra episoden
	const { results: eps } = await c.env.DB.prepare(`SELECT id, episode FROM library WHERE episode IS NOT NULL AND people_at IS NULL ORDER BY id LIMIT 4`).all<{ id: number; episode: string }>()
	for (const r of eps) {
		const ep = parseEpisode(r.episode)
		try {
			if (!ep) throw new Error('Ugyldig episode')
			people += await fillEpisodePeople(c, r.id, await episodeCredits(c, ep))
		} catch {
			failed++
			await c.env.DB.prepare(`UPDATE library SET people_at = datetime('now') WHERE id = ?`).bind(r.id).run()
		}
	}
	const left = await c.env.DB.prepare(
		`SELECT (SELECT COUNT(DISTINCT tmdb_id || ':' || media_type) FROM library WHERE tmdb_id IS NOT NULL AND people_at IS NULL) + (SELECT COUNT(*) FROM library WHERE episode IS NOT NULL AND people_at IS NULL) AS n`,
	).first<{ n: number }>()
	return c.json({ films: results.length + eps.length, people, failed, left: left?.n ?? 0 })
})

// Admin: «🏷 Hent filminfo» (punkt 180, utvidet i 195). Sjanger, regissør, spilletid, land, språk og TMDB-snitt fra TMDB til
// film_info for alle filmer i Sett, Vil se, lister og anbefalinger (også dem i biblioteket, som mangler land og språk).
// En rad uten land (countries IS NULL) er hentet før punkt 195 og hentes på nytt. 40 filmer per kall; klienten kaller i løkke
// til `left` er 0. Filmer TMDB ikke svarer på, får countries = '', så de ikke hentes igjen og igjen (sett NULL for å prøve på nytt).
const FILM_INFO_TODO = `FROM (SELECT media_type, tmdb_id FROM seen_films UNION SELECT media_type, tmdb_id FROM watchlist
	  UNION SELECT media_type, tmdb_id FROM film_list_items UNION SELECT 'movie', tmdb_id FROM recommendations) x
	WHERE NOT EXISTS (SELECT 1 FROM film_info fi WHERE fi.media_type = x.media_type AND fi.tmdb_id = x.tmdb_id AND fi.countries IS NOT NULL)`
app.post('/api/admin/film-info', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const { results } = await c.env.DB.prepare(`SELECT x.media_type, x.tmdb_id ${FILM_INFO_TODO} LIMIT 40`).all<{ media_type: string; tmdb_id: number }>()
	let failed = 0
	await Promise.all(
		results.map(async (r) => {
			const kind = r.media_type === 'tv' ? 'tv' : 'movie'
			infoCache.delete(`${kind}:${r.tmdb_id}`)
			if (await filmInfoFor(c, kind, r.tmdb_id)) return
			failed++
			await c.env.DB.prepare(
				`INSERT INTO film_info (media_type, tmdb_id, countries, fetched_at) VALUES (?, ?, '', datetime('now'))
				 ON CONFLICT (media_type, tmdb_id) DO UPDATE SET countries = COALESCE(film_info.countries, '')`,
			)
				.bind(kind, r.tmdb_id)
				.run()
		}),
	)
	const left = await c.env.DB.prepare(`SELECT COUNT(*) AS n ${FILM_INFO_TODO}`).first<{ n: number }>()
	return c.json({ films: results.length, failed, left: left?.n ?? 0 })
})

// Admin: søkenøkler for rader som mangler dem (første gang alle ~120 000). Kalles i løkke etter «Hent medvirkende».
app.post('/api/admin/library/keys', async (c) => {
	if (!(await myLib(c))) return c.json({ error: 'Ikke innlogget' }, 403)
	const done = await fillSearchKeys(c.env.DB, 2000, 5000)
	const left = await c.env.DB.prepare(
		`SELECT (SELECT COUNT(*) FROM library WHERE search_key IS NULL) + (SELECT COUNT(*) FROM library_people WHERE name_key IS NULL) AS n`,
	).first<{ n: number }>()
	return c.json({ done, left: left?.n ?? 0 })
})

// Admin: fyll inn manglende år, regissør og spilletid for titler som har TMDB-treff. 8 om gangen, fortsett fra after_id.
app.post('/api/admin/library/fill', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const b = await c.req.json<{ after_id?: number }>().catch(() => ({} as { after_id?: number }))
	const after = Math.max(Math.trunc(Number(b.after_id)) || 0, 0)
	const { results } = await c.env.DB.prepare(
		`SELECT id, tmdb_id, media_type FROM library WHERE id > ? AND owner = ? AND tmdb_id IS NOT NULL AND collection = 0
		   AND (year = 0 OR director IS NULL OR director = '' OR runtime IS NULL OR poster_path IS NULL) ORDER BY id LIMIT 8`,
	)
		.bind(after, owner)
		.all<{ id: number; tmdb_id: number; media_type: string }>()
	let filled = 0
	for (const r of results) {
		try {
			const before = await c.env.DB.prepare(`SELECT year, director, runtime FROM library WHERE id = ?`).bind(r.id).first<any>()
			await fillMissing(c, r.id, await tmdbDetails(c, r.media_type === 'tv' ? 'tv' : 'movie', r.tmdb_id))
			const after = await c.env.DB.prepare(`SELECT year, director, runtime FROM library WHERE id = ?`).bind(r.id).first<any>()
			if (JSON.stringify(before) !== JSON.stringify(after)) filled++
		} catch {}
	}
	return c.json({ checked: results.length, filled, last_id: results.at(-1)?.id ?? after, more: results.length === 8 })
})

// Bokssett og samlinger kan ikke matches mot én film
const COLLECTION_RE =
	/\b(collection|trilogy|box ?set|collector'?s set|complete [\w\- ]*(?:series|collection|films|shorts|set)|\d+[- ]film|\d+ films|eighteen films)\b/i
const isCollection = (t: string) => COLLECTION_RE.test(t)

// Regissørnavn fra CLZ ('A | B') mot TMDB-stab: fullt navn, eller samme etternavn + samme forbokstav
function directorsMatch(clz: string | null | undefined, crew: string[]): boolean {
	const a = (clz ?? '').split('|').map((x) => norm(x.replace(/\(.*?\)/g, ''))).filter(Boolean)
	const b = crew.map(norm).filter(Boolean)
	return a.some((x) =>
		b.some((y) => {
			if (x === y || [...x.split(' ')].sort().join(' ') === [...y.split(' ')].sort().join(' ')) return true
			const xs = x.split(' ')
			const ys = y.split(' ')
			return xs.length > 1 && ys.length > 1 && xs[xs.length - 1] === ys[ys.length - 1] && xs[0][0] === ys[0][0] && xs[xs.length - 1].length > 3
		}),
	)
}

// Søkevarianter: «2»→«II», «Dr.»→«Dr», del før « / »
function searchQueries(title: string): string[] {
	const { variants } = titleVariants(title)
	const base = variants[0].split(/\s+\/\s+/)[0].trim()
	const roman = ['', '', 'II', 'III', 'IV', 'V', 'VI']
	const out = [base, base.replace(/\s(\d)$/, (_m, d) => (roman[Number(d)] ? ` ${roman[Number(d)]}` : ` ${d}`)), base.replace(/\./g, '')]
	return [...new Set(out.map((x) => x.trim()).filter((x) => x.length >= 2))].slice(0, 3)
}

// Kontrollert match: kandidater fra TMDB (inkl. alternative titler) godtas bare hvis utgivelsesår (±2) og regissør stemmer.
// Mangler CLZ regissør, godtas bare lik tittel med nøyaktig samme år, og treffet merkes «fuzzy».
async function verifiedMatch(c: Ctx, title: string, year: number, director: string | null, currentId: number | null): Promise<Match | null> {
	if (!year) return null
	const yearOf = (r: any) => Number((r.release_date ?? '').slice(0, 4)) || 0
	const queries = searchQueries(title)
	const ids: number[] = currentId ? [currentId] : []
	const add = (list: any[]) => {
		for (const r of list.slice(0, 5)) if (Math.abs(yearOf(r) - year) <= 2 && yearOf(r) && !ids.includes(r.id)) ids.push(r.id)
	}
	// Første søk begrenses til årstallet, så nyinnspillinger og andre år ikke overstyrer riktig film
	add((await tmdb(c, '/search/movie', { query: queries[0], language: 'en-US', include_adult: 'false', primary_release_year: String(year) })).results ?? [])
	for (const q of queries) {
		if (ids.length >= 3) break
		add((await tmdb(c, '/search/movie', { query: q, language: 'en-US', include_adult: 'false' })).results ?? [])
	}
	const wanted = new Set(queries.map(norm))
	for (const id of ids.slice(0, 3)) {
		const m = await tmdb(c, `/movie/${id}`, { language: 'en-US', append_to_response: 'credits' })
		const y = yearOf(m)
		if (!y || Math.abs(y - year) > 2) continue
		const crew = ((m.credits?.crew ?? []) as any[]).filter((p) => p.job === 'Director').map((p) => p.name as string)
		const hit = (match: 'exact' | 'fuzzy'): Match => ({ tmdb_id: id, tmdb_title: m.title ?? null, poster_path: m.poster_path ?? null, media_type: 'movie', match })
		if (director) {
			if (directorsMatch(director, crew)) return hit('exact')
		} else if (y === year && (wanted.has(norm(m.title ?? '')) || wanted.has(norm(m.original_title ?? '')))) {
			return hit('fuzzy')
		}
	}
	return null
}

// Siste reserve: Wikidata (titler på mange språk) → IMDb-kode → TMDB. Merkes «fuzzy».
async function wikidataMatch(c: Ctx, title: string, year: number): Promise<Match | null> {
	const headers = { 'user-agent': 'filmtips/1.0 (https://filmtips.hallgeirolsen.com)', accept: 'application/json' }
	const q = searchQueries(title)[0]
	const s1 = await fetch(
		`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&type=item&limit=5&language=en&search=${encodeURIComponent(q)}`,
		{ headers, cf: { cacheTtl: 2592000, cacheEverything: true } },
	)
	if (!s1.ok) return null
	const ids = ((await s1.json<any>()).search ?? []).map((x: any) => x.id).filter(Boolean)
	if (!ids.length) return null
	const s2 = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=${ids.join('|')}`, {
		headers,
		cf: { cacheTtl: 2592000, cacheEverything: true },
	})
	if (!s2.ok) return null
	const ents = (await s2.json<any>()).entities ?? {}
	for (const id of ids) {
		const imdb = ents[id]?.claims?.P345?.[0]?.mainsnak?.datavalue?.value
		if (typeof imdb !== 'string' || !/^tt\d{6,10}$/.test(imdb)) continue
		const f = await tmdb(c, `/find/${imdb}`, { external_source: 'imdb_id', language: 'en-US' })
		const mv = (f.movie_results ?? []).find((r: any) => !year || Math.abs((Number((r.release_date ?? '').slice(0, 4)) || 0) - year) <= 2)
		if (mv) return { tmdb_id: mv.id, tmdb_title: mv.title ?? null, poster_path: mv.poster_path ?? null, media_type: 'movie', match: 'fuzzy' }
	}
	return null
}

type RematchRow = { id: number; title: string; year: number; director: string | null; tmdb_id: number | null; match: string }

// Admin: kryssjekk titler uten treff og usikre treff (3 om gangen pga. grensen på 50 oppslag). Klienten sender last_id videre til alle er gått gjennom.
app.post('/api/admin/library/rematch', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const body = await c.req.json<{ after_id?: number }>().catch(() => ({} as { after_id?: number }))
	const after = Math.trunc(Number(body.after_id)) || 0
	const where = `id > ? AND owner = ? AND collection = 0 AND episode IS NULL AND (tmdb_id IS NULL OR (match = 'fuzzy' AND media_type = 'movie'))`
	const { results: rows } = await c.env.DB.prepare(`SELECT id, title, year, director, tmdb_id, match FROM library WHERE ${where} ORDER BY id LIMIT 3`)
		.bind(after, owner)
		.all<RematchRow>()

	const out = await Promise.all(
		rows.map(async (r): Promise<{ kind: 'collection' | 'upgraded' | 'found' | 'same'; m?: Match }> => {
			if (!r.tmdb_id && isCollection(r.title)) return { kind: 'collection' }
			try {
				const v = await verifiedMatch(c, r.title, r.year, r.director, r.tmdb_id)
				if (v) return { kind: r.tmdb_id ? 'upgraded' : 'found', m: v }
				if (r.tmdb_id) return { kind: 'same' }
				const base = await matchTitle(c, r.title, r.year, true)
				if (base.match !== 'none') return { kind: 'found', m: base }
				const w = await wikidataMatch(c, r.title, r.year)
				return w ? { kind: 'found', m: w } : { kind: 'same' }
			} catch {
				return { kind: 'same' }
			}
		}),
	)

	const stmts = rows.flatMap((r, k) => {
		const o = out[k]
		if (o.kind === 'collection') return [c.env.DB.prepare(`UPDATE library SET collection = 1 WHERE id = ?`).bind(r.id)]
		if (!o.m) return []
		return [
			c.env.DB.prepare(`UPDATE library SET tmdb_id = ?, tmdb_title = ?, poster_path = CASE WHEN poster_path LIKE '/api/cover/%' THEN poster_path ELSE ? END, media_type = ?, match = ? WHERE id = ?`).bind(
				o.m.tmdb_id,
				o.m.tmdb_title,
				o.m.poster_path,
				o.m.media_type,
				o.m.match,
				r.id,
			),
		]
	})
	if (stmts.length) await c.env.DB.batch(stmts)

	const lastId = rows.length ? rows[rows.length - 1].id : after
	const left = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM library WHERE ${where}`).bind(lastId, owner).first<{ n: number }>()
	const found = out.filter((o) => o.m && o.kind !== 'upgraded')
	return c.json({
		processed: rows.length,
		exact: out.filter((o) => o.m?.match === 'exact').length,
		fuzzy: found.filter((o) => o.m?.match === 'fuzzy').length,
		tv: found.filter((o) => o.m?.media_type === 'tv').length,
		collection: out.filter((o) => o.kind === 'collection').length,
		none: out.filter((o) => o.kind === 'same').length,
		last_id: lastId,
		remaining: left?.n ?? 0,
	})
})

// ---------- Strekkode: legg til enkeltfilmer ----------
const FORMATS = ['4K UHD', 'Blu-ray', 'DVD', 'Digital']

// Rydd produkttittel fra butikkdatabasen ("Heat (Blu-ray) [1995]" -> "Heat")
function cleanProductTitle(t: string): string {
	return t
		.replace(/[\[(][^\])]*(blu-?ray|dvd|4k|uhd|ultra hd|digital|edition|widescreen|steelbook|region|disc|\b(?:19|20)\d{2}\b)[^\])]*[\])]/gi, ' ')
		.replace(/\b(blu-?ray|dvd|4k ultra hd|4k uhd|4k|uhd|ultra hd|steelbook|widescreen|collector'?s edition|special edition|combo pack|bluray)\b/gi, ' ')
		.replace(/\s+[-–|:,+]+\s*$/, '')
		.replace(/\s{2,}/g, ' ')
		.trim()
}

// Admin: slå opp strekkode. Sjekker eget bibliotek først, deretter UPCitemdb (gratis: 100/dag), og foreslår TMDB-treff (film og TV).
app.get('/api/admin/barcode/:code', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const code = c.req.param('code').replace(/\D/g, '')
	if (code.length < 8 || code.length > 14) return c.json({ error: 'Ugyldig strekkode' }, 400)

	const own = await c.env.DB.prepare(`SELECT id, title, year, formats, tmdb_id, poster_path FROM library WHERE barcode = ? AND owner = ?`).bind(code, owner).first()
	if (own) return c.json({ code, own, product_title: null, results: [] })

	let productTitle: string | null = null
	let note: string | null = null
	try {
		const res = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${code}`, {
			headers: { accept: 'application/json' },
			cf: { cacheTtlByStatus: { '200-299': 2592000, '400-599': 0 } },
		})
		if (res.status === 429) note = 'Oppslagstjenesten er opptatt eller dagskvoten (100) er brukt opp. Søk på tittel i stedet.'
		else if (res.ok) productTitle = ((await res.json<any>())?.items?.[0]?.title as string | undefined) ?? null
		if (!productTitle && !note) note = 'Strekkoden finnes ikke i oppslagstjenesten. Søk på tittel i stedet.'
	} catch {
		note = 'Kunne ikke nå oppslagstjenesten. Søk på tittel i stedet.'
	}

	let results: Hit[] = []
	if (productTitle) {
		try {
			results = (await searchTmdb(c, cleanProductTitle(productTitle), 'multi')).slice(0, 8)
		} catch {
			note = 'TMDB-søket feilet.'
		}
	}
	return c.json({ code, own: null, product_title: productTitle, clean_title: productTitle ? cleanProductTitle(productTitle) : null, results, note })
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
	return c.json({ ok: true, formats: [...remaining].sort().join('|'), removed: rows.length })
})

app.post('/api/admin/library/add', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const b = await c.req.json<{ tmdb_id?: number; media_type?: string; formats?: string[]; barcode?: string }>().catch(() => null)
	const tmdbId = Number(b?.tmdb_id)
	const mt: 'movie' | 'tv' = b?.media_type === 'tv' ? 'tv' : 'movie'
	const formats = [...new Set((b?.formats ?? []).filter((f) => FORMATS.includes(f)))]
	const barcode = String(b?.barcode ?? '').replace(/\D/g, '')
	if (!Number.isInteger(tmdbId) || tmdbId <= 0) return c.json({ error: 'Ugyldig tittel' }, 400)
	if (!formats.length) return c.json({ error: 'Velg minst ett format' }, 400)

	let m: any
	try {
		m = await tmdb(c, `/${mt}/${tmdbId}`, { language: 'en-US', ...(mt === 'movie' ? { append_to_response: 'credits' } : {}) })
	} catch {
		return c.json({ error: 'Fant ikke tittelen i TMDB' }, 404)
	}
	const title = String((mt === 'tv' ? m.name : m.title) ?? '').slice(0, 200)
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
			`UPDATE library SET formats = ?, barcode = COALESCE(?, barcode), tmdb_id = ?, tmdb_title = ?, poster_path = COALESCE(?, poster_path), media_type = ?, director = COALESCE(NULLIF(director, ''), ?), director_sort = COALESCE(NULLIF(director_sort, ''), ?), match = 'exact' WHERE id = ?`,
		)
			.bind(merged, code, tmdbId, title, m.poster_path ?? null, mt, director, directorSortKey(director), row.id)
			.run()
		peopleSoon(c, tmdbId, mt)
		return c.json({ ok: true, title, year, formats: merged, existed: true })
	}
	const merged = formats.sort().join('|')
	await c.env.DB.prepare(
		`INSERT INTO library (title, year, formats, genres, runtime, director, director_sort, tmdb_id, tmdb_title, poster_path, barcode, media_type, match, owner)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'exact', ?)`,
	)
		.bind(title, year, merged, (m.genres ?? []).map((g: any) => g.name).join(' | ') || null, runtime, director, directorSortKey(director), tmdbId, title, m.poster_path ?? null, code, mt, owner)
		.run()
	peopleSoon(c, tmdbId, mt)
	return c.json({ ok: true, title, year, formats: merged, existed: false })
})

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
					`INSERT INTO library (title, source_title, year, formats, runtime, director, director_sort, added_date, media_type, match, owner) VALUES (?, ?, ?, 'Digital', ?, ?, ?, ?, 'movie', 'none', ?)`,
				)
					.bind(i.title, i.title, i.year, i.runtime, i.director, directorSortKey(i.director), i.added_date, owner)
					.run()
				out.none++
				out.added++
				continue
			}
			const d = await tmdb(c, `/movie/${tmdbId}`, { language: 'en-US', append_to_response: 'credits' }, 86400)
			const title = String(d.title ?? i.title).slice(0, 200)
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
				`INSERT INTO library (title, source_title, year, formats, genres, runtime, director, director_sort, added_date, tmdb_id, tmdb_title, poster_path, media_type, match, owner)
				 VALUES (?, ?, ?, 'Digital', ?, ?, ?, ?, ?, ?, ?, ?, 'movie', ?, ?)`,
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
				)
				.run()
			peopleSoon(c, tmdbId, 'movie')
			out.added++
			if (match === 'fuzzy') out.fuzzy++
		} catch {
			out.failed.push(i.year ? `${i.title} (${i.year})` : i.title)
		}
	}
	return c.json(out)
})

app.notFound((c) => (c.req.path.startsWith('/api/') ? c.json({ error: 'Ikke funnet' }, 404) : c.env.ASSETS.fetch(c.req.raw)))

// ---------- Sikkerhetskopi ----------
// Alle tabeller med appens data som én JSON-fil. `user_pins` er bevisst utelatt: en 6-sifret PIN kan gjettes ut fra
// hashen hvis filen kommer på avveie. Etter en gjenoppretting lager hver bruker PIN på nytt. `library_people` er også
// utelatt (stor, og kan hentes på nytt fra TMDB med «Hent medvirkende»).
const BACKUP_TABLES = [
	'library', 'covers', 'recommendations', 'rec_comments', 'film_comments', 'ratings', 'seen_films', 'viewings',
	'film_lists', 'film_list_items', 'film_list_members', 'movie_nights', 'wishes', 'wish_votes', 'night_rsvps', 'night_invites', 'watchlist', 'import_fix',
	// Medvirkende (punkt 159): stor (over 100 000 rader), men uten den må alt hentes fra TMDB på nytt etter en gjenoppretting
	'library_people',
]
const BACKUP_PAGE = 20000 // store tabeller leses i bolker (etter rowid), så ingen enkelt spørring blir for stor
const BACKUP_KEEP = 30 // antall nattlige kopier som beholdes i R2

async function makeBackup(env: Bindings): Promise<string> {
	const tables: Record<string, unknown[]> = {}
	for (const t of BACKUP_TABLES) {
		try {
			const rows: unknown[] = []
			let after = -1
			for (;;) {
				const { results } = await env.DB.prepare(`SELECT rowid AS _rowid, * FROM ${t} WHERE rowid > ? ORDER BY rowid LIMIT ${BACKUP_PAGE}`)
					.bind(after)
					.all<Record<string, unknown>>()
				for (const r of results) {
					after = r._rowid as number
					delete r._rowid
					rows.push(r)
				}
				if (results.length < BACKUP_PAGE) break
			}
			tables[t] = rows
		} catch {
			tables[t] = [] // tabellen finnes ikke (ennå)
		}
	}
	return JSON.stringify({ app: 'filmtips', format: 1, created: new Date().toISOString(), note: 'user_pins er ikke med', tables })
}

// Lokal kopi: admin laster ned filen (knappen «Last ned sikkerhetskopi»)
app.get('/api/admin/backup', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const day = new Date().toISOString().slice(0, 10)
	return new Response(await makeBackup(c.env), {
		headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="filmtips-sikkerhetskopi-${day}.json"` },
	})
})

// Kopiene i skyen (R2): liste og nedlasting av én
app.get('/api/admin/backups', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	if (!c.env.BACKUP) return c.json({ results: [], error: 'R2 er ikke koblet til' })
	const list = await c.env.BACKUP.list({ prefix: 'natt/' })
	const results = list.objects.map((o) => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString() })).sort((a, b) => b.key.localeCompare(a.key))
	return c.json({ results })
})
app.get('/api/admin/backups/:name', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const name = c.req.param('name')
	if (!c.env.BACKUP || !/^[\w.-]+\.json$/.test(name)) return c.json({ error: 'Ikke funnet' }, 404)
	const obj = await c.env.BACKUP.get(`natt/${name}`)
	if (!obj) return c.json({ error: 'Ikke funnet' }, 404)
	return new Response(obj.body, { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="filmtips-${name}"` } })
})

// ---------- Gjenoppretting fra sikkerhetskopi (admin) ----------
// Nettleseren leser filen og sender den tabell for tabell i bolker. Først tas en ny sikkerhetskopi i R2
// (`for-gjenoppretting/<tid>.json`), så tømmes hver valgt tabell (første bolk) og radene settes inn igjen.
// Bare tabellene i BACKUP_TABLES (aldri user_pins), og bare kolonner som finnes i tabellen. Ikke atomisk: stopper det
// underveis, kjøres gjenopprettingen på nytt med samme fil (INSERT OR REPLACE).
app.post('/api/admin/restore/start', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	if (!c.env.BACKUP) return c.json({ error: 'R2 er ikke koblet til, så det kan ikke tas en sikkerhetskopi først' }, 500)
	const key = `for-gjenoppretting/${new Date().toISOString().replace(/[:.]/g, '-')}.json`
	await c.env.BACKUP.put(key, await makeBackup(c.env), { httpMetadata: { contentType: 'application/json' } })
	return c.json({ ok: true, safety: key })
})

app.post('/api/admin/restore/table', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const b = await c.req.json<{ table?: string; clear?: boolean; rows?: Record<string, unknown>[] }>().catch(() => null)
	const table = String(b?.table ?? '')
	if (!BACKUP_TABLES.includes(table)) return c.json({ error: 'Ukjent tabell' }, 400)
	const rows = Array.isArray(b?.rows) ? b!.rows.slice(0, 200) : []
	const cols = (await c.env.DB.prepare(`SELECT name FROM pragma_table_info(?)`).bind(table).all<{ name: string }>()).results.map((r) => r.name)
	if (!cols.length) return c.json({ error: `Tabellen ${table} finnes ikke` }, 400)
	const stmts: D1PreparedStatement[] = []
	if (b?.clear) stmts.push(c.env.DB.prepare(`DELETE FROM ${table}`))
	if (rows.length) {
		// Kolonnene som finnes både i filen og i tabellen (navnene kommer fra tabellen, aldri fra filen)
		const use = cols.filter((k) => Object.prototype.hasOwnProperty.call(rows[0], k))
		if (!use.length) return c.json({ error: 'Radene passer ikke til tabellen' }, 400)
		const per = Math.max(1, Math.floor(100 / use.length)) // D1: høyst 100 bundne verdier per spørring
		for (let i = 0; i < rows.length; i += per) {
			const part = rows.slice(i, i + per)
			const val = (v: unknown) => (v === undefined ? null : typeof v === 'object' && v !== null ? JSON.stringify(v) : (v as any))
			stmts.push(
				c.env.DB.prepare(`INSERT OR REPLACE INTO ${table} (${use.join(', ')}) VALUES ${part.map(() => `(${use.map(() => '?').join(', ')})`).join(', ')}`).bind(
					...part.flatMap((r) => use.map((k) => val(r[k]))),
				),
			)
		}
	}
	if (stmts.length) await c.env.DB.batch(stmts)
	return c.json({ ok: true, inserted: rows.length })
})

// Nattlig kopi til R2 (Cron Trigger i wrangler.jsonc). Beholder de siste BACKUP_KEEP.
async function nightlyBackup(env: Bindings) {
	if (!env.BACKUP) return
	const key = `natt/${new Date().toISOString().slice(0, 10)}.json`
	await env.BACKUP.put(key, await makeBackup(env), { httpMetadata: { contentType: 'application/json' } })
	const list = await env.BACKUP.list({ prefix: 'natt/' })
	const old = list.objects.map((o) => o.key).sort().slice(0, -BACKUP_KEEP)
	if (old.length) await env.BACKUP.delete(old)
}

export default {
	fetch: app.fetch,
	scheduled: (_event: ScheduledEvent, env: Bindings, ctx: ExecutionContext) => ctx.waitUntil(nightlyBackup(env)),
}
