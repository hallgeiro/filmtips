// Punkt 433 (eieren 2026-12-25, «forenkle og effektivisere utgaver og box set»): virtuelle utgaver i stedet for tomme rader,
// box set som flyttes i stedet for å forsvinne, gamle CLZ-box set som blir ekte box set, og henting fra butikk om natten.
import { env, SELF } from 'cloudflare:test'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'
import { nattButikk, speilUtgaver } from '../src/ruter/utgaver'

let roy = ''
let daniel = ''
const ny = async (title: string, tmdb: number, formats = 'Blu-ray', distributor: string | null = null) =>
	(await DB.prepare(`INSERT INTO library (title, year, formats, distributor, owner, tmdb_id, media_type) VALUES (?, 1960, ?, ?, 'Roy', ?, 'movie') RETURNING id`)
		.bind(title, formats, distributor, tmdb)
		.first<number>('id'))!
const rader = (id: number) => DB.prepare(`SELECT COUNT(*) AS n FROM library_editions WHERE library_id = ?`).bind(id).first<number>('n')
const libRow = (id: number) => DB.prepare(`SELECT formats, distributor FROM library WHERE id = ?`).bind(id).first<{ formats: string; distributor: string | null }>()

beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	daniel = await loggInn('Daniel')
})

describe('virtuelle utgaver (forslag 3)', () => {
	it('filmvinduet lager ingen rad; formatet vises som en virtuell utgave', async () => {
		const id = await ny('V1', 9001, '4K UHD|Blu-ray', 'Studio Canal')
		const r = await api(`/api/library/${id}/editions`, { cookie: daniel })
		expect(r.data.editions).toEqual([expect.objectContaining({ id: 0, virtual: true, format: '4K UHD|Blu-ray', label: 'StudioCanal' })])
		expect(await rader(id)).toBe(0)
	})

	it('ny utgave på film med label: den gamle blir en rad først, så den ikke slukes', async () => {
		const id = await ny('V2', 9002, '4K UHD|Blu-ray', 'Studio Canal')
		const r = await api(`/api/library/${id}/editions`, { cookie: roy, body: { format: '4K UHD|Blu-ray', label: 'Criterion' } })
		expect(r.status).toBe(200)
		expect(r.data.editions.map((e: any) => [e.label, !!e.virtual])).toEqual([
			['StudioCanal', false],
			['Criterion', false],
		])
		expect(await libRow(id)).toEqual({ formats: '4K UHD|Blu-ray', distributor: 'StudioCanal / Criterion' })
	})

	it('ny utgave på film uten opplysninger: ingen ekstra tom rad, og andre formater blir stående', async () => {
		const id = await ny('V3', 9003, 'Blu-ray|DVD')
		const r = await api(`/api/library/${id}/editions`, { cookie: roy, body: { format: 'Blu-ray', label: 'Arrow' } })
		expect(r.data.editions.map((e: any) => [e.format, e.label, !!e.virtual])).toEqual([
			['Blu-ray', 'Arrow', false],
			['DVD', null, true],
		])
		expect(await libRow(id)).toEqual({ formats: 'Blu-ray|DVD', distributor: 'Arrow' })
		// Slettes Arrow-utgaven, tar den Blu-ray med seg, men DVD-en blir stående
		const eid = r.data.editions[0].id
		expect((await api(`/api/library/editions/${eid}`, { method: 'DELETE', cookie: roy })).status).toBe(200)
		expect((await libRow(id))?.formats).toBe('DVD')
	})

	it('materialize gir en rad for den virtuelle utgaven, bare for eieren', async () => {
		const id = await ny('V4', 9004, 'DVD', 'Scanbox')
		expect((await api(`/api/library/${id}/editions/materialize`, { cookie: daniel, body: { format: 'DVD' } })).status).toBe(403)
		const m = await api(`/api/library/${id}/editions/materialize`, { cookie: roy, body: { format: 'DVD' } })
		expect(m.status).toBe(200)
		const igjen = await api(`/api/library/${id}/editions/materialize`, { cookie: roy, body: { format: 'DVD' } })
		expect(igjen.data.id).toBe(m.data.id) // ingen ny rad andre gang
		expect(await rader(id)).toBe(1)
		// Den eneste utgaven kan ikke slettes
		expect((await api(`/api/library/editions/${m.data.id}`, { method: 'DELETE', cookie: roy })).status).toBe(400)
	})
})

