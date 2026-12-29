// Strekkodeoppslag (punkt 427): eget bibliotek, andres bibliotek, UPCitemdb, Open Products Facts, så tittelsøk
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { barcodeVariants, cleanProductTitle, rettTegn, formatFromTitle, lesBiblioteksentralen, lesRarewaves, tittelvarianter } from '../src/ruter/legg-til'
import { api, DB, lagSkjema, loggInn } from './hjelp'
import { nfkNummer } from '../src/felles/norskefilmklassikere'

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
// Søkesiden til bibliotekenes.no slik den ser ut: produktene som Astro-data med &quot; i et attributt
export const bibsentSide = (code: string, title: string, extra = '') =>
	`<html><astro-island props="${`{"products":[1,[[0,{"type":[0,"regular_product"],"id":[0,"x"],"directors":[1,[[0,{"id":[0,"Ole Giæver"],"agent_type":[0,"person"],"name":[0,"Ole Giæver"],"role":[0,"director"]}]]],"sku":[0,"${code}"],"gtin13":[0,"${code}"],"material_type":[0,"movie"],"publication_year":[0,"2025"],"title":[0,"${title}"],"original_title":[0,"${title}"],"format":[0,{"code":[0,"bluray"],"name":[0,"Blu-ray"]}]${extra}}],[0,{"type":[0,"regular_product"],"sku":[0,"9780571381319"],"material_type":[0,"book"],"title":[0,"Feil bok"]}]]]}`.replace(/"/g, '&quot;')}"></astro-island></html>`

function falskeKilder(upc: Record<string, string>, opf: Record<string, string>, opptatt = false, proxy: 'ny' | 'gammel' | 'nede' = 'ny', bibsent: Record<string, string> = {}, rarewaves: Record<string, string> = {}) {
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
		if (url.hostname === 'www.bibliotekenes.no') {
			const q = url.searchParams.get('q') ?? ''
			return new Response(bibsent[q] ? bibsentSide(q, bibsent[q]) : '<html>Ingen treff</html>', { headers: { 'content-type': 'text/html' } })
		}
		if (url.hostname === 'www.rarewaves.com') {
			const q = url.searchParams.get('q') ?? ''
			const products = rarewaves[q] ? [{ handle: `${q}-x`, title: rarewaves[q], type: '4K Ultra HD', tags: ['Arrow'] }, { handle: '9781915200952-bok', title: 'Feil' }] : []
			return json({ resources: { results: { products } } })
		}
		if (url.hostname === 'world.openproductsfacts.org') {
			const code = url.pathname.split('/').pop()!.replace('.json', '')
			return opf[code] ? json({ status: 1, product: { product_name: opf[code] } }) : json({ status: 0 }, 404)
		}
		if (url.hostname === 'api.themoviedb.org') {
			if (url.pathname.endsWith('/search/person')) return json({ results: [{ id: 77, name: 'Ole Giæver', known_for_department: 'Directing' }] })
			if (url.pathname.endsWith('/person/77/movie_credits')) return json({ crew: [{ id: 5555, title: 'X', original_title: 'X', job: 'Director', release_date: '1986-01-01' }, { id: 5556, title: 'Annen film', job: 'Director' }] })
			const tt = url.pathname.match(/\/find\/tt(\d+)/)
			if (tt) return json({ movie_results: [{ id: Number(tt[1]), title: `IMDb ${tt[1]}`, release_date: '1960-01-01' }], tv_results: [] })
			const q = url.searchParams.get('query') ?? ''
			return json({ page: 1, total_pages: 1, results: q ? [{ id: 4000 + q.length, media_type: 'movie', title: q, release_date: '2001-01-01' }] : [] })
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
		// Punkt 482: feil tegnsett og språkmerknader hos Rarewaves
		const dansk = 'De Gr°nne Slagtere - Danske Tale Og Tekst - Notice Only Danish Subtitles And Lyrics [EU Import]'
		expect(cleanProductTitle(dansk)).toBe('De Grønne Slagtere')
		expect(tittelvarianter(dansk)).toEqual(['De Grønne Slagtere'])
		expect(rettTegn('Bl°dt µble σlen')).toBe('Blødt æble ålen')
		expect(rettTegn('Lyd 360° og 5 µm')).toBe('Lyd 360° og 5 µm')
		expect(tittelvarianter('Ellos eatnu - La elva leve')).toEqual(['Ellos eatnu - La elva leve', 'Ellos eatnu', 'La elva leve'])
	})
	it('UPC-A og EAN-13 er samme kode', () => {
		expect(barcodeVariants('012345678905')).toEqual(['012345678905', '0012345678905'])
		expect(barcodeVariants('0012345678905')).toEqual(['0012345678905', '012345678905'])
		expect(barcodeVariants('7333018001234')).toEqual(['7333018001234'])
	})
})

