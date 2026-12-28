// Strekkodeoppslag (punkt 427): eget bibliotek, andres bibliotek, UPCitemdb, Open Products Facts, så tittelsøk
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { barcodeVariants, cleanProductTitle, formatFromTitle } from '../src/ruter/legg-til'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
let egil = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	egil = await loggInn('Egil')
	await DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type, tmdb_id, barcode, poster_path) VALUES ('Heat', 1995, 'Blu-ray', 'Roy', 'movie', 949, '7333018001234', '/heat.jpg')`).run()
	const akira = Number((await DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type, tmdb_id) VALUES ('Akira', 1988, '4K UHD', 'Roy', 'movie', 149)`).run()).meta.last_row_id)
	await DB.prepare(`INSERT INTO library_editions (library_id, format, label, barcode) VALUES (?, '4K UHD', 'Arrow', '5027035031507')`).bind(akira).run()
})

// UPCitemdb og Open Products Facts byttes ut; TMDB svarer med ett treff på det som søkes
// proxy: 'ny' (har /upc/-ruten), 'gammel' (avviser adressen med 400) eller 'nede'
function falskeKilder(upc: Record<string, string>, opf: Record<string, string>, opptatt = false, proxy: 'ny' | 'gammel' | 'nede' = 'ny') {
	const spurt: string[] = []
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
		const url = new URL(typeof input === 'string' ? input : input.url)
		spurt.push(url.hostname)
		const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } })
		if (url.hostname === 'discogs-proxy.samler.fun') {
			if (new Headers(init?.headers).get('x-proxy-key') !== 'test-proxynokkel') return json({ error: 'Feil nøkkel.' }, 401)
			if (proxy === 'nede') throw new Error('nede')
			if (proxy === 'gammel' || !url.pathname.startsWith('/upc/prod/trial/lookup')) return json({ error: 'Ikke tillatt adresse.' }, 400)
		}
		if (url.hostname === 'api.upcitemdb.com' || url.hostname === 'discogs-proxy.samler.fun') {
			if (opptatt) return json({}, 429)
			const t = upc[url.searchParams.get('upc') ?? '']
			return json({ items: t ? [{ title: t }] : [] })
		}
		if (url.hostname === 'world.openproductsfacts.org') {
			const code = url.pathname.split('/').pop()!.replace('.json', '')
			return opf[code] ? json({ status: 1, product: { product_name: opf[code] } }) : json({ status: 0 }, 404)
		}
		if (url.hostname === 'api.themoviedb.org') {
			const q = url.searchParams.get('query') ?? ''
			return json({ page: 1, total_pages: 1, results: q ? [{ id: 4242, media_type: 'movie', title: q, release_date: '2001-01-01' }] : [] })
		}
		return json({})
	})
	return spurt
}
afterEach(() => vi.restoreAllMocks())

describe('hjelpere', () => {
	it('format fra produktnavnet', () => {
		expect(formatFromTitle('Heat (4K Ultra HD + Blu-ray)')).toBe('4K UHD')
		expect(formatFromTitle('Heat [Blu-ray] [1995]')).toBe('Blu-ray')
		expect(formatFromTitle('Heat - DVD')).toBe('DVD')
		expect(formatFromTitle('Heat')).toBeNull()
		expect(cleanProductTitle('Heat (Blu-ray) [1995]')).toBe('Heat')
	})
	it('UPC-A og EAN-13 er samme kode', () => {
		expect(barcodeVariants('012345678905')).toEqual(['012345678905', '0012345678905'])
		expect(barcodeVariants('0012345678905')).toEqual(['0012345678905', '012345678905'])
		expect(barcodeVariants('7333018001234')).toEqual(['7333018001234'])
	})
})

