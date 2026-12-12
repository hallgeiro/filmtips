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

	it('kvelder med inviterte er skjult for alle andre (punkt 167)', async () => {
		const daniel = await loggInn('Daniel')
		const ny = await api('/api/nights', { body: { username: 'Roy', title: 'Bare oss to', date: '2030-02-01', invited: ['Eirik'] }, cookie: roy })
		expect(ny.status).toBe(201)
		const id = ny.data.id
		expect(ny.data.invited).toEqual(['Eirik', 'Roy'])
		const alle = await api('/api/nights', { body: { username: 'Roy', title: 'For alle', date: '2030-02-02' }, cookie: roy })
		// Daniel ser ikke kvelden, verken i listen eller direkte; admin ser alle kvelder
		const adm = await api('/api/nights', { cookie: admin })
		expect(adm.data.results.map((n: any) => n.id)).toContain(id)
		expect((await api(`/api/nights/${id}`, { cookie: admin })).status).toBe(200)
		const hallgeir = await loggInn('Hallgeir')
		expect((await api(`/api/nights/${id}`, { cookie: hallgeir })).status).toBe(404)
		for (const cookie of [daniel]) {
			const liste = await api('/api/nights', { cookie })
			expect(liste.data.results.map((n: any) => n.id)).not.toContain(id)
			expect(liste.data.results.map((n: any) => n.id)).toContain(alle.data.id)
			expect((await api(`/api/nights/${id}`, { cookie })).status).toBe(404)
		}
		expect((await api(`/api/nights/${id}/rsvp`, { body: { username: 'Daniel', status: 'yes' }, cookie: daniel })).status).toBe(404)
		expect((await api(`/api/nights/${id}/wishes`, { body: { username: 'Daniel', tmdb_id: 550, title: 'Fight Club' }, cookie: daniel })).status).toBe(404)
		expect((await api(`/api/nights/${id}`, { method: 'DELETE', cookie: daniel })).status).toBe(404)
		// Eirik (invitert) og Roy (opprettet) ser den; «Ikke svart» gjelder bare de inviterte
		const sett = await api(`/api/nights/${id}`, { cookie: eirik })
		expect(sett.status).toBe(200)
		expect(sett.data.users).toEqual(['Eirik', 'Roy'])
		expect((await api(`/api/nights/${id}/wishes`, { body: { username: 'Eirik', tmdb_id: 550, title: 'Fight Club' }, cookie: eirik })).status).toBe(201)
		const wishId = (await api(`/api/nights/${id}`, { cookie: roy })).data.wishes[0].id
		expect((await api(`/api/wishes/${wishId}/vote`, { body: { username: 'Daniel' }, cookie: daniel })).status).toBe(404)
		expect((await api(`/api/wishes/${wishId}/vote`, { body: { username: 'Roy' }, cookie: roy })).status).toBe(200)
		// Bare den som opprettet kan endre inviterte; Daniel blir lagt til og ser den da
		expect((await api(`/api/nights/${id}/invites`, { method: 'PUT', body: { invited: ['Eirik', 'Daniel'] }, cookie: eirik })).status).toBe(403)
		expect((await api(`/api/nights/${id}/invites`, { method: 'PUT', body: { invited: ['Eirik', 'Daniel'] }, cookie: roy })).status).toBe(200)
		expect((await api(`/api/nights/${id}`, { cookie: daniel })).status).toBe(200)
		// Ukjente navn og bare seg selv avvises
		expect((await api('/api/nights', { body: { username: 'Roy', title: 'X', date: '2030-02-03', invited: ['Ukjent'] }, cookie: roy })).status).toBe(400)
		expect((await api('/api/nights', { body: { username: 'Roy', title: 'X', date: '2030-02-03', invited: [] }, cookie: roy })).status).toBe(400)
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

describe('kommentarer på filmer (punkt 173)', () => {
	it('alle ser kommentaren, bare den som skrev (eller admin) kan slette', async () => {
		const ny = await api('/api/film-comments', { body: { tmdb_id: 603, media_type: 'movie', username: 'Roy', body: 'God, men lang' }, cookie: roy })
		expect(ny.status).toBe(201)
		expect((await api('/api/film-comments', { body: { tmdb_id: 603, username: 'Roy', body: 'Falsk' }, cookie: eirik })).status).toBe(403)
		const liste = await api('/api/film-comments?tmdb_id=603&media_type=movie', { cookie: eirik })
		expect(liste.data.results.map((c: any) => c.body)).toEqual(['God, men lang'])
		expect((await api('/api/recommendations?tmdb_id=603', { cookie: eirik })).data.results).toEqual([])
		expect((await api(`/api/film-comments/${ny.data.id}`, { method: 'DELETE', cookie: eirik })).status).toBe(403)
		expect((await api(`/api/film-comments/${ny.data.id}`, { method: 'DELETE', cookie: roy })).data.deleted).toBe(1)
		const annen = await api('/api/film-comments', { body: { tmdb_id: 603, username: 'Eirik', body: 'Slettes av admin' }, cookie: eirik })
		expect((await api(`/api/film-comments/${annen.data.id}`, { method: 'DELETE', cookie: admin })).data.deleted).toBe(1)
	})
})
