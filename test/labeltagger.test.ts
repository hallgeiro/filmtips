// Labels som tagger (punkt 441): labelen på filmen, på utgavene og på box set regnes som tagger uten å lagres i film_tags.
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'
import { cleanTags } from '../src/ruter/tagger'

let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	await DB.batch([
		DB.prepare(`INSERT INTO library (id, title, year, formats, owner, tmdb_id, media_type, distributor) VALUES (901, 'Blade Runner', 1982, 'Blu-ray', 'Roy', 78, 'movie', 'Criterion / Arrow')`),
		DB.prepare(`INSERT INTO library (id, title, year, formats, owner, tmdb_id, media_type) VALUES (902, 'Alien', 1979, 'Blu-ray', 'Roy', 348, 'movie')`),
		DB.prepare(`INSERT INTO library (id, title, year, formats, owner, tmdb_id, media_type) VALUES (903, 'Aliens', 1986, 'Blu-ray', 'Roy', 679, 'movie')`),
		DB.prepare(`INSERT INTO library (id, title, year, formats, owner, tmdb_id, media_type, distributor) VALUES (904, 'Uten treff', 1990, 'DVD', 'Roy', NULL, 'movie', 'Criterion')`),
		// Utgave med label på Alien, og et box set (under Alien) der Aliens er med
		DB.prepare(`INSERT INTO library_editions (id, library_id, format, label) VALUES (801, 902, 'Blu-ray', 'Radiance Films')`),
		DB.prepare(`INSERT INTO library_editions (id, library_id, format, label, edition) VALUES (802, 902, 'Blu-ray', 'Powerhouse Films', 'Alien-samlingen')`),
		DB.prepare(`INSERT INTO edition_films (edition_id, library_id, ord) VALUES (802, 902, 1), (802, 903, 2)`),
		DB.prepare(`INSERT INTO film_tags (media_type, tmdb_id, tag, added_by) VALUES ('movie', 78, 'Criterion', 'regel'), ('movie', 78, 'Film noir', 'regel')`),
	])
})

describe('labels som tagger', () => {
	it('taggmenyen har labelene, uten dobbelt opp med en lagret tagg', async () => {
		const r = await api('/api/tags', { cookie: roy })
		expect(r.data.tags).toEqual([
			{ name: 'Powerhouse Films', n: 2 },
			{ name: 'Arrow', n: 1 },
			{ name: 'Criterion', n: 1 },
			{ name: 'Film noir', n: 1 },
			{ name: 'Radiance Films', n: 1 },
		])
	})

	it('filmvinduet viser labelene som tagger, og de kan ikke fjernes', async () => {
		const g = await api('/api/tags/movie/78', { cookie: roy })
		expect(g.data.tags).toEqual(['Criterion', 'Film noir', 'Arrow'])
		expect(g.data.labels).toEqual(['Arrow', 'Criterion'])
		const p = await api('/api/tags/movie/78', { method: 'PUT', body: { username: 'Roy', tags: ['Radiance'] }, cookie: roy })
		// «Radiance» får labelens navn; Arrow og Criterion står (Criterion er også lagret og blir stående)
		expect(p.data.tags.sort()).toEqual(['Arrow', 'Criterion', 'Radiance Films'])
		const lagret = await DB.prepare(`SELECT tag FROM film_tags WHERE tmdb_id = 78 ORDER BY tag`).all<{ tag: string }>()
		expect(lagret.results.map((r) => r.tag)).toEqual(['Criterion', 'Radiance Films'])
	})

	it('Bibliotek filtrerer og teller på labeltagger, også fra utgaver og box set', async () => {
		const r = await api(`/api/library?owner=Roy&tag=${encodeURIComponent('Powerhouse Films')}`, { cookie: roy })
		expect(r.data.results.map((m: any) => m.title).sort()).toEqual(['Alien', 'Aliens'])
		const a = await api(`/api/library?owner=Roy&tag=Arrow`, { cookie: roy })
		expect(a.data.results.map((m: any) => m.title)).toEqual(['Blade Runner'])
		expect(a.data.results[0].tags.split('|').sort()).toEqual(['Arrow', 'Criterion', 'Radiance Films'])
		const f = await api('/api/library/facets?owner=Roy', { cookie: roy })
		expect(f.data.tags.find((t: any) => t.name === 'Powerhouse Films')).toEqual({ name: 'Powerhouse Films', n: 2 })
	})

	it('taggen følger labelen når den endres', async () => {
		await DB.prepare(`UPDATE library_editions SET label = 'Arrow' WHERE id = 801`).run()
		const g = await api('/api/tags/movie/348', { cookie: roy })
		expect(g.data.tags.sort()).toEqual(['Arrow', 'Powerhouse Films'])
	})

	it('taggsøket i Søk finner filmer med labelen', async () => {
		const r = await api(`/api/search?tag=Arrow`, { cookie: roy })
		expect(r.status).toBe(200)
		const titler = (r.data.results ?? r.data.hits ?? []).map((h: any) => h.title).sort()
		expect(titler).toEqual(['Alien', 'Blade Runner'])
	})

	it('nye tagger som er varianter av en label, får labelens navn', () => {
		expect(cleanTags(['The Criterion Collection', 'Fun City', "Director's cut"])).toEqual(['Criterion', 'Fun City Editions', "Director's cut"])
	})
})
