// Omslag på DVDBeavers bokslister (punkt 593, skjerpet i punkt 603). Eieren 2027-01-01: boksen skal vise forsiden til
// akkurat den boksen, ikke en annen utgave med de samme filmene (f.eks. Indicators Dietrich-boks på Criterions).
// Listetittelen er «DVDBeaver ÅR: n. Navn (Label[, Format])». En utgave velges når
//   - formatet stemmer (når listen oppgir format), og labelen ikke er en annen (Indicator = Powerhouse, Masters of Cinema = Eureka),
//   - og navnet ligner boksens navn, eller utgaven har minst to og minst halvparten av filmene og samme label
//     (uten label på listen holder det med filmene; uten label på utgaven kreves navnet).

export type BoksKandidat = {
	list_id: number
	edition_id: number
	hits: number
	n: number
	edition: string | null
	label: string | null
	format: string | null
}

const FORMATER = ['4K UHD', 'Blu-ray', 'DVD']
const STOPP = new Set(
	'the a an of and in at by to on with for film films collection collections vol volume series set box boxset edition limited le bd uhd blu ray dvd 4k s complete'.split(' '),
)

export function labelNokkel(l: string | null | undefined): string | null {
	const s = (l ?? '').toLowerCase().trim()
	if (!s) return null
	if (/indicator|powerhouse/.test(s)) return 'powerhouse'
	if (/eureka|masters of cinema/.test(s)) return 'eureka'
	return s.replace(/^the\s+/, '').split(/[^a-z0-9]+/)[0] || null
}

export function ord(s: string | null | undefined): Set<string> {
	const t = (s ?? '')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
	return new Set(t.filter((w) => w && !STOPP.has(w)))
}

// Hvor godt to navn ligner: andelen av ordene i det korteste navnet som også står i det andre
export function navnLikhet(a: string | null | undefined, b: string | null | undefined): number {
	const A = ord(a)
	const B = ord(b)
	const min = Math.min(A.size, B.size)
	if (min < 2) return 0
	let felles = 0
	for (const w of A) if (B.has(w)) felles++
	return felles / min
}

export function lesBoksTittel(tittel: string): { navn: string; label: string | null; format: string | null } {
	let navn = tittel.replace(/^DVDBeaver \d{4}:\s*/, '').replace(/^\d+\.\s*/, '')
	let label: string | null = null
	let format: string | null = null
	const m = navn.match(/\s*\(([^()]*)\)\s*$/)
	if (m) {
		navn = navn.slice(0, m.index).trim()
		const deler = m[1].split(',').map((x) => x.trim())
		const f = FORMATER.find((x) => deler.includes(x))
		if (f) format = f
		label = deler.filter((x) => !FORMATER.includes(x))[0] || null
	}
	return { navn, label, format }
}

export function velgBoksomslag(tittel: string, kandidater: BoksKandidat[]): number | null {
	const liste = lesBoksTittel(tittel)
	const lk = labelNokkel(liste.label)
	const gode = []
	for (const k of kandidater) {
		if (liste.format && !(k.format ?? '').split('|').includes(liste.format)) continue
		const ek = labelNokkel(k.label)
		if (lk && ek && lk !== ek) continue
		const navn = navnLikhet(liste.navn, k.edition) >= 0.8
		const filmer = k.hits >= 2 && k.hits * 2 >= k.n && (!lk || ek === lk)
		if (!navn && !filmer) continue
		gode.push({ k, navn, lik: !!lk && ek === lk })
	}
	gode.sort((x, y) => Number(y.navn) - Number(x.navn) || Number(y.lik) - Number(x.lik) || y.k.hits - x.k.hits || x.k.edition_id - y.k.edition_id)
	return gode[0]?.k.edition_id ?? null
}
