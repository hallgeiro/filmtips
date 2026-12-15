import { Hono } from 'hono'
import { libRowDenied, myLib } from '../felles/bibliotek'
import type { Bindings, Ctx } from '../felles/typer'
import { FORMATS } from './legg-til'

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
	added_date: string | null
	images?: EditionImage[] // bilder i R2 (punkt 358)
	films?: BoxFilm[] // box set (punkt 354): filmen utgaven står under først, så de andre i rekkefølge
}

const COLS = 'id, library_id, format, label, edition, country, region, discs, color, released, barcode, specs, extras, note, description, catalog, cert, years, limited, added_date'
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
		label: txt('label'),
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

// Utgavene til en bibliotekrad: egne og box set den er med i. Formater i `library.formats` som ingen utgave har (gamle
// rader, «Legg til i mitt bibliotek», CLZ-import), blir en ny utgave med utgiveren og strekkoden fra raden.
export async function editionsFor(c: Ctx, libId: number): Promise<Edition[]> {
	const lib = await c.env.DB.prepare(`SELECT formats, distributor, barcode, added_date FROM library WHERE id = ?`)
		.bind(libId)
		.first<{ formats: string; distributor: string | null; barcode: string | null; added_date: string | null }>()
	if (!lib) return []
	let own = await ownList(c, libId)
	const linked = await linkedList(c, libId)
	const have = new Set([...own, ...linked].flatMap((r) => r.format.split('|')))
	const missing = String(lib.formats ?? '').split('|').filter((f) => f && !have.has(f))
	if (missing.length) {
		// Første gang: én utgave med alle formatene (CLZ har ofte «4K UHD|Blu-ray» for én kombipakke). Senere: én per nytt format.
		const first = !own.length && !linked.length
		const groups = first ? [missing] : missing.map((f) => [f])
		await c.env.DB.batch(
			groups.map((g) =>
				c.env.DB.prepare(`INSERT INTO library_editions (library_id, format, label, barcode, added_date) VALUES (?, ?, ?, ?, ?)`).bind(
					libId,
					g.sort().join('|'),
					first ? lib.distributor || null : null,
					first ? lib.barcode || null : null,
					first ? lib.added_date || null : null,
				),
			),
		)
		own = await ownList(c, libId)
	}
	const all = [...own, ...linked]
	await attachFilms(c, all)
	await attachImages(c, all)
	return all
}

// Sammendraget i `library`: alle formatene og utgiverne fra utgavene, også box set filmen er med i
export async function syncLibrary(c: Ctx, libId: number) {
	const rows = (
		await c.env.DB.prepare(
			`SELECT format, label FROM library_editions WHERE library_id = ?1
			 UNION ALL SELECT e.format, e.label FROM edition_films f JOIN library_editions e ON e.id = f.edition_id WHERE f.library_id = ?1`,
		)
			.bind(libId)
			.all<{ format: string; label: string | null }>()
	).results
	if (!rows.length) return
	const formats = [...new Set(rows.flatMap((r) => r.format.split('|')).filter(Boolean))].sort().join('|')
	const labels = [...new Set(rows.map((r) => r.label?.trim()).filter(Boolean))].join(' / ')
	await c.env.DB.prepare(`UPDATE library SET formats = ?, distributor = ? WHERE id = ?`).bind(formats, labels || null, libId).run()
}
// Alle filmene i et box set (filmen det står under og de koblede)
async function boxMembers(c: Ctx, eid: number): Promise<number[]> {
	return (await c.env.DB.prepare(`SELECT library_id FROM edition_films WHERE edition_id = ? ORDER BY ord`).bind(eid).all<{ library_id: number }>()).results.map((r) => r.library_id)
}
async function syncAll(c: Ctx, ids: number[]) {
	for (const id of new Set(ids)) await syncLibrary(c, id)
}

const idOf = (v: string) => Math.trunc(Number(v)) || 0

