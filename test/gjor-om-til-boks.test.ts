// «Gjør om til bokssett» når strekkoden står på én film, men er en boks (punkt 616)
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let ho = ''
beforeAll(async () => {
	await lagSkjema()
	ho = await loggInn('Hallgeir')
	await DB.prepare(`INSERT INTO library (title, tmdb_title, tmdb_id, year, formats, owner, media_type, barcode) VALUES ('Bob Le Flambeur', 'Bob le Flambeur', 26030, 1956, 'Blu-ray', 'Hallgeir', 'movie', '5055201838797')`).run()
	await DB.prepare(`INSERT INTO library (title, tmdb_title, tmdb_id, year, formats, owner, media_type, barcode) VALUES ('Stalker', 'Stalker', 1398, 1979, 'Blu-ray', 'Hallgeir', 'movie', '5050629100938')`).run()
	await DB.prepare(`INSERT INTO label_releases (source, key, label, title, tkey, format, barcodes) VALUES ('secondsight', 'mel', 'StudioCanal', 'Melville: The Essential Collection', 'melville', 'Blu-ray', '{"5055201838797":"Blu-ray"}')`).run()
	await DB.prepare(`INSERT INTO label_releases (source, key, label, title, tkey, format, barcodes) VALUES ('secondsight', 'st', 'Criterion', 'Stalker - The Criterion Collection', 'stalker', 'Blu-ray', '{"5050629100938":"Blu-ray"}')`).run()
})
afterEach(() => vi.restoreAllMocks())

function falskTmdb() {
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
		const url = new URL(typeof input === 'string' ? input : input.url)
		const p = url.pathname.replace(/^\/3/, '')
		const q = url.searchParams.get('query') ?? ''
		let body: any = { results: [] }
		if (p === '/search/person' && /^melville$/i.test(q)) body = { results: [{ id: 5, name: 'Melville' }] }
		if (p === '/search/person' && /stalker/i.test(q)) body = { results: [{ id: 6, name: 'Stalker' }] }
		if (p === '/person/5/movie_credits')
			body = { cast: [], crew: [{ id: 15383, title: 'Army of Shadows', release_date: '1969-09-12', job: 'Director' }, { id: 20778, title: 'Le Doulos', release_date: '1962-02-08', job: 'Director' }] }
		return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
	})
}

describe('gjør om til bokssett (punkt 616)', () => {
	it('strekkoden på én film som er en boks gir et forslag med filmen krysset av', async () => {
		falskTmdb()
		const r = await api('/api/admin/barcode/5055201838797', { cookie: ho })
		expect(r.data.own.title).toBe('Bob Le Flambeur')
		expect(r.data.boks_forslag.navn).toBe('Melville: The Essential Collection')
		expect(r.data.boks_forslag.velg).toBe(true)
		expect(r.data.boks_forslag.own_tmdb_id).toBe(26030)
		expect(r.data.boks_forslag.films.map((f: any) => f.id)).toEqual([26030, 20778, 15383])
	})
	it('«The Criterion Collection» i butikknavnet gjør ikke en film til boks', async () => {
		falskTmdb()
		const r = await api('/api/admin/barcode/5050629100938', { cookie: ho })
		expect(r.data.own.title).toBe('Stalker')
		expect(r.data.boks_forslag).toBeUndefined()
	})
})
