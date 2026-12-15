// Sjangre → tagger (punkt 258): admin flytter en sjanger til en tagg eller fjerner den, nå og ved senere CLZ-import.
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

let admin = ''
let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	admin = await loggInnAdmin()
	await DB.batch([
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, genres) VALUES ('Ugetsu', 1953, 'Blu-ray', 'Hallgeir', 14696, 'movie', 'Drama | Criterion | Foreign')`),
		DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type, genres) VALUES ('Uten treff', 1960, 'DVD', 'Hallgeir', 'movie', 'Criterion')`),
		DB.prepare(`INSERT INTO film_info (media_type, tmdb_id, genres) VALUES ('movie', 77, 'Criterion | Western')`),
	])
})

describe('sjangre → tagger', () => {
	it('bare admin', async () => {
		expect((await api('/api/admin/genre-rules', { cookie: roy })).status).toBe(403)
		expect((await api('/api/admin/genre-rules', { body: { genre: 'Criterion', tag: 'Criterion' }, cookie: roy })).status).toBe(403)
	})

	it('flytter Criterion til tagg og fjerner Foreign', async () => {
		const r = await api('/api/admin/genre-rules', { body: { genre: 'Criterion', tag: 'Criterion' }, cookie: admin })
		expect(r.status).toBe(200)
		expect(r.data.rows).toBe(3)
		await api('/api/admin/genre-rules', { body: { genre: 'Foreign', tag: null }, cookie: admin })
		const lib = await DB.prepare(`SELECT title, genres FROM library ORDER BY title`).all<any>()
		expect(lib.results).toEqual([
			{ title: 'Ugetsu', genres: 'Drama' },
			{ title: 'Uten treff', genres: null },
		])
		expect((await DB.prepare(`SELECT genres FROM film_info WHERE tmdb_id = 77`).first<any>()).genres).toBe('Western')
		const tags = await DB.prepare(`SELECT tmdb_id, tag FROM film_tags ORDER BY tmdb_id`).all<any>()
		expect(tags.results).toEqual([{ tmdb_id: 77, tag: 'Criterion' }, { tmdb_id: 14696, tag: 'Criterion' }])
		const g = await api('/api/genres', { cookie: roy })
		expect(g.data.genres.map((x: any) => x.name)).not.toContain('Criterion')
		const list = await api('/api/admin/genre-rules', { cookie: admin })
		expect(list.data.rules.map((x: any) => x.genre).sort()).toEqual(['Criterion', 'Foreign'])
	})

	it('ny CLZ-import får ikke sjangeren tilbake', async () => {
		const r = await api('/api/admin/library/import', { body: { items: [{ title: 'Ugetsu', year: 1953, formats: 'Blu-ray', genres: 'Drama | Criterion | Foreign' }] }, cookie: admin })
		expect(r.status).toBe(200)
		expect((await DB.prepare(`SELECT genres FROM library WHERE title = 'Ugetsu'`).first<any>()).genres).toBe('Drama')
	})

	it('sjangerrettelse med en flyttet sjanger blir tagg', async () => {
		const r = await api('/api/genres/movie/14696', { method: 'PUT', body: { username: 'Roy', genres: ['Drama', 'criterion'] }, cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.genres).toEqual(['Drama'])
	})
})

describe('felles sjangre (punkt 327)', () => {
	it('navn fra TMDB, CLZ og TV havner i sin gruppe, ukjente beholdes', async () => {
		const { groupLabels, groupOfId, knownGroups, storedName } = await import('../src/felles/sjangergrupper')
		expect(groupLabels('Action | Adventure | Thriller | Mystery | Egen')).toEqual(['Action og eventyr', 'Krim og thriller', 'Egen'])
		expect(knownGroups('Silent | Kids')).toEqual(['Barn og familie'])
		expect(groupOfId('tv', 10759)).toBe('Action og eventyr')
		expect(groupOfId('movie', 10770)).toBeUndefined() // TV Movie er ingen sjanger
		expect(storedName('Krim og thriller')).toBe('Crime')
		expect(storedName('Thriller')).toBe('Thriller')
	})

	it('en undersjanger som blir tagg, gir filmen gruppens sjanger i stedet', async () => {
		const { stripGenres } = await import('../src/felles/sjangre')
		const rules = [{ genre: 'Film Noir', tag: 'Film noir' }, { genre: 'Silent', tag: 'Stumfilm' }]
		expect(stripGenres('Film Noir | Drama', rules)).toEqual({ genres: 'Crime | Drama', tags: ['Film noir'] })
		expect(stripGenres('Crime | Film Noir', rules)).toEqual({ genres: 'Crime', tags: ['Film noir'] })
		expect(stripGenres('Silent | Comedy', rules)).toEqual({ genres: 'Comedy', tags: ['Stumfilm'] })
	})
})
