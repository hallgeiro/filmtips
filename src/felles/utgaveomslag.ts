// Omslaget til utgaven en film i en liste gjelder (punkt 596, eieren 2027-01-01: «Pass på at for eksempel blu rayene som
// ligger i listen fra dvdbeaver for 2026, bruker plakaten fra den rette utgaven som hovedplakat, dtte bør jeg gjelde i alle
// disse listene»). Utgaven står i `film_list_items.edition` som «Label, Format» (punkt 595). Omslaget finnes, i denne
// rekkefølgen: (1) forsiden til samme utgave i et bibliotek i Filmtip (samme film, samme label og format, med forsidebilde
// i R2), (2) bildet av utgivelsen i labelkatalogen (`label_releases.image`, samme tittel, label og helst format og år).
// Filmens vanlige plakat (`poster_path`) endres ikke; klienten viser `edition_cover` i listen når den finnes.
import { fellesNavn } from './labelnavn'
import type { Ctx } from './typer'
import { tittelNokkel } from './varsler'

// Sammenligningsnøkkel for labels: første ord i det felles navnet, uten «The» («The Criterion Collection» og «Criterion»
// blir «criterion», «Radiance Films» og «Radiance» blir «radiance», «Indicator» blir «powerhouse»)
// Masters of Cinema er en serie fra Eureka, og labelkatalogen fører dem under Eureka
const SAMME: Record<string, string> = { masters: 'eureka' }
export const labelNokkel = (s: string | null | undefined) => {
	const k =
		fellesNavn(String(s ?? ''))
			.toLowerCase()
			.replace(/^the /, '')
			.split(/[\s,(/]+/)[0] ?? ''
	return SAMME[k] ?? k
}

export const lesUtgave = (t: string | null | undefined) => {
	const m = /^(.+), (4K UHD|Blu-ray|DVD)$/.exec(String(t ?? '').trim())
	return m ? { label: m[1], format: m[2] } : null
}

type Rad = Record<string, unknown>

export async function fyllUtgaveomslag(c: Ctx, rader: Rad[], listId = 0) {
	// (0) Bildet av akkurat denne utgaven fra kildesiden (punkt 598): DVDBeavers avstemningssider har omslaget til hver
	// utgave. Adressen ligger i label_releases med source 'dvdbeaver' og nøkkelen dv:<liste>:<tmdb-id>; tkey er '~dv',
	// så radene aldri blir treff i labelkatalogen i filmvinduet.
	if (listId > 0 && rader.length) {
		const { results } = await c.env.DB.prepare(`SELECT id, key FROM label_releases WHERE source = 'dvdbeaver' AND key LIKE ? AND image IS NOT NULL`)
			.bind(`dv:${listId}:%`)
			.all<{ id: number; key: string }>()
		const kilde = new Map(results.map((r) => [r.key, r.id]))
		for (const r of rader) {
			const id = kilde.get(`dv:${listId}:${r.tmdb_id}`)
			if (id) r.edition_cover = `/api/label-bilde/${id}`
		}
	}
	const aktuelle = rader
		.filter((r) => !r.edition_cover)
		.map((r) => ({ r, u: lesUtgave(r.edition as string) }))
		.filter((x) => x.u && Number(x.r.tmdb_id) > 0)
	if (!aktuelle.length) return
	// (1) Samme utgave i et bibliotek
	const ids = [...new Set(aktuelle.map((x) => Number(x.r.tmdb_id)))]
	const utgaver: { id: number; label: string | null; format: string; tmdb_id: number; media_type: string }[] = []
	for (let i = 0; i < ids.length; i += 90) {
		const del = ids.slice(i, i + 90)
		const { results } = await c.env.DB.prepare(
			`SELECT e.id, e.label, e.format, l.tmdb_id, l.media_type FROM library_editions e JOIN library l ON l.id = e.library_id
			 WHERE l.tmdb_id IN (${del.map(() => '?').join(',')}) AND e.label IS NOT NULL ORDER BY e.id`,
		)
			.bind(...del)
			.all<(typeof utgaver)[number]>()
		utgaver.push(...results)
	}
	const harForside = new Map<number, boolean>()
	const forside = async (eid: number) => {
		if (!c.env.IMAGES) return false
		if (!harForside.has(eid)) harForside.set(eid, (await c.env.IMAGES.list({ prefix: `utgaver/${eid}/front-`, limit: 1 }).catch(() => ({ objects: [] }))).objects.length > 0)
		return harForside.get(eid)!
	}
	const igjen: typeof aktuelle = []
	for (const x of aktuelle) {
		const lk = labelNokkel(x.u!.label)
		const kandidater = utgaver.filter(
			(e) => e.tmdb_id === Number(x.r.tmdb_id) && e.media_type === x.r.media_type && labelNokkel(e.label) === lk && e.format.split('|').includes(x.u!.format),
		)
		let funnet = false
		for (const e of kandidater)
			if (await forside(e.id)) {
				x.r.edition_cover = `/api/library/editions/${e.id}/front`
				funnet = true
				break
			}
		if (!funnet) igjen.push(x)
	}
	if (!igjen.length) return
	// (2) Labelkatalogen
	const nokler = [...new Set(igjen.map((x) => tittelNokkel(String(x.r.title))))]
	const kat: { id: number; label: string; tkey: string; year: number | null; format: string | null }[] = []
	for (let i = 0; i < nokler.length; i += 90) {
		const del = nokler.slice(i, i + 90)
		const { results } = await c.env.DB.prepare(
			`SELECT id, label, tkey, year, format FROM label_releases WHERE image IS NOT NULL AND image <> '' AND tkey IN (${del.map(() => '?').join(',')})`,
		)
			.bind(...del)
			.all<(typeof kat)[number]>()
		kat.push(...results)
	}
	for (const x of igjen) {
		const tk = tittelNokkel(String(x.r.title))
		const lk = labelNokkel(x.u!.label)
		const år = Number(x.r.year) || 0
		const treff = kat
			.filter((k) => k.tkey === tk && labelNokkel(k.label) === lk && (!k.format || k.format === x.u!.format) && (!år || !k.year || Math.abs(k.year - år) <= 1))
			.sort((a, b) => Number(b.format === x.u!.format) - Number(a.format === x.u!.format) || a.id - b.id)
		if (treff[0]) x.r.edition_cover = `/api/label-bilde/${treff[0].id}`
	}
}
