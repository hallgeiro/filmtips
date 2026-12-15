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
})
