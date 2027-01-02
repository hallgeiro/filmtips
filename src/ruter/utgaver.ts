import { Hono } from 'hono'
import { libRowDenied, myLib } from '../felles/bibliotek'
import type { Bindings, Ctx } from '../felles/typer'
import { labelLenker } from '../felles/labelbutikk'
import { addToLibrary, FORMATS } from './legg-til'
import { isAdmin } from '../felles/tilgang'
import { fellesLabel } from '../felles/labelnavn'
import { sesongerFra, sesongStatus, type Sesonger } from '../felles/sesonger'
import { finnUtgivelser, hentStrekkoder, KATALOGER, oppdaterKatalog, type Treff } from '../felles/labelkatalog'
import { fetchProduct, guessEdition, labelFor, type Product, rarewavesLenke, SHOP_UA, storeLinkIn, storeUrl, utfyllLenkeIn } from '../felles/butikk'
export { parseShop } from '../felles/butikk'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Flere utgaver av samme film (punkt 348, forslag i docs/flere-utgaver.md) ----------
// Eieren 2026-12-15: «forskjellige releaser fra forskjellige labels», f.eks. Mulholland Drive i 4K fra både StudioCanal og
// Criterion med ulikt innhold. Filmen er fortsatt én rad i `library`; hver fysiske utgave er en rad i `library_editions`.
// `library.formats` og `library.distributor` holdes som et sammendrag av utgavene, så merker og filtre virker som før.

export type BoxFilm = { library_id: number; title: string; year: number; tmdb_id: number | null; media_type: string; poster_path: string | null }
export type EditionImage = { name: string; kind: 'front' | 'back' | 'other'; url: string }
export type Edition = {
	id: number
	library_id: number
	format: string
	label: string | null
	edition: string | null
	country: string | null
	region: string | null
	discs: number | null
	color: string | null
	released: string | null
	barcode: string | null
	specs: string | null
	extras: string | null
	note: string | null
	description: string | null // punkt 374: omtale/beskrivelse
	catalog: string | null // katalognummer, f.eks. RAD212UHDLE
	cert: string | null // aldersgrense, f.eks. 18
	years: string | null // år eller periode for filmene, f.eks. 1958–1964
	limited: string | null // opplag, f.eks. Limited Edition of 5000 copies
	semi?: number | null // punkt 501: 1 = semi-offisiell utgave (f.eks. fra Kina)
	added_date: string | null
	images?: EditionImage[] // bilder i R2 (punkt 358)
	films?: BoxFilm[] // box set (punkt 354): filmen utgaven står under først, så de andre i rekkefølge
	virtual?: boolean // punkt 433: utgave som bare finnes som formatet i `library` (id 0, ingen rad i library_editions)
	sesonger?: Sesonger | null // punkt 487: TV-sesongene utgaven har (fra navnet)
}

const COLS = 'id, library_id, format, label, edition, country, region, discs, color, released, barcode, specs, extras, note, description, catalog, cert, years, limited, semi, added_date'
const TEXT_LIMITS = { label: 100, edition: 150, country: 40, region: 20, released: 10, barcode: 20, note: 1000, specs: 2000, extras: 6000, description: 6000, catalog: 40, cert: 20, years: 20, limited: 200 } as const
export const COLORS = ['Farge', 'Svart-hvitt', 'Farge og svart-hvitt']
export const MAX_BOX = 50 // filmer i ett box set

// Felt fra klienten, ryddet og avkortet. `null` = ugyldig (format mangler).
export function cleanEdition(b: any): Omit<Edition, 'id' | 'library_id' | 'added_date' | 'films'> | null {
	const format = [...new Set(String(b?.format ?? '').split('|').map((f) => f.trim()).filter((f) => FORMATS.includes(f)))].sort().join('|')
	if (!format) return null
	const txt = (k: keyof typeof TEXT_LIMITS) => {
		const v = String(b?.[k] ?? '').replace(/\r\n?/g, '\n').trim().slice(0, TEXT_LIMITS[k])
		return v || null
	}
	const discs = Math.trunc(Number(b?.discs))
	const released = txt('released')
	const color = String(b?.color ?? '').trim()
	return {
		format,
		label: fellesLabel(txt('label')),
		edition: txt('edition'),
		country: txt('country'),
		region: txt('region'),
		discs: discs > 0 && discs < 100 ? discs : null,
		color: COLORS.includes(color) ? color : null,
		released: released && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(released) ? released : null,
		barcode: txt('barcode')?.replace(/\D/g, '') || null,
		specs: txt('specs'),
		extras: txt('extras'),
		note: txt('note'),
		description: txt('description'),
		catalog: txt('catalog'),
		cert: txt('cert'),
		years: txt('years'),
		limited: txt('limited'),
		semi: b?.semi === true || b?.semi === 1 || b?.semi === '1' ? 1 : null, // punkt 501
	}
}

