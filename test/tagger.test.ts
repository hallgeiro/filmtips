// Tagger på filmer (punkt 254): felles for alle, filter i Bibliotek og i listene (tags i Sett).
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
let daniel = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	daniel = await loggInn('Daniel')
	await DB.batch([
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Blade Runner', 1982, 'Blu-ray', 'Roy', 78, 'movie')`),
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Alien', 1979, 'Blu-ray', 'Roy', 348, 'movie')`),
		DB.prepare(`INSERT INTO seen_films (tmdb_id, media_type, title, username) VALUES (78, 'movie', 'Blade Runner', 'Daniel')`),
	])
})

describe('tagger', () => {
	it('setter tagger for alle, og samme tagg får samme skrivemåte', async () => {
		const r = await api('/api/tags/movie/78', { method: 'PUT', body: { username: 'Roy', tags: ["Director's cut", ' 4K | remaster ', "director's CUT"] }, cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.tags.sort()).toEqual(["4K remaster", "Director's cut"])
		const d = await api('/api/tags/movie/348', { method: 'PUT', body: { username: 'Daniel', tags: ["DIRECTOR'S CUT"] }, cookie: daniel })
		expect(d.data.tags).toEqual(["Director's cut"])
		const alle = await api('/api/tags', { cookie: daniel })
		expect(alle.data.tags).toEqual([{ name: "Director's cut", n: 2 }, { name: '4K remaster', n: 1 }])
	})

	it('kan ikke sette tagger som en annen', async () => {
		expect((await api('/api/tags/movie/78', { method: 'PUT', body: { username: 'Roy', tags: [] }, cookie: daniel })).status).toBe(403)
	})

	it('filter og meny i Bibliotek', async () => {
		const f = await api('/api/library/facets?owner=Roy', { cookie: roy })
		expect(f.data.tags).toEqual([{ name: "Director's cut", n: 2 }, { name: '4K remaster', n: 1 }])
		const r = await api(`/api/library?owner=Roy&tag=${encodeURIComponent('4K remaster')}`, { cookie: roy })
		expect(r.data.results.map((m: any) => m.title)).toEqual(['Blade Runner'])
		expect(r.data.results[0].tags.split('|').sort()).toEqual(['4K remaster', "Director's cut"])
	})

	it('Sett får taggene med, til filteret i nettleseren', async () => {
		const r = await api('/api/films/Daniel', { cookie: daniel })
		expect(r.status).toBe(200)
		const rows = r.data.results ?? r.data.films ?? r.data
		const br = (Array.isArray(rows) ? rows : []).find((m: any) => m.tmdb_id === 78)
		expect(br?.tags?.split('|').sort()).toEqual(['4K remaster', "Director's cut"])
	})

	it('tom liste fjerner alle taggene', async () => {
		const r = await api('/api/tags/movie/78', { method: 'PUT', body: { username: 'Daniel', tags: [] }, cookie: daniel })
		expect(r.data.tags).toEqual([])
		expect((await api('/api/tags/movie/78', { cookie: roy })).data.tags).toEqual([])
	})
})
