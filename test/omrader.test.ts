// Tilgang per bruker (punkt 260): admin slår av deler av appen for en bruker; sperret på serveren, ikke bare skjult.
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

let admin = ''
let roy = ''
let daniel = ''
beforeAll(async () => {
	await lagSkjema()
	admin = await loggInnAdmin()
	roy = await loggInn('Roy')
	daniel = await loggInn('Daniel')
	await DB.batch([
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Blade Runner', 1982, 'Blu-ray', 'Hallgeir', 78, 'movie')`),
		DB.prepare(`INSERT INTO seen_films (tmdb_id, media_type, title, username) VALUES (78, 'movie', 'Blade Runner', 'Roy')`),
	])
})

describe('tilgang per bruker', () => {
	it('alle har full tilgang til admin slår av noe', async () => {
		const cfg = await api('/api/config', { cookie: roy })
		expect(cfg.data.blocked).toEqual([])
		expect((await api('/api/library?owner=Hallgeir', { cookie: roy })).status).toBe(200)
		const a = await api('/api/admin/access', { cookie: admin })
		expect(a.data.blocked).toEqual({})
		expect(a.data.areas.map((x: any) => x.key)).toEqual(['stream', 'library', 'lists', 'nights', 'stats', 'chat'])
	})

	it('bare admin kan se og endre tilgang', async () => {
		expect((await api('/api/admin/access', { cookie: roy })).status).toBe(403)
		expect((await api('/api/admin/access', { method: 'PUT', body: { username: 'Roy', blocked: [] }, cookie: roy })).status).toBe(403)
	})

	it('det som er slått av, gir 403 på serveren', async () => {
		const r = await api('/api/admin/access', { method: 'PUT', body: { username: 'Roy', blocked: ['library', 'nights', 'stats', 'tull'] }, cookie: admin })
		expect(r.status).toBe(200)
		expect(r.data.blocked).toEqual(['library', 'nights', 'stats'])
		expect((await api('/api/config', { cookie: roy })).data.blocked).toEqual(['library', 'nights', 'stats'])
		for (const p of ['/api/library?owner=Hallgeir', '/api/library/owners', '/api/library/facets', '/api/nights', '/api/stats'])
			expect((await api(p, { cookie: roy })).status, p).toBe(403)
		expect((await api('/api/wishes/1/vote', { body: { username: 'Roy' }, cookie: roy })).status).toBe(403)
		// Lister er fortsatt med
		expect((await api('/api/lists', { cookie: roy })).status).toBe(200)
		// Andre brukere og admin påvirkes ikke
		expect((await api('/api/library?owner=Hallgeir', { cookie: daniel })).status).toBe(200)
		expect((await api('/api/nights', { cookie: admin })).status).toBe(200)
	})

	it('uten Bibliotek fjernes bibliotekmerkene fra svarene', async () => {
		const roySett = await api('/api/films/Roy', { cookie: roy })
		expect(roySett.status).toBe(200)
		expect(JSON.stringify(roySett.data)).not.toContain('library_formats')
		const danielSett = await api('/api/films/Roy', { cookie: daniel })
		expect(JSON.stringify(danielSett.data)).toContain('library_formats')
	})

	it('brukere uten Filmkveld er ikke med på kveldene', async () => {
		expect((await api('/api/config', { cookie: daniel })).data.no_nights).toEqual(['Roy'])
		const k = await api('/api/nights', { body: { username: 'Daniel', date: '2030-01-01', title: 'Test' }, cookie: daniel })
		expect(k.status).toBe(201)
		const n = await api(`/api/nights/${k.data.id}`, { cookie: daniel })
		expect(n.data.users).not.toContain('Roy')
		expect(n.data.users).toContain('Daniel')
	})

	it('alt på igjen sletter raden', async () => {
		await api('/api/admin/access', { method: 'PUT', body: { username: 'Roy', blocked: [] }, cookie: admin })
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM user_access`).first('n')).toBe(0)
		expect((await api('/api/library?owner=Hallgeir', { cookie: roy })).status).toBe(200)
	})
})