const ownList = async (c: Ctx, libId: number) =>
	(await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE library_id = ? ORDER BY id`).bind(libId).all<Edition>()).results
// Box set andre filmer står i, der denne filmen er med (edition_films)
const linkedList = async (c: Ctx, libId: number) =>
	(
		await c.env.DB.prepare(
			`SELECT ${COLS.split(', ').map((k) => 'e.' + k).join(', ')} FROM edition_films f JOIN library_editions e ON e.id = f.edition_id WHERE f.library_id = ? AND e.library_id <> f.library_id ORDER BY e.id`,
		)
			.bind(libId)
			.all<Edition>()
	).results

// Filmene i box set blant utgavene (bare utgaver med koblinger får `films`)
async function attachFilms(c: Ctx, eds: Edition[]) {
	if (!eds.length) return
	const ids = eds.map((e) => e.id)
	const { results } = await c.env.DB.prepare(
		`SELECT f.edition_id, f.ord, l.id AS library_id, l.title, l.year, l.tmdb_id, l.media_type, l.poster_path
		 FROM edition_films f JOIN library l ON l.id = f.library_id WHERE f.edition_id IN (SELECT value FROM json_each(?)) ORDER BY f.edition_id, f.ord, l.title`,
	)
		.bind(JSON.stringify(ids))
		.all<BoxFilm & { edition_id: number; ord: number }>()
	if (!results.length) return
	const heads = await c.env.DB.prepare(
		`SELECT id AS library_id, title, year, tmdb_id, media_type, poster_path FROM library WHERE id IN (SELECT value FROM json_each(?))`,
	)
		.bind(JSON.stringify([...new Set(eds.map((e) => e.library_id))]))
		.all<BoxFilm>()
	const head = new Map(heads.results.map((h) => [h.library_id, h]))
	for (const e of eds) {
		// Et box set har minst én rad i edition_films; filmen det står under har en merkerad (ord 0) så et nytt box set med
		// bare én film også er et box set (punkt 356)
		// Rekkefølgen følger `ord`, også for filmen box setet står under (punkt 362); uten merkerad står den først
		const mine = results.filter((r) => r.edition_id === e.id).sort((a, b) => a.ord - b.ord)
		if (!mine.length || !head.has(e.library_id)) continue
		const films = mine.map(({ edition_id, ord, ...f }) => f)
		e.films = films.some((f) => f.library_id === e.library_id) ? films : [head.get(e.library_id)!, ...films]
	}
}

// Utgavene til en bibliotekrad: egne og box set den er med i, og formatene i `library.formats` som ingen utgave har.
// Fra punkt 433 (eieren 2026-12-25, forslag 3: «ingen tomme utgaver») lages de ikke lenger som rader når filmen vises:
// de kommer med som «virtuelle» utgaver (id 0, virtual: true). Første gang (ingen utgaver) er det én med alle formatene,
// utgiveren og strekkoden fra raden; senere én per format uten utgave. En virtuell utgave blir en rad først når den
// endres, får bilde e.l. (POST /api/library/:id/editions/materialize), eller når en ny utgave ellers ville slukt den.
async function libAndEditions(c: Ctx, libId: number) {
	const lib = await c.env.DB.prepare(`SELECT formats, distributor, barcode, added_date FROM library WHERE id = ?`)
		.bind(libId)
		.first<{ formats: string; distributor: string | null; barcode: string | null; added_date: string | null }>()
	if (!lib) return null
	const own = await ownList(c, libId)
	const linked = await linkedList(c, libId)
	const have = new Set([...own, ...linked].flatMap((r) => r.format.split('|')))
	const missing = String(lib.formats ?? '').split('|').filter((f) => f && !have.has(f))
	const first = !own.length && !linked.length
	const groups = !missing.length ? [] : first ? [missing.sort()] : missing.map((f) => [f])
	const virtual: Edition[] = groups.map((g) => ({
		id: 0,
		library_id: libId,
		format: g.join('|'),
		label: first ? fellesLabel(lib.distributor) : null,
		edition: null,
		country: null,
		region: null,
		discs: null,
		color: null,
		released: null,
		barcode: first ? lib.barcode || null : null,
		specs: null,
		extras: null,
		note: null,
		description: null,
		catalog: null,
		cert: null,
		years: null,
		limited: null,
		semi: null,
		added_date: first ? lib.added_date || null : null,
		virtual: true,
	}))
	return { lib, own, linked, virtual }
}

export async function editionsFor(c: Ctx, libId: number): Promise<Edition[]> {
	const d = await libAndEditions(c, libId)
	if (!d) return []
	const real = [...d.own, ...d.linked]
	await attachFilms(c, real)
	await attachImages(c, real)
	const alle = [...d.own, ...d.virtual, ...d.linked]
	// TV-serier (punkt 487): sesongene utgaven har, fra navnet på utgaven eller tittelen i biblioteket («Deadwood: Season 2»)
	const lib = await c.env.DB.prepare(`SELECT media_type, title FROM library WHERE id = ?`).bind(libId).first<{ media_type: string | null; title: string | null }>()
	if (lib?.media_type === 'tv')
		for (const e of alle) if (!e.films) e.sesonger = sesongerFra(e.edition) ?? (e.library_id === libId ? sesongerFra(lib.title) : null)
	return alle
}

// De virtuelle utgavene blir rader (slik appen gjorde før punkt 433). `onlyIfInfo`: bare når filmen ikke har noen utgave
// ennå og den virtuelle har utgiver eller strekkode, så en ny utgave (f.eks. Criterion) ikke sluker StudioCanal-utgaven.
// En virtuell utgave uten opplysninger er derimot som regel den samme platen, og blir ikke en ekstra rad.
// `format`: bare den virtuelle utgaven med akkurat disse formatene. Gir id-en til den nye raden (den siste).
export async function materialize(c: Ctx, libId: number, opt: { onlyIfInfo?: boolean; format?: string } = {}): Promise<number | null> {
	const d = await libAndEditions(c, libId)
	if (!d?.virtual.length) return null
	if (opt.onlyIfInfo && (d.own.length || d.linked.length || !(d.virtual[0].label || d.virtual[0].barcode))) return null
	const todo = opt.format ? d.virtual.filter((v) => v.format === opt.format) : d.virtual
	let id: number | null = null
	for (const v of todo) {
		const r = await c.env.DB.prepare(`INSERT INTO library_editions (library_id, format, label, barcode, added_date) VALUES (?, ?, ?, ?, ?)`)
			.bind(libId, v.format, v.label, v.barcode, v.added_date)
			.run()
		id = Number(r.meta.last_row_id)
	}
	return id
}

// Sammendraget i `library`: formatene er formatene som var der (minus `drop`, det denne endringen tok bort) pluss alle
// formatene i utgavene, også box set filmen er med i. Formater uten utgave (virtuelle) blir derfor stående. Utgiverne
// kommer fra utgavene; uten utgaver beholdes utgiveren i raden. `drop`: formater en endret eller slettet utgave hadde.
export async function syncLibrary(c: Ctx, libId: number, drop: string[] = []) {
	const lib = await c.env.DB.prepare(`SELECT formats, distributor FROM library WHERE id = ?`).bind(libId).first<{ formats: string; distributor: string | null }>()
	if (!lib) return
	const rows = (
		await c.env.DB.prepare(
			`SELECT format, label FROM library_editions WHERE library_id = ?1
			 UNION ALL SELECT e.format, e.label FROM edition_films f JOIN library_editions e ON e.id = f.edition_id WHERE f.library_id = ?1 AND e.library_id <> ?1`,
		)
			.bind(libId)
			.all<{ format: string; label: string | null }>()
	).results
	const kept = String(lib.formats ?? '').split('|').filter((f) => f && !drop.includes(f))
	const formats = [...new Set([...kept, ...rows.flatMap((r) => r.format.split('|'))].filter(Boolean))].sort().join('|')
	if (!formats) return // filmen skal aldri stå uten format (DELETE sjekker det først)
	const labels = rows.length ? fellesLabel(rows.map((r) => r.label ?? '').join(' / ')) || null : lib.distributor
	await c.env.DB.prepare(`UPDATE library SET formats = ?, distributor = ? WHERE id = ?`).bind(formats, labels, libId).run()
}
// Alle filmene i et box set (filmen det står under og de koblede)
async function boxMembers(c: Ctx, eid: number): Promise<number[]> {
	return (await c.env.DB.prepare(`SELECT library_id FROM edition_films WHERE edition_id = ? ORDER BY ord`).bind(eid).all<{ library_id: number }>()).results.map((r) => r.library_id)
}
async function syncAll(c: Ctx, ids: number[], drop: string[] = []) {
	for (const id of new Set(ids)) await syncLibrary(c, id, drop)
}

const idOf = (v: string) => Math.trunc(Number(v)) || 0

// Utgavene til en film i biblioteket (alle ser alle biblioteker)
app.get('/api/library/:id/editions', async (c) => {
	const id = idOf(c.req.param('id'))
	if (id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	const owner = await c.env.DB.prepare(`SELECT owner FROM library WHERE id = ?`).bind(id).first<{ owner: string }>()
	if (!owner) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	const lib = await c.env.DB.prepare(`SELECT media_type, tmdb_id FROM library WHERE id = ?`).bind(id).first<{ media_type: string | null; tmdb_id: number | null }>()
	const serie = lib?.media_type === 'tv' && lib.tmdb_id ? await sesongStatus(c, lib.tmdb_id) : null // sesonger som er sendt (punkt 487)
	// Sesonger som ikke finnes på disk (punkt 491); tabellen kan mangle rett før endring 11 er kjørt
	const utenDisk =
		lib?.media_type === 'tv' && lib.tmdb_id
			? (await c.env.DB.prepare(`SELECT season FROM sesong_uten_disk WHERE tmdb_id = ? ORDER BY season`).bind(lib.tmdb_id).all<{ season: number }>().catch(() => ({ results: [] as { season: number }[] }))).results.map((r) => r.season)
			: []
	return c.json({ editions: await editionsFor(c, id), formats: FORMATS, colors: COLORS, ...(serie ? { serie } : {}), ...(lib?.media_type === 'tv' ? { uten_disk: utenDisk } : {}) })
})

// Merk en sesong «Ikke utgitt på disk» (punkt 491), eller ta merket bort. Gjelder serien for alle; bare den som har serien
// i biblioteket (eller admin) kan merke. Body: { season, uten_disk: true/false }.
app.post('/api/library/:id/sesong-uten-disk', async (c) => {
	const id = idOf(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const lib = await c.env.DB.prepare(`SELECT media_type, tmdb_id, owner FROM library WHERE id = ?`).bind(id).first<{ media_type: string | null; tmdb_id: number | null; owner: string }>()
	if (lib?.media_type !== 'tv' || !lib.tmdb_id) return c.json({ error: 'Bare for TV-serier' }, 400)
	const b = await c.req.json<{ season?: unknown; uten_disk?: unknown }>().catch(() => null)
	const season = Math.trunc(Number(b?.season))
	if (!(season > 0 && season < 100)) return c.json({ error: 'Ugyldig sesong' }, 400)
	if (b?.uten_disk === false) await c.env.DB.prepare(`DELETE FROM sesong_uten_disk WHERE tmdb_id = ? AND season = ?`).bind(lib.tmdb_id, season).run()
	else await c.env.DB.prepare(`INSERT OR IGNORE INTO sesong_uten_disk (tmdb_id, season, marked_by) VALUES (?, ?, ?)`).bind(lib.tmdb_id, season, lib.owner).run()
	const { results } = await c.env.DB.prepare(`SELECT season FROM sesong_uten_disk WHERE tmdb_id = ? ORDER BY season`).bind(lib.tmdb_id).all<{ season: number }>()
	return c.json({ ok: true, uten_disk: results.map((r) => r.season) })
})

// Ny utgave (bare eieren av biblioteket eller admin)
app.post('/api/library/:id/editions', async (c) => {
	const id = idOf(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const e = cleanEdition(await c.req.json().catch(() => null))
	if (!e) return c.json({ error: 'Velg et format' }, 400)
	await materialize(c, id, { onlyIfInfo: true }) // StudioCanal-utgaven blir en rad først, så den ikke slukes av den nye
	const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM library_editions WHERE library_id = ?`).bind(id).first<number>('n')
	if ((n ?? 0) >= 30) return c.json({ error: 'Maks 30 utgaver per film' }, 400)
	const r = await c.env.DB.prepare(
		`INSERT INTO library_editions (library_id, format, label, edition, country, region, discs, color, released, barcode, specs, extras, note, description, catalog, cert, years, limited, semi, added_date)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
	)
		.bind(id, e.format, e.label, e.edition, e.country, e.region, e.discs, e.color, e.released, e.barcode, e.specs, e.extras, e.note, e.description, e.catalog, e.cert, e.years, e.limited, e.semi ?? null)
		.run()
	await syncLibrary(c, id)
	return c.json({ ok: true, id: r.meta.last_row_id, editions: await editionsFor(c, id) })
})

async function editionRow(c: Ctx, eid: number) {
	if (eid <= 0) return null
	return c.env.DB.prepare(`SELECT id, library_id, format FROM library_editions WHERE id = ?`).bind(eid).first<{ id: number; library_id: number; format: string }>()
}

// En virtuell utgave blir en rad (punkt 433), så den kan endres, få bilder, lånes ut med navn osv. Body: { format }.
// Gir id-en; finnes det allerede en egen utgave med akkurat de formatene (f.eks. laget i en annen fane), gis den.
app.post('/api/library/:id/editions/materialize', async (c) => {
	const id = idOf(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const b = await c.req.json<{ format?: string }>().catch(() => null)
	const format = [...new Set(String(b?.format ?? '').split('|').filter((f) => FORMATS.includes(f)))].sort().join('|')
	if (!format) return c.json({ error: 'Velg et format' }, 400)
	const made = await materialize(c, id, { format })
	const eid = made ?? (await c.env.DB.prepare(`SELECT id FROM library_editions WHERE library_id = ? AND format = ? ORDER BY id LIMIT 1`).bind(id, format).first<number>('id'))
	if (!eid) return c.json({ error: 'Fant ikke utgaven' }, 404)
	return c.json({ ok: true, id: eid })
})

// Endre en utgave
app.put('/api/library/editions/:eid', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke utgaven' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const e = cleanEdition(await c.req.json().catch(() => null))
	if (!e) return c.json({ error: 'Velg et format' }, 400)
	await c.env.DB.prepare(
		`UPDATE library_editions SET format = ?, label = ?, edition = ?, country = ?, region = ?, discs = ?, color = ?, released = ?, barcode = ?, specs = ?, extras = ?, note = ?, description = ?, catalog = ?, cert = ?, years = ?, limited = ?, semi = ? WHERE id = ?`,
	)
		.bind(e.format, e.label, e.edition, e.country, e.region, e.discs, e.color, e.released, e.barcode, e.specs, e.extras, e.note, e.description, e.catalog, e.cert, e.years, e.limited, e.semi ?? null, row.id)
		.run()
	// Formater utgaven ikke har lenger, tas ut av filmene (hvis ingen annen utgave har dem); virtuelle formater blir stående
	const drop = row.format.split('|').filter((f) => !e.format.split('|').includes(f))
	await syncAll(c, [row.library_id, ...(await boxMembers(c, row.id))], drop)
	return c.json({ ok: true, editions: await editionsFor(c, row.library_id) })
})

// Box set (punkt 354): filmene i utgaven i tillegg til filmen den står under, i rekkefølge. Bare filmer fra samme
// bibliotek. Tomme utgaver som appen laget av seg selv for de nye filmene (bare format/utgiver/strekkode), slettes, så
// filmen ikke står med samme plate to ganger. Tom liste = vanlig utgave igjen.
// Setter filmene i box set (utenom filmen det står under), i rekkefølge. Gir en feilmelding eller null.
// Står filmen box setet står under i listen, får den den plassen; ellers beholder den plassen den hadde (punkt 362).
export async function setBoxFilms(c: Ctx, row: { id: number; library_id: number }, ids: unknown[]): Promise<string | null> {
	const order = [...new Set(ids.map((x) => Math.trunc(Number(x))).filter((x) => x > 0))]
	const wanted = order.filter((x) => x !== row.library_id)
	const oldHead = await c.env.DB.prepare(`SELECT ord FROM edition_films WHERE edition_id = ? AND library_id = ?`).bind(row.id, row.library_id).first<number>('ord')
	const headOrd = order.includes(row.library_id) ? order.indexOf(row.library_id) + 1 : (oldHead ?? 0)
	if (wanted.length > MAX_BOX) return `Maks ${MAX_BOX} filmer i et box set`
	const owner = await c.env.DB.prepare(`SELECT owner FROM library WHERE id = ?`).bind(row.library_id).first<string>('owner')
	const ok = wanted.length
		? (await c.env.DB.prepare(`SELECT id FROM library WHERE owner = ? AND id IN (SELECT value FROM json_each(?))`).bind(owner, JSON.stringify(wanted)).all<{ id: number }>()).results.map((r) => r.id)
		: []
	if (ok.length !== wanted.length) return 'Bare filmer fra samme bibliotek kan være i box set'
	const before = await boxMembers(c, row.id)
	const added = [row.library_id, ...wanted].filter((id) => !before.includes(id))
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM edition_films WHERE edition_id = ?`).bind(row.id),
		c.env.DB.prepare(`INSERT INTO edition_films (edition_id, library_id, ord) VALUES (?, ?, ?)`).bind(row.id, row.library_id, headOrd), // merkeraden
		...order
			.map((id, i) => [id, i + 1] as const)
			.filter(([id]) => id !== row.library_id)
			.map(([id, i]) => c.env.DB.prepare(`INSERT INTO edition_films (edition_id, library_id, ord) VALUES (?, ?, ?)`).bind(row.id, id, i)),
	])
	// Tomme automatiske utgaver (bare format/utgiver/strekkode) hos de nye filmene og filmen box set står under, med
	// formater box set dekker, er samme plate to ganger: de slettes.
	if (added.length) {
		const boxFmt = ((await c.env.DB.prepare(`SELECT format FROM library_editions WHERE id = ?`).bind(row.id).first<string>('format')) ?? '').split('|')
		const { results: blank } = await c.env.DB.prepare(
			`SELECT id, format FROM library_editions WHERE library_id IN (SELECT value FROM json_each(?)) AND id <> ? AND edition IS NULL AND country IS NULL
			 AND region IS NULL AND discs IS NULL AND color IS NULL AND released IS NULL AND specs IS NULL AND extras IS NULL AND note IS NULL
			 AND id NOT IN (SELECT edition_id FROM edition_films)`,
		)
			.bind(JSON.stringify(added), row.id)
			.all<{ id: number; format: string }>()
		const covered = blank.filter((b) => b.format.split('|').every((f) => boxFmt.includes(f)))
		const gone: typeof covered = []
		for (const b of covered) if (!(await listImages(c, b.id)).length) gone.push(b) // utgaver med bilder beholdes
		if (gone.length) await c.env.DB.batch(gone.map((b) => c.env.DB.prepare(`DELETE FROM library_editions WHERE id = ?`).bind(b.id)))
	}
	await syncAll(c, [row.library_id, ...before, ...wanted])
	return null
}