// Utgavene til en film i biblioteket (alle ser alle biblioteker)
app.get('/api/library/:id/editions', async (c) => {
	const id = idOf(c.req.param('id'))
	if (id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	const owner = await c.env.DB.prepare(`SELECT owner FROM library WHERE id = ?`).bind(id).first<{ owner: string }>()
	if (!owner) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	return c.json({ editions: await editionsFor(c, id), formats: FORMATS, colors: COLORS })
})

// Ny utgave (bare eieren av biblioteket eller admin)
app.post('/api/library/:id/editions', async (c) => {
	const id = idOf(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const e = cleanEdition(await c.req.json().catch(() => null))
	if (!e) return c.json({ error: 'Velg et format' }, 400)
	await editionsFor(c, id) // gamle formater blir utgaver først, så den nye ikke slukes av sammendraget
	const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM library_editions WHERE library_id = ?`).bind(id).first<number>('n')
	if ((n ?? 0) >= 30) return c.json({ error: 'Maks 30 utgaver per film' }, 400)
	const r = await c.env.DB.prepare(
		`INSERT INTO library_editions (library_id, format, label, edition, country, region, discs, color, released, barcode, specs, extras, note, description, catalog, cert, years, limited, added_date)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
	)
		.bind(id, e.format, e.label, e.edition, e.country, e.region, e.discs, e.color, e.released, e.barcode, e.specs, e.extras, e.note, e.description, e.catalog, e.cert, e.years, e.limited)
		.run()
	await syncLibrary(c, id)
	return c.json({ ok: true, id: r.meta.last_row_id, editions: await editionsFor(c, id) })
})

async function editionRow(c: Ctx, eid: number) {
	if (eid <= 0) return null
	return c.env.DB.prepare(`SELECT id, library_id FROM library_editions WHERE id = ?`).bind(eid).first<{ id: number; library_id: number }>()
}

// Endre en utgave
app.put('/api/library/editions/:eid', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke utgaven' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const e = cleanEdition(await c.req.json().catch(() => null))
	if (!e) return c.json({ error: 'Velg et format' }, 400)
	await c.env.DB.prepare(
		`UPDATE library_editions SET format = ?, label = ?, edition = ?, country = ?, region = ?, discs = ?, color = ?, released = ?, barcode = ?, specs = ?, extras = ?, note = ?, description = ?, catalog = ?, cert = ?, years = ?, limited = ? WHERE id = ?`,
	)
		.bind(e.format, e.label, e.edition, e.country, e.region, e.discs, e.color, e.released, e.barcode, e.specs, e.extras, e.note, e.description, e.catalog, e.cert, e.years, e.limited, row.id)
		.run()
	await syncAll(c, [row.library_id, ...(await boxMembers(c, row.id))])
	return c.json({ ok: true, editions: await editionsFor(c, row.library_id) })
})

// Box set (punkt 354): filmene i utgaven i tillegg til filmen den står under, i rekkefølge. Bare filmer fra samme
// bibliotek. Tomme utgaver som appen laget av seg selv for de nye filmene (bare format/utgiver/strekkode), slettes, så
// filmen ikke står med samme plate to ganger. Tom liste = vanlig utgave igjen.
// Setter filmene i box set (utenom filmen det står under), i rekkefølge. Gir en feilmelding eller null.
// Står filmen box setet står under i listen, får den den plassen; ellers beholder den plassen den hadde (punkt 362).
async function setBoxFilms(c: Ctx, row: { id: number; library_id: number }, ids: unknown[]): Promise<string | null> {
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
app.put('/api/library/editions/:eid/films', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke utgaven' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const b = await c.req.json<{ library_ids?: unknown[] }>().catch(() => null)
	const err = await setBoxFilms(c, row, Array.isArray(b?.library_ids) ? b!.library_ids : [])
	if (err) return c.json({ error: err }, 400)
	return c.json({ ok: true, editions: await editionsFor(c, row.library_id) })
})

// ---------- Box set som eget valg (punkt 356) ----------
// Eieren 2026-12-15: «Box set løsningen var litt vanskelig, kan vi ha det som eget valg på legg til?» Fra filmvinduet:
// «Legg i box set» viser box set i biblioteket (velg ett) eller lager et nytt med navn, label, format og strekkode.

