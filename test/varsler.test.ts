// Varsel om nytt (punkt 421): nye utgaver av filmer på «Vil se» og kjøpeønsker, og nye filmer fra personer man følger
import { env } from 'cloudflare:test'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Bindings } from '../src/felles/typer'
import { shopOrigin } from '../src/felles/butikk'
import { filmtittel, formatAv, KILDER, lesBlurayRss, lesShopify, sjekkPersoner, sjekkUtgaver, sperrede, treff, type Onske } from '../src/felles/varsler'
import { fangedeFeil } from '../src/felles/nattrapport'
import { api, DB, lagSkjema, loggInn } from './hjelp'

const E = env as unknown as Bindings
let roy = ''
let egil = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	egil = await loggInn('Egil')
})
afterEach(() => vi.restoreAllMocks())

const RSS = `<?xml version="1.0"?><rss><channel><title>Blu-ray.com</title>
<item><title>The Gentlemen 4K (Blu-ray)</title><link>https://www.blu-ray.com/movies/The-Gentlemen-4K-Blu-ray/423458/</link>
<description>&lt;b&gt;&lt;font color="#666666"&gt;Lionsgate Films | 2019 | 113 mins | Rated R | Dec 22, 2026&lt;/font&gt;&lt;/b&gt;&lt;br&gt;&lt;br&gt;American expat</description></item>
<item><title>Hope (Blu-ray)</title><link>https://www.blu-ray.com/movies/Hope-Blu-ray/422980/</link>
<description>&lt;b&gt;Decal Releasing | 2026 | 157 mins | Rated R | Dec 22, 2026&lt;/b&gt;</description></item>
<item><title>Paris, Texas - The Criterion Collection 4K (Blu-ray)</title><link>https://www.blu-ray.com/movies/Paris-Texas-4K-Blu-ray/400001/</link>
<description>&lt;b&gt;Criterion | 1984 | 145 mins | Rated R | Jan 13, 2027&lt;/b&gt;</description></item>
</channel></rss>`

describe('varenavn', () => {
	it('finner filmtittel og format', () => {
		expect(filmtittel('The Gentlemen 4K')).toBe('The Gentlemen')
		expect(filmtittel('Wheels on Meals (Limited Edition) 4K UHD')).toBe('Wheels on Meals')
		expect(filmtittel('Scarlet Street (4K UHD and Blu-ray)')).toBe('Scarlet Street')
		expect(filmtittel('Paris, Texas - The Criterion Collection 4K')).toBe('Paris, Texas')
		expect(formatAv('Scarlet Street (4K UHD and Blu-ray)')).toBe('4K UHD')
		expect(formatAv('Charisma')).toBeNull()
	})
	it('leser Blu-ray.com og Shopify', () => {
		const v = lesBlurayRss(RSS)
		expect(v[0]).toEqual({ key: '423458', title: 'The Gentlemen', year: 2019, format: '4K UHD', label: 'Lionsgate Films', date: '2026-12-22', url: 'https://www.blu-ray.com/movies/The-Gentlemen-4K-Blu-ray/423458/' })
		expect(v[2]).toMatchObject({ title: 'Paris, Texas', year: 1984, label: 'Criterion', date: '2027-01-13' })
		const s = lesShopify({ products: [{ handle: 'night-tide', title: 'Night Tide (Limited Edition)', product_type: 'Blu-ray', created_at: '2026-12-20T10:00:00Z' }] }, 'https://www.radiancefilms.co.uk', 'Radiance Films')
		expect(s).toEqual([{ key: 'night-tide', title: 'Night Tide', year: null, format: 'Blu-ray', label: 'Radiance Films', date: '2026-12-20', url: 'https://www.radiancefilms.co.uk/products/night-tide' }])
	})
	it('88 Films leses fra myshopify.com, ikke rammen på 88films.co.uk (punkt 575)', () => {
		expect(KILDER.find((k) => k.id === '88films')!.url).toMatch(/^https:\/\/88-films\.myshopify\.com\/collections\/all\/products\.json/)
		expect(shopOrigin(new URL('https://www.88films.co.uk/products/x'))).toBe('https://88-films.myshopify.com')
		expect(shopOrigin(new URL('https://www.radiancefilms.co.uk/products/x'))).toBe('https://www.radiancefilms.co.uk')
	})
	it('treffer på tittel og år, ikke korte titler uten år', () => {
		const o = (title: string, year: number | null, kilde: 'watch' | 'buy' = 'watch'): Onske => ({ kilde, username: 'Roy', tmdb_id: year ?? 1, media_type: 'movie', title, en: null, year, poster_path: null, want_format: kilde === 'buy' ? '4K UHD' : null })
		const varer = [
			{ key: '1', title: 'Gentlemen', year: 2019, format: '4K UHD', label: 'Lionsgate', date: null, url: 'https://x/1', kilde: 'b' },
			{ key: '2', title: 'Heat', year: null, format: 'Blu-ray', label: 'X', date: null, url: 'https://x/2', kilde: 'b' },
			{ key: '3', title: 'Night Tide', year: null, format: 'Blu-ray', label: 'Radiance', date: null, url: 'https://x/3', kilde: 'b' },
		]
		const t = treff(varer, [o('The Gentlemen', 2019), o('The Gentlemen', 2019, 'buy'), o('Heat', 1995), o('Night Tide', 1961), o('The Gentlemen', 1950)])
		expect(t.map((x) => [x.title, x.detail])).toEqual([
			['The Gentlemen', '4K UHD fra Lionsgate · kjøpeønske (4K UHD)'],
			['Night Tide', 'Blu-ray fra Radiance · på Vil se'],
		])
	})
})

