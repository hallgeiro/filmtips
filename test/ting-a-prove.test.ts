// «Ting å prøve» (punkt 508): bare admin, svarene lagres i prove_svar og kan angres
import { beforeAll, describe, expect, it } from 'vitest'
import { TING_A_PROVE } from '../src/data/ting-a-prove'
import { api, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

let roy = ''
let admin = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	admin = await loggInnAdmin()
})

describe('ting å prøve', () => {
	it('id-ene er unike', () => {
		expect(new Set(TING_A_PROVE.map((t) => t.id)).size).toBe(TING_A_PROVE.length)
	})
	it('lister tingene uten svar først', async () => {
		const r = await api('/api/admin/prove', { cookie: admin })
		expect(r.status).toBe(200)
		expect(r.data.ting).toHaveLength(TING_A_PROVE.length)
		expect(r.data.ting.every((t: { svar: unknown }) => t.svar === null)).toBe(true)
	})
	it('lagrer «Virker», «Feil» med merknad, og angre', async () => {
		const id = TING_A_PROVE[0].id
		expect((await api(`/api/admin/prove/${id}`, { method: 'PUT', body: { svar: 'feil', merknad: '  Ingen varsel  ' }, cookie: admin })).status).toBe(200)
		let t = (await api('/api/admin/prove', { cookie: admin })).data.ting.find((x: { id: string }) => x.id === id)
		expect(t).toMatchObject({ svar: 'feil', merknad: 'Ingen varsel' })
		await api(`/api/admin/prove/${id}`, { method: 'PUT', body: { svar: 'virker', merknad: 'x' }, cookie: admin })
		t = (await api('/api/admin/prove', { cookie: admin })).data.ting.find((x: { id: string }) => x.id === id)
		expect(t).toMatchObject({ svar: 'virker', merknad: null })
		await api(`/api/admin/prove/${id}`, { method: 'PUT', body: { svar: null }, cookie: admin })
		t = (await api('/api/admin/prove', { cookie: admin })).data.ting.find((x: { id: string }) => x.id === id)
		expect(t.svar).toBeNull()
	})
	it('avviser ukjent ting, ugyldig svar og ikke-admin', async () => {
		expect((await api('/api/admin/prove/finnes-ikke', { method: 'PUT', body: { svar: 'virker' }, cookie: admin })).status).toBe(404)
		expect((await api(`/api/admin/prove/${TING_A_PROVE[0].id}`, { method: 'PUT', body: { svar: 'kanskje' }, cookie: admin })).status).toBe(400)
		expect((await api('/api/admin/prove', { cookie: roy })).status).toBe(403)
		expect((await api(`/api/admin/prove/${TING_A_PROVE[0].id}`, { method: 'PUT', body: { svar: 'virker' }, cookie: roy })).status).toBe(403)
	})
})