// Box set i et bibliotek, nyeste først
app.get('/api/library/boxsets', async (c) => {
	const owner = (c.req.query('owner') ?? '').trim() || (await myLib(c))
	if (!owner) return c.json({ boxsets: [] })
	const { results } = await c.env.DB.prepare(
		`SELECT ${COLS} FROM library_editions WHERE id IN (SELECT edition_id FROM edition_films)
		 AND library_id IN (SELECT id FROM library WHERE owner = ?) ORDER BY id DESC LIMIT 200`,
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
	await editionsFor(c, id)
	const r = await c.env.DB.prepare(
		`INSERT INTO library_editions (library_id, format, label, edition, country, region, discs, color, released, barcode, specs, extras, note, description, catalog, cert, years, limited, added_date)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
	)
		.bind(id, e.format, e.label, e.edition, e.country, e.region, e.discs, e.color, e.released, e.barcode, e.specs, e.extras, e.note, e.description, e.catalog, e.cert, e.years, e.limited)
		.run()
	const eid = Number(r.meta.last_row_id)
	await setBoxFilms(c, { id: eid, library_id: id }, [])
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

// Ta filmen ut av box set (ikke filmen box set står under; slett heller box set)
app.post('/api/library/editions/:eid/leave', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke box set' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const libId = Math.trunc(Number((await c.req.json<any>().catch(() => null))?.library_id)) || 0
	if (libId === row.library_id) return c.json({ error: 'Box set står under denne filmen. Rediger eller slett box set i stedet.' }, 400)
	const err = await setBoxFilms(c, row, (await boxMembers(c, row.id)).filter((id) => id !== libId))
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
	const n = (await ownList(c, row.library_id)).length + (await linkedList(c, row.library_id)).length
	const members = await boxMembers(c, row.id)
	// Et box set kan alltid slettes: filmene får en vanlig utgave fra formatene i biblioteket igjen
	if (n <= 1 && !members.length) return c.json({ error: 'Dette er den eneste utgaven. Bruk «Fjern fra biblioteket» for å fjerne filmen.' }, 400)
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM edition_films WHERE edition_id = ?`).bind(row.id),
		c.env.DB.prepare(`DELETE FROM library_editions WHERE id = ?`).bind(row.id),
	])
	await deleteImages(c, row.id)
	await syncAll(c, [row.library_id, ...members])
	return c.json({ ok: true, editions: await editionsFor(c, row.library_id) })
})

