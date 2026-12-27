// Punkt 434: nattlig opprydding av tomme utgaver (bare de som gir det samme tilbake som virtuelle utgaver)
import { env, SELF } from 'cloudflare:test'
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'
import { ryddTommeUtgaver } from '../src/felles/opprydding'

let roy = ''
const film = async (t: string, tmdb: number, formats: string, distributor: string | null) =>
	(await DB.prepare(`INSERT INTO library (title, year, formats, distributor, owner, tmdb_id, media_type, added_date) VALUES (?, 2000, ?, ?, 'Roy', ?, 'movie', 'Aug 09, 2018') RETURNING id`)
		.bind(t, formats, distributor, tmdb)
		.first<number>('id'))!
const stub = (id: number, format: string, label: string | null, extra = '') =>
	DB.prepare(`INSERT INTO library_editions (library_id, format, label, added_date${extra ? ', note' : ''}) VALUES (?, ?, ?, 'Aug 09, 2018'${extra ? ', ?' : ''}) RETURNING id`)
		.bind(...[id, format, label, ...(extra ? [extra] : [])])
		.first<number>('id')

beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
})

describe('tomme utgaver ryddes (punkt 434)', () => {
	it('sletter bare rader som er det samme som den virtuelle utgaven', async () => {
		const a = await film('Tom', 1, 'Blu-ray', 'Arrow')
		const b = await film('Merknad', 2, 'Blu-ray', null)
		const c = await film('Bilde', 3, 'DVD', null)
		const d = await film('To utgaver', 4, 'Blu-ray|DVD', null)
		const e = await film('Annen label', 5, 'Blu-ray', 'Criterion')
		const sa = (await stub(a, 'Blu-ray', 'Arrow'))!
		await stub(b, 'Blu-ray', null, 'egen merknad')
		const sc = (await stub(c, 'DVD', null))!
		await stub(d, 'Blu-ray', null)
		await stub(d, 'DVD', null)
		await stub(e, 'Blu-ray', 'Arrow')
		await SELF.fetch(`https://filmtips.test/api/library/editions/${sc}/images?kind=front`, {
			method: 'POST',
			headers: { 'content-type': 'image/png', cookie: roy, 'cf-connecting-ip': '10.255.255.1' },
			body: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
		})
		const før = (await api(`/api/library/${a}/editions`, { cookie: roy })).data.editions[0]
		expect(await ryddTommeUtgaver(env as any)).toBe(1)
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM library_editions WHERE id = ?`).bind(sa).first<number>('n')).toBe(0)
		// Filmvinduet viser det samme som før
		const etter = (await api(`/api/library/${a}/editions`, { cookie: roy })).data.editions[0]
		expect([etter.format, etter.label, etter.added_date]).toEqual([før.format, før.label, før.added_date])
		expect(etter.virtual).toBe(true)
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM library_editions`).first<number>('n')).toBe(5)
		expect(await ryddTommeUtgaver(env as any)).toBe(0) // ingenting mer andre gang
	})
})

describe('CLZ-samlinger gjøres om (punkt 437)', () => {
	const hall = async (t: string, collection = 0) =>
		(await DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type, collection) VALUES (?, 2000, 'Blu-ray', 'Hallgeir', 'movie', ?) RETURNING id`)
			.bind(t, collection)
			.first<number>('id'))!
	it('lager box set når alle filmene finnes', async () => {
		const { gjorOm } = await import('../src/felles/opprydding')
		const box = await hall('Samling', 1)
		const a = await hall('En')
		const b = await hall('To')
		expect(await gjorOm({ env } as any, box, [a, b])).toBe(true)
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM library WHERE id = ?`).bind(box).first<number>('n')).toBe(0)
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM edition_films WHERE library_id IN (?, ?)`).bind(a, b).first<number>('n')).toBe(2)
		expect(await gjorOm({ env } as any, box, [a, b])).toBe(false) // allerede gjort
	})
	it('venter med hele settet når en film ikke finnes hos TMDB', async () => {
		const { gjorOm } = await import('../src/felles/opprydding')
		const box = await hall('Samling 2', 1)
		const a = await hall('Tre')
		const før = await DB.prepare(`SELECT COUNT(*) AS n FROM library`).first<number>('n')
		expect(await gjorOm({ env } as any, box, [a, { t: 'Finnes ikke', y: 1999 }])).toBe(false)
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM library`).first<number>('n')).toBe(før)
		expect(await DB.prepare(`SELECT collection FROM library WHERE id = ?`).bind(box).first<number>('collection')).toBe(1)
	})
})
