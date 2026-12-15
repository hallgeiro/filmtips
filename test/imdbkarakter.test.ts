// IMDb-karakterer (punkt 295): datasettet leses som strøm, bare titler i appen og populære titler lagres, og /api/imdb
// slår opp IMDb-id hos TMDB for titler som mangler.
import { env } from 'cloudflare:test'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { parseRatings, refreshImdbRatings } from '../src/felles/imdb'
import { api, DB, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

const gz = (text: string) => new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
const TSV = 'tconst\taverageRating\tnumVotes\n' + 'tt0133093\t8.7\t2100000\n' + 'tt0000001\t5.7\t2200\n' + 'tt0000002\t6.1\t310\n' + 'tt0000003\t7.0\t15000\r\n' + 'tullball\n' + 'tt0000004\t9.9\t12'

let roy = ''
let admin = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	admin = await loggInnAdmin()
})
afterEach(() => vi.restoreAllMocks())

function mockFetch(dataset = TSV) {
	const real = globalThis.fetch
	const kall: string[] = []
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
		const url = new URL(typeof input === 'string' ? input : input.url)
		if (url.hostname === 'datasets.imdbws.com') return new Response(gz(dataset))
		if (url.hostname !== 'api.themoviedb.org') return real(input, init)
		kall.push(url.pathname)
		const id = Number(url.pathname.split('/')[3])
		const imdb = { 603: 'tt0133093', 11: 'tt0000002', 12: 'tt0000004' }[id] ?? null
		return new Response(JSON.stringify({ id, imdb_id: imdb }), { headers: { 'content-type': 'application/json' } })
	})
	return kall
}

describe('parseRatings', () => {
	it('tar med titler i appen og titler med mange stemmer, og hopper over overskrift og rare linjer', async () => {
		const rows = await parseRatings(gz(TSV), new Set(['tt0000002', 'tt0000004']), 10000)
		expect(rows).toEqual([
			['tt0133093', 8.7, 2100000],
			['tt0000002', 6.1, 310],
			['tt0000003', 7, 15000],
			['tt0000004', 9.9, 12],
		])
	})
	it('klarer linjer som er delt mellom to biter av strømmen', async () => {
		const enc = new TextEncoder()
		const deler = ['tt00000', '05\t7.5\t5\ntt0000006\t8', '.0\t6\n']
		const body = new ReadableStream({ start: (c) => (deler.forEach((d) => c.enqueue(enc.encode(d))), c.close()) }).pipeThrough(new CompressionStream('gzip'))
		expect(await parseRatings(body, new Set(['tt0000005', 'tt0000006']))).toEqual([
			['tt0000005', 7.5, 5],
			['tt0000006', 8, 6],
		])
	})
})

