// Vakt for sikkerhetskopiene (eieren 2026-12-28, «ja» til varsel på telefonen når en kopi feiler). Kjøres hver morgen i
// nattjobben for varsler (VARSEL_CRON, 07.29 norsk vintertid), etter at Droplet-en har hentet kopiene kl. 06.30.
// Sjekker:
//  1. Filmtips egen nattkopi i R2 (`filmtips-backup/natt/`): den nyeste skal være under 36 timer gammel.
//  2. Kopien utenfor Cloudflare: Droplet-en skriver /var/lib/kopi/status.txt etter hver kjøring, og proxyen der viser den
//     på `/kopi-status` (med nøkkelen). Den skal være under 36 timer gammel, ha OK for både filmtip og samler, og
//     nattkopien den hentet skal være under 36 timer gammel. Det fanger også en Samler-nattkopi som uteblir.
// Er noe galt, får eieren ett varsel i bjella og på telefonen (høyst ett per dag, nøkkel kopi:<dag>).
import { kopiForsinket, BACKUP_LATE_HOURS } from '../ruter/sikkerhetskopi'
import { FIRST_LIB } from './bibliotek'
import { pushTil } from './push'
import { lagVarsler } from './varsler'
import type { Bindings } from './typer'

export const KOPI_APPER = ['filmtip', 'samler'] as const
const GRENSE = BACKUP_LATE_HOURS * 3600 * 1000
const dato = (iso: string) => {
	const d = new Date(iso)
	return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('nb-NO', { timeZone: 'Europe/Oslo', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export type DropletStatus = { mtime: string; text: string }

/** Problemene som skal varsles, som korte setninger. Tom liste = alt i orden. */
export function vurderKopier(sky: string | null | undefined, droplet: DropletStatus | string, nå = Date.now()): string[] {
	const ut: string[] = []
	if (sky !== undefined && kopiForsinket(sky, nå)) ut.push(sky ? `Nattkopien av Filmtip i skyen er fra ${dato(sky)}.` : 'Det finnes ingen nattkopi av Filmtip i skyen.')
	if (typeof droplet === 'string') {
		ut.push(`Fikk ikke sjekket kopien utenfor Cloudflare: ${droplet}`)
		return ut
	}
	if (nå - Date.parse(droplet.mtime) > GRENSE) ut.push(`Kopien på Droplet-en har ikke kjørt siden ${dato(droplet.mtime)}.`)
	const linjer = droplet.text.split('\n').map((l) => /^(\S+) (OK|FEIL) ([\w-]+): (.*)$/.exec(l.trim())).filter((m) => m !== null)
	for (const m of linjer) if (m[2] === 'FEIL') ut.push(`Droplet-en (${m[3]}): ${m[4]}`)
	for (const app of KOPI_APPER) {
		const ok = linjer.find((m) => m[2] === 'OK' && m[3] === app)
		if (!ok) {
			if (!linjer.some((m) => m[2] === 'FEIL' && m[3] === app)) ut.push(`Droplet-en har ingen kopi av ${app === 'filmtip' ? 'Filmtip' : 'Samler'}.`)
			continue
		}
		const laget = /kopi laget (\S+)/.exec(ok[4])?.[1]
		if (laget && nå - Date.parse(laget) > GRENSE) ut.push(`Nyeste nattkopi av ${app === 'filmtip' ? 'Filmtip' : 'Samler'} er fra ${dato(laget)}.`)
	}
	return ut
}

async function nyesteSkykopi(env: Bindings): Promise<string | null | undefined> {
	if (!env.BACKUP) return undefined
	let nyeste: string | null = null
	let cursor: string | undefined
	do {
		const l = await env.BACKUP.list({ prefix: 'natt/', cursor })
		for (const o of l.objects) {
			const t = o.uploaded.toISOString()
			if (!nyeste || t > nyeste) nyeste = t
		}
		cursor = l.truncated ? l.cursor : undefined
	} while (cursor)
	return nyeste
}

export async function hentDropletStatus(env: Bindings, hent: typeof fetch = fetch): Promise<DropletStatus | string> {
	if (!env.UPC_PROXY_URL || !env.UPC_PROXY_KEY) return 'hemmeligheten UPC_PROXY_KEY mangler i Filmtip (samme verdi som PROXY_KEY på Droplet-en).'
	try {
		const r = await hent(`${env.UPC_PROXY_URL}/kopi-status`, { headers: { 'x-proxy-key': env.UPC_PROXY_KEY }, signal: AbortSignal.timeout(15000) })
		if (r.status === 400) return 'proxyen på Droplet-en er ikke oppdatert (kjenner ikke /kopi-status).'
		if (r.status === 401) return 'Droplet-en avviste nøkkelen (UPC_PROXY_KEY er ikke lik PROXY_KEY).'
		if (r.status === 404) return 'Droplet-en har ingen status.txt (kopien har ikke kjørt med det nye skriptet).'
		if (!r.ok) return `Droplet-en svarte ${r.status}.`
		const j = (await r.json()) as Partial<DropletStatus>
		if (typeof j.mtime !== 'string' || typeof j.text !== 'string') return 'uventet svar fra Droplet-en.'
		return { mtime: j.mtime, text: j.text }
	} catch (e) {
		return `fikk ikke kontakt med Droplet-en (${(e as Error).message}).`
	}
}

/** Sjekker kopiene og varsler eieren. Gir problemene (tom liste = alt i orden). */
export async function kopiVakt(env: Bindings, hent: typeof fetch = fetch, nå = Date.now()): Promise<{ problemer: string[]; varslet: boolean }> {
	const [sky, droplet] = await Promise.all([nyesteSkykopi(env).catch(() => null), hentDropletStatus(env, hent)])
	const problemer = vurderKopier(sky, droplet, nå)
	if (!problemer.length) return { problemer, varslet: false }
	const til = env.KOPI_VARSEL_TIL || FIRST_LIB
	const dag = new Date(nå).toISOString().slice(0, 10)
	const detail = problemer.join(' ')
	const ny = await lagVarsler(env.DB, [{ username: til, kind: 'kopi', key: `kopi:${dag}`, title: 'Sikkerhetskopien trenger tilsyn', detail }])
	if (ny) await pushTil(env, [til], 'notice', { title: 'Sikkerhetskopien trenger tilsyn', body: detail.slice(0, 180), url: '/?vis=varsler', tag: 'kopi' })
	return { problemer, varslet: ny > 0 }
}
