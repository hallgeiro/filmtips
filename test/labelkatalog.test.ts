// Utgaver fra labelkatalogen (punkt 423): Criterion fra Wikipedia, labelenes nettbutikker, oppslag og «Fra label»
import { env } from 'cloudflare:test'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { finnStrekkode, arrowListe, bfiListe, finnUtgivelser, indicatorListe, kinoLorberListe, warnerArchiveListe, KATALOGER, lesArrowKoder, hentStrekkoder, lesCriterionWiki, medEurekaLister, medLetterboxd, lesShopifyKatalog, lesVarekoder, lesWooKatalog, oppdaterKatalog, wikiTekst } from '../src/felles/labelkatalog'
import type { Bindings } from '../src/felles/typer'
import { api, DB, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

const E = env as unknown as Bindings

// Laget etter oppbygningen av «List of films in the Criterion Collection» (ikke kopiert)
const WIKI = `Innledning
==List of individually-released films==
{| class="wikitable sortable"
|-
! width="5%" | Spine!! width="20%" |Film!! width="10%"| Film Release Year !! width="10%" | Director!! Country!! Notes
|-
|-style="background-color:#FFFAE6
|1{{efn|name=fn19|Released on LaserDisc as Spine #25}}
|''[[La Grande Illusion|Grand Illusion]]''{{dagger|sup=yes}}
|1937
|{{sortname|Jean|Renoir}}
|France
|First<ref>Kilde</ref>
|-
|-style="background-color:#FBE9F7
|2
|''[[King Kong (1933 film)|King Kong]]''{{asterisk}}
|1933
|{{sortname|Merian|Cooper}}
|United States
|
|-
|1350
|''[[The Shining (film)|The Shining]]''
|1980
|{{sortname|Stanley|Kubrick}}
|United Kingdom
|
|-
|779
|data-sort-value="Mulholland"|''[[Mulholland Drive (film)|Mulholland Drive]]''
|2001
|{{sortname|David|Lynch}}
|United States
|
|}
==List of films released in box sets==
{| class="wikitable sortable"
|-
! width="5%" | Spine!! width="20%" |Name of box set
!Spine number (of film)
!Included films
!Year!! Director
!Country
!Notes
|-
| rowspan="2" |66
| rowspan="2" |The Orphic Trilogy
|67
|''{{sortname|The|Blood of a Poet}}''
|1930
| rowspan="2" |{{sortname|Jean|Cocteau}}
| rowspan="2" |France
| rowspan="2" |
|-
|68
|''[[Orpheus (film)|Orpheus]]''
|1950
|}
==List of films in the ''Eclipse'' series==
{| class="wikitable sortable"
|-
! width="5%" | Series
!Name of ''Eclipse'' series
!Included Films!! Year !! Director
|-
| rowspan="2" |1
| rowspan="2" |Early Bergman
|''[[Torment (1944 film)|Torment]]''
|1944
|[[Alf Sjöberg]]
|-
|''[[Crisis (1946 film)|Crisis]]''
|1946
|{{sortname|Ingmar|Bergman}}
|}
`

let roy = ''
let egil = ''
let libId = 0
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	egil = await loggInn('Egil')
	await api('/api/login-info') // kjører databaseendringene
	libId = (await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Ondskapens hotell', 1980, 'Blu-ray', 'Roy', 694, 'movie') RETURNING id`).first<{ id: number }>())!.id
	await DB.prepare(`INSERT OR REPLACE INTO title_en (kind, tmdb_id, title) VALUES ('movie', 694, 'The Shining')`).run()
})

