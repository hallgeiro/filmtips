// Nattrapport (eieren 2026-12-28, forslag 1: «én side i Admin som viser hva nattjobbene gjorde og hva som feilet»).
// Hver nattjobb skriver én liten fil i R2-bøtta for sikkerhetskopiene (BACKUP), ikke i D1:
//   rapport/ÅÅÅÅ-MM-DD/<starttid>-<jobb>-<4 tegn>.json   { jobb, start, ms, ok, tekst, resultat, feil }
// Det viktigste (ok, kort tekst, varighet) står også i filens customMetadata, så Admin leser hele rapporten med ett
// list-kall. Filer eldre enn RAPPORT_DAGER slettes etter sikkerhetskopien hver natt. `natt/` (selve kopiene) røres ikke.
import type { Bindings } from './typer'

export const RAPPORT_DAGER = 14
const PREFIKS = 'rapport/'

export type Linje = { jobb: string; start: string; ms: number; ok: boolean; tekst: string }
/** Gjør et resultat om til en kort tekst. `ok: false` gir rød linje selv om jobben ikke kastet en feil. */
export type Beskriv<T> = (r: T) => string | { tekst: string; ok?: boolean }

const kutt = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

/** Feil som jobben selv har fanget, i `feil`-felt på toppen eller ett nivå ned (slik nattligeVarsler gjør). */
export function fangedeFeil(r: unknown): string[] {
	if (!r || typeof r !== 'object') return []
	const ut: string[] = []
	const o = r as Record<string, unknown>
	if (typeof o.feil === 'string' && o.feil) ut.push(o.feil)
	for (const [k, v] of Object.entries(o)) {
		if (!v || typeof v !== 'object' || Array.isArray(v)) continue
		const vv = v as Record<string, unknown>
		if (typeof vv.feil === 'string') ut.push(`${k}: ${vv.feil}`)
		// Svar per kilde som «feil: …» (labelkatalogen, nye utgaver)
		for (const [kk, x] of Object.entries(vv)) if (typeof x === 'string' && /^feil\b/i.test(x)) ut.push(`${k} ${kk}: ${x.replace(/^feil:?\s*/i, '')}`)
	}
	if (Array.isArray(o.errors) && o.errors.length) ut.push(`${o.errors.length} feil: ${o.errors.slice(0, 3).join('; ')}`)
	return ut
}

/**
 * Kjører en nattjobb og skriver en linje i nattrapporten. Kaster aldri: gir `{ ok, verdi }`, der verdi er undefined
 * når jobben feilet. Skrivingen til R2 får heller ikke stoppe resten av natten.
 */
export async function loggJobb<T>(env: Bindings, jobb: string, fn: () => Promise<T>, beskriv?: Beskriv<T>): Promise<{ ok: boolean; verdi?: T }> {
	const t0 = Date.now()
	let verdi: T | undefined
	let ok = true
	let tekst = ''
	let resultat: unknown = null
	try {
		verdi = await fn()
		resultat = verdi ?? null
		const b = beskriv ? beskriv(verdi) : ''
		tekst = typeof b === 'string' ? b : b.tekst
		const fanget = fangedeFeil(verdi)
		if (fanget.length) {
			ok = false
			tekst = [tekst, ...fanget].filter(Boolean).join(' · ')
		}
		if (typeof b === 'object' && b.ok === false) ok = false
	} catch (e) {
		ok = false
		tekst = `Feilet: ${(e as Error)?.message ?? String(e)}`
		console.error(jobb, e)
	}
	await skrivLinje(env, { jobb, start: new Date(t0).toISOString(), ms: Date.now() - t0, ok, tekst: tekst || 'Ferdig' }, resultat)
	return { ok, verdi }
}

export async function skrivLinje(env: Bindings, l: Linje, resultat: unknown = null) {
	if (!env.BACKUP) return
	// Et tilfeldig tillegg, så to kjøringer av samme jobb i samme millisekund ikke skriver over hverandre
	const key = `${PREFIKS}${l.start.slice(0, 10)}/${l.start.replace(/[:.]/g, '-')}-${l.jobb}-${Math.random().toString(36).slice(2, 6)}.json`
	// customMetadata kan være høyst 2 kB til sammen; teksten kuttes derfor
	await env.BACKUP.put(key, JSON.stringify({ ...l, resultat }), {
		httpMetadata: { contentType: 'application/json' },
		customMetadata: { jobb: l.jobb, start: l.start, ms: String(l.ms), ok: l.ok ? '1' : '0', tekst: kutt(l.tekst, 600) },
	}).catch((e) => console.error('Nattrapport', e))
}

/** Alle linjene, nyeste først. */
export async function lesRapport(env: Bindings): Promise<Linje[]> {
	if (!env.BACKUP) return []
	const ut: Linje[] = []
	let cursor: string | undefined
	do {
		// `include` finnes i R2, men mangler i typene vi har
		const l = await env.BACKUP.list({ prefix: PREFIKS, cursor, include: ['customMetadata'] } as R2ListOptions)
		for (const o of l.objects) {
			const m = o.customMetadata ?? {}
			ut.push({ jobb: m.jobb ?? o.key, start: m.start ?? o.uploaded.toISOString(), ms: Number(m.ms) || 0, ok: m.ok === '1', tekst: m.tekst ?? '' })
		}
		cursor = l.truncated ? l.cursor : undefined
	} while (cursor)
	return ut.sort((a, b) => b.start.localeCompare(a.start))
}

/** Sletter dagene som er eldre enn RAPPORT_DAGER. */
export async function ryddRapport(env: Bindings, nå = Date.now()): Promise<number> {
	if (!env.BACKUP) return 0
	const grense = new Date(nå - RAPPORT_DAGER * 86400_000).toISOString().slice(0, 10)
	const gamle: string[] = []
	let cursor: string | undefined
	do {
		const l = await env.BACKUP.list({ prefix: PREFIKS, cursor })
		for (const o of l.objects) if (o.key.slice(PREFIKS.length, PREFIKS.length + 10) < grense) gamle.push(o.key)
		cursor = l.truncated ? l.cursor : undefined
	} while (cursor)
	for (let i = 0; i < gamle.length; i += 1000) await env.BACKUP.delete(gamle.slice(i, i + 1000))
	return gamle.length
}
