// Vakt for sikkerhetskopiene (2026-12-28): varsel når nattkopien i skyen eller kopien på Droplet-en mangler eller har feilet
import { env } from 'cloudflare:test'
import { beforeAll, describe, expect, it } from 'vitest'
import { kopiVakt, vurderKopier } from '../src/felles/kopivakt'
import type { Bindings } from '../src/felles/typer'
import { DB, lagSkjema, loggInn } from './hjelp'

beforeAll(async () => {
	await lagSkjema()
	await loggInn('Hallgeir') // første forespørsel kjører skjemaendringene (notices)
})

const nå = Date.parse('2026-12-29T06:29:00Z')
const okTekst = [
	'2026-12-29T05:31:00+00:00 OK filmtip: kopi laget 2026-12-29T02:17:41.396Z',
	'2026-12-29T05:33:00+00:00 OK samler: kopi laget 2026-12-29T02:23:11.000Z',
].join('\n')
const ok = { mtime: '2026-12-29T05:33:00Z', text: okTekst + '\n' }

describe('kopivakt', () => {
	it('alt i orden gir ingen varsler', () => {
		expect(vurderKopier('2026-12-29T02:17:44Z', ok, nå)).toEqual([])
		expect(vurderKopier(undefined, ok, nå)).toEqual([]) // uten R2 (lokalt) sjekkes bare Droplet-en
	})

	it('sier fra når nattkopien i skyen er gammel eller mangler', () => {
		expect(vurderKopier('2026-12-27T02:17:44Z', ok, nå)).toEqual([expect.stringContaining('Nattkopien av Filmtip i skyen er fra')])
		expect(vurderKopier(null, ok, nå)).toEqual(['Det finnes ingen nattkopi av Filmtip i skyen.'])
	})

	it('sier fra om feil, en kopi som uteblir og en Droplet som ikke har kjørt', () => {
		const feil = { mtime: '2026-12-29T05:33:00Z', text: '2026-12-29T05:31:00+00:00 FEIL filmtip: klarte ikke å lage filmtip.db\n2026-12-29T05:33:00+00:00 OK samler: kopi laget 2026-12-29T02:23:11.000Z\n2026-12-29T05:33:00+00:00 FEIL disk: bare 800 MB ledig på Droplet-en\n' }
		expect(vurderKopier('2026-12-29T02:17:44Z', feil, nå)).toEqual(['Droplet-en (filmtip): klarte ikke å lage filmtip.db', 'Droplet-en (disk): bare 800 MB ledig på Droplet-en'])
		// Samlers nattkopi har uteblitt i to netter: Droplet-en har fortsatt den gamle
		const gammelSamler = { ...ok, text: okTekst.replace('2026-12-29T02:23:11', '2026-12-27T02:23:11') }
		expect(vurderKopier('2026-12-29T02:17:44Z', gammelSamler, nå)).toEqual([expect.stringContaining('Nyeste nattkopi av Samler er fra')])
		expect(vurderKopier('2026-12-29T02:17:44Z', { mtime: '2026-12-27T05:33:00Z', text: '' }, nå)).toEqual([
			expect.stringContaining('har ikke kjørt siden'),
			'Droplet-en har ingen kopi av Filmtip.',
			'Droplet-en har ingen kopi av Samler.',
		])
		expect(vurderKopier('2026-12-29T02:17:44Z', 'fikk ikke kontakt med Droplet-en (timeout).', nå)).toEqual(['Fikk ikke sjekket kopien utenfor Cloudflare: fikk ikke kontakt med Droplet-en (timeout).'])
	})

	it('varsler eieren én gang per dag, og spør Droplet-en med nøkkelen', async () => {
		const BACKUP = (env as unknown as { BACKUP: R2Bucket }).BACKUP
		await BACKUP.put('natt/2026-12-29.json', '{}')
		const kall: { url: string; key: string | null }[] = []
		const hent = (async (url: string, init?: RequestInit) => {
			kall.push({ url, key: new Headers(init?.headers).get('x-proxy-key') })
			return new Response(JSON.stringify({ mtime: '2026-12-29T05:33:00Z', text: '2026-12-29T05:31:00+00:00 FEIL filmtip: klarte ikke å lage filmtip.db\n' + okTekst.split('\n')[1] }), { headers: { 'content-type': 'application/json' } })
		}) as typeof fetch
		const e = { ...(env as unknown as Bindings), UPC_PROXY_URL: 'https://proxy.test' }
		// R2 i testen har tidspunktet nå, så bruk ekte klokke for skykopien, men Droplet-svaret er fra «i dag»
		const nu = Date.parse('2026-12-29T06:29:00Z')
		const r = await kopiVakt(e, hent, nu)
		expect(kall).toEqual([{ url: 'https://proxy.test/kopi-status', key: 'test-proxynokkel' }])
		expect(r.problemer).toContain('Droplet-en (filmtip): klarte ikke å lage filmtip.db')
		expect(r.varslet).toBe(true)
		const rad = await DB.prepare(`SELECT username, kind, title, detail FROM notices WHERE key = 'kopi:2026-12-29'`).first<Record<string, string>>()
		expect(rad).toMatchObject({ username: 'Hallgeir', kind: 'kopi', title: 'Sikkerhetskopien trenger tilsyn' })
		expect(rad!.detail).toContain('klarte ikke å lage filmtip.db')
		expect((await kopiVakt(e, hent, nu)).varslet).toBe(false) // samme dag: ikke nytt varsel
		await BACKUP.delete('natt/2026-12-29.json')
	})

	it('gammel proxy, feil nøkkel og manglende nøkkel gir en forståelig melding', async () => {
		const svar = (status: number) => (async () => new Response('{}', { status })) as unknown as typeof fetch
		const e = { ...(env as unknown as Bindings), UPC_PROXY_URL: 'https://proxy.test' }
		const { hentDropletStatus } = await import('../src/felles/kopivakt')
		expect(await hentDropletStatus(e, svar(400))).toContain('ikke oppdatert')
		expect(await hentDropletStatus(e, svar(401))).toContain('avviste nøkkelen')
		expect(await hentDropletStatus({ ...e, UPC_PROXY_KEY: undefined }, svar(200))).toContain('UPC_PROXY_KEY mangler')
	})
})