describe('kildene', () => {
	it('rydder wikitekst', () => {
		expect(wikiTekst(`''[[The Shining (film)|The Shining]]''{{dagger|sup=yes}}<ref name=x/>`)).toBe('The Shining')
		expect(wikiTekst('{{sortname|Jean|Renoir}}')).toBe('Jean Renoir')
		expect(wikiTekst(`''{{sortname|The|Sweet Hereafter|The Sweet Hereafter (film)}}''`)).toBe('The Sweet Hereafter')
	})
	it('leser Criterion-tabellene med spine, box set, Eclipse og rowspan, uten LaserDisc-utgivelser', () => {
		const u = lesCriterionWiki(WIKI)
		expect(u.map((x) => [x.title, x.year, x.catalog, x.box, x.director, x.label])).toEqual([
			['Grand Illusion', 1937, 'Spine #1', null, 'Jean Renoir', 'The Criterion Collection'],
			['The Shining', 1980, 'Spine #1350', null, 'Stanley Kubrick', 'The Criterion Collection'],
			['Mulholland Drive', 2001, 'Spine #779', null, 'David Lynch', 'The Criterion Collection'],
			['The Blood of a Poet', 1930, 'Spine #67', 'The Orphic Trilogy', 'Jean Cocteau', 'The Criterion Collection'],
			['Orpheus', 1950, 'Spine #68', 'The Orphic Trilogy', 'Jean Cocteau', 'The Criterion Collection'],
			['Torment', 1944, 'Eclipse 1', 'Early Bergman', 'Alf Sjöberg', 'Eclipse (Criterion)'],
			['Crisis', 1946, 'Eclipse 1', 'Early Bergman', 'Ingmar Bergman', 'Eclipse (Criterion)'],
		])
	})
	it('legger til filmene fra Letterboxd-listen som Wikipedia mangler, uten dubletter (punkt 473)', () => {
		const wiki = lesCriterionWiki(WIKI)
		const u = medLetterboxd(wiki, [['Grand Illusion', 1938], ['The Shining', 1997], ['Zero for Conduct', 1933], ['Life of Brian', 1979]])
		expect(u.slice(wiki.length).map((x) => [x.key, x.title, x.year, x.catalog, x.label])).toEqual([
			['l:shining:1997', 'The Shining', 1997, null, 'The Criterion Collection'],
			['l:zero for conduct:1933', 'Zero for Conduct', 1933, null, 'The Criterion Collection'],
			['l:life of brian:1979', 'Life of Brian', 1979, null, 'The Criterion Collection'],
		])
	})
	it('Eurekas lister gir butikkvarene år og MoC-nummer, og filmene som mangler blir egne rader (punkt 474)', () => {
		const butikk = lesWooKatalog(
			[
				{ slug: 'metropolis', name: 'Metropolis', sku: 'EKA70001', permalink: 'https://eurekavideo.co.uk/movie/metropolis/' },
				{ slug: 'suntan', name: 'Suntan (Dual format)', sku: 'MON70276', permalink: 'https://eurekavideo.co.uk/movie/suntan/' },
			],
			'Eureka',
		)
		const u = medEurekaLister(butikk, [
			{ serie: 'moc', label: 'Masters of Cinema', rader: [['Metropolis', 1927, 'MoC Blu-ray #001', null], ['Tartuffe', 1925, 'MoC DVD #004', 'Early Murnau']] },
			{ serie: 'mon', label: 'Eureka', rader: [['Suntan', 2016, null, null]] },
		])
		expect(u.map((x) => [x.key, x.label, x.title, x.year, x.catalog, x.box, x.url])).toEqual([
			['metropolis', 'Eureka', 'Metropolis', 1927, 'EKA70001 · MoC Blu-ray #001', null, 'https://eurekavideo.co.uk/movie/metropolis/'],
			['suntan', 'Eureka', 'Suntan (Dual format)', 2016, 'MON70276', null, 'https://eurekavideo.co.uk/movie/suntan/'],
			['l:moc:tartuffe:1925', 'Masters of Cinema', 'Tartuffe', 1925, 'MoC DVD #004', 'Early Murnau', null],
		])
		// En ny lesing legger ikke nummeret til to ganger
		expect(medEurekaLister(u.slice(0, 1), [{ serie: 'moc', label: 'Masters of Cinema', rader: [['Metropolis', 1927, 'MoC Blu-ray #001', null]] }])[0].catalog).toBe('EKA70001 · MoC Blu-ray #001')
		expect(indicatorListe()[0]).toMatchObject({ key: 'l:indicator:christine:1983', label: 'Powerhouse Films', catalog: 'Indicator #001', format: null })
		expect(bfiListe().find((u) => u.title === 'Full Circle')).toMatchObject({ label: 'BFI', year: 1977 })
		expect(bfiListe()).toHaveLength(822)
		expect(warnerArchiveListe().find((u) => u.title === 'Wolfen')).toMatchObject({ label: 'Warner Archive', box: 'Horror 4-film pack', format: null })
		expect(warnerArchiveListe()).toHaveLength(669)
		expect(kinoLorberListe().find((u) => u.key === 'l:kino:hannibal:2001')).toBeTruthy()
		expect(kinoLorberListe().filter((u) => u.format === '4K UHD').length).toBeGreaterThan(0)
		expect(kinoLorberListe().some((u) => u.label === 'Raro Video')).toBe(true)
		expect(arrowListe().length).toBeGreaterThan(1000)
		expect(arrowListe()[0]).toMatchObject({ key: 'l:arrow:cocoanuts:1929', label: 'Arrow', title: 'The Cocoanuts', year: 1929, format: null, url: null })
	})
	it('leser butikkene og hopper over t-skjorter', () => {
		const s = lesShopifyKatalog(
			{ products: [{ handle: 'the-shining-le', title: 'The Shining (Limited Edition) 4K UHD', variants: [{ sku: 'RAD999' }], images: [{ src: 'https://cdn.shopify.com/x.jpg' }] }, { handle: 't', title: 'Logo T-Shirt' }] },
			'https://www.radiancefilms.co.uk',
			'Radiance Films',
		)
		expect(s).toEqual([{ key: 'the-shining-le', label: 'Radiance Films', title: 'The Shining', year: null, director: null, catalog: 'RAD999', box: null, format: '4K UHD', url: 'https://www.radiancefilms.co.uk/products/the-shining-le', image: 'https://cdn.shopify.com/x.jpg' }])
		const w = lesWooKatalog([{ slug: 'tabu-blu-ray', name: 'Tabu (Blu-ray)', sku: 'EKA70101', permalink: 'https://eurekavideo.co.uk/movie/tabu-blu-ray/', images: [] }], 'Eureka')
		expect(w[0]).toMatchObject({ title: 'Tabu', format: 'Blu-ray', catalog: 'EKA70101', image: null })
	})
})

