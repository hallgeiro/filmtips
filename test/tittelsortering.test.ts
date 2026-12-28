// Tittel A–Å (eieren 2026-12-28): sorteringen følger tittelen som vises (TMDB-tittelen når filmen er matchet), og i Box set
// navnet på box setet, ikke CLZ-tittelen til filmen box setet står under. En ledende «The» hoppes over (samme dag).
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'
import { byTitle, sortTitle } from '../src/felles/tittelsortering'

let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	await DB.batch([
		DB.prepare(`INSERT INTO library (id, title, tmdb_title, year, formats, owner, tmdb_id, media_type) VALUES (1, 'Der Himmel über Berlin', 'Wings of Desire', 1987, 'Blu-ray', 'Roy', 144, 'movie')`),
		DB.prepare(`INSERT INTO library (id, title, tmdb_title, year, formats, owner, tmdb_id, media_type) VALUES (2, 'Paris, Texas', 'Paris, Texas', 1984, 'Blu-ray', 'Roy', 655, 'movie')`),
		DB.prepare(`INSERT INTO library (id, title, tmdb_title, year, formats, owner, tmdb_id, media_type) VALUES (3, 'Alice in den Städten', NULL, 1974, 'Blu-ray', 'Roy', 2000, 'movie')`),
		DB.prepare(`INSERT INTO library (id, title, tmdb_title, year, formats, owner, tmdb_id, media_type) VALUES (4, 'Abc-filmen', 'Zulu-filmen', 1990, 'Blu-ray', 'Roy', 3000, 'movie')`),
		DB.prepare(`INSERT INTO library (id, title, tmdb_title, year, formats, owner, tmdb_id, media_type) VALUES (5, 'The Godfather', 'The Godfather', 1972, 'Blu-ray', 'Roy', 238, 'movie')`),
		DB.prepare(`INSERT INTO library (id, title, tmdb_title, year, formats, owner, tmdb_id, media_type) VALUES (6, 'Theorem', 'Theorem', 1968, 'Blu-ray', 'Roy', 4000, 'movie')`),
		// Box set: «Zebra-boksen» står under Alice (A), «Bjørn-boksen» under Wings of Desire
		DB.prepare(`INSERT INTO library_editions (id, library_id, format, edition) VALUES (10, 3, 'Blu-ray', 'Zebra-boksen')`),
		DB.prepare(`INSERT INTO library_editions (id, library_id, format, edition) VALUES (11, 1, 'Blu-ray', 'Bjørn-boksen')`),
		DB.prepare(`INSERT INTO edition_films (edition_id, library_id, ord) VALUES (10, 3, 0), (10, 2, 1), (11, 1, 0)`),
	])
})

describe('Tittel A–Å i Bibliotek', () => {
	it('sorterer på tittelen som vises', async () => {
		const r = await api('/api/library?owner=Roy&sort=title', { cookie: roy })
		expect(r.data.results.map((m: any) => m.tmdb_title || m.title)).toEqual(['Alice in den Städten', 'The Godfather', 'Paris, Texas', 'Theorem', 'Wings of Desire', 'Zulu-filmen'])
	})
	it('«The» hoppes over: The Godfather under G, Theorem under T', async () => {
		const r = await api('/api/library?owner=Roy&sort=year_desc', { cookie: roy })
		expect(r.status).toBe(200)
		expect(sortTitle('The Godfather')).toBe('Godfather')
		expect(sortTitle('Theorem')).toBe('Theorem')
		expect(['The Zoo', 'Alien', 'The Birds'].sort(byTitle)).toEqual(['Alien', 'The Birds', 'The Zoo'])
	})
	it('Box set sorteres på navnet på box setet', async () => {
		const r = await api('/api/library?owner=Roy&sort=title&box=1', { cookie: roy })
		expect(r.data.results.map((m: any) => m.box_name)).toEqual(['Bjørn-boksen', 'Zebra-boksen'])
	})
})
