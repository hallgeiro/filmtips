// Flere utgaver av samme film (punkt 348): utgavene under en bibliotekrad, sammendraget i library og tilgang.
import { SELF } from 'cloudflare:test'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
let daniel = ''
let libId = 0
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	daniel = await loggInn('Daniel')
	await DB.prepare(
		`INSERT INTO library (title, year, formats, distributor, barcode, owner, tmdb_id, media_type) VALUES ('Mulholland Dr.', 2001, '4K UHD|Blu-ray', 'Studio Canal', '5055201851231', 'Roy', 1018, 'movie')`,
	).run()
	libId = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 1018`).first<number>('id'))!
})

const libRow = () => DB.prepare(`SELECT formats, distributor FROM library WHERE id = ?`).bind(libId).first<{ formats: string; distributor: string }>()

describe('utgaver', () => {
	it('gammel rad blir én utgave med formatene, utgiveren og strekkoden', async () => {
		const r = await api(`/api/library/${libId}/editions`, { cookie: daniel })
		expect(r.status).toBe(200)
		expect(r.data.editions).toHaveLength(1)
		expect(r.data.editions[0]).toMatchObject({ format: '4K UHD|Blu-ray', label: 'StudioCanal', barcode: '5055201851231' })
		// Andre gang lages ingen ny
		expect((await api(`/api/library/${libId}/editions`, { cookie: daniel })).data.editions).toHaveLength(1)
	})

	it('eieren legger til Criterion-utgaven, og sammendraget i library følger med', async () => {
		const r = await api(`/api/library/${libId}/editions`, {
			cookie: roy,
			body: { format: '4K UHD|Blu-ray|VHS', label: 'Criterion', edition: 'Criterion Collection #1072', region: 'A', discs: '2', released: '2021', specs: 'Dolby Vision, DTS-HD MA 5.1', extras: 'Intervju med Lynch\nTrailer' },
		})
		expect(r.status).toBe(200)
		expect(r.data.editions).toHaveLength(2)
		expect(r.data.editions[1]).toMatchObject({ format: '4K UHD|Blu-ray', label: 'Criterion', discs: 2, released: '2021', extras: 'Intervju med Lynch\nTrailer' })
		expect(await libRow()).toEqual({ formats: '4K UHD|Blu-ray', distributor: 'StudioCanal / Criterion' })
	})

	it('andre kan ikke endre utgavene', async () => {
		expect((await api(`/api/library/${libId}/editions`, { cookie: daniel, body: { format: 'DVD' } })).status).toBe(403)
		const eid = (await api(`/api/library/${libId}/editions`, { cookie: roy })).data.editions[0].id
		expect((await api(`/api/library/editions/${eid}`, { method: 'DELETE', cookie: daniel })).status).toBe(403)
		expect((await api(`/api/library/editions/${eid}`, { method: 'PUT', cookie: daniel, body: { format: 'DVD' } })).status).toBe(403)
	})

	it('format må velges', async () => {
		expect((await api(`/api/library/${libId}/editions`, { cookie: roy, body: { format: 'VHS', label: 'X' } })).status).toBe(400)
	})

	it('endre og slette, men ikke den siste', async () => {
		const [a, b] = (await api(`/api/library/${libId}/editions`, { cookie: roy })).data.editions
		const r = await api(`/api/library/editions/${a.id}`, { method: 'PUT', cookie: roy, body: { ...a, format: 'Blu-ray', label: 'StudioCanal' } })
		expect(r.status).toBe(200)
		expect(await libRow()).toEqual({ formats: '4K UHD|Blu-ray', distributor: 'StudioCanal / Criterion' })
		expect((await api(`/api/library/editions/${a.id}`, { method: 'DELETE', cookie: roy })).status).toBe(200)
		expect(await libRow()).toEqual({ formats: '4K UHD|Blu-ray', distributor: 'Criterion' })
		expect((await api(`/api/library/editions/${b.id}`, { method: 'DELETE', cookie: roy })).status).toBe(400)
	})

	it('format lagt til på gammel måte blir en ny utgave, og «Fjern» tar formatet ut av utgavene', async () => {
		await DB.prepare(`UPDATE library SET formats = '4K UHD|Blu-ray|DVD' WHERE id = ?`).bind(libId).run()
		const r = await api(`/api/library/${libId}/editions`, { cookie: roy })
		expect(r.data.editions.map((e: any) => e.format)).toEqual(['4K UHD|Blu-ray', 'DVD'])
		expect((await api('/api/admin/library/remove', { cookie: roy, body: { id: libId, format: 'DVD' } })).status).toBe(200)
		expect((await api(`/api/library/${libId}/editions`, { cookie: roy })).data.editions.map((e: any) => e.format)).toEqual(['4K UHD|Blu-ray'])
		expect((await api('/api/admin/library/remove', { cookie: roy, body: { id: libId } })).status).toBe(200)
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM library_editions WHERE library_id = ?`).bind(libId).first<number>('n')).toBe(0)
	})

	it('farge/svart-hvitt lagres bare med kjente verdier', async () => {
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Nadja', 1994, '4K UHD', 'Roy', 5, 'movie')`).run()
		const id = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 5`).first<number>('id'))!
		const [v] = (await api(`/api/library/${id}/editions`, { cookie: roy })).data.editions
		expect(v).toMatchObject({ id: 0, virtual: true, format: '4K UHD' }) // punkt 433: ingen rad før den endres
		const m = await api(`/api/library/${id}/editions/materialize`, { cookie: roy, body: { format: v.format } })
		expect(m.status).toBe(200)
		const e = { ...v, id: m.data.id }
		const r = await api(`/api/library/editions/${e.id}`, { method: 'PUT', cookie: roy, body: { ...e, color: 'Svart-hvitt', discs: 1 } })
		expect(r.data.editions[0]).toMatchObject({ color: 'Svart-hvitt', discs: 1 })
		const x = await api(`/api/library/editions/${e.id}`, { method: 'PUT', cookie: roy, body: { ...e, color: 'Lilla' } })
		expect(x.data.editions[0].color).toBeNull()
	})
})

describe('box set (punkt 354)', () => {
	const ids: number[] = []
	beforeAll(async () => {
		for (const [t, y, tm] of [['Stolen Desire', 1958, 101], ['Pigs and Battleships', 1961, 102], ['The Insect Woman', 1963, 103]] as const) {
			await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES (?, ?, 'Blu-ray', 'Roy', ?, 'movie')`).bind(t, y, tm).run()
			ids.push((await DB.prepare(`SELECT id FROM library WHERE tmdb_id = ?`).bind(tm).first<number>('id'))!)
		}
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Annen', 2000, 'DVD', 'Daniel', 104, 'movie')`).run()
	})

	it('én utgave med flere filmer, vist i alle filmene, uten dobbel plate', async () => {
		// Filmene har fått sin automatiske utgave først (filmvinduet åpnet)
		for (const id of ids) await api(`/api/library/${id}/editions`, { cookie: roy })
		const ny = await api(`/api/library/${ids[0]}/editions`, { cookie: roy, body: { format: '4K UHD|Blu-ray', label: 'Radiance', edition: 'Radical Japan: Survival and Desire', barcode: '5060974684212', discs: 6 } })
		expect(ny.status).toBe(200)
		const box = await api(`/api/library/editions/${ny.data.id}/films`, { method: 'PUT', cookie: roy, body: { library_ids: [ids[1], ids[2]] } })
		expect(box.status).toBe(200)
		const ed = box.data.editions.find((e: any) => e.id === ny.data.id)
		expect(ed.films.map((f: any) => f.title)).toEqual(['Stolen Desire', 'Pigs and Battleships', 'The Insect Woman'])
		const insect = await api(`/api/library/${ids[2]}/editions`, { cookie: daniel })
		expect(insect.data.editions).toHaveLength(1) // den tomme automatiske utgaven er borte
		expect(insect.data.editions[0]).toMatchObject({ id: ny.data.id, edition: 'Radical Japan: Survival and Desire' })
		expect(insect.data.editions[0].films).toHaveLength(3)
		// Filmen box set står under, mister også sin tomme Blu-ray-utgave
		expect((await api(`/api/library/${ids[0]}/editions`, { cookie: roy })).data.editions.map((e: any) => e.id)).toEqual([ny.data.id])
		const lib = await DB.prepare(`SELECT formats, distributor FROM library WHERE id = ?`).bind(ids[2]).first()
		expect(lib).toEqual({ formats: '4K UHD|Blu-ray', distributor: 'Radiance Films' })
	})

	it('bare filmer fra samme bibliotek, og bare eieren', async () => {
		const eid = (await api(`/api/library/${ids[2]}/editions`, { cookie: roy })).data.editions[0].id
		const annen = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 104`).first<number>('id'))!
		expect((await api(`/api/library/editions/${eid}/films`, { method: 'PUT', cookie: roy, body: { library_ids: [annen] } })).status).toBe(400)
		expect((await api(`/api/library/editions/${eid}/films`, { method: 'PUT', cookie: daniel, body: { library_ids: [] } })).status).toBe(403)
	})

	it('slettes box set, får filmene en vanlig utgave igjen', async () => {
		const eid = (await api(`/api/library/${ids[2]}/editions`, { cookie: roy })).data.editions[0].id
		expect((await api(`/api/library/editions/${eid}`, { method: 'DELETE', cookie: roy })).status).toBe(200)
		const insect = await api(`/api/library/${ids[2]}/editions`, { cookie: roy })
		expect(insect.data.editions.map((e: any) => [e.format, e.films])).toEqual([['4K UHD|Blu-ray', undefined]])
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM edition_films`).first<number>('n')).toBe(0)
	})
})