describe('katalogen og «Fra label»', () => {
	const kilder = [
		{ id: 'criterion', navn: 'Criterion', sider: (n: number) => (n === 1 ? 'https://wiki' : null), les: lesCriterionWiki },
		{ id: 'radiance', navn: 'Radiance', sider: (n: number) => `https://shop/products.json?page=${n}`, les: (b: string) => lesShopifyKatalog(JSON.parse(b), 'https://www.radiancefilms.co.uk', 'Radiance Films') },
	]
	const hent = (shopify: any[]) =>
		(async (url: string) => {
			if (url === 'https://wiki') return new Response(WIKI)
			const side = Number(new URL(url).searchParams.get('page'))
			return new Response(JSON.stringify({ products: side === 1 ? shopify : [] }))
		}) as any

	it('fyller katalogen, og en ny lesing tar bort det som er borte', async () => {
		const r = await oppdaterKatalog(E, { alle: true, kilder, hent: hent([{ handle: 'shining', title: 'The Shining 4K UHD' }, { handle: 'tabu', title: 'Tabu' }]) })
		expect(r).toEqual({ criterion: '7 utgivelser', radiance: '2 utgivelser' })
		expect((await oppdaterKatalog(E, { kilder, hent: hent([]) })).criterion).toBe('oppdatert nylig')
		await new Promise((ok) => setTimeout(ok, 1100)) // nytt tidsstempel
		const r2 = await oppdaterKatalog(E, { alle: true, kilder, hent: hent([{ handle: 'shining', title: 'The Shining 4K UHD' }]) })
		expect(r2.radiance).toBe('1 utgivelser, 1 borte')
	})

	it('en butikk som sperrer oss, beholder det gamle og står som «sperret» (punkt 604)', async () => {
		const sperret = (async (url: string) => (url === 'https://wiki' ? new Response(WIKI) : new Response('', { status: 401 }))) as any
		const r = await oppdaterKatalog(E, { alle: true, kilder, hent: sperret })
		expect(r.radiance).toBe('sperret: HTTP 401')
		expect(await DB.prepare(`SELECT COUNT(*) n FROM label_releases WHERE source = 'radiance'`).first('n')).toBe(1)
	})

	it('filmvinduet finner utgivelsene på engelsk tittel og år, og eieren legger inn en', async () => {
		const r = await api(`/api/library/${libId}/label-releases`, { cookie: egil })
		expect(r.status).toBe(200)
		expect(r.data.releases.map((x: any) => [x.label, x.catalog, x.format, x.have])).toEqual([
			['Radiance Films', null, '4K UHD', false],
			['The Criterion Collection', 'Spine #1350', null, false],
		])
		const crit = r.data.releases.find((x: any) => x.label === 'The Criterion Collection')
		expect((await api(`/api/library/${libId}/label-releases/${crit.id}`, { cookie: egil, body: { format: 'Blu-ray' } })).status).toBe(403)
		expect((await api(`/api/library/${libId}/label-releases/${crit.id}`, { cookie: roy, body: {} })).data.error).toBe('Velg et format')
		const add = await api(`/api/library/${libId}/label-releases/${crit.id}`, { cookie: roy, body: { format: '4K UHD' } })
		expect(add.status).toBe(200)
		expect(add.data.editions.find((e: any) => e.catalog === 'Spine #1350')).toMatchObject({ format: '4K UHD', label: 'Criterion', catalog: 'Spine #1350', years: '1980', note: 'Kilde: https://en.wikipedia.org/wiki/List_of_films_in_the_Criterion_Collection' })
		const igjen = await api(`/api/library/${libId}/label-releases`, { cookie: roy })
		expect(igjen.data.releases.find((x: any) => x.id === crit.id).have).toBe(true)
		expect((await api(`/api/library/${libId}/label-releases/${crit.id}`, { cookie: roy, body: { format: '4K UHD' } })).data.error).toBe('Utgaven ligger allerede under filmen')
	})

	it('en rad fra Letterboxd-listen vises ikke når Wikipedia har filmen under en annen tittel (punkt 473)', async () => {
		await DB.prepare(
			`INSERT INTO label_releases (source, key, label, title, tkey, year) VALUES
			 ('criterion', 's:46:x:zero de conduite', 'The Criterion Collection', 'Zéro de conduite', 'zero de conduite', 1933),
			 ('criterion', 'l:zero for conduct:1933', 'The Criterion Collection', 'Zero for Conduct', 'zero for conduct', 1933),
			 ('criterion', 'l:life of brian:1979', 'The Criterion Collection', 'Life of Brian', 'life of brian', 1979)`,
		).run()
		expect((await finnUtgivelser(DB, ['Zero for Conduct', 'Zéro de conduite'], 1933)).map((r) => r.key)).toEqual(['s:46:x:zero de conduite'])
		expect((await finnUtgivelser(DB, ['Life of Brian'], 1979)).map((r) => r.key)).toEqual(['l:life of brian:1979'])
		await DB.prepare(`DELETE FROM label_releases WHERE key IN ('s:46:x:zero de conduite', 'l:zero for conduct:1933', 'l:life of brian:1979')`).run()
	})
	it('en kilde som bare er en liste, fylles uten nett, og en listerad skjules når butikken har filmen (punkt 474)', async () => {
		const liste = { id: 'arrow', navn: 'Arrow', sider: () => null, les: () => [], etter: () => [{ key: 'l:arrow:tabu:1931', label: 'Arrow', title: 'Tabu', year: 1931, director: null, catalog: null, box: null, format: null, url: null, image: null }] }
		expect(await oppdaterKatalog(E, { alle: true, kilder: [liste], hent: (async () => { throw new Error('ikke nett') }) as any })).toEqual({ arrow: '1 utgivelser' })
		await DB.prepare(`INSERT INTO label_releases (source, key, label, title, tkey, year) VALUES ('arrow', 'tabu-vare', 'Arrow', 'Tabu', 'tabu', 1931)`).run()
		expect((await finnUtgivelser(DB, ['Tabu'], 1931)).filter((r) => r.source === 'arrow').map((r) => r.key)).toEqual(['tabu-vare'])
		await DB.prepare(`DELETE FROM label_releases WHERE source = 'arrow'`).run()
	})
	it('Arrow-strekkodene hentes fra Rarewaves på tittel, bare sikre treff (punkt 474)', async () => {
		const svar = {
			resources: {
				results: {
					products: [
						{ title: 'Blood and Black Lace', handle: '5027035026442-blood-and-black-lace', type: '4K Ultra HD', tags: ['Arrow', 'Arrow Films'] },
						{ title: 'Blood and Black Lace Limited Edition', handle: '5027035018836-blood-and-black-lace', type: 'Blu-ray', tags: ['Arrow Video'] },
						{ title: 'Blood and Black Lace', handle: '1234567890123-blood-and-black-lace', type: 'Blu-ray', tags: ['Severin'] },
						{ title: 'Rampo Noir Limited Edition', handle: '5027035027180-rampo-noir', type: 'Blu-ray', tags: ['Arrow'] },
						{ title: 'Blood and Black Lace', handle: '5027035000000-blood-and-black-lace-poster', type: 'Poster', tags: ['Arrow'] },
					],
				},
			},
		}
		expect(lesArrowKoder(svar, 'Blood and Black Lace')).toEqual({ '5027035026442': '4K UHD', '5027035018836': 'Blu-ray' })
		await DB.prepare(
			`INSERT INTO label_releases (source, key, label, title, tkey, year) VALUES ('arrow', 'l:arrow:blood and black lace:1964', 'Arrow', 'Blood and Black Lace', 'blood and black lace', 1964),
			 ('arrow', 'l:arrow:ukjent:2000', 'Arrow', 'Ukjent', 'ukjent', 2000)`,
		).run()
		const kall: string[] = []
		const hent = (async (url: string) => {
			kall.push(url)
			return new Response(JSON.stringify(url.includes('Blood') ? svar : { resources: { results: { products: [] } } }))
		}) as any
		const arrow = KATALOGER.filter((k) => k.id === 'arrow')
		expect(await hentStrekkoder(E, { kilder: arrow, hent, pause: 0 })).toEqual({ arrow: '2 sjekket, 1 med strekkode' })
		expect(kall[0]).toContain('rarewaves.com/search/suggest.json?q=Blood+and+Black+Lace+Arrow')
		expect((await finnStrekkode(DB, ['5027035018836']))?.barcode_format).toBe('Blu-ray')
		expect(await hentStrekkoder(E, { kilder: arrow, hent, pause: 0 })).toEqual({ arrow: '0 sjekket, 0 med strekkode' })
		await DB.prepare(`DELETE FROM label_releases WHERE source = 'arrow'`).run()
	})
	it('bare admin kan lese kildene på nytt', async () => {
		expect((await api('/api/admin/labels/run', { cookie: roy, body: {} })).status).toBe(403)
		expect((await api('/api/admin/labels', { cookie: roy })).status).toBe(403)
		const admin = await loggInnAdmin()
		const r = await api('/api/admin/labels', { cookie: admin })
		expect(r.data.kilder.map((k: any) => k.id)).toEqual(['criterion', 'eureka', 'arrow', 'indicator', 'bfi', 'kino', 'warner', 'radiance', '88films', 'vinegar', 'severin', 'secondsight'])
		expect(r.data.kilder.find((k: any) => k.id === 'criterion')).toMatchObject({ strekkoder: false })
		expect(r.data.kilder.find((k: any) => k.id === 'radiance')).toMatchObject({ strekkoder: true })
		expect(r.data.kilder.find((k: any) => k.id === 'arrow')).toMatchObject({ strekkoder: true })
		expect((await api('/api/admin/labels/run', { cookie: admin, body: { kilde: 'finnes-ikke' } })).status).toBe(400)
	})
})

