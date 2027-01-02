// Plakater for filmer uten plakat (punkt 583): «Hent plakater» fra TMDB og «Last opp plakat» i filmvinduet.
import { SELF } from 'cloudflare:test'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { POSTER_RE } from '../src/felles/tmdb'
import { api, DB, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

let admin = ''
let roy = ''
let liste = 0
beforeAll(async () => {
	await lagSkjema()
	admin = await loggInnAdmin()
	roy = await loggInn('Roy')
	const r = await DB.prepare(`INSERT INTO film_lists (username, title) VALUES ('Hallgeir', 'Festival') RETURNING id`).first<{ id: number }>()
	liste = r!.id
	await DB.batch(
		[
			[958201, 'Med plakat hos TMDB', null],
			[958202, 'Uten plakat hos TMDB', null],
			[958203, 'Har plakat fra før', '/fra-for.jpg'],
			[-958204, 'Finnes ikke på TMDB', null],
		].map(([id, tittel, p], i) =>
			DB.prepare(`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, year, poster_path, position) VALUES (?, ?, 'movie', ?, '2009', ?, ?)`).bind(liste, id, tittel, p, i + 1),
		),
	)
})
afterEach(() => vi.restoreAllMocks())

const plakat = async (id: number) => (await DB.prepare(`SELECT poster_path p FROM film_list_items WHERE tmdb_id = ?`).bind(id).first<{ p: string | null }>())?.p
const lastOpp = (id: number, cookie: string, type = 'image/jpeg') =>
	SELF.fetch(`https://filmtips.test/api/admin/plakat/movie/${id}`, {
		method: 'POST',
		headers: { 'content-type': type, cookie, 'cf-connecting-ip': '10.255.255.1' },
		body: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
	})

describe('POST /api/admin/plakater/hent', () => {
	it('krever admin', async () => {
		expect((await api('/api/admin/plakater/hent', { body: {}, cookie: roy })).status).toBe(403)
	})
	it('fyller inn plakaten fra TMDB bare der den mangler', async () => {
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			const id = Number(url.pathname.split('/').pop())
			return Response.json({ id, title: 'X', poster_path: id === 958201 ? '/ny-plakat.jpg' : null, credits: { crew: [] } })
		})
		const r = await api('/api/admin/plakater/hent', { body: { etter: 958200 }, cookie: admin })
		expect(r.status).toBe(200)
		expect(r.data).toMatchObject({ sjekket: 2, fylt: 1, uten: ['movie/958202'], feilet: [], igjen: 0 })
		expect(await plakat(958201)).toBe('/ny-plakat.jpg')
		expect(await plakat(958202)).toBeNull()
		expect(await plakat(958203)).toBe('/fra-for.jpg')
		expect(await plakat(-958204)).toBeNull() // filmer uten TMDB slås ikke opp
	})
})

describe('Hent plakater når TMDB svarer med feil (punkt 585)', () => {
	it('prøver igjen, og teller filmer TMDB ikke svarte for som «feilet», ikke som uten plakat', async () => {
		await DB.prepare(`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, year, poster_path, position) VALUES (?, 958301, 'movie', 'Feiler én gang', '2009', NULL, 10), (?, 958302, 'movie', 'Feiler alltid', '2009', NULL, 11)`)
			.bind(liste, liste)
			.run()
		const real = globalThis.fetch
		let første = true
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			const id = Number(url.pathname.split('/').pop())
			if (id === 958302 || (id === 958301 && første)) {
				if (id === 958301) første = false
				return new Response('{}', { status: 429 })
			}
			return Response.json({ id, title: 'X', poster_path: '/etter-nytt-forsok.jpg', credits: { crew: [] } })
		})
		const r = await api('/api/admin/plakater/hent', { body: { etter: 958300 }, cookie: admin })
		expect(r.data).toMatchObject({ sjekket: 2, fylt: 1, uten: [], feilet: ['movie/958302'] })
		expect(await plakat(958301)).toBe('/etter-nytt-forsok.jpg')
		expect(await plakat(958302)).toBeNull()
	})
})

