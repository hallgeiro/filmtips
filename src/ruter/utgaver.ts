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
	added_date: string | null
	films?: BoxFilm[] // bokssett (punkt 354): filmen utgaven står under først, så de andre i rekkefølge
}

const COLS = 'id, library_id, format, label, edition, country, region, discs, color, released, barcode, specs, extras, note, added_date'
const TEXT_LIMITS = { label: 100, edition: 150, country: 40, region: 20, released: 10, barcode: 20, note: 1000, specs: 2000, extras: 4000 } as const
export const COLORS = ['Farge', 'Svart-hvitt', 'Farge og svart-hvitt']
export const MAX_BOX = 50 // filmer i ett bokssett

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
	}
}

const ownList = async (c: Ctx, libId: number) =>
	(await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE library_id = ? ORDER BY id`).bind(libId).all<Edition>()).results
// Bokssett andre filmer står i, der denne filmen er med (edition_films)
const linkedList = async (c: Ctx, libId: number) =>
	(
		await c.env.DB.prepare(
			`SELECT ${COLS.split(', ').map((k) => 'e.' + k).join(', ')} FROM edition_films f JOIN library_editions e ON e.id = f.edition_id WHERE f.library_id = ? AND e.library_id <> f.library_id ORDER BY e.id`,
		)
			.bind(libId)
			.all<Edition>()
	).results

// Filmene i bokssettene blant utgavene (bare utgaver med koblinger får `films`)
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
		// Et bokssett har minst én rad i edition_films; filmen det står under har en merkerad (ord 0) så et nytt bokssett med
		// bare én film også er et bokssett (punkt 356)
		const mine = results.filter((r) => r.edition_id === e.id)
		const rest = mine.filter((r) => r.library_id !== e.library_id).map(({ edition_id, ord, ...f }) => f)
		if (mine.length && head.has(e.library_id)) e.films = [head.get(e.library_id)!, ...rest]
	}
}

// Utgavene til en bibliotekrad: egne og bokssett den er med i. Formater i `library.formats` som ingen utgave har (gamle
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
	return all
}

// Sammendraget i `library`: alle formatene og utgiverne fra utgavene, også bokssettene filmen er med i
async function syncLibrary(c: Ctx, libId: number) {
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
// Alle filmene i et bokssett (filmen det står under og de koblede)
async function boxMembers(c: Ctx, eid: number): Promise<number[]> {
	return (await c.env.DB.prepare(`SELECT library_id FROM edition_films WHERE edition_id = ?`).bind(eid).all<{ library_id: number }>()).results.map((r) => r.library_id)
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
		`INSERT INTO library_editions (library_id, format, label, edition, country, region, discs, color, released, barcode, specs, extras, note, added_date)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
	)
		.bind(id, e.format, e.label, e.edition, e.country, e.region, e.discs, e.color, e.released, e.barcode, e.specs, e.extras, e.note)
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
		`UPDATE library_editions SET format = ?, label = ?, edition = ?, country = ?, region = ?, discs = ?, color = ?, released = ?, barcode = ?, specs = ?, extras = ?, note = ? WHERE id = ?`,
	)
		.bind(e.format, e.label, e.edition, e.country, e.region, e.discs, e.color, e.released, e.barcode, e.specs, e.extras, e.note, row.id)
		.run()
	await syncAll(c, [row.library_id, ...(await boxMembers(c, row.id))])
	return c.json({ ok: true, editions: await editionsFor(c, row.library_id) })
})

