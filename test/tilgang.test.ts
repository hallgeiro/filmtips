// Hvem kan endre hva: egne biblioteker (punkt 148), lister, anbefalinger, filmkvelder og admin-ruter
import { beforeAll, describe, expect, it } from 'vitest'
import { api, lagSkjema, leggIBibliotek, loggInn, loggInnAdmin } from './hjelp'

let roy = ''
let eirik = ''
let admin = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	eirik = await loggInn('Eirik')
	admin = await loggInnAdmin()
})

describe('egne biblioteker', () => {
	it('man kan rette filmer i sitt eget bibliotek', async () => {
		const id = await leggIBibliotek('Roy', 'Roys film')
		const r = await api(`/api/admin/library/${id}/info`, { method: 'PATCH', body: { title: 'Roys film (rettet)', year: 2001 }, cookie: roy })
		expect(r.status).toBe(200)
	})

	it('man kan ikke endre eller fjerne filmer i andres bibliotek', async () => {
		const id = await leggIBibliotek('Hallgeir', 'Hallgeirs film')
		expect((await api(`/api/admin/library/${id}/info`, { method: 'PATCH', body: { title: 'Hacket', year: 2001 }, cookie: roy })).status).toBe(403)
		expect((await api('/api/admin/library/remove', { body: { id }, cookie: roy })).status).toBe(403)
		expect((await api(`/api/admin/library/${id}/cover`, { method: 'DELETE', cookie: roy })).status).toBe(403)
	})

	it('admin kan rette filmer i alle bibliotekene', async () => {
		const id = await leggIBibliotek('Eirik', 'Eiriks film')
		expect((await api(`/api/admin/library/${id}/info`, { method: 'PATCH', body: { title: 'Rettet av admin', year: 2001 }, cookie: admin })).status).toBe(200)
	})
})

describe('anbefalinger', () => {
	it('man kan bare anbefale som seg selv', async () => {
		const film = { tmdb_id: 550, title: 'Fight Club', rating: 8 }
		expect((await api('/api/recommendations', { body: { ...film, username: 'Eirik' }, cookie: roy })).status).toBe(403)
		expect((await api('/api/recommendations', { body: { ...film, username: 'Roy' }, cookie: roy })).status).toBe(201)
	})
})

describe('lister', () => {
	it('bare eieren (eller admin) kan slette en liste', async () => {
		const ny = await api('/api/lists', { body: { username: 'Roy', title: 'Roys liste' }, cookie: roy })
		expect(ny.status).toBe(201)
		expect((await api(`/api/lists/${ny.data.id}`, { method: 'DELETE', cookie: eirik })).status).toBe(403)
		expect((await api(`/api/lists/${ny.data.id}`, { method: 'DELETE', cookie: roy })).data.deleted).toBe(1)
	})

	it('man kan ikke lage lister i andres navn', async () => {
		expect((await api('/api/lists', { body: { username: 'Eirik', title: 'Falsk' }, cookie: roy })).status).toBe(403)
	})
})

describe('filmkveld', () => {
	it('bare den som opprettet kvelden (eller admin) kan slette den', async () => {
		const ny = await api('/api/nights', { body: { username: 'Roy', title: 'Fredag', date: '2030-01-04' }, cookie: roy })
		expect(ny.status).toBe(201)
		expect((await api(`/api/nights/${ny.data.id}`, { method: 'DELETE', cookie: eirik })).status).toBe(403)
		expect((await api(`/api/nights/${ny.data.id}`, { method: 'DELETE', cookie: roy })).status).toBe(200)
	})
})

describe('admin-ruter', () => {
	it('vanlige brukere får ikke sikkerhetskopi, gjenoppretting eller PIN-nullstilling', async () => {
		expect((await api('/api/admin/backup', { cookie: roy })).status).toBe(403)
		expect((await api('/api/admin/restore/start', { body: {}, cookie: roy })).status).toBe(403)
		expect((await api('/api/admin/reset-pin', { body: { username: 'Eirik' }, cookie: roy })).status).toBe(403)
	})

	it('admin får sikkerhetskopien, uten PIN-tabellen', async () => {
		const r = await api('/api/admin/backup', { cookie: admin })
		expect(r.status).toBe(200)
		expect(Object.keys(r.data.tables)).toContain('library')
		expect(Object.keys(r.data.tables)).not.toContain('user_pins')
	})
})