describe('box set flyttes i stedet for å forsvinne (forslag 4)', () => {
	let a = 0
	let b = 0
	let c = 0
	let eid = 0
	beforeAll(async () => {
		a = await ny('B1', 9101)
		b = await ny('B2', 9102)
		c = await ny('B3', 9103, 'DVD')
		const r = await api(`/api/library/${a}/boxset`, { cookie: roy, body: { edition: 'Trilogien', format: 'Blu-ray', library_ids: [a, b, c] } })
		eid = r.data.id
		await SELF.fetch(`https://filmtips.test/api/library/editions/${eid}/images?kind=front`, {
			method: 'POST',
			headers: { 'content-type': 'image/png', cookie: roy, 'cf-connecting-ip': '10.255.255.1' },
			body: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
		})
	})

	it('nytt box set kan få alle filmene med en gang', async () => {
		const bx = (await api(`/api/library/boxset/${eid}`, { cookie: roy })).data.boxset
		expect(bx.films.map((f: any) => f.title)).toEqual(['B1', 'B2', 'B3'])
		// B3 hadde DVD; den blir stående ved siden av box setet
		expect((await libRow(c))?.formats).toBe('Blu-ray|DVD')
	})

	it('hele filmlisten fra box set-vinduet: filmen det står under kan tas ut', async () => {
		const r = await api(`/api/library/editions/${eid}/films`, { method: 'PUT', cookie: roy, body: { library_ids: [b, c], all: true } })
		expect(r.status).toBe(200)
		const bx = (await api(`/api/library/boxset/${eid}`, { cookie: roy })).data.boxset
		expect(bx.library_id).toBe(b)
		expect(bx.films.map((f: any) => f.title)).toEqual(['B2', 'B3'])
		expect(bx.images.map((i: any) => i.kind)).toEqual(['front']) // bildet følger med
		// B1 er ute og beholder formatet som en vanlig (virtuell) utgave
		expect((await api(`/api/library/${a}/editions`, { cookie: roy })).data.editions.map((e: any) => [e.format, !!e.virtual])).toEqual([['Blu-ray', true]])
		expect((await api(`/api/library/editions/${eid}/films`, { method: 'PUT', cookie: roy, body: { library_ids: [], all: true } })).status).toBe(400)
	})

	it('«Ta filmen ut» virker også for filmen box setet står under', async () => {
		await api(`/api/library/editions/${eid}/join`, { cookie: roy, body: { library_id: a } })
		const r = await api(`/api/library/editions/${eid}/leave`, { cookie: roy, body: { library_id: b } })
		expect(r.status).toBe(200)
		const bx = (await api(`/api/library/boxset/${eid}`, { cookie: roy })).data.boxset
		expect(bx.library_id).not.toBe(b)
		expect(bx.films.map((f: any) => f.title).sort()).toEqual(['B1', 'B3'])
	})

	it('fjernes filmen box setet står under fra biblioteket, flyttes box setet', async () => {
		const bx = (await api(`/api/library/boxset/${eid}`, { cookie: roy })).data.boxset
		const anker = bx.library_id
		expect((await api('/api/admin/library/remove', { cookie: roy, body: { id: anker } })).status).toBe(200)
		const etter = await api(`/api/library/boxset/${eid}`, { cookie: roy })
		expect(etter.status).toBe(200)
		expect(etter.data.boxset.library_id).not.toBe(anker)
		expect(etter.data.boxset.films).toHaveLength(1)
		expect(etter.data.boxset.images).toHaveLength(1)
	})

	it('fjernes ett format fra en film, røres ikke box setet', async () => {
		const bx = (await api(`/api/library/boxset/${eid}`, { cookie: roy })).data.boxset
		await api('/api/admin/library/remove', { cookie: roy, body: { id: bx.library_id, format: 'DVD' } })
		expect((await api(`/api/library/boxset/${eid}`, { cookie: roy })).data.boxset.format).toBe('Blu-ray')
	})
})