// Box set (punkt 354): filmene i utgaven i tillegg til filmen den står under, i rekkefølge. Bare filmer fra samme
// bibliotek. Tomme utgaver som appen laget av seg selv for de nye filmene (bare format/utgiver/strekkode), slettes, så
// filmen ikke står med samme plate to ganger.
// all: true (box set-vinduet, punkt 433): listen er alle filmene. Er filmen box setet står under tatt ut, flyttes box setet
// til den første filmen i listen.
app.put('/api/library/editions/:eid/films', async (c) => {
	let row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke utgaven' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const b = await c.req.json<{ library_ids?: unknown[]; all?: boolean }>().catch(() => null)
	const ids = [...new Set((Array.isArray(b?.library_ids) ? b!.library_ids : []).map((x) => Math.trunc(Number(x))).filter((x) => x > 0))]
	if (b?.all) {
		if (!ids.length) return c.json({ error: 'Et box set må ha minst én film. Slett box setet i stedet.' }, 400)
		if (!ids.includes(row.library_id)) {
			const moved = await moveBox(c, row, ids[0])
			if (typeof moved === 'string') return c.json({ error: moved }, 400)
			row = moved
		}
	}
	const err = await setBoxFilms(c, row, ids)
	if (err) return c.json({ error: err }, 400)
	return c.json({ ok: true, editions: await editionsFor(c, row.library_id) })
})

// Flytt box setet til en annen film i samme bibliotek (punkt 433): når filmen det står under tas ut av box setet eller
// fjernes fra biblioteket, i stedet for at box setet forsvinner. Bildene følger med (de ligger under utgavens id).
// `check`: sjekk at filmen er i samme bibliotek (ikke når filmen box setet står under allerede er slettet; da er de andre
// filmene i box setet fra samme bibliotek fra før).
async function moveBox(c: Ctx, row: { id: number; library_id: number; format: string }, to: number, check = true) {
	const same = !check || (await c.env.DB.prepare(`SELECT 1 FROM library a JOIN library b ON a.owner = b.owner WHERE a.id = ? AND b.id = ?`).bind(row.library_id, to).first())
	if (!same) return 'Bare filmer fra samme bibliotek kan være i box set'
	await c.env.DB.batch([
		c.env.DB.prepare(`UPDATE library_editions SET library_id = ? WHERE id = ?`).bind(to, row.id),
		c.env.DB.prepare(`DELETE FROM edition_films WHERE edition_id = ? AND library_id = ?`).bind(row.id, row.library_id),
	])
	await syncLibrary(c, row.library_id)
	return { ...row, library_id: to }
}

// ---------- Box set som eget valg (punkt 356) ----------
// Eieren 2026-12-15: «Box set løsningen var litt vanskelig, kan vi ha det som eget valg på legg til?» Fra filmvinduet:
// «Legg i box set» viser box set i biblioteket (velg ett) eller lager et nytt med navn, label, format og strekkode.

// Box set i et bibliotek, nyeste først
app.get('/api/library/boxsets', async (c) => {
	const owner = (c.req.query('owner') ?? '').trim() || (await myLib(c))
	if (!owner) return c.json({ boxsets: [] })
	const { results } = await c.env.DB.prepare(
		`SELECT ${COLS} FROM library_editions WHERE id IN (SELECT edition_id FROM edition_films)
		 AND library_id IN (SELECT id FROM library WHERE owner = ?) ORDER BY id DESC LIMIT 5000`,
	)
		.bind(owner)
		.all<Edition>()
	await attachFilms(c, results)
	return c.json({ boxsets: results })
})

// Ett box set som egen enhet (punkt 370, eieren 2026-12-15: «box set må være sin egen enhet der Insect Woman er en av
// flere filmer»): utgaven med filmene, bildene, eieren og om den innloggede kan endre den. Box setet ligger fortsatt i
// `library_editions` under én av filmene (`library_id`), men det er bare et internt anker; vinduet viser box setet selv.
app.get('/api/library/boxset/:eid', async (c) => {
	const eid = idOf(c.req.param('eid'))
	if (eid <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	const e = await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE id = ?`).bind(eid).first<Edition>()
	if (!e) return c.json({ error: 'Fant ikke box setet' }, 404)
	await attachFilms(c, [e])
	if (!e.films) return c.json({ error: 'Utgaven er ikke et box set' }, 404)
	await attachImages(c, [e])
	const owner = (await c.env.DB.prepare(`SELECT owner FROM library WHERE id = ?`).bind(e.library_id).first<{ owner: string }>())?.owner ?? null
	const can_edit = !(await libRowDenied(c, e.library_id))
	return c.json({ boxset: e, owner, can_edit })
})

// Nytt box set med filmen i
app.post('/api/library/:id/boxset', async (c) => {
	const id = idOf(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const body = await c.req.json<any>().catch(() => null)
	const e = cleanEdition(body)
	if (!e) return c.json({ error: 'Velg et format' }, 400)
	if (!e.edition) return c.json({ error: 'Skriv navnet på box set' }, 400)
	const r = await c.env.DB.prepare(
		`INSERT INTO library_editions (library_id, format, label, edition, country, region, discs, color, released, barcode, specs, extras, note, description, catalog, cert, years, limited, semi, added_date)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
	)
		.bind(id, e.format, e.label, e.edition, e.country, e.region, e.discs, e.color, e.released, e.barcode, e.specs, e.extras, e.note, e.description, e.catalog, e.cert, e.years, e.limited, e.semi ?? null)
		.run()
	const eid = Number(r.meta.last_row_id)
	await setBoxFilms(c, { id: eid, library_id: id }, Array.isArray(body?.library_ids) ? body.library_ids : [])
	return c.json({ ok: true, id: eid, editions: await editionsFor(c, id) })
})

// Legg filmen i et box set som finnes
app.post('/api/library/editions/:eid/join', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke box set' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const libId = Math.trunc(Number((await c.req.json<any>().catch(() => null))?.library_id)) || 0
	const deniedFilm = await libRowDenied(c, libId)
	if (deniedFilm) return deniedFilm
	const members = await boxMembers(c, row.id)
	if (libId !== row.library_id && !members.includes(libId)) {
		const err = await setBoxFilms(c, row, [...(members.includes(row.library_id) ? members : [row.library_id, ...members]), libId])
		if (err) return c.json({ error: err }, 400)
	}
	return c.json({ ok: true, editions: await editionsFor(c, libId) })
})

// Ta filmen ut av box set. Står box setet under filmen, flyttes det til en av de andre filmene (punkt 433).
app.post('/api/library/editions/:eid/leave', async (c) => {
	let row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke box set' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const libId = Math.trunc(Number((await c.req.json<any>().catch(() => null))?.library_id)) || 0
	const rest = (await boxMembers(c, row.id)).filter((id) => id !== libId)
	if (libId === row.library_id) {
		if (!rest.length) return c.json({ error: 'Filmen er den eneste i box setet. Slett box setet i stedet.' }, 400)
		const moved = await moveBox(c, row, rest[0])
		if (typeof moved === 'string') return c.json({ error: moved }, 400)
		row = moved
	}
	const err = await setBoxFilms(c, row, rest)
	if (err) return c.json({ error: err }, 400)
	return c.json({ ok: true, editions: await editionsFor(c, libId) })
})

