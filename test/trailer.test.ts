// Trailer i filmvinduet (punkt 260): beste YouTube-video fra TMDB, med originalspråket som reserve.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { pickTrailer } from '../src/felles/tmdb'
import { api, lagSkjema, loggInn } from './hjelp'

let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
})
afterEach(() => vi.restoreAllMocks())

describe('pickTrailer', () => {
	it('velger offisiell engelsk trailer før teaser, uoffisiell og andre nettsteder', () => {
		const t = pickTrailer([
			{ site: 'Vimeo', key: 'vimeo12345', type: 'Trailer', official: true, iso_639_1: 'en' },
			{ site: 'YouTube', key: 'teaser12345', type: 'Teaser', official: true, iso_639_1: 'en' },
			{ site: 'YouTube', key: 'fanmade1234', type: 'Trailer', official: false, iso_639_1: 'en' },
			{ site: 'YouTube', key: 'nyutgave123', type: 'Trailer', official: true, iso_639_1: 'en', published_at: '2020-01-01' },
			{ site: 'YouTube', key: 'original123', type: 'Trailer', official: true, iso_639_1: 'en', published_at: '1999-01-01', name: 'Official Trailer' },
			{ site: 'YouTube', key: 'clip1234567', type: 'Clip', official: true, iso_639_1: 'en' },
		])
		expect(t).toEqual({ key: 'original123', name: 'Official Trailer', lang: 'en' })
	})
	it('gir null uten trailer eller teaser, og avviser rare nøkler', () => {
		expect(pickTrailer([{ site: 'YouTube', key: 'clip1234567', type: 'Clip' }])).toBeNull()
		expect(pickTrailer([{ site: 'YouTube', key: '"><script>', type: 'Trailer' }])).toBeNull()
		expect(pickTrailer(undefined as any)).toBeNull()
	})
})

describe('GET /api/:type/:id/trailer', () => {
	it('prøver originalspråket når det ikke finnes engelsk eller norsk trailer', async () => {
		const real = globalThis.fetch
		const kall: string[] = []
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			kall.push(url.pathname + '?' + (url.searchParams.get('include_video_language') ?? ''))
			const lang = url.searchParams.get('include_video_language')
			const body = url.pathname.endsWith('/videos')
				? { results: lang === 'ja' ? [{ site: 'YouTube', key: 'japansk1234', type: 'Trailer', official: true, iso_639_1: 'ja', name: '予告編' }] : [] }
				: { id: 30, original_language: 'ja' }
			return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
		})
		const r = await api('/api/movie/30/trailer', { cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.trailer).toEqual({ key: 'japansk1234', name: '予告編', lang: 'ja' })
		expect(kall).toEqual(['/3/movie/30/videos?en,no,nb,null', '/3/movie/30?', '/3/movie/30/videos?ja'])
	})
	it('gir trailer: null når TMDB ikke har noen', async () => {
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			const body = url.pathname.endsWith('/videos') ? { results: [] } : { id: 31, original_language: 'en' }
			return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
		})
		const r = await api('/api/tv/31/trailer', { cookie: roy })
		expect(r.data.trailer).toBeNull()
	})
})
