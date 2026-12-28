import { tmdb } from './tmdb'
import { infoCache } from './filminfo'
import type { Ctx } from './typer'
// TV-sesonger som utgaver (punkt 487, eieren 2026-12-28). Sesongen står i navnet på utgaven («Sesong 1», «Sesong 1–4»,
// «Season 2», «The Complete Series»), så det trengs ingen egen kolonne i D1. Funksjonene her leser sesongene fra navnet,
// og regner ut hvor mange sesonger TMDB har som faktisk er sendt (TMDB teller også sesonger som bare er annonsert).

const ORDENS: Record<string, number> = {
	first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
	eleventh: 11, twelfth: 12, første: 1, andre: 2, tredje: 3, fjerde: 4, femte: 5, sjette: 6, sjuende: 7, syvende: 7, åttende: 8,
	niende: 9, tiende: 10,
}

export type Sesonger = { alle: boolean; nr: number[] }

// Sesongene i et utgavenavn eller en tittel. null = ingen sesong nevnt.
// «Sesong 1», «Season 1-3», «Sesong 1, 2 og 4», «Seasons 1 & 2», «S01», «The Complete First, Second And Third Seasons»,
// «Complete Series», «Komplett serie», «Alle sesonger», «The entire mystery» gir ikke treff (bare ordene over).
export function sesongerFra(tekst: string | null | undefined): Sesonger | null {
	const t = String(tekst ?? '').toLowerCase()
	if (!t.trim()) return null
	const nr = new Set<number>()
	const leggTil = (a: number, b = a) => {
		if (!(a > 0 && b >= a && b - a < 60 && b < 100)) return
		for (let i = a; i <= b; i++) nr.add(i)
	}
	// «sesong 1–3, 5 og 7» / «seasons 1 & 2» / «season 4»
	for (const m of t.matchAll(/\b(?:sesong(?:er|ene)?|seasons?|series)\s+(\d{1,2}(?:\s*(?:[-–—]|to|til)\s*\d{1,2})?(?:\s*(?:,|&|og|and|\+)\s*\d{1,2}(?:\s*(?:[-–—]|to|til)\s*\d{1,2})?)*)/g)) {
		for (const del of m[1].split(/\s*(?:,|&|og|and|\+)\s*/)) {
			const [a, b] = del.split(/\s*(?:[-–—]|to|til)\s*/).map(Number)
			leggTil(a, b || a)
		}
	}
	// «S01», «S1–S3»
	for (const m of t.matchAll(/\bs(\d{1,2})(?:\s*[-–]\s*s?(\d{1,2}))?\b/g)) leggTil(Number(m[1]), Number(m[2] || m[1]))
	// «1. sesong», «2nd season», «the complete first, second and third seasons»
	const ord = Object.keys(ORDENS).join('|')
	for (const m of t.matchAll(new RegExp(`((?:\\b(?:${ord}|\\d{1,2}(?:st|nd|rd|th|\\.))\\b\\s*(?:,|&|and|og)?\\s*)+)\\s*(?:seasons?|sesong(?:er)?)\\b`, 'g'))) {
		for (const w of m[1].match(new RegExp(`\\b(?:${ord})\\b|\\d{1,2}(?=st|nd|rd|th|\\.)`, 'g')) ?? []) leggTil(ORDENS[w] ?? Number(w))
	}
	const alle = /\b(?:complete\s+(?:tv\s+)?(?:series|collection|seasons?)|the\s+complete\s+series|komplett(?:e)?(?:\s+serie(?:n)?)?|alle\s+sesong(?:er|ene)|hele\s+serien|all\s+seasons)\b/.test(t)
	if (!nr.size && !alle) return null
	// «The Complete First, Second And Third Seasons»: nummer vinner over «complete»
	return { alle: alle && !nr.size, nr: [...nr].sort((a, b) => a - b) }
}