describe('Biblioteksentralen', () => {
	it('leser filmen med riktig strekkode, ikke boka ved siden av', () => {
		const side = bibsentSide('7041889411528', 'Ellos eatnu - La elva leve')
		expect(lesBiblioteksentralen(side, '7041889411528')).toEqual({ title: 'Ellos eatnu - La elva leve', original_title: 'Ellos eatnu - La elva leve', director: 'Ole Giæver', year: 2025, format: 'Blu-ray', label: null, catalog: null, released: null })
		expect(lesBiblioteksentralen(side, '9780571381319')).toBeNull() // bok
		expect(lesBiblioteksentralen(side, '7041889411313')).toBeNull()
		expect(tittelvarianter('Ellos eatnu - La elva leve')).toEqual(['Ellos eatnu - La elva leve', 'Ellos eatnu', 'La elva leve'])
	})
	it('serien blir labelen når den er en kjent label (punkt 470)', () => {
		const serie = (t: string) => `,"series":[1,[[0,{"collection_category":[0,"bokserier"],"id":[0,"s"],"is_subscribable":[0,false],"title":[0,"${t}"],"number_in_series":[0,"NFK0061"]}]]]`
		expect(lesBiblioteksentralen(bibsentSide('7041889411535', 'Armand', serie('Norske filmklassikere (Film)') + ',"publication_date":[0,"2025-08-04"]'), '7041889411535')).toMatchObject({ label: 'Norske Filmklassikere', catalog: 'NFK0061', released: '2025-08-04' })
		expect(lesBiblioteksentralen(bibsentSide('7041889411535', 'Armand', serie('Den norske filmarven')), '7041889411535')?.label).toBeNull()
	})
	it('serien kjennes igjen på strekkode og tittel når Biblioteksentralen ikke oppgir den (punkt 565)', async () => {
		expect(nfkNummer('7041889411726', 'Brev til kongen')).toBe('NFK0080')
		expect(nfkNummer('5021866000000', 'Brev til kongen')).toBeNull()
		expect(nfkNummer('7041889411726', 'En helt annen film')).toBeNull()
		falskeKilder({}, {}, false, 'ny', { '7041889411726': 'Brev til kongen' })
		const r = await api('/api/admin/barcode/7041889411726', { cookie: egil })
		expect(r.data).toMatchObject({ label: 'Norske Filmklassikere', utgave: { label: 'Norske Filmklassikere', catalog: 'NFK0080' } })
	})
	it('blir spurt først og gir format og regi', async () => {
		const spurt = falskeKilder({ '7041889411528': 'Feil' }, {}, false, 'ny', { '7041889411528': 'Ellos eatnu - La elva leve' })
		const r = await api('/api/admin/barcode/7041889411528', { cookie: egil })
		expect(r.data).toMatchObject({ product_title: 'Ellos eatnu - La elva leve', source: 'Biblioteksentralen', format_guess: 'Blu-ray', director: 'Ole Giæver', clean_title: 'Ellos eatnu - La elva leve' })
		expect(r.data.results.map((h: any) => h.title).filter(Boolean)).toEqual(['Ellos eatnu - La elva leve', 'Ellos eatnu', 'La elva leve'])
		expect(spurt).not.toContain('discogs-proxy.samler.fun')
	})
})

