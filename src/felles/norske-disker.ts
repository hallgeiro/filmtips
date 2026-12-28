// «Norske filmer på disk» (oktober 2023): lista eieren fant 2026-12-28 (punkt 480). Laget fra PDF-en med
// /mnt/project-files/filmtips/strekkode/lag-norske-disker.py, og ligger som fast fil fordi den bare leses.
// Nøkkel: EAN-13 (UPC-A med 0 foran). Verdi: én rad per utgave med [tittel, utgivelsesår, utgiver, regissør, format, IMDb-id].
// Koder som ikke besto kontrollsifferet er utelatt. Flere rader på samme kode er som regel en boks.
import data from '../data/norske-disker.json'

export type NorskDisk = { title: string; year: number | null; publisher: string | null; director: string | null; format: string | null; imdb: string | null }

const LISTE = data as unknown as Record<string, [string, number | null, string | null, string | null, string | null, string | null][]>

export function finnNorskDisk(codes: string[]): NorskDisk[] {
	for (const k of codes) {
		const rader = LISTE[k.length === 12 ? '0' + k : k]
		if (rader?.length) return rader.map(([title, year, publisher, director, format, imdb]) => ({ title, year, publisher, director, format, imdb }))
	}
	return []
}

// Samme film på flere rader (f.eks. DVD og «Ambassadepakken» med samme kode) teller som én
export function filmerIDisken(rader: NorskDisk[]): NorskDisk[] {
	const sett = new Set<string>()
	return rader.filter((r) => {
		const k = r.imdb ?? r.title.replace(/\s*\(.*$/, '').toLowerCase()
		return sett.has(k) ? false : (sett.add(k), true)
	})
}

// Navnet på boksen: teksten i parentes som går igjen i titlene («… (Arne Skouen - Den Komplette Filmsamlingen)»)
export function boksnavn(rader: NorskDisk[]): string | null {
	const p = rader.map((r) => r.title.match(/\(([^()]+)\)?\s*$/)?.[1]?.trim()).filter((x): x is string => !!x)
	const tell = new Map<string, number>()
	for (const x of p) tell.set(x, (tell.get(x) ?? 0) + 1)
	const best = [...tell].sort((a, b) => b[1] - a[1])[0]
	return best && best[1] >= 2 ? best[0] : null
}

// Tittelen uten boksnavnet i parentes
export function rensDiskTittel(t: string): string {
	return t.replace(/\s*\([^()]*\)?\s*$/, '').trim() || t
}
