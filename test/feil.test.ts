// Telling av feil i appen (punkt 401): bare innloggede kan melde, bare admin kan lese
import { beforeAll, describe, expect, it } from 'vitest'
import { api, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

let roy = ''
let admin = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	admin = await loggInnAdmin()
})

describe('feil i appen', () => {
	it('telles per dag og fil, og bare filnavnet tas vare på', async () => {
		expect((await api('/api/feil', { body: { kilde: 'lister' }, cookie: roy })).status).toBe(200)
		await api('/api/feil', { body: { kilde: 'lister' }, cookie: roy })
		await api('/api/feil', { body: { kilde: '<b>Hemmelig tekst</b>' }, cookie: roy })
		const r = await api('/api/admin/feil', { cookie: admin })
		expect(r.data.errors).toEqual([
			expect.objectContaining({ source: 'lister', count: 2 }),
			expect.objectContaining({ source: 'bhemmeligtekstb', count: 1 }),
		])
	})
	it('krever innlogging for å melde og admin for å lese', async () => {
		expect((await api('/api/feil', { body: { kilde: 'x' } })).status).toBe(401)
		expect((await api('/api/admin/feil', { cookie: roy })).status).toBe(403)
	})
})