describe('Last opp plakat', () => {
	it('krever admin og et bilde', async () => {
		expect((await lastOpp(958202, roy)).status).toBe(403)
		expect((await lastOpp(958202, admin, 'text/plain')).status).toBe(400)
	})
	it('lagrer bildet, setter det inn der plakaten mangler og viser det', async () => {
		const res = await lastOpp(958202, admin)
		const data = (await res.json()) as { poster_path: string }
		expect(res.status).toBe(200)
		expect(data.poster_path).toMatch(/^\/api\/plakat\/movie\/958202\/\d+\.jpg$/)
		expect(POSTER_RE.test(data.poster_path)).toBe(true)
		expect(await plakat(958202)).toBe(data.poster_path)
		const bilde = await SELF.fetch(`https://filmtips.test${data.poster_path}`, { headers: { cookie: roy, 'cf-connecting-ip': '10.255.255.1' } })
		expect(bilde.status).toBe(200)
		expect(bilde.headers.get('content-type')).toBe('image/jpeg')
		expect(new Uint8Array(await bilde.arrayBuffer()).length).toBe(7)
	})
	it('bytter aldri ut en plakat fra TMDB', async () => {
		const res = await lastOpp(958203, admin)
		expect(res.status).toBe(200)
		expect(await plakat(958203)).toBe('/fra-for.jpg')
	})
	it('virker for filmer uten TMDB, og kan fjernes igjen', async () => {
		const res = await lastOpp(-958204, admin)
		const data = (await res.json()) as { poster_path: string }
		expect(await plakat(-958204)).toBe(data.poster_path)
		const r = await api('/api/admin/plakat/movie/-958204', { method: 'DELETE', cookie: admin })
		expect(r.status).toBe(200)
		expect(await plakat(-958204)).toBeNull()
		const borte = await SELF.fetch(`https://filmtips.test${data.poster_path}`, { headers: { cookie: roy, 'cf-connecting-ip': '10.255.255.1' } })
		expect(borte.status).toBe(404)
	})
})

// Plakat fra lenke (punkt 611): bilde fra DVDBeaver eller en side med og:image (Letterboxd)
describe('Plakat fra lenke', () => {
	const bildeSvar = () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9]), { headers: { 'content-type': 'image/jpeg' } })
	const falskNett = () => {
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname === 'www.dvdbeaver.com') return url.pathname.endsWith('.jpg') ? bildeSvar() : new Response('nei', { status: 404 })
			if (url.hostname === 'letterboxd.com')
				return new Response('<html><head><meta property="og:image" content="https://a.ltrbxd.com/p.jpg?v=1&amp;x=2"></head></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } })
			if (url.hostname === 'a.ltrbxd.com') return bildeSvar()
			if (url.hostname === 'example.com') return new Response('tekst', { headers: { 'content-type': 'text/plain' } })
			return real(input, init)
		})
	}
	it('krever admin og en gyldig lenke', async () => {
		expect((await api('/api/admin/plakat/movie/958202/lenke', { body: { url: 'https://www.dvdbeaver.com/a.jpg' }, cookie: roy })).status).toBe(403)
		expect((await api('/api/admin/plakat/movie/958202/lenke', { body: { url: 'ikke en lenke' }, cookie: admin })).status).toBe(400)
		expect((await api('/api/admin/plakat/movie/958202/lenke', { body: { url: 'file:///etc/passwd' }, cookie: admin })).status).toBe(400)
	})
	it('henter bildet fra DVDBeaver og setter det inn der plakaten mangler', async () => {
		falskNett()
		await DB.prepare(`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, position) VALUES (?, 958205, 'movie', 'Fra DVDBeaver', 9)`).bind(liste).run()
		const r = await api('/api/admin/plakat/movie/958205/lenke', { body: { url: 'https://www.dvdbeaver.com/film/cover.jpg' }, cookie: admin })
		expect(r.status).toBe(200)
		expect(r.data.poster_path).toMatch(/^\/api\/plakat\/movie\/958205\/\d+\.jpg$/)
		expect(await plakat(958205)).toBe(r.data.poster_path)
	})
	it('finner bildet på en Letterboxd-side (og:image)', async () => {
		falskNett()
		await DB.prepare(`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, position) VALUES (?, 958206, 'movie', 'Fra Letterboxd', 10)`).bind(liste).run()
		const r = await api('/api/admin/plakat/movie/958206/lenke', { body: { url: 'https://letterboxd.com/film/noe/' }, cookie: admin })
		expect(r.status).toBe(200)
		expect(await plakat(958206)).toBe(r.data.poster_path)
	})
	it('sier fra når lenken ikke gir et bilde', async () => {
		falskNett()
		const a = await api('/api/admin/plakat/movie/958202/lenke', { body: { url: 'https://example.com/x' }, cookie: admin })
		expect(a.status).toBe(400)
		const b = await api('/api/admin/plakat/movie/958202/lenke', { body: { url: 'https://www.dvdbeaver.com/mangler' }, cookie: admin })
		expect(b.status).toBe(400)
		expect(b.data.error).toContain('404')
	})
})