// Slette en utgave. Den siste kan ikke slettes her (bruk «Fjern fra biblioteket»), så filmen ikke står uten format.
// Slettes et box set, får filmene i det tilbake en vanlig utgave ved neste visning.
app.delete('/api/library/editions/:eid', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke utgaven' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const members = await boxMembers(c, row.id)
	// Et box set kan alltid slettes. Fra punkt 461 (eieren 2026-12-28, etter «Knytt til min film»: Blu-ray ble stående på
	// filmene som bare var digitale) tar det formatene sine ut av filmene, slik en vanlig utgave gjør: et format blir bare
	// stående når en annen utgave av filmen har det, eller når filmen ellers ville stått uten format (da får den en vanlig,
	// virtuell utgave igjen). En vanlig utgave tar formatene sine ut av filmen, men ikke hvis filmen da står uten format.
	const drop = row.format.split('|')
	if (!members.length) {
		const lib = await c.env.DB.prepare(`SELECT formats FROM library WHERE id = ?`).bind(row.library_id).first<string>('formats')
		const others = [...(await ownList(c, row.library_id)).filter((e) => e.id !== row.id), ...(await linkedList(c, row.library_id))].flatMap((e) => e.format.split('|'))
		const left = [...String(lib ?? '').split('|').filter((f) => f && !drop.includes(f)), ...others]
		if (!left.length) return c.json({ error: 'Dette er den eneste utgaven. Bruk «Fjern fra biblioteket» for å fjerne filmen.' }, 400)
	}
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM edition_films WHERE edition_id = ?`).bind(row.id),
		c.env.DB.prepare(`DELETE FROM library_editions WHERE id = ?`).bind(row.id),
	])
	await deleteImages(c, row.id)
	await syncAll(c, [row.library_id, ...members], drop)
	return c.json({ ok: true, editions: await editionsFor(c, row.library_id) })
})

// Når et format eller hele filmen fjernes fra biblioteket (legg-til.ts): ta formatet ut av utgavene, og slett utgaver
// som da står uten format. Feiler stille hvis tabellen ikke finnes ennå.
export async function removeEditionFormat(c: Ctx, libId: number, format: string | null) {
	try {
		if (!format) {
			const own = (await c.env.DB.prepare(`SELECT id, library_id, format FROM library_editions WHERE library_id = ?`).bind(libId).all<{ id: number; library_id: number; format: string }>()).results
			// Box set filmen står i, mister filmen. Et box set som står under filmen, flyttes til en av de andre filmene
			// (punkt 433); er filmen den eneste, forsvinner det med den (punkt 354).
			for (const e of own) {
				const rest = (await boxMembers(c, e.id)).filter((id) => id !== libId)
				if (rest.length) await moveBox(c, e, rest[0], false)
				else await deleteImages(c, e.id)
			}
			await c.env.DB.batch([
				c.env.DB.prepare(`DELETE FROM edition_films WHERE library_id = ?1 OR edition_id IN (SELECT id FROM library_editions WHERE library_id = ?1)`).bind(libId),
				c.env.DB.prepare(`DELETE FROM library_editions WHERE library_id = ?`).bind(libId),
			])
			return
		}
		// Box set røres ikke når ett format fjernes fra én av filmene
		const rows = (
			await c.env.DB.prepare(`SELECT id, format FROM library_editions WHERE library_id = ? AND id NOT IN (SELECT edition_id FROM edition_films)`).bind(libId).all<{ id: number; format: string }>()
		).results
		const stmts = rows
			.filter((r) => r.format.split('|').includes(format))
			.map((r) => {
				const left = r.format.split('|').filter((f) => f && f !== format)
				return left.length
					? c.env.DB.prepare(`UPDATE library_editions SET format = ? WHERE id = ?`).bind(left.join('|'), r.id)
					: c.env.DB.prepare(`DELETE FROM library_editions WHERE id = ?`).bind(r.id)
			})
		for (const r of rows) if (r.format.split('|').every((f) => !f || f === format)) await deleteImages(c, r.id) // bildene til utgaver som slettes
		if (stmts.length) await c.env.DB.batch(stmts)
	} catch {}
}

// ---------- Bilder av utgaver og box set (punkt 358) ----------
// Eieren 2026-12-15: «Må også få mulighet til å legge inn bilder av bokssettene, framme, bak og andre». Bildene ligger i
// R2-bøtta filmtips-bilder (binding IMAGES) som `utgaver/<utgave-id>/<type>-<tid>.jpg`; ingen D1-tabell. Forside og bakside
// finnes én av (et nytt bilde erstatter det gamle), «andre» kan være flere. Nettleseren gjør bildet mindre før opplasting.
const IMG_KINDS = ['front', 'back', 'other'] as const
const MAX_IMG_BYTES = 3_000_000
// Bilder fra butikkene kan være større: blu-ray.com har baksider på 4–5 MB (Iron Monkey 201805_back.jpg er 4,4 MB),
// og de ble hoppet over og ga «fant ingen bilder» i nattrapporten hver natt (punkt 604)
const MAX_SHOP_IMG_BYTES = 10_000_000
const MAX_IMAGES = 12
const imgPrefix = (eid: number) => `utgaver/${eid}/`
const IMG_NAME = /^(front|back|other)-\d{10,16}\.(jpg|png|webp)$/
const IMG_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

async function listImages(c: Ctx, eid: number): Promise<EditionImage[]> {
	if (!c.env.IMAGES) return []
	const { objects } = await c.env.IMAGES.list({ prefix: imgPrefix(eid) })
	return objects
		.map((o) => o.key.slice(imgPrefix(eid).length))
		.filter((n) => IMG_NAME.test(n))
		.sort((a, b) => IMG_KINDS.indexOf(a.split('-')[0] as any) - IMG_KINDS.indexOf(b.split('-')[0] as any) || a.localeCompare(b))
		.map((name) => ({ name, kind: name.split('-')[0] as EditionImage['kind'], url: `/api/library/edition-images/${eid}/${name}` }))
}
// Samme utgave i flere bibliotek (punkt 448, eieren 2026-12-28: «sjekk at alle opplysninger som er hentet speiles hos
// alle»): utgaver med samme butikklenke (hovedkilden i merknaden) er samme utgave. Har en utgave ingen egne bilder,
// vises bildene til en annen utgave med samme lenke. Egne bilder går alltid foran.
async function søsken(env: Bindings, e: Pick<Edition, 'id' | 'note'>): Promise<number[]> {
	const link = storeLinkIn(e.note)
	if (!link) return []
	const { results } = await env.DB.prepare(`SELECT id, note FROM library_editions WHERE id <> ? AND instr(note, ?) > 0 ORDER BY id`)
		// instr, ikke LIKE: D1 avviser LIKE-mønstre over 50 tegn («LIKE or GLOB pattern too complex», punkt 451)
		.bind(e.id, `${link.hostname}${link.pathname.replace(/\/$/, '')}`)
		.all<{ id: number; note: string }>()
	return results.filter((r) => storeLinkIn(r.note)?.href === link.href).map((r) => r.id)
}
async function søskenBilder(c: Ctx, e: Pick<Edition, 'id' | 'note'>): Promise<EditionImage[]> {
	if (!c.env.IMAGES) return []
	for (const id of await søsken(c.env, e)) {
		const imgs = await listImages(c, id)
		if (imgs.length) return imgs
	}
	return []
}
async function attachImages(c: Ctx, eds: Edition[]) {
	if (!c.env.IMAGES) return
	await Promise.all(
		eds.map(async (e) => {
			const egne = await listImages(c, e.id).catch(() => [])
			// Bildetyper utgaven mangler (forside, bakside), hentes fra samme utgave i et annet bibliotek (punkt 448/450)
			const kinds = new Set(egne.map((i) => i.kind))
			const lån = kinds.has('front') && kinds.has('back') ? [] : (await søskenBilder(c, e).catch(() => [])).filter((i) => !egne.length || (i.kind !== 'other' && !kinds.has(i.kind)))
			const imgs = [...lån.filter((i) => i.kind === 'front'), ...egne, ...lån.filter((i) => i.kind !== 'front')]
			if (imgs.length) e.images = imgs
		}),
	)
}
async function deleteImages(c: Ctx, eid: number) {
	if (!c.env.IMAGES) return
	const keys = (await c.env.IMAGES.list({ prefix: imgPrefix(eid) }).catch(() => ({ objects: [] as R2Object[] }))).objects.map((o) => o.key)
	if (keys.length) await c.env.IMAGES.delete(keys).catch(() => {})
}

// Last opp et bilde: rå bildedata i kroppen, ?kind=front|back|other
app.post('/api/library/editions/:eid/images', async (c) => {
	if (!c.env.IMAGES) return c.json({ error: 'Bildelagring er ikke satt opp' }, 500)
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke utgaven' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const kind = c.req.query('kind') ?? ''
	if (!(IMG_KINDS as readonly string[]).includes(kind)) return c.json({ error: 'Velg forside, bakside eller annet bilde' }, 400)
	const type = (c.req.header('content-type') ?? '').split(';')[0].trim()
	const ext = IMG_TYPES[type]
	if (!ext) return c.json({ error: 'Bruk JPEG, PNG eller WebP' }, 400)
	const buf = await c.req.arrayBuffer()
	if (!buf.byteLength) return c.json({ error: 'Tomt bilde' }, 400)
	if (buf.byteLength > MAX_IMG_BYTES) return c.json({ error: 'Bildet er for stort (maks 3 MB)' }, 400)
	const now = await listImages(c, row.id)
	const replace = kind === 'other' ? [] : now.filter((i) => i.kind === kind)
	if (now.length - replace.length >= MAX_IMAGES) return c.json({ error: `Maks ${MAX_IMAGES} bilder per utgave` }, 400)
	await c.env.IMAGES.put(`${imgPrefix(row.id)}${kind}-${Date.now()}.${ext}`, buf, { httpMetadata: { contentType: type } })
	if (replace.length) await c.env.IMAGES.delete(replace.map((i) => imgPrefix(row.id) + i.name))
	return c.json({ ok: true, images: await listImages(c, row.id) })
})

// Vis et bilde (alle med tilgang til Bibliotek)
app.get('/api/library/edition-images/:eid/:name', async (c) => {
	const eid = idOf(c.req.param('eid'))
	const name = c.req.param('name')
	if (!c.env.IMAGES || eid <= 0 || !IMG_NAME.test(name)) return c.json({ error: 'Ikke funnet' }, 404)
	const obj = await c.env.IMAGES.get(imgPrefix(eid) + name)
	if (!obj) return c.json({ error: 'Ikke funnet' }, 404)
	// Navnet har tiden i seg og endres aldri, så bildet kan hurtigbufres lenge
	return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType ?? 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' } })
})

// Forsiden til en utgave (punkt 370): brukes som bilde for box set-raden i Bibliotek. 404 når det ikke finnes noen, så
// Opplysninger og bilder fra nettbutikken til utgiveren (punkt 377 for Radiance, punkt 381 for andre butikker; lesingen
// står i src/felles/butikk.ts). Egne utgaver med en butikklenke i merknaden får tomme felt fylt inn fra produktsiden
// (omtale, ekstramateriale, år, land, aldersgrense, region, plater, katalognr., EAN, utgitt, opplag), og bildene hvis
// utgaven ikke har noen: det første som forside, resten som «Annet» (maks 12). Tar noen utgaver per kall; `left` sier
// hvor mange som gjenstår, så klienten kaller igjen.

// Fyll inn én utgave fra et hentet produkt. description settes alltid (også «–»), så utgaven ikke prøves igjen og igjen.
// Årene til filmene i et box set: «1986–1989», eller null for en vanlig utgave (punkt 389)
async function filmYears(c: Ctx, eid: number): Promise<string | null> {
	const r = await c.env.DB.prepare(
		`SELECT MIN(l.year) lo, MAX(l.year) hi, COUNT(*) n FROM edition_films f JOIN library l ON l.id = f.library_id WHERE f.edition_id = ? AND l.year > 0`,
	)
		.bind(eid)
		.first<{ lo: number | null; hi: number | null; n: number }>()
	if (!r?.n || !r.lo) return null
	return r.lo === r.hi ? String(r.lo) : `${r.lo}–${r.hi}`
}

// Hvilken type et butikkbilde er: «…_back.jpg» er bakside, det første er forside, resten «annet» (punkt 386)
const imgKind = (src: string, i: number): (typeof IMG_KINDS)[number] =>
	/slipback|_slip\./i.test(src) ? 'other' : /[_-]back[_.-]/i.test(src) ? 'back' : i === 0 ? 'front' : 'other'

async function applyProduct(c: Ctx, e: Edition, p: Product, opt: { text: boolean; images: boolean; have?: string[] }) {
	let filled = 0
	let saved = 0
	if (opt.text) {
		const info: Record<string, string | number> = { ...p.info }
		if (info.discs) info.discs = Math.trunc(Number(info.discs)) || 0
		// Box set (punkt 389): et enkelt årstall fra butikken er ofte bare den første filmens; bruk da årene til filmene i box setet
		const span = await filmYears(c, e.id)
		if (span && (!info.years || /^\d{4}$/.test(String(info.years)))) info.years = span
		const keys = Object.keys(info).filter((k) => k !== 'description' && SHOP_FIELDS.includes(k) && info[k] && (!(e as any)[k] || (k === 'years' && span && /^\d{4}$/.test(String(e.years)))))
		const sets = [...keys.map((k) => `${k} = ?`), 'description = ?']
		await c.env.DB.prepare(`UPDATE library_editions SET ${sets.join(', ')} WHERE id = ?`)
			.bind(...keys.map((k) => info[k]), e.description || p.info.description || '–', e.id)
			.run()
		filled = 1
	}
	if (opt.images && c.env.IMAGES) {
		// Bare typer utgaven mangler: har den forside, hentes ikke ny forside, osv. (punkt 386)
		const have = new Set(opt.have ?? [])
		let n = 0
		let skipped = 0
		const grunner: string[] = []
		for (const [i, src] of p.images.slice(0, MAX_IMAGES * 2).entries()) {
			if (n >= MAX_IMAGES) break
			const kind = imgKind(src, i)
			if (have.has(kind)) {
				skipped++
				continue
			}
			let u: URL
			try {
				u = new URL(src)
			} catch {
				continue
			}
			if (u.protocol !== 'https:') continue
			const navn = u.pathname.split('/').pop() || src
			const img = await fetch(u.toString(), { headers: { 'user-agent': SHOP_UA } }).catch(() => null)
			if (!img?.ok) {
				grunner.push(`${navn} ${img ? `HTTP ${img.status}` : 'svarte ikke'}`)
				continue
			}
			const type = (img.headers.get('content-type') ?? '').split(';')[0].trim()
			const ext = IMG_TYPES[type]
			if (!ext) {
				grunner.push(`${navn} er ${type || 'ukjent type'}`)
				continue
			}
			const buf = await img.arrayBuffer()
			if (!buf.byteLength || buf.byteLength > MAX_SHOP_IMG_BYTES) {
				grunner.push(`${navn} ${buf.byteLength ? `er ${String(Math.round(buf.byteLength / 1e5) / 10).replace('.', ',')} MB` : 'er tomt'}`)
				continue
			}
			await c.env.IMAGES.put(`${imgPrefix(e.id)}${kind}-${Date.now()}${String(n).padStart(2, '0')}.${ext}`, buf, { httpMetadata: { contentType: type } })
			n++
		}
		if (!n && p.images.length > skipped) throw new Error(`fant ingen bilder som kunne lagres${grunner.length ? ` (${grunner.slice(0, 3).join(', ')})` : ''}`)
		saved = n
	}
	return { filled, saved }
}
const SHOP_FIELDS = ['specs', 'extras', 'years', 'country', 'cert', 'region', 'discs', 'catalog', 'barcode', 'released', 'limited']

app.post('/api/library/shop-import', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn først' }, 403)
	const { results } = await c.env.DB.prepare(
		`SELECT e.${COLS.split(', ').join(', e.')} FROM library_editions e JOIN library l ON l.id = e.library_id
		 WHERE l.owner = ? AND e.note LIKE '%https://%' ORDER BY e.id`,
	)
		.bind(owner)
		.all<Edition>()
	const only = Number(c.req.query('eid')) || 0
	// after = siste utgave forrige kall så på, så en utgave der bildene ikke kan hentes ikke stopper køen (punkt 383)
	const after = Number(c.req.query('after')) || 0
	const todo: { e: Edition; link: URL; text: boolean; images: boolean }[] = []
	for (const e of results) {
		if ((only && e.id !== only) || e.id <= after) continue
		const link = storeLinkIn(e.note)
		if (!link) continue
		const text = !e.description
		const images = !!c.env.IMAGES && !(await listImages(c, e.id)).length
		if (text || images) todo.push({ e, link, text, images })
	}
	// skip=1: klienten fikk feil på forrige kall (f.eks. tidsavbrudd); hopp over den første utgaven og merk teksten som prøvd (punkt 388)
	if (c.req.query('skip') === '1' && todo[0]) {
		const { e } = todo[0]
		await c.env.DB.prepare(`UPDATE library_editions SET description = COALESCE(description, '–') WHERE id = ?`).bind(e.id).run()
		return c.json({ ok: true, editions: 1, filled: 0, images: 0, left: todo.length - 1, last_id: e.id, errors: [`${e.edition || e.id}: hoppet over etter feil`] })
	}
	const batch = todo.slice(0, 3)
	let saved = 0
	let filled = 0
	const errors: string[] = []
	for (const { e, link, text, images } of batch) {
		try {
			const r = await applyProduct(c, e, await fetchProduct(link), { text, images })
			filled += r.filled
			saved += r.saved
		} catch (err) {
			// Teksten merkes som prøvd, så en side som ikke kan leses ikke stopper resten
			if (text) await c.env.DB.prepare(`UPDATE library_editions SET description = COALESCE(description, '–') WHERE id = ?`).bind(e.id).run()
			errors.push(`${e.edition || e.id}: ${(err as Error).message}`)
		}
	}
	return c.json({ ok: true, editions: batch.length, filled, images: saved, left: Math.max(0, todo.length - batch.length), last_id: batch.at(-1)?.e.id ?? after, errors })
})

// Hent utgave fra lenke (punkt 381, Admin → Importer): forhåndsvis et produkt fra en butikklenke
app.post('/api/library/shop-preview', async (c) => {
	if (!(await myLib(c))) return c.json({ error: 'Logg inn først' }, 403)
	const b = await c.req.json<{ url?: string }>().catch(() => null)
	const u = storeUrl(String(b?.url ?? ''))
	if (!u) return c.json({ error: 'Lim inn en produktlenke som begynner med https://' }, 400)
	try {
		const p = await fetchProduct(u)
		return c.json({ ok: true, url: u.toString(), title: p.title, label: fellesLabel(p.label ?? labelFor(u)), ...guessEdition(p.title, false), ...(p.format ? { format: p.format, edition: p.edition } : {}), info: p.info, images: p.images.slice(0, 6) })
	} catch (err) {
		return c.json({ error: `Kunne ikke hente siden: ${(err as Error).message}` }, 502)
	}
})


// Hent fra lenke for en utgave som finnes (punkt 382, eieren 2026-12-15: «mulighet å gjøre det fra Filmbildet på utgave
// også»): tomme felt fylles inn, bilder hentes hvis utgaven ikke har noen, og lenken legges i merknaden («Kilde: …»).
app.post('/api/library/editions/:eid/shop', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke utgaven' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const b = await c.req.json<{ url?: string }>().catch(() => null)
	const u = storeUrl(String(b?.url ?? ''))
	if (!u) return c.json({ error: 'Lim inn en produktlenke som begynner med https://' }, 400)
	let p: Product
	try {
		p = await fetchProduct(u)
	} catch (err) {
		return c.json({ error: `Kunne ikke hente siden: ${(err as Error).message}` }, 502)
	}
	const e = (await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE id = ?`).bind(row.id).first<Edition>())!
	if (!(e.note ?? '').includes(u.toString())) {
		const note = [e.note, `Kilde: ${u.toString()}`].filter(Boolean).join('\n').slice(0, TEXT_LIMITS.note)
		await c.env.DB.prepare(`UPDATE library_editions SET note = ? WHERE id = ?`).bind(note, e.id).run()
	}
	const before = JSON.stringify(e)
	const have = [...new Set((await listImages(c, e.id)).map((i) => i.kind))]
	const hasImages = have.length > 0
	let res = { filled: 0, saved: 0 }
	const errors: string[] = []
	try {
		res = await applyProduct(c, e, p, { text: true, images: !!c.env.IMAGES, have })
	} catch (err) {
		errors.push((err as Error).message)
	}
	const after = await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE id = ?`).bind(e.id).first<Edition>()
	const fields = SHOP_FIELDS.concat('description').filter((k) => !(e as any)[k] && (after as any)?.[k] && (after as any)[k] !== '–').length
	await syncLibrary(c, row.library_id)
	await speilUtgaver(c.env, storeLinkIn((after as Edition | null)?.note ?? null)?.href ?? u.href).catch(() => 0) // punkt 457
	return c.json({ ok: true, title: p.title, fields, images: res.saved, had_images: hasImages, errors, unchanged: before === JSON.stringify(after) })
})

// «Hent nå» (punkt 454, eieren 2026-12-28: «en kort forklaring om hvordan den straks kan hentes»): det nattjobben gjør
// for én utgave som venter på henting, med en gang. Hovedkilden (labelens side før blu-ray.com), og blu-ray.com som
// utfylling når utgaven har begge. En side som ikke kan leses, gir «–» som i nattjobben; en butikk som avviser oss gir
// bare feilmeldingen, så nattjobben prøver igjen.
app.post('/api/library/editions/:eid/hent', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke utgaven' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const e = (await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE id = ?`).bind(row.id).first<Edition>())!
	const link = storeLinkIn(e.note)
	if (!link) return c.json({ error: 'Utgaven har ingen butikklenke' }, 400)
	const errors: string[] = []
	const host = (u: URL) => u.hostname.replace(/^www\./, '')
	let hentet = false
	try {
		const have = [...new Set((await listImages(c, e.id)).map((i) => i.kind))]
		await applyProduct(c, e, await fetchProduct(link), { text: true, images: !!c.env.IMAGES && !have.length, have })
		hentet = true
	} catch (err) {
		const msg = (err as Error).message
		errors.push(`${host(link)}: ${msg}`)
		if (!avvist(msg)) await c.env.DB.prepare(`UPDATE library_editions SET description = COALESCE(description, '–') WHERE id = ?`).bind(e.id).run()
	}
	const ekstra = utfyllLenkeIn(e.note)
	if (ekstra && (await utfyll(c, e.id, ekstra, errors)) === true) hentet = true
	await syncLibrary(c, row.library_id)
	// Samme utgave hos andre (samme butikklenke) får teksten med en gang, ikke først om natten (punkt 457, eieren 2026-12-28:
	// «slike hentinger også skal speiles hos alle som har denne filmen»). Bildene vises allerede hos dem (punkt 448/451).
	const speilet = await speilUtgaver(c.env, link.href).catch(() => 0)
	return c.json({ ok: hentet, errors, speilet })
})

