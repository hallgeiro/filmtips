// Databaseendringene (punkt 403): kjøres én gang, i rekkefølge, og en publisert endring kan ikke redigeres.
import { beforeAll, describe, expect, it } from 'vitest'
import { ENDRINGER, oppgraderSkjema } from '../src/felles/skjema'
import { api, DB, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

// Fingeravtrykket til hver publiserte endring. Ny endring: legg til en linje. Endre aldri en som står her.
const PUBLISERT = ['4fb1dc30f1f31cd5', 'f03406ab19b0e6f5', 'c2a28a562662feff', '16fafd6457c284c1', '2b7e098bf589f0c7', '7c0c553f62ebc27c', '5b5458af2b2de843', 'd931e5f3c88bb378', '9d74c633e70f6d51', 'f9ed6465bae0c2a1', 'd59e675818a21037', '3a521bc52f275cfa', '8b2e241887852353', 'ccfcffd07d236677', '89aa0cc377bf8be8', 'c73348bef2b583bf']

async function avtrykk(sql: string[]): Promise<string> {
	const tekst = sql.map((s) => s.replace(/\s+/g, ' ').trim()).join(';')
	const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tekst))
	return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
}

const db = () => DB
const nr = async () => (await db().prepare('SELECT nr FROM schema_version').first<{ nr: number }>())?.nr
const nullstill = () => db().batch(['DROP TABLE IF EXISTS schema_version', 'DROP TABLE IF EXISTS prove'].map((s) => db().prepare(s)))

describe('databaseendringer', () => {
	beforeAll(lagSkjema)

	it('publiserte endringer er ikke rørt', async () => {
		expect(await Promise.all(ENDRINGER.map(avtrykk))).toEqual(PUBLISERT)
	})

	it('første forespørsel kjører endringene', async () => {
		await api('/api/login-info')
		expect(await nr()).toBe(ENDRINGER.length)
	})

	it('hver endring kjøres bare én gang, og nye tas fra der databasen står', async () => {
		await nullstill()
		const en = ['CREATE TABLE prove (a INTEGER)']
		const to = ['ALTER TABLE prove ADD COLUMN b TEXT']
		expect(await oppgraderSkjema(db(), [en])).toEqual({ fra: 0, til: 1 })
		expect(await oppgraderSkjema(db(), [en, to])).toEqual({ fra: 1, til: 2 })
		expect(await oppgraderSkjema(db(), [en, to])).toEqual({ fra: 2, til: 2 })
		await db().prepare("INSERT INTO prove (a, b) VALUES (1, 'x')").run()
	})

	it('to samtidige oppgraderinger gir ingen feil', async () => {
		await nullstill()
		const liste = [['CREATE TABLE prove (a INTEGER)'], ['ALTER TABLE prove ADD COLUMN b TEXT']]
		await Promise.all([oppgraderSkjema(db(), liste), oppgraderSkjema(db(), liste)])
		expect(await nr()).toBe(2)
	})

	it('en endring som feiler, blir ikke halvveis', async () => {
		await nullstill()
		await expect(oppgraderSkjema(db(), [['CREATE TABLE prove (a INTEGER)', 'DETTE ER IKKE SQL']])).rejects.toThrow()
		expect(await nr()).toBeUndefined()
		expect(await db().prepare("SELECT name FROM sqlite_master WHERE name = 'prove'").first()).toBeNull()
	})
})

// Tekster om stedene i Referanselister (punkt 598): alle innloggede leser, bare admin skriver, tom tekst fjerner
describe('tekster i Referanselister', () => {
	beforeAll(lagSkjema)
	it('de første tekstene ligger inne, og admin kan endre og fjerne', async () => {
		const bruker = await loggInn('Roy')
		const lest = await api('/api/ref-tekster', { cookie: bruker })
		expect(lest.status).toBe(200)
		expect(lest.data.tekster.Nettsteder).toContain('IMDb')
		expect(lest.data.tekster.DVDBeaver).toContain('DVDBeaver')
		expect((await api('/api/ref-tekster', { method: 'PUT', cookie: bruker, body: { kategori: 'Magasiner', tekst: 'x' } })).status).toBe(403)
		const admin = await loggInnAdmin()
		expect((await api('/api/ref-tekster', { method: 'PUT', cookie: admin, body: { kategori: 'Magasiner', tekst: ' Ny tekst ' } })).status).toBe(200)
		expect((await api('/api/ref-tekster', { cookie: bruker })).data.tekster.Magasiner).toBe('Ny tekst')
		await api('/api/ref-tekster', { method: 'PUT', cookie: admin, body: { kategori: 'Magasiner', tekst: '' } })
		expect((await api('/api/ref-tekster', { cookie: bruker })).data.tekster.Magasiner).toBeUndefined()
	})
})
