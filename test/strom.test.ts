// Strømmekatalog «Stream» (punkt 222): rekkefølgen på tjenestene, parametrene til TMDB discover og merkene Sett / Vil se
import { beforeAll, describe, expect, it } from 'vitest'
import { discoverParams, sortProviders } from '../src/felles/strom'
import { api, lagSkjema, loggInn } from './hjelp'

let daniel = ''
beforeAll(async () => {
	await lagSkjema()
	daniel = await loggInn('Daniel')
})

describe('Stream', () => {
	it('hovedtjenestene kommer først, varianter med reklame regnes ikke med', () => {
		const p = sortProviders([
			{ provider_id: 1, provider_name: 'Rakuten TV', display_priorities: { NO: 3 } },
			{ provider_id: 2, provider_name: 'Netflix Standard with Ads', display_priorities: { NO: 1 } },
			{ provider_id: 3, provider_name: 'NRK TV', display_priorities: { NO: 9 } },
			{ provider_id: 4, provider_name: 'Netflix', display_priorities: { NO: 2 } },
			{ provider_id: 5, provider_name: 'Filmoteket', display_priorities: { NO: 50 } },
		])
		expect(p.map((x) => x.id)).toEqual([4, 3, 5, 2, 1])
		expect(p.filter((x) => x.main).map((x) => x.name)).toEqual(['Netflix', 'NRK TV', 'Filmoteket'])
	})

	it('discover får region, tjeneste, abonnement og filtre', () => {
		expect(discoverParams({}, '2026-12-13')).toBeNull()
		const p = discoverParams({ provider: '8', page: '3', sort: 'rating', genre: '18', lang: 'ja' }, '2026-12-13')!
		expect(p).toMatchObject({ watch_region: 'NO', with_watch_providers: '8', with_watch_monetization_types: 'flatrate|free|ads', page: '3', sort_by: 'vote_average.desc', with_genres: '18', with_original_language: 'ja' })
		const n = discoverParams({ provider: '8', page: '9999', sort: 'new', genre: '1', lang: 'xx' }, '2026-12-13')!
		expect(n.page).toBe('500')
		expect(n['primary_release_date.lte']).toBe('2026-12-13')
		expect(n.with_genres).toBeUndefined()
		expect(n.with_original_language).toBeUndefined()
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
})
