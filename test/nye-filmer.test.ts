// Filmer lagt inn i appen (2026-12-28): dato for «Lagt til», nordisk originaltittel og originaltittel å søke på,
// og utfyllingen av originaltitler på filmene som finnes fra før
import { env } from 'cloudflare:test'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { fyllOriginaltitler } from '../src/felles/originaltitler'
import type { Bindings } from '../src/felles/typer'
import { api, DB, lagSkjema, loggInn } from './hjelp'

const FILMER: Record<string, any> = {
	941859: { title: 'Let the River Flow', original_title: 'Ellos eatnu - La elva leve', original_language: 'se', release_date: '2023-09-01' },
	15440: { title: 'Cold Prey II', original_title: 'Fritt vilt II', original_language: 'no', release_date: '2008-10-10' },
	11: { title: 'Seven Samurai', original_title: '七人の侍', original_language: 'ja', release_date: '1954-04-26' },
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
		const body = f ? { id: Number(id), ...f, credits: { crew: [] } } : { status_message: 'not found' }
		return new Response(JSON.stringify(body), { status: f ? 200 : 404, headers: { 'content-type': 'application/json' } })
	})
}

describe('legg til i biblioteket', () => {
	it('får dagens dato, nordisk originaltittel som vist tittel og kan søkes på originaltittelen', async () => {
		falskTmdb()
		const r = await api('/api/admin/library/add', { cookie: ho, body: { tmdb_id: 941859, media_type: 'movie', formats: ['Blu-ray'] } })
		expect(r.status).toBe(200)
		const row = await DB.prepare(`SELECT tmdb_title, original_title, added_date FROM library WHERE tmdb_id = 941859`).first<any>()
		expect(row.tmdb_title).toBe('Ellos eatnu - La elva leve')
		expect(row.original_title).toBe('Ellos eatnu - La elva leve')
		expect(row.added_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
		const s = await api('/api/library?owner=Hallgeir&q=' + encodeURIComponent('La elva'), { cookie: ho })
		expect(s.data.results.map((m: any) => m.tmdb_id)).toContain(941859)
	})
	it('labelen fra strekkoden lagres på filmen og blir en tagg (punkt 470)', async () => {
		falskTmdb()
		await api('/api/admin/library/add', { cookie: ho, body: { tmdb_id: 15440, media_type: 'movie', formats: ['Blu-ray'], barcode: '7041889411535', label: 'norske filmklassikere' } })
		const row = await DB.prepare(`SELECT distributor FROM library WHERE tmdb_id = 15440 AND owner = 'Hallgeir'`).first<any>()
		expect(row.distributor).toBe('Norske Filmklassikere')
		await DB.prepare(`DELETE FROM library WHERE tmdb_id = 15440 AND owner = 'Hallgeir'`).run()
	})
	it('utgaven fra skanningen legges på filmen, én gang (punkt 470)', async () => {
		falskTmdb()
		const utgave = { label: 'Norske Filmklassikere', format: 'Blu-ray', catalog: 'NFK0061', released: '2025-08-04' }
		const body = { tmdb_id: 15440, media_type: 'movie', formats: ['Blu-ray'], barcode: '7041889411535', label: 'Norske Filmklassikere', utgave }
		const r = await api('/api/admin/library/add', { cookie: ho, body })
		await api('/api/admin/library/add', { cookie: ho, body })
		const { results } = await DB.prepare(`SELECT format, label, barcode, catalog, released FROM library_editions WHERE library_id = ?`).bind(r.data.library_id).all<any>()
		expect(results).toEqual([{ format: 'Blu-ray', label: 'Norske Filmklassikere', barcode: '7041889411535', catalog: 'NFK0061', released: '2025-08-04' }])
		await DB.prepare(`DELETE FROM library_editions WHERE library_id = ?`).bind(r.data.library_id).run()
		await DB.prepare(`DELETE FROM library WHERE id = ?`).bind(r.data.library_id).run()
	})
	it('ny film står øverst i «Lagt til (nyest)», også over filmer uten dato lagt inn før', async () => {
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type, added_date) VALUES ('Gammel CLZ', 2000, 'DVD', 'Hallgeir', 'movie', 'Sep 30, 2022')`).run()
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type) VALUES ('Uten dato', 2000, 'DVD', 'Hallgeir', 'movie')`).run()
		falskTmdb()
		await api('/api/admin/library/add', { cookie: ho, body: { tmdb_id: 15440, media_type: 'movie', formats: ['DVD'] } })
		const r = await api('/api/library?owner=Hallgeir&sort=added_desc', { cookie: ho })
		const t = r.data.results.map((m: any) => m.tmdb_title ?? m.title)
		expect(t[0]).toBe('Fritt vilt II')
		expect(t.indexOf('Uten dato')).toBeLessThan(t.indexOf('Gammel CLZ'))
	})
})

