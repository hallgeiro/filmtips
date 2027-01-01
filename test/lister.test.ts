// Store lister: Letterboxd-import av IMDb Top 250 ble kuttet til 200 (punkt 217)
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { lesWikiLenke } from '../src/felles/wikipedia'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let daniel = ''
beforeAll(async () => {
	await lagSkjema()
	daniel = await loggInn('Daniel')
})

const filmer = (n: number) => Array.from({ length: n }, (_, i) => ({ tmdb_id: 1000 + i, media_type: 'movie', title: `Film ${i + 1}`, year: '2000', poster_path: null }))

describe('Listeimport', { timeout: 30000 }, () => {
	it('tar med alle 250 filmene i riktig rekkefølge, og hopper over dubletter', async () => {
		const items = [...filmer(250), { tmdb_id: 1000, media_type: 'movie', title: 'Film 1', year: '2000' }]
		const r = await api('/api/lists/import', { body: { username: 'Daniel', title: 'imdb 250', ranked: true, items }, cookie: daniel })
		expect(r.status).toBe(201)
		expect(r.data.count).toBe(250)
		const l = await api(`/api/lists/${r.data.id}`, { cookie: daniel })
		expect(l.data.items).toHaveLength(250)
		expect((l.data.items as any[]).map((m) => m.position)).toEqual(Array.from({ length: 250 }, (_, i) => i + 1))
		expect(l.data.items[249].title).toBe('Film 250')
		expect(l.data.max_items).toBe(10000)
	})

	it('lagrer 1 500 filmer i bolker med sammenhengende plasser', async () => {
		const r = await api('/api/lists/import', { body: { username: 'Daniel', title: 'stor', ranked: true, items: filmer(1500) }, cookie: daniel })
		expect(r.data.count).toBe(1500)
		const l = await api(`/api/lists/${r.data.id}`, { cookie: daniel })
		expect(l.data.items).toHaveLength(1500)
		expect((l.data.items as any[]).every((m, i) => m.position === i + 1 && m.title === `Film ${i + 1}`)).toBe(true)
	})

	it('flytter en film i en stor liste', async () => {
		const r = await api('/api/lists/import', { body: { username: 'Daniel', title: 'flytt', ranked: true, items: filmer(300) }, cookie: daniel })
		const før = await api(`/api/lists/${r.data.id}`, { cookie: daniel })
		const id = før.data.items[299].id
		expect((await api(`/api/lists/${r.data.id}/items/${id}/move`, { body: { direction: 'up' }, cookie: daniel })).status).toBe(200)
		const etter = await api(`/api/lists/${r.data.id}`, { cookie: daniel })
		expect(etter.data.items[298].id).toBe(id)
		expect(etter.data.items[298].position).toBe(299)
		expect(etter.data.items[299].title).toBe('Film 299')
	})
})

// Låste referanselister (punkt 279)
describe('Referanselister', () => {
	it('låser en liste: ingen kan legge til, fjerne eller flytte filmer før den låses opp', async () => {
		const r = await api('/api/lists/import', { body: { username: 'Daniel', title: 'IMDb Top 250', ranked: true, items: filmer(3) }, cookie: daniel })
		const id = r.data.id
		const lås = await api(`/api/lists/${id}`, { method: 'PATCH', body: { title: 'IMDb Top 250', ranked: true, locked: true, category: 'Nettsteder' }, cookie: daniel })
		expect(lås.status).toBe(200)
		const l = await api(`/api/lists/${id}`, { cookie: daniel })
		expect(l.data.list.locked).toBe(1)
		expect(l.data.list.category).toBe('Nettsteder')
		expect(l.data.can_edit).toBe(false)
		expect(l.data.is_owner).toBe(true)
		expect(l.data.categories).toContain('Magasiner')
		const item = l.data.items[1].id
		expect((await api(`/api/lists/${id}/items`, { body: { tmdb_id: 5, title: 'Ny' }, cookie: daniel })).status).toBe(403)
		expect((await api(`/api/lists/${id}/items/${item}`, { method: 'DELETE', cookie: daniel })).status).toBe(403)
		expect((await api(`/api/lists/${id}/items/${item}/move`, { body: { direction: 'up' }, cookie: daniel })).status).toBe(403)
		expect((await api(`/api/lists/${id}`, { cookie: daniel })).data.items).toHaveLength(3)
		const alle = await api('/api/lists', { cookie: daniel })
		expect((alle.data.results as any[]).find((x) => x.id === id).locked).toBe(1)
		// Låse opp igjen: kategorien fjernes og filmer kan legges til
		await api(`/api/lists/${id}`, { method: 'PATCH', body: { title: 'IMDb Top 250', ranked: true, locked: false, category: 'Nettsteder' }, cookie: daniel })
		const åpen = await api(`/api/lists/${id}`, { cookie: daniel })
		expect(åpen.data.list.category).toBe(null)
		expect((await api(`/api/lists/${id}/items`, { body: { tmdb_id: 5, title: 'Ny' }, cookie: daniel })).status).toBe(201)
	})

	it('låst liste uten kategori havner under «Andre»', async () => {
		const r = await api('/api/lists', { body: { username: 'Daniel', title: 'Uten kategori' }, cookie: daniel })
		await api(`/api/lists/${r.data.id}`, { method: 'PATCH', body: { title: 'Uten kategori', locked: true, category: '  ' }, cookie: daniel })
		expect((await api(`/api/lists/${r.data.id}`, { cookie: daniel })).data.list.category).toBe('Andre')
	})
})