describe('gamle CLZ-box set blir ekte box set (forslag 4)', () => {
	it('filmene kobles, coveret blir forsiden og den gamle raden forsvinner', async () => {
		const before = await ny('Before Sunrise', 76)
		const sunset = await ny('Before Sunset', 80)
		const clz = (await DB.prepare(
			`INSERT INTO library (title, year, formats, distributor, barcode, owner, collection, added_date) VALUES ('Before Trilogy: Criterion box set', 0, 'Blu-ray', 'Criterion', '715515', 'Roy', 1, 'Aug 09, 2018') RETURNING id`,
		).first<number>('id'))!
		await DB.prepare(`INSERT INTO covers (library_id, mime, data) VALUES (?, 'image/jpeg', ?)`).bind(clz, btoa('\xff\xd8\xff\x01')).run()
		expect((await api(`/api/library/${clz}/to-boxset`, { cookie: daniel, body: { library_ids: [before] } })).status).toBe(403)
		expect((await api(`/api/library/${clz}/to-boxset`, { cookie: roy, body: { library_ids: [] } })).status).toBe(400)
		const r = await api(`/api/library/${clz}/to-boxset`, { cookie: roy, body: { library_ids: [before, sunset] } })
		expect(r.status).toBe(200)
		const bx = (await api(`/api/library/boxset/${r.data.id}`, { cookie: roy })).data.boxset
		expect(bx).toMatchObject({ edition: 'Before Trilogy', label: 'Criterion', format: 'Blu-ray', barcode: '715515', added_date: 'Aug 09, 2018' })
		expect(bx.films.map((f: any) => f.title)).toEqual(['Before Sunrise', 'Before Sunset'])
		expect(bx.images.map((i: any) => i.kind)).toEqual(['front'])
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM library WHERE id = ?`).bind(clz).first<number>('n')).toBe(0)
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM covers WHERE library_id = ?`).bind(clz).first<number>('n')).toBe(0)
		// Bare rader merket som box set kan gjøres om
		expect((await api(`/api/library/${before}/to-boxset`, { cookie: roy, body: { library_ids: [sunset] } })).status).toBe(400)
	})
})

describe('henting fra butikk om natten (forslag 5)', () => {
	it('fyller utgaver med butikklenke som ikke er prøvd, og merker sider som feiler', async () => {
		const id = await ny('N1', 9301)
		const id2 = await ny('N2', 9302)
		const ok = await api(`/api/library/${id}/editions`, { cookie: roy, body: { format: 'Blu-ray', label: 'Radiance', note: 'Kilde: https://www.radiancefilms.co.uk/products/natt-le' } })
		const feil = await api(`/api/library/${id2}/editions`, { cookie: roy, body: { format: 'Blu-ray', label: 'Radiance', note: 'Kilde: https://www.radiancefilms.co.uk/products/finnes-ikke' } })
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname === 'www.radiancefilms.co.uk') {
				if (url.pathname.includes('finnes-ikke')) return new Response('nei', { status: 404 })
				return Response.json({ product: { title: 'Natt (LE)', body_html: '<p>Omtale om natten.</p><p>Year: 1960<br>Region: B</p>', images: [{ src: 'https://cdn.shopify.com/n.jpg' }] } })
			}
			if (url.hostname === 'cdn.shopify.com') return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } })
			return real(input, init)
		})
		const r = await nattButikk(env as any, 80, 480_000, 0)
		vi.restoreAllMocks()
		expect(r.editions).toBe(2)
		const a = await DB.prepare(`SELECT description, region FROM library_editions WHERE id = ?`).bind(ok.data.id).first<any>()
		expect(a).toMatchObject({ description: 'Omtale om natten.', region: 'B' })
		expect(await DB.prepare(`SELECT description FROM library_editions WHERE id = ?`).bind(feil.data.id).first<string>('description')).toBe('–')
		// Neste natt: ingenting igjen å hente
		expect((await nattButikk(env as any)).editions).toBe(0)
	})
})

