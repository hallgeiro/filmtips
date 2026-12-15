// Rette sjangre på en film (punkt 246): rettelsen gjelder for alle, havner i biblioteket og film_info,
// og verken TMDB-henting eller CLZ-import skriver over den.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { api, DB, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

let roy = ''
let daniel = ''
// Falsk TMDB: film 10 er «Drama», med regissør og spilletid
const tmdbSvar = () => {
	const real = globalThis.fetch
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
		const url = new URL(typeof input === 'string' ? input : input.url)
		if (url.hostname !== 'api.themoviedb.org') return real(input, init)
		const body = url.pathname.endsWith('/credits')
			? { crew: [{ job: 'Director', name: 'Jean-Pierre Melville' }], cast: [] }
			: { id: 10, genres: [{ id: 18, name: 'Drama' }], runtime: 105, credits: { crew: [{ job: 'Director', name: 'Jean-Pierre Melville' }] }, original_language: 'fr' }
		return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
	})
}

beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	daniel = await loggInn('Daniel')
	await DB.batch([
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, genres) VALUES ('Le Samouraï', 1967, 'DVD', 'Hallgeir', 10, 'movie', 'Drama')`),
		DB.prepare(`INSERT INTO film_info (media_type, tmdb_id, genres) VALUES ('movie', 20, 'Horror | Thriller')`),
	])
})
afterEach(() => vi.restoreAllMocks())

describe('rette sjangre', () => {
	it('lister alle sjangrene i appen', async () => {
		const r = await api('/api/genres', { cookie: roy })
		expect(r.status).toBe(200)
		// Felles sjangre (punkt 327): som de vises i appen; ?raw=1 gir navnene som lagret
		expect(r.data.genres.map((g: any) => g.name).sort()).toEqual(['Drama', 'Krim og thriller', 'Skrekk'])
		const raw = await api('/api/genres?raw=1', { cookie: roy })
		expect(raw.data.genres.map((g: any) => g.name).sort()).toEqual(['Drama', 'Horror', 'Thriller'])
	})

	it('lagrer for alle, også i biblioteket og film_info', async () => {
		tmdbSvar()
		const r = await api('/api/genres/movie/10', { method: 'PUT', body: { username: 'Roy', genres: ['Crime', ' Thriller ', 'crime', 'Nyfransk | bølge'] }, cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.genres).toEqual(['Crime', 'Thriller', 'Nyfransk bølge'])
		// Etikettene fra redigeringen (punkt 327) lagres som gruppens engelske navn
		const lbl = await api('/api/genres/movie/30', { method: 'PUT', body: { username: 'Roy', genres: ['Krim og thriller', 'Skrekk'] }, cookie: roy })
		expect(lbl.data.genres).toEqual(['Crime', 'Horror'])
		await DB.prepare(`DELETE FROM genre_edits WHERE tmdb_id = 30`).run()
		const lib = await DB.prepare(`SELECT genres FROM library WHERE tmdb_id = 10`).first<any>()
		expect(lib.genres).toBe('Crime | Thriller | Nyfransk bølge')
		const fi = await DB.prepare(`SELECT genres, runtime FROM film_info WHERE tmdb_id = 10`).first<any>()
		expect(fi).toEqual({ genres: 'Crime | Thriller | Nyfransk bølge', runtime: 105 })
		// Filmvinduet (credits) viser rettelsen og hvem som rettet, også for en annen bruker
		const cr = await api('/api/movie/10/credits', { cookie: daniel })
		expect(cr.data.genres).toEqual(['Crime', 'Thriller', 'Nyfransk bølge'])
		expect(cr.data.genres_by).toBe('Roy')
		// Filteret i Bibliotek bruker den nye sjangeren
		const f = await api('/api/library?owner=Hallgeir&genre=Crime', { cookie: roy })
		expect(f.data.results.map((m: any) => m.title)).toEqual(['Le Samouraï'])
		// Ny sjanger finnes i listen over sjangre
		const g = await api('/api/genres', { cookie: daniel })
		expect(g.data.genres.map((x: any) => x.name)).toContain('Nyfransk bølge')
	})

	it('kan ikke rette som en annen, og må ha minst én sjanger', async () => {
		expect((await api('/api/genres/movie/10', { method: 'PUT', body: { username: 'Roy', genres: ['Drama'] }, cookie: daniel })).status).toBe(403)
		expect((await api('/api/genres/movie/10', { method: 'PUT', body: { username: 'Daniel', genres: [' '] }, cookie: daniel })).status).toBe(400)
	})

	it('CLZ-import skriver ikke over rettelsen', async () => {
		const admin = await loggInnAdmin()
		const r = await api('/api/admin/library/import', {
			body: { items: [{ title: 'Le Samouraï', year: 1967, formats: 'Blu-ray', genres: 'Drama' }] },
			cookie: admin,
		})
		expect(r.status).toBe(200)
		const lib = await DB.prepare(`SELECT genres, formats FROM library WHERE tmdb_id = 10`).first<any>()
		expect(lib).toEqual({ genres: 'Crime | Thriller | Nyfransk bølge', formats: 'Blu-ray' })
	})

	it('«Tilbake til TMDB» sletter rettelsen og henter sjangrene fra TMDB', async () => {
		tmdbSvar()
		const r = await api('/api/genres/movie/10?username=Daniel', { method: 'DELETE', cookie: daniel })
		expect(r.status).toBe(200)
		expect(r.data.genres).toEqual(['Drama'])
		expect((await DB.prepare(`SELECT COUNT(*) AS n FROM genre_edits`).first<any>()).n).toBe(0)
		expect((await DB.prepare(`SELECT genres FROM library WHERE tmdb_id = 10`).first<any>()).genres).toBe('Drama')
	})
})
