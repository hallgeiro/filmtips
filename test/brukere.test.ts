// Ny bruker fra admin (punkt 268): lagres i app_users og kan logge inn med navn og PIN som de andre.
import { beforeAll, describe, expect, it } from 'vitest'
import { api, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

let admin = ''
beforeAll(async () => {
	await lagSkjema()
	admin = await loggInnAdmin()
})

describe('ny bruker', () => {
	it('bare admin kan legge til', async () => {
		const roy = await loggInn('Roy')
		expect((await api('/api/admin/users', { body: { username: 'Kari' }, cookie: roy })).status).toBe(403)
	})

	it('admin legger til, med initialer og tilgang', async () => {
		const r = await api('/api/admin/users', { body: { username: '  Kari  Nord ', initials: 'kn', blocked: ['library', 'nights'] }, cookie: admin })
		expect(r.status).toBe(201)
		expect(r.data).toMatchObject({ username: 'Kari Nord', initials: 'KN', blocked: ['library', 'nights'] })
		const info = await api('/api/login-info')
		expect(info.data.users).toContain('Kari Nord')
		const cfg = await api('/api/config', { cookie: admin })
		expect(cfg.data.initials['Kari Nord']).toBe('KN')
		// Kan logge inn og lage PIN, og får bare det admin valgte
		const kari = await loggInn('Kari Nord')
		expect((await api('/api/config', { cookie: kari })).data.blocked).toEqual(['library', 'nights'])
		expect((await api('/api/library', { cookie: kari })).status).toBe(403)
		expect((await api('/api/lists', { cookie: kari })).status).toBe(200)
	})

	it('navn som finnes, eller ugyldige navn, avvises', async () => {
		expect((await api('/api/admin/users', { body: { username: 'roy' }, cookie: admin })).status).toBe(409)
		expect((await api('/api/admin/users', { body: { username: 'kari nord' }, cookie: admin })).status).toBe(409)
		expect((await api('/api/admin/users', { body: { username: 'A,B' }, cookie: admin })).status).toBe(400)
		expect((await api('/api/admin/users', { body: { username: '' }, cookie: admin })).status).toBe(400)
		expect((await api('/api/admin/users', { body: { username: 'Ola', initials: 'ABCDE' }, cookie: admin })).status).toBe(400)
	})
})