describe('utfylling fra blu-ray.com (punkt 445)', () => {
	it('labelens side er hovedkilden, blu-ray.com fyller bare inn det som mangler', async () => {
		const { storeLinkIn, utfyllLenkeIn } = await import('../src/felles/butikk')
		const note = 'Blu-ray.com: https://www.blu-ray.com/movies/Natt-Blu-ray/123/\nIndicator: https://www.powerhousefilms.co.uk/products/natt-le'
		expect(storeLinkIn(note)?.hostname).toBe('www.powerhousefilms.co.uk')
		expect(utfyllLenkeIn(note)?.hostname).toBe('www.blu-ray.com')
		expect(utfyllLenkeIn('Kilde: https://www.blu-ray.com/movies/Natt-Blu-ray/123/')).toBeNull()

		const id = await ny('U1', 9311)
		const r0 = await api(`/api/library/${id}/editions`, { cookie: roy, body: { format: 'Blu-ray', label: 'Powerhouse Films', note } })
		const eid = r0.data.id
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname === 'www.powerhousefilms.co.uk')
				return Response.json({ product: { title: 'Natt (LE)', body_html: '<p>Omtale fra Indicator.</p>', images: [{ src: 'https://cdn.shopify.com/front.jpg' }] } })
			if (url.hostname === 'www.blu-ray.com')
				return new Response(
					'<html><head><title>Natt Blu-ray</title><meta property="og:image" content="https://images.static-bluray.com/movies/covers/123_front.jpg"></head><body>Region B<img src="https://images.static-bluray.com/movies/covers/123_front.jpg"><img src="https://images.static-bluray.com/movies/covers/123_back.jpg"></body></html>',
					{ headers: { 'content-type': 'text/html' } },
				)
			if (url.hostname === 'cdn.shopify.com' || url.hostname === 'images.static-bluray.com') return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } })
			return real(input, init)
		})
		const r = await nattButikk(env as any, 80, 480_000, 0)
		vi.restoreAllMocks()
		expect(r.utfylt).toBe(1)
		expect(await DB.prepare(`SELECT description FROM library_editions WHERE id = ?`).bind(eid).first<string>('description')).toBe('Omtale fra Indicator.')
		const keys = (await (env as any).IMAGES.list({ prefix: `utgaver/${eid}/` })).objects.map((o: any) => o.key.split('/').pop().split('-')[0])
		expect(keys.sort()).toEqual(['back', 'front', 'utfylt'])
		// Neste natt: utfyllingen er gjort og prøves ikke igjen
		expect((await nattButikk(env as any, 80, 480_000, 0)).utfylt).toBe(0)
	})
	it('store baksider fra blu-ray.com lagres (4,4 MB, Iron Monkey, punkt 604)', async () => {
		const note = 'Eureka: https://eurekavideo.co.uk/movie/apen-blu-ray/\nBlu-ray.com: https://www.blu-ray.com/movies/Apen-Blu-ray/201805/'
		const id = await ny('U603', 9603)
		const eid = (await api(`/api/library/${id}/editions`, { cookie: roy, body: { format: 'Blu-ray', label: 'Eureka', note } })).data.id
		await DB.prepare(`UPDATE library_editions SET description = 'Omtale fra Eureka.' WHERE id = ?`).bind(eid).run()
		await (env as any).IMAGES.put(`utgaver/${eid}/front-1700000000000.jpg`, new Uint8Array([1]), { httpMetadata: { contentType: 'image/jpeg' } })
		await (env as any).IMAGES.put(`utgaver/${eid}/other-1700000000001.jpg`, new Uint8Array([1]), { httpMetadata: { contentType: 'image/jpeg' } })
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname === 'www.blu-ray.com') {
				const img = (k: string) => `<img src="https://images.static-bluray.com/movies/covers/201805_${k}.jpg">`
				return new Response(`<html><head><title>Apen Blu-ray</title></head><body>Region B${['front', 'back', 'slip', 'slipback'].map(img).join('')}</body></html>`, { headers: { 'content-type': 'text/html' } })
			}
			if (url.hostname === 'images.static-bluray.com') {
				if (url.pathname.endsWith('_slipback.jpg')) return new Response('Not found', { status: 404 })
				return new Response(new Uint8Array(url.pathname.endsWith('_back.jpg') ? 4_396_115 : 10), { headers: { 'content-type': 'image/jpeg' } })
			}
			return real(input, init)
		})
		const r = await nattButikk(env as any, 80, 480_000, 0)
		vi.restoreAllMocks()
		expect(r.errors.filter((e: string) => e.startsWith(`${eid} `))).toEqual([])
		const keys = (await (env as any).IMAGES.list({ prefix: `utgaver/${eid}/` })).objects.map((o: any) => o.key.split('/').pop().split('-')[0])
		expect(keys.sort()).toEqual(['back', 'front', 'other', 'utfylt'])
	})
	it('en butikk som avviser oss, prøves ikke mer den natten og får ikke «–» (punkt 447)', async () => {
		await DB.prepare(`UPDATE library_editions SET description = 'x' WHERE description IS NULL`).run()
		const a = (await api(`/api/library/${await ny('U2', 9312)}/editions`, { cookie: roy, body: { format: 'Blu-ray', note: 'Kilde: https://www.blu-ray.com/movies/A-Blu-ray/1/' } })).data.id
		const b = (await api(`/api/library/${await ny('U3', 9313)}/editions`, { cookie: roy, body: { format: 'Blu-ray', note: 'Kilde: https://www.blu-ray.com/movies/B-Blu-ray/2/' } })).data.id
		let kall = 0
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname === 'www.blu-ray.com') return kall++, new Response('nei', { status: 403 })
			return real(input, init)
		})
		const r = await nattButikk(env as any, 80, 480_000, 0)
		vi.restoreAllMocks()
		expect(kall).toBe(1)
		expect(r.errors).toEqual([`${a}: HTTP 403`])
		const d = await DB.prepare(`SELECT id, description FROM library_editions WHERE id IN (?, ?) ORDER BY id`).bind(a, b).all()
		expect(d.results.map((x: any) => x.description)).toEqual([null, null])
		expect(await DB.prepare(`SELECT count FROM app_errors WHERE source = 'butikk-blu-ray.com-http-403'`).first('count')).toBe(1)
	})
})

