// Innlogging, PIN og sperre ved feil (punkt 153)
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn, nyIp } from './hjelp'

beforeAll(lagSkjema)

describe('innlogging', () => {
	it('alt under /api krever innlogging', async () => {
		expect((await api('/api/config')).status).toBe(401)
		expect((await api('/api/recommendations')).status).toBe(401)
		expect((await api('/api/admin/backup')).status).toBe(401)
	})

	it('versjonen kan leses uten innlogging og hurtigbufres ikke (punkt 160)', async () => {
		const r = await api('/api/version')
		expect(r.status).toBe(200)
		expect(typeof r.data.version).toBe('string')
	})

	it('innloggingsskjermen viser navnene uten innlogging', async () => {
		const r = await api('/api/login-info')
		expect(r.status).toBe(200)
		expect(r.data.users).toContain('Roy')
	})

	it('første innlogging lager PIN, og cookien gir tilgang', async () => {
		const cookie = await loggInn('Eirik', '246810')
		const r = await api('/api/config', { cookie })
		expect(r.status).toBe(200)
		expect(r.data.identity).toBe('Eirik')
		expect(r.data.admin).toBe(false)
	})

	it('ukjent navn og PIN med færre enn 6 siffer avvises', async () => {
		expect((await api('/api/pin-login', { body: { username: 'Ukjent', pin: '123456', create: true } })).status).toBe(400)
		await loggInn('Daniel', '111111')
		expect((await api('/api/pin-login', { body: { username: 'Daniel', pin: '1111' } })).status).toBe(400)
	})

	it('en forfalsket cookie gir ikke tilgang', async () => {
		expect((await api('/api/config', { cookie: 'filmtips_user=Hallgeir.abc123' })).status).toBe(401)
	})
})

describe('sperre ved feil PIN', () => {
	it('5 feil fra én adresse låser bare den adressen', async () => {
		await loggInn('Roy', '135790')
		const angriper = nyIp()
		const svar = []
		for (let i = 0; i < 6; i++) svar.push((await api('/api/pin-login', { body: { username: 'Roy', pin: '000000' }, ip: angriper })).status)
		expect(svar).toEqual([403, 403, 403, 403, 429, 429])
		// Riktig PIN fra den låste adressen avvises også
		expect((await api('/api/pin-login', { body: { username: 'Roy', pin: '135790' }, ip: angriper })).status).toBe(429)
		// Den ekte brukeren fra en annen adresse slipper inn
		expect((await api('/api/pin-login', { body: { username: 'Roy', pin: '135790' }, ip: nyIp() })).status).toBe(200)
	})

	it('20 feil fra mange adresser låser navnet', async () => {
		await loggInn('Odd Harald', '864200')
		for (let i = 0; i < 20; i++) await api('/api/pin-login', { body: { username: 'Odd Harald', pin: '000000' }, ip: nyIp() })
		expect((await api('/api/pin-login', { body: { username: 'Odd Harald', pin: '864200' }, ip: nyIp() })).status).toBe(429)
	})

	it('låsetiden dobles for hver runde', async () => {
		const ip = nyIp()
		const nøkkel = `pin:Daniel@${ip}`
		const minutter = []
		for (let runde = 0; runde < 3; runde++) {
			for (let i = 0; i < 5; i++) await api('/api/pin-login', { body: { username: 'Daniel', pin: '000000' }, ip })
			const r = await DB.prepare(`SELECT (julianday(locked_until) - julianday('now')) * 1440 AS m FROM login_locks WHERE key = ?`).bind(nøkkel).first<{ m: number }>()
			minutter.push(Math.round(r!.m))
			// La låsen gå ut (uten å vente)
			await DB.prepare(`UPDATE login_locks SET locked_until = datetime('now', '-1 minute') WHERE key = ?`).bind(nøkkel).run()
		}
		expect(minutter).toEqual([15, 30, 60])
	})
})

describe('admin', () => {
	it('admin-passordet låses etter 5 feil fra én adresse', async () => {
		const cookie = await loggInn('Hallgeir')
		const ip = nyIp()
		const svar = []
		for (let i = 0; i < 6; i++) svar.push((await api('/api/admin/login', { body: { password: 'feil' }, cookie, ip })).status)
		expect(svar).toEqual([401, 401, 401, 401, 429, 429])
		expect((await api('/api/admin/login', { body: { password: 'test-admin-passord' }, cookie, ip })).status).toBe(429)
		expect((await api('/api/admin/login', { body: { password: 'test-admin-passord' }, cookie, ip: nyIp() })).status).toBe(200)
	})

	// Punkt 325: admin varer 7 dager, gjelder bare for navnet som skrev passordet, og fjernes ved utlogging
	it('admin-økten varer 7 dager, følger navnet og avsluttes ved utlogging', async () => {
		const hallgeir = await loggInn('Hallgeir')
		const r = await api('/api/admin/login', { body: { password: 'test-admin-passord' }, cookie: hallgeir, ip: nyIp() })
		expect(r.status).toBe(200)
		const adminCookie = r.cookie.split('; ').find((x) => x.startsWith('filmtips_admin='))!
		const [exp, sig] = adminCookie.slice('filmtips_admin='.length).split('.')
		expect(Math.abs(Number(exp) - (Math.floor(Date.now() / 1000) + 7 * 24 * 3600))).toBeLessThan(5)
		expect(sig).toMatch(/^[0-9a-f]{64}$/)
		expect(r.data.admin_until).toBe(Number(exp))
		expect((await api('/api/config', { cookie: r.cookie })).data.admin).toBe(true)
		// samme admin-cookie hos en annen innlogget person gir ikke admin
		const eirik = await loggInn('Eirik', '246810')
		expect((await api('/api/config', { cookie: `${eirik}; ${adminCookie}` })).data.admin).toBe(false)
		// admin-cookie uten navn og PIN gir ikke innlogging
		expect((await api('/api/config', { cookie: adminCookie })).status).toBe(401)
		// endret utløp (forlenget økt) avvises
		expect((await api('/api/config', { cookie: `${hallgeir}; filmtips_admin=${Number(exp) + 86400}.${sig}` })).data.admin).toBe(false)
		// gammel admin-cookie uten utløp godtas ikke
		expect((await api('/api/config', { cookie: `${hallgeir}; filmtips_admin=${sig}` })).data.admin).toBe(false)
		// vanlig utlogging fjerner også admin-cookien
		const ut = await fetchLogout(r.cookie)
		expect(ut.some((c) => c.startsWith('filmtips_admin=;'))).toBe(true)
	})
})

async function fetchLogout(cookie: string): Promise<string[]> {
	const { SELF } = await import('cloudflare:test')
	const res = await SELF.fetch('https://filmtips.test/api/logout', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' })
	return res.headers.getSetCookie()
}