// Bokssett (punkt 354): filmene i utgaven i tillegg til filmen den står under, i rekkefølge. Bare filmer fra samme
// bibliotek. Tomme utgaver som appen laget av seg selv for de nye filmene (bare format/utgiver/strekkode), slettes, så
// filmen ikke står med samme plate to ganger. Tom liste = vanlig utgave igjen.
// Setter filmene i bokssettet (utenom filmen det står under), i rekkefølge. Gir en feilmelding eller null.
async function setBoxFilms(c: Ctx, row: { id: number; library_id: number }, ids: unknown[]): Promise<string | null> {
	const wanted = [...new Set(ids.map((x) => Math.trunc(Number(x))).filter((x) => x > 0 && x !== row.library_id))]
	if (wanted.length > MAX_BOX) return `Maks ${MAX_BOX} filmer i et bokssett`
	const owner = await c.env.DB.prepare(`SELECT owner FROM library WHERE id = ?`).bind(row.library_id).first<string>('owner')
	const ok = wanted.length
		? (await c.env.DB.prepare(`SELECT id FROM library WHERE owner = ? AND id IN (SELECT value FROM json_each(?))`).bind(owner, JSON.stringify(wanted)).all<{ id: number }>()).results.map((r) => r.id)
		: []
	if (ok.length !== wanted.length) return 'Bare filmer fra samme bibliotek kan være i bokssettet'
	const before = await boxMembers(c, row.id)
	const added = [row.library_id, ...wanted].filter((id) => !before.includes(id))
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM edition_films WHERE edition_id = ?`).bind(row.id),
		c.env.DB.prepare(`INSERT INTO edition_films (edition_id, library_id, ord) VALUES (?, ?, 0)`).bind(row.id, row.library_id), // merkeraden
		...wanted.map((id, i) => c.env.DB.prepare(`INSERT INTO edition_films (edition_id, library_id, ord) VALUES (?, ?, ?)`).bind(row.id, id, i + 1)),
	])
	// Tomme automatiske utgaver (bare format/utgiver/strekkode) hos de nye filmene og filmen bokssettet står under, med
	// formater bokssettet dekker, er samme plate to ganger: de slettes.
	if (added.length) {
		const boxFmt = ((await c.env.DB.prepare(`SELECT format FROM library_editions WHERE id = ?`).bind(row.id).first<string>('format')) ?? '').split('|')
		const { results: blank } = await c.env.DB.prepare(
			`SELECT id, format FROM library_editions WHERE library_id IN (SELECT value FROM json_each(?)) AND id <> ? AND edition IS NULL AND country IS NULL
			 AND region IS NULL AND discs IS NULL AND color IS NULL AND released IS NULL AND specs IS NULL AND extras IS NULL AND note IS NULL
			 AND id NOT IN (SELECT edition_id FROM edition_films)`,
		)
			.bind(JSON.stringify(added), row.id)
			.all<{ id: number; format: string }>()
		const gone = blank.filter((b) => b.format.split('|').every((f) => boxFmt.includes(f)))
		if (gone.length) await c.env.DB.batch(gone.map((b) => c.env.DB.prepare(`DELETE FROM library_editions WHERE id = ?`).bind(b.id)))
	}
	await syncAll(c, [row.library_id, ...before, ...wanted])
	return null
}
const othersIn = async (c: Ctx, row: { id: number; library_id: number }) => (await boxMembers(c, row.id)).filter((id) => id !== row.library_id)

// Bokssett (punkt 354): filmene i utgaven i tillegg til filmen den står under, i rekkefølge. Bare filmer fra samme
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

// ---------- Bokssett som eget valg (punkt 356) ----------
// Eieren 2026-12-15: «Box set løsningen var litt vanskelig, kan vi ha det som eget valg på legg til?» Fra filmvinduet:
// «Legg i bokssett» viser bokssettene i biblioteket (velg ett) eller lager et nytt med navn, label, format og strekkode.

// Bokssettene i et bibliotek, nyeste først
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

// Nytt bokssett med filmen i
app.post('/api/library/:id/boxset', async (c) => {
	const id = idOf(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const body = await c.req.json<any>().catch(() => null)
	const e = cleanEdition(body)
	if (!e) return c.json({ error: 'Velg et format' }, 400)
	if (!e.edition) return c.json({ error: 'Skriv navnet på bokssettet' }, 400)
	await editionsFor(c, id)
	const r = await c.env.DB.prepare(
		`INSERT INTO library_editions (library_id, format, label, edition, country, region, discs, color, released, barcode, specs, extras, note, added_date)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
	)
		.bind(id, e.format, e.label, e.edition, e.country, e.region, e.discs, e.color, e.released, e.barcode, e.specs, e.extras, e.note)
		.run()
	const eid = Number(r.meta.last_row_id)
	await setBoxFilms(c, { id: eid, library_id: id }, [])
	return c.json({ ok: true, id: eid, editions: await editionsFor(c, id) })
})

// Legg filmen i et bokssett som finnes
app.post('/api/library/editions/:eid/join', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke bokssettet' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const libId = Math.trunc(Number((await c.req.json<any>().catch(() => null))?.library_id)) || 0
	const deniedFilm = await libRowDenied(c, libId)
	if (deniedFilm) return deniedFilm
	const others = await othersIn(c, row)
	if (libId !== row.library_id && !others.includes(libId)) {
		const err = await setBoxFilms(c, row, [...others, libId])
		if (err) return c.json({ error: err }, 400)
	}
	return c.json({ ok: true, editions: await editionsFor(c, libId) })
})

// Ta filmen ut av bokssettet (ikke filmen bokssettet står under; slett heller bokssettet)
app.post('/api/library/editions/:eid/leave', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke bokssettet' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const libId = Math.trunc(Number((await c.req.json<any>().catch(() => null))?.library_id)) || 0
	if (libId === row.library_id) return c.json({ error: 'Bokssettet står under denne filmen. Rediger eller slett bokssettet i stedet.' }, 400)
	const err = await setBoxFilms(c, row, (await othersIn(c, row)).filter((id) => id !== libId))
	if (err) return c.json({ error: err }, 400)
	return c.json({ ok: true, editions: await editionsFor(c, libId) })
})

// Slette en utgave. Den siste kan ikke slettes her (bruk «Fjern fra biblioteket»), så filmen ikke står uten format.
// Slettes et bokssett, får filmene i det tilbake en vanlig utgave ved neste visning.
app.delete('/api/library/editions/:eid', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke utgaven' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const n = (await ownList(c, row.library_id)).length + (await linkedList(c, row.library_id)).length
	const members = await boxMembers(c, row.id)
	// Et bokssett kan alltid slettes: filmene får en vanlig utgave fra formatene i biblioteket igjen
	if (n <= 1 && !members.length) return c.json({ error: 'Dette er den eneste utgaven. Bruk «Fjern fra biblioteket» for å fjerne filmen.' }, 400)
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM edition_films WHERE edition_id = ?`).bind(row.id),
		c.env.DB.prepare(`DELETE FROM library_editions WHERE id = ?`).bind(row.id),
	])
	await syncAll(c, [row.library_id, ...members])
	return c.json({ ok: true, editions: await editionsFor(c, row.library_id) })
})

// Når et format eller hele filmen fjernes fra biblioteket (legg-til.ts): ta formatet ut av utgavene, og slett utgaver
// som da står uten format. Feiler stille hvis tabellen ikke finnes ennå.
export async function removeEditionFormat(c: Ctx, libId: number, format: string | null) {
	try {
		if (!format) {
			// Bokssett filmen står i, mister filmen; bokssett som står under filmen, forsvinner med den (punkt 354)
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
		if (stmts.length) await c.env.DB.batch(stmts)
	} catch {}
}

export default app