describe('box set som eget valg (punkt 356)', () => {
	let insect = 0
	let pigs = 0
	beforeAll(async () => {
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('The Insect Woman 2', 1963, 'Blu-ray', 'Roy', 201, 'movie'), ('Pigs 2', 1961, 'Blu-ray', 'Roy', 202, 'movie')`).run()
		insect = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 201`).first<number>('id'))!
		pigs = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 202`).first<number>('id'))!
	})

	it('nytt box set med én film, så velge det fra en annen film', async () => {
		await api(`/api/library/${insect}/editions`, { cookie: roy }) // automatisk utgave først
		expect((await api(`/api/library/${insect}/boxset`, { cookie: roy, body: { format: 'Blu-ray' } })).status).toBe(400) // navn mangler
		const ny = await api(`/api/library/${insect}/boxset`, { cookie: roy, body: { edition: 'Radical Japan 2', label: 'Radiance', format: 'Blu-ray', barcode: '5060974684229' } })
		expect(ny.status).toBe(200)
		// Den tomme automatiske Blu-ray-utgaven er erstattet av box set
		expect(ny.data.editions).toHaveLength(1)
		expect(ny.data.editions[0]).toMatchObject({ edition: 'Radical Japan 2', label: 'Radiance Films' })
		expect(ny.data.editions[0].films.map((f: any) => f.title)).toEqual(['The Insect Woman 2'])

		const liste = await api('/api/library/boxsets?owner=Roy', { cookie: roy })
		expect(liste.data.boxsets.map((b: any) => b.edition)).toContain('Radical Japan 2')

		const j = await api(`/api/library/editions/${ny.data.id}/join`, { cookie: roy, body: { library_id: pigs } })
		expect(j.status).toBe(200)
		expect(j.data.editions).toHaveLength(1)
		expect(j.data.editions[0].films.map((f: any) => f.title)).toEqual(['The Insect Woman 2', 'Pigs 2'])
		expect((await api(`/api/library/editions/${ny.data.id}/join`, { cookie: daniel, body: { library_id: pigs } })).status).toBe(403)
	})

	it('ta en film ut av box set', async () => {
		const eid = (await api(`/api/library/${insect}/editions`, { cookie: roy })).data.editions[0].id
		const r = await api(`/api/library/editions/${eid}/leave`, { cookie: roy, body: { library_id: pigs } })
		expect(r.status).toBe(200)
		expect(r.data.editions.map((e: any) => [e.format, e.films])).toEqual([['Blu-ray', undefined]]) // vanlig utgave igjen
		const head = (await api(`/api/library/${insect}/editions`, { cookie: roy })).data.editions
		expect(head[0].films.map((f: any) => f.title)).toEqual(['The Insect Woman 2']) // fortsatt et box set
		// Den eneste filmen kan ikke tas ut; slett heller box setet
		expect((await api(`/api/library/editions/${eid}/leave`, { cookie: roy, body: { library_id: insect } })).status).toBe(400)
	})
})

describe('Box set-filter i Bibliotek (punkt 357)', () => {
	it('viser filmene som er i et box set', async () => {
		const r = await api('/api/library?owner=Roy&box=1&limit=200', { cookie: roy })
		const titles = r.data.results.map((m: any) => m.title)
		expect(titles).toContain('The Insect Woman 2')
		expect(titles).not.toContain('Pigs 2') // tatt ut igjen
		expect(titles).not.toContain('Nadja')
		expect(titles).not.toContain('Pigs and Battleships') // med i Radical Japan, men box setet står under Stolen Desire (én rad per box set)
	})
})

describe('bilder av utgaver og box set (punkt 358)', () => {
	const last = (eid: number, kind: string, cookie: string, type = 'image/jpeg', body: Uint8Array = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])) =>
		SELF.fetch(`https://filmtips.test/api/library/editions/${eid}/images?kind=${kind}`, { method: 'POST', headers: { 'content-type': type, cookie, 'cf-connecting-ip': '10.255.255.1' }, body })
	let eid = 0
	beforeAll(async () => {
		const insect = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 201`).first<number>('id'))!
		eid = (await api(`/api/library/${insect}/editions`, { cookie: roy })).data.editions[0].id
	})

	it('forside, bakside og andre; ny forside erstatter den gamle', async () => {
		expect((await last(eid, 'front', roy)).status).toBe(200)
		await new Promise((r) => setTimeout(r, 5))
		expect((await last(eid, 'front', roy)).status).toBe(200)
		expect((await last(eid, 'back', roy)).status).toBe(200)
		expect((await last(eid, 'other', roy)).status).toBe(200)
		const r = await last(eid, 'other', roy, 'image/png')
		const imgs = ((await r.json()) as any).images
		expect(imgs.map((i: any) => i.kind)).toEqual(['front', 'back', 'other', 'other'])
		const insect = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 201`).first<number>('id'))!
		const ed = (await api(`/api/library/${insect}/editions`, { cookie: daniel })).data.editions.find((e: any) => e.id === eid)
		expect(ed.images).toHaveLength(4)
		const bilde = await SELF.fetch(`https://filmtips.test${ed.images[0].url}`, { headers: { cookie: daniel, 'cf-connecting-ip': '10.255.255.1' } })
		expect(bilde.status).toBe(200)
		expect(bilde.headers.get('content-type')).toBe('image/jpeg')
		expect(new Uint8Array(await bilde.arrayBuffer())[0]).toBe(0xff)
	})

	it('bare eieren, bare bilder, og sletting', async () => {
		expect((await last(eid, 'front', daniel)).status).toBe(403)
		expect((await last(eid, 'front', roy, 'text/html')).status).toBe(400)
		expect((await last(eid, 'side', roy)).status).toBe(400)
		const insect = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 201`).first<number>('id'))!
		const ed = (await api(`/api/library/${insect}/editions`, { cookie: roy })).data.editions.find((e: any) => e.id === eid)
		expect((await api(ed.images[1].url, { method: 'DELETE', cookie: daniel })).status).toBe(403)
		const d = await api(ed.images[1].url, { method: 'DELETE', cookie: roy })
		expect(d.data.images.map((i: any) => i.kind)).toEqual(['front', 'other', 'other'])
	})
})

describe('box set i riktig rekkefølge og med navn i filteret (punkt 362)', () => {
	it('filmen box setet står under kan ha en plass midt i listen', async () => {
		const ids: number[] = []
		for (const [t, tm] of [['A1', 301], ['A2', 302], ['A3', 303]] as const) {
			await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES (?, 1960, 'Blu-ray', 'Roy', ?, 'movie')`).bind(t, tm).run()
			ids.push((await DB.prepare(`SELECT id FROM library WHERE tmdb_id = ?`).bind(tm).first<number>('id'))!)
		}
		// Box setet lages på A2, så A1 og A3 rundt
		const ny = await api(`/api/library/${ids[1]}/boxset`, { cookie: roy, body: { edition: 'Samlingen', format: 'Blu-ray' } })
		const r = await api(`/api/library/editions/${ny.data.id}/films`, { method: 'PUT', cookie: roy, body: { library_ids: ids } })
		expect(r.data.editions.find((e: any) => e.id === ny.data.id).films.map((f: any) => f.title)).toEqual(['A1', 'A2', 'A3'])
		// Legg til en film til: rekkefølgen beholdes
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('A4', 1960, 'Blu-ray', 'Roy', 304, 'movie')`).run()
		const a4 = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 304`).first<number>('id'))!
		const j = await api(`/api/library/editions/${ny.data.id}/join`, { cookie: roy, body: { library_id: a4 } })
		expect(j.data.editions[0].films.map((f: any) => f.title)).toEqual(['A1', 'A2', 'A3', 'A4'])
		// I Box set-filteret står box setet med navnet sitt og antallet filmer
		const f = await api('/api/library?owner=Roy&box=1&limit=200', { cookie: roy })
		const row = f.data.results.find((m: any) => m.id === ids[1])
		expect(row).toMatchObject({ box_name: 'Samlingen', box_n: 4 })
	})
})


