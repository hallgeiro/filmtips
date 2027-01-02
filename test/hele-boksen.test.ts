// «Legg til alle som bokssett» ved skanning (punkt 613): alle filmene i boksen legges til, og boksen blir én utgave
// (box set) med navn, format, label, år og strekkode. En film som fantes fra før får boksen som utgave.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

const FILMER: Record<string, any> = {
	301: { title: '1001 Grams', original_title: '1001 gram', original_language: 'no', release_date: '2014-09-26' },
	302: { title: 'Eggs', original_title: 'Eggs', original_language: 'no', release_date: '1995-05-05' },
	303: { title: "O' Horten", original_title: "O' Horten", original_language: 'no', release_date: '2007-12-26' },
}
let ho = ''
beforeAll(async () => {
	await lagSkjema()
	ho = await loggInn('Hallgeir')
})
afterEach(() => vi.restoreAllMocks())
function falskTmdb() {
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
		const url = new URL(typeof input === 'string' ? input : input.url)
		const id = url.pathname.match(/\/movie\/(\d+)$/)?.[1] ?? ''
		const f = FILMER[id]
		const body = f ? { id: Number(id), ...f, credits: { crew: [{ job: 'Director', name: 'Bent Hamer' }] } } : { status_message: 'not found' }
		return new Response(JSON.stringify(body), { status: f ? 200 : 404, headers: { 'content-type': 'application/json' } })
	})
}

describe('hele boksen som bokssett (punkt 613)', () => {
	it('legger til alle filmene og lager ett box set med strekkoden', async () => {
		// Eggs finnes fra før på DVD
		const eggs = Number((await DB.prepare(`INSERT INTO library (title, tmdb_title, tmdb_id, year, formats, owner, media_type) VALUES ('Eggs', 'Eggs', 302, 1995, 'DVD', 'Hallgeir', 'movie')`).run()).meta.last_row_id)
		falskTmdb()
		const body = {
			films: [{ id: 301, media_type: 'movie' }, { id: 302, media_type: 'movie' }, { id: 303, media_type: 'movie' }, { id: 999, media_type: 'movie' }],
			formats: ['Blu-ray'],
			barcode: '7071750230088',
			navn: 'Bent Hamer Samlebox',
			label: 'Norsk Film Distribusjon',
			year: 2023,
		}
		const r = await api('/api/admin/library/add-boks', { cookie: ho, body })
		expect(r.status).toBe(200)
		expect(r.data.films).toHaveLength(3)
		expect(r.data.feil).toHaveLength(1) // 999 finnes ikke i TMDB
		const box = await DB.prepare(`SELECT format, label, edition, barcode, released FROM library_editions WHERE id = ?`).bind(r.data.id).first<any>()
		expect(box).toMatchObject({ format: 'Blu-ray', edition: 'Bent Hamer Samlebox', barcode: '7071750230088', released: '2023' })
		expect(box.label).toBeTruthy()
		const { results } = await DB.prepare(`SELECT l.tmdb_id FROM edition_films f JOIN library l ON l.id = f.library_id WHERE f.edition_id = ? ORDER BY f.ord`).bind(r.data.id).all<any>()
		expect(results.map((x: any) => x.tmdb_id)).toEqual([301, 302, 303])
		// Eggs beholder DVD og får Blu-ray fra boksen
		const e = await DB.prepare(`SELECT formats FROM library WHERE id = ?`).bind(eggs).first<any>()
		expect(e.formats.split('|').sort()).toEqual(['Blu-ray', 'DVD'])
		// Neste skanning av samme strekkode ser at boksen er i biblioteket
		const s = await api('/api/admin/barcode/7071750230088', { cookie: ho })
		expect(s.data.own).toBeTruthy()
	})
	it('krever format og navn', async () => {
		const films = [{ id: 301, media_type: 'movie' }]
		expect((await api('/api/admin/library/add-boks', { cookie: ho, body: { films, formats: [], navn: 'X' } })).status).toBe(400)
		expect((await api('/api/admin/library/add-boks', { cookie: ho, body: { films, formats: ['DVD'], navn: '' } })).status).toBe(400)
	})
})

describe('skanning av et box set man har (punkt 613)', () => {
	it('viser navnet og alle filmene i boksen', async () => {
		const s = await api('/api/admin/barcode/7071750230088', { cookie: ho })
		expect(s.data.own.boxset.name).toBe('Bent Hamer Samlebox')
		expect(s.data.own.boxset.films.map((f: any) => f.year)).toEqual([2014, 1995, 2007])
	})
})
