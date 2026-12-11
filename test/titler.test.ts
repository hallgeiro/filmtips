// Engelske titler lagret i D1 (punkt 162): vis-laget henter tittelen fra tabellen title_en uten å spørre TMDB
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
})

describe('engelske titler', () => {
	it('lagret engelsk tittel vises i stedet for den lagrede norske', async () => {
		await DB.prepare(`INSERT INTO title_en (kind, tmdb_id, title) VALUES ('movie', 550, 'Fight Club')`).run()
		await api('/api/recommendations', { body: { tmdb_id: 550, title: 'Kampklubben', username: 'Roy', rating: 8 }, cookie: roy })
		const r = await api('/api/recommendations', { cookie: roy })
		expect(r.status).toBe(200)
		expect(JSON.stringify(r.data)).toContain('Fight Club')
		expect(JSON.stringify(r.data)).not.toContain('Kampklubben')
	})

	it('gamle titler (over 180 dager) brukes ikke', async () => {
		await DB.prepare(`INSERT INTO title_en (kind, tmdb_id, title, fetched_at) VALUES ('movie', 551, 'Gammel', datetime('now', '-200 days'))`).run()
		await api('/api/recommendations', { body: { tmdb_id: 551, title: 'Lagret tittel', username: 'Roy', rating: 7 }, cookie: roy })
		const r = await api('/api/recommendations', { cookie: roy })
		expect(JSON.stringify(r.data)).not.toContain('Gammel')
	})
})

describe('nordiske originaltitler (punkt 163)', () => {
	it('bibliotekrader viser tittelen fra title_en, men ikke rader som er rettet for hånd', async () => {
		await DB.batch([
			DB.prepare(`INSERT INTO title_en (kind, tmdb_id, title) VALUES ('movie', 40000, 'Jägarna')`),
			DB.prepare(`INSERT INTO title_en (kind, tmdb_id, title) VALUES ('movie', 40001, 'Kautokeino-opprøret')`),
			DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, tmdb_title, media_type, manual) VALUES ('Jegerne', 1996, 'DVD', 'Roy', 40000, 'The Hunters', 'movie', 0)`),
			DB.prepare(`INSERT INTO library (title, year, formats, owner, tmdb_id, tmdb_title, media_type, manual) VALUES ('Opprøret', 2008, 'DVD', 'Roy', 40001, 'Min egen tittel', 'movie', 1)`),
		])
		const r = await api('/api/library?owner=Roy', { cookie: roy })
		expect(r.status).toBe(200)
		const tekst = JSON.stringify(r.data)
		expect(tekst).toContain('Jägarna')
		expect(tekst).not.toContain('The Hunters')
		expect(tekst).toContain('Min egen tittel')
	})
})