// Sesongnummer som tekst: «Sesong 2», «Sesong 1–4», «Sesong 1, 3 og 5», «Sesong 1–3 og 5»
export function sesongNavn(nr: number[]): string {
	const s = [...new Set(nr.filter((n) => n > 0))].sort((a, b) => a - b)
	if (!s.length) return ''
	const deler: string[] = []
	for (let i = 0; i < s.length; ) {
		let j = i
		while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++
		deler.push(j > i ? `${s[i]}–${s[j]}` : String(s[i]))
		i = j + 1
	}
	return `Sesong ${deler.length > 1 ? `${deler.slice(0, -1).join(', ')} og ${deler.at(-1)}` : deler[0]}`
}

export type SesongStatus = { utgitt: number; episoder: number | null; kommer: { nr: number; dato: string | null } | null; premiere?: string | null } // premiere: datoen sesong `utgitt` startet

// Sesonger som er sendt, ut fra TMDB sitt svar på /tv/:id. Spesialsesongen (0) telles ikke. En sesong er sendt når den har
// en dato som ikke er etter i dag; uten sesongliste brukes number_of_seasons som før. `kommer` er den neste sesongen.
export function sendteSesonger(d: any, idag = new Date().toISOString().slice(0, 10)): SesongStatus {
	const liste = ((d?.seasons ?? []) as any[]).filter((s) => Number(s?.season_number) > 0).sort((a, b) => a.season_number - b.season_number)
	const antall = Math.max(0, Math.round(Number(d?.number_of_seasons) || 0))
	const epTotalt = Math.max(0, Math.round(Number(d?.number_of_episodes) || 0)) || null
	if (!liste.length) return { utgitt: antall, episoder: epTotalt, kommer: null }
	const sendt = (s: any) => !!s.air_date && String(s.air_date) <= idag
	const sendte = liste.filter(sendt)
	const sist = d?.last_episode_to_air
	let utgitt = sendte.length ? Math.max(...sendte.map((s) => Number(s.season_number))) : 0
	if (Number(sist?.season_number) > utgitt) utgitt = Number(sist.season_number)
	// Episodene: alle i de sendte sesongene, men bare de som er sendt i sesongen som pågår
	let episoder = 0
	for (const s of liste.filter((x) => x.season_number <= utgitt)) {
		const n = Math.max(0, Math.round(Number(s.episode_count) || 0))
		episoder += s.season_number === Number(sist?.season_number) && Number(sist?.episode_number) > 0 ? Math.min(n, Number(sist.episode_number)) : n
	}
	const neste = liste.find((s) => s.season_number > utgitt)
	const nesteEp = d?.next_episode_to_air
	const dato = neste ? (Number(nesteEp?.season_number) === neste.season_number && nesteEp?.air_date) || neste.air_date || null : null
	const premiere = liste.find((s) => s.season_number === utgitt)?.air_date || null
	return { utgitt, episoder: episoder || (utgitt === antall ? epTotalt : null), kommer: neste ? { nr: neste.season_number, dato } : null, premiere }
}

// Sesongstatus for en serie fra TMDB. Svaret hurtigbufres i ett døgn (samme oppslag som film_info bruker), så en ny sesong
// vises senest dagen etter at den er sendt. Rettes også `film_info`, som ellers bare hentes én gang (punkt 248).
export async function sesongStatus(c: Ctx, tmdbId: number): Promise<SesongStatus | null> {
	try {
		const s = sendteSesonger(await tmdb(c, `/tv/${tmdbId}`, {}, 86400))
		await c.env.DB.prepare(
			`UPDATE film_info SET seasons = ?, episodes = COALESCE(?, episodes) WHERE media_type = 'tv' AND tmdb_id = ? AND (seasons IS NOT ? OR (? IS NOT NULL AND episodes IS NOT ?))`,
		)
			.bind(s.utgitt, s.episoder, tmdbId, s.utgitt, s.episoder, s.episoder)
			.run()
			.catch(() => {})
		const hit = infoCache.get(`tv:${tmdbId}`)
		if (hit) Object.assign(hit, { seasons: s.utgitt, episodes: s.episoder ?? hit.episodes })
		return s
	} catch {
		return null
	}
}