describe('box set som egen enhet (punkt 370)', () => {
	it('eget box set-vindu med filmene, bildene og hvem som kan endre; forsiden for raden', async () => {
		const f = await api('/api/library?owner=Roy&box=1&limit=200', { cookie: roy })
		const row = f.data.results.find((m: any) => m.box_name === 'Samlingen')
		const info = JSON.parse(row.box_info)
		expect(info).toMatchObject({ format: 'Blu-ray' })
		const r = await api(`/api/library/boxset/${info.id}`, { cookie: daniel })
		expect(r.status).toBe(200)
		expect(r.data.boxset.edition).toBe('Samlingen')
		expect(r.data.boxset.films.map((x: any) => x.title)).toEqual(['A1', 'A2', 'A3', 'A4'])
		expect(r.data).toMatchObject({ owner: 'Roy', can_edit: false })
		expect((await api(`/api/library/boxset/${info.id}`, { cookie: roy })).data.can_edit).toBe(true)
		// En vanlig utgave er ikke et box set
		const vanlig = (await DB.prepare(`SELECT id FROM library_editions WHERE id NOT IN (SELECT edition_id FROM edition_films) LIMIT 1`).first<number>('id'))!
		expect((await api(`/api/library/boxset/${vanlig}`, { cookie: roy })).status).toBe(404)
		// Forsiden: 404 uten bilde, bildet når det finnes
		const front = (eid: number) => SELF.fetch(`https://filmtips.test/api/library/editions/${eid}/front`, { headers: { cookie: roy, 'cf-connecting-ip': '10.255.255.1' } })
		expect((await front(info.id)).status).toBe(404)
		await SELF.fetch(`https://filmtips.test/api/library/editions/${info.id}/images?kind=front`, {
			method: 'POST',
			headers: { 'content-type': 'image/png', cookie: roy, 'cf-connecting-ip': '10.255.255.1' },
			body: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
		})
		const b = await front(info.id)
		expect(b.status).toBe(200)
		expect(b.headers.get('content-type')).toBe('image/png')
		expect((await api(`/api/library/boxset/${info.id}`, { cookie: roy })).data.boxset.images[0].kind).toBe('front')
	})
})

