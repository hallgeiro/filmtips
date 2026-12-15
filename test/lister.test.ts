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
