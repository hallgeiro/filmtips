// Punkt 450: Rarewaves som supplement etter labelen og blu-ray.com (eieren 2026-12-28). Bare treff på strekkode.
import { env } from 'cloudflare:test'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DB, lagSkjema } from './hjelp'
import { rarewavesLabel, rarewavesLenke } from '../src/felles/butikk'
import { nattButikk } from '../src/ruter/utgaver'
import { skjemaKlart } from '../src/felles/skjema'

const forslag = (...urls: string[]) => Response.json({ resources: { results: { products: urls.map((url, i) => ({ title: `T${i}`, url: `${url}?_pos=${i + 1}` })) } } })

describe('rarewavesLenke', () => {
	it('treff bare når lenken begynner med strekkoden (også uten innledende null)', async () => {
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			expect(url.pathname).toBe('/search/suggest.json')
			return forslag('/products/5027035017853-the-eye', '/products/0715515286619-seven-samurai-3pc')
		})
		expect((await rarewavesLenke('715515286619'))?.toString()).toBe('https://www.rarewaves.com/products/0715515286619-seven-samurai-3pc')
		expect(await rarewavesLenke('5050582048995')).toBeNull()
		expect(await rarewavesLenke('123')).toBeNull()
		expect(await rarewavesLenke(null)).toBeNull()
		vi.restoreAllMocks()
	})
	it('labelen fra tittel eller tagger, aldri «rarewaves»', () => {
		expect(rarewavesLabel('Seven Samurai (Criterion Collection', [])).toBe('Criterion')
		expect(rarewavesLabel('Martyrs - The Masters of Cinema Series', [])).toBe('Masters of Cinema')
		expect(rarewavesLabel('The Thing', ['Arrow', 'Arrow Films', 'Blu-ray', 'Horrors'])).toBe('Arrow')
		expect(rarewavesLabel('Noe', ['Film & TV'])).toBe('')
	})
})

describe('Rarewaves i nattjobben', () => {
	// Nattjobben kjøres her uten en forespørsel først; i drift kjører scheduled() skjemaKlart før jobben (punkt 501)
	beforeAll(async () => (await lagSkjema(), await skjemaKlart(DB)))
	it('fyller bare det som mangler etter de andre kildene, én gang per utgave', async () => {
		const lib = (await DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type) VALUES ('Seven Samurai', 1954, 'DVD', 'Roy', 'movie') RETURNING id`).first<number>('id'))!
		const ed = (barcode: string | null, description: string | null, extras: string | null, note: string | null = null) =>
			DB.prepare(`INSERT INTO library_editions (library_id, format, label, barcode, description, extras, note) VALUES (?, 'DVD', 'Criterion', ?, ?, ?, ?) RETURNING id`)
				.bind(lib, barcode, description, extras, note)
				.first<number>('id')
		const mangler = (await ed('0715515286619', '–', null))! // blu-ray.com hadde ingen omtale
		const egen = (await ed('0715515286619', 'Min egen omtale.', null))! // har omtale, mangler ekstramateriale og forside
		const uten = (await ed(null, '–', null))! // ingen strekkode: ingen søk
		const ikkeProvd = (await ed('0715515286619', null, null, 'Kilde: https://www.blu-ray.com/movies/x/1/'))! // hovedkilden først
		const kall: string[] = []
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			kall.push(url.hostname + url.pathname)
			if (url.hostname === 'www.blu-ray.com') return new Response('nei', { status: 404 })
			if (url.pathname === '/search/suggest.json') return forslag('/products/0715515286619-seven-samurai-3pc')
			if (url.pathname === '/products/0715515286619-seven-samurai-3pc.json')
				return Response.json({ product: { title: 'Seven Samurai (Criterion Collection', tags: [], body_html: '<p>Omtale fra Criterion.</p>', images: [{ src: 'https://cdn.shopify.com/s/front.jpg' }] } })
			if (url.hostname === 'cdn.shopify.com') return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } })
			return new Response('ukjent', { status: 500 })
		})
		const r = await nattButikk(env as any, 80, 480_000, 0)
		expect(kall[0]).toBe('www.blu-ray.com/movies/x/1/') // blu-ray.com før Rarewaves
		expect(r.rarewaves).toBe(3)
		const desc = (id: number) => DB.prepare(`SELECT description FROM library_editions WHERE id = ?`).bind(id).first<string>('description')
		expect(await desc(mangler)).toBe('Omtale fra Criterion.')
		expect(await desc(egen)).toBe('Min egen omtale.') // det som står, endres ikke
		expect(await desc(ikkeProvd)).toBe('Omtale fra Criterion.')
		expect(await desc(uten)).toBe('–')
		const bilder = async (id: number) => (await (env as any).IMAGES.list({ prefix: `utgaver/${id}/` })).objects.map((o: any) => o.key.split('/').pop().split('-')[0]).sort()
		expect(await bilder(egen)).toEqual(['front', 'utfylt'])
		// Neste natt: prøves ikke igjen
		kall.length = 0
		expect((await nattButikk(env as any, 80, 480_000, 0)).rarewaves).toBe(0)
		expect(kall.filter((k) => k.startsWith('www.rarewaves.com'))).toEqual([])
		vi.restoreAllMocks()
	})
})
