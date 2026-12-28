// Varsler på telefonen (punkt 422): push også når appen er lukket. Bygger på Web Push (src/felles/webpush.ts).
//
// Hver enhet som slår på varsler, blir én rad i push_subs (endepunktet hos Apple/Google/Mozilla og nøklene). Valget av hva
// som varsles, står per enhet i `kinds`. Nøkkelparet appen signerer med, lages første gang og ligger i push_keys.
// Hendelsene som sender:
//  - rec:     noen anbefaler en film (alle andre får varsel)
//  - comment: noen kommenterer anbefalingen din
//  - night:   en ny filmkveld du er invitert til
//  - notice:  nytt under bjellen (nattjobben i src/felles/varsler.ts)
// På iPhone virker push bare når appen er lagt på Hjem-skjermen (iOS 16.4 eller nyere).
import { lagVapid, sendPush, type Vapid } from './webpush'
import type { Bindings, Ctx } from './typer'

export const PUSH_KINDS = ['rec', 'comment', 'night', 'notice'] as const
export type PushKind = (typeof PUSH_KINDS)[number]
export const asKinds = (x: unknown): PushKind[] => (Array.isArray(x) ? PUSH_KINDS.filter((k) => x.includes(k)) : [...PUSH_KINDS])

export type PushInnhold = { title: string; body: string; url: string; tag?: string }

// Avsender i VAPID: en https-adresse (Apple krever mailto: eller https:), ikke noens e-post
const SUBJECT = 'https://filmtip.fun'
// Et abonnement som har feilet så mange ganger på rad (uten 404/410), slettes
const MAKS_FEIL = 20

const vapidCache = new WeakMap<D1Database, Promise<Vapid>>()

/** Appens nøkkelpar. Lages og lagres første gang; to samtidige forespørsler får samme par (INSERT OR IGNORE og ny lesing). */
export function hentVapid(db: D1Database): Promise<Vapid> {
	let p = vapidCache.get(db)
	if (!p) {
		p = (async () => {
			const les = () => db.prepare(`SELECT public_key, private_jwk FROM push_keys WHERE id = 1`).first<{ public_key: string; private_jwk: string }>()
			let r = await les()
			if (!r) {
				const ny = await lagVapid()
				await db.prepare(`INSERT OR IGNORE INTO push_keys (id, public_key, private_jwk) VALUES (1, ?, ?)`).bind(ny.publicKey, JSON.stringify(ny.privateJwk)).run()
				r = await les()
			}
			return { publicKey: r!.public_key, privateJwk: JSON.parse(r!.private_jwk) }
		})().catch((e) => {
			vapidCache.delete(db)
			throw e
		})
		vapidCache.set(db, p)
	}
	return p
}

type Rad = { endpoint: string; p256dh: string; auth: string; username: string }

/** Sender til alle enheter for brukerne som har valgt denne typen (null = alle enheter, for prøvevarselet). Feil stopper aldri det som utløste varselet. */
export async function pushTil(env: Bindings, brukere: string[], kind: PushKind | null, innhold: PushInnhold): Promise<{ sendt: number; feil: number }> {
	const navn = [...new Set(brukere)].filter(Boolean)
	if (!navn.length) return { sendt: 0, feil: 0 }
	let sendt = 0
	let feil = 0
	try {
		const { results } = await env.DB.prepare(
			`SELECT endpoint, p256dh, auth, username FROM push_subs WHERE username IN (${navn.map(() => '?').join(',')}) AND (',' || kinds || ',') LIKE ?`,
		)
			.bind(...navn, kind ? `%,${kind},%` : '%')
			.all<Rad>()
		if (!results.length) return { sendt, feil }
		const vapid = await hentVapid(env.DB)
		await Promise.all(
			results.map(async (s) => {
				let status = 0
				try {
					status = await sendPush(vapid, s, innhold, SUBJECT)
				} catch (e) {
					console.error('Push', (e as Error).message)
				}
				if (status >= 200 && status < 300) {
					sendt++
					await env.DB.prepare(`UPDATE push_subs SET last_ok_at = datetime('now'), fails = 0 WHERE endpoint = ?`).bind(s.endpoint).run()
				} else if (status === 404 || status === 410) {
					// Abonnementet er borte (appen slettet, varsler slått av i Innstillinger)
					await env.DB.prepare(`DELETE FROM push_subs WHERE endpoint = ?`).bind(s.endpoint).run()
				} else {
					feil++
					console.error('Push: svar', status)
					await env.DB.prepare(`UPDATE push_subs SET fails = fails + 1 WHERE endpoint = ?`).bind(s.endpoint).run()
					await env.DB.prepare(`DELETE FROM push_subs WHERE endpoint = ? AND fails >= ?`).bind(s.endpoint, MAKS_FEIL).run()
				}
			}),
		)
	} catch (e) {
		console.error('Push', (e as Error).message)
	}
	return { sendt, feil }
}

/** Varsler for nattjobbens nye rader i notices (id over `etterId`): ett varsel per bruker, med antallet når det er flere. */
export async function pushNyeVarsler(env: Bindings, etterId: number): Promise<number> {
	const { results } = await env.DB.prepare(`SELECT username, COUNT(*) AS n, MAX(title) AS title, MAX(detail) AS detail FROM notices WHERE id > ? GROUP BY username`)
		.bind(etterId)
		.all<{ username: string; n: number; title: string; detail: string | null }>()
	let sendt = 0
	for (const r of results) {
		const innhold: PushInnhold =
			r.n === 1
				? { title: r.title, body: r.detail || 'Nytt varsel i Filmtip', url: '/?vis=varsler', tag: 'varsler' }
				: { title: `${r.n} nye varsler`, body: 'Nye utgaver, filmer fra dem du følger og nye sesonger', url: '/?vis=varsler', tag: 'varsler' }
		sendt += (await pushTil(env, [r.username], 'notice', innhold)).sendt
	}
	return sendt
}

export const sisteVarselId = async (db: D1Database) => (await db.prepare(`SELECT MAX(id) AS id FROM notices`).first<{ id: number | null }>())?.id ?? 0

/** Sender i bakgrunnen, så svaret til den som anbefalte (o.l.) ikke venter på push-tjenestene */
export function pushIBakgrunn(c: Ctx, brukere: string[], kind: PushKind, innhold: PushInnhold) {
	const p = pushTil(c.env, brukere, kind, innhold)
	try {
		c.executionCtx.waitUntil(p)
	} catch {
		// uten executionCtx (bør ikke skje i Workeren): sendingen fullføres så langt den rekker
	}
}
