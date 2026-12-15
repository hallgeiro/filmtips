// Flere utgaver av samme film (punkt 348): utgavene under en bibliotekrad, sammendraget i library og tilgang.
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
let daniel = ''
let libId = 0
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	daniel = await loggInn('Daniel')
	await DB.prepare(
		`INSERT INTO library (title, year, formats, distributor, barcode, owner, tmdb_id, media_type) VALUES ('Mulholland Dr.', 2001, '4K UHD|Blu-ray', 'Studio Canal', '5055201851231', 'Roy', 1018, 'movie')`,
	).run()
	libId = (await DB.prepare(`SELECT id FROM library WHERE tmdb_id = 1018`).first<number>('id'))!
})

const libRow = () => DB.prepare(`SELECT formats, distributor FROM library WHERE id = ?`).bind(libId).first<{ formats: string; distributor: string }>()

describe('utgaver', () => {
	it('gammel rad blir én utgave med formatene, utgiveren og strekkoden', async () => {
		const r = await api(`/api/library/${libId}/editions`, { cookie: daniel })
		expect(r.status).toBe(200)
		expect(r.data.editions).toHaveLength(1)
		expect(r.data.editions[0]).toMatchObject({ format: '4K UHD|Blu-ray', label: 'Studio Canal', barcode: '5055201851231' })
		// Andre gang lages ingen ny
		expect((await api(`/api/library/${libId}/editions`, { cookie: daniel })).data.editions).toHaveLength(1)
	})

	it('eieren legger til Criterion-utgaven, og sammendraget i library følger med', async () => {
		const r = await api(`/api/library/${libId}/editions`, {
			cookie: roy,
			body: { format: '4K UHD|Blu-ray|VHS', label: 'Criterion', edition: 'Criterion Collection #1072', region: 'A', discs: '2', released: '2021', specs: 'Dolby Vision, DTS-HD MA 5.1', extras: 'Intervju med Lynch\nTrailer' },
		})
		expect(r.status).toBe(200)
		expect(r.data.editions).toHaveLength(2)
		expect(r.data.editions[1]).toMatchObject({ format: '4K UHD|Blu-ray', label: 'Criterion', discs: 2, released: '2021', extras: 'Intervju med Lynch\nTrailer' })
		expect(await libRow()).toEqual({ formats: '4K UHD|Blu-ray', distributor: 'Studio Canal / Criterion' })
	})

	it('andre kan ikke endre utgavene', async () => {
		expect((await api(`/api/library/${libId}/editions`, { cookie: daniel, body: { format: 'DVD' } })).status).toBe(403)
		const eid = (await api(`/api/library/${libId}/editions`, { cookie: roy })).data.editions[0].id
		expect((await api(`/api/library/editions/${eid}`, { method: 'DELETE', cookie: daniel })).status).toBe(403)
		expect((await api(`/api/library/editions/${eid}`, { method: 'PUT', cookie: daniel, body: { format: 'DVD' } })).status).toBe(403)
	})

	it('format må velges', async () => {
		expect((await api(`/api/library/${libId}/editions`, { cookie: roy, body: { format: 'VHS', label: 'X' } })).status).toBe(400)
	})

	it('endre og slette, men ikke den siste', async () => {
		const [a, b] = (await api(`/api/library/${libId}/editions`, { cookie: roy })).data.editions
		const r = await api(`/api/library/editions/${a.id}`, { method: 'PUT', cookie: roy, body: { ...a, format: 'Blu-ray', label: 'StudioCanal' } })
		expect(r.status).toBe(200)
		expect(await libRow()).toEqual({ formats: '4K UHD|Blu-ray', distributor: 'StudioCanal / Criterion' })
		expect((await api(`/api/library/editions/${a.id}`, { method: 'DELETE', cookie: roy })).status).toBe(200)
		expect(await libRow()).toEqual({ formats: '4K UHD|Blu-ray', distributor: 'Criterion' })
		expect((await api(`/api/library/editions/${b.id}`, { method: 'DELETE', cookie: roy })).status).toBe(400)
	})

	it('format lagt til på gammel måte blir en ny utgave, og «Fjern» tar formatet ut av utgavene', async () => {
		await DB.prepare(`UPDATE library SET formats = '4K UHD|Blu-ray|DVD' WHERE id = ?`).bind(libId).run()
		const r = await api(`/api/library/${libId}/editions`, { cookie: roy })
		expect(r.data.editions.map((e: any) => e.format)).toEqual(['4K UHD|Blu-ray', 'DVD'])
		expect((await api('/api/admin/library/remove', { cookie: roy, body: { id: libId, format: 'DVD' } })).status).toBe(200)
		expect((await api(`/api/library/${libId}/editions`, { cookie: roy })).data.editions.map((e: any) => e.format)).toEqual(['4K UHD|Blu-ray'])
		expect((await api('/api/admin/library/remove', { cookie: roy, body: { id: libId } })).status).toBe(200)
		expect(await DB.prepare(`SELECT COUNT(*) AS n FROM library_editions WHERE library_id = ?`).bind(libId).first<number>('n')).toBe(0)
	})
})