// «Om listen» (punkt 486): forklaring med kilde, og «Hent fra Wikipedia» i skjemaet
describe('Om listen', () => {
	afterEach(() => vi.restoreAllMocks())

	it('lagrer forklaring og kilde, og en PATCH uten feltene rører dem ikke', async () => {
		const r = await api('/api/lists', { body: { username: 'Daniel', title: 'Sight & Sound' }, cookie: daniel })
		const id = r.data.id
		const om = 'Kritikere stemmer hvert tiende år.\r\n\r\n\r\nSiste gang i 2022.'
		expect((await api(`/api/lists/${id}`, { method: 'PATCH', body: { title: 'Sight & Sound', locked: true, about: om, about_url: 'https://en.wikipedia.org/wiki/Sight_and_Sound' }, cookie: daniel })).status).toBe(200)
		let l = (await api(`/api/lists/${id}`, { cookie: daniel })).data.list
		expect(l.about).toBe('Kritikere stemmer hvert tiende år.\n\nSiste gang i 2022.')
		expect(l.about_url).toBe('https://en.wikipedia.org/wiki/Sight_and_Sound')
		await api(`/api/lists/${id}`, { method: 'PATCH', body: { title: 'Sight & Sound 2022', locked: true }, cookie: daniel })
		l = (await api(`/api/lists/${id}`, { cookie: daniel })).data.list
		expect(l.title).toBe('Sight & Sound 2022')
		expect(l.about).toContain('hvert tiende år')
		// Tomme felt tømmer forklaringen; kilden må være en lenke
		expect((await api(`/api/lists/${id}`, { method: 'PATCH', body: { title: 'x', about: 'y', about_url: 'ikke en lenke' }, cookie: daniel })).status).toBe(400)
		await api(`/api/lists/${id}`, { method: 'PATCH', body: { title: 'x', about: '  ', about_url: '' }, cookie: daniel })
		l = (await api(`/api/lists/${id}`, { cookie: daniel })).data.list
		expect([l.about, l.about_url]).toEqual([null, null])
	})

	it('kjenner igjen Wikipedia-lenker', () => {
		expect(lesWikiLenke('https://en.wikipedia.org/wiki/IMDb')).toEqual({ lang: 'en', title: 'IMDb' })
		expect(lesWikiLenke('https://no.m.wikipedia.org/wiki/Sight_%26_Sound')).toEqual({ lang: 'no', title: 'Sight & Sound' })
		expect(lesWikiLenke('https://nb.wikipedia.org/wiki/Film_noir')).toEqual({ lang: 'no', title: 'Film noir' })
		expect(lesWikiLenke('http://en.wikipedia.org/wiki/IMDb')).toBeNull()
		expect(lesWikiLenke('https://de.wikipedia.org/wiki/IMDb')).toBeNull()
		expect(lesWikiLenke('https://en.wikipedia.org/wiki/Special:Random')).toBeNull()
		expect(lesWikiLenke('https://example.com/wiki/IMDb')).toBeNull()
	})

	it('henter innledningen fra Wikipedia for eieren, og avviser andre', async () => {
		const r = await api('/api/lists', { body: { username: 'Daniel', title: 'IMDb' }, cookie: daniel })
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname === 'en.wikipedia.org')
				return new Response(JSON.stringify({ query: { pages: [{ title: 'IMDb', extract: 'IMDb is an online database.' }] } }), { headers: { 'content-type': 'application/json' } })
			return real(input, init)
		})
		const ok = await api(`/api/lists/${r.data.id}/wikipedia?url=${encodeURIComponent('https://en.wikipedia.org/wiki/IMDb')}`, { cookie: daniel })
		expect(ok.status).toBe(200)
		expect(ok.data).toMatchObject({ lang: 'en', title: 'IMDb', text: 'IMDb is an online database.', url: 'https://en.wikipedia.org/wiki/IMDb' })
		expect((await api(`/api/lists/${r.data.id}/wikipedia?url=${encodeURIComponent('https://example.com')}`, { cookie: daniel })).status).toBe(400)
		const roy = await loggInn('Roy')
		expect((await api(`/api/lists/${r.data.id}/wikipedia?url=${encodeURIComponent('https://en.wikipedia.org/wiki/IMDb')}`, { cookie: roy })).status).toBe(403)
	})
})

