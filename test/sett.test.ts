// «Sett» hentes side for side (punkt 182): sidene henger sammen, i samme rekkefølge som hele listen, med riktige totaler
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	const stmts = []
	for (let i = 1; i <= 30; i++) {
		stmts.push(DB.prepare(`INSERT INTO seen_films (tmdb_id, media_type, title, year, username, seen_at) VALUES (?, 'movie', ?, '2000', 'Roy', datetime('now', ?))`).bind(i, `Film ${i}`, `-${i} days`))
		if (i % 2) stmts.push(DB.prepare(`INSERT INTO ratings (tmdb_id, media_type, title, username, rating) VALUES (?, 'movie', ?, 'Roy', 7)`).bind(i, `Film ${i}`))
	}
	// En gammel film med ny visning skal komme øverst
	stmts.push(DB.prepare(`INSERT INTO viewings (tmdb_id, media_type, username, how, seen_on) VALUES (30, 'movie', 'Roy', 'kino', '2999-01-01')`))
	await DB.batch(stmts)
})

describe('Sett side for side', () => {
	it('første side + resten gir samme liste som alt på én gang', async () => {
		const alt = await api('/api/films/Roy', { cookie: roy })
		const side1 = await api('/api/films/Roy?limit=10', { cookie: roy })
		const resten = await api('/api/films/Roy?offset=10', { cookie: roy })
		const ids = (r: any) => (r.data.results as any[]).map((m) => m.tmdb_id)
		expect(ids(alt)).toHaveLength(30)
		expect(ids(side1)).toHaveLength(10)
		expect([...ids(side1), ...ids(resten)]).toEqual(ids(alt))
		expect(ids(alt)[0]).toBe(30) // siste visning teller
		expect(ids(alt)[1]).toBe(1)
		expect(side1.data.total).toBe(30)
		expect(side1.data.rated).toBe(15)
		expect(alt.data.results[0].viewings).toHaveLength(1)
	})
})