// ---------- Knytt andres utgave til min film (punkt 460) ----------
// Eieren 2026-12-15 (punkt 392) og 2026-12-28: «Men utgaven kan velges av dem under filmen med alle opplysninger knyttet
// til?» Under Utgaver vises utgavene andre har av filmen; «Knytt til min film» gir en egen kopi i ditt bibliotek med
// omtale, ekstramateriale, opplysninger og bilder, så den ikke endres om den andre endrer eller sletter sin. Bare
// butikklenkene i merknaden følger med (de holder kopien i takt med speilingen, punkt 448/457); resten av merknaden og
// utlån er private og blir igjen. Et box set blir et box set med de av filmene du har i biblioteket ditt.
// Har du filmen i samme format uten opplysninger (bare formatet, eller en tom utgave), blir den utgaven til den knyttede.
const KOPI_FELT = ['format', 'label', 'edition', 'country', 'region', 'discs', 'color', 'released', 'barcode', 'specs', 'extras', 'description', 'catalog', 'cert', 'years', 'limited', 'semi'] as const
export const bareKilder = (note: string | null) =>
	String(note ?? '')
		.split('\n')
		.filter((l) => /^\s*(?:[^:\n]{1,40}?:\s*)?https:\/\/\S+\s*$/i.test(l))
		.map((l) => l.trim())
		.join('\n')
		.slice(0, TEXT_LIMITS.note) || null