// Når et format eller hele filmen fjernes fra biblioteket (legg-til.ts): ta formatet ut av utgavene, og slett utgaver
// som da står uten format. Feiler stille hvis tabellen ikke finnes ennå.
export async function removeEditionFormat(c: Ctx, libId: number, format: string | null) {
	try {
		if (!format) {
			const own = (await c.env.DB.prepare(`SELECT id FROM library_editions WHERE library_id = ?`).bind(libId).all<{ id: number }>()).results
			for (const e of own) await deleteImages(c, e.id)
			// Box set filmen står i, mister filmen; box set som står under filmen, forsvinner med den (punkt 354)
			await c.env.DB.batch([
				c.env.DB.prepare(`DELETE FROM edition_films WHERE library_id = ?1 OR edition_id IN (SELECT id FROM library_editions WHERE library_id = ?1)`).bind(libId),
				c.env.DB.prepare(`DELETE FROM library_editions WHERE library_id = ?`).bind(libId),
			])
			return
		}
		const rows = (await c.env.DB.prepare(`SELECT id, format FROM library_editions WHERE library_id = ?`).bind(libId).all<{ id: number; format: string }>()).results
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
async function attachImages(c: Ctx, eds: Edition[]) {
	if (!c.env.IMAGES) return
	await Promise.all(
		eds.map(async (e) => {
			const imgs = await listImages(c, e.id).catch(() => [])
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
// Opplysninger og bilder fra nettbutikken til utgiveren (punkt 377, eieren 2026-12-15: «gå gjennom box settene her og
// hente ned bilder og opplysninger»). Utgaver med en produktlenke fra Radiance i merknaden
// (https://www.radiancefilms.co.uk/products/…) får tomme felt fylt inn fra produktsiden (omtale, ekstramateriale, år, land,
// aldersgrense, region, katalognummer, EAN, utgitt, opplag), og bildene hvis utgaven ikke har noen: det første som forside,
// resten som «Annet» (maks 12). Bare egne utgaver. Shopify gir produktet som JSON på <lenke>.json, og bildene skaleres ned
// på CDN-en med ?width=1600. Tar noen utgaver per kall; `left` sier hvor mange som gjenstår, så klienten kaller igjen.
const SHOP_LINK = /https:\/\/www\.radiancefilms\.co\.uk\/products\/[a-z0-9-]+/
export const SHOP_IMG_HOSTS = ['cdn.shopify.com', 'www.radiancefilms.co.uk']
// Butikken svarer 403 uten User-Agent, og fetch i Workers sender ingen (punkt 379)
const SHOP_UA = 'Mozilla/5.0 (compatible; Filmtip/1.0; +https://filmtip.fun)'
type ShopInfo = Partial<Record<'description' | 'extras' | 'years' | 'country' | 'cert' | 'region' | 'catalog' | 'barcode' | 'released' | 'limited', string>>

const unHtml = (s: string) =>
	s
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|h\d)>/gi, '\n\n')
		.replace(/<\/(li|div)>/gi, '\n')
		.replace(/<li[^>]*>/gi, '* ')
		.replace(/<[^>]+>/g, '')
		.replace(/&nbsp;|\u00a0/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&rsquo;/g, '’')
		.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))

// Teksten på en produktside hos Radiance: omtale, så «… SPECIAL FEATURES» med punkter, så Year/Country/Cert/…, katalognummer og EAN
export function parseShop(bodyHtml: string, title: string): ShopInfo {
	// Faktalinjene står noen ganger uten linjeskift mellom seg («Cert: 15Format: Blu-rayRegion: AB…»)
	const text = unHtml(bodyHtml)
		.replace(/(Year|Country|Cert|Format|Region|EAN|Release date)\s*:/g, '\n$1:')
		.replace(/([^\n])((RAD|TX|RARO|FCE)[A-Z]*\d{3}[A-Z]*)(?=\s*\n|\s*EAN)/g, '$1\n$2')
		.replace(/EAN:\s*\n\s*(\d)/g, 'EAN: $1')
	const lines = text.split('\n').map((l) => l.trim())
	const joined: string[] = []
	for (const l of lines) {
		if (joined.length && joined[joined.length - 1] === '*' && l) joined[joined.length - 1] = '* ' + l
		else joined.push(l)
	}
	const info: ShopInfo = {}
	const desc: string[] = []
	const extras: string[] = []
	let stage = 'desc'
	const name = title.replace(/\s*\((UHD ?\+ ?BD LE|LE|SE|SP)\)$/i, '').toLowerCase()
	for (const l of joined) {
		if (!l) {
			if (stage === 'desc') desc.push('')
			continue
		}
		// Sitater og priser («Press:», «Press and Awards:») hoppes over, men faktalinjene kan komme etter dem
		if (/^Press\b/i.test(l)) {
			stage = 'press'
			continue
		}
		if (/SPECIAL FEATURES|BLU-RAY FEATURES/.test(l)) {
			stage = 'extras'
			continue
		}
		const m = /^(Year|Country|Cert|Region|EAN|Release date)\s*:\s*(.+)$/i.exec(l)
		if (m) {
			const v = m[2].trim()
			const k = m[1].toLowerCase()
			if (k === 'year') info.years = v.replace(/(\d)\s*-\s*(\d)/g, '$1–$2')
			else if (k === 'country') info.country = v
			else if (k === 'cert' && !/tbc/i.test(v)) info.cert = v
			else if (k === 'region') info.region = v
			else if (k === 'ean') info.barcode = v.replace(/\D/g, '')
			else if (k === 'release date') {
				const d = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(v)
				if (d) info.released = `${d[3].length === 2 ? '20' + d[3] : d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`
			}
			stage = 'facts'
			continue
		}
		if (/^(RAD|TX|RARO|FCE)[A-Z]*\d{3}[A-Z]*$/.test(l)) {
			info.catalog = l
			stage = 'facts'
			continue
		}
		if (l.startsWith('* ')) {
			const x = l.slice(2).trim()
			if (x && stage === 'extras') extras.push(x)
			continue
		}
		if (/^(Members receive|.*also available in the US|Add all .* to cart)/i.test(l) || /PRE-ORDER/.test(l)) continue
		if (stage === 'desc' && !(!desc.some(Boolean) && name.startsWith(l.toLowerCase()))) desc.push(l)
	}
	const d = desc.join('\n').replace(/\n{3,}/g, '\n\n').trim()
	if (d) info.description = d.slice(0, TEXT_LIMITS.description)
	if (extras.length) info.extras = extras.join('\n').slice(0, TEXT_LIMITS.extras)
	const lim = extras.map((x) => /^(limited edition of [\d,]+ copies)/i.exec(x)?.[1]).find(Boolean)
	if (lim) info.limited = lim
	return info
}

app.post('/api/library/shop-import', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn først' }, 403)
	const { results } = await c.env.DB.prepare(
		`SELECT e.${COLS.split(', ').join(', e.')} FROM library_editions e JOIN library l ON l.id = e.library_id
		 WHERE l.owner = ? AND e.note LIKE '%radiancefilms.co.uk/products/%' ORDER BY e.id`,
	)
		.bind(owner)
		.all<Edition>()
	const only = Number(c.req.query('eid')) || 0
	const todo: { e: Edition; link: string; text: boolean; images: boolean }[] = []
	for (const e of results) {
		if (only && e.id !== only) continue
		const link = SHOP_LINK.exec(e.note ?? '')?.[0]
		if (!link) continue
		const text = !e.description
		const images = !!c.env.IMAGES && !(await listImages(c, e.id)).length
		if (text || images) todo.push({ e, link, text, images })
	}
	const batch = todo.slice(0, 3)
	let saved = 0
	let filled = 0
	const errors: string[] = []
	for (const { e, link, text, images } of batch) {
		try {
			const res = await fetch(`${link}.json`, { headers: { accept: 'application/json', 'user-agent': SHOP_UA } })
			if (!res.ok) throw new Error(`HTTP ${res.status}`)
			const product = ((await res.json()) as any)?.product
			if (!product) throw new Error('fant ikke produktet')
			if (text) {
				const info = parseShop(String(product.body_html ?? ''), String(product.title ?? ''))
				const keys = (Object.keys(info) as (keyof ShopInfo)[]).filter((k) => info[k] && !(e as any)[k])
				// description settes alltid (også tom), så utgaven ikke prøves igjen og igjen
				const sets = [...keys.filter((k) => k !== 'description').map((k) => `${k} = ?`), 'description = ?']
				await c.env.DB.prepare(`UPDATE library_editions SET ${sets.join(', ')} WHERE id = ?`)
					.bind(...keys.filter((k) => k !== 'description').map((k) => info[k]!), info.description || e.description || '–', e.id)
					.run()
				filled++
			}
			if (images && c.env.IMAGES) {
				const srcs: string[] = (product.images ?? []).map((i: any) => String(i?.src ?? '')).filter(Boolean).slice(0, MAX_IMAGES)
				let n = 0
				for (const src of srcs) {
					const u = new URL(src.startsWith('//') ? 'https:' + src : src)
					if (u.protocol !== 'https:' || !SHOP_IMG_HOSTS.includes(u.hostname)) continue
					u.searchParams.set('width', '1600')
					const img = await fetch(u.toString(), { headers: { 'user-agent': SHOP_UA } })
					const type = (img.headers.get('content-type') ?? '').split(';')[0].trim()
					const ext = IMG_TYPES[type]
					if (!img.ok || !ext) continue
					const buf = await img.arrayBuffer()
					if (!buf.byteLength || buf.byteLength > MAX_IMG_BYTES) continue
					const kind = n === 0 ? 'front' : 'other'
					await c.env.IMAGES.put(`${imgPrefix(e.id)}${kind}-${Date.now()}${String(n).padStart(2, '0')}.${ext}`, buf, { httpMetadata: { contentType: type } })
					n++
				}
				if (!n) throw new Error('fant ingen bilder')
				saved += n
			}
		} catch (err) {
			errors.push(`${e.edition || e.id}: ${(err as Error).message}`)
		}
	}
	return c.json({ ok: true, editions: batch.length, filled, images: saved, left: Math.max(0, todo.length - batch.length), errors })
})

// klienten viser plakaten i stedet. Kort hurtigbuffer, fordi en ny forside får nytt navn, men samme adresse her.
app.get('/api/library/editions/:eid/front', async (c) => {
	const eid = idOf(c.req.param('eid'))
	if (!c.env.IMAGES || eid <= 0) return c.json({ error: 'Ikke funnet' }, 404)
	const { objects } = await c.env.IMAGES.list({ prefix: `${imgPrefix(eid)}front-` })
	const key = objects.map((o) => o.key).sort().pop()
	const obj = key ? await c.env.IMAGES.get(key) : null
	if (!obj) return c.json({ error: 'Ikke funnet' }, 404)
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

export default app
