// Varsler på telefonen (punkt 422): påmelding, sending, kryptering og hendelsene som sender
import { env } from 'cloudflare:test'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { hentVapid, pushNyeVarsler, pushTil } from '../src/felles/push'
import type { Bindings } from '../src/felles/typer'
import { b64url, fraB64url, krypter, vapidJwt } from '../src/felles/webpush'
import { api, DB, lagSkjema, loggInn } from './hjelp'

const E = env as unknown as Bindings
const enc = new TextEncoder()
let roy = ''
let egil = ''

// En «telefon»: nøkkelpar og auth som en nettleser lager, og dekryptering av det serveren sender (RFC 8291)
async function lagTelefon(n: number) {
	const par = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
	const pub = new Uint8Array((await crypto.subtle.exportKey('raw', par.publicKey)) as ArrayBuffer)
	const auth = crypto.getRandomValues(new Uint8Array(16))
	return { endpoint: `https://web.push.apple.com/telefon-${n}`, keys: { p256dh: b64url(pub), auth: b64url(auth) }, par, pub, auth }
}
type Telefon = Awaited<ReturnType<typeof lagTelefon>>
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) =>
	new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8))
async function dekrypter(t: Telefon, body: Uint8Array): Promise<string> {
	const salt = body.slice(0, 16)
	const idlen = body[20]
	const asPub = body.slice(21, 21 + idlen)
	const data = body.slice(21 + idlen)
	const asKey = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
	const delt = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey } as any, t.par.privateKey, 256))
	const info = new Uint8Array([...enc.encode('WebPush: info\0'), ...t.pub, ...asPub])
	const ikm = await hkdf(t.auth, delt, info, 32)
	const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
	const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)
	const klar = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), data))
	expect(klar[klar.length - 1]).toBe(2)
	return new TextDecoder().decode(klar.slice(0, -1))
}

// Fanger det som sendes til push-tjenestene
function fangPush(status = 201) {
	const sendt: { url: string; headers: Headers; body: Uint8Array }[] = []
	const ekte = globalThis.fetch
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
		const url = typeof input === 'string' ? input : input.url
		if (!url.startsWith('https://web.push.apple.com/')) return ekte(input, init)
		sendt.push({ url, headers: new Headers(init.headers), body: new Uint8Array(init.body) })
		return new Response(null, { status })
	})
	return sendt
}
const vent = async (f: () => boolean) => {
	for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 20))
}

beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	egil = await loggInn('Egil')
})
afterEach(() => vi.restoreAllMocks())

describe('webpush', () => {
	it('krypterer så telefonen kan lese det', async () => {
		const t = await lagTelefon(0)
		const tekst = JSON.stringify({ title: 'Æøå 🎬', body: 'x'.repeat(300) })
		expect(await dekrypter(t, await krypter(tekst, t.keys.p256dh, t.keys.auth))).toBe(tekst)
	})
	it('VAPID-nøkkelen lages én gang og signerer en gyldig JWT', async () => {
		const v = await hentVapid(DB)
		expect(fraB64url(v.publicKey).length).toBe(65)
		expect((await DB.prepare('SELECT COUNT(*) AS n FROM push_keys').first<{ n: number }>())!.n).toBe(1)
		const jwt = await vapidJwt(v, 'https://web.push.apple.com/x', 'https://filmtip.fun')
		const [h, p, s] = jwt.split('.')
		expect(JSON.parse(new TextDecoder().decode(fraB64url(p)))).toMatchObject({ aud: 'https://web.push.apple.com', sub: 'https://filmtip.fun' })
		const pub = await crypto.subtle.importKey('raw', fraB64url(v.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
		expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, fraB64url(s), enc.encode(`${h}.${p}`))).toBe(true)
	})
})

describe('påmelding', () => {
	it('godtar bare kjente push-tjenester og riktige nøkler', async () => {
		const t = await lagTelefon(1)
		expect((await api('/api/push', { body: { ...t, endpoint: 'https://evil.example/x' }, cookie: roy })).status).toBe(400)
		expect((await api('/api/push', { body: { endpoint: t.endpoint, keys: { p256dh: 'abc', auth: t.keys.auth } }, cookie: roy })).status).toBe(400)
		expect((await api('/api/push', { body: { endpoint: t.endpoint, keys: t.keys } })).status).not.toBe(200)
	})
	it('lagrer valget per enhet, og en annen bruker på samme enhet tar over', async () => {
		const t = await lagTelefon(2)
		const r = await api('/api/push', { body: { endpoint: t.endpoint, keys: t.keys, kinds: ['night', 'tull'] }, cookie: roy })
		expect(r.data).toEqual({ ok: true, kinds: ['night'] })
		const g = await api(`/api/push?endpoint=${encodeURIComponent(t.endpoint)}`, { cookie: roy })
		expect(g.data).toMatchObject({ subscribed: true, kinds: ['night'] })
		expect(g.data.key).toBe((await hentVapid(DB)).publicKey)
		expect((await api(`/api/push?endpoint=${encodeURIComponent(t.endpoint)}`, { cookie: egil })).data.subscribed).toBe(false)
		await api('/api/push', { body: { endpoint: t.endpoint, keys: t.keys }, cookie: egil })
		expect((await DB.prepare('SELECT username, kinds FROM push_subs WHERE endpoint = ?').bind(t.endpoint).first())).toEqual({ username: 'Egil', kinds: 'rec,comment,night,notice' })
		await api('/api/push/off', { body: { endpoint: t.endpoint }, cookie: egil })
		expect(await DB.prepare('SELECT 1 FROM push_subs WHERE endpoint = ?').bind(t.endpoint).first()).toBeNull()
	})
})