describe('ny utgave av en film man har (punkt 484)', () => {
	it('får en utgave med dagens dato og kommer øverst i «Lagt til», men filmen beholder sin dato', async () => {
		const id = Number((await DB.prepare(`INSERT INTO library (title, tmdb_title, tmdb_id, year, formats, owner, media_type, added_date) VALUES ('Seven Samurai', 'Seven Samurai', 11, 1954, 'Digital', 'Hallgeir', 'movie', '2001-06-11')`).run()).meta.last_row_id)
		falskTmdb()
		const body = { tmdb_id: 11, media_type: 'movie', formats: ['Blu-ray'], barcode: '5709165567421' }
		await api('/api/admin/library/add', { cookie: ho, body })
		await api('/api/admin/library/add', { cookie: ho, body })
		const { results } = await DB.prepare(`SELECT format, barcode, added_date FROM library_editions WHERE library_id = ?`).bind(id).all<any>()
		expect(results).toHaveLength(1)
		expect(results[0]).toMatchObject({ format: 'Blu-ray', barcode: '5709165567421' })
		expect(results[0].added_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
		expect((await DB.prepare(`SELECT added_date FROM library WHERE id = ?`).bind(id).first<any>()).added_date).toBe('2001-06-11')
		const r = await api('/api/library?owner=Hallgeir&sort=added_desc', { cookie: ho })
		expect(r.data.results[0].id).toBe(id)
		const a = await api('/api/library?owner=Hallgeir&sort=added_asc', { cookie: ho })
		expect(a.data.results.at(-1).id).toBe(id)
	})
})

describe('utfylling av originaltitler', () => {
	it('fyller originaltittel, bytter vist tittel bare for nordiske filmer og ikke for rader rettet for hånd', async () => {
		await DB.batch([
			DB.prepare(`INSERT INTO library (title, tmdb_title, tmdb_id, year, formats, owner, media_type) VALUES ('Seven Samurai', 'Seven Samurai', 11, 1954, 'DVD', 'Roy', 'movie')`),
			DB.prepare(`INSERT INTO library (title, tmdb_title, tmdb_id, year, formats, owner, media_type, manual) VALUES ('Cold Prey II', 'Cold Prey II', 15440, 2008, 'DVD', 'Roy', 'movie', 1)`),
			DB.prepare(`INSERT INTO library (title, tmdb_title, tmdb_id, year, formats, owner, media_type) VALUES ('Borte', 'Borte', 999, 2008, 'DVD', 'Roy', 'movie')`),
		])
		await DB.prepare(`UPDATE library SET original_title = NULL WHERE owner = 'Roy'`).run()
		falskTmdb()
		const r = await fyllOriginaltitler(env as unknown as Bindings)
		expect(r.titles).toBe(3)
		const rows = Object.fromEntries((await DB.prepare(`SELECT tmdb_id, tmdb_title, original_title FROM library WHERE owner = 'Roy'`).all<any>()).results.map((x) => [x.tmdb_id, x]))
		expect(rows[11]).toMatchObject({ tmdb_title: 'Seven Samurai', original_title: '七人の侍' })
		expect(rows[15440]).toMatchObject({ tmdb_title: 'Cold Prey II', original_title: 'Fritt vilt II' })
		expect(rows[999]).toMatchObject({ tmdb_title: 'Borte', original_title: '' })
		expect((await fyllOriginaltitler(env as unknown as Bindings)).titles).toBe(0)
	})
})

describe('søk med flere ord i Bibliotek (2026-12-28)', () => {
	beforeAll(async () => {
		await DB.batch([
			DB.prepare(`INSERT INTO library (title, tmdb_title, director, year, formats, owner, media_type) VALUES ('El vampiro negro', 'The Black Vampire', 'Román Viñoly Barreto', 1953, 'DVD', 'Eirik', 'movie')`),
			DB.prepare(`INSERT INTO library (title, tmdb_title, original_title, director, year, formats, owner, media_type) VALUES ('Let the River Flow', 'Ellos eatnu - La elva leve', 'Ellos eatnu - La elva leve', 'Ole Giæver', 2023, 'DVD', 'Eirik', 'movie')`),
			DB.prepare(`INSERT INTO library (title, director, year, formats, owner, media_type) VALUES ('Day of Wrath', 'André de Toth', 1943, 'DVD', 'Eirik', 'movie')`),
			DB.prepare(`INSERT INTO library (title, director, year, formats, owner, media_type) VALUES ('Ran', 'Akira Kurosawa', 1985, 'DVD', 'Eirik', 'movie')`),
		])
	})
	const sok = async (q: string) => (await api('/api/library?owner=Eirik&q=' + encodeURIComponent(q), { cookie: ho })).data.results.map((m: any) => m.title).sort()
	it('ordene går ikke på tvers av ord i tittelen', async () => {
		expect(await sok('la elva')).toEqual(['Let the River Flow'])
	})
	it('uten mellomrom, ord etter hverandre og på tvers av tittel og regissør virker fortsatt', async () => {
		expect(await sok('laelva')).toEqual(['Let the River Flow'])
		expect(await sok('detoth')).toEqual(['Day of Wrath'])
		expect(await sok('de toth')).toEqual(['Day of Wrath'])
		expect(await sok('kurosawa ran')).toEqual(['Ran'])
		expect(await sok('elvampiro')).toEqual(['El vampiro negro'])
	})
})
