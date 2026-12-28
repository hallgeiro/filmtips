// Søk mot TMDB (punkt 242): apostrof fra mobiltastaturet, 40 treff per side og «Vis flere treff»
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { plainQuery } from '../src/felles/tmdb'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let daniel = ''
beforeAll(async () => {
	await lagSkjema()
	daniel = await loggInn('Daniel')
})

describe('Søk', () => {
	afterEach(() => vi.restoreAllMocks())

	it('krøllete apostrof blir vanlig, og en apostrof alene på slutten tas bort', () => {
		expect(plainQuery('Tarzan’s Secret')).toBe("Tarzan's Secret")
		expect(plainQuery(' Tarzan’ ')).toBe('Tarzan')
		expect(plainQuery('Burroughs‘ ʼTarzan')).toBe("Burroughs 'Tarzan")
		expect(plainQuery('O’Connor')).toBe("O'Connor")
	})

	it('henter to TMDB-sider per side, sier fra om flere og sender vanlig apostrof', async () => {
		const real = globalThis.fetch
		const asked: string[] = []
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			if (url.pathname !== '/3/search/movie') return new Response('{}', { headers: { 'content-type': 'application/json' } })
			const page = Number(url.searchParams.get('page'))
			const lang = url.searchParams.get('language')
			asked.push(`${lang}:${page}:${url.searchParams.get('query')}`)
			const results = Array.from({ length: 20 }, (_, i) => ({ id: page * 100 + i, title: `Tarzan's ${page}-${i}`, release_date: '1941-12-01' }))
			return new Response(JSON.stringify({ page, total_pages: 5, results }), { headers: { 'content-type': 'application/json' } })
		})
		let r = await api('/api/search?q=' + encodeURIComponent('Tarzan’s'), { cookie: daniel })
		expect(r.status).toBe(200)
		expect(r.data.results).toHaveLength(40)
		expect(r.data.more).toBe(true)
		expect(r.data.results[0].title).toBe("Tarzan's 1-0")
		expect(r.data.results[39].title).toBe("Tarzan's 2-19")
		expect(asked.sort()).toEqual(["en-US:1:Tarzan's", "en-US:2:Tarzan's", "nb-NO:1:Tarzan's"])

		asked.length = 0
		r = await api('/api/search?page=3&q=Tarzan', { cookie: daniel })
		expect(r.data.results.map((h: any) => h.id)).toContain(500)
		expect(r.data.more).toBe(false) // side 5 av 5
		expect(asked.sort()).toEqual(['en-US:5:Tarzan', 'en-US:6:Tarzan']) // norsk søk bare på første side
	})
	it('TV-serier med avkrysning (punkt 275): bare TV, eller film og TV flettet etter popularitet', async () => {
		const real = globalThis.fetch
		const asked: string[] = []
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			const kind = url.pathname === '/3/search/tv' ? 'tv' : url.pathname === '/3/search/movie' ? 'movie' : ''
			if (!kind) return new Response('{}', { headers: { 'content-type': 'application/json' } })
			const page = Number(url.searchParams.get('page'))
			asked.push(`${kind}:${url.searchParams.get('language')}:${page}`)
			const results = Array.from({ length: 20 }, (_, i) =>
				kind === 'tv'
					? { id: 9000 + page * 100 + i, name: `Lost ${page}-${i}`, first_air_date: '2004-09-22', popularity: 50 - i * 2 }
					: { id: page * 100 + i, title: `Lost film ${page}-${i}`, release_date: '2001-01-01', popularity: 49 - i * 2 },
			)
			return new Response(JSON.stringify({ page, total_pages: 3, results }), { headers: { 'content-type': 'application/json' } })
		})
		let r = await api('/api/search?kinds=tv&q=Lost', { cookie: daniel })
		expect(r.status).toBe(200)
		expect(r.data.results).toHaveLength(40)
		expect(r.data.results.every((h: any) => h.media_type === 'tv')).toBe(true)
		expect(r.data.more).toBe(true)
		expect(asked.sort()).toEqual(['tv:en-US:1', 'tv:en-US:2', 'tv:nb-NO:1'])

		asked.length = 0
		r = await api('/api/search?kinds=movie,tv&q=Lost', { cookie: daniel })
		expect(r.data.results).toHaveLength(40)
		expect(r.data.results.slice(0, 2).map((h: any) => h.media_type)).toEqual(['tv', 'movie'])
		expect(asked.sort()).toEqual(['movie:en-US:1', 'movie:nb-NO:1', 'tv:en-US:1', 'tv:nb-NO:1'])

		asked.length = 0
		r = await api('/api/search?kinds=movie,tv&page=3&q=Lost', { cookie: daniel })
		expect(r.data.more).toBe(false) // side 3 av 3
		expect(asked.sort()).toEqual(['movie:en-US:3', 'tv:en-US:3'])
	})
	it('personsøket sender også vanlig apostrof til TMDB (punkt 252)', async () => {
		const real = globalThis.fetch
		const asked: string[] = []
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			if (url.pathname === '/3/search/person') asked.push(url.searchParams.get('query') ?? '')
			return new Response(JSON.stringify({ results: [] }), { headers: { 'content-type': 'application/json' } })
		})
		await api('/api/search/people?q=' + encodeURIComponent('Gavin O’Connor'), { cookie: daniel })
		expect(asked).toEqual(["Gavin O'Connor"])
	})

	it('Bibliotek: personene med flest filmer i biblioteket først, også når TMDB har dem lenger ned (2026-12-28)', async () => {
		await DB.batch([
			...[88001, 88002, 88003].map((id) =>
				DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Film ${'$'}{id}', 1980, 'Blu-ray', 'Daniel', ?, 'movie')`).bind(id),
			),
			...[88001, 88002, 88003].map((id) =>
				DB.prepare(`INSERT INTO library_people (tmdb_id, media_type, person_id, name, role, ord) VALUES (?, 'movie', 906, 'John Carpenter', 'director', 0)`).bind(id),
			),
			DB.prepare(`INSERT INTO library_people (tmdb_id, media_type, person_id, name, role, ord) VALUES (88001, 'movie', 901, 'Jennifer Carpenter', 'actor', 1)`),
		])
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			if (url.pathname !== '/3/search/person') return new Response('{}', { headers: { 'content-type': 'application/json' } })
			const navn = ['Jennifer', 'Sabrina', 'Charisma', 'Russell', 'Karen', 'John']
			const results = navn.map((n, i) => ({ id: 901 + i, name: `${'$'}{n} Carpenter`, known_for_department: n === 'John' ? 'Directing' : 'Acting', known_for: [] }))
			return new Response(JSON.stringify({ results }), { headers: { 'content-type': 'application/json' } })
		})
		const ids = async (qs: string) => (await api('/api/search/people?q=carpenter' + qs, { cookie: daniel })).data.results.map((p: any) => p.id)
		// Søk: TMDB-rekkefølgen, de fem første (John kommer ikke med)
		expect(await ids('')).toEqual([901, 902, 903, 904, 905])
		// Bibliotek: John (3 filmer), Jennifer (1), så resten i TMDB-rekkefølgen
		expect(await ids('&sort=bibliotek')).toEqual([906, 901, 902, 903, 904])
	})

	it('treffene får sjangre fra TMDB og tagger fra appen, til nedtrekkene i Søk (punkt 284)', async () => {
		await DB.prepare(`INSERT INTO film_tags (media_type, tmdb_id, tag, added_by) VALUES ('movie', 11, 'Criterion', 'Daniel'), ('movie', 11, '4K', 'Daniel')`).run()
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			if (url.pathname !== '/3/search/movie') return new Response('{}', { headers: { 'content-type': 'application/json' } })
			const results = [
				{ id: 11, title: 'Seven Samurai', release_date: '1954-04-26', genre_ids: [28, 18] },
				{ id: 12, title: 'Seven', release_date: '1995-09-22', genre_ids: [80, 9648, 53, 99999] },
			]
			return new Response(JSON.stringify({ page: 1, total_pages: 1, results }), { headers: { 'content-type': 'application/json' } })
		})
		const r = await api('/api/search?q=Seven', { cookie: daniel })
		const byId = Object.fromEntries(r.data.results.map((h: any) => [h.id, h]))
		expect(byId[11].genres).toBe('Action|Drama')
		expect(byId[11].tags).toBe('4K|Criterion')
		expect(byId[12].genres).toBe('Crime|Mystery|Thriller')
		expect(byId[12].tags).toBe('')
		expect(byId[11].genre_ids).toBeUndefined()
	})

	it('søk innenfor tagg: filmene med taggen, tekst og sjanger avgrenser (punkt 292)', async () => {
		await DB.batch([
			DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, genres) VALUES ('Seven Samurai', 1954, 'Blu-ray', 'Daniel', 11, 'movie', 'Action | Drama')`),
			DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type, genres) VALUES ('Stagecoach', 1939, 'Blu-ray', 'Daniel', 21, 'movie', 'Western')`),
			DB.prepare(`INSERT INTO film_tags (media_type, tmdb_id, tag, added_by) VALUES ('movie', 21, 'Criterion', 'Daniel')`),
		])
		vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}', { headers: { 'content-type': 'application/json' } }))
		const titles = async (qs: string) => (await api('/api/search?kinds=movie&' + qs, { cookie: daniel })).data.results.map((h: any) => h.title)
		expect(await titles('tag=Criterion')).toEqual(['Seven Samurai', 'Stagecoach'])
		expect(await titles('tag=Criterion&q=stage')).toEqual(['Stagecoach'])
		expect(await titles('tag=Criterion&genre=Western')).toEqual(['Stagecoach'])
		expect(await titles('tag=Criterion&genre=Horror')).toEqual([])
		// Flere sjangre og «Ikke vis» (punkt 322)
		expect(await titles('tag=Criterion&genre=Action,Drama')).toEqual(['Seven Samurai'])
		expect(await titles('tag=Criterion&genre=Action,Western')).toEqual([])
		expect(await titles('tag=Criterion&no_genre=Western')).toEqual(['Seven Samurai'])
		expect(await titles('tag=Criterion&no_genre=Drama,Western')).toEqual([])
		// Én sjangerliste (punkt 322) med de felles sjangrene (punkt 327): minst én må være krysset av (punkt 331)
		expect(await titles(`tag=Criterion&only=${encodeURIComponent('Action og eventyr')}`)).toEqual(['Seven Samurai'])
		expect(await titles('tag=Criterion&only=Komedie')).toEqual([])
		expect(await titles(`tag=Criterion&only=${encodeURIComponent('Action og eventyr,Western')}&hide=Drama`)).toEqual(['Stagecoach'])
		expect(await titles(`tag=Criterion&only=${encodeURIComponent('Action og eventyr,Drama,Western')}`)).toEqual(['Seven Samurai', 'Stagecoach'])
		expect(await titles('tag=Criterion&only=Western,Skrekk')).toEqual(['Stagecoach'])
		expect(await titles('tag=Ukjent')).toEqual([])
		expect((await api('/api/search?kinds=movie&tag=Criterion', { cookie: daniel })).data.total).toBe(2) // punkt 312
	})

	it('søk innenfor sjanger: populære fra discover uten tekst, ellers bare treff i sjangeren (punkt 292)', async () => {
		const real = globalThis.fetch
		const asked: string[] = []
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } })
			if (url.pathname.startsWith('/3/discover/')) {
				asked.push(`${url.pathname}:${url.searchParams.get('with_genres')}:${url.searchParams.get('page')}`)
				return json({ page: 1, total_pages: 1, total_results: url.pathname.endsWith('/tv') ? 87 : 1, results: [{ id: 31, title: 'Unforgiven', release_date: '1992-08-07', genre_ids: [37], popularity: 50 }] })
			}
			if (url.pathname === '/3/search/movie')
				return json({ page: 1, total_pages: 1, results: [
					{ id: 32, title: 'True Grit', release_date: '2010-12-22', genre_ids: [37, 18] },
					{ id: 33, title: 'True Romance', release_date: '1993-09-10', genre_ids: [80] },
				] })
			return json({})
		})
		let r = await api('/api/search?kinds=movie,tv&genre=Western', { cookie: daniel })
		expect(r.data.results.map((h: any) => `${h.media_type}:${h.id}`).sort()).toEqual(['movie:31', 'tv:31'])
		expect(asked.sort()).toEqual(['/3/discover/movie:37:1', '/3/discover/tv:37:1'])
		expect(r.data.total).toBe(88) // antall over listen (punkt 340): TV-serier + filmer i sjangeren
		r = await api('/api/search?kinds=movie&genre=Western&q=true', { cookie: daniel })
		expect(r.data.results.map((h: any) => h.title)).toEqual(['True Grit'])
		expect(r.data.total).toBeUndefined() // tekst + sjanger: antallet er ukjent, klienten viser «Viser …»
		expect(r.data.next).toBe(2)
	})

	it('flere sjangre og «Ikke vis» i Søk (punkt 322)', async () => {
		const real = globalThis.fetch
		const asked: string[] = []
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } })
			if (url.pathname.startsWith('/3/discover/')) {
				asked.push(`${url.pathname}:${url.searchParams.get('with_genres')}:${url.searchParams.get('without_genres')}`)
				return json({ page: 1, total_pages: 1, results: [{ id: 41, title: 'Die Hard', release_date: '1988-07-15', genre_ids: [28, 53], popularity: 50 }] })
			}
			if (url.pathname === '/3/search/movie')
				return json({ page: 1, total_pages: 1, results: [
					{ id: 42, title: 'Hard Target', release_date: '1993-08-20', genre_ids: [28, 53] },
					{ id: 43, title: 'Hard Boiled Kids', release_date: '2001-01-01', genre_ids: [28, 16] },
					{ id: 44, title: 'Hardly Romance', release_date: '2002-01-01', genre_ids: [10749] },
				] })
			return json({})
		})
		// Uten tekst: populære hos TMDB med og uten sjangrene; TV får sine egne id-er, og Kids (bare TV) ignoreres for film
		await api('/api/search?kinds=movie,tv&genre=Action&no_genre=Animation,Kids', { cookie: daniel })
		expect(asked.sort()).toEqual(['/3/discover/movie:28:16', '/3/discover/tv:10759:16,10762'])
		const titles = async (qs: string) => (await api('/api/search?kinds=movie&q=hard&' + qs, { cookie: daniel })).data.results.map((h: any) => h.title)
		expect(await titles('no_genre=Animation')).toEqual(['Hard Target', 'Hardly Romance'])
		expect(await titles('genre=Action&no_genre=Animation')).toEqual(['Hard Target'])
		expect(await titles('genre=Action,Thriller')).toEqual(['Hard Target'])
		expect(await titles('genre=Action,Ukjent')).toEqual(['Hard Target', 'Hard Boiled Kids'])
	})

	it('én sjangerliste i Søk: treff med minst én avkrysset sjanger (punkt 322/331)', async () => {
		const real = globalThis.fetch
		const asked: string[] = []
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } })
			if (url.pathname.startsWith('/3/discover/')) {
				asked.push(`${url.pathname}:${url.searchParams.get('with_genres')}:${url.searchParams.get('without_genres')}`)
				return json({ page: 1, total_pages: 1, results: [{ id: 51, title: 'Ren action', release_date: '1990-01-01', genre_ids: [28], popularity: 9 }, { id: 52, title: 'Ingen sjanger', release_date: '1990-01-01', genre_ids: [], popularity: 8 }] })
			}
			if (url.pathname === '/3/search/movie')
				return json({ page: 1, total_pages: 1, results: [
					{ id: 53, title: 'Hard Target', release_date: '1993-08-20', genre_ids: [28, 53] },
					{ id: 54, title: 'Hard Kids', release_date: '2001-01-01', genre_ids: [28, 16] },
				] })
			return json({})
		})
		// De felles sjangrene (punkt 327): minst én av gruppenes id-er (with_genres med |)
		const only = encodeURIComponent('Action og eventyr,Krim og thriller')
		const r = await api(`/api/search?kinds=movie&only=${only}`, { cookie: daniel })
		expect([...new Set(r.data.results.map((h: any) => h.id))]).toEqual([51])
		const [movie] = asked
		expect(movie.startsWith('/3/discover/movie:28|12|80|53|9648:')).toBe(true)
		// Minst én (punkt 331): ingen without_genres
		expect(movie.split(':')[2]).toBe('null')
		const titles = async (qs: string) => (await api('/api/search?kinds=movie&q=hard&' + qs, { cookie: daniel })).data.results.map((h: any) => h.title)
		expect(await titles(`only=${only}`)).toEqual(['Hard Target', 'Hard Kids'])
		expect(await titles('only=Animasjon')).toEqual(['Hard Kids'])
		expect(await titles('only=Komedie')).toEqual([])
		// «Skjul titler med» (punkt 332)
		expect(await titles(`only=${only}&hide=Animasjon`)).toEqual(['Hard Target'])
		expect(await titles('hide=Animasjon')).toEqual(['Hard Target'])
		asked.length = 0
		await api(`/api/search?kinds=movie&only=${encodeURIComponent('Action og eventyr')}&hide=${encodeURIComponent('Animasjon,Barn og familie')}`, { cookie: daniel })
		expect(asked[0]).toBe('/3/discover/movie:28|12:16,10751')
	})

	it('personsiden tar med alle filmene, også eldre regi når personen har mange skuespillerroller (punkt 489 og 492)', async () => {
		const real = globalThis.fetch
		const json = (d: unknown) => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } })
		// 250 nye dokumentarer «som seg selv» og 30 regifilmer fra 1971–2000
		const cast = Array.from({ length: 250 }, (_, i) => ({ id: 900000 + i, title: `Dok ${i}`, release_date: '2015-01-01', character: 'Self' }))
		const crew = Array.from({ length: 30 }, (_, i) => ({ id: 910000 + i, title: `Regi ${i}`, release_date: `${1971 + i}-05-01`, job: 'Director', department: 'Directing' }))
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			if (url.pathname === '/3/person/488/movie_credits') return json({ cast, crew })
			if (url.pathname === '/3/person/488') return json({ id: 488, name: 'Steven Spielberg' })
			return json({})
		})
		// Sett (punkt 492): avkrysset eller gitt karakter
		await DB.prepare(`INSERT INTO seen_films (tmdb_id, media_type, title, username) VALUES (910000, 'movie', 'Regi 0', 'Daniel'), (910001, 'movie', 'Regi 1', 'Daniel')`).run()
		await DB.prepare(`INSERT INTO ratings (tmdb_id, media_type, title, username, rating) VALUES (910001, 'movie', 'Regi 1', 'Roy', 8)`).run()
		const r = await api('/api/director?role=all&hint=director&id=488&name=Steven%20Spielberg', { cookie: daniel })
		expect(r.status).toBe(200)
		expect(r.data.films).toHaveLength(280)
		const regi = r.data.films.filter((f: any) => f.roles.includes('director'))
		expect(regi).toHaveLength(30)
		expect(regi.map((f: any) => f.year)).toContain('1971')
		const seen = (id: number) => r.data.films.find((f: any) => f.id === id).seen_by.sort()
		expect(seen(910000)).toEqual(['Daniel'])
		expect(seen(910001)).toEqual(['Daniel', 'Roy'])
		expect(seen(900000)).toEqual([])
		expect(r.data.seen_users).toEqual(expect.arrayContaining(['Daniel', 'Roy'])) // alle som har registrert noe (punkt 496)
	})

	it('personsiden tar med TV-serier, men ikke talkshow eller «som seg selv» (punkt 495)', async () => {
		const real = globalThis.fetch
		const json = (d: unknown) => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } })
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			if (url.pathname === '/3/person/25136/movie_credits') return json({ cast: [{ id: 920001, title: 'The Hobbit', release_date: '2012-12-12', character: 'Balin' }], crew: [] })
			if (url.pathname === '/3/person/25136/tv_credits')
				return json({
					cast: [
						{ id: 13210, name: 'Messiah', first_air_date: '2001-05-27', character: 'DCI Red Metcalfe', genre_ids: [80, 18] },
						{ id: 13299, name: 'Graham Norton', first_air_date: '2007-02-22', character: 'Self', genre_ids: [10767] },
						{ id: 13298, name: 'Dokumentar', first_air_date: '2010-01-01', character: 'Himself', genre_ids: [99] },
					],
					crew: [],
				})
			if (url.pathname === '/3/person/25136') return json({ id: 25136, name: 'Ken Stott' })
			return json({})
		})
		await DB.prepare(`INSERT INTO seen_films (tmdb_id, media_type, title, username) VALUES (13210, 'tv', 'Messiah', 'Daniel')`).run()
		const r = await api('/api/director?role=all&hint=actor&id=25136&name=Ken%20Stott', { cookie: daniel })
		expect(r.status).toBe(200)
		expect(r.data.films.map((f: any) => f.id)).toEqual([920001])
		expect(r.data.tv).toHaveLength(1)
		expect(r.data.tv[0]).toMatchObject({ id: 13210, media_type: 'tv', title: 'Messiah', year: '2001', roles: ['actor'], seen_by: ['Daniel'] })
	})

	it('serier i bibliotekene sjekkes mot seriens medvirkende når personens TV-liste mangler dem (punkt 498)', async () => {
		const real = globalThis.fetch
		const json = (d: unknown) => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } })
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Messiah', 2001, 'DVD', 'Odd Harald', 13210, 'tv'), ('Annen serie', 2005, 'DVD', 'Odd Harald', 13220, 'tv')`).run()
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			if (url.pathname === '/3/person/25137/movie_credits') return json({ cast: [], crew: [] })
			if (url.pathname === '/3/person/25137/tv_credits') return json({ cast: [], crew: [] })
			if (url.pathname === '/3/person/25137') return json({ id: 25137, name: 'Ken Stott' })
			// Samme navn, men en annen person-id hos TMDB
			if (url.pathname === '/3/tv/13210/aggregate_credits') return json({ cast: [{ id: 99999, name: 'Ken Stott', roles: [{ character: 'DCI Red Metcalfe' }] }], crew: [] })
			if (url.pathname === '/3/tv/13220/aggregate_credits') return json({ cast: [{ id: 5, name: 'Noen andre' }], crew: [] })
			if (url.pathname === '/3/tv/13210') return json({ id: 13210, name: 'Messiah', original_name: 'Messiah', original_language: 'en', first_air_date: '2001-05-27', poster_path: '/m.jpg' })
			return json({})
		})
		const r = await api('/api/director?role=all&hint=actor&id=25137&name=Ken%20Stott', { cookie: daniel })
		expect(r.status).toBe(200)
		expect(r.data.tv.map((t: any) => t.id)).toEqual([13210])
		expect(r.data.tv[0]).toMatchObject({ title: 'Messiah', year: '2001', roles: ['actor'], poster_path: '/m.jpg' })
		expect(r.data.tv[0].library_formats).toContain('Odd Harald')
	})
})
