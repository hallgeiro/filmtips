// Statistikk-dashboardet (punkt 189, 192 og 195): /api/stats regner riktig for perioder, rekker, karakterer og sammenligning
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
		// Spilletid, sjanger og regissør fra film_info (biblioteket vinner for film 1: 120 min)
		// Land, språk og TMDB-snitt (trinn 3): film 3 har for få stemmer til å sammenlignes med egen karakter
		DB.prepare(
			`INSERT INTO film_info (media_type, tmdb_id, genres, director, runtime, countries, language, vote, votes) VALUES
			 ('movie', 1, NULL, 'B', 999, 'US|GB', 'en', 7, 5000), ('movie', 2, 'Drama | Crime', 'A|B', 95, 'NO', 'no', 8, 300), ('movie', 3, 'Drama', NULL, 160, '', 'fr', 6, 10)`,
		),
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

	it('regner ut timer, lengde, sjangre og regissører (trinn 2)', async () => {
		const u = (await api('/api/stats?users=Roy', { cookie: roy })).data.users[0]
		expect(u.time).toMatchObject({ minutes: 120 + 95 + 160 + 120 + 95, films: 3, known: 3, avg: 125, buckets: [0, 1, 1, 1] })
		expect(u.time.longest).toMatchObject({ tmdb_id: 3, runtime: 160 })
		expect(u.time.shortest).toMatchObject({ tmdb_id: 2, runtime: 95 })
		expect(u.genres).toEqual({ known: 2, counts: { Drama: 2, 'Krim og thriller': 1 } }) // felles sjangre (punkt 327)
		expect(u.directors).toEqual([{ name: 'B', n: 2 }, { name: 'A', n: 1 }])
		const p = (await api('/api/stats?users=Roy&from=2026-01-01&to=2026-12-31', { cookie: roy })).data.users[0]
		expect(p.time.minutes).toBe(120 + 95 + 160 + 95) // hver visning i 2026
	})

	it('teller filmer som bare er krysset av som sett, men ikke etterregistrering (punkt 197)', async () => {
		const merk = (id: number, dag: string) =>
			DB.prepare(`INSERT INTO seen_films (tmdb_id, media_type, title, year, username, seen_at) VALUES (?, 'movie', ?, '2000', 'Daniel', ?)`).bind(id, `Film ${id}`, `${dag} 20:00:00`)
		await DB.batch([
			merk(1, '2026-11-23'), merk(2, '2026-11-23'), merk(5, '2025-01-01'),
			...Array.from({ length: 21 }, (_, i) => merk(100 + i, '2026-02-01')), // import: telles ikke i 2026
			DB.prepare(`INSERT INTO ratings (tmdb_id, media_type, title, username, rating) VALUES (1, 'movie', 'Film 1', 'Daniel', 8), (100, 'movie', 'Film 100', 'Daniel', 2)`),
		])
		const p = (await api('/api/stats?users=Daniel&from=2026-01-01&to=2026-12-31', { cookie: roy })).data.users[0]
		expect(p).toMatchObject({ films: 2, viewings: 0, days_with_film: 0, marked: 2, bulk_skipped: 21 })
		expect(p.time.minutes).toBe(120 + 95) // film 1 fra Roys bibliotek, film 2 fra film_info
		expect(p.ratings.count).toBe(1) // film 100 er fra importdagen
		expect(p.decades).toEqual({ '2000': 2 })
		const a = (await api('/api/stats?users=Daniel', { cookie: roy })).data.users[0]
		expect(a).toMatchObject({ films: 24, marked: 0 })
	})

	it('regner ut land, språk og smak mot TMDB (trinn 3)', async () => {
		const u = (await api('/api/stats?users=Roy', { cookie: roy })).data.users[0]
		expect(u.world).toEqual({ known: 2, countries: { US: 1, GB: 1, NO: 1 }, languages: { en: 1, no: 1, fr: 1 }, lang_known: 3 })
		expect(u.tmdb).toMatchObject({ known: 3, avg: 7, fame: [1, 1, 1, 0], rated: 2, mine: 7.8, theirs: 7.5, gems: [] })
		expect(u.tmdb.above.map((f: any) => [f.tmdb_id, f.mine, f.vote])).toEqual([[1, 9, 7]])
		expect(u.tmdb.below.map((f: any) => [f.tmdb_id, f.mine, f.vote])).toEqual([[2, 6.5, 8]])
	})

	it('lagrer mål for året og viser milepæler (punkt 199)', async () => {
		expect((await api('/api/stats/goal', { method: 'PUT', body: { year: 2026, films: 100 } })).status).toBe(401)
		expect((await api('/api/stats/goal', { method: 'PUT', body: { year: 1990, films: 100 }, cookie: roy })).status).toBe(400)
		expect((await api('/api/stats/goal', { method: 'PUT', body: { year: 2026, films: 100, hours: 200 }, cookie: roy })).status).toBe(200)
		const u = (await api('/api/stats?users=Roy&from=2026-01-01&to=2026-12-31', { cookie: roy })).data.users[0]
		expect(u.goal).toEqual({ year: 2026, films: 100, hours: 200 })
		expect(u.milestones).toMatchObject({ next: 100, reached: [{ n: 1, tmdb_id: 1, date: '2025-06-01' }] })
		const f = (await api('/api/stats?users=Roy&from=2025-01-01&to=2025-12-31', { cookie: roy })).data.users[0]
		expect(f.goal).toEqual({ year: 2025, films: null, hours: null })
		await api('/api/stats/goal', { method: 'PUT', body: { year: 2026, films: 0 }, cookie: roy })
		expect((await DB.prepare(`SELECT COUNT(*) n FROM stat_goals`).first<{ n: number }>())!.n).toBe(0)
	})

	it('viser hvor mye de valgte har sett av en liste, og Vil se på strømming (punkt 201)', async () => {
		const l = (await DB.prepare(`INSERT INTO film_lists (username, title, ranked) VALUES ('Egil', 'Topp 250', 1)`).run()).meta.last_row_id
		await DB.batch(
			Array.from({ length: 12 }, (_, i) =>
				DB.prepare(`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, position) VALUES (?, ?, 'movie', ?, ?)`).bind(l, i + 1, `Film ${i + 1}`, i + 1),
			),
		)
		const r = (await api(`/api/stats/list?users=Roy,Daniel&id=${l}`, { cookie: roy })).data
		expect(r.list).toMatchObject({ id: l, title: 'Topp 250', count: 12 })
		expect(r.users).toEqual([{ name: 'Roy', seen: 3 }, { name: 'Daniel', seen: 3 }]) // Roy 1–3, Daniel 1, 2, 5
		expect(r.unseen[0]).toMatchObject({ tmdb_id: 3, place: 3, seen_by: ['Roy'], missing: ['Daniel'] })
		expect(r.unseen.find((f: any) => f.tmdb_id === 1)).toBeUndefined()
		expect(r.unseen.length).toBe(10)
		await DB.prepare(`INSERT INTO watchlist (tmdb_id, media_type, title, username) VALUES (55, 'movie', 'Film 55', 'Roy')`).run()
		const s = (await api('/api/stats/streaming?users=Roy', { cookie: roy })).data
		expect(s).toMatchObject({ total: 1, checked: 1, services: [] }) // TMDB nås ikke i testene
	})
})
