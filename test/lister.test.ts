// Store lister: Letterboxd-import av IMDb Top 250 ble kuttet til 200 (punkt 217)
import { beforeAll, describe, expect, it } from 'vitest'
import { api, lagSkjema, loggInn } from './hjelp'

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
