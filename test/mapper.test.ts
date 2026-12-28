// Som CLZ (2026-12-15): mapper etter format med antall, og sortering på «Lagt til» med begge datoformatene fra CLZ
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	await DB.batch([
		DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type, added_date, genres) VALUES ('Akira', 1988, '4K UHD|Blu-ray', 'Roy', 'movie', 'Jan 24, 2024', 'Animation')`),
		DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type, added_date) VALUES ('Brazil', 1985, 'Blu-ray|Digital', 'Roy', 'movie', '2024-06-10')`),
		DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type, added_date) VALUES ('Cure', 1997, 'DVD', 'Roy', 'movie', 'Dec 05, 2023')`),
		DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type) VALUES ('Dark', 2017, 'Digital', 'Roy', 'tv')`),
	])
})

describe('mapper etter format', () => {
	it('teller hvert format, kombipakker i begge', async () => {
		const r = await api('/api/library/folders?owner=Roy', { cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.all).toBe(4)
		const n = Object.fromEntries(r.data.folders.map((f: any) => [f.key, f.n]))
		expect(n).toMatchObject({ '4K UHD': 1, 'Blu-ray': 2, DVD: 1, Digital: 2, __box: 0, __tv: 1 })
	})
	it('bruker de andre filtrene, men ikke format', async () => {
		const r = await api('/api/library/folders?owner=Roy&decade=1980&format=DVD', { cookie: roy })
		expect(r.data.all).toBe(2)
		expect(r.data.folders.find((f: any) => f.key === 'DVD').n).toBe(0)
	})
})

describe('sortering på «Lagt til»', () => {
	it('nyest først, med «Jan 24, 2024» og «2024-06-10» om hverandre; uten dato: etter nyeste dato før den (2026-12-28)', async () => {
		const r = await api('/api/library?owner=Roy&sort=added_desc', { cookie: roy })
		expect(r.data.results.map((m: any) => m.title)).toEqual(['Dark', 'Brazil', 'Akira', 'Cure'])
	})
	it('eldst først', async () => {
		const r = await api('/api/library?owner=Roy&sort=added_asc', { cookie: roy })
		expect(r.data.results.map((m: any) => m.title)).toEqual(['Cure', 'Akira', 'Brazil', 'Dark'])
	})
	it('uten dato: rekkefølgen filmene kom inn i, begge veier (Odd Haralds bibliotek 2026-12-24)', async () => {
		await DB.batch(['Zulu', 'Alien', 'Memento'].map((t) => DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type) VALUES (?, 2000, 'DVD', 'Eirik', 'movie')`).bind(t)))
		const s = async (sort: string) => (await api(`/api/library?owner=Eirik&sort=${sort}`, { cookie: roy })).data.results.map((m: any) => m.title)
		expect(await s('added_desc')).toEqual(['Memento', 'Alien', 'Zulu'])
		expect(await s('added_asc')).toEqual(['Zulu', 'Alien', 'Memento'])
	})
	it('radene har label, antall utgaver og språk med', async () => {
		const r = await api('/api/library?owner=Roy', { cookie: roy })
		expect(r.data.results[0]).toHaveProperty('n_editions')
		expect(r.data.results[0]).toHaveProperty('language')
	})
})

describe('flere formater (avkrysning)', () => {
	it('format=4K UHD,DVD gir filmer med minst ett av dem', async () => {
		const r = await api('/api/library?owner=Roy&format=' + encodeURIComponent('4K UHD,DVD'), { cookie: roy })
		expect(r.data.results.map((m: any) => m.title).sort()).toEqual(['Akira', 'Cure'])
	})
})

describe('overskrifter i Bibliotek', () => {
	it('teller per beste format, tiår og label', async () => {
		const g = async (by: string) => Object.fromEntries((await api('/api/library/groups?owner=Roy&by=' + by, { cookie: roy })).data.groups.map((x: any) => [x.key, x.n]))
		expect(await g('format')).toEqual({ 1: 1, 2: 1, 3: 1, 4: 1 })
		expect(await g('decade')).toEqual({ 1980: 2, 1990: 1, 2010: 1 })
		expect(await g('label')).toEqual({ null: 4 })
	})
	it('sorterer på format (4K UHD først)', async () => {
		const r = await api('/api/library?owner=Roy&sort=format', { cookie: roy })
		expect(r.data.results.map((m: any) => m.title)).toEqual(['Akira', 'Brazil', 'Cure', 'Dark'])
	})
	it('gir overskriftene i samme rekkefølge som listen (punkt 430)', async () => {
		const keys = async (by: string) => (await api(`/api/library/groups?owner=Roy&by=${by}&sort=${by}`, { cookie: roy })).data.groups.map((x: any) => x.key)
		expect(await keys('decade')).toEqual([1980, 1990, 2010])
		expect(await keys('year_desc')).toEqual([...(await keys('year_asc'))].reverse())
		expect(await keys('format')).toEqual([1, 2, 3, 4])
	})
	it('henter filmene under én overskrift (punkt 430)', async () => {
		const titles = async (q: string) => (await api('/api/library?owner=Roy&sort=decade&' + q, { cookie: roy })).data
		const d = await titles('group_by=decade&group=1980')
		expect(d.total).toBe(2)
		expect(d.results.every((m: any) => m.year >= 1980 && m.year < 1990)).toBe(true)
		expect((await titles('group_by=format&group=1')).results.map((m: any) => m.title)).toEqual(['Akira'])
		expect((await titles('group_by=label&group_null=1')).total).toBe(4)
	})
	it('avviser ukjent gruppering', async () => {
		expect((await api('/api/library/groups?owner=Roy&by=tull', { cookie: roy })).status).toBe(400)
	})
})