describe('oppslag av strekkode', () => {
	it('eget bibliotek, også på en utgave, uten eksterne kall', async () => {
		const spurt = falskeKilder({}, {})
		let r = await api('/api/admin/barcode/7333018001234', { cookie: roy })
		expect(r.data.own).toMatchObject({ title: 'Heat' })
		r = await api('/api/admin/barcode/5027035031507', { cookie: roy })
		expect(r.data.own).toMatchObject({ title: 'Akira' })
		expect(spurt).toEqual([])
	})
	it('andres bibliotek gir filmen og formatet på utgaven, men ikke hvem som har den', async () => {
		const spurt = falskeKilder({}, {})
		let r = await api('/api/admin/barcode/5027035031507', { cookie: egil })
		expect(r.data.own).toBeNull()
		expect(r.data.known).toMatchObject({ id: 149, media_type: 'movie', title: 'Akira' })
		expect(r.data.format_guess).toBe('4K UHD')
		expect(r.data.results).toHaveLength(1)
		expect(JSON.stringify(r.data)).not.toContain('Roy')
		r = await api('/api/admin/barcode/7333018001234', { cookie: egil })
		expect(r.data.known).toMatchObject({ id: 949, poster_path: '/heat.jpg' })
		expect(r.data.format_guess).toBeNull()
		expect(spurt).toEqual([])
	})
	it('UPCitemdb først, så Open Products Facts', async () => {
		let spurt = falskeKilder({ '5051892123456': 'Gladiator (Blu-ray) [2000]' }, { '5051892123456': 'Feil' })
		let r = await api('/api/admin/barcode/5051892123456', { cookie: egil })
		expect(r.data).toMatchObject({ product_title: 'Gladiator (Blu-ray) [2000]', source: 'UPCitemdb', clean_title: 'Gladiator', format_guess: 'Blu-ray' })
		expect(r.data.results[0]).toMatchObject({ id: 4242 })
		expect(spurt).not.toContain('world.openproductsfacts.org')
		expect(spurt).toContain('discogs-proxy.samler.fun') // via proxyen med egen kvote
		expect(spurt).not.toContain('api.upcitemdb.com')

		vi.restoreAllMocks()
		spurt = falskeKilder({}, { '7071234567897': 'Kon-Tiki 4K UHD' })
		r = await api('/api/admin/barcode/7071234567897', { cookie: egil })
		expect(r.data).toMatchObject({ product_title: 'Kon-Tiki 4K UHD', source: 'Open Products Facts', clean_title: 'Kon-Tiki', format_guess: '4K UHD' })
		expect(spurt).toContain('discogs-proxy.samler.fun')
	})
	it('gammel eller nede proxy: UPCitemdb spørres direkte', async () => {
		for (const proxy of ['gammel', 'nede'] as const) {
			vi.restoreAllMocks()
			const spurt = falskeKilder({ '5051892123453': 'Alien (DVD)' }, {}, false, proxy)
			const r = await api('/api/admin/barcode/5051892123453', { cookie: egil })
			expect(r.data).toMatchObject({ product_title: 'Alien (DVD)', source: 'UPCitemdb', format_guess: 'DVD' })
			expect(spurt).toEqual(expect.arrayContaining(['discogs-proxy.samler.fun', 'api.upcitemdb.com']))
		}
	})
	it('ukjent kode og opptatt tjeneste gir hver sin merknad', async () => {
		falskeKilder({}, {})
		let r = await api('/api/admin/barcode/7071234567880', { cookie: egil })
		expect(r.data.product_title).toBeNull()
		expect(r.data.note).toBe('Fant ikke strekkoden: UPCitemdb kjenner den ikke, og Open Products Facts kjenner den ikke. Søk på tittel under. Strekkoden lagres på filmen, så neste skanning treffer.')
		vi.restoreAllMocks()
		falskeKilder({}, {}, true)
		r = await api('/api/admin/barcode/7071234567873', { cookie: egil })
		expect(r.data.note).toContain('UPCitemdb har brukt opp dagskvoten')
		expect(r.data.note).toContain('Open Products Facts kjenner den ikke')
	})
	it('krever innlogging og gyldig lengde', async () => {
		expect((await api('/api/admin/barcode/123', { cookie: roy })).status).toBe(400)
		expect((await api('/api/admin/barcode/7333018001234')).status).toBeGreaterThanOrEqual(401)
	})
})
