// Punkt 459 (eieren 2026-12-28): «Knytt til min film» – en utgave en annen har av filmen, kopieres til ditt bibliotek med
// opplysninger og bilder; private merknader og utlån følger ikke med, og box set får filmene du har.
import { SELF } from 'cloudflare:test'
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
let daniel = ''
const ny = async (owner: string, title: string, tmdb: number, formats = 'Blu-ray') =>
	(await DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES (?, 1980, ?, ?, ?, 'movie') RETURNING id`)
		.bind(title, formats, owner, tmdb)
		.first<number>('id'))!
const bilde = (eid: number, cookie: string) =>
	SELF.fetch(`https://filmtips.test/api/library/editions/${eid}/images?kind=front`, {
		method: 'POST',
		headers: { 'content-type': 'image/png', cookie, 'cf-connecting-ip': '10.255.255.2' },
		body: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
	})

beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	daniel = await loggInn('Daniel')
})

describe('knytt andres utgave til min film', () => {
	it('kopierer opplysningene og bildet, men ikke den private merknaden; bruker formatet som fantes', async () => {
		const hans = await ny('Roy', 'Thief', 7001)
		const r = await api(`/api/library/${hans}/editions`, {
			cookie: roy,
			body: { format: 'Blu-ray', label: 'Criterion', edition: 'Spine 1', extras: 'Kommentar', description: 'Omtale', note: 'Kjøpt på salg\nKilde: https://www.criterion.com/films/thief' },
		})
		const eid = r.data.id
		expect((await bilde(eid, roy)).status).toBe(200)
		const min = await ny('Daniel', 'Thief', 7001)
		expect((await api(`/api/library/${min}/knytt`, { cookie: roy, body: { edition_id: eid } })).status).toBe(403) // ikke ditt bibliotek
		const k = await api(`/api/library/${min}/knytt`, { cookie: daniel, body: { edition_id: eid } })
		expect(k.status).toBe(200)
		expect(k.data.bilder).toBe(1)
		expect(k.data.editions.map((e: any) => [e.format, e.label, e.edition, e.extras, e.description, e.note, !!e.virtual])).toEqual([
			['Blu-ray', 'Criterion', 'Spine 1', 'Kommentar', 'Omtale', 'Kilde: https://www.criterion.com/films/thief', false],
		])
		const kopi = k.data.editions[0]
		expect(kopi.id).not.toBe(eid)
		expect(kopi.images[0].url).toContain(`/edition-images/${kopi.id}/`) // eget bilde, ikke lånt
		// Andre gang: har den allerede
		expect((await api(`/api/library/${min}/knytt`, { cookie: daniel, body: { edition_id: eid } })).status).toBe(400)
		// Slettes originalen, beholder kopien opplysninger og bilde
		await api(`/api/library/editions/${eid}`, { method: 'DELETE', cookie: roy })
		const etter = (await api(`/api/library/${min}/editions`, { cookie: daniel })).data.editions
		expect(etter[0].images.length).toBe(1)
		expect(etter[0].description).toBe('Omtale')
	})

	it('fyller inn en tom utgave i samme format, og avviser feil film og egen utgave', async () => {
		const hans = await ny('Roy', 'Heat', 7002, '4K UHD')
		const eid = (await api(`/api/library/${hans}/editions`, { cookie: roy, body: { format: '4K UHD', label: 'Arrow', specs: '2160p' } })).data.id
		const min = await ny('Daniel', 'Heat', 7002, '4K UHD|DVD')
		const tom = (await api(`/api/library/${min}/editions/materialize`, { cookie: daniel, body: { format: '4K UHD|DVD' } })).data.id
		await DB.prepare(`UPDATE library_editions SET format = '4K UHD' WHERE id = ?`).bind(tom).run()
		const k = await api(`/api/library/${min}/knytt`, { cookie: daniel, body: { edition_id: eid } })
		expect(k.status).toBe(200)
		expect(k.data.id).toBe(tom)
		expect(k.data.editions.map((e: any) => [e.format, e.label, e.specs, !!e.virtual])).toEqual([
			['4K UHD', 'Arrow', '2160p', false],
			['DVD', null, null, true],
		])
		const annen = await ny('Daniel', 'Annen', 7003)
		expect((await api(`/api/library/${annen}/knytt`, { cookie: daniel, body: { edition_id: eid } })).status).toBe(400)
		const egen = await ny('Roy', 'Heat 2', 7002)
		expect((await api(`/api/library/${egen}/knytt`, { cookie: roy, body: { edition_id: eid } })).status).toBe(400)
	})

	it('box set får filmene du har, og sier hvilke som mangler', async () => {
		const a = await ny('Roy', 'Del 1', 7101)
		const b = await ny('Roy', 'Del 2', 7102)
		const c = await ny('Roy', 'Del 3', 7103)
		const box = (await api(`/api/library/${a}/boxset`, { cookie: roy, body: { edition: 'Trilogien', format: 'Blu-ray', label: 'Eureka', library_ids: [a, b, c] } })).data.id
		const m2 = await ny('Daniel', 'Del 2', 7102)
		const m1 = await ny('Daniel', 'Del 1', 7101)
		const k = await api(`/api/library/${m2}/knytt`, { cookie: daniel, body: { edition_id: box } })
		expect(k.status).toBe(200)
		expect(k.data.mangler).toEqual(['Del 3'])
		const bx = (await api(`/api/library/boxset/${k.data.id}`, { cookie: daniel })).data.boxset
		expect(bx.edition).toBe('Trilogien')
		expect(bx.films.map((f: any) => f.library_id)).toEqual([m1, m2])
	})

	it('slettes box setet igjen, forsvinner formatet fra filmene som ikke hadde det (punkt 461)', async () => {
		const a = await ny('Roy', 'Spøkelse 1', 7201)
		const b = await ny('Roy', 'Spøkelse 2', 7202)
		const box = (await api(`/api/library/${a}/boxset`, { cookie: roy, body: { edition: 'Spøkelsessettet', format: 'Blu-ray', library_ids: [a, b] } })).data.id
		const m1 = await ny('Daniel', 'Spøkelse 1', 7201, 'Digital')
		const m2 = await ny('Daniel', 'Spøkelse 2', 7202, 'Blu-ray')
		const k = await api(`/api/library/${m1}/knytt`, { cookie: daniel, body: { edition_id: box } })
		expect(k.status).toBe(200)
		const fmt = (id: number) => DB.prepare(`SELECT formats FROM library WHERE id = ?`).bind(id).first<string>('formats')
		expect(await fmt(m1)).toBe('Blu-ray|Digital')
		expect((await api(`/api/library/editions/${k.data.id}`, { method: 'DELETE', cookie: daniel })).status).toBe(200)
		expect(await fmt(m1)).toBe('Digital') // bare digital igjen, som før
		expect(await fmt(m2)).toBe('Blu-ray') // står ikke uten format
		expect((await api(`/api/library/${m1}/editions`, { cookie: daniel })).data.editions.map((e: any) => e.format)).toEqual(['Digital'])
	})

	it('«Legg i mitt bibliotek» fra box set-vinduet legger inn filmene som mangler (punkt 462)', async () => {
		const a = await ny('Roy', 'Saga 1', 7301)
		const b = await ny('Roy', 'Saga 2', 7302)
		const c = await ny('Roy', 'Saga 3', 7303)
		const box = (await api(`/api/library/${a}/boxset`, { cookie: roy, body: { edition: 'Sagaen', format: 'Blu-ray', library_ids: [a, b, c] } })).data.id
		expect((await api(`/api/library/boxset/${box}/legg-i-mitt`, { cookie: roy, body: {} })).status).toBe(400) // eget box set
		const m2 = await ny('Daniel', 'Saga 2', 7302, 'DVD')
		const r = await api(`/api/library/boxset/${box}/legg-i-mitt`, { cookie: daniel, body: {} })
		expect(r.status).toBe(200)
		expect(r.data.nye).toBe(2)
		expect(r.data.mangler).toEqual([])
		const bx = (await api(`/api/library/boxset/${r.data.id}`, { cookie: daniel })).data
		expect(bx.owner).toBe('Daniel')
		expect(bx.boxset.films.map((f: any) => f.title)).toEqual(['Saga 1', 'Saga 2', 'Saga 3'])
		expect(bx.boxset.films.map((f: any) => f.library_id)).toContain(m2)
		const fmt = await DB.prepare(`SELECT formats FROM library WHERE id = ?`).bind(m2).first<string>('formats')
		expect(fmt).toBe('Blu-ray|DVD')
	})
})