const tomUtgave = (e: Edition) => !e.edition && !e.specs && !e.extras && !e.description && !e.note && !e.catalog && !e.films

app.post('/api/library/:id/knytt', async (c) => {
	const id = idOf(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	return knytt(c, id, Math.trunc(Number((await c.req.json<any>().catch(() => null))?.edition_id)) || 0)
})

// «Legg i mitt bibliotek» i box set-vinduet (punkt 462, eieren 2026-12-28: «så hvis Odd Harald går gjennom min liste av
// box set, og han ser noen han har, så kan han knytte dem til sitt bibliotek?», og «ja» til knappen): hele box setet til
// en annen legges i ditt bibliotek. Filmene du mangler, legges inn fra TMDB med formatet til box setet (som «Legg til i mitt
// bibliotek»), og så knyttes box setet som med «Knytt til min film». Filmer uten TMDB-id kan ikke legges inn og nevnes.
app.post('/api/library/boxset/:eid/legg-i-mitt', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const eid = idOf(c.req.param('eid'))
	const src = eid > 0 ? await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE id = ?`).bind(eid).first<Edition>() : null
	if (!src) return c.json({ error: 'Fant ikke box setet' }, 404)
	await attachFilms(c, [src])
	if (!src.films) return c.json({ error: 'Utgaven er ikke et box set' }, 400)
	const eier = await c.env.DB.prepare(`SELECT owner FROM library WHERE id = ?`).bind(src.library_id).first<string>('owner')
	if (eier === owner) return c.json({ error: 'Box setet er allerede i ditt bibliotek' }, 400)
	const fmts = src.format.split('|')
	const utenTmdb: string[] = []
	let anker = 0
	let nye = 0
	for (const f of src.films) {
		if (!f.tmdb_id) {
			utenTmdb.push(f.title)
			continue
		}
		const mt = f.media_type === 'tv' ? 'tv' : 'movie'
		let id = await c.env.DB.prepare(`SELECT id FROM library WHERE owner = ? AND tmdb_id = ? AND COALESCE(media_type, 'movie') = ? ORDER BY id LIMIT 1`)
			.bind(owner, f.tmdb_id, mt)
			.first<number>('id')
		if (!id) {
			const r = await addToLibrary(c, owner, f.tmdb_id, mt, fmts, '', { title: f.title, year: f.year, poster_path: f.poster_path })
			if ('error' in r) {
				utenTmdb.push(f.title)
				continue
			}
			id = r.id
			if (!r.existed) nye++
		}
		anker ||= id
	}
	if (!anker) return c.json({ error: 'Ingen av filmene i box setet kunne legges inn' }, 400)
	const svar = await knytt(c, anker, eid)
	const data = (await svar.clone().json()) as any
	if (!data.ok) return svar
	return c.json({ ...data, nye, mangler: [...new Set([...(data.mangler ?? []), ...utenTmdb])] })
})

async function knytt(c: Ctx, id: number, eid: number) {
	const mine = (await c.env.DB.prepare(`SELECT owner, tmdb_id, media_type FROM library WHERE id = ?`).bind(id).first<{ owner: string; tmdb_id: number | null; media_type: string }>())!
	const src = eid > 0 ? await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE id = ?`).bind(eid).first<Edition>() : null
	if (!src) return c.json({ error: 'Fant ikke utgaven' }, 404)
	const head = await c.env.DB.prepare(`SELECT id AS library_id, owner, title, year, tmdb_id, media_type, poster_path FROM library WHERE id = ?`)
		.bind(src.library_id)
		.first<BoxFilm & { owner: string }>()
	if (!head) return c.json({ error: 'Fant ikke utgaven' }, 404)
	if (head.owner === mine.owner) return c.json({ error: 'Utgaven er allerede i ditt bibliotek' }, 400)
	await attachFilms(c, [src])
	const films = src.films ?? [head]
	const sammeFilm = (f: BoxFilm) => !!f.tmdb_id && f.tmdb_id === mine.tmdb_id && (f.media_type || 'movie') === (mine.media_type || 'movie')
	if (!films.some(sammeFilm)) return c.json({ error: 'Utgaven er ikke av denne filmen' }, 400)
	const d = (await libAndEditions(c, id))!
	const link = storeLinkIn(src.note)
	if (link && [...d.own, ...d.linked].some((e) => storeLinkIn(e.note)?.href === link.href)) return c.json({ error: 'Du har allerede denne utgaven' }, 400)
	const verdier = { ...Object.fromEntries(KOPI_FELT.map((k) => [k, (src as any)[k] ?? null])), note: bareKilder(src.note) } as Record<string, unknown>
	const felt = [...KOPI_FELT, 'note']

	let ny = 0
	const mangler: string[] = []
	if (!src.films) {
		// Samme format uten opplysninger: en tom egen utgave fylles inn; finnes formatet bare i biblioteket (virtuelt), blir
		// den nye utgaven det formatet. Har den en annen label, er det en annen plate, og den nye kommer i tillegg.
		const passer = (e: Edition) => e.format === src.format && (!e.label || e.label === src.label)
		await attachFilms(c, d.own)
		const tom = []
		for (const e of d.own) if (passer(e) && tomUtgave(e) && !(await listImages(c, e.id)).length) tom.push(e)
		if (tom[0]) {
			ny = tom[0].id
			await c.env.DB.prepare(`UPDATE library_editions SET ${felt.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
				.bind(...felt.map((k) => verdier[k]), ny)
				.run()
		} else if (!d.virtual.some(passer)) await materialize(c, id, { onlyIfInfo: true }) // som «Legg til utgave»: den gamle slukes ikke
	}
	if (!ny) {
		const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM library_editions WHERE library_id = ?`).bind(id).first<number>('n')
		if ((n ?? 0) >= 30) return c.json({ error: 'Maks 30 utgaver per film' }, 400)
		const r = await c.env.DB.prepare(`INSERT INTO library_editions (library_id, ${felt.join(', ')}, added_date) VALUES (?, ${felt.map(() => '?').join(', ')}, date('now'))`)
			.bind(id, ...felt.map((k) => verdier[k]))
			.run()
		ny = Number(r.meta.last_row_id)
	}
	if (src.films) {
		// Box set: filmene i samme rekkefølge, de du har i biblioteket ditt (samme TMDB-id)
		const tmdbIds = [...new Set(src.films.map((f) => f.tmdb_id).filter(Boolean))]
		const { results: mineFilmer } = await c.env.DB.prepare(
			`SELECT id, tmdb_id, media_type FROM library WHERE owner = ? AND tmdb_id IN (SELECT value FROM json_each(?)) ORDER BY id`,
		)
			.bind(mine.owner, JSON.stringify(tmdbIds))
			.all<{ id: number; tmdb_id: number; media_type: string }>()
		const ids: number[] = []
		for (const f of src.films) {
			const m = sammeFilm(f) ? { id } : mineFilmer.find((x) => x.tmdb_id === f.tmdb_id && (x.media_type || 'movie') === (f.media_type || 'movie'))
			if (m && !ids.includes(m.id)) ids.push(m.id)
			else if (!m) mangler.push(f.title)
		}
		const err = await setBoxFilms(c, { id: ny, library_id: id }, ids)
		if (err) {
			await c.env.DB.prepare(`DELETE FROM library_editions WHERE id = ?`).bind(ny).run()
			return c.json({ error: err }, 400)
		}
	}
	// Bildene kopieres i R2 (også dem utgaven låner fra samme utgave hos andre), så kopien har sine egne
	let bilder = 0
	if (c.env.IMAGES) {
		await attachImages(c, [src])
		for (const img of src.images ?? []) {
			const m = /^\/api\/library\/edition-images\/(\d+)\/(.+)$/.exec(img.url)
			const obj = m ? await c.env.IMAGES.get(imgPrefix(Number(m[1])) + m[2]) : null
			if (!obj) continue
			await c.env.IMAGES.put(imgPrefix(ny) + img.name, await obj.arrayBuffer(), { httpMetadata: { contentType: obj.httpMetadata?.contentType ?? 'image/jpeg' } })
			bilder++
		}
	}
	if (!src.films) await syncLibrary(c, id)
	return c.json({ ok: true, id: ny, boxset: !!src.films, bilder, mangler, editions: await editionsFor(c, id) })
}

// …og legg den inn: én film gir en vanlig utgave, flere gir et box set. Lenken lagres i merknaden («Kilde: …»).
app.post('/api/library/shop-add', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn først' }, 403)
	const b = await c.req.json<any>().catch(() => null)
	const u = storeUrl(String(b?.url ?? ''))
	if (!u) return c.json({ error: 'Ugyldig butikklenke' }, 400)
	const ids = [...new Set((Array.isArray(b?.library_ids) ? b.library_ids : []).map((x: unknown) => Math.trunc(Number(x))).filter((x: number) => x > 0))] as number[]
	if (!ids.length) return c.json({ error: 'Velg minst én film' }, 400)
	if (ids.length > MAX_BOX + 1) return c.json({ error: `Maks ${MAX_BOX} filmer i et box set` }, 400)
	const denied = await libRowDenied(c, ids[0])
	if (denied) return denied
	const box = ids.length > 1
	const e = cleanEdition({ ...b, note: `Kilde: ${u.toString()}` })
	if (!e) return c.json({ error: 'Velg et format' }, 400)
	if (box && !e.edition) return c.json({ error: 'Skriv navnet på box set' }, 400)
	let p: Product
	try {
		p = await fetchProduct(u)
	} catch (err) {
		return c.json({ error: `Kunne ikke hente siden: ${(err as Error).message}` }, 502)
	}
	if (!box) await materialize(c, ids[0], { onlyIfInfo: true })
	const r = await c.env.DB.prepare(
		`INSERT INTO library_editions (library_id, format, label, edition, country, region, discs, color, released, barcode, specs, extras, note, description, catalog, cert, years, limited, semi, added_date)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
	)
		.bind(ids[0], e.format, e.label, e.edition, e.country, e.region, e.discs, e.color, e.released, e.barcode, e.specs, e.extras, e.note, e.description, e.catalog, e.cert, e.years, e.limited, e.semi ?? null)
		.run()
	const eid = Number(r.meta.last_row_id)
	const row = { id: eid, library_id: ids[0] }
	if (box) {
		const err = await setBoxFilms(c, row, ids)
		if (err) {
			await c.env.DB.prepare(`DELETE FROM library_editions WHERE id = ?`).bind(eid).run()
			return c.json({ error: err }, 400)
		}
	} else await syncLibrary(c, ids[0])
	const ed = await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE id = ?`).bind(eid).first<Edition>()
	let res = { filled: 0, saved: 0 }
	const errors: string[] = []
	try {
		res = await applyProduct(c, ed!, p, { text: true, images: true })
	} catch (err) {
		errors.push((err as Error).message)
	}
	return c.json({ ok: true, id: eid, boxset: box, filled: res.filled, images: res.saved, errors })
})

