import { Hono } from 'hono'
import { asKinds, hentVapid, pushTil } from '../felles/push'
import { getIdentity } from '../felles/tilgang'
import type { Bindings } from '../felles/typer'
import { fraB64url, gyldigEndepunkt } from '../felles/webpush'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Varsler på telefonen (punkt 422) ----------
// Se src/felles/push.ts. Hver enhet melder seg på med sitt eget endepunkt; samme enhet med en annen bruker tar over raden.
const LOGG_INN = 'Logg inn med navn og PIN for å få varsler'

const lengde = (s: unknown, n: number) => {
	try {
		return typeof s === 'string' && s.length < 200 && fraB64url(s).length === n
	} catch {
		return false
	}
}

// Den offentlige nøkkelen nettleseren trenger, og hva denne enheten har valgt (?endpoint=)
app.get('/api/push', async (c) => {
	const me = await getIdentity(c)
	const key = (await hentVapid(c.env.DB)).publicKey
	const ep = c.req.query('endpoint')
	const rad = me && ep ? await c.env.DB.prepare(`SELECT kinds FROM push_subs WHERE endpoint = ? AND username = ?`).bind(ep, me).first<{ kinds: string }>() : null
	return c.json({ key, subscribed: !!rad, kinds: rad ? rad.kinds.split(',').filter(Boolean) : null })
})

// Meld på eller oppdater valget: { endpoint, keys: { p256dh, auth }, kinds: ['rec', …] }
app.post('/api/push', async (c) => {
	const me = await getIdentity(c)
	if (!me) return c.json({ error: LOGG_INN }, 403)
	const b = await c.req.json<any>().catch(() => null)
	if (!gyldigEndepunkt(b?.endpoint)) return c.json({ error: 'Ukjent push-tjeneste' }, 400)
	if (!lengde(b?.keys?.p256dh, 65) || !lengde(b?.keys?.auth, 16)) return c.json({ error: 'Ugyldige nøkler' }, 400)
	const kinds = asKinds(b.kinds).join(',')
	const antall = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM push_subs WHERE username = ? AND endpoint <> ?`).bind(me, b.endpoint).first<{ n: number }>())?.n ?? 0
	if (antall >= 10) return c.json({ error: 'Du har slått på varsler på for mange enheter (høyst 10)' }, 400)
	await c.env.DB.prepare(
		`INSERT INTO push_subs (endpoint, username, p256dh, auth, kinds) VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT (endpoint) DO UPDATE SET username = excluded.username, p256dh = excluded.p256dh, auth = excluded.auth, kinds = excluded.kinds, fails = 0`,
	)
		.bind(b.endpoint, me, b.keys.p256dh, b.keys.auth, kinds)
		.run()
	return c.json({ ok: true, kinds: kinds.split(',').filter(Boolean) })
})

// Slå av på denne enheten
app.post('/api/push/off', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (typeof b?.endpoint !== 'string') return c.json({ error: 'Mangler endepunkt' }, 400)
	await c.env.DB.prepare(`DELETE FROM push_subs WHERE endpoint = ?`).bind(b.endpoint).run()
	return c.json({ ok: true })
})

// Prøvevarsel til enhetene dine
app.post('/api/push/test', async (c) => {
	const me = await getIdentity(c)
	if (!me) return c.json({ error: LOGG_INN }, 403)
	const r = await pushTil(c.env, [me], null, { title: 'Filmtip', body: 'Prøvevarsel: varslene virker 🎬', url: '/', tag: 'prove' })
	const alle = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM push_subs WHERE username = ?`).bind(me).first<{ n: number }>())?.n ?? 0
	return c.json({ ...r, enheter: alle })
})

export default app