describe('mer informasjon på box set (punkt 374)', () => {
	it('omtale, katalognummer, aldersgrense, år og opplag lagres og vises i box set-vinduet', async () => {
		const eid = (await DB.prepare(`SELECT id FROM library_editions WHERE edition = 'Samlingen'`).first<number>('id'))!
		const r = await api(`/api/library/editions/${eid}`, {
			method: 'PUT',
			cookie: roy,
			body: { format: 'Blu-ray', edition: 'Samlingen', description: 'Tre filmer.\nRestaurert i 4K.', catalog: 'RAD212UHDLE', cert: '18', years: '1958–1964', limited: 'Limited Edition of 5000 copies', released: '2026-11-30', extras: '* Intervju\n* Trailer' },
		})
		expect(r.status).toBe(200)
		const b = (await api(`/api/library/boxset/${eid}`, { cookie: daniel })).data.boxset
		expect(b).toMatchObject({ description: 'Tre filmer.\nRestaurert i 4K.', catalog: 'RAD212UHDLE', cert: '18', years: '1958–1964', limited: 'Limited Edition of 5000 copies', released: '2026-11-30' })
		expect(b.films).toHaveLength(4) // filmlisten røres ikke
	})
})

const BODY = `<p><strong>Radiance-settet</strong></p><p>En fin samling.</p><p>To filmer.</p><p><strong>BLU-RAY LIMITED EDITION BOX SET SPECIAL FEATURES:</strong></p><ul><li>4K restoration</li><li>Limited Edition of 3,000 copies, presented in a rigid box</li></ul><p>Members receive a 10% discount</p><p>Year: 1958-1964<br>Country: Japan<br>Cert: 18<br>Format: UHD + Blu-ray<br>Region: B<br>RAD212UHDLE<br>EAN: 5060974684212<br>Release date: 30/11/26</p><p>Press:</p><p>“Bra” - Avis</p>`
describe('opplysninger og bilder fra Radiance (punkt 377)', () => {
	it('fyller inn tomme felt og henter bildene for egne utgaver med produktlenke', async () => {
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('R1', 1960, 'Blu-ray', 'Roy', 501, 'movie')`).run()
		const lib = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 501`).first<number>('id'))!
		const ny = await api(`/api/library/${lib}/boxset`, { cookie: roy, body: { edition: 'Radiance-settet', format: 'Blu-ray', note: 'Radiance: https://www.radiancefilms.co.uk/products/test-le' } })
		const real = globalThis.fetch
		const kall: string[] = []
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname === 'www.radiancefilms.co.uk') {
				// Som den ekte butikken: 403 uten User-Agent
				if (!new Headers(init?.headers).get('user-agent')) return new Response('nei', { status: 403 })
				kall.push(url.pathname)
				return Response.json({ product: { title: 'Radiance-settet (LE)', body_html: BODY, images: [{ src: 'https://cdn.shopify.com/a.jpg' }, { src: 'https://cdn.shopify.com/b.png?v=1' }, { src: 'https://evil.example/c.jpg' }] } })
			}
			if (url.hostname === 'cdn.shopify.com') {
				kall.push(url.pathname + url.search)
				return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': url.pathname.endsWith('.png') ? 'image/png' : 'image/jpeg' } })
			}
			return real(input, init)
		})
		expect((await api('/api/library/shop-import', { method: 'POST', cookie: daniel })).data.images).toBe(0) // Daniel har ingen
		const r = await api('/api/library/shop-import', { method: 'POST', cookie: roy })
		vi.restoreAllMocks()
		expect(r.data).toMatchObject({ editions: 1, filled: 1, images: 2, left: 0 })
		expect(kall).toContain('/products/test-le.json')
		expect(kall).toContain('/a.jpg?width=1600')
		const b = (await api(`/api/library/boxset/${ny.data.id}`, { cookie: roy })).data.boxset
		expect(b.images.map((i: any) => i.kind)).toEqual(['front', 'other'])
		expect(b).toMatchObject({
			description: 'En fin samling.\n\nTo filmer.',
			extras: '4K restoration\nLimited Edition of 3,000 copies, presented in a rigid box',
			years: '1958–1964',
			country: 'Japan',
			cert: '18',
			region: 'B',
			catalog: 'RAD212UHDLE',
			barcode: '5060974684212',
			released: '2026-11-30',
			limited: 'Limited Edition of 3,000 copies',
		})
		// Andre gang: har bilder, så ingenting hentes
		expect((await api('/api/library/shop-import', { method: 'POST', cookie: roy })).data.editions).toBe(0)
	})
})