// klienten viser plakaten i stedet. Kort hurtigbuffer, fordi en ny forside får nytt navn, men samme adresse her.
app.get('/api/library/editions/:eid/front', async (c) => {
	const eid = idOf(c.req.param('eid'))
	if (!c.env.IMAGES || eid <= 0) return c.json({ error: 'Ikke funnet' }, 404)
	let { objects } = await c.env.IMAGES.list({ prefix: `${imgPrefix(eid)}front-` })
	// Ingen egen forside: bruk forsiden til samme utgave i et annet bibliotek (punkt 448), også når utgaven har andre bilder (punkt 451)
	if (!objects.length) {
		const e = await c.env.DB.prepare(`SELECT id, note FROM library_editions WHERE id = ?`).bind(eid).first<{ id: number; note: string }>()
		if (e)
			for (const id of await søsken(c.env, e)) {
				objects = (await c.env.IMAGES.list({ prefix: `${imgPrefix(id)}front-` })).objects
				if (objects.length) break
			}
	}
	const key = objects.map((o) => o.key).sort().pop()
	const obj = key ? await c.env.IMAGES.get(key) : null
	// no-store (punkt 456): «ingen forside» skal ikke huskes, for forsiden kan komme i natt eller med «Hent nå»
	if (!obj) return c.json({ error: 'Ikke funnet' }, 404, { 'cache-control': 'no-store' })
	return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType ?? 'image/jpeg', 'cache-control': 'private, max-age=300' } })
})

// Slett et bilde
app.delete('/api/library/edition-images/:eid/:name', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	const name = c.req.param('name')
	if (!row || !IMG_NAME.test(name)) return c.json({ error: 'Fant ikke bildet' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	await c.env.IMAGES?.delete(imgPrefix(row.id) + name)
	return c.json({ ok: true, images: await listImages(c, row.id) })
})

// ---------- Utgaver fra labelkatalogen (punkt 423) ----------
// Eieren 2026-12-23: utgivelser fra Criterion og de andre boutique-labelene som et valg når filmen ligger i biblioteket.

const WIKI_KILDE = 'https://en.wikipedia.org/wiki/List_of_films_in_the_Criterion_Collection'

async function katalogFor(c: Ctx, libId: number) {
	const f = await c.env.DB.prepare(
		`SELECT l.title, l.tmdb_title, l.source_title, l.year, l.tmdb_id, l.media_type,
		        (SELECT t.title FROM title_en t WHERE t.kind = l.media_type AND t.tmdb_id = l.tmdb_id) AS en
		 FROM library l WHERE l.id = ?`,
	)
		.bind(libId)
		.first<{ title: string; tmdb_title: string | null; source_title: string | null; year: number; en: string | null }>()
	if (!f) return null
	return finnUtgivelser(c.env.DB, [f.title, f.tmdb_title, f.source_title, f.en], f.year || null)
}

// Det som allerede er en utgave av filmen: samme lenke i merknaden, eller samme label og katalognummer
const harUtgave = (eds: Edition[], t: Treff) =>
	eds.some((e) => (t.url && (e.note ?? '').includes(t.url)) || (!!t.catalog && e.catalog === t.catalog && (e.label ?? '') === fellesLabel(t.label)))

app.get('/api/library/:id/label-releases', async (c) => {
	const id = idOf(c.req.param('id'))
	if (id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	const treff = await katalogFor(c, id)
	if (!treff) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	const eds = await editionsFor(c, id)
	const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM label_releases`).first<number>('n')
	return c.json({ releases: treff.map((t) => ({ ...t, have: harUtgave(eds, t) })), catalog_size: n ?? 0, formats: FORMATS })
})

// Legg utgivelsen inn som en utgave av filmen. Har den en butikklenke, hentes tekst og bilder som med «Hent fra lenke».
app.post('/api/library/:id/label-releases/:rid', async (c) => {
	const id = idOf(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const rid = idOf(c.req.param('rid'))
	const t = (await katalogFor(c, id))?.find((r) => r.id === rid)
	if (!t) return c.json({ error: 'Fant ikke utgivelsen for denne filmen' }, 404)
	const b = await c.req.json<{ format?: string }>().catch(() => null)
	const e = cleanEdition({
		format: b?.format || t.format,
		label: t.label,
		catalog: t.catalog,
		edition: t.box,
		years: t.year ? String(t.year) : null,
		// Rader fra Letterboxd-listen (punkt 473) har ingen kilde å lenke til
		note: t.url ? `Kilde: ${t.url}` : t.key.startsWith('l:') ? null : `Kilde: ${WIKI_KILDE}`,
	})
	if (!e) return c.json({ error: 'Velg et format' }, 400)
	await materialize(c, id, { onlyIfInfo: true })
	const eds = (await editionsFor(c, id)).filter((x) => !x.virtual)
	if (harUtgave(eds, t)) return c.json({ error: 'Utgaven ligger allerede under filmen' }, 400)
	if (eds.length >= 30) return c.json({ error: 'Maks 30 utgaver per film' }, 400)
	const r = await c.env.DB.prepare(
		`INSERT INTO library_editions (library_id, format, label, edition, country, region, discs, color, released, barcode, specs, extras, note, description, catalog, cert, years, limited, semi, added_date)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
	)
		.bind(id, e.format, e.label, e.edition, e.country, e.region, e.discs, e.color, e.released, e.barcode, e.specs, e.extras, e.note, e.description, e.catalog, e.cert, e.years, e.limited, e.semi ?? null)
		.run()
	const eid = Number(r.meta.last_row_id)
	await syncLibrary(c, id)
	const errors: string[] = []
	let res = { filled: 0, saved: 0 }
	const u = t.url ? storeUrl(t.url) : null
	if (u)
		try {
			const ed = (await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE id = ?`).bind(eid).first<Edition>())!
			res = await applyProduct(c, ed, await fetchProduct(u), { text: true, images: !!c.env.IMAGES })
		} catch (err) {
			errors.push((err as Error).message)
		}
	return c.json({ ok: true, id: eid, filled: res.filled, images: res.saved, errors, editions: await editionsFor(c, id) })
})

// ---------- Gamle box set fra CLZ blir ekte box set (punkt 433, forslag 4) ----------
// CLZ-importen la noen box set inn som én «film» uten TMDB-treff (library.collection = 1), f.eks. «Before Trilogy». Her blir
// raden et box set med filmene i biblioteket: format, label, strekkode og «Lagt til» følger med, et eget cover blir forsiden,
// og den gamle raden fjernes. Body: { library_ids } i rekkefølge (minst én film fra samme bibliotek).
export const boxName = (t: string) =>
	t.replace(/\s*\((?:the\s+)?box ?set\)\s*$/i, '').replace(/\s*[:\-–]\s*criterion box ?set\s*$/i, '').trim() || t

export async function convertCollection(c: Ctx, rowId: number, idsIn: unknown[]): Promise<{ id: number } | { error: string }> {
	const row = await c.env.DB.prepare(`SELECT id, owner, title, formats, distributor, barcode, added_date, collection FROM library WHERE id = ?`)
		.bind(rowId)
		.first<{ id: number; owner: string; title: string; formats: string; distributor: string | null; barcode: string | null; added_date: string | null; collection: number }>()
	if (!row || !row.collection) return { error: 'Fant ikke box setet' }
	const ids = [...new Set(idsIn.map((x) => Math.trunc(Number(x))).filter((x) => x > 0 && x !== row.id))]
	if (!ids.length) return { error: 'Velg minst én film' }
	if (await c.env.DB.prepare(`SELECT 1 FROM loans WHERE library_id = ? AND returned_on IS NULL`).bind(row.id).first().catch(() => null))
		return { error: 'Box setet er lånt ut. Registrer det som levert først.' }
	const e = cleanEdition({ format: row.formats || 'Blu-ray', label: row.distributor, edition: boxName(row.title), barcode: row.barcode })
	if (!e) return { error: 'Box setet har ikke noe format' }
	const ok = (await c.env.DB.prepare(`SELECT id FROM library WHERE owner = ? AND id IN (SELECT value FROM json_each(?))`).bind(row.owner, JSON.stringify(ids)).all<{ id: number }>()).results
	if (ok.length !== ids.length) return { error: 'Bare filmer fra samme bibliotek kan være i box set' }
	const r = await c.env.DB.prepare(`INSERT INTO library_editions (library_id, format, label, edition, barcode, added_date) VALUES (?, ?, ?, ?, ?, ?)`)
		.bind(ids[0], e.format, e.label, e.edition, e.barcode, row.added_date)
		.run()
	const eid = Number(r.meta.last_row_id)
	const err = await setBoxFilms(c, { id: eid, library_id: ids[0] }, ids)
	if (err) {
		await c.env.DB.prepare(`DELETE FROM library_editions WHERE id = ?`).bind(eid).run()
		return { error: err }
	}
	// Eget cover (Admin → «Bilde») blir forsiden til box setet
	const cover = await c.env.DB.prepare(`SELECT mime, data FROM covers WHERE library_id = ?`).bind(row.id).first<{ mime: string; data: string }>()
	if (cover && c.env.IMAGES && IMG_TYPES[cover.mime]) {
		const bin = Uint8Array.from(atob(cover.data), (ch) => ch.charCodeAt(0))
		await c.env.IMAGES.put(`${imgPrefix(eid)}front-${Date.now()}.${IMG_TYPES[cover.mime]}`, bin, { httpMetadata: { contentType: cover.mime } })
	}
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM library WHERE id = ?`).bind(row.id),
		c.env.DB.prepare(`DELETE FROM covers WHERE library_id = ?`).bind(row.id),
		c.env.DB.prepare(`DELETE FROM loans WHERE library_id = ?`).bind(row.id),
	])
	return { id: eid }
}

app.post('/api/library/:id/to-boxset', async (c) => {
	const id = idOf(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const b = await c.req.json<{ library_ids?: unknown[] }>().catch(() => null)
	const r = await convertCollection(c, id, Array.isArray(b?.library_ids) ? b!.library_ids : [])
	if ('error' in r) return c.json(r, 400)
	return c.json({ ok: true, id: r.id })
})

// ---------- Opplysninger fra butikkene i nattjobben (punkt 433, forslag 5) ----------
// Før måtte eieren trykke «Hent fra butikkene» og la siden stå åpen. Nå henter nattjobben (etter sikkerhetskopien) tekst og
// bilder for utgaver med butikklenke som ikke er prøvd ennå (description er tom), noen om gangen. En side som ikke kan leses,
// merkes som prøvd («–»), slik som før.
// Grenser (punkt 444): 80 utgaver og 8 minutter per natt, med 1 sekund pause mellom hver utgave så butikkene ikke får mange
// kall på kort tid. Nattjobben er en daglig cron og har 15 minutter CPU og 10 000 underforespørsler hos Cloudflare.
// Hentet tekst speiles til samme utgave i andre bibliotek (punkt 448): en utgave uten omtale (tom eller «–») får omtalen
// og de tomme feltene fra en utgave med samme butikklenke som er hentet. Det brukeren har skrevet selv, endres ikke.
// Bare D1, ingen kall til butikkene. Kjøres før og etter hentingen i nattjobben.
// Med `lenke` (punkt 457): bare utgavene med den butikklenken, rett etter «Hent nå» eller «Butikklenke» i skjemaet.
export async function speilUtgaver(env: Bindings, lenke?: string) {
	const { results } = await (lenke
		? env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE instr(note, ?) > 0`).bind(lenke)
		: env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE note LIKE '%https://%'`)
	).all<Edition>()
	const grupper = new Map<string, Edition[]>()
	for (const e of results) {
		const l = storeLinkIn(e.note)?.href
		if (l) grupper.set(l, [...(grupper.get(l) ?? []), e])
	}
	let speilet = 0
	for (const g of grupper.values()) {
		const kilde = g.find((e) => e.description && e.description !== '–')
		if (!kilde) continue
		for (const e of g) {
			if (e === kilde || (e.description && e.description !== '–')) continue
			const keys = SHOP_FIELDS.filter((k) => (kilde as any)[k] && !(e as any)[k])
			await env.DB.prepare(`UPDATE library_editions SET ${[...keys.map((k) => `${k} = ?`), 'description = ?'].join(', ')} WHERE id = ?`)
				.bind(...keys.map((k) => (kilde as any)[k]), kilde.description, e.id)
				.run()
			speilet++
		}
	}
	return speilet
}
export async function nattButikk(env: Bindings, max = 80, budsjettMs = 480_000, pauseMs = 1000) {
	const c = { env } as unknown as Ctx
	const start = Date.now()
	// Labelens egen nettside går foran blu-ray.com (punkt 440): legg inn lenker for utgaver som ikke er hentet ennå
	const labeler = await labelLenker(env).catch((e) => (console.error('Labelbutikk', e), {}))
	// Samme utgave hentet i et annet bibliotek: kopier teksten i stedet for å hente den på nytt (punkt 448)
	let speilet = await speilUtgaver(env).catch((e) => (console.error('Speiling', e), 0))
	const { results } = await env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE description IS NULL AND note LIKE '%https://%' ORDER BY id`).all<Edition>()
	// Utfylling fra blu-ray.com (punkt 445) for utgaver som er hentet fra en annen kilde før: tomme felt og bildetyper som mangler
	const { results: hentet } = await env.DB.prepare(
		`SELECT ${COLS} FROM library_editions WHERE description IS NOT NULL AND note LIKE '%blu-ray.com%' AND note LIKE '%https://%https://%' ORDER BY id`,
	).all<Edition>()
	let done = 0
	let utfylt = 0
	const errors: string[] = []
	const vent = async () => {
		if (done && pauseMs) await new Promise((r) => setTimeout(r, pauseMs))
		done++
	}
	// En butikk som avviser oss (HTTP 403/429/503 eller sperreside), prøves ikke mer denne natten, og utgavene
	// får verken «–» eller utfyllingsmerke, så de prøves igjen neste natt (punkt 447). Feilen telles i app_errors.
	const stengt = new Set<string>()
	const host = (u: URL) => u.hostname.replace(/^www\./, '')
	for (const e of results) {
		if (done >= max || Date.now() - start > budsjettMs) break
		const link = storeLinkIn(e.note)
		if (!link || stengt.has(host(link))) continue
		await vent()
		try {
			const have = [...new Set((await listImages(c, e.id)).map((i) => i.kind))]
			await applyProduct(c, e, await fetchProduct(link), { text: true, images: !!env.IMAGES && !have.length, have })
		} catch (err) {
			const msg = (err as Error).message
			errors.push(`${e.id}: ${msg}`)
			await meldButikkFeil(env, host(link), msg)
			if (avvist(msg)) {
				stengt.add(host(link))
				continue
			}
			await env.DB.prepare(`UPDATE library_editions SET description = COALESCE(description, '–') WHERE id = ?`).bind(e.id).run()
		}
		const ekstra = utfyllLenkeIn(e.note)
		if (ekstra && !stengt.has(host(ekstra)) && !(done >= max || Date.now() - start > budsjettMs)) {
			await vent()
			const r = await utfyll(c, e.id, ekstra, errors)
			if (r === true) utfylt++
			else if (r) stengt.add(host(ekstra))
		}
	}
	for (const e of hentet) {
		if (done >= max || Date.now() - start > budsjettMs) break
		const ekstra = utfyllLenkeIn(e.note)
		if (!ekstra || stengt.has(host(ekstra)) || (env.IMAGES && (await env.IMAGES.head(utfyltNøkkel(e.id))))) continue
		await vent()
		const r = await utfyll(c, e.id, ekstra, errors)
		if (r === true) utfylt++
		else if (r) stengt.add(host(ekstra))
	}
	// Rarewaves som supplement (punkt 450): etter labelen og blu-ray.com, for utgaver med strekkode som fortsatt mangler
	// omtale, ekstramateriale eller forside. Høyst 20 per natt i tillegg, og bare én gang per utgave (merke i R2).
	let rarewaves = 0
	if (env.IMAGES && !stengt.has('rarewaves.com')) {
		const { results: mangler } = await env.DB.prepare(
			`SELECT ${COLS} FROM library_editions WHERE description IS NOT NULL AND length(barcode) >= 8 ORDER BY id`,
		).all<Edition>()
		let prøvd = 0
		const pause = () => (pauseMs ? new Promise((r) => setTimeout(r, pauseMs)) : Promise.resolve())
		for (const e of mangler) {
			if (prøvd >= RAREWAVES_MAX || Date.now() - start > budsjettMs) break
			if (await env.IMAGES.head(utfyltNøkkel(e.id, 'rarewaves'))) continue
			const kinds = new Set((await listImages(c, e.id)).map((i) => i.kind))
			if (e.description && e.description !== '–' && e.extras && kinds.has('front')) continue
			prøvd++
			await pause()
			let link: URL | null
			try {
				link = await rarewavesLenke(e.barcode)
			} catch (err) {
				const msg = (err as Error).message
				errors.push(`${e.id} (rarewaves.com): ${msg}`)
				await meldButikkFeil(env, 'rarewaves.com', msg)
				if (avvist(msg)) break
				continue
			}
			if (!link) {
				await env.IMAGES.put(utfyltNøkkel(e.id, 'rarewaves'), '0')
				continue
			}
			await pause()
			const r = await utfyll(c, e.id, link, errors, 'rarewaves')
			if (r === true) rarewaves++
			else if (r) break
		}
	}
	speilet += await speilUtgaver(env).catch((e) => (console.error('Speiling', e), 0))
	return { editions: done, utfylt, rarewaves, speilet, errors, labeler }
}

// Merket i R2 betyr at utfyllingen fra blu-ray.com (eller Rarewaves, punkt 450) er gjort (ingen D1-endring); listImages ser bort fra den.
const utfyltNøkkel = (eid: number, kilde: 'bluray' | 'rarewaves' = 'bluray') => `${imgPrefix(eid)}utfylt-${kilde}`
const RAREWAVES_MAX = 20
// Avvist av butikken (ikke en feil i siden): prøv igjen neste natt
const avvist = (msg: string) => /HTTP (403|429|503)|stopper automatisk/.test(msg)
// Teller feilen per butikk og dag i app_errors (vises under Feil for admin), f.eks. «butikk-blu-ray.com-http-403»
async function meldButikkFeil(env: Bindings, host: string, msg: string) {
	const kilde = `butikk-${host}-${msg}`.toLowerCase().replace(/[^a-z0-9.-]+/g, '-').slice(0, 60)
	await env.DB.prepare(`INSERT INTO app_errors (day, source, count) VALUES (date('now'), ?, 1) ON CONFLICT(day, source) DO UPDATE SET count = count + 1`)
		.bind(kilde)
		.run()
		.catch(() => null)
}
// Fyll inn fra blu-ray.com: bare tomme felt (omtalen fra hovedkilden står) og bildetyper utgaven ikke har ennå.
// Gir true når det gikk, 'avvist' når butikken stoppet oss (da settes ikke merket), ellers false.
async function utfyll(c: Ctx, eid: number, link: URL, errors: string[], kilde: 'bluray' | 'rarewaves' = 'bluray'): Promise<boolean | 'avvist'> {
	const e = await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE id = ?`).bind(eid).first<Edition>()
	if (!e) return false
	try {
		const have = [...new Set((await listImages(c, eid)).map((i) => i.kind))]
		await applyProduct(c, { ...e, description: e.description === '–' ? null : e.description }, await fetchProduct(link), { text: true, images: !!c.env.IMAGES, have })
		await c.env.IMAGES?.put(utfyltNøkkel(eid, kilde), '1')
		return true
	} catch (err) {
		const msg = (err as Error).message
		errors.push(`${eid} (${link.hostname.replace(/^www\./, '')}): ${msg}`)
		await meldButikkFeil(c.env, link.hostname.replace(/^www\./, ''), msg)
		if (avvist(msg)) return 'avvist'
		// Siden kunne ikke leses: merket settes likevel, slik som «–» for hovedkilden, så den ikke prøves hver natt
		await c.env.IMAGES?.put(utfyltNøkkel(eid, kilde), '1')
		return false
	}
}

