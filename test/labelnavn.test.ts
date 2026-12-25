// Like labels slås sammen til ett navn (punkt 432).
import { beforeAll, describe, expect, it } from 'vitest'
import { fellesLabel, LABEL_GRUPPER } from '../src/felles/labelnavn'
import { ENDRINGER } from '../src/felles/skjema'
import { api, DB, lagSkjema, loggInn } from './hjelp'

describe('fellesLabel', () => {
	it('gjør varianter om til det felles navnet', () => {
		expect(fellesLabel('The Criterion Collection')).toBe('Criterion')
		expect(fellesLabel('criterion collection')).toBe('Criterion')
		expect(fellesLabel('  Power House ')).toBe('Powerhouse Films')
		expect(fellesLabel('Warner Home Video')).toBe('Warner Bros.')
		expect(fellesLabel("Lion's Gate Home Entertainment")).toBe('Lionsgate')
	})
	it('lar ukjente labels, samarbeidslabels og musikklabels stå', () => {
		expect(fellesLabel('Miramax Lions Gate')).toBe('Miramax Lions Gate')
		expect(fellesLabel('Universal Sony Pictures Home Entertainment')).toBe('Universal Sony Pictures Home Entertainment')
		expect(fellesLabel('Sony Music')).toBe('Sony Music')
		expect(fellesLabel('Fox Lorber')).toBe('Fox Lorber')
		expect(fellesLabel('')).toBeNull()
		expect(fellesLabel(null)).toBeNull()
	})
	it('retter hver del av «A / B» og tar bort like deler', () => {
		expect(fellesLabel('Studio Canal / Criterion')).toBe('StudioCanal / Criterion')
		expect(fellesLabel('Warner Bros. / Warner Home Video')).toBe('Warner Bros.')
	})
	it('ingen variant står i to grupper', () => {
		const sett = new Map<string, string>()
		for (const [f, navn] of Object.entries(LABEL_GRUPPER))
			for (const n of [f, ...navn]) {
				expect(sett.get(n.toLowerCase()) ?? f).toBe(f)
				sett.set(n.toLowerCase(), f)
			}
	})
})

describe('lagring og engangsendringen', () => {
	let roy = ''
	beforeAll(async () => {
		await lagSkjema()
		roy = await loggInn('Roy')
	})

	it('endring 6 skriver om gamle labels og lar andre stå', async () => {
		await DB.batch(
			["'Criterion Collection'", "'the criterion collection'", "'Arrow Video'", "'Studio Canal / Criterion'", "'Miramax Lions Gate'", 'NULL'].map((d, i) =>
				DB.prepare(`INSERT INTO library (title, year, formats, distributor, owner) VALUES ('L${i}', 2000, 'Blu-ray', ${d}, 'Roy')`),
			),
		)
		await DB.batch(ENDRINGER[5].map((s) => DB.prepare(s)))
		const { results } = await DB.prepare(`SELECT distributor FROM library WHERE title LIKE 'L_' ORDER BY title`).all<{ distributor: string | null }>()
		expect(results.map((r) => r.distributor)).toEqual(['Criterion', 'Criterion', 'Arrow', 'StudioCanal / Criterion', 'Miramax Lions Gate', null])
	})

	it('en ny utgave lagres med det felles navnet', async () => {
		const id = (await DB.prepare(`SELECT id FROM library WHERE title = 'L5'`).first<number>('id'))!
		const r = await api(`/api/library/${id}/editions`, { cookie: roy, method: 'POST', body: { format: 'Blu-ray', label: 'The Criterion Collection' } })
		expect(r.status).toBe(200)
		const lib = await DB.prepare(`SELECT distributor FROM library WHERE id = ?`).bind(id).first<{ distributor: string }>()
		expect(lib?.distributor).toBe('Criterion')
	})
})