describe('Filmer uten TMDB (punkt 502)', () => {
	it('legges til med negativt id, sjanger og regissør, uten dubletter', async () => {
		const r = await api('/api/lists/import', { body: { username: 'Daniel', title: 'western uten tmdb', ranked: true, items: filmer(2) }, cookie: daniel })
		const id = r.data.id
		const ny = { egen: true, title: 'Phantom  of the Desert', year: '1930', director: 'Harry Webb', genres: 'Western', tmdb_id: 5, poster_path: '/x.jpg' }
		const a = await api(`/api/lists/${id}/items`, { body: ny, cookie: daniel })
		expect(a.status).toBe(201)
		expect(a.data.added).toBe(1)
		expect((await api(`/api/lists/${id}/items`, { body: { ...ny, title: 'phantom of the desert' }, cookie: daniel })).data.added).toBe(0)
		expect((await api(`/api/lists/${id}/items`, { body: { egen: true, title: 'Ridin’ Law', year: '19x0' }, cookie: daniel })).status).toBe(400)
		const b = await api(`/api/lists/${id}/items`, { body: { egen: true, title: "Ridin' Law" }, cookie: daniel })
		expect(b.data.added).toBe(1)
		const l = await api(`/api/lists/${id}`, { cookie: daniel })
		const egne = (l.data.items as any[]).filter((m) => m.tmdb_id < 0)
		expect(egne).toHaveLength(2)
		expect(egne[0]).toMatchObject({ title: 'Phantom of the Desert', year: '1930', director: 'Harry Webb', genres: 'Western', poster_path: null, media_type: 'movie', position: 3 })
		expect(egne[1].tmdb_id).toBeLessThan(egne[0].tmdb_id)
		expect('egen_genres' in egne[0]).toBe(false)
	})
})

// Punkt 552: listeoversikten viste bare de 200 sist endrede listene, så de 321 festivallistene skjulte resten
describe('Listeoversikten', { timeout: 60000 }, () => {
	it('viser alle listene, også når det er flere enn 200', async () => {
		const første = await api('/api/lists', { body: { username: 'Daniel', title: 'Eldste liste' }, cookie: daniel })
		expect(første.status).toBe(201)
		for (let i = 0; i < 205; i++) await api('/api/lists', { body: { username: 'Daniel', title: `Liste ${i}` }, cookie: daniel })
		const alle = await api('/api/lists', { cookie: daniel })
		expect((alle.data.results as any[]).some((l) => l.id === første.data.id)).toBe(true)
	})
})

