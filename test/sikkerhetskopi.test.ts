// Sikkerhetskopi og gjenoppretting (punkt 159): en kopi som lastes ned, skal kunne legges tilbake og gi samme data
import { env } from 'cloudflare:test'
import { beforeAll, describe, expect, it } from 'vitest'
import { BACKUP_TABLES, BACKUP_UTEN, kopiForsinket } from '../src/ruter/sikkerhetskopi'
import { api, DB, lagSkjema, leggIBibliotek, loggInnAdmin } from './hjelp'

let admin = ''
beforeAll(async () => {
	await lagSkjema()
	admin = await loggInnAdmin()
})

const antall = async (t: string) => (await DB.prepare(`SELECT count(*) AS n FROM ${t}`).first<{ n: number }>())!.n

describe('sikkerhetskopi', () => {
	it('sier fra når nattkopien mangler eller er over 36 timer gammel (punkt 405)', async () => {
		const nå = Date.parse('2026-12-22T12:00:00Z')
		expect(kopiForsinket(null, nå)).toBe(true)
		expect(kopiForsinket('2026-12-22T02:17:00Z', nå)).toBe(false)
		expect(kopiForsinket('2026-12-21T02:17:00Z', nå)).toBe(false)
		expect(kopiForsinket('2026-12-20T02:17:00Z', nå)).toBe(true)
		// Ingen kopi i skyen ennå: late. Etter en nattkopi: ikke late.
		const BACKUP = (env as unknown as { BACKUP: R2Bucket }).BACKUP
		expect((await api('/api/admin/backups', { cookie: admin })).data.late).toBe(true)
		await BACKUP.put('natt/2026-12-22.json', '{}')
		const r = await api('/api/admin/backups', { cookie: admin })
		expect(r.data.late).toBe(false)
		expect(r.data.results).toHaveLength(1)
		await BACKUP.delete('natt/2026-12-22.json')
	})

	it('hver tabell er enten med i kopien eller et bevisst unntak (punkt 404)', async () => {
		const { results } = await DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'`).all<{ name: string }>()
		const alle = results.map((r) => r.name)
		expect(alle.length).toBeGreaterThan(30)
		// Ny tabell: legg den i BACKUP_TABLES (brukerdata) eller BACKUP_UTEN i src/ruter/sikkerhetskopi.ts
		expect(alle.filter((n) => !BACKUP_TABLES.includes(n) && !BACKUP_UTEN.includes(n))).toEqual([])
		expect(BACKUP_TABLES.filter((n) => BACKUP_UTEN.includes(n))).toEqual([])
	})

	it('tar med årsmålene og chatmeldingene (punkt 371)', async () => {
		await DB.prepare(`INSERT INTO stat_goals (username, year, films) VALUES ('Hallgeir', 2026, 150)`).run()
		const r = await api('/api/admin/backup', { cookie: admin })
		expect(r.status).toBe(200)
		expect(r.data.tables.stat_goals).toEqual([expect.objectContaining({ username: 'Hallgeir', year: 2026, films: 150 })])
		expect(Array.isArray(r.data.chat)).toBe(true)
	})

	it('tar med medvirkende, også over flere bolker', async () => {
		await leggIBibliotek('Hallgeir', 'Heat')
		// 25 000 medvirkende: mer enn én bolk på 20 000
		await DB.prepare(
			`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 25000)
			 INSERT INTO library_people (tmdb_id, media_type, person_id, name, role, ord) SELECT 949, 'movie', i, 'Person ' || i, 'actor', i FROM n`,
		).run()
		const r = await api('/api/admin/backup', { cookie: admin })
		expect(r.status).toBe(200)
		expect(r.data.tables.library_people).toHaveLength(25000)
		expect(r.data.tables.library_people[0]).not.toHaveProperty('_rowid')
		expect(r.data.tables.library).toHaveLength(await antall('library'))
	})

	it('gjenoppretting legger tilbake det som ble slettet', async () => {
		await api('/api/lists', { body: { username: 'Hallgeir', title: 'Beste 2026' }, cookie: admin })
		const kopi = (await api('/api/admin/backup', { cookie: admin })).data
		const før = { library: await antall('library'), film_lists: await antall('film_lists'), library_people: await antall('library_people') }

		// Uhell: noe blir slettet
		await DB.batch([DB.prepare(`DELETE FROM library`), DB.prepare(`DELETE FROM film_lists`), DB.prepare(`DELETE FROM library_people WHERE person_id > 100`)])
		expect(await antall('library')).toBe(0)

		// Samme fremgangsmåte som «↺ Gjenopprett…» i appen: ny kopi først, så tabell for tabell i bolker på 200
		const start = await api('/api/admin/restore/start', { body: {}, cookie: admin })
		expect(start.status).toBe(200)
		for (const t of ['library', 'film_lists', 'library_people']) {
			const rows = kopi.tables[t]
			for (let i = 0; i === 0 || i < rows.length; i += 200) {
				const r = await api('/api/admin/restore/table', { body: { table: t, clear: i === 0, rows: rows.slice(i, i + 200) }, cookie: admin })
				expect(r.status).toBe(200)
			}
		}
		expect({ library: await antall('library'), film_lists: await antall('film_lists'), library_people: await antall('library_people') }).toEqual(før)
		const heat = await DB.prepare(`SELECT title, owner FROM library WHERE title = 'Heat'`).first()
		expect(heat).toEqual({ title: 'Heat', owner: 'Hallgeir' })
	})

	it('PIN-tabellen kan aldri gjenopprettes', async () => {
		const r = await api('/api/admin/restore/table', { body: { table: 'user_pins', clear: true, rows: [] }, cookie: admin })
		expect(r.status).toBe(400)
	})
})

describe('bildene i sikkerhetskopien (punkt 360)', () => {
	it('kopierer nye bilder til bilder/ og bare én gang', async () => {
		const { env } = await import('cloudflare:test')
		const { backupImages } = await import('../src/ruter/sikkerhetskopi')
		const e = env as any
		await e.IMAGES.put('utgaver/1/front-1765800000000.jpg', new Uint8Array([1, 2, 3]), { httpMetadata: { contentType: 'image/jpeg' } })
		await e.IMAGES.put('utgaver/1/back-1765800000001.jpg', new Uint8Array([4, 5]), { httpMetadata: { contentType: 'image/jpeg' } })
		expect(await backupImages(e)).toBe(2)
		expect(await backupImages(e)).toBe(0)
		const kopi = await e.BACKUP.get('bilder/utgaver/1/front-1765800000000.jpg')
		expect(kopi.httpMetadata.contentType).toBe('image/jpeg')
		expect([...new Uint8Array(await kopi.arrayBuffer())]).toEqual([1, 2, 3])
	})
})