// Punkt 381: utgave fra butikklenke (Arrow-lignende side med JSON-LD og faktaboks, Eureka med WooCommerce-API)
const ARROW = `<html><head><meta property="og:image" content="https://main.thgimages.com/?url=https://static.thcdn.com/productimg/original/18186113-1.jpg&amp;width=1500">
<script type="application/ld+json">{"@type":"Product","name":"The Omega Man Limited Edition 4K UHD","description":"THE LAST MAN ON EARTH\\nGod film.\\nProduct Features\\n4K ULTRA HD LIMITED EDITION CONTENTS\\n\\n Brand new 4K restoration\\n Theatrical trailers"}</script></head>
<body><div>Run Time</div><div>98 MINS</div><div>Certificate</div><div>12</div><div>Theatrical Release Year</div><div>1971</div><div>Number of Discs</div><div>1</div><div>Region</div><div>Free</div>
<img src="https://static.thcdn.com/productimg/original/18186113-2.jpg"> {"barcode":[0,"5027035031507"]}</body></html>`
describe('utgave fra butikklenke (punkt 381)', () => {
	it('forhåndsviser og legger inn en utgave fra Arrow, og et box set fra Eureka', async () => {
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('The Omega Man', 1971, 'Blu-ray', 'Roy', 601, 'movie'), ('Kuo 1', 1977, 'Blu-ray', 'Roy', 602, 'movie'), ('Kuo 2', 1978, 'Blu-ray', 'Roy', 603, 'movie')`).run()
		const id = async (t: number) => (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = ?`).bind(t).first<number>('id'))!
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (!new Headers(init?.headers).get('user-agent') && url.hostname !== 'filmtips.test') return new Response('nei', { status: 403 })
			if (url.hostname === 'static.thcdn.com' || url.pathname.endsWith('.jpg')) return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } })
			if (url.hostname === 'www.arrowfilms.com') return new Response(ARROW, { headers: { 'content-type': 'text/html' } })
			if (url.hostname === 'www.criterion.com') return new Response('<title>Just a moment...</title>', { status: 403 })
			if (url.hostname === 'eurekavideo.co.uk' && url.pathname.startsWith('/wp-json/'))
				return Response.json([{ name: 'Deadly Masters: Four Films by Joseph Kuo', sku: 'EKA70511', description: '<p>Kuo var stor.</p>', images: [{ src: 'https://eurekavideo.co.uk/wp-content/uploads/a.jpg' }] }])
			if (url.hostname === 'eurekavideo.co.uk')
				return new Response('<link href="/wp-json/"><p>Special Features</p><p>Two discs</p><p>Interview</p><p>Technical Details</p><p>Year of Production</p><p>1977-1979</p><p>Disc Region</p><p>Region B</p><p>BBFC Certificate</p><p>18</p>', { headers: { 'content-type': 'text/html' } })
			return real(input, init)
		})
		const arrow = 'https://www.arrowfilms.com/p/4k/the-omega-man-limited-edition-4k-uhd/18186113/'
		expect((await api('/api/library/shop-preview', { method: 'POST', body: { url: arrow } })).status).toBe(401) // ikke innlogget
		expect((await api('/api/library/shop-preview', { method: 'POST', cookie: roy, body: { url: 'http://example.com/x' } })).status).toBe(400)
		expect((await api('/api/library/shop-preview', { method: 'POST', cookie: roy, body: { url: 'https://www.criterion.com/films/1' } })).data.error).toMatch(/stopper automatisk/)
		const p = (await api('/api/library/shop-preview', { method: 'POST', cookie: roy, body: { url: arrow } })).data
		expect(p).toMatchObject({ title: 'The Omega Man Limited Edition 4K UHD', label: 'Arrow', format: '4K UHD', edition: 'Limited Edition (4K UHD)' })
		expect(p.info).toMatchObject({ description: 'THE LAST MAN ON EARTH\nGod film.', extras: 'Brand new 4K restoration\nTheatrical trailers', cert: '12', years: '1971', discs: '1', region: 'Free', barcode: '5027035031507' })
		expect(p.images).toEqual(['https://static.thcdn.com/productimg/original/18186113-1.jpg', 'https://static.thcdn.com/productimg/original/18186113-2.jpg'])
		// Daniel kan ikke legge utgaver på Roys filmer
		expect((await api('/api/library/shop-add', { method: 'POST', cookie: daniel, body: { url: arrow, library_ids: [await id(601)], format: '4K UHD' } })).status).toBe(403)
		const a = await api('/api/library/shop-add', { method: 'POST', cookie: roy, body: { url: arrow, library_ids: [await id(601)], format: '4K UHD', label: 'Arrow Films', edition: p.edition } })
		expect(a.data).toMatchObject({ boxset: false, filled: 1, images: 2 })
		const ed = (await api(`/api/library/${await id(601)}/editions`, { cookie: roy })).data.editions.find((e: any) => e.id === a.data.id)
		expect(ed).toMatchObject({ format: '4K UHD', label: 'Arrow', cert: '12', years: '1971', discs: 1, barcode: '5027035031507', note: `Kilde: ${arrow}` })
		// Hent fra lenke på en utgave som finnes (punkt 382): egen omtale beholdes, tomme felt og bilder fylles inn
		const egen = await api(`/api/library/${await id(601)}/editions`, { method: 'POST', cookie: roy, body: { format: 'Blu-ray', label: 'Criterion', description: 'Egen tekst', note: 'Kjøpt 2020' } })
		expect((await api(`/api/library/editions/${egen.data.id}/shop`, { method: 'POST', cookie: daniel, body: { url: arrow } })).status).toBe(403)
		const h = (await api(`/api/library/editions/${egen.data.id}/shop`, { method: 'POST', cookie: roy, body: { url: arrow } })).data
		expect(h).toMatchObject({ images: 2, had_images: false })
		expect(h.fields).toBeGreaterThanOrEqual(5)
		const eg = (await api(`/api/library/${await id(601)}/editions`, { cookie: roy })).data.editions.find((e: any) => e.id === egen.data.id)
		expect(eg).toMatchObject({ label: 'Criterion', description: 'Egen tekst', cert: '12', years: '1971', note: `Kjøpt 2020\nKilde: ${arrow}` })
		// Ny henting legger bare til bildetyper utgaven mangler (punkt 386): forside og «annet» finnes, så ingen nye bilder
		const h2 = (await api(`/api/library/editions/${egen.data.id}/shop`, { method: 'POST', cookie: roy, body: { url: arrow } })).data
		expect(h2).toMatchObject({ images: 0, had_images: true, errors: [] })
		// Eureka med to filmer blir et box set
		const eu = 'https://eurekavideo.co.uk/movie/deadly-masters-four-films-by-joseph-kuo/'
		const b = await api('/api/library/shop-add', { method: 'POST', cookie: roy, body: { url: eu, library_ids: [await id(602), await id(603)], format: 'Blu-ray', label: 'Eureka', edition: 'Deadly Masters' } })
		vi.restoreAllMocks()
		expect(b.data).toMatchObject({ boxset: true, images: 1 })
		const box = (await api(`/api/library/boxset/${b.data.id}`, { cookie: roy })).data.boxset
		expect(box.films).toHaveLength(2)
		// Et årsspenn fra butikken beholdes for box set (punkt 389)
		expect(box).toMatchObject({ description: 'Kuo var stor.', catalog: 'EKA70511', years: '1977–1979', region: 'B', cert: '18', extras: 'Two discs\nInterview' })
	})
})

