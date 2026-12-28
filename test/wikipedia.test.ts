// Omtale fra Wikipedia (punkt 472): riktig artikkel via Wikidata (TMDB-id, så IMDb-id), norsk før engelsk.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { kortNed, nestenLik, sprakFor } from '../src/felles/wikipedia'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
})
afterEach(() => vi.restoreAllMocks())

const svar = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })

function falskNett(oppsett: { tmdbTreff?: string[]; imdbTreff?: string[]; imdb?: string; lang?: string; links?: Record<string, string>; tekst?: Record<string, string> }) {
	const real = globalThis.fetch
	const kall: string[] = []
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
		const url = new URL(typeof input === 'string' ? input : input.url)
		if (url.hostname === 'www.wikidata.org' && url.searchParams.get('list') === 'search') {
			const q = url.searchParams.get('srsearch') ?? ''
			kall.push(q)
			const treff = q.startsWith('haswbstatement:P345') ? (oppsett.imdbTreff ?? []) : (oppsett.tmdbTreff ?? [])
			return svar({ query: { search: treff.map((title) => ({ title })) } })
		}
		if (url.hostname === 'www.wikidata.org') {
			const qid = url.searchParams.get('ids')!
			const sitelinks = Object.fromEntries(Object.entries(oppsett.links ?? {}).map(([k, title]) => [k, { title }]))
			return svar({ entities: { [qid]: { sitelinks } } })
		}
		if (url.hostname.endsWith('.wikipedia.org')) {
			const lang = url.hostname.split('.')[0]
			const title = url.searchParams.get('titles') ?? ''
			kall.push(`${lang}:${title}`)
			const extract = oppsett.tekst?.[lang]
			return svar({ query: { pages: [extract ? { title, extract } : { title, missing: true }] } })
		}
		if (url.hostname === 'api.themoviedb.org') return svar({ original_language: oppsett.lang ?? 'en', external_ids: { imdb_id: oppsett.imdb ?? null } })
		return real(input, init)
	})
	return kall
}

