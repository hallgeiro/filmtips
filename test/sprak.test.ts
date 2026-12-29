// Kantonesisk («cn») og mandarin («zh») slås sammen til ett språk (punkt 587)
import { describe, expect, it } from 'vitest'
import { env } from 'cloudflare:test'
import { SPRAK_SQL, sprakKode } from '../src/felles/sprak'

describe('sprakKode', () => {
	it('gjør cn om til zh og lar andre koder være', () => {
		expect(sprakKode('cn')).toBe('zh')
		expect(sprakKode('zh')).toBe('zh')
		expect(sprakKode('ja')).toBe('ja')
	})
	it('SQL-uttrykket gir det samme', async () => {
		const r = await env.DB.prepare(`SELECT ${SPRAK_SQL("'cn'")} a, ${SPRAK_SQL("'zh'")} b, ${SPRAK_SQL("'fr'")} c`).first()
		expect(r).toEqual({ a: 'zh', b: 'zh', c: 'fr' })
	})
})
