// «Vil se» med filmer man har sett: blir stående til en ny visning (punkt 172)
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let daniel = ''
beforeAll(async () => {
	await lagSkjema()
	daniel = await loggInn('Daniel')
})

const film = (id: number) => ({ tmdb_id: id, media_type: 'movie', title: `Film ${id}`, year: '2000', username: 'Daniel' })
const paListen = async (id: number) => {
	const r = await api('/api/watchlist/Daniel', { cookie: daniel })
	return (r.data.results as any[]).some((m) => m.tmdb_id === id)
}
const vilSe = (id: number) => api('/api/watchlist', { body: { ...film(id), want: true }, cookie: daniel })

describe('Vil se og sette filmer', () => {
	it('en film som ikke er sett, fjernes når den merkes som sett', async () => {
		await vilSe(101)
		expect(await paListen(101)).toBe(true)
		expect((await api('/api/seen', { body: { ...film(101), seen: true }, cookie: daniel })).status).toBe(200)
		expect(await paListen(101)).toBe(false)
	})

	it('en sett film kan legges på Vil se, og blir stående ved ny karakter', async () => {
		await api('/api/ratings', { body: { ...film(102), rating: 7 }, cookie: daniel })
		expect((await vilSe(102)).status).toBe(200)
		expect(await paListen(102)).toBe(true)
		await api('/api/ratings', { body: { ...film(102), rating: 8.5 }, cookie: daniel })
		await api('/api/seen', { body: { ...film(102), seen: true }, cookie: daniel })
		expect(await paListen(102)).toBe(true)
	})

	it('en ny visning fjerner en sett film fra Vil se', async () => {
		await api('/api/seen', { body: { ...film(103), seen: true }, cookie: daniel })
		await vilSe(103)
		expect(await paListen(103)).toBe(true)
		expect((await api('/api/viewings', { body: film(103), cookie: daniel })).status).toBe(201)
		expect(await paListen(103)).toBe(false)
	})

	it('Letterboxd-import: bare visninger etter at filmen kom på listen fjerner den', async () => {
		await api('/api/seen', { body: { ...film(104), seen: true }, cookie: daniel })
		await api('/api/seen', { body: { ...film(105), seen: true }, cookie: daniel })
		await vilSe(104)
		await vilSe(105)
		await DB.prepare(`UPDATE watchlist SET added_at = '2026-06-01 12:00:00' WHERE username = 'Daniel' AND tmdb_id IN (104, 105)`).run()
		const r = await api('/api/import/letterboxd/seen', {
			body: { username: 'Daniel', items: [{ ...film(104), dates: ['2025-03-01'] }, { ...film(105), dates: ['2026-07-01'] }] },
			cookie: daniel,
		})
		expect(r.status).toBe(200)
		expect(await paListen(104)).toBe(true) // gammel visning: blir stående
		expect(await paListen(105)).toBe(false) // visning etter at den kom på listen
	})

	it('watchlist-import tar med filmer man har sett', async () => {
		await api('/api/seen', { body: { ...film(106), seen: true }, cookie: daniel })
		const r = await api('/api/import/letterboxd/watchlist', { body: { username: 'Daniel', items: [film(106)] }, cookie: daniel })
		expect(r.data.added).toBe(1)
		expect(await paListen(106)).toBe(true)
	})
})
