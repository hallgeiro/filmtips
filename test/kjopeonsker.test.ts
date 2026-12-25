// Kjøpeønsker (punkt 378): ønsket utgave med prioritet, pristak og butikk; «Kjøpt» legger filmen i biblioteket som utgave
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
let egil = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	egil = await loggInn('Egil')
	await DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type, tmdb_id) VALUES ('Heat', 1995, 'DVD', 'Roy', 'movie', 949)`).run()
})

const ny = (body: any, cookie = roy) => api('/api/library/buy', { body, cookie })

describe('kjøpeønsker', () => {
	it('lager, lister og sorterer på prioritet', async () => {
		const a = await ny({ tmdb_id: 949, media_type: 'movie', title: 'Heat', year: 1995, poster_path: '/heat.jpg', format: '4K UHD', label: 'Criterion', priority: 3, max_price: '399 kr', store: 'Platekompaniet' })
		expect(a.status).toBe(200)
		expect(a.data.wish).toMatchObject({ owner: 'Roy', format: '4K UHD', label: 'Criterion', priority: 3, max_price: 399, store: 'Platekompaniet' })
		await ny({ tmdb_id: 10494, title: 'Perfect Blue', year: 1997, format: 'Blu-ray', priority: 1 })
		const r = await api('/api/library/buy', { cookie: roy })
		expect(r.data.mine).toBe(true)
		expect(r.data.wishes.map((w: any) => w.title)).toEqual(['Perfect Blue', 'Heat'])
		const f = await api('/api/library/buy?tmdb_id=949&media_type=movie', { cookie: roy })
		expect(f.data.wishes).toHaveLength(1)
	})
	it('avviser ugyldig format og tittel', async () => {
		expect((await ny({ tmdb_id: 1, title: 'X', format: 'VHS' })).status).toBe(400)
		expect((await ny({ tmdb_id: 0, title: 'X', format: 'DVD' })).status).toBe(400)
	})
	it('andre ser listen, men kan ikke endre den', async () => {
		const r = await api('/api/library/buy?owner=Roy', { cookie: egil })
		expect(r.data.mine).toBe(false)
		const id = r.data.wishes[0].id
		expect((await api(`/api/library/buy/${id}`, { method: 'DELETE', cookie: egil })).status).toBe(403)
		expect((await api(`/api/library/buy/${id}`, { method: 'PUT', body: { format: 'DVD' }, cookie: egil })).status).toBe(403)
	})
	it('endrer et ønske', async () => {
		const id = (await api('/api/library/buy?tmdb_id=949', { cookie: roy })).data.wishes[0].id
		const r = await api(`/api/library/buy/${id}`, { method: 'PUT', body: { format: '4K UHD', label: 'Criterion', edition: 'Director’s Cut', priority: 2 }, cookie: roy })
		expect(r.data.wish).toMatchObject({ edition: 'Director’s Cut', priority: 2, max_price: null })
	})
	it('«Kjøpt» legger formatet til filmen som finnes, som en utgave med label', async () => {
		const id = (await api('/api/library/buy?tmdb_id=949', { cookie: roy })).data.wishes[0].id
		const r = await api(`/api/library/buy/${id}/bought`, { body: {}, cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.existed).toBe(true)
		const lib = await DB.prepare(`SELECT formats, distributor FROM library WHERE id = ?`).bind(r.data.library_id).first<any>()
		expect(lib).toMatchObject({ formats: '4K UHD|DVD', distributor: 'Criterion' })
		const eds = (await DB.prepare(`SELECT format, label, edition FROM library_editions WHERE library_id = ? ORDER BY id`).bind(r.data.library_id).all<any>()).results
		// Punkt 433: den gamle DVD-en uten opplysninger blir ikke en egen rad, men vises som en virtuell utgave
		expect(eds).toEqual([{ format: '4K UHD', label: 'Criterion', edition: 'Director’s Cut' }])
		const vist = (await api(`/api/library/${r.data.library_id}/editions`, { cookie: roy })).data.editions
		expect(vist.map((e: any) => [e.format, e.label, !!e.virtual])).toEqual([
			['4K UHD', 'Criterion', false],
			['DVD', null, true],
		])
		expect((await api('/api/library/buy?tmdb_id=949', { cookie: roy })).data.wishes).toHaveLength(0)
	})
	it('«Kjøpt» lager filmen når den ikke finnes (tittel fra ønsket hvis TMDB ikke svarer)', async () => {
		const id = (await api('/api/library/buy', { cookie: roy })).data.wishes[0].id
		const r = await api(`/api/library/buy/${id}/bought`, { body: {}, cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.existed).toBe(false)
		const lib = await DB.prepare(`SELECT title, year, formats, owner, tmdb_id FROM library WHERE id = ?`).bind(r.data.library_id).first<any>()
		expect(lib).toMatchObject({ title: 'Perfect Blue', year: 1997, formats: 'Blu-ray', owner: 'Roy', tmdb_id: 10494 })
	})
})