describe('IMDb-karakterer i appen', () => {
	it('admin henter IMDb-id for filmene i appen og leser datasettet; /api/imdb gir karakterene', async () => {
		const kall = mockFetch()
		await DB.prepare(`INSERT INTO watchlist (username, media_type, tmdb_id, title) VALUES ('Roy', 'movie', 11, 'A'), ('Roy', 'movie', 13, 'Uten IMDb')`).run()
		expect((await api('/api/admin/imdb/ids', { method: 'POST', body: {}, cookie: roy })).status).toBe(403)
		const ids = await api('/api/admin/imdb/ids', { method: 'POST', body: {}, cookie: admin })
		expect(ids.data).toEqual({ done: 2, left: 0 })
		const ref = await api('/api/admin/imdb/refresh', { method: 'POST', body: {}, cookie: admin })
		expect(ref.data).toEqual({ rows: 3, wanted: 1 }) // tt0133093 og tt0000003 (populære) + tt0000002 (i appen)
		const st = await api('/api/admin/imdb', { cookie: admin })
		expect(st.data).toMatchObject({ ratings: 3, ids: 1 })
		expect(st.data.fetched_at).toBeTruthy()
		// 603 er ikke i appen ennå: IMDb-id slås opp hos TMDB, og karakteren finnes fordi filmen er populær
		const r = await api('/api/imdb?k=movie:11,movie:13,movie:603,tull,tv:99', { cookie: roy })
		expect(r.data.ratings).toEqual({
			'movie:11': { imdb: 'tt0000002', rating: 6.1, votes: 310 },
			'movie:603': { imdb: 'tt0133093', rating: 8.7, votes: 2100000 },
		})
		expect(kall.filter((k) => k === '/3/movie/11/external_ids')).toHaveLength(1) // ikke hentet på nytt
		// Neste natt: 603 er nå kjent, og en film som får færre stemmer enn grensen beholdes fordi den er i imdb_ids
		await refreshImdbRatings(env as any)
		const n = await DB.prepare(`SELECT COUNT(*) AS n FROM imdb_ratings WHERE imdb_id LIKE 'tt%'`).first<{ n: number }>()
		expect(n!.n).toBe(3)
	})
	it('fjerner titler som har falt under grensen og ikke er i appen', async () => {
		mockFetch('tconst\taverageRating\tnumVotes\ntt0000003\t7.0\t900\n')
		await DB.prepare(`UPDATE imdb_ratings SET updated_at = datetime('now', '-1 day')`).run() // forrige natt
		await refreshImdbRatings(env as any)
		const r = await DB.prepare(`SELECT imdb_id FROM imdb_ratings WHERE imdb_id = 'tt0000003'`).first()
		expect(r).toBeNull()
		// Filmen i appen (tt0000002) beholdes selv om den ikke var med i datasettet denne gangen
		expect(await DB.prepare(`SELECT imdb_id FROM imdb_ratings WHERE imdb_id = 'tt0000002'`).first()).toBeTruthy()
	})
	it('lange lister (Stream): titler over grensen på 24 nye oppslag kommer i `pending` og hentes ved neste kall (punkt 328)', async () => {
		mockFetch()
		const keys = Array.from({ length: 30 }, (_, i) => `movie:${5000 + i}`)
		const r1 = await api(`/api/imdb?k=${keys.join(',')}`, { cookie: roy })
		expect(r1.data.pending).toHaveLength(6)
		expect(r1.data.pending).toEqual(keys.slice(24))
		const r2 = await api(`/api/imdb?k=${r1.data.pending.join(',')}`, { cookie: roy })
		expect(r2.data.pending).toEqual([])
	})
	it('nattjobben henter IMDb-id for titlene i Stream-katalogen også (punkt 328)', async () => {
		const kall = mockFetch()
		await DB.prepare(`INSERT INTO stream_titles (provider_id, media_type, tmdb_id, title, run_id) VALUES (8, 'movie', 12, 'Liten strømmefilm', 'x')`).run()
		const { backfillStreamImdbIds } = await import('../src/felles/imdb')
		expect(await backfillStreamImdbIds(env as any, 10)).toBe(1)
		expect(kall).toContain('/3/movie/12/external_ids')
		expect(await DB.prepare(`SELECT imdb_id FROM imdb_ids WHERE tmdb_id = 12`).first('imdb_id')).toBe('tt0000004')
	})
	it('krever innlogging', async () => {
		expect((await api('/api/imdb?k=movie:603')).status).toBe(401)
	})
})

// Punkt 300: IMDb-karakter i karaktermenyen i lister (imdb_rating på radene) og som nedtrekk i Søk
describe('IMDb-karakter som filter', () => {
	function mockTmdb() {
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } })
			if (url.pathname.startsWith('/3/search/'))
				return json({ page: 1, total_pages: 1, results: [{ id: 603, title: 'The Matrix', release_date: '1999-03-31' }, { id: 11, title: 'A', release_date: '1977-05-25' }] })
			if (url.pathname.endsWith('/external_ids')) return json({ imdb_id: null })
			if (url.pathname === '/3/movie/603') return json({ id: 603, title: 'The Matrix', release_date: '1999-03-31', genres: [{ id: 878, name: 'Science Fiction' }] })
			return json({})
		})
	}
	it('Vil se har imdb_rating på radene', async () => {
		const r = await api('/api/watchlist/Roy', { cookie: roy })
		const by = Object.fromEntries(r.data.results.map((f: any) => [f.tmdb_id, f.imdb_rating]))
		expect(by).toEqual({ 11: 6.1, 13: null })
	})
	it('Søk med tekst og IMDb-karakter gir bare treffene i intervallet, med karakteren på', async () => {
		mockTmdb()
		const alle = await api('/api/search?kinds=movie&q=matrix', { cookie: roy })
		expect(alle.data.results.map((h: any) => [h.id, h.imdb?.rating ?? null])).toEqual([
			[603, 8.7],
			[11, 6.1],
		])
		const best = await api('/api/search?kinds=movie&q=matrix&imdb=8-11', { cookie: roy })
		expect(best.data.results.map((h: any) => h.id)).toEqual([603])
	})
	it('Søk med bare IMDb-karakter viser titlene med best karakter (minst 1 000 stemmer)', async () => {
		mockTmdb()
		const r = await api('/api/search?kinds=movie&q=&imdb=7-11', { cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.results.map((h: any) => [h.id, h.title, h.imdb.rating])).toEqual([[603, 'The Matrix', 8.7]])
		expect(r.data.more).toBe(false)
	})
})