// Punkt 388: «Hent fra butikkene» hopper over en utgave når kallene for den feiler
describe('hopp over utgave etter feil (punkt 388)', () => {
	it('skip=1 merker den første utgaven som prøvd uten å hente', async () => {
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('The Dead Mother', 1993, 'Blu-ray', 'Roy', 888, 'movie')`).run()
		const lid = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 888`).first<number>('id'))!
		const ny = await api(`/api/library/${lid}/editions`, { method: 'POST', cookie: roy, body: { format: 'Blu-ray', label: 'Radiance', note: 'Kilde: https://www.radiancefilms.co.uk/products/x' } })
		const spy = vi.spyOn(globalThis, 'fetch')
		const r = (await api(`/api/library/shop-import?after=${ny.data.id - 1}&skip=1`, { method: 'POST', cookie: roy })).data
		const butikk = spy.mock.calls.filter(([u]: any[]) => String(typeof u === 'string' ? u : u.url).includes('radiancefilms')).length
		vi.restoreAllMocks()
		expect(butikk).toBe(0)
		expect(r).toMatchObject({ editions: 1, filled: 0, last_id: ny.data.id })
		expect(await DB.prepare(`SELECT description FROM library_editions WHERE id = ?`).bind(ny.data.id).first('description')).toBe('–')
	})
})

