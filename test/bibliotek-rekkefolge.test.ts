// Søk i Bibliotek (eieren 2026-12-15): treff i tittelen kommer før treff via medvirkende, også når sorteringen er Tittel A–Å.
// «mulholland» ga Bad Boys og Crimes of the Future (skuespilleren Declan Mulholland) før Mulholland Drive.
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	await DB.batch([
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, director) VALUES ('Bad Boys', 1995, 'Blu-ray', 'Roy', 9737, 'movie', 'Michael Bay')`),
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, director) VALUES ('Crimes of the Future', 1970, 'Blu-ray', 'Roy', 5000, 'movie', 'David Cronenberg')`),
		DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, director) VALUES ('Mulholland Drive', 2001, 'Blu-ray', 'Roy', 1018, 'movie', 'David Lynch')`),
		DB.prepare(`INSERT INTO library_people (tmdb_id, media_type, person_id, name, role, ord) VALUES (9737, 'movie', 1, 'Declan Mulholland', 'actor', 1)`),
		DB.prepare(`INSERT INTO library_people (tmdb_id, media_type, person_id, name, role, ord) VALUES (5000, 'movie', 1, 'Declan Mulholland', 'actor', 1)`),
	])
})

describe('rekkefølgen i Bibliotek-søket', () => {
	it('tittel-treff først, så treff via medvirkende (sortert A–Å innenfor hver gruppe)', async () => {
		const r = await api('/api/library?owner=Roy&q=mulholland&sort=title', { cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.results.map((m: any) => m.title)).toEqual(['Mulholland Drive', 'Bad Boys', 'Crimes of the Future'])
	})
	it('uten søketekst gjelder vanlig sortering', async () => {
		const r = await api('/api/library?owner=Roy&sort=title', { cookie: roy })
		expect(r.data.results.map((m: any) => m.title)).toEqual(['Bad Boys', 'Crimes of the Future', 'Mulholland Drive'])
	})
})
