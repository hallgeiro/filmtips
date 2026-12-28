// Nattrapporten (punkt 508): hver nattjobb skriver en linje i R2, Admin leser dem, og gamle dager ryddes bort
import { env } from 'cloudflare:test'
import { beforeAll, describe, expect, it } from 'vitest'
import { fangedeFeil, loggJobb, lesRapport, ryddRapport, skrivLinje } from '../src/felles/nattrapport'
import type { Bindings } from '../src/felles/typer'
import { api, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

const e = env as unknown as Bindings
let roy = ''
let admin = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	admin = await loggInnAdmin()
})

describe('nattrapport', () => {
	it('skriver en grønn linje for en jobb som gikk bra, og en rød for en som feilet', async () => {
		const ok = await loggJobb(e, 'imdb', async () => ({ ider: 12 }), (r) => `${r.ider} nye`)
		expect(ok).toEqual({ ok: true, verdi: { ider: 12 } })
		const feil = await loggJobb(e, 'strom', async () => {
			throw new Error('TMDB svarte 500')
		})
		expect(feil).toEqual({ ok: false, verdi: undefined })
		const linjer = await lesRapport(e)
		expect(linjer.find((l) => l.jobb === 'imdb')).toEqual(expect.objectContaining({ ok: true, tekst: '12 nye' }))
		expect(linjer.find((l) => l.jobb === 'strom')).toEqual(expect.objectContaining({ ok: false, tekst: 'Feilet: TMDB svarte 500' }))
	})

	it('regner feil som jobben selv fanget, og ok: false fra beskrivelsen, som rødt', async () => {
		expect(fangedeFeil({ katalog: { criterion: '12 utgivelser', arrow: 'feil: 503' }, sesonger: { feil: 'tidsavbrudd' } })).toEqual(['katalog arrow: 503', 'sesonger: tidsavbrudd'])
		expect(fangedeFeil({ errors: ['a', 'b'] })).toEqual(['2 feil: a; b'])
		expect(fangedeFeil({ personer: { feil: 0 } })).toEqual([])
		const r = await loggJobb(e, 'kopivakt', async () => ({ problemer: ['Kopien mangler.'] }), (x) => ({ ok: false, tekst: x.problemer.join(' ') }))
		expect(r.ok).toBe(false)
	})

	it('rydder bort dager eldre enn 14 dager', async () => {
		await skrivLinje(e, { jobb: 'gammel', start: '2026-01-01T02:17:00.000Z', ms: 5, ok: true, tekst: 'x' })
		await skrivLinje(e, { jobb: 'ny', start: '2026-12-28T02:17:00.000Z', ms: 5, ok: true, tekst: 'x' })
		expect(await ryddRapport(e, Date.parse('2026-12-29T03:00:00Z'))).toBeGreaterThanOrEqual(1)
		const jobber = (await lesRapport(e)).map((l) => l.jobb)
		expect(jobber).not.toContain('gammel')
		expect(jobber).toContain('ny')
	})

	it('bare admin kan lese rapporten', async () => {
		expect((await api('/api/admin/nattrapport', { cookie: roy })).status).toBe(403)
		const r = await api('/api/admin/nattrapport', { cookie: admin })
		expect(r.status).toBe(200)
		expect(r.data.dager).toBe(14)
		expect(r.data.linjer.some((l: { jobb: string }) => l.jobb === 'imdb')).toBe(true)
	})
})
