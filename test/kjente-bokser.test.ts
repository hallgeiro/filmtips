// Kjente bokser ved skanning og «Legg hele boksen i mitt bibliotek» (punkt 614)
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { boksFraUtgave, passerBoks } from '../src/felles/kjente-bokser'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let ho = ''
beforeAll(async () => {
	await lagSkjema()
	ho = await loggInn('Hallgeir')
	const lid = (await DB.prepare(`INSERT INTO film_lists (username, title, ranked, locked, category) VALUES ('Daniel', 'DVDBeaver 2025: 1. Radical Japan: Survival and Desire (Radiance)', 0, 1, 'DVDBeaver / 2025 / Bokser')`).run()).meta.last_row_id
	for (const [i, [id, t, y]] of ([[501, 'Pigs and Battleships', 1961], [502, 'Intentions of Murder', 1964], [503, 'Insect Woman', 1963]] as const).entries())
		await DB.prepare(`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, year, position, edition) VALUES (?, ?, 'movie', ?, ?, ?, 'Radical Japan: Survival and Desire (Radiance)')`).bind(lid, id, t, y, i + 1).run()
	await DB.prepare(`INSERT INTO label_releases (source, key, label, title, tkey, year, format, barcodes) VALUES ('radiance', 'rj', 'Radiance Films', 'Radical Japan: Survival and Desire (Limited Edition)', 'radical japan', 2025, 'Blu-ray', '{"5060974680511":"Blu-ray"}')`).run()
})
afterEach(() => vi.restoreAllMocks())

function falskTmdb() {
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
		const url = new URL(typeof input === 'string' ? input : input.url)
		const id = url.pathname.match(/\/movie\/(\d+)$/)?.[1]
		const titler: Record<string, string> = { 501: 'Pigs and Battleships', 502: 'Intentions of Murder', 503: 'The Insect Woman' }
		const body = id && titler[id] ? { id: Number(id), title: titler[id], original_title: titler[id], original_language: 'ja', release_date: '1963-01-01', credits: { crew: [] } } : { results: [] }
		return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
	})
}

describe('kjente bokser (punkt 614)', () => {
	it('leser boksnavn, label og format fra utgaveteksten', () => {
		expect(boksFraUtgave('Radical Japan: Survival and Desire (Radiance)')).toEqual({ navn: 'Radical Japan: Survival and Desire', label: 'Radiance', format: 'Blu-ray' })
		expect(boksFraUtgave('The Complete Kubrick (Criterion, 4K UHD)')?.format).toBe('4K UHD')
		expect(boksFraUtgave('Radiance, Blu-ray')).toBeNull()
	})
	it('produktnavnet må inneholde hele boksnavnet', () => {
		expect(passerBoks('Radical Japan: Survival and Desire (Limited Edition) [Blu-ray]', 'Radical Japan: Survival and Desire')).toBe(true)
		expect(passerBoks('Godzilla', 'Godzilla: The Showa-Era Films 1954–1975')).toBe(false)
		expect(passerBoks('Insect Woman', 'Radical Japan: Survival and Desire')).toBe(false)
	})
	it('skanning av en boks i labelkatalogen viser alle filmene fra bokslisten', async () => {
		falskTmdb()
		const r = await api('/api/admin/barcode/5060974680511', { cookie: ho })
		expect(r.data.boks).toBe(3)
		expect(r.data.product_title).toBe('Radical Japan: Survival and Desire')
		expect(r.data.boks_label).toBe('Radiance')
		expect(r.data.results.map((h: any) => h.id)).toEqual([501, 502, 503])
	})
	it('hele boksen kan legges inn én gang, ikke to', async () => {
		falskTmdb()
		const body = { films: [{ id: 501, media_type: 'movie' }, { id: 502, media_type: 'movie' }, { id: 503, media_type: 'movie' }], formats: ['Blu-ray'], navn: 'Radical Japan: Survival and Desire', label: 'Radiance' }
		const r = await api('/api/admin/library/add-boks', { cookie: ho, body })
		expect(r.status).toBe(200)
		expect(r.data.films).toHaveLength(3)
		const igjen = await api('/api/admin/library/add-boks', { cookie: ho, body })
		expect(igjen.status).toBe(409)
	})
})