describe('GET /api/movie/:id/wikipedia', () => {
	it('finner artikkelen via TMDB-id-en og gir norsk først, så engelsk', async () => {
		const kall = falskNett({
			tmdbTreff: ['Q1'],
			links: { nowiki: 'Ti kniver i hjertet', enwiki: 'Cross My Heart and Hope to Die', svwiki: 'Tio knivar' },
			tekst: { no: 'Ti kniver i hjertet er en norsk film fra 1994.', en: 'Cross My Heart and Hope to Die is a 1994 Norwegian film.' },
		})
		const r = await api('/api/movie/12345/wikipedia', { cookie: roy })
		expect(r.status).toBe(200)
		expect(r.data.via).toBe('tmdb')
		expect(r.data.omtaler.map((o: any) => o.lang)).toEqual(['no', 'en'])
		expect(r.data.omtaler[0]).toMatchObject({ title: 'Ti kniver i hjertet', url: 'https://no.wikipedia.org/wiki/Ti_kniver_i_hjertet' })
		expect(kall[0]).toBe('haswbstatement:P4947=12345')
	})
	it('bruker IMDb-id-en når Wikidata ikke har TMDB-id-en, og TV-serier bruker P4983', async () => {
		const kall = falskNett({ tmdbTreff: [], imdbTreff: ['Q2'], imdb: 'tt0109687', links: { enwiki: 'Some Show' }, tekst: { en: 'A show.' } })
		const r = await api('/api/tv/77/wikipedia', { cookie: roy })
		expect(r.data.via).toBe('imdb')
		expect(r.data.omtaler).toEqual([{ lang: 'en', title: 'Some Show', text: 'A show.', url: 'https://en.wikipedia.org/wiki/Some_Show' }])
		expect(kall.slice(0, 2)).toEqual(['haswbstatement:P4983=77', 'haswbstatement:P345=tt0109687'])
	})
	it('gir ingen omtale når flere oppføringer har samme id (usikkert) eller ingen finnes', async () => {
		falskNett({ tmdbTreff: ['Q1', 'Q2'], imdb: '' })
		const r = await api('/api/movie/5/wikipedia', { cookie: roy })
		expect(r.data).toEqual({ omtaler: [], via: null, lik_utgave: 0 })
	})
	it('henter svenske filmer fra svensk Wikipedia først, så norsk og engelsk', async () => {
		falskNett({ tmdbTreff: ['Q3'], lang: 'sv', links: { svwiki: 'Fanny och Alexander', nowiki: 'Fanny og Alexander', enwiki: 'Fanny and Alexander' }, tekst: { sv: 'Svensk.', no: 'Norsk.', en: 'English.' } })
		const r = await api('/api/movie/5961/wikipedia', { cookie: roy })
		expect(r.data.omtaler.map((o: any) => o.lang)).toEqual(['sv', 'no', 'en'])
	})
	it('tar ikke med en tekst som (nesten) står under en utgave av filmen', async () => {
		const tekst = 'Ti kniver i hjertet er en norsk dramafilm fra 1994 regissert av Marius Holst, basert på romanen til Lars Saabye Christensen om en gutt på Nordstrand.'
		const lib = await DB.prepare(`INSERT INTO library (title, year, formats, tmdb_id, media_type, owner) VALUES ('Ti kniver i hjertet', 1994, 'DVD', 4242, 'movie', 'Roy') RETURNING id`).first<number>('id')
		await DB.prepare(`INSERT INTO library_editions (library_id, format, description) VALUES (?, 'DVD', ?)`).bind(lib, tekst.replace('1994', '1994,')).run()
		falskNett({ tmdbTreff: ['Q4'], lang: 'no', links: { nowiki: 'Ti kniver i hjertet', enwiki: 'Cross My Heart and Hope to Die' }, tekst: { no: tekst, en: 'Cross My Heart and Hope to Die is a 1994 Norwegian drama film.' } })
		const r = await api('/api/movie/4242/wikipedia', { cookie: roy })
		expect(r.data.lik_utgave).toBe(1)
		expect(r.data.omtaler.map((o: any) => o.lang)).toEqual(['en'])
	})
	it('krever innlogging og gyldig id', async () => {
		expect((await api('/api/movie/5/wikipedia')).status).toBe(401)
		expect((await api('/api/movie/abc/wikipedia', { cookie: roy })).status).toBe(400)
	})
})

describe('sprakFor og nestenLik', () => {
	it('velger språk etter originalspråket', () => {
		expect(sprakFor('da')).toEqual(['da', 'no', 'en'])
		expect(sprakFor('no')).toEqual(['no', 'en'])
		expect(sprakFor('fr')).toEqual(['no', 'en'])
	})
	it('kjenner igjen nesten lik tekst, men ikke korte eller ulike', () => {
		const a = 'En ung mann reiser til byen for å finne sin forsvunne bror, og møter der en kvinne som forandrer alt i livet hans.'
		expect(nestenLik(a, a.replace('ung', 'ung,') + ' Filmen fikk gode kritikker.')).toBe(true)
		expect(nestenLik(a, 'En helt annen historie om to søstre som driver gård i Nord-Norge gjennom en lang og kald vinter med mye snø.')).toBe(false)
		expect(nestenLik('Kort tekst.', 'Kort tekst.')).toBe(false)
	})
})

describe('kortNed', () => {
	it('beholder avsnitt og kutter lange tekster ved en setningsslutt', () => {
		expect(kortNed('Første.\n\n  Andre <b>avsnitt</b>.')).toBe('Første.\n\nAndre avsnitt.')
		const lang = 'Dette er en setning. '.repeat(300)
		const kort = kortNed(lang)
		expect(kort.length).toBeLessThanOrEqual(4000)
		expect(kort.endsWith('.')).toBe(true)
	})
})