// Admin: status for hver kilde i labelkatalogen (punkt 468): antall utgivelser, hvor mange som er sjekket for strekkode
// og hvor mange som har en, og når kilden sist ble lest.
app.get('/api/admin/labels', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const { results } = await c.env.DB.prepare(
		`SELECT source, COUNT(*) AS n, SUM(barcodes IS NOT NULL) AS sjekket, SUM(barcodes IS NOT NULL AND barcodes <> '{}') AS med_kode, MAX(seen_at) AS sist
		 FROM label_releases GROUP BY source`,
	).all<{ source: string; n: number; sjekket: number; med_kode: number; sist: string | null }>()
	const per = new Map(results.map((r) => [r.source, r]))
	return c.json({
		kilder: KATALOGER.map((k) => ({
			id: k.id,
			navn: k.navn,
			strekkoder: !!(k.varekode || k.kodesok),
			utgivelser: per.get(k.id)?.n ?? 0,
			sjekket: per.get(k.id)?.sjekket ?? 0,
			med_kode: per.get(k.id)?.med_kode ?? 0,
			sist: per.get(k.id)?.sist ?? null,
		})),
	})
})

// Admin: les kildene i labelkatalogen nå (ellers en gang i uken i nattjobben kl. 07.29). Med `kilde` bare den ene,
// og da 150 strekkoder; uten alle kildene og 40 strekkoder per butikk (punkt 467–468).
app.post('/api/admin/labels/run', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const b = await c.req.json<{ kilde?: string }>().catch(() => ({}) as { kilde?: string })
	const valgt = b.kilde ? KATALOGER.filter((k) => k.id === b.kilde) : KATALOGER
	if (b.kilde && !valgt.length) return c.json({ error: 'Ukjent kilde' }, 400)
	const katalog = await oppdaterKatalog(c.env, { alle: true, kilder: valgt })
	const koder = await hentStrekkoder(c.env, { kilder: valgt, per: b.kilde && !valgt[0].kodesok ? 150 : 40 }).catch((e) => ({ feil: (e as Error).message }) as Record<string, string>)
	return c.json({ ...katalog, ...Object.fromEntries(Object.entries(koder).map(([k, v]) => [`${k} strekkoder`, v])) })
})

export default app
