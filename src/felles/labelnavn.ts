// Felles navn på labels (punkt 432, eieren 2026-12-25: «mange kan slås sammen for eksempel Criterion og The Criterion
// Collection»). Samme selskap kommer inn under mange navn fra CLZ-importen, butikklenker og labelkatalogen, så Bibliotek
// viste f.eks. Criterion, Criterion Collection og The Criterion Collection som tre labels. Alle labels som lagres, går
// gjennom fellesLabel. Eieren godkjente alle forslagene, også de usikre (Arrow Academy, Kino-seriene, Buena Vista og
// Touchstone under Disney, Indicator under Powerhouse, Eclipse under Criterion, Columbia TriStar under Sony).
// Samarbeidslabels (Miramax Lions Gate, Fox-Paramount, Universal Sony) og musikklabels står som de er.
// Eksisterende data ble skrevet om én gang i ENDRING_6 i src/felles/skjema.ts.

export const LABEL_GRUPPER: Record<string, string[]> = {
	Criterion: ['Criterion Collection', 'The Criterion Collection', 'Eclipse (Criterion)', 'Eclipse'],
	Arrow: ['Arrow Films', 'Arrow Video', 'Arrow Academy'],
	'Radiance Films': ['Radiance', 'Radiance Film'],
	'Powerhouse Films': ['Power House', 'Powerhouse', 'Indicator'],
	'Warner Bros.': ['Warner Home Video', 'Warner Brothers Home Video', 'Warner Brothers', 'Warner Bros. Entertainment Inc.', 'Warner Bros. Entertainment UK', 'Warner Bros. Pictures', 'Warner Bros. Home Entertainment'],
	Universal: ['Universal Studios', 'Universal Pictures', 'Universal Pictures UK', 'Universal Studios Home Entertainment', 'Universal Pictures Video', 'Universal Pictures Home Entertainment'],
	Paramount: ['Paramount Home Entertainment', 'Paramount Pictures', 'Paramount Pictures Home Entertainment', 'Paramount Home Entertainment (UK)'],
	'Sony Pictures': ['Sony Pictures Home Entertainment', 'Sony', 'Columbia TriStar Home Entertainment', 'Columbia TriStar'],
	'20th Century Fox': ['20th Century Fox Home Entertainment', 'Twentieth Century Fox Home Entertainment', 'Twentieth Century Fox Entertainment', 'Twentieth Century Fox', 'Fox'],
	Disney: ['Walt Disney Studios Home Entertainment', 'Walt Disney Video', 'Walt Disney', 'Walt Disney Home Video', 'Buena Vista', 'Buena Vista Home Entertainment', 'Touchstone Home Entertainment', 'Touchstone'],
	Lionsgate: ['Lions Gate', "Lion's Gate Home Entertainment", 'Lionsgate Home Entertainment'],
	'Kino Lorber': ['Kino Lorber Incorporated', 'Kino Lorber Studio Classics', 'KINO VIDEO'],
	StudioCanal: ['Studio Canal'],
	'SF Studios': ['Svensk Filmindustri', 'AB Svensk Filmindustri', 'SF Film'],
	HBO: ['HBO Home Video'],
	ITV: ['ITV Studios'],
	BFI: ['BFI (British Film Institute)', 'British Film Institute'],
	Scanbox: ['Scanbox Entertainment'],
	'Anchor Bay': ['Anchor Bay Entertainment'],
	Panorama: ['Panorama Corporation Limited'],
	'Eagle Vision': ['Eagle Vision USA'],
	'New Line': ['New Line Cinema', 'New Line Home Video'],
	WEA: ['WEA International'],
	'Eureka Entertainment': ['Eureka', 'Eureka Video'],
	'Second Sight Films': ['Second Sight'],
	'Warner Archive': ['Warner Archive Collection'],
	// Punkt 440 (eieren 2026-12-27): taggen «Fun City» er samme label
	'Fun City Editions': ['Fun City'],
}

const nokkel = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
const TIL_FELLES = new Map<string, string>()
for (const [felles, navn] of Object.entries(LABEL_GRUPPER)) for (const n of [felles, ...navn]) TIL_FELLES.set(nokkel(n), felles)

/** Ett labelnavn til det felles navnet (ukjente navn kommer uendret tilbake, bare trimmet). */
export const fellesNavn = (s: string) => TIL_FELLES.get(nokkel(s)) ?? s.trim()

/** En label slik den lagres. Flere utgivere står som «A / B»; hver del gjøres om, og like deler tas bort. */
export function fellesLabel(s: string | null | undefined): string | null {
	if (s == null) return null
	const deler = [...new Set(String(s).split(' / ').map((d) => d.trim()).filter(Boolean).map(fellesNavn))]
	return deler.join(' / ') || null
}

// Labels som ikke har varianter over, men som er kjente utgivere. Brukes når labelen hentes fra friere CLZ-felt
// (Title Extension og Tags, punkt 435), der det også står ting som «Film Noir» eller «Randolph Scott Collection».
const ANDRE_LABELS = ['88 Films', 'Flicker Alley', 'Scream Factory', 'Shout! Factory', 'Vinegar Syndrome', 'Severin', 'Severin Films', 'Masters of Cinema', 'Imprint', 'Umbrella', 'Blue Underground', 'Mondo Macabro', 'Cult Epics', 'Synapse', 'Twilight Time', 'Film Movement', 'Cohen Media', 'Network', 'Third Window', 'Deaf Crocodile', 'Cinematographe', 'Transmission Video Collection', 'Norske Filmklassikere', 'Filmjuwelen']
const ANDRE = new Map(ANDRE_LABELS.map((n) => [nokkel(n), n]))

/** Felles navn hvis teksten er en kjent label, ellers null («Film Noir», «Randolph Scott Collection»). */
export function kjentLabel(s: string | null | undefined): string | null {
	const k = nokkel(String(s ?? ''))
	if (!k) return null
	return TIL_FELLES.get(k) ?? ANDRE.get(k) ?? null
}

/** Label fra en CLZ-rad (punkt 435): Distributor først, så Title Extension og Tags når de er en kjent label. */
export function clzLabel(distributor: string | null | undefined, extension: string | null | undefined, tags: string | null | undefined): string | null {
	const d = fellesLabel(String(distributor ?? '').slice(0, 200))
	if (d) return d
	for (const v of [extension, ...String(tags ?? '').split('|')]) {
		const l = kjentLabel(v)
		if (l) return l
	}
	return null
}
