// Tittel A–Å (eieren 2026-12-28): sorteringen følger tittelen som vises (TMDB-tittelen når filmen er matchet), og i Box set
// navnet på box setet, ikke CLZ-tittelen til filmen box setet står under. En ledende «The» hoppes over (samme dag).
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'
import { byTitle, sortTitle, sortTitleSql, titleLetterSql } from '../src/felles/tittelsortering'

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
		DB.prepare(`INSERT INTO library (id, title, tmdb_title, year, formats, owner, tmdb_id, media_type) VALUES (7, 'A Clockwork Orange', 'A Clockwork Orange', 1971, 'Blu-ray', 'Roy', 185, 'movie')`),
		DB.prepare(`INSERT INTO library (id, title, tmdb_title, year, formats, owner, tmdb_id, media_type) VALUES (8, 'An Autumn Afternoon', 'An Autumn Afternoon', 1962, 'Blu-ray', 'Roy', 5000, 'movie')`),
		DB.prepare(`INSERT INTO library (id, title, tmdb_title, year, formats, owner, tmdb_id, media_type) VALUES (9, 'Ødeland', 'Ødeland', 2020, 'Blu-ray', 'Roy', 6000, 'movie')`),
		DB.prepare(`INSERT INTO library (id, title, tmdb_title, year, formats, owner, tmdb_id, media_type) VALUES (10, '2001: A Space Odyssey', '2001: A Space Odyssey', 1968, 'Blu-ray', 'Roy', 62, 'movie')`),
		// Box set: «Zebra-boksen» står under Alice (A), «Bjørn-boksen» under Wings of Desire
		DB.prepare(`INSERT INTO library_editions (id, library_id, format, edition) VALUES (10, 3, 'Blu-ray', 'Zebra-boksen')`),
		DB.prepare(`INSERT INTO library_editions (id, library_id, format, edition) VALUES (11, 1, 'Blu-ray', 'Bjørn-boksen')`),
		DB.prepare(`INSERT INTO edition_films (edition_id, library_id, ord) VALUES (10, 3, 0), (10, 2, 1), (11, 1, 0)`),
	])
})

const ALLE = ['2001: A Space Odyssey', 'Alice in den Städten', 'An Autumn Afternoon', 'A Clockwork Orange', 'The Godfather', 'Paris, Texas', 'Theorem', 'Wings of Desire', 'Zulu-filmen', 'Ødeland']

describe('Tittel A–Å i Bibliotek', () => {
	it('Tittel Å–A er motsatt rekkefølge', async () => {
		const r = await api('/api/library?owner=Roy&sort=title_desc', { cookie: roy })
		expect(r.data.results.map((m: any) => m.tmdb_title || m.title)).toEqual([...ALLE].reverse())
	})
	it('bokstavene som overskrifter med antall, i samme rekkefølge, og filmene under én bokstav', async () => {
		const g = await api('/api/library/groups?owner=Roy&by=title', { cookie: roy })
		expect(g.data.groups).toEqual([
			{ key: '#', n: 1 }, { key: 'A', n: 2 }, { key: 'C', n: 1 }, { key: 'G', n: 1 }, { key: 'P', n: 1 }, { key: 'T', n: 1 }, { key: 'W', n: 1 }, { key: 'Z', n: 1 }, { key: 'Ø', n: 1 },
		])
		const d = await api('/api/library/groups?owner=Roy&by=title_desc&sort=title_desc', { cookie: roy })
		expect(d.data.groups.map((x: any) => x.key)).toEqual(['Ø', 'Z', 'W', 'T', 'P', 'G', 'C', 'A', '#'])
		const a = await api('/api/library?owner=Roy&group_by=title&group=A', { cookie: roy })
		expect(a.data.results.map((m: any) => m.title)).toEqual(['Alice in den Städten', 'An Autumn Afternoon'])
		const b = await api('/api/library/groups?owner=Roy&by=title&box=1', { cookie: roy })
		expect(b.data.groups).toEqual([{ key: 'B', n: 1 }, { key: 'Z', n: 1 }])
	})
	it('sorterer på tittelen som vises', async () => {
		const r = await api('/api/library?owner=Roy&sort=title', { cookie: roy })
		expect(r.data.results.map((m: any) => m.tmdb_title || m.title)).toEqual(ALLE)
	})
	it('«The» hoppes over: The Godfather under G, Theorem under T', async () => {
		const r = await api('/api/library?owner=Roy&sort=year_desc', { cookie: roy })
		expect(r.status).toBe(200)
		expect(sortTitle('The Godfather')).toBe('Godfather')
		expect(sortTitle('Theorem')).toBe('Theorem')
		expect(sortTitle('A Clockwork Orange')).toBe('Clockwork Orange')
		expect(sortTitle('An Autumn Afternoon')).toBe('Autumn Afternoon')
		expect(sortTitle('Amadeus')).toBe('Amadeus')
		// Tegn først hoppes over, tall ikke (eieren 2026-12-28)
		for (const [t, k] of [["The 'Burbs", 'Burbs'], ['"G" Men', 'G" Men'], ["'Round Midnight", 'Round Midnight'], ['& Sons', 'Sons'], ['“The Thing”', 'Thing”'], ["'71", '71'], ['2001: A Space Odyssey', '2001: A Space Odyssey']]) {
			expect(sortTitle(t)).toBe(k)
			expect(await DB.prepare(`SELECT ${sortTitleSql('t')} AS k FROM (SELECT ? AS t)`).bind(t).first('k')).toBe(k)
		}
		expect(await DB.prepare(`SELECT ${titleLetterSql('t')} AS k FROM (SELECT ? AS t)`).bind("The 'Burbs").first('k')).toBe('B')
		expect(await DB.prepare(`SELECT ${titleLetterSql('t')} AS k FROM (SELECT ? AS t)`).bind("'71").first('k')).toBe('#')
		expect(await DB.prepare(`SELECT ${titleLetterSql('t')} AS k FROM (SELECT ? AS t)`).bind('“Bad Taste”').first('k')).toBe('B')
		expect(await DB.prepare(`SELECT ${titleLetterSql('t')} AS k FROM (SELECT ? AS t)`).bind('ødeland').first('k')).toBe('Ø')
		expect(['The Zoo', 'Alien', 'The Birds'].sort(byTitle)).toEqual(['Alien', 'The Birds', 'The Zoo'])
	})
	it('Box set sorteres på navnet på box setet', async () => {
		const r = await api('/api/library?owner=Roy&sort=title&box=1', { cookie: roy })
		expect(r.data.results.map((m: any) => m.box_name)).toEqual(['Bjørn-boksen', 'Zebra-boksen'])
	})
})
