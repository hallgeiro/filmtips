// Felles hjelpere for testene: tom database fra schema.sql, innlogging med PIN og admin, og forespørsler med cookies.
import { env, SELF } from 'cloudflare:test'
import { inject } from 'vitest'

declare module 'vitest' {
	interface ProvidedContext {
		schema: string[]
	}
}

export const DB = (env as unknown as { DB: D1Database }).DB

export async function lagSkjema() {
	await DB.batch(inject('schema').map((s) => DB.prepare(s)))
}

export type Svar = { status: number; data: any; cookie: string }
let ipTeller = 0
// Hver test får sin egen «nett-adresse», så innloggingssperren i én test ikke påvirker andre
export const nyIp = () => `10.0.${Math.floor(++ipTeller / 250)}.${ipTeller % 250}`

export async function api(path: string, opts: { method?: string; body?: unknown; cookie?: string; ip?: string } = {}): Promise<Svar> {
	const res = await SELF.fetch(`https://filmtips.test${path}`, {
		method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
		headers: {
			'content-type': 'application/json',
			'cf-connecting-ip': opts.ip ?? '10.255.255.1',
			...(opts.cookie ? { cookie: opts.cookie } : {}),
		},
		body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
	})
	const setCookies = res.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => !c.endsWith('='))
	const text = await res.text()
	let data: any = text
	try {
		data = JSON.parse(text)
	} catch {}
	return { status: res.status, data, cookie: [opts.cookie, ...setCookies].filter(Boolean).join('; ') }
}

// Logger inn med navn og PIN (lager PIN-en første gang). Returnerer cookie-headeren.
export async function loggInn(navn: string, pin = '123456'): Promise<string> {
	let r = await api('/api/pin-login', { body: { username: navn, pin, create: true } })
	if (r.status === 400 || r.status === 409) r = await api('/api/pin-login', { body: { username: navn, pin } })
	if (r.status !== 200) throw new Error(`Innlogging for ${navn} feilet: ${r.status} ${JSON.stringify(r.data)}`)
	return r.cookie
}

// Admin: logger inn som Hallgeir og deretter med admin-passordet
export async function loggInnAdmin(): Promise<string> {
	const cookie = await loggInn('Hallgeir')
	const r = await api('/api/admin/login', { body: { password: 'test-admin-passord' }, cookie })
	if (r.status !== 200) throw new Error(`Admin-innlogging feilet: ${r.status}`)
	return r.cookie
}

// Legger en film direkte i biblioteket til `eier`
export async function leggIBibliotek(eier: string, tittel: string): Promise<number> {
	const r = await DB.prepare(`INSERT INTO library (title, year, formats, owner) VALUES (?, 2000, 'DVD', ?) RETURNING id`)
		.bind(tittel, eier)
		.first<{ id: number }>()
	return r!.id
}
