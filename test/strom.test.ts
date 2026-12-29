// Strømmekatalog «Stream» (punkt 222): rekkefølgen på tjenestene, parametrene til TMDB discover og merkene Sett / Vil se
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { catalogRow, sortProviders, streamQuery, syncParams, titleWords } from '../src/felles/strom'
import { nightlyStream } from '../src/felles/strom-henting'
import { env } from 'cloudflare:test'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let daniel = ''
beforeAll(async () => {
	await lagSkjema()
	daniel = await loggInn('Daniel')
})

describe('Stream', () => {
	it('de 12 mest populære kommer først, varianter med reklame regnes ikke med (punkt 276)', () => {
		const p = sortProviders([
			{ provider_id: 1, provider_name: 'Rakuten TV', display_priorities: { NO: 3 } },
			{ provider_id: 2, provider_name: 'Netflix Standard with Ads', display_priorities: { NO: 1 } },
			{ provider_id: 3, provider_name: 'NRK TV', display_priorities: { NO: 9 } },
			{ provider_id: 4, provider_name: 'Netflix', display_priorities: { NO: 2 } },
			{ provider_id: 5, provider_name: 'Filmoteket', display_priorities: { NO: 50 } },
		])
		// Kjente tjenester etter rekkefølgen i Norge, så de andre; varianten er ikke blant de 10
		expect(p.map((x) => x.id)).toEqual([4, 3, 5, 1, 2])
		expect(p.filter((x) => x.top).map((x) => x.name)).toEqual(['Netflix', 'NRK TV', 'Filmoteket', 'Rakuten TV'])
		// Med mange tjenester er bare 12 merket; resten kommer etter, sortert på navn (punkt 278)
		const many = sortProviders(Array.from({ length: 15 }, (_, i) => ({ provider_id: 100 + i, provider_name: `Tjeneste ${String.fromCharCode(79 - i)}`, display_priorities: { NO: i + 1 } })))
		expect(many.filter((x) => x.top)).toHaveLength(12)
		expect(many.slice(0, 2).map((x) => x.id)).toEqual([100, 101])
		expect(many.slice(12).map((x) => x.name)).toEqual(['Tjeneste A', 'Tjeneste B', 'Tjeneste C'])
		// MUBI og YouTube Premium regnes som kjente tjenester og går foran ukjente med bedre plass i Norge
		const yt = sortProviders([...Array.from({ length: 12 }, (_, i) => ({ provider_id: 200 + i, provider_name: `Ukjent ${i}`, display_priorities: { NO: i + 1 } })), { provider_id: 9, provider_name: 'YouTube Premium', display_priorities: { NO: 80 } }, { provider_id: 10, provider_name: 'MUBI', display_priorities: { NO: 90 } }])
		expect(yt.slice(0, 2).map((x) => x.name)).toEqual(['YouTube Premium', 'MUBI'])
	})

	it('søkeordene i tittelsøket (punkt 276)', () => {
		expect(titleWords('  the  Godfather the ')).toEqual([['%the%', '%THE%', '%The%'], ['%godfather%', '%GODFATHER%', '%Godfather%']])
		expect(titleWords('schindler’s 100%_')[0][0]).toBe("%schindler's%")
		expect(titleWords('schindler’s 100%_')[1]).toEqual(['%100\\%\\_%'])
		expect(titleWords('')).toEqual([])
		expect(titleWords('a b c d e f g h')).toHaveLength(6)
	})

	it('discover får region, tjeneste, abonnement og side', () => {
		expect(syncParams(8, 3)).toMatchObject({ watch_region: 'NO', with_watch_providers: '8', with_watch_monetization_types: 'flatrate|free|ads', page: '3', sort_by: 'popularity.desc' })
		expect(syncParams(8, 9999).page).toBe('500')
	})

	it('treff fra discover blir rader i katalogen', () => {
		expect(catalogRow({ id: 5, title: 'The Hunt', original_title: 'Jagten', original_language: 'da', release_date: '2012-05-20', genre_ids: [18, 'x'], poster_path: '/a.jpg', popularity: 3.5, vote_average: 7.9, vote_count: 900 })).toEqual({
			media_type: 'movie', tmdb_id: 5, title: 'Jagten', original_title: 'Jagten', year: 2012, release_date: '2012-05-20', poster_path: '/a.jpg', genre_ids: '|18|', lang: 'da', popularity: 3.5, vote_average: 7.9, vote_count: 900,
		})
		expect(catalogRow({ id: 6, title: 'X', release_date: '', poster_path: 'javascript:1' })).toMatchObject({ year: null, release_date: null, poster_path: null, genre_ids: null })
		expect(catalogRow({ id: 'x', title: 'Y' })).toBeNull()
		expect(catalogRow({ id: 7, name: 'Borgen', original_name: 'Borgen', original_language: 'da', first_air_date: '2010-09-26', genre_ids: [18] }, 'tv')).toMatchObject({ media_type: 'tv', tmdb_id: 7, title: 'Borgen', year: 2010, release_date: '2010-09-26' })
	})

	it('valgene leses fra adressen', () => {
		expect(streamQuery({})).toBeNull()
		// Kantonesisk («cn») og mandarin («zh») er ett språk (punkt 587)
		expect(streamQuery({ providers: '8', lang: 'cn' })?.lang).toBe('zh')
		expect(streamQuery({ providers: '8,8,1857,x', sort: 'title', genre: '18', lang: 'ja', hide_seen: '1', offset: '60' })).toEqual({ providers: [8, 1857], kinds: ['movie'], genres: [18], without: [], only: [], hide: [], lang: 'ja', sort: 'title', hideSeen: true, person: null, title: [], offset: 60 })
		expect(streamQuery({ provider: '8', sort: 'tull', genre: '1', lang: 'xx' })).toMatchObject({ providers: [8], kinds: ['movie'], genres: [], lang: null, sort: 'popular', hideSeen: false, offset: 0 })
		// TV-serier (punkt 243): egne sjangre, film-sjanger 28 finnes ikke for TV
		expect(streamQuery({ providers: '8', kinds: 'tv', genre: '10765', person: '190' })).toMatchObject({ kinds: ['tv'], genres: [10765], person: 190 })
		expect(streamQuery({ providers: '8', kinds: 'tv', genre: '28' })).toMatchObject({ genres: [] })
		expect(streamQuery({ providers: '8', kinds: 'tv,movie,x', genre: '28' })).toMatchObject({ kinds: ['movie', 'tv'], genres: [28] })
		// Sjangre med og uten (punkt 301): flere av hver, ukjente og doble droppes, og en sjanger kan ikke være både med og uten
		expect(streamQuery({ providers: '8', kinds: 'tv', genre: '10759,10759,x', no_genre: '10762,16,10759,28' })).toMatchObject({ genres: [10759], without: [10762, 16] })
	})

	it('uten tjeneste gir 400', async () => {
		expect((await api('/api/stream', { cookie: daniel })).status).toBe(400)
	})

	it('merkene viser sett, karakter og Vil se for den innloggede', async () => {
		const film = (id: number) => ({ tmdb_id: id, media_type: 'movie', title: `Film ${id}`, year: '2000', username: 'Daniel' })
		await api('/api/ratings', { body: { ...film(11), rating: 8 }, cookie: daniel })
		await api('/api/watchlist', { body: { ...film(12), want: true }, cookie: daniel })
		const r = await api('/api/stream/marks?ids=11,12,13,x', { cookie: daniel })
		expect(r.data.results).toEqual([
			{ id: 11, seen: true, want: false, my_rating: 8 },
			{ id: 12, seen: false, want: true, my_rating: null },
			{ id: 13, seen: false, want: false, my_rating: null },
		])
	})

	describe('lagret katalog (punkt 229)', () => {
		beforeAll(async () => {
			const now = new Date().toISOString()
			const ins = DB.prepare(`INSERT INTO stream_titles (provider_id, tmdb_id, title, year, release_date, genre_ids, lang, popularity, vote_average, vote_count, run_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'r')`)
			const rows: any[] = []
			// 70 filmer på tjeneste 8; film 1001–1003 også på 1857, film 2001 bare på 1857
			for (let i = 1; i <= 70; i++) rows.push(ins.bind(8, 1000 + i, `Film ${String(i).padStart(2, '0')}`, 1950 + i, `${1950 + i}-01-01`, i % 2 ? '|18|' : '|35|', i <= 5 ? 'ja' : 'en', i, 6, 300))
			for (let i = 1; i <= 3; i++) rows.push(ins.bind(1857, 1000 + i, `Film ${String(i).padStart(2, '0')}`, 1950 + i, `${1950 + i}-01-01`, i % 2 ? '|18|' : '|35|', 'ja', i, 6, 300))
			rows.push(ins.bind(1857, 2001, 'Ærlig talt', 2020, '2020-01-01', '|18|', 'no', 500, 8, 50))
			rows.push(DB.prepare(`INSERT INTO stream_progress (provider_id, run_id, next_page, total_pages, total_results, started_at, finished_at) VALUES (8, 'r', 5, 4, 70, ?1, ?1)`).bind(now))
			// Daniel har sett 62 av filmene (nr. 9–70) og gitt karakter til nr. 1
			for (let i = 9; i <= 70; i++) rows.push(DB.prepare(`INSERT INTO seen_films (tmdb_id, media_type, title, username) VALUES (?, 'movie', 'x', 'Daniel')`).bind(1000 + i))
			rows.push(DB.prepare(`INSERT INTO ratings (tmdb_id, media_type, title, username, rating) VALUES (1001, 'movie', 'x', 'Daniel', 7)`))
			await DB.batch(rows)
		})

		it('«Skjul sette» gjelder hele katalogen, ikke bare de første', async () => {
			const r = await api('/api/stream?providers=8&hide_seen=1', { cookie: daniel })
			expect(r.status).toBe(200)
			expect(r.data).toMatchObject({ all: 70, seen: 63, total: 7, more: false })
			expect(r.data.results.map((m: any) => m.id)).toEqual([1008, 1007, 1006, 1005, 1004, 1003, 1002])
			expect(r.data.catalog).toEqual([expect.objectContaining({ provider: 8, state: 'ready' })])
		})

		it('hele katalogen sorteres og blas 60 om gangen', async () => {
			const a = await api('/api/stream?providers=8&sort=old', { cookie: daniel })
			expect(a.data.results).toHaveLength(60)
			expect(a.data.results[0]).toMatchObject({ id: 1001, year: '1951', seen: true, my_rating: 7 })
			expect(a.data.more).toBe(true)
			const b = await api('/api/stream?providers=8&sort=old&offset=60', { cookie: daniel })
			expect(b.data.results.map((m: any) => m.id)).toEqual([1061, 1062, 1063, 1064, 1065, 1066, 1067, 1068, 1069, 1070])
			expect(b.data.more).toBe(false)
			const t = await api('/api/stream?providers=8,1857&sort=title&genre=18&lang=ja', { cookie: daniel })
			expect(t.data.results.map((m: any) => [m.id, m.providers.sort((x: number, y: number) => x - y)])).toEqual([[1001, [8, 1857]], [1003, [8, 1857]], [1005, [8]]])
		})

		it('sjangre kan velges bort (punkt 301)', async () => {
			// Japanske filmer på 8 og 1857: 1001, 1003, 1005 er drama, 1002, 1004 komedie
			const ids = async (q: string) => (await api(`/api/stream?providers=8,1857&sort=old&lang=ja&${q}`, { cookie: daniel })).data.results.map((m: any) => m.id)
			expect(await ids('no_genre=18')).toEqual([1002, 1004])
			expect(await ids('no_genre=18,35')).toEqual([])
			expect(await ids('genre=35&no_genre=18')).toEqual([1002, 1004])
			expect(await ids('genre=18,35')).toEqual([])
		})

		it('én sjangerliste: titler med minst én avkrysset sjanger (punkt 322/331)', async () => {
			await DB.batch([
				DB.prepare(`INSERT INTO stream_titles (provider_id, tmdb_id, title, year, release_date, genre_ids, lang, popularity, vote_average, vote_count, run_id) VALUES (9, 3001, 'Drama og komedie', 1990, '1990-01-01', '|18|35|', 'fi', 1, 6, 300, 'r')`),
				DB.prepare(`INSERT INTO stream_titles (provider_id, tmdb_id, title, year, release_date, genre_ids, lang, popularity, vote_average, vote_count, run_id) VALUES (9, 3002, 'Uten sjanger', 1991, '1991-01-01', NULL, 'fi', 1, 6, 300, 'r')`),
			])
			const ids = async (q: string) => (await api(`/api/stream?providers=9&sort=old&lang=fi&${q}`, { cookie: daniel })).data.results.map((m: any) => m.id)
			expect(await ids('')).toEqual([3001, 3002])
			// De felles sjangrene (punkt 327) som verdier
			// Minst én (punkt 331): Drama alene gir dramakomedien (som The Abandons med bare Western)
			expect(await ids('only=Drama')).toEqual([3001])
			expect(await ids('only=Drama,Komedie')).toEqual([3001])
			expect(await ids('only=Western')).toEqual([])
			// Sjangre rettet i filmvinduet går foran katalogen
			await DB.prepare(`INSERT INTO genre_edits (media_type, tmdb_id, genres, edited_by) VALUES ('movie', 3002, 'Drama | Police', 'Roy'), ('movie', 3001, 'Comedy', 'Roy')`).run()
			expect(await ids('only=Drama')).toEqual([3002])
			expect(await ids('only=Drama,Krim og thriller')).toEqual([3002])
			expect(await ids('only=Komedie')).toEqual([3001])
			expect(await ids('only=Komedie,Krim og thriller')).toEqual([3001, 3002])
			// «Skjul titler med» (punkt 332): rettede sjangre går foran, titler uten sjanger skjules ikke
			expect(await ids('hide=Komedie')).toEqual([3002])
			expect(await ids('only=Komedie,Krim og thriller&hide=Drama')).toEqual([3001])
			await DB.prepare(`DELETE FROM genre_edits`).run()
			expect(await ids('hide=Komedie')).toEqual([3002])
			expect(await ids('only=Drama&hide=Komedie')).toEqual([])
			expect(await ids('only=Drama&hide=Western')).toEqual([3001])
			expect(streamQuery({ providers: '8', kinds: 'tv', only: 'skrekk,Barn og familie,xx,Thriller' })).toMatchObject({ only: ['Skrekk', 'Barn og familie', 'Krim og thriller'] })
		})

		it('flere tjenester samtidig: hver film én gang, med tjenestene den ligger på', async () => {
			const r = await api('/api/stream?providers=8,1857&sort=popular', { cookie: daniel })
			expect(r.data.all).toBe(71)
			expect(r.data.results[0]).toMatchObject({ id: 2001, title: 'Ærlig talt', providers: [1857], genres: 'Drama' })
			expect(r.data.catalog.find((c: any) => c.provider === 1857).state).toBe('missing')
		})

		it('søk på tittel: hvert ord må finnes i tittelen, store og små bokstaver likt (punkt 276)', async () => {
			const r = await api(`/api/stream?providers=8,1857&q=${encodeURIComponent('film 0')}&sort=title`, { cookie: daniel })
			// «Film 01»–«Film 09» og «Film 10», «Film 20» … «Film 70»; «Ærlig talt» har ikke «film»
			expect(r.data.all).toBe(16)
			expect(r.data.results.slice(8, 10).map((m: any) => m.id)).toEqual([1009, 1010])
			expect((await api(`/api/stream?providers=1857&q=${encodeURIComponent('ærlig')}`, { cookie: daniel })).data.all).toBe(1)
			expect((await api(`/api/stream?providers=1857&q=TALT`, { cookie: daniel })).data.results.map((m: any) => m.id)).toEqual([2001])
			const s = await api(`/api/stream?providers=8&q=FILM%2007&hide_seen=1`, { cookie: daniel })
			expect(s.data).toMatchObject({ all: 1, seen: 0, total: 1 })
			expect((await api(`/api/stream?providers=8&q=${encodeURIComponent('50%')}`, { cookie: daniel })).data.all).toBe(0)
			expect((await api(`/api/stream?providers=8&q=Film%2070`, { cookie: daniel })).data).toMatchObject({ all: 1, seen: 1 })
		})

		it('TV-serier er et eget valg, og en serie med samme id som en film blandes ikke (punkt 243)', async () => {
			await DB.batch([
				DB.prepare(`INSERT INTO stream_titles (provider_id, media_type, tmdb_id, title, year, release_date, genre_ids, popularity, vote_average, vote_count, run_id) VALUES (8, 'tv', 1001, 'Serie 1001', 2015, '2015-01-01', '|10765|', 900, 8, 500, 'r')`),
				DB.prepare(`INSERT INTO seen_films (tmdb_id, media_type, title, username) VALUES (1001, 'tv', 'x', 'Daniel')`),
			])
			const tv = await api('/api/stream?providers=8&kinds=tv', { cookie: daniel })
			expect(tv.data).toMatchObject({ all: 1, seen: 1 })
			expect(tv.data.results[0]).toMatchObject({ id: 1001, media_type: 'tv', title: 'Serie 1001', genres: 'Sci-Fi & Fantasy', seen: true, my_rating: null })
			expect(tv.data.catalog).toEqual([expect.objectContaining({ provider: 8, kind: 'tv', state: 'missing' })])
			const begge = await api('/api/stream?providers=8&kinds=movie,tv&sort=popular', { cookie: daniel })
			expect(begge.data.all).toBe(71)
			expect(begge.data.results[0]).toMatchObject({ id: 1001, media_type: 'tv' })
			const eldst = await api('/api/stream?providers=8&kinds=movie,tv&sort=old', { cookie: daniel })
			expect(eldst.data.results[0]).toMatchObject({ id: 1001, media_type: 'movie', my_rating: 7 })
			const film = await api('/api/stream?providers=8', { cookie: daniel })
			expect(film.data.all).toBe(70)
			const merker = await api('/api/stream/marks?ids=1001&type=tv', { cookie: daniel })
			expect(merker.data.results).toEqual([{ id: 1001, seen: true, want: false, my_rating: null }])
		})

		it('TV-serier får antall sesonger og episoder, også når de er hentet før uten (punkt 248)', async () => {
			await DB.batch([
				DB.prepare(`INSERT INTO stream_titles (provider_id, media_type, tmdb_id, title, year, popularity, run_id) VALUES (555, 'tv', 5551, 'Ny serie', 2020, 2, 'r'), (555, 'tv', 5552, 'Gammel serie', 2019, 1, 'r')`),
				DB.prepare(`INSERT INTO film_info (media_type, tmdb_id, genres, director, runtime) VALUES ('tv', 5552, 'Drama', 'A B', 45)`),
			])
			const real = globalThis.fetch
			vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
				const url = new URL(typeof input === 'string' ? input : input.url)
				if (url.hostname !== 'api.themoviedb.org') return real(input, init)
				const id = Number(url.pathname.split('/').pop())
				const body = { id, number_of_seasons: id === 5551 ? 1 : 3, number_of_episodes: id === 5551 ? 8 : 24, episode_run_time: [45], created_by: [{ name: 'A B' }], genres: [{ name: 'Drama' }] }
				return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
			})
			const r = await api('/api/stream?providers=555&kinds=tv', { cookie: daniel })
			expect(r.data.results.map((m: any) => [m.id, m.seasons, m.episodes])).toEqual([[5551, 1, 8], [5552, 3, 24]])
			const lagret = await DB.prepare(`SELECT seasons, episodes FROM film_info WHERE media_type = 'tv' AND tmdb_id = 5552`).first()
			expect(lagret).toEqual({ seasons: 3, episodes: 24 })
			vi.restoreAllMocks()
		})

		describe('person (punkt 243)', () => {
			afterEach(() => vi.restoreAllMocks())
			const tmdbSvar = () => {
				const real = globalThis.fetch
				vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
					const url = new URL(typeof input === 'string' ? input : input.url)
					if (url.hostname !== 'api.themoviedb.org') return real(input, init)
					const body = url.pathname.endsWith('/combined_credits')
						? {
								cast: [
									{ id: 1002, media_type: 'movie', character: 'Harry' },
									{ id: 1001, media_type: 'tv', character: 'Bob' },
									{ id: 1004, media_type: 'movie', character: 'Himself' },
								],
								crew: [{ id: 1003, media_type: 'movie', job: 'Director' }, { id: 1005, media_type: 'movie', job: 'Producer' }],
							}
						: { id: 190, name: 'Clint Eastwood' }
					return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
				})
			}

			it('bare personens titler på de valgte tjenestene', async () => {
				tmdbSvar()
				const r = await api('/api/stream?providers=8,1857&kinds=movie,tv&person=190&sort=old', { cookie: daniel })
				expect(r.status).toBe(200)
				expect(r.data.person).toEqual({ name: 'Clint Eastwood' })
				expect(r.data.results.map((m: any) => [m.media_type, m.id])).toEqual([['movie', 1002], ['movie', 1003], ['tv', 1001]])
			})

			it('«Strømmes nå» på personsiden viser tjenestene', async () => {
				tmdbSvar()
				const r = await api('/api/stream/person/190', { cookie: daniel })
				expect(r.data.results.map((m: any) => [m.media_type, m.id, m.providers.sort((a: number, b: number) => a - b)])).toEqual([
					['tv', 1001, [8]],
					['movie', 1003, [8, 1857]],
					['movie', 1002, [8, 1857]],
				])
			})
		})
	})

	describe('henting av katalogen fra TMDB', () => {
		afterEach(() => vi.restoreAllMocks())

		it('henter alle sidene, lagrer filmene og fjerner de som er borte', async () => {
			await DB.prepare(`INSERT INTO stream_titles (provider_id, tmdb_id, title, run_id) VALUES (77, 9999, 'Borte', 'gammel')`).run()
			const real = globalThis.fetch
			const asked: number[] = []
			vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
				const url = new URL(typeof input === 'string' ? input : input.url)
				if (url.hostname !== 'api.themoviedb.org') return real(input, init)
				const page = Number(url.searchParams.get('page'))
				asked.push(page)
				const results = [{ id: 7000 + page * 2, title: `A${page}`, release_date: '2001-01-01' }, { id: 7001 + page * 2, title: `B${page}` }]
				return new Response(JSON.stringify({ page, total_pages: 25, total_results: 50, results }), { headers: { 'content-type': 'application/json' } })
			})
			let r = await api('/api/stream/sync', { body: { provider: 77 }, cookie: daniel })
			expect(r.data).toMatchObject({ done: false, pages: 25, fetched: 21 })
			r = await api('/api/stream/sync', { body: { provider: 77 }, cookie: daniel })
			expect(r.data).toMatchObject({ done: true, pages: 25, fetched: 25 })
			expect(asked.sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1))
			const n = await DB.prepare(`SELECT COUNT(*) AS n, SUM(tmdb_id = 9999) AS gone FROM stream_titles WHERE provider_id = 77`).first<{ n: number; gone: number }>()
			expect(n).toEqual({ n: 50, gone: 0 })
			// Ferdig og ferskt: ingen nye oppslag
			asked.length = 0
			r = await api('/api/stream/sync', { body: { provider: 77 }, cookie: daniel })
			expect(r.data.done).toBe(true)
			expect(asked).toEqual([])
			const s = await api('/api/stream?providers=77', { cookie: daniel })
			expect(s.data.all).toBe(50)
			expect(s.data.catalog[0].state).toBe('ready')
		})

		it('nattjobben fornyer gamle kataloger innenfor budsjettet og fortsetter neste time (punkt 393)', async () => {
			const real = globalThis.fetch
			const asked: string[] = []
			vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
				const url = new URL(typeof input === 'string' ? input : input.url)
				if (url.hostname !== 'api.themoviedb.org') return real(input, init)
				const page = Number(url.searchParams.get('page'))
				const provider = Number(url.searchParams.get('with_watch_providers'))
				asked.push(`${provider}:${page}`)
				const results = [{ id: provider * 1000 + page, title: `T${page}` }]
				return new Response(JSON.stringify({ page, total_pages: provider === 81 ? 30 : 3, total_results: 30, results }), { headers: { 'content-type': 'application/json' } })
			})
			const old = new Date(Date.now() - 30 * 3600 * 1000).toISOString()
			const recent = new Date(Date.now() - 2 * 3600 * 1000).toISOString()
			const progress = `INSERT INTO stream_progress (provider_id, media_type, run_id, next_page, total_pages, total_results, started_at, finished_at) VALUES (?, 'movie', ?, 99, 3, 3, ?, ?)`
			await DB.batch([
				DB.prepare(progress).bind(81, old, old, old), // 30 sider, eldst
				DB.prepare(progress).bind(82, recent, recent, recent), // fersk: røres ikke
				DB.prepare(progress).bind(83, old, old, new Date(Date.now() - 25 * 3600 * 1000).toISOString()),
			])
			const e = env as any
			// Budsjett 25 sider: 81 får første side og én bolk (21 sider), 83 må vente
			let r = await nightlyStream(e, 25)
			expect(r).toEqual({ pages: 21, finished: 0 })
			expect(asked.every((a) => a.startsWith('81:'))).toBe(true)
			// Neste time: 81 blir ferdig (9 sider), deretter 83 (3 sider); 82 er fersk
			asked.length = 0
			r = await nightlyStream(e, 600)
			expect(r).toEqual({ pages: 12, finished: 2 })
			expect(asked.some((a) => a.startsWith('82:'))).toBe(false)
			const done = await DB.prepare(`SELECT provider_id, finished_at > ? AS fresh FROM stream_progress WHERE provider_id IN (81, 82, 83) ORDER BY provider_id`).bind(recent).all()
			expect(done.results).toEqual([{ provider_id: 81, fresh: 1 }, { provider_id: 82, fresh: 0 }, { provider_id: 83, fresh: 1 }])
			// Alt er ferskt: ingenting å gjøre
			asked.length = 0
			expect(await nightlyStream(e, 600)).toEqual({ pages: 0, finished: 0 })
			expect(asked).toEqual([])
		})

		it('nettleseren henter ikke kataloger som er under tre døgn gamle (punkt 393)', async () => {
			const twoDays = new Date(Date.now() - 48 * 3600 * 1000).toISOString()
			await DB.prepare(`INSERT INTO stream_progress (provider_id, media_type, run_id, next_page, total_pages, total_results, started_at, finished_at) VALUES (84, 'movie', ?1, 2, 1, 0, ?1, ?1)`).bind(twoDays).run()
			const spy = vi.spyOn(globalThis, 'fetch')
			const s = await api('/api/stream?providers=84', { cookie: daniel })
			expect(s.data.catalog[0].state).toBe('ready')
			const r = await api('/api/stream/sync', { body: { provider: 84 }, cookie: daniel })
			expect(r.data.done).toBe(true)
			expect(spy.mock.calls.filter((c: any[]) => String(c[0]?.url ?? c[0]).includes('themoviedb'))).toEqual([])
		})
	})
})