describe('sending', () => {
	it('sender kryptert til dem som har valgt typen, og sletter abonnementer som er borte', async () => {
		await DB.prepare('DELETE FROM push_subs').run()
		const a = await lagTelefon(3)
		const b = await lagTelefon(4)
		await api('/api/push', { body: { endpoint: a.endpoint, keys: a.keys, kinds: ['rec'] }, cookie: roy })
		await api('/api/push', { body: { endpoint: b.endpoint, keys: b.keys, kinds: ['night'] }, cookie: roy })
		const sendt = fangPush()
		expect(await pushTil(E, ['Roy'], 'rec', { title: 'Hei', body: 'Der', url: '/' })).toEqual({ sendt: 1, feil: 0 })
		expect(sendt.map((s) => s.url)).toEqual([a.endpoint])
		expect(sendt[0].headers.get('content-encoding')).toBe('aes128gcm')
		expect(sendt[0].headers.get('authorization')).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/)
		expect(JSON.parse(await dekrypter(a, sendt[0].body))).toEqual({ title: 'Hei', body: 'Der', url: '/' })
		vi.restoreAllMocks()
		fangPush(410)
		await pushTil(E, ['Roy'], 'night', { title: 'x', body: 'y', url: '/' })
		expect(await DB.prepare('SELECT 1 FROM push_subs WHERE endpoint = ?').bind(b.endpoint).first()).toBeNull()
		expect(await DB.prepare('SELECT 1 FROM push_subs WHERE endpoint = ?').bind(a.endpoint).first()).not.toBeNull()
	})

	it('ny anbefaling varsler de andre, ikke den som anbefalte', async () => {
		await DB.prepare('DELETE FROM push_subs').run()
		const r = await lagTelefon(5)
		const e = await lagTelefon(6)
		await api('/api/push', { body: { endpoint: r.endpoint, keys: r.keys }, cookie: roy })
		await api('/api/push', { body: { endpoint: e.endpoint, keys: e.keys }, cookie: egil })
		const sendt = fangPush()
		const res = await api('/api/recommendations', { body: { tmdb_id: 603, title: 'The Matrix', username: 'Egil', rating: 9, year: 1999 }, cookie: egil })
		expect(res.status).toBe(201)
		await vent(() => sendt.length > 0)
		expect(sendt.map((s) => s.url)).toEqual([r.endpoint])
		expect(JSON.parse(await dekrypter(r, sendt[0].body))).toMatchObject({ title: 'Egil anbefaler The Matrix (1999)', body: '9/10', url: '/?vis=film&id=603' })
		// Endret karakter på samme anbefaling gir ikke nytt varsel
		await api('/api/recommendations', { body: { tmdb_id: 603, title: 'The Matrix', username: 'Egil', rating: 8, year: 1999 }, cookie: egil })
		await new Promise((x) => setTimeout(x, 200))
		expect(sendt.length).toBe(1)
	})

	it('nattens varsler blir ett push per bruker', async () => {
		await DB.prepare('DELETE FROM push_subs').run()
		const r = await lagTelefon(7)
		await api('/api/push', { body: { endpoint: r.endpoint, keys: r.keys, kinds: ['notice'] }, cookie: roy })
		const før = (await DB.prepare('SELECT MAX(id) AS id FROM notices').first<{ id: number | null }>())?.id ?? 0
		await DB.batch(
			['A', 'B'].map((t) => DB.prepare(`INSERT INTO notices (username, kind, key, title, detail) VALUES ('Roy', 'film', ?, ?, 'Ny film')`).bind(`push-${t}`, `Film ${t}`)),
		)
		const sendt = fangPush()
		expect(await pushNyeVarsler(E, før)).toBe(1)
		expect(JSON.parse(await dekrypter(r, sendt[0].body))).toMatchObject({ title: '2 nye varsler', url: '/?vis=varsler' })
	})
})
