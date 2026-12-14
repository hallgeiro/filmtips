// IMDb-import (punkt 234): oppslagskallet svarer i samme form som Letterboxd-importen. TMDB er ikke tilgjengelig i testene,
// så her sjekkes bare at kallet krever liste, tåler rader uten treff, og hopper over episoder uten IMDb-treff.
import { beforeAll, describe, expect, it } from 'vitest'
import { api, lagSkjema, loggInn } from './hjelp'

let cookie = ''
beforeAll(async () => {
	await lagSkjema()
	cookie = await loggInn('Daniel')
})

describe('IMDb-import', () => {
	it('krever en liste med filmer', async () => {
		expect((await api('/api/import/imdb/match', { body: { foo: 1 }, cookie })).status).toBe(400)
	})

	it('gir ett svar per rad, også når ingenting blir funnet', async () => {
		const items = [
			{ name: 'Finnes ikke', year: 1999, imdb: 'tt0000001' },
			{ name: '', year: 0, imdb: 'ikke-en-kode' },
			{ name: 'En episode', year: 2001, imdb: 'tt0000002', episode: true },
		]
		const r = await api('/api/import/imdb/match', { body: { items }, cookie })
		expect(r.status).toBe(200)
		expect(r.data.results).toHaveLength(3)
		for (const x of r.data.results) expect(x.match).toBe('none')
	})

	it('tar høyst 8 rader per kall', async () => {
		const items = Array.from({ length: 12 }, (_, i) => ({ name: '', imdb: `tt00000${10 + i}` }))
		const r = await api('/api/import/imdb/match', { body: { items }, cookie })
		expect(r.data.results).toHaveLength(8)
	})
})