describe('samme utgave i flere bibliotek (punkt 448)', () => {
	it('hentet tekst og bilder vises hos alle med samme butikklenke, egne opplysninger står', async () => {
		const note = 'Kilde: https://www.blu-ray.com/movies/Speil-Blu-ray/777/'
		const a = await ny('S1', 9411)
		const b = await ny('S2', 9412)
		const c2 = await ny('S3', 9413)
		const ea = (await DB.prepare(`INSERT INTO library_editions (library_id, format, note, description, extras) VALUES (?, 'Blu-ray', ?, 'Hentet omtale', 'Kommentarspor') RETURNING id`).bind(a, note).first<number>('id'))!
		const eb = (await DB.prepare(`INSERT INTO library_editions (library_id, format, note, description) VALUES (?, 'Blu-ray', ?, '–') RETURNING id`).bind(b, note).first<number>('id'))!
		const ec = (await DB.prepare(`INSERT INTO library_editions (library_id, format, note, description) VALUES (?, 'Blu-ray', ?, 'Egen tekst') RETURNING id`).bind(c2, note).first<number>('id'))!
		await (env as any).IMAGES.put(`utgaver/${ea}/front-1700000000000.jpg`, new Uint8Array([1, 2, 3]), { httpMetadata: { contentType: 'image/jpeg' } })
		expect(await speilUtgaver(env as any)).toBe(1)
		const rad = (id: number) => DB.prepare(`SELECT description, extras FROM library_editions WHERE id = ?`).bind(id).first<any>()
		expect(await rad(eb)).toEqual({ description: 'Hentet omtale', extras: 'Kommentarspor' })
		expect(await rad(ec)).toEqual({ description: 'Egen tekst', extras: null })
		const r = await api(`/api/library/${b}/editions`, { cookie: roy })
		const e = r.data.editions.find((x: any) => x.id === eb)
		expect(e.images.map((i: any) => i.url)).toEqual([`/api/library/edition-images/${ea}/front-1700000000000.jpg`])
		const f = await SELF.fetch(`https://x/api/library/editions/${eb}/front`, { headers: { cookie: roy } })
		expect(f.status).toBe(200)
		await f.arrayBuffer()
		// Egen bakside, men ingen forside: forsiden hentes likevel fra samme utgave (punkt 451)
		await (env as any).IMAGES.put(`utgaver/${eb}/back-1700000000001.jpg`, new Uint8Array([4]), { httpMetadata: { contentType: 'image/jpeg' } })
		const r2 = await api(`/api/library/${b}/editions`, { cookie: roy })
		expect(r2.data.editions.find((x: any) => x.id === eb).images.map((i: any) => i.kind)).toEqual(['front', 'back'])
		const f2 = await SELF.fetch(`https://x/api/library/editions/${eb}/front`, { headers: { cookie: roy } })
		expect(f2.status).toBe(200)
		await f2.arrayBuffer()
	})
})
