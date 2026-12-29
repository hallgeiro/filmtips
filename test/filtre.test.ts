// Nedtrekk for sjanger, regissør og karakter over listene (punkt 180): Bibliotek filtreres på serveren,
// Sett, Vil se og lister får sjanger og regissør fra biblioteket eller tabellen film_info.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	await DB.batch([
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, genres, director, runtime) VALUES ('A', 1950, 'DVD', 'Roy', 1, 'movie', 'Drama | Western', 'John Ford', 100)`),
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, genres, director, runtime) VALUES ('B', 1960, 'DVD', 'Roy', 2, 'movie', 'Historical Drama', 'John Ford | Henry Hathaway', 110)`),
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, genres, director, runtime) VALUES ('C', 1970, 'DVD', 'Roy', 3, 'movie', 'Comedy', 'Billy Wilder', 90)`),
		DB.prepare(`INSERT INTO ratings (tmdb_id, media_type, title, username, rating) VALUES (1, 'movie', 'A', 'Roy', 9), (3, 'movie', 'C', 'Roy', 7.5)`),
		DB.prepare(`INSERT INTO film_info (media_type, tmdb_id, genres, director, runtime) VALUES ('movie', 500, 'Horror | Thriller', 'Mario Bava', 88)`),
		DB.prepare(`INSERT INTO seen_films (tmdb_id, media_type, title, username) VALUES (1, 'movie', 'A', 'Roy'), (500, 'movie', 'Black Sunday', 'Roy')`),
	])
})

describe('Bibliotek: sjangre, regissører og karakter', () => {
	it('facets teller sjangre og regissører per navn', async () => {
		const r = await api('/api/library/facets?owner=Roy', { cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.directors[0]).toEqual({ name: 'John Ford', n: 2 })
		// Felles sjangre (punkt 327): «Historical Drama» hører til Drama, så begge telles der
		expect(r.data.genres).toContainEqual({ name: 'Drama', n: 2 })
		expect(r.data.genres).toContainEqual({ name: 'Western', n: 1 })
		expect(r.data.genres).toContainEqual({ name: 'Komedie', n: 1 })
	})

	it('sjanger treffer alle navnene i gruppen (punkt 327), men bare hele navn', async () => {
		const titler = async (g: string) => (await api(`/api/library?owner=Roy&genre=${encodeURIComponent(g)}`, { cookie: roy })).data.results.map((m: any) => m.title)
		expect(await titler('Drama')).toEqual(['A', 'B'])
		expect(await titler('Komedie')).toEqual(['C'])
		expect(await titler('Western')).toEqual(['A'])
		expect(await titler('Wes')).toEqual([])
	})

	it('karakter: gruppe 7–8, 9 og uten karakter', async () => {
		const titler = async (v: string) => (await api(`/api/library?owner=Roy&rating=${v}`, { cookie: roy })).data.results.map((m: any) => m.title)
		expect(await titler('7-9')).toEqual(['C'])
		expect(await titler('9-10')).toEqual(['A'])
		expect(await titler('none')).toEqual(['B'])
	})
})

describe('Originalspråk (punkt 219)', () => {
	beforeAll(async () => {
		await DB.batch([
			DB.prepare(`INSERT INTO film_info (media_type, tmdb_id, language, countries) VALUES ('movie', 1, 'en', 'US'), ('movie', 3, 'en', 'US'), ('movie', 2, 'ja', 'JP')`),
			DB.prepare(`UPDATE film_info SET language = 'it' WHERE media_type = 'movie' AND tmdb_id = 500`),
		])
	})
	afterAll(async () => {
		await DB.prepare(`DELETE FROM film_info WHERE tmdb_id IN (1, 2, 3)`).run()
		await DB.prepare(`UPDATE film_info SET language = NULL WHERE tmdb_id = 500`).run()
	})
	it('Bibliotek: facets teller språk, og lang filtrerer', async () => {
		const f = await api('/api/library/facets?owner=Roy', { cookie: roy })
		expect(f.data.languages).toEqual([{ name: 'en', n: 2 }, { name: 'ja', n: 1 }])
		const r = await api('/api/library?owner=Roy&lang=ja', { cookie: roy })
		expect(r.data.results.map((m: any) => m.title)).toEqual(['B'])
	})
	it('Bibliotek: kantonesisk (cn) og mandarin (zh) telles og filtreres som ett språk (punkt 587)', async () => {
		await DB.batch([
			DB.prepare(`UPDATE film_info SET language = 'cn' WHERE media_type = 'movie' AND tmdb_id = 1`),
			DB.prepare(`UPDATE film_info SET language = 'zh' WHERE media_type = 'movie' AND tmdb_id = 3`),
		])
		const f = await api('/api/library/facets?owner=Roy', { cookie: roy })
		expect(f.data.languages).toEqual([{ name: 'zh', n: 2 }, { name: 'ja', n: 1 }])
		for (const l of ['zh', 'cn']) {
			const r = await api(`/api/library?owner=Roy&lang=${l}`, { cookie: roy })
			expect(r.data.results.map((m: any) => m.title)).toEqual(['A', 'C'])
		}
		await DB.prepare(`UPDATE film_info SET language = 'en' WHERE media_type = 'movie' AND tmdb_id IN (1, 3)`).run()
	})
	it('Sett: hver film har originalspråket fra film_info', async () => {
		const r = await api('/api/films/Roy', { cookie: roy })
		expect(r.data.results.find((m: any) => m.tmdb_id === 500).language).toBe('it')
		expect(r.data.results.find((m: any) => m.tmdb_id === 1).language).toBe('en')
	})
})

describe('Sett: sjanger og regissør fra film_info', () => {
	it('film utenfor biblioteket får sjanger og regissør fra film_info', async () => {
		const r = await api('/api/films/Roy', { cookie: roy })
		expect(r.status).toBe(200)
		const bava = r.data.results.find((m: any) => m.tmdb_id === 500)
		expect(bava.genres).toBe('Horror | Thriller')
		expect(bava.director).toBe('Mario Bava')
		expect(bava.runtime).toBe(88)
		expect('info_at' in bava).toBe(false)
		const a = r.data.results.find((m: any) => m.tmdb_id === 1)
		expect(a.genres).toBe('Drama | Western')
	})
})

describe('Hent sjangre (admin)', () => {
	it('krever admin', async () => {
		expect((await api('/api/admin/film-info', { body: {}, cookie: roy })).status).toBe(403)
	})
	it('blir ferdig selv om TMDB ikke svarer', async () => {
		await DB.prepare(`INSERT INTO watchlist (tmdb_id, media_type, title, username) VALUES (777, 'movie', 'Ukjent', 'Roy')`).run()
		const admin = await loggInnAdmin()
		const r = await api('/api/admin/film-info', { body: {}, cookie: admin })
		expect(r.status).toBe(200)
		expect(r.data.left).toBe(0)
	})
})