describe('strekkoder i labelkatalogen (punkt 467)', () => {
	it('leser strekkodene og formatet per variant', () => {
		expect(lesVarekoder({ title: 'Xtro', variants: [{ title: '4K UHD', barcode: '5028836043256' }, { title: 'Blu-ray', barcode: '5028836043249' }, { title: 'T-skjorte', barcode: '' }] })).toEqual({
			'5028836043256': '4K UHD',
			'5028836043249': 'Blu-ray',
		})
		expect(lesVarekoder({ title: 'Eyes of Fire 4K UHD', variants: [{ title: 'Default Title', barcode: '760137232612' }] })).toEqual({ '760137232612': '4K UHD' })
	})
	it('nattjobben henter strekkoder for varer som ikke er sjekket, og oppslaget finner dem', async () => {
		const radiance = {
			id: 'radiance',
			navn: 'Radiance',
			sider: () => null,
			les: () => [],
			varekode: (key: string) => `https://shop/products/${key}.js`,
		}
		const spurt: string[] = []
		const hent = (async (url: string) => {
			spurt.push(url)
			if (url.endsWith('/shining.js')) return new Response(JSON.stringify({ title: 'The Shining', variants: [{ title: '4K UHD', barcode: '5060974689999' }] }))
			return new Response(JSON.stringify({ title: 'Tabu', variants: [{ title: 'Default Title', barcode: null }] }))
		}) as any
		const r = await hentStrekkoder(E, { kilder: [radiance] as any, hent })
		expect(r.radiance).toMatch(/sjekket, 1 med strekkode/)
		const n = spurt.length
		await hentStrekkoder(E, { kilder: [radiance] as any, hent })
		expect(spurt.length).toBe(n) // sjekket én gang
		expect(await finnStrekkode(E.DB, ['5060974689999'])).toMatchObject({ label: 'Radiance Films', title: 'The Shining', barcode_format: '4K UHD' })
		expect(await finnStrekkode(E.DB, ['5060974680000'])).toBeNull()
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
			const q = new URL(typeof input === 'string' ? input : input.url).searchParams.get('query')
			return new Response(JSON.stringify({ page: 1, total_pages: 1, results: q ? [{ id: 694, title: 'The Shining', release_date: '1980-05-23' }] : [] }), { headers: { 'content-type': 'application/json' } })
		})
		const svar = await api('/api/admin/barcode/5060974689999', { cookie: roy })
		vi.restoreAllMocks()
		expect(svar.data.results[0]).toMatchObject({ id: 694, title: 'The Shining' })
		expect(svar.data).toMatchObject({ product_title: 'The Shining', source: 'Radiance Films', label: 'Radiance Films', format_guess: '4K UHD' })
	})
})