// Punkt 571: plakatene i listeoversikten hentes med ROW_NUMBER, og filmvinduet (tmdb_id) hopper over dem
describe('Plakatene i listeoversikten', () => {
	it('gir de fire første plakatene i rekkefølge, og ingen i filmvinduet', async () => {
		const l = await api('/api/lists', { body: { username: 'Daniel', title: 'Plakatliste' }, cookie: daniel })
		const id = l.data.id
		const plakater = ['/a.jpg', null, '/b.jpg', '/c.jpg', '/d.jpg', '/e.jpg']
		for (const [i, p] of plakater.entries())
			expect((await api(`/api/lists/${id}/items`, { body: { tmdb_id: 5000 + i, media_type: 'movie', title: `P${i}`, year: '2000', poster_path: p }, cookie: daniel })).status).toBeLessThan(300)
		const alle = await api('/api/lists', { cookie: daniel })
		expect((alle.data.results as any[]).find((x) => x.id === id).posters).toEqual(['/a.jpg', '/b.jpg', '/c.jpg', '/d.jpg'])
		const vindu = await api('/api/lists?tmdb_id=5002&media_type=movie', { cookie: daniel })
		const rad = (vindu.data.results as any[]).find((x) => x.id === id)
		expect(rad.has_item).toBe(1)
		expect(rad.item_rank).toBe(3)
		expect(rad.posters).toEqual([])
	})
})

// Bokslister under Referanselister viser forsiden til samme box set i et bibliotek (punkt 593)
describe('Boksomslag på bokslister', () => {
	it('finner box setet med flest av listens filmer, og bare bokslister får omslag', async () => {
		const lag = async (title: string, category: string) =>
			(await DB.prepare(`INSERT INTO film_lists (username, title, ranked, locked, category) VALUES ('Daniel', ?, 0, 1, ?)`).bind(title, category).run()).meta.last_row_id
		const boks = await lag('DVDBeaver 2026: 1. Boks', 'DVDBeaver / 2026 / Bokser')
		const vanlig = await lag('DVDBeaver 2026: Blu-ray', 'DVDBeaver / 2026')
		const bib: number[] = []
		for (const [i, t] of [9001, 9002, 9003].entries()) {
			for (const l of [boks, vanlig])
				await DB.prepare(`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, position) VALUES (?, ?, 'movie', ?, ?)`).bind(l, t, `F${t}`, i + 1).run()
			bib.push((await DB.prepare(`INSERT INTO library (owner, title, tmdb_id, media_type, formats) VALUES ('Daniel', ?, ?, 'movie', 'Blu-ray')`).bind(`F${t}`, t).run()).meta.last_row_id)
		}
		const eid = (await DB.prepare(`INSERT INTO library_editions (library_id, format) VALUES (?, 'Blu-ray')`).bind(bib[0]).run()).meta.last_row_id
		for (const [i, id] of bib.slice(1).entries()) await DB.prepare(`INSERT INTO edition_films (edition_id, library_id, ord) VALUES (?, ?, ?)`).bind(eid, id, i).run()
		const r = await api('/api/lists', { cookie: daniel })
		const av = (id: number) => (r.data.results as any[]).find((l) => l.id === id)
		expect(av(boks).box_cover).toBe(`/api/library/editions/${eid}/front`)
		expect(av(vanlig).box_cover).toBeNull()
	})
})

// Utgaven en film i en liste gjelder (punkt 595)
describe('Utgave på filmer i lister', () => {
	it('sendes med filmene i listen', async () => {
		const id = (await DB.prepare(`INSERT INTO film_lists (username, title, ranked, locked, category) VALUES ('Daniel', 'DVDBeaver 2026: Blu-ray', 1, 1, 'DVDBeaver / 2026')`).run()).meta.last_row_id
		await DB.prepare(`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, position, edition) VALUES (?, 9101, 'movie', 'Ossessione', 1, 'Radiance, Blu-ray'), (?, 9102, 'movie', 'Uten', 2, NULL)`).bind(id, id).run()
		const l = await api(`/api/lists/${id}`, { cookie: daniel })
		expect(l.data.items.map((m: any) => m.edition)).toEqual(['Radiance, Blu-ray', null])
	})
})

