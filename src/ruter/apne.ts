import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { deleteCookie } from 'hono/cookie'
import { ADMIN_COOKIE, checkPin, getPinRow, getUsers, hashPin, IDENTITY_COOKIE, PIN_RE, setIdentityCookie, toHex } from '../felles/tilgang'

const app = new Hono<{ Bindings: Bindings }>()

app.post('/api/logout', (c) => {
	deleteCookie(c, IDENTITY_COOKIE, { path: '/' })
	deleteCookie(c, ADMIN_COOKIE, { path: '/' }) // admin-økten avsluttes også, så neste person på enheten ikke er admin (punkt 325)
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


export default app
