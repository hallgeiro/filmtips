import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { setCookie, deleteCookie } from 'hono/cookie'
import { myLib } from '../felles/bibliotek'
import { alleSperrer, mineSperrer, OMRADER, parseBlocked } from '../felles/omrader'
import { ADMIN_COOKIE, ADMIN_MAX_AGE, adminKeys, adminToken, checkPin, getIdentity, getInitials, getPinRow, getUsers, hashPin, isAdmin, lockText, loginSucceeded, PIN_RE, reserveAttempt, safeEqual, setIdentityCookie, toHex } from '../felles/tilgang'

const app = new Hono<{ Bindings: Bindings }>()

app.get('/api/config', async (c) => {
	const { results } = await c.env.DB.prepare(`SELECT username FROM user_pins`).all<{ username: string }>()
	return c.json({
		users: getUsers(c.env),
		admin: await isAdmin(c),
		identity: await getIdentity(c),
		my_library: await myLib(c),
		initials: getInitials(c.env),
		hasPin: results.map((r) => r.username),
		// Tilgang per bruker (punkt 263): det som er slått av for deg, og hvem som ikke er med på filmkvelder
		blocked: await mineSperrer(c),
		no_nights: Object.entries(await alleSperrer(c)).filter(([, b]) => b.includes('nights')).map(([u]) => u),
	})
})

// Admin: hva hver bruker har tilgang til (punkt 263). Bare det som er slått av lagres; ingen rad = alt.
app.get('/api/admin/access', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	return c.json({ areas: OMRADER, users: getUsers(c.env), blocked: await alleSperrer(c) })
})

// Admin: ny bruker (punkt 268). Lagres i `app_users`; personen velger navnet og lager PIN selv første gang.
// Med `blocked` får brukeren bare delene som ikke er slått av (som i Tilgang). Navn kan ikke endres eller slettes her.
export const NAVN_RE = /^[\p{L}][\p{L}\p{M} .'\-]{0,29}$/u
app.post('/api/admin/users', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const body = await c.req.json<{ username?: string; initials?: string; blocked?: unknown }>().catch(() => ({} as { username?: string; initials?: string; blocked?: unknown }))
	const name = String(body.username ?? '').trim().replace(/\s+/g, ' ')
	const initials = String(body.initials ?? '').trim().toUpperCase()
	if (!NAVN_RE.test(name) || name.endsWith('.')) return c.json({ error: 'Navnet må være 1–30 bokstaver (mellomrom, bindestrek og apostrof går også)' }, 400)
	if (initials && !/^[\p{Lu}0-9]{1,4}$/u.test(initials)) return c.json({ error: 'Initialer: 1–4 bokstaver' }, 400)
	if (getUsers(c.env).some((u) => u.toLowerCase() === name.toLowerCase())) return c.json({ error: `${name} finnes allerede` }, 409)
	const blocked = Array.isArray(body.blocked) ? parseBlocked(body.blocked.join(',')) : []
	await c.env.DB.batch([
		c.env.DB.prepare(`INSERT INTO app_users (username, initials, created_by) VALUES (?, ?, 'admin')`).bind(name, initials || null),
		// Gamle data for samme navn (f.eks. en tidligere PIN) skal ikke følge med
		c.env.DB.prepare(`DELETE FROM user_pins WHERE username = ?`).bind(name),
		...(blocked.length
			? [c.env.DB.prepare(`INSERT OR REPLACE INTO user_access (username, blocked, updated_at) VALUES (?, ?, datetime('now'))`).bind(name, blocked.join(','))]
			: [c.env.DB.prepare(`DELETE FROM user_access WHERE username = ?`).bind(name)]),
	])
	return c.json({ ok: true, username: name, initials: initials || null, blocked }, 201)
})

app.put('/api/admin/access', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const body = await c.req.json<{ username?: string; blocked?: unknown }>().catch(() => ({} as { username?: string; blocked?: unknown }))
	const name = String(body.username ?? '').trim()
	if (!getUsers(c.env).includes(name)) return c.json({ error: 'Ukjent navn' }, 400)
	if (!Array.isArray(body.blocked)) return c.json({ error: 'Ugyldig liste' }, 400)
	const blocked = parseBlocked(body.blocked.join(','))
	if (blocked.length)
		await c.env.DB.prepare(
			`INSERT INTO user_access (username, blocked, updated_at) VALUES (?1, ?2, datetime('now'))
			 ON CONFLICT(username) DO UPDATE SET blocked = excluded.blocked, updated_at = excluded.updated_at`,
		)
			.bind(name, blocked.join(','))
			.run()
	else await c.env.DB.prepare(`DELETE FROM user_access WHERE username = ?`).bind(name).run()
	return c.json({ ok: true, username: name, blocked })
})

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
	const name = await getIdentity(c)
	if (!name) return c.json({ error: 'Logg inn med navn og PIN først' }, 401)
	const exp = Math.floor(Date.now() / 1000) + ADMIN_MAX_AGE
	setCookie(c, ADMIN_COOKIE, await adminToken(c.env.ADMIN_PASSWORD, name, exp), {
		httpOnly: true,
		secure: new URL(c.req.url).protocol === 'https:',
		sameSite: 'Lax',
		path: '/',
		maxAge: ADMIN_MAX_AGE,
	})
	return c.json({ ok: true, admin_until: exp })
})

app.post('/api/admin/logout', (c) => {
	deleteCookie(c, ADMIN_COOKIE, { path: '/' })
	return c.json({ ok: true })
})

/* ---------- TMDB ---------- */


export default app
