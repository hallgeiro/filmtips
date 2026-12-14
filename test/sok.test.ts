// Søk mot TMDB (punkt 242): apostrof fra mobiltastaturet, 40 treff per side og «Vis flere treff»
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { plainQuery } from '../src/felles/tmdb'
import { api, lagSkjema, loggInn } from './hjelp'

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
	it('personsøket sender også vanlig apostrof til TMDB (punkt 246)', async () => {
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
})
