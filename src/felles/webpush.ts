// Web Push uten npm-pakker (punkt 422), bare WebCrypto. Samme kode ligger i Samler (src/webpush.js).
//
// To deler:
//  - VAPID (RFC 8292): hver sending har en kort JWT signert med appens nøkkel (ES256), så push-tjenesten (Apple, Google,
//    Mozilla) vet hvilken app som sender. Den offentlige nøkkelen gis til telefonen når den melder seg på.
//  - Kryptering (RFC 8291, «aes128gcm»): innholdet krypteres med telefonens nøkkel (p256dh og auth fra abonnementet), så
//    push-tjenesten ikke kan lese det.
//
// Nøkkelparet lages første gang det trengs og lagres i D1 (tabellen push_keys), så eieren slipper å lage hemmeligheter.

const enc = new TextEncoder()

export const b64url = (buf: ArrayBuffer | Uint8Array): string => {
	const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
	let s = ''
	for (const x of b) s += String.fromCharCode(x)
	return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export const fraB64url = (s: string): Uint8Array => {
	const t = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
	return Uint8Array.from(t, (c) => c.charCodeAt(0))
}
const slå = (...deler: Uint8Array[]): Uint8Array => {
	const ut = new Uint8Array(deler.reduce((n, d) => n + d.length, 0))
	let i = 0
	for (const d of deler) {
		ut.set(d, i)
		i += d.length
	}
	return ut
}

export type Vapid = { publicKey: string; privateJwk: JsonWebKey }

// Nytt nøkkelpar: den offentlige nøkkelen som 65 byte (b64url), den private som JWK
export async function lagVapid(): Promise<Vapid> {
	const par = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
	const pub = (await crypto.subtle.exportKey('raw', par.publicKey)) as ArrayBuffer
	return { publicKey: b64url(pub), privateJwk: (await crypto.subtle.exportKey('jwk', par.privateKey)) as JsonWebKey }
}

// JWT til Authorization-hodet. aud er push-tjenestens opphav (https://web.push.apple.com o.l.), gyldig i 12 timer.
export async function vapidJwt(v: Vapid, endpoint: string, subject: string, now = Date.now()): Promise<string> {
	const hode = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
	const krav = b64url(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })))
	const nøkkel = await crypto.subtle.importKey('jwk', v.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
	const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, nøkkel, enc.encode(`${hode}.${krav}`))
	return `${hode}.${krav}.${b64url(sig)}`
}

const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, lengde: number): Promise<Uint8Array> => {
	const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
	return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, lengde * 8))
}

// Krypterer innholdet for ett abonnement (RFC 8291 og RFC 8188, én post). salt og avsendernøkkel kan gis inn i tester.
export async function krypter(
	tekst: string,
	p256dh: string,
	auth: string,
	test?: { salt: Uint8Array; par: CryptoKeyPair },
): Promise<Uint8Array> {
	const uaPub = fraB64url(p256dh)
	const authSecret = fraB64url(auth)
	const par = test?.par ?? ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair)
	const asPub = new Uint8Array((await crypto.subtle.exportKey('raw', par.publicKey)) as ArrayBuffer)
	const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
	const delt = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as any, par.privateKey, 256))
	const ikm = await hkdf(authSecret, delt, slå(enc.encode('WebPush: info\0'), uaPub, asPub), 32)
	const salt = test?.salt ?? crypto.getRandomValues(new Uint8Array(16))
	const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
	const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)
	const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
	// 0x02 = siste (og eneste) post
	const kryptert = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, k, slå(enc.encode(tekst), new Uint8Array([2]))))
	const rs = new Uint8Array([0, 0, 0x10, 0]) // postlengde 4096
	return slå(salt, rs, new Uint8Array([asPub.length]), asPub, kryptert)
}

export type Abonnement = { endpoint: string; p256dh: string; auth: string }

// Bare kjente push-tjenester (https), så Workeren ikke kan brukes til å sende forespørsler til hvilken som helst adresse
const TJENESTER = [/^https:\/\/web\.push\.apple\.com\//, /^https:\/\/fcm\.googleapis\.com\//, /^https:\/\/[a-z0-9.-]+\.push\.services\.mozilla\.com\//, /^https:\/\/[a-z0-9.-]+\.notify\.windows\.com\//]
export const gyldigEndepunkt = (s: unknown): s is string => typeof s === 'string' && s.length <= 1000 && TJENESTER.some((r) => r.test(s))

/** Sender ett varsel. Gir HTTP-statusen: 201 = levert, 404/410 = abonnementet finnes ikke lenger (slettes). */
export async function sendPush(v: Vapid, sub: Abonnement, innhold: object, subject: string, ttl = 24 * 3600): Promise<number> {
	const body = await krypter(JSON.stringify(innhold), sub.p256dh, sub.auth)
	const res = await fetch(sub.endpoint, {
		method: 'POST',
		headers: {
			Authorization: `vapid t=${await vapidJwt(v, sub.endpoint, subject)}, k=${v.publicKey}`,
			'Content-Encoding': 'aes128gcm',
			'Content-Type': 'application/octet-stream',
			TTL: String(ttl),
			Urgency: 'normal',
		},
		body,
	})
	await res.body?.cancel()
	return res.status
}
