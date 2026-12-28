// TV-sesonger som utgaver (punkt 487, eieren 2026-12-28): sesongen står i navnet på utgaven, og serien teller bare
// sesonger som er sendt (A Knight of the Seven Kingdoms stod med 2 sesonger før sesong 2 var sendt).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'
import { sendteSesonger, sesongerFra, sesongNavn } from '../src/felles/sesonger'

describe('sesonger i navnet', () => {
	it('leser vanlige skrivemåter', () => {
		expect(sesongerFra('Sesong 1')).toEqual({ alle: false, nr: [1] })
		expect(sesongerFra('Preacher Season 2')).toEqual({ alle: false, nr: [2] })
		expect(sesongerFra('Rome: Season 1-2')).toEqual({ alle: false, nr: [1, 2] })
		expect(sesongerFra('Sesong 1–3 og 5')).toEqual({ alle: false, nr: [1, 2, 3, 5] })
		expect(sesongerFra('Seasons 1 & 2')).toEqual({ alle: false, nr: [1, 2] })
		expect(sesongerFra('Hannibal: The Complete First, Second And Third Seasons')).toEqual({ alle: false, nr: [1, 2, 3] })
		expect(sesongerFra('Black Sails - the Complete Collection')).toEqual({ alle: true, nr: [] })
		expect(sesongerFra('Firefly: The Complete Series')).toEqual({ alle: true, nr: [] })
		expect(sesongerFra('Komplett serie')).toEqual({ alle: true, nr: [] })
	})
	it('gir null uten sesong', () => {
		expect(sesongerFra('Steelbook')).toBeNull()
		expect(sesongerFra('Twin Peaks: The entire mystery')).toBeNull()
		expect(sesongerFra('Criterion Collection #1072')).toBeNull()
		expect(sesongerFra('')).toBeNull()
	})
	it('skriver sesongene som tekst', () => {
		expect(sesongNavn([2])).toBe('Sesong 2')
		expect(sesongNavn([3, 1, 2, 4])).toBe('Sesong 1–4')
		expect(sesongNavn([1, 3, 5])).toBe('Sesong 1, 3 og 5')
		expect(sesongNavn([1, 2, 3, 5])).toBe('Sesong 1–3 og 5')
		expect(sesongNavn([])).toBe('')
	})
})

const knight = {
	number_of_seasons: 2,
	number_of_episodes: 12,
	last_episode_to_air: { season_number: 1, episode_number: 6, air_date: '2026-02-22' },
	next_episode_to_air: null,
	seasons: [
		{ season_number: 0, episode_count: 1, air_date: '2025-12-01' },
		{ season_number: 1, episode_count: 6, air_date: '2026-01-18' },
		{ season_number: 2, episode_count: 6, air_date: null },
	],
}

describe('sesonger som er sendt', () => {
	it('teller ikke en annonsert sesong', () => {
		expect(sendteSesonger(knight, '2026-12-28')).toMatchObject({ utgitt: 1, episoder: 6, kommer: { nr: 2, dato: null } })
	})
	it('sesong med dato fram i tid kommer, og telles når datoen er passert', () => {
		const d = { ...knight, seasons: knight.seasons.map((s) => (s.season_number === 2 ? { ...s, air_date: '2027-06-01' } : s)) }
		expect(sendteSesonger(d, '2026-12-28').kommer).toEqual({ nr: 2, dato: '2027-06-01' })
		const etter = { ...d, last_episode_to_air: { season_number: 2, episode_number: 3 } }
		expect(sendteSesonger(etter, '2027-06-20')).toMatchObject({ utgitt: 2, episoder: 9, kommer: null })
	})
	it('uten sesongliste brukes antallet fra TMDB som før', () => {
		expect(sendteSesonger({ number_of_seasons: 3, number_of_episodes: 24 })).toEqual({ utgitt: 3, episoder: 24, kommer: null })
	})
})

describe('utgaver for TV-serier', () => {
	let roy = ''
	let libId = 0
	beforeAll(async () => {
		await lagSkjema()
		roy = await loggInn('Roy')
		await DB.batch([
			DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('A Knight of the Seven Kingdoms', 2026, 'Blu-ray', 'Roy', 224372, 'tv')`),
			DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Deadwood: Season 2', 2005, 'DVD', 'Roy', 1406, 'tv')`),
			DB.prepare(`INSERT INTO film_info (media_type, tmdb_id, genres, director, runtime, seasons, episodes) VALUES ('tv', 224372, 'Drama', '', 60, 2, 12)`),
		])
		libId = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 224372`).first<number>('id'))!
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			const body = url.pathname.endsWith('/224372') ? knight : url.pathname.endsWith('/1406') ? { number_of_seasons: 3, number_of_episodes: 36 } : { cast: [], crew: [] }
			return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
		})
	})
	afterEach(() => {})

	it('serien teller bare sendte sesonger, og film_info rettes', async () => {
		const r = await api(`/api/library/${libId}/editions`, { cookie: roy })
		expect(r.data.serie).toMatchObject({ utgitt: 1, kommer: { nr: 2 } })
		expect(await DB.prepare(`SELECT seasons, episodes FROM film_info WHERE media_type = 'tv' AND tmdb_id = 224372`).first()).toEqual({ seasons: 1, episodes: 6 })
		const cr = await api(`/api/tv/224372/credits`, { cookie: roy })
		expect(cr.data).toMatchObject({ seasons: 1, episodes: 6, next_season: { nr: 2, dato: null } })
	})

	it('en ny sesong blir en utgave med sesongen, og serien kommer øverst i «Lagt til»', async () => {
		const r = await api(`/api/library/${libId}/editions`, { cookie: roy, body: { format: 'Blu-ray', label: 'HBO', edition: 'Sesong 1', barcode: '5051892254781' } })
		expect(r.status).toBe(200)
		expect(r.data.editions.at(-1)).toMatchObject({ edition: 'Sesong 1', sesonger: { alle: false, nr: [1] } })
		const dato = await DB.prepare(`SELECT added_date FROM library_editions WHERE id = ?`).bind(r.data.id).first<string>('added_date')
		expect(dato).toBe(new Date().toISOString().slice(0, 10))
	})

	it('sesongen leses fra tittelen når hver sesong ligger som egen rad (CLZ)', async () => {
		const id = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 1406`).first<number>('id'))!
		const r = await api(`/api/library/${id}/editions`, { cookie: roy })
		expect(r.data.editions[0]).toMatchObject({ virtual: true, sesonger: { alle: false, nr: [2] } })
		expect(r.data.serie).toMatchObject({ utgitt: 3, kommer: null })
		vi.restoreAllMocks()
	})
})

