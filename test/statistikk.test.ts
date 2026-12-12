// Statistikk-dashboardet (punkt 187): /api/stats regner riktig for perioder, rekker, karakterer og sammenligning
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	const sett = (u: string, id: number, year: string) =>
		DB.prepare(`INSERT INTO seen_films (tmdb_id, media_type, title, year, username) VALUES (?, 'movie', ?, ?, ?)`).bind(id, `Film ${id}`, year, u)
	const visning = (u: string, id: number, dato: string, how: string | null = null) =>
		DB.prepare(`INSERT INTO viewings (tmdb_id, media_type, username, how, seen_on) VALUES (?, 'movie', ?, ?, ?)`).bind(id, u, how, dato)
	const kar = (u: string, id: number, r: number) =>
		DB.prepare(`INSERT INTO ratings (tmdb_id, media_type, title, username, rating) VALUES (?, 'movie', ?, ?, ?)`).bind(id, `Film ${id}`, u, r)
	await DB.batch([
		sett('Roy', 1, '1994'), sett('Roy', 2, '2010'), sett('Roy', 3, '1975'),
		visning('Roy', 1, '2025-06-01'), visning('Roy', 1, '2026-03-02', 'kino'), // gjensyn i 2026
		visning('Roy', 2, '2026-03-03'), visning('Roy', 3, '2026-03-04'), visning('Roy', 2, '2026-05-10'),
		kar('Roy', 1, 9), kar('Roy', 2, 6.5), kar('Roy', 3, 4),
		kar('Egil', 1, 3), kar('Egil', 2, 7),
		DB.prepare(`INSERT INTO library (title, year, formats, runtime, tmdb_id, owner) VALUES ('Film 1', 1994, '4K UHD|Blu-ray', 120, 1, 'Roy')`),
		DB.prepare(`INSERT INTO library (title, year, formats, runtime, tmdb_id, owner) VALUES ('Film 9', 2001, 'DVD', NULL, 9, 'Roy')`),
	])
})

describe('Statistikk', () => {
	it('krever innlogging', async () => {
		expect((await api('/api/stats')).status).toBe(401)
	})

	it('viser den innloggede når ingen er valgt, og hopper over ukjente navn', async () => {
		const r = await api('/api/stats?users=Ukjent', { cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.users.map((u: any) => u.name)).toEqual(['Roy'])
	})

	it('regner ut alle år', async () => {
		const u = (await api('/api/stats?users=Roy', { cookie: roy })).data.users[0]
		expect(u.films).toBe(3)
		expect(u.viewings).toBe(5)
		expect(u.rewatches).toBe(2)
		expect(u.decades).toEqual({ '1970': 1, '1990': 1, '2010': 1 })
		expect(u.ratings.count).toBe(3)
		expect(u.ratings.dist[5]).toBe(1) // 6,5 rundes ned til 6
		expect(u.top[0]).toMatchObject({ tmdb_id: 1, rating: 9 })
		expect(u.library).toMatchObject({ count: 2, seen: 1, minutes: 120, with_runtime: 1 })
		expect(u.library.formats).toEqual({ '4K UHD': 1, 'Blu-ray': 1, DVD: 1, Digital: 0 })
	})

	it('avgrenser til perioden, med rekker, ukedager og gjensyn', async () => {
		const u = (await api('/api/stats?users=Roy&from=2026-01-01&to=2026-12-31', { cookie: roy })).data.users[0]
		expect(u.films).toBe(3)
		expect(u.viewings).toBe(4)
		expect(u.rewatches).toBe(2) // film 1 (sett i 2025) og film 2 (to ganger i 2026)
		expect(u.streak_best).toBe(3) // 2.–4. mars
		expect(u.days_with_film).toBe(4)
		expect(u.weekday).toEqual([1, 1, 1, 0, 0, 0, 1]) // 2. mars 2026 er en mandag, 10. mai en søndag
		expect(u.how).toEqual({ kino: 1 })
		expect(u.months).toEqual({ '2026-03': 3, '2026-05': 1 })
		expect(u.age_avg).toBe(28.8) // (32 + 16 + 51 + 16) / 4, avrundet
	})

	it('sammenligner karakterer mellom personer', async () => {
		const r = (await api('/api/stats?users=Roy,Egil', { cookie: roy })).data
		expect(r.users.map((u: any) => u.name)).toEqual(['Roy', 'Egil'])
		expect(r.pairs).toEqual([{ a: 'Egil', b: 'Roy', common: 2, mad: 3.25 }])
		expect(r.disagreements[0]).toMatchObject({ tmdb_id: 1, spread: 6, ratings: { Roy: 9, Egil: 3 } })
	})
})
