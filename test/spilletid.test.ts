// Spilletid i filmvinduet (punkt 589): ulike lengder på utgavene i biblioteket, ellers TMDBs spilletid
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	await DB.batch([
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, runtime) VALUES ('Copshop', 2021, 'Blu-ray', 'Hallgeir', 5891, 'movie', 107)`),
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, runtime) VALUES ('Copshop', 2021, 'DVD', 'Roy', 5891, 'movie', 103)`),
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, runtime) VALUES ('Copshop', 2021, '4K UHD', 'Daniel', 5891, 'movie', 107)`),
	])
	// Falsk TMDB: alle filmer er 100 minutter
	const real = globalThis.fetch
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
		const url = new URL(typeof input === 'string' ? input : input.url)
		if (url.hostname !== 'api.themoviedb.org') return real(input, init)
		const body = url.pathname.endsWith('/credits') ? { crew: [], cast: [] } : { id: 1, genres: [], runtime: 100, credits: { crew: [] } }
		return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
	})
})

describe('spilletid i filmvinduet', () => {
	it('viser hver ulike lengde i biblioteket én gang, kortest først', async () => {
		const cr = await api('/api/movie/5891/credits', { cookie: roy })
		expect(cr.status).toBe(200)
		expect(cr.data.runtimes).toEqual([103, 107])
	})

	it('bruker TMDB når filmen ikke er i biblioteket', async () => {
		const cr = await api('/api/movie/777/credits', { cookie: roy })
		expect(cr.data.runtimes).toEqual([100])
	})
})