// Varsel om ny sesong (punkt 490): nattjobben husker sesongene som er sendt, og varsler eierne om en ny
describe('varsel om ny sesong', () => {
	it('første gang huskes sesongene, en ny sesong gir varsel til hver eier', async () => {
		await DB.batch([
			DB.prepare(`DELETE FROM library`),
			DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Knight', 2026, 'Blu-ray', 'Roy', 224372, 'tv'), ('Knight', 2026, 'DVD', 'Daniel', 224372, 'tv')`),
		])
		let svar: any = knight
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			return new Response(JSON.stringify({ name: 'A Knight of the Seven Kingdoms', poster_path: '/k.jpg', ...svar }), { headers: { 'content-type': 'application/json' } })
		})
		const { sjekkSesonger } = await import('../src/felles/varsler')
		const { env } = await import('cloudflare:test')
		expect(await sjekkSesonger(env as any, 400, '2026-12-28')).toEqual({ serier: 1, varsler: 0, feil: 0 })
		// Sesong 2 hadde premiere
		svar = { ...knight, last_episode_to_air: { season_number: 2, episode_number: 1 }, seasons: knight.seasons.map((s) => (s.season_number === 2 ? { ...s, air_date: '2027-06-01' } : s)) }
		expect(await sjekkSesonger(env as any, 400, '2027-06-02')).toEqual({ serier: 1, varsler: 2, feil: 0 })
		const v = await DB.prepare(`SELECT username, kind, media_type, title, detail FROM notices WHERE kind = 'sesong' ORDER BY username`).all()
		expect(v.results).toEqual([
			{ username: 'Daniel', kind: 'sesong', media_type: 'tv', title: 'A Knight of the Seven Kingdoms', detail: 'Sesong 2 hadde premiere på TV 01.06.2027' },
			{ username: 'Roy', kind: 'sesong', media_type: 'tv', title: 'A Knight of the Seven Kingdoms', detail: 'Sesong 2 hadde premiere på TV 01.06.2027' },
		])
		// Neste natt: ingen nye
		expect((await sjekkSesonger(env as any, 400, '2027-06-03')).varsler).toBe(0)
		vi.restoreAllMocks()
	})
})

// «Ikke utgitt på disk» (punkt 491): felles for serien, bare eieren av raden kan merke
describe('sesong ikke utgitt på disk', () => {
	it('eieren merker og fjerner, andre kan ikke', async () => {
		const roy = await loggInn('Roy')
		const daniel = await loggInn('Daniel')
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Dag', 2010, 'Blu-ray', 'Roy', 37016, 'tv')`).run()
		const id = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 37016`).first<number>('id'))!
		expect((await api(`/api/library/${id}/sesong-uten-disk`, { cookie: daniel, body: { season: 4 } })).status).toBe(403)
		const r = await api(`/api/library/${id}/sesong-uten-disk`, { cookie: roy, body: { season: 4, uten_disk: true } })
		expect(r.data).toEqual({ ok: true, uten_disk: [4] })
		expect((await api(`/api/library/${id}/editions`, { cookie: daniel })).data.uten_disk).toEqual([4])
		expect((await api(`/api/library/${id}/sesong-uten-disk`, { cookie: roy, body: { season: 4, uten_disk: false } })).data.uten_disk).toEqual([])
		expect((await api(`/api/library/${id}/sesong-uten-disk`, { cookie: roy, body: { season: 0 } })).status).toBe(400)
	})
})

// Semi-offisiell utgave (punkt 500): avkrysning lagres i library_editions.semi
describe('semi-offisiell utgave', () => {
	it('lagres, endres og vises', async () => {
		const roy = await loggInn('Roy')
		await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Fargo', 2014, 'Blu-ray', 'Roy', 60622, 'tv')`).run()
		const id = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 60622`).first<number>('id'))!
		const r = await api(`/api/library/${id}/editions`, { cookie: roy, body: { format: 'Blu-ray', edition: 'Sesong 1', country: 'Kina', semi: true } })
		expect(r.data.editions.at(-1)).toMatchObject({ edition: 'Sesong 1', country: 'Kina', semi: 1 })
		const u = await api(`/api/library/editions/${r.data.id}`, { method: 'PUT', cookie: roy, body: { format: 'Blu-ray', edition: 'Sesong 1', semi: false } })
		expect(u.data.editions.at(-1).semi).toBeNull()
	})
})