// Punkt 453: «Hent nå» på en utgave som venter på henting (labelens side først, blu-ray.com som utfylling)
describe('hent nå (punkt 454)', () => {
	it('henter tekst og bilder for én utgave med en gang, bare for eieren', async () => {
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Ghosts of Mars', 2001, 'Blu-ray', 'Roy', 10016, 'movie')`).run()
		const lid = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 10016 AND owner = 'Roy'`).first<number>('id'))!
		const ind = 'https://www.powerhousefilms.co.uk/products/ghosts-of-mars-bd'
		const ny = await api(`/api/library/${lid}/editions`, { method: 'POST', cookie: roy, body: { format: 'Blu-ray', label: 'Indicator', note: `Indicator: ${ind}` } })
		// Daniel har samme utgave (samme lenke) og får teksten med en gang (punkt 457)
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Ghosts of Mars', 2001, 'Blu-ray', 'Daniel', 10016, 'movie')`).run()
		const dlid = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 10016 AND owner = 'Daniel'`).first<number>('id'))!
		const dny = await api(`/api/library/${dlid}/editions`, { method: 'POST', cookie: daniel, body: { format: 'Blu-ray', note: `Indicator: ${ind}` } })
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.pathname.endsWith('.jpg')) return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } })
			if (url.hostname === 'www.powerhousefilms.co.uk')
				return Response.json({ product: { title: 'Ghosts of Mars (Blu-ray)', body_html: '<p>Carpenters Mars.</p>', images: [{ src: 'https://cdn.shopify.com/a.jpg' }] } })
			return real(input, init)
		})
		expect((await api(`/api/library/editions/${ny.data.id}/hent`, { method: 'POST', cookie: daniel })).status).toBe(403)
		const r = (await api(`/api/library/editions/${ny.data.id}/hent`, { method: 'POST', cookie: roy })).data
		vi.restoreAllMocks()
		expect(r).toMatchObject({ ok: true, errors: [] })
		const ed = (await api(`/api/library/${lid}/editions`, { cookie: roy })).data.editions.find((e: any) => e.id === ny.data.id)
		expect(ed.description).toBe('Carpenters Mars.')
		expect(ed.images.length).toBeGreaterThan(0)
		expect(await DB.prepare(`SELECT description FROM library_editions WHERE id = ?`).bind(dny.data.id).first('description')).toBe('Carpenters Mars.')
		// Uten lenke: feilmelding
		const uten = await api(`/api/library/${lid}/editions`, { method: 'POST', cookie: roy, body: { format: 'DVD' } })
		expect((await api(`/api/library/editions/${uten.data.id}/hent`, { method: 'POST', cookie: roy })).status).toBe(400)
	})
})
