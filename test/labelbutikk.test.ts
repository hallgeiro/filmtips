// Punkt 440: labelens egen nettside går foran blu-ray.com (Radiance, Indicator, Eureka, Arrow). Bare sikre treff.
import { env } from 'cloudflare:test'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DB, lagSkjema } from './hjelp'
import { arrowSok, labelLenker, labelTreff, type Produkt } from '../src/felles/labelbutikk'

const ph = (title: string, handle: string, tekst = ''): Produkt => ({ title, url: `https://www.powerhousefilms.co.uk/products/${handle}`, tekst })

describe('labelTreff', () => {
	const liste = [
		ph('COLUMBIA NOIR #5: HUMPHREY BOGART - LE', 'columbia-noir-5-humphrey-bogart-le', 'Dead Reckoning Knock on Any Door Tokyo Joe Sirocco'),
		ph('COLUMBIA NOIR #4 - LE', 'columbia-noir-4-le', 'Pushover The Brothers Rico'),
		ph('NIGHT OF THE DEMON - BD', 'night-of-the-demon-bd'),
		ph('NIGHT OF THE DEMON - LE', 'night-of-the-demon-le'),
		ph('NIGHT OF THE DEMON (ANNIVERSARY EDITION) - LE', 'night-of-the-demon-anniversary-edition-le'),
		ph('THE SWIMMER - BD', 'the-swimmer-bd'),
		ph('THE SWIMMER - LE', 'the-swimmer-le'),
		ph('MARLENE DIETRICH & JOSEF VON STERNBERG AT PARAMOUNT, 1930-1935 - LE', 'marlene-dietrich-le', 'Morocco Dishonored Shanghai Express'),
	]
	it('box set: navn og filmer stemmer', () => {
		expect(labelTreff('Columbia Noir #5: Humphrey Bogart', ['Dead Reckoning', 'Tokyo Joe', 'Sirocco'], liste)).toMatch(/columbia-noir-5/)
		expect(labelTreff('Marlene Dietrich * Josef Von Sternberg At Paramount 1930-1935', ['Morocco', 'Dishonored'], liste)).toMatch(/marlene-dietrich/)
	})
	it('filmene må stå i teksten', () => {
		expect(labelTreff('Columbia Noir #4', ['Walk a Crooked Mile', 'Chicago Syndicate', 'A Bullet Is Waiting'], liste)).toBeNull()
	})
	it('to ulike titler med samme navn er usikkert', () => {
		expect(labelTreff('Night of the Demon', [], liste)).toBeNull()
	})
	it('LE og vanlig er samme tittel: vanlig uten «LE» i navnet', () => {
		expect(labelTreff('The Swimmer', [], liste)).toMatch(/the-swimmer-bd$/)
		expect(labelTreff('The Swimmer (LE)', [], liste)).toMatch(/the-swimmer-le$/)
	})
	it('4K eller Blu-ray etter formatet', () => {
		const eu: Produkt[] = [
			{ title: 'Wheels on Meals (Limited Edition) 4K UHD', url: 'https://eurekavideo.co.uk/movie/wheels-4k/', tekst: '' },
			{ title: 'Wheels on Meals Blu-ray', url: 'https://eurekavideo.co.uk/movie/wheels-bd/', tekst: '' },
		]
		expect(labelTreff('Wheels on Meals', [], eu, '4K UHD')).toMatch(/wheels-4k/)
		expect(labelTreff('Wheels on Meals', [], eu, 'Blu-ray')).toMatch(/wheels-bd/)
	})
	it('Arrow: produkter fra søkesiden', () => {
		const html = '&quot;url&quot;:[0,&quot;/p/blu-ray/the-game-trilogy-blu-ray/15844400/&quot;],&quot;title&quot;:[0,&quot;The Game Trilogy Blu-ray&quot;]'
		const p = arrowSok(html)
		expect(p).toEqual([{ title: 'The Game Trilogy Blu-ray', url: 'https://www.arrowfilms.com/p/blu-ray/the-game-trilogy-blu-ray/15844400/', tekst: null }])
		expect(labelTreff('Game Trilogy', ['The Most Dangerous Game'], p, 'Blu-ray')).toBe(p[0].url)
	})
})

describe('labelLenker i nattjobben', () => {
	beforeAll(lagSkjema)
	it('bytter blu-ray.com-lenken med Indicator-siden, lar usikre stå', async () => {
		const lib = (t: string) => DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type) VALUES (?, 1950, 'Blu-ray', 'Roy', 'movie') RETURNING id`).bind(t).first<number>('id')
		const a = (await lib('Dead Reckoning'))!
		const b = (await lib('Tokyo Joe'))!
		const c = (await lib('Night of the Demon'))!
		const ed = (libId: number, edition: string, note: string | null) =>
			DB.prepare(`INSERT INTO library_editions (library_id, format, label, edition, note) VALUES (?, 'Blu-ray', 'Powerhouse Films', ?, ?) RETURNING id`).bind(libId, edition, note).first<number>('id')
		const box = (await ed(a, 'Columbia Noir #5: Humphrey Bogart', 'Kilde: https://www.blu-ray.com/movies/x/312990/'))!
		await DB.prepare(`INSERT INTO edition_films (edition_id, library_id, ord) VALUES (?, ?, 1), (?, ?, 2)`).bind(box, a, box, b).run()
		const usikker = (await ed(c, 'Blu-ray', null))!
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname === 'www.powerhousefilms.co.uk' && url.pathname === '/products.json')
				return Response.json({
					products: [
						{ title: 'COLUMBIA NOIR #5: HUMPHREY BOGART - LE', handle: 'columbia-noir-5-humphrey-bogart-le', body_html: '<p>DEAD RECKONING</p><p>TOKYO JOE</p>' },
						{ title: 'NIGHT OF THE DEMON - BD', handle: 'night-of-the-demon-bd' },
						{ title: 'NIGHT OF THE DEMON (ANNIVERSARY EDITION) - LE', handle: 'night-of-the-demon-anniversary-edition-le' },
					],
				})
			return new Response('nei', { status: 404 })
		})
		const r = await labelLenker(env as any)
		vi.restoreAllMocks()
		expect(r.Indicator).toEqual({ lagt: 1, usikre: 1 })
		expect(await DB.prepare(`SELECT note FROM library_editions WHERE id = ?`).bind(box).first<string>('note')).toBe(
			'Blu-ray.com: https://www.blu-ray.com/movies/x/312990/\nIndicator: https://www.powerhousefilms.co.uk/products/columbia-noir-5-humphrey-bogart-le',
		)
		expect(await DB.prepare(`SELECT note FROM library_editions WHERE id = ?`).bind(usikker).first<string>('note')).toBeNull()
	})
})
