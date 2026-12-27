// CLZ-eksporten med flere felt (punkt 435): strekkode, label fra tre felt, originaltittel, utgavedetaljer, ulik IMDb-id
// og forslag til box set (fra CLZ-filen og fra andre biblioteker).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { clzLabel } from '../src/felles/labelnavn'
import { clzDetaljer } from '../src/ruter/admin-bibliotek'
import { finnesFra, navnKey, sammeNavn } from '../src/ruter/boxset-forslag'
import { api, DB, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

// Rader som allerede er matchet, så importen ikke spør TMDB
async function film(owner: string, title: string, year: number, tmdb: number, extra = '') {
	const r = await DB.prepare(
		`INSERT INTO library (title, source_title, year, formats, owner, tmdb_id, media_type, match${extra ? ', ' + extra.split('=')[0] : ''})
		 VALUES (?, ?, ?, 'Blu-ray', ?, ?, 'movie', 'exact'${extra ? ', ?' : ''}) RETURNING id`,
	)
		.bind(title, title, year, owner, tmdb, ...(extra ? [extra.split('=')[1]] : []))
		.first<{ id: number }>()
	return r!.id
}

describe('label og detaljer fra CLZ', () => {
	it('Distributor først, så Title Extension og Tags når de er en kjent label', () => {
		expect(clzLabel('Criterion Collection', 'Arrow', '')).toBe('Criterion')
		expect(clzLabel('', 'Indicator', '')).toBe('Powerhouse Films')
		expect(clzLabel('', 'Randolph Scott Collection', 'Film Noir | Radiance film')).toBe('Radiance Films')
		expect(clzLabel('', 'Radiance ed.', 'Japanese film')).toBeNull()
		expect(clzLabel(null, '88 Films', null)).toBe('88 Films')
	})
	it('utgavedetaljer: bare det som sier noe', () => {
		expect(clzDetaljer({ edition: 'Single Disc', packaging: 'Keep Case', discs: '1', released: '2011', extras: '' })).toEqual({ edition: null, discs: null, released: '2011', extras: null, barcode: null })
		expect(clzDetaljer({ edition: 'Limited Edition', packaging: 'SteelBook™', discs: '2', extras: 'Booklet | Poster', barcode: '5 027035 015026' })).toEqual({
			edition: 'Limited Edition · SteelBook',
			discs: 2,
			released: null,
			extras: 'Booklet\nPoster',
			barcode: '5027035015026',
		})
	})
	it('samme box set med litt ulike navn', () => {
		expect(sammeNavn('Radical Japan: Survival And Desire', 'Radical Japan: Survival and Desire - Six Films by Shohei Imamura (UHD + BD LE)')).toBe(true)
		expect(sammeNavn('World Noir Vol 1', 'World Noir Vol 2')).toBe(false)
		expect(sammeNavn('The Human Condition Collection', 'Human Condition')).toBe(true)
		expect(navnKey('Zatoichi The Blind Swordsman Criterion Box set')).toBe('zatoichiblindswordsmancriterion')
	})
	it('et sett regnes som lagt inn når et box set har alle filmene, eller alle minus én', () => {
		const have = [{ name: 'Columbia Noir #3', ids: new Set([1, 2, 3, 4, 5, 6]) }]
		expect(finnesFra(have, 'Colombia Noir #3', [1, 2, 3, 4, 5, 6])).toBe(true)
		expect(finnesFra(have, '9 Movie Western Collection', [1, 2, 3, 7])).toBe(true)
		expect(finnesFra(have, 'Noe annet', [1, 7, 8])).toBe(false)
	})
})

describe('CLZ-import med flere felt', () => {
	let admin = ''
	let a = 0
	let b = 0
	beforeAll(async () => {
		await lagSkjema()
		admin = await loggInnAdmin()
		a = await film('Hallgeir', 'Classe tous risques CLZ', 1960, 501)
		b = await film('Hallgeir', 'Med strekkode', 1970, 502, 'barcode=111')
		await DB.prepare(`INSERT INTO library_editions (library_id, format, label) VALUES (?, 'Blu-ray', 'Criterion')`).bind(a).run()
		await DB.prepare(`INSERT INTO imdb_ids (media_type, tmdb_id, imdb_id) VALUES ('movie', 501, 'tt0053725'), ('movie', 502, 'tt0000002')`).run()
	})

	it('fyller strekkode, originaltittel og utgavedetaljer, og finner ulik IMDb-id', async () => {
		const r = await api('/api/admin/library/import', {
			cookie: admin,
			body: {
				items: [
					{ title: 'Classe tous risques CLZ', year: 1960, formats: 'Blu-ray', barcode: '5060974682874', original_title: 'Classe tous risques', imdb: 'https://www.imdb.com/title/tt0053725/?ref_=x', edition: 'Single Disc', packaging: 'Mediabook', discs: '2', extras: 'Booklet' },
					{ title: 'Med strekkode', year: 1970, formats: 'Blu-ray', barcode: '222', imdb: 'tt0000099', title_ext: 'Indicator' },
				],
			},
		})
		expect(r.status).toBe(200)
		expect(r.data.ulik).toEqual([{ id: b, title: 'Med strekkode', year: 1970, clz: 'tt0000099', app: 'tt0000002' }])
		expect(r.data.detaljer).toBe(1)
		const rows = (await DB.prepare(`SELECT id, barcode, original_title, distributor FROM library WHERE id IN (?, ?) ORDER BY id`).bind(a, b).all<any>()).results
		expect(rows).toEqual([
			{ id: a, barcode: '5060974682874', original_title: 'Classe tous risques', distributor: null }, // har utgave: utgiveren kommer derfra
			{ id: b, barcode: '111', original_title: null, distributor: 'Powerhouse Films' }, // strekkoden står, labelen fra Title Extension
		])
		const ed = await DB.prepare(`SELECT edition, discs, extras, barcode, label FROM library_editions WHERE library_id = ?`).bind(a).first<any>()
		expect(ed).toEqual({ edition: 'Mediabook', discs: 2, extras: 'Booklet', barcode: '5060974682874', label: 'Criterion' })
	})

	it('søket i biblioteket finner originaltittelen', async () => {
		await DB.prepare(`UPDATE library SET title = 'The Big Risk', source_title = 'The Big Risk' WHERE id = ?`).bind(a).run()
		const r = await api('/api/library?q=' + encodeURIComponent('classe tous'), { cookie: admin })
		expect(r.status).toBe(200)
		expect(r.data.results.map((x: any) => x.id)).toContain(a)
	})
})

describe('box set-forslag', () => {
	let admin = ''
	let roy = ''
	const h: number[] = []
	const r: number[] = []
	beforeAll(async () => {
		await lagSkjema()
		admin = await loggInnAdmin()
		roy = await loggInn('Roy')
		for (const [i, t] of ['Shinobi no mono', 'Shinobi 2', 'Shinobi 3'].entries()) h.push(await film('Hallgeir', t, 1962 + i, 900 + i))
		r.push(await film('Roy', 'Shinobi no mono', 1962, 900), await film('Roy', 'Shinobi 2', 1963, 901))
	})

	it('settene i CLZ-filen blir forslag til de er lagret', async () => {
		const sets = [{ name: 'Shinobi', format: 'Blu-ray Disc', tags: 'Radiance film', films: h.map((_, i) => ({ title: ['Shinobi no mono', 'Shinobi 2', 'Shinobi 3'][i], year: 1962 + i })).concat({ title: 'Mangler', year: 2000 }) }]
		const f = await api('/api/library/boxset-forslag/clz', { cookie: admin, body: { sets } })
		expect(f.status).toBe(200)
		expect(f.data.forslag).toHaveLength(1)
		expect(f.data.forslag[0]).toMatchObject({ name: 'Shinobi', label: 'Radiance Films', format: 'Blu-ray', library_ids: h, total: 4, missing: ['Mangler (2000)'] })
		const s = await api(`/api/library/${h[0]}/boxset`, { cookie: admin, body: { edition: 'Shinobi', label: 'Radiance Films', format: 'Blu-ray', library_ids: h } })
		expect(s.status).toBe(200)
		const igjen = await api('/api/library/boxset-forslag/clz', { cookie: admin, body: { sets } })
		expect(igjen.data.forslag).toEqual([])
	})

	it('andre brukere får forslag når de har minst to av filmene', async () => {
		const f = await api('/api/library/boxset-forslag', { cookie: roy })
		expect(f.status).toBe(200)
		expect(f.data.forslag).toHaveLength(1)
		// Fra den felles listen (CLZ-filen til Hallgeir), som har fire filmer
		expect(f.data.forslag[0]).toMatchObject({ key: 'shinobi', name: 'Shinobi', from: 'Hallgeir', library_ids: r, total: 4, missing: ['Shinobi 3 (1964)', 'Mangler (2000)'] })
		// Eieren av settet får det ikke foreslått
		expect((await api('/api/library/boxset-forslag', { cookie: admin })).data.forslag).toEqual([])
		const s = await api(`/api/library/${r[0]}/boxset`, { cookie: roy, body: { edition: 'Shinobi', label: 'Radiance Films', format: 'Blu-ray', library_ids: r } })
		expect(s.status).toBe(200)
		expect((await api('/api/library/boxset-forslag', { cookie: roy })).data.forslag).toEqual([])
	})

	it('den felles listen gir forslag uten at settet er lagret, og «nei» huskes', async () => {
		const egil = await loggInn('Egil')
		const e1 = await film('Egil', 'Zatoichi 1', 1962, 950)
		const e2 = await film('Egil', 'Zatoichi 2', 1962, 951)
		await DB.prepare(`INSERT INTO imdb_ids (media_type, tmdb_id, imdb_id) VALUES ('movie', 951, 'tt0951000')`).run()
		// Hallgeir har bare den ene filmen; settet lagres ikke hos ham, men havner i den felles listen
		await film('Hallgeir', 'Zatoichi 1', 1962, 950)
		const sets = [{ name: 'Zatoichi The Blind Swordsman Criterion Box set', format: 'Blu-ray Disc', distributor: 'Criterion', films: [{ title: 'Zatoichi 1', year: 1962 }, { title: 'Zatoichi to', year: 1962, imdb: 'tt0951000' }] }]
		expect((await api('/api/library/boxset-forslag/clz', { cookie: admin, body: { sets } })).status).toBe(200)
		let f = (await api('/api/library/boxset-forslag', { cookie: egil })).data.forslag
		expect(f.map((x: any) => [x.name, x.library_ids, x.label])).toEqual([['Zatoichi The Blind Swordsman Criterion Box set', [e1, e2], 'Criterion']])
		expect((await api('/api/library/boxset-forslag/svar', { cookie: egil, body: { key: f[0].key, svar: 'nei' } })).status).toBe(200)
		f = (await api('/api/library/boxset-forslag', { cookie: egil })).data.forslag
		expect(f).toEqual([])
		// En annen brukers import endrer ikke Hallgeirs sett i listen
		await api('/api/library/boxset-forslag/clz', { cookie: egil, body: { sets: [{ ...sets[0], distributor: 'Arrow' }] } })
		expect(await DB.prepare(`SELECT owner, label FROM boxset_katalog WHERE key = ?`).bind('zatoichiblindswordsmancriterion').first()).toEqual({ owner: 'Hallgeir', label: 'Criterion' })
	})

	it('krever innlogging', async () => {
		expect([401, 403]).toContain((await api('/api/library/boxset-forslag/clz', { body: { sets: [] } })).status)
		expect((await api('/api/library/boxset-forslag')).status).not.toBe(500)
	})
})

describe('importen kjenner igjen filmer med annen tittel (punkt 439)', () => {
	let admin = ''
	let dial = 0
	beforeAll(async () => {
		await lagSkjema()
		admin = await loggInnAdmin()
		dial = await film('Hallgeir', 'Dial M for Murder', 1954, 521)
		const head = await film('Hallgeir', 'Before Sunrise', 1995, 76)
		const e = await DB.prepare(`INSERT INTO library_editions (library_id, format, edition) VALUES (?, 'Blu-ray', 'Before Trilogy') RETURNING id`).bind(head).first<number>('id')
		await DB.prepare(`INSERT INTO edition_films (edition_id, library_id, ord) VALUES (?, ?, 0)`).bind(e, head).run()
		// Falsk TMDB: IMDb-id-en tt0046912 er film 521; alt annet gir ingen treff
		const real = globalThis.fetch
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
			const url = new URL(typeof input === 'string' ? input : input.url)
			if (url.hostname !== 'api.themoviedb.org') return real(input, init)
			const body = url.pathname === '/3/find/tt0046912' ? { movie_results: [{ id: 521, title: 'Dial M for Murder', release_date: '1954-05-29', poster_path: null }], tv_results: [] } : { results: [], movie_results: [], tv_results: [] }
			return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
		})
	})
	afterEach(() => vi.restoreAllMocks())

	it('legger formatet til i filmen som finnes, og lager ikke gamle box set som film', async () => {
		const r = await api('/api/admin/library/import', {
			cookie: admin,
			body: {
				items: [
					{ title: 'Dial M For Murder', year: 1954, formats: '4K UHD', imdb: 'tt0046912', barcode: '123' },
					{ title: 'Before Trilogy: Before Sunrise / Before Sunset / Before Midnight', year: 0, formats: 'Blu-ray' },
				],
			},
		})
		expect(r.status).toBe(200)
		expect(r.data).toMatchObject({ merged: 1, skipped_box: 1 })
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM library WHERE owner = 'Hallgeir' AND (title LIKE 'Dial M%' OR title LIKE 'Before Trilogy%')`).first<number>('n')).toBe(1)
		expect(await DB.prepare(`SELECT formats, barcode, title FROM library WHERE id = ?`).bind(dial).first()).toEqual({ formats: '4K UHD|Blu-ray', barcode: '123', title: 'Dial M for Murder' })
	})
})
