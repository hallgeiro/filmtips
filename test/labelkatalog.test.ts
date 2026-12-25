// Utgaver fra labelkatalogen (punkt 423): Criterion fra Wikipedia, labelenes nettbutikker, oppslag og «Fra label»
import { env } from 'cloudflare:test'
import { beforeAll, describe, expect, it } from 'vitest'
import { lesCriterionWiki, lesShopifyKatalog, lesWooKatalog, oppdaterKatalog, wikiTekst } from '../src/felles/labelkatalog'
import type { Bindings } from '../src/felles/typer'
import { api, DB, lagSkjema, loggInn } from './hjelp'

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

	it('bare admin kan lese kildene på nytt', async () => {
		expect((await api('/api/admin/labels/run', { cookie: roy, body: {} })).status).toBe(403)
	})
})
