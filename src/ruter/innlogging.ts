import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { setCookie, deleteCookie } from 'hono/cookie'
import { myLib } from '../felles/bibliotek'
import { ADMIN_COOKIE, ADMIN_LABEL, adminKeys, checkPin, COOKIE_MAX_AGE, getIdentity, getInitials, getPinRow, getUsers, hashPin, isAdmin, lockText, loginSucceeded, PIN_RE, reserveAttempt, safeEqual, sessionToken, setIdentityCookie, toHex } from '../felles/tilgang'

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
	})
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
	setCookie(c, ADMIN_COOKIE, await sessionToken(c.env.ADMIN_PASSWORD, ADMIN_LABEL), {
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


export default app