describe('nattjobben', () => {
	it('varsler nye utgaver én gang, og bare for den som vil ha filmen', async () => {
		await api('/api/watchlist', { body: { username: 'Roy', tmdb_id: 522627, title: 'The Gentlemen', year: 2019 }, cookie: roy })
		await api('/api/library/buy', { body: { tmdb_id: 655, title: 'Paris, Texas', year: 1984, format: '4K UHD', label: 'Criterion' }, cookie: egil })
		const hent = async () => new Response(RSS)
		const kilder = [{ id: 'bluray', navn: 'Blu-ray.com', url: 'https://www.blu-ray.com/rss/newreleasesfeed.xml', les: lesBlurayRss, grunnlinje: false }]
		const r = await sjekkUtgaver(E, kilder, hent as any)
		expect(r.bluray).toBe('3 varer, 3 nye, 2 varsler')
		expect((await sjekkUtgaver(E, kilder, hent as any)).bluray).toBe('3 varer, 0 nye, 0 varsler')
		const n = await api('/api/notices', { cookie: roy })
		expect(n.data.unread).toBe(1)
		expect(n.data.notices[0]).toMatchObject({ kind: 'edition', tmdb_id: 522627, title: 'The Gentlemen', detail: '4K UHD fra Lionsgate Films · 22.12.2026 · på Vil se', url: 'https://www.blu-ray.com/movies/The-Gentlemen-4K-Blu-ray/423458/' })
		expect((await api('/api/notices', { cookie: egil })).data.notices[0]).toMatchObject({ title: 'Paris, Texas', detail: '4K UHD fra Criterion · 13.01.2027 · kjøpeønske (4K UHD)' })
		await api('/api/notices/read', { body: { all: true }, cookie: roy })
		expect((await api('/api/notices?count=1', { cookie: roy })).data.unread).toBe(0)
	})
	it('en butikk som leses første gang, gir ingen varsler', async () => {
		const hent = async () => new Response(JSON.stringify({ products: [{ handle: 'the-gentlemen', title: 'The Gentlemen 4K UHD' }] }))
		const kilder = [{ id: 'prove', navn: 'Prøve', url: 'https://example.com/products.json', les: (b: string) => lesShopify(JSON.parse(b), 'https://example.com', 'Prøve'), grunnlinje: true }]
		expect((await sjekkUtgaver(E, kilder, hent as any)).prove).toBe('1 varer, 1 nye (første gang: bare lagret), 0 varsler')
	})
	it('en butikk som sperrer oss (401), står som «sperret» og gir ikke rød linje (punkt 604)', async () => {
		const hent = async () => new Response('Unauthorized', { status: 401 })
		const kilder = [{ id: 'vinegar', navn: 'Vinegar Syndrome', url: 'https://example.com/products.json', les: () => [], grunnlinje: true }]
		const r = await sjekkUtgaver(E, kilder, hent as any)
		expect(r.vinegar).toBe('sperret: HTTP 401')
		expect(sperrede(r, kilder)).toEqual(['Vinegar Syndrome (HTTP 401)'])
		expect(fangedeFeil({ utgaver: r })).toEqual([])
		// Andre feil er fortsatt røde
		const r2 = await sjekkUtgaver(E, kilder, (async () => new Response('', { status: 500 })) as any)
		expect(fangedeFeil({ utgaver: r2 })).toEqual(['utgaver vinegar: HTTP 500'])
	})
	it('følg en regissør: kommende filmer varsles, nye filmer senere også', async () => {
		const real = globalThis.fetch
		let crew = [
			{ id: 10, title: 'Gammel film', job: 'Director', release_date: '2001-05-01' },
			{ id: 11, title: 'Kommer snart', job: 'Director', release_date: '2099-01-01' },
			{ id: 12, title: 'Ikke regi', job: 'Producer', release_date: '2099-02-01' },
		]
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			return new Response(JSON.stringify({ cast: [], crew }), { headers: { 'content-type': 'application/json' } })
		})
		const f = await api('/api/follows', { body: { person_id: 525, name: 'Christopher Nolan', role: 'director' }, cookie: egil })
		expect(f.data).toMatchObject({ following: true, notices: 1 })
		expect((await api('/api/follows?person_id=525', { cookie: egil })).data.follows).toHaveLength(1)
		crew = [...crew, { id: 13, title: 'Ny uten dato', job: 'Director', release_date: '' }]
		const r = await sjekkPersoner(E)
		expect(r).toMatchObject({ personer: 1, varsler: 1, feil: 0 })
		const titler = (await api('/api/notices', { cookie: egil })).data.notices.map((n: any) => [n.title, n.detail])
		expect(titler.slice(0, 2)).toEqual([
			['Ny uten dato', 'Ny film (regi: Christopher Nolan) · dato ikke satt'],
			['Kommer snart', 'Ny film (regi: Christopher Nolan) · 01.01.2099'],
		])
		expect((await sjekkPersoner(E)).varsler).toBe(0)
		await api('/api/follows', { body: { person_id: 525, follow: false }, cookie: egil })
		expect((await api('/api/follows', { cookie: egil })).data.follows).toHaveLength(0)
	})
	it('uten innlogging: ingen varsler og ingen følging', async () => {
		expect((await api('/api/notices')).status).toBe(401)
		expect((await api('/api/follows', { body: { person_id: 1, name: 'X' } })).status).toBe(401)
	})
})
