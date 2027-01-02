// Boks der bare navnet er kjent (punkt 615): samling eller person hos TMDB
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { kjerneNavn } from '../src/felles/kjente-bokser'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let ho = ''
beforeAll(async () => {
	await lagSkjema()
	ho = await loggInn('Hallgeir')
	await DB.prepare(`INSERT INTO label_releases (source, key, label, title, tkey, format, barcodes) VALUES ('secondsight', 'tati', 'StudioCanal', 'Essential Jacques Tati (Blu-ray)', 'essential jacques tati', 'Blu-ray', '{"5055201826206":"Blu-ray"}')`).run()
})
afterEach(() => vi.restoreAllMocks())

function falskTmdb() {
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
		const url = new URL(typeof input === 'string' ? input : input.url)
		const p = url.pathname.replace(/^\/3/, '')
		const q = url.searchParams.get('query') ?? ''
		let body: any = { results: [] }
		if (p === '/search/collection' && /fritt vilt/i.test(q)) body = { results: [{ id: 90, name: 'Fritt vilt - Collection' }] }
		if (p === '/collection/90')
			body = { parts: [{ id: 3, title: 'Cold Prey III', release_date: '2010-10-08' }, { id: 1, title: 'Cold Prey', release_date: '2006-10-13' }, { id: 2, title: 'Cold Prey II', release_date: '2008-10-10' }] }
		if (p === '/search/person' && /jacques tati/i.test(q)) body = { results: [{ id: 7, name: 'Jacques Tati' }] }
		if (p === '/person/7/movie_credits')
			body = { cast: [], crew: [{ id: 11, title: 'Mon Oncle', release_date: '1958-05-10', job: 'Director' }, { id: 10, title: 'Jour de fête', release_date: '1949-05-11', job: 'Director' }, { id: 10, title: 'Jour de fête', release_date: '1949-05-11', job: 'Director' }, { id: 12, title: 'Playtime', release_date: '1967-12-16', job: 'Writer' }] }
		return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
	})
}

describe('boks fra navnet (punkt 615)', () => {
	it('finner kjernen i navnet', () => {
		expect(kjerneNavn('Essential Jacques Tati (Blu-ray)')).toBe('Jacques Tati')
		expect(kjerneNavn('Fritt Vilt Trilogien')).toBe('Fritt Vilt')
		expect(kjerneNavn('The Godfather Trilogy [Blu-ray]')).toBe('Godfather')
	})
	it('en regissørboks gir regissørens filmer å krysse av', async () => {
		falskTmdb()
		const r = await api('/api/admin/barcode/5055201826206', { cookie: ho })
		expect(r.data.boks_velg).toBe(true)
		expect(r.data.product_title).toBe('Essential Jacques Tati')
		expect(r.data.boks_label).toBe('StudioCanal')
		expect(r.data.results.map((h: any) => h.id)).toEqual([10, 11])
	})
	it('en trilogi i «Norske filmer på disk» gir samlingen, i rekkefølge', async () => {
		falskTmdb()
		const r = await api('/api/admin/barcode/7041271983831', { cookie: ho })
		expect(r.data.boks_velg).toBe(false)
		expect(r.data.results.map((h: any) => h.id)).toEqual([1, 2, 3])
	})
})
