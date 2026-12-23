// Utlån (punkt 420): «Lånt ut til …» med dato, merket i Bibliotek, listen over det som er ute og historikken
import { beforeAll, describe, expect, it } from 'vitest'
import { api, DB, lagSkjema, loggInn } from './hjelp'

let roy = ''
let egil = ''
let heat = 0
let akira = 0
beforeAll(async () => {
	await lagSkjema()
	roy = await loggInn('Roy')
	egil = await loggInn('Egil')
	heat = Number((await DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type, tmdb_id) VALUES ('Heat', 1995, '4K UHD|DVD', 'Roy', 'movie', 949)`).run()).meta.last_row_id)
	akira = Number((await DB.prepare(`INSERT INTO library (title, year, formats, owner, media_type, tmdb_id) VALUES ('Akira', 1988, 'Blu-ray', 'Roy', 'movie', 149)`).run()).meta.last_row_id)
	await DB.prepare(`INSERT INTO library_editions (library_id, format, label) VALUES (?, '4K UHD', 'Arrow'), (?, 'DVD', NULL)`).bind(heat, heat).run()
})

const lån = (body: any, cookie = roy) => api('/api/library/loans', { body, cookie })

describe('utlån', () => {
	it('låner ut, og samme film kan ikke lånes ut to ganger', async () => {
		const a = await lån({ library_id: akira, borrower: '  Ola  Nordmann ', lent_on: '2026-12-01', due_on: '2026-12-10', note: 'Med esken' })
		expect(a.status).toBe(200)
		expect(a.data.loan).toMatchObject({ owner: 'Roy', borrower: 'Ola Nordmann', lent_on: '2026-12-01', due_on: '2026-12-10', returned_on: null, title: 'Akira' })
		const b = await lån({ library_id: akira, borrower: 'Kari' })
		expect(b.status).toBe(409)
		expect(b.data.error).toContain('Ola Nordmann')
	})
	it('avviser feil: uten navn, ugyldig dato, frist før utlånet, andres film og ukjent utgave', async () => {
		expect((await lån({ library_id: heat, borrower: '' })).status).toBe(400)
		expect((await lån({ library_id: heat, borrower: 'X', lent_on: '23.12.2026' })).status).toBe(400)
		expect((await lån({ library_id: heat, borrower: 'X', lent_on: '2026-12-10', due_on: '2026-12-01' })).status).toBe(400)
		expect((await lån({ library_id: heat, borrower: 'X' }, egil)).status).toBe(404)
		expect((await lån({ library_id: heat, borrower: 'X', edition_id: 99999 })).status).toBe(400)
		expect((await api('/api/library/loans', { body: { library_id: heat, borrower: 'X' } })).status).toBe(401)
	})
	it('én utgave kan lånes ut, og en annen utgave av samme film også', async () => {
		const eds = (await api(`/api/library/loans?library_id=${heat}`, { cookie: roy })).data.editions
		expect(eds).toHaveLength(2)
		const a = await lån({ library_id: heat, edition_id: eds[0].id, borrower: 'Kari' })
		expect(a.data.loan).toMatchObject({ edition_format: '4K UHD', edition_label: 'Arrow' })
		expect((await lån({ library_id: heat, edition_id: eds[0].id, borrower: 'Per' })).status).toBe(409)
		expect((await lån({ library_id: heat, borrower: 'Per' })).status).toBe(409) // hele filmen, men én utgave er ute
		expect((await lån({ library_id: heat, edition_id: eds[1].id, borrower: 'Per' })).status).toBe(200)
	})
	it('listen viser det som er ute, eldste først, og bare for eieren', async () => {
		const r = await api('/api/library/loans', { cookie: roy })
		expect(r.data.loans.map((l: any) => l.borrower)).toEqual(['Ola Nordmann', 'Kari', 'Per'])
		expect((await api('/api/library/loans', { cookie: egil })).data.loans).toEqual([])
	})
	it('merket i Bibliotek vises bare i ditt eget bibliotek', async () => {
		const mitt = await api('/api/library?owner=Roy', { cookie: roy })
		expect(mitt.data.results.find((m: any) => m.title === 'Akira').loan_to).toBe('Ola Nordmann')
		const andres = await api('/api/library?owner=Roy', { cookie: egil })
		expect(andres.data.results.find((m: any) => m.title === 'Akira').loan_to).toBeNull()
	})
	it('kommet tilbake, angre, historikk og navneforslag', async () => {
		const id = (await api('/api/library/loans', { cookie: roy })).data.loans[0].id
		expect((await api(`/api/library/loans/${id}/returned`, { body: {}, cookie: egil })).status).toBe(404)
		const r = await api(`/api/library/loans/${id}/returned`, { body: { returned_on: '2026-12-09' }, cookie: roy })
		expect(r.data.loan.returned_on).toBe('2026-12-09')
		expect((await api('/api/library/loans', { cookie: roy })).data.loans).toHaveLength(2)
		const f = await api(`/api/library/loans?library_id=${akira}`, { cookie: roy })
		expect(f.data.loans).toHaveLength(1)
		expect(f.data.borrowers).toEqual(expect.arrayContaining(['Ola Nordmann', 'Kari', 'Per']))
		expect((await lån({ library_id: akira, borrower: 'Kari' })).status).toBe(200) // kan lånes ut igjen
		const lib = await api('/api/library?owner=Roy', { cookie: roy })
		expect(lib.data.results.find((m: any) => m.title === 'Akira').loan_to).toBe('Kari')
		expect((await api('/api/library/loans?all=1', { cookie: roy })).data.loans).toHaveLength(4)
	})
	it('endrer og sletter et utlån', async () => {
		const l = (await api('/api/library/loans', { cookie: roy })).data.loans.find((x: any) => x.borrower === 'Per')
		const r = await api(`/api/library/loans/${l.id}`, { method: 'PUT', body: { borrower: 'Per Hansen', lent_on: '2026-12-20' }, cookie: roy })
		expect(r.data.loan).toMatchObject({ borrower: 'Per Hansen', lent_on: '2026-12-20', due_on: null })
		expect((await api(`/api/library/loans/${l.id}`, { method: 'DELETE', cookie: egil })).status).toBe(404)
		expect((await api(`/api/library/loans/${l.id}`, { method: 'DELETE', cookie: roy })).status).toBe(200)
		expect((await api('/api/library/loans', { cookie: roy })).data.loans.map((x: any) => x.borrower)).not.toContain('Per Hansen')
	})
})