describe('Rarewaves', () => {
	it('godtar bare varen med nøyaktig strekkoden', () => {
		const d = { resources: { results: { products: [{ handle: '50270350315071-annen', title: 'Feil' }, { handle: '5027035031507-the-omega-man', title: 'The Omega Man Limited Edition', type: '4K Ultra HD', tags: ['Arrow'] }] } } }
		expect(lesRarewaves(d, '5027035031507')).toEqual({ title: 'The Omega Man Limited Edition', format: '4K UHD' })
		expect(lesRarewaves(d, '5060974684519')).toBeNull()
		expect(cleanProductTitle('The Omega Man Limited Edition')).toBe('The Omega Man')
	})
	it('spørres etter Biblioteksentralen og før UPCitemdb', async () => {
		const spurt = falskeKilder({ '5027035031514': 'Feil' }, {}, false, 'ny', {}, { '5027035031514': 'The Omega Man Limited Edition' })
		const r = await api('/api/admin/barcode/5027035031514', { cookie: egil })
		expect(r.data).toMatchObject({ product_title: 'The Omega Man Limited Edition', source: 'Rarewaves', format_guess: '4K UHD', clean_title: 'The Omega Man' })
		expect(spurt).toContain('www.bibliotekenes.no')
		expect(spurt).not.toContain('discogs-proxy.samler.fun')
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
		expect(r.data.results[0]).toMatchObject({ title: 'Gladiator' })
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
		expect(r.data.note).toBe('Fant ikke strekkoden: Biblioteksentralen kjenner den ikke, Rarewaves kjenner den ikke, UPCitemdb kjenner den ikke og Open Products Facts kjenner den ikke. Søk på tittel under. Strekkoden lagres på filmen, så neste skanning treffer.')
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

describe('Norske filmer på disk (punkt 480)', () => {
	it('IMDb-lenken gir riktig film uten eksterne oppslag', async () => {
		const spurt = falskeKilder({}, {})
		const r = await api('/api/admin/barcode/7090021100400', { cookie: egil })
		expect(r.data).toMatchObject({ product_title: '90 Minutter', source: 'Norske filmer på disk', format_guess: 'Blu-ray', director: 'Eva Sørhaug', boks: null })
		expect(r.data.results.map((h: any) => h.id)).toEqual([2180277])
		expect(spurt.every((h) => h === 'api.themoviedb.org')).toBe(true)
	})
	it('en boks viser filmene i den, én per film', async () => {
		falskeKilder({}, {})
		const r = await api('/api/admin/barcode/7036988041974', { cookie: egil })
		expect(r.data.product_title).toBe('Arne Skouen - Den Komplette Filmsamlingen')
		expect(r.data.boks).toBeGreaterThan(10)
		expect(r.data.results.length).toBe(r.data.boks)
		expect(r.data.results.map((h: any) => h.id)).toContain(64024) // An-Magritt, tt0064024
	})
})

describe('regissøren fra kilden (punkt 481)', () => {
	it('filmen regissøren har laget med samme tittel kommer øverst', async () => {
		falskeKilder({}, {}, false, 'ny', { '7041889411993': 'X' })
		const r = await api('/api/admin/barcode/7041889411993', { cookie: egil })
		expect(r.data).toMatchObject({ product_title: 'X', source: 'Biblioteksentralen', director: 'Ole Giæver' })
		expect(r.data.results[0]).toMatchObject({ id: 5555, media_type: 'movie', title: 'X' })
		expect(r.data.results.map((h: any) => h.id)).not.toContain(5556)
	})
})