// Omslaget til utgaven (punkt 596): fra labelkatalogen når ingen i familien har utgaven med forside
describe('Utgaveomslag i lister', () => {
	it('finner bildet av samme label og format i labelkatalogen, og lar filmens plakat være', async () => {
		const id = (await DB.prepare(`INSERT INTO film_lists (username, title, ranked, locked, category) VALUES ('Daniel', 'DVDBeaver 2024: Blu-ray', 1, 1, 'DVDBeaver / 2024')`).run()).meta.last_row_id
		await DB.prepare(
			`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, year, poster_path, position, edition) VALUES (?, 9201, 'movie', 'Häxan', '1922', '/tmdb.jpg', 1, 'Radiance, Blu-ray'), (?, 9202, 'movie', 'Vampyr', '1932', NULL, 2, 'Masters of Cinema, Blu-ray'), (?, 9203, 'movie', 'Annen', '1950', NULL, 3, 'Criterion, Blu-ray')`,
		)
			.bind(id, id, id)
			.run()
		const rel = async (source: string, label: string, title: string, tkey: string, format: string | null, image: string) =>
			(await DB.prepare(`INSERT INTO label_releases (source, key, label, title, tkey, format, image) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(source, `${source}:${tkey}:${format}`, label, title, tkey, format, image).run()).meta.last_row_id
		await rel('criterion', 'The Criterion Collection', 'Häxan', 'haxan', null, 'https://example.com/c.jpg')
		const rad = await rel('radiance', 'Radiance Films', 'Häxan', 'haxan', 'Blu-ray', 'https://example.com/r.jpg')
		await rel('eureka', 'Masters of Cinema', 'Vampyr', 'vampyr', 'DVD', 'https://example.com/dvd.jpg')
		const l = await api(`/api/lists/${id}`, { cookie: daniel })
		const [a, b, c] = l.data.items
		expect(a.edition_cover).toBe(`/api/label-bilde/${rad}`)
		expect(a.poster_path).toBe('/tmdb.jpg')
		expect(b.edition_cover).toBeUndefined() // bare DVD-utgaven har bilde
		expect(c.edition_cover).toBeUndefined()
	})
})

describe('labelNokkel', () => {
	it('slår sammen navn på samme label', async () => {
		const { labelNokkel } = await import('../src/felles/utgaveomslag')
		expect(labelNokkel('The Criterion Collection')).toBe(labelNokkel('Criterion'))
		expect(labelNokkel('Radiance Films')).toBe('radiance')
		expect(labelNokkel('Masters of Cinema')).toBe(labelNokkel('Eureka'))
		expect(labelNokkel('Indicator')).toBe(labelNokkel('Powerhouse Films'))
		expect(labelNokkel('Fun City')).toBe(labelNokkel('Fun City Editions'))
	})
})

// Omslaget fra kildesiden (punkt 598): DVDBeavers bilde av akkurat utgaven går foran bibliotek og labelkatalog
describe('Utgaveomslag fra DVDBeaver', () => {
	it('bruker bildet med nøkkelen dv:<liste>:<tmdb-id>, og bare for den listen', async () => {
		const id = (await DB.prepare(`INSERT INTO film_lists (username, title, ranked, locked, category) VALUES ('Daniel', 'DVDBeaver 2026: Blu-ray', 1, 1, 'DVDBeaver / 2026')`).run()).meta.last_row_id
		await DB.prepare(`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, year, position, edition) VALUES (?, 9301, 'movie', 'Last Summer', '1969', 1, 'Warner Archive, Blu-ray'), (?, 9302, 'movie', 'Annen', '1970', 2, NULL)`)
			.bind(id, id)
			.run()
		const rad = (await DB.prepare(`INSERT INTO label_releases (source, key, label, title, tkey, format, image) VALUES ('dvdbeaver', ?, 'Warner Archive', 'Last Summer', '~dv', 'Blu-ray', 'https://www.dvdbeaver.com/x.jpg')`).bind(`dv:${id}:9301`).run()).meta.last_row_id
		await DB.prepare(`INSERT INTO label_releases (source, key, label, title, tkey, format, image) VALUES ('dvdbeaver', 'dv:999999:9302', 'X', 'Annen', '~dv', 'Blu-ray', 'https://www.dvdbeaver.com/y.jpg')`).run()
		const l = await api(`/api/lists/${id}`, { cookie: daniel })
		expect(l.data.items[0].edition_cover).toBe(`/api/label-bilde/${rad}`)
		expect(l.data.items[1].edition_cover).toBeUndefined()
	})
})
