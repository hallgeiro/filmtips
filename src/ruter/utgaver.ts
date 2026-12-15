import { Hono } from 'hono'
import { libRowDenied } from '../felles/bibliotek'
import type { Bindings, Ctx } from '../felles/typer'
import { FORMATS } from './legg-til'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Flere utgaver av samme film (punkt 347, forslag i docs/flere-utgaver.md) ----------
// Eieren 2026-12-15: «forskjellige releaser fra forskjellige labels», f.eks. Mulholland Drive i 4K fra både StudioCanal og
// Criterion med ulikt innhold. Filmen er fortsatt én rad i `library`; hver fysiske utgave er en rad i `library_editions`.
// `library.formats` og `library.distributor` holdes som et sammendrag av utgavene, så merker og filtre virker som før.

export type Edition = {
	id: number
	library_id: number
	format: string
	label: string | null
	edition: string | null
	country: string | null
	region: string | null
	discs: number | null
	released: string | null
	barcode: string | null
	specs: string | null
	extras: string | null
	note: string | null
	added_date: string | null
}

const COLS = 'id, library_id, format, label, edition, country, region, discs, released, barcode, specs, extras, note, added_date'
const TEXT_LIMITS = { label: 100, edition: 150, country: 40, region: 20, released: 10, barcode: 20, note: 1000, specs: 2000, extras: 4000 } as const

// Felt fra klienten, ryddet og avkortet. `null` = ugyldig (format mangler).
export function cleanEdition(b: any): Omit<Edition, 'id' | 'library_id' | 'added_date'> | null {
	const format = [...new Set(String(b?.format ?? '').split('|').map((f) => f.trim()).filter((f) => FORMATS.includes(f)))].sort().join('|')
	if (!format) return null
	const txt = (k: keyof typeof TEXT_LIMITS) => {
		const v = String(b?.[k] ?? '').replace(/\r\n?/g, '\n').trim().slice(0, TEXT_LIMITS[k])
		return v || null
	}
	const discs = Math.trunc(Number(b?.discs))
	const released = txt('released')
	return {
		format,
		label: txt('label'),
		edition: txt('edition'),
		country: txt('country'),
		region: txt('region'),
		discs: discs > 0 && discs < 100 ? discs : null,
		released: released && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(released) ? released : null,
		barcode: txt('barcode')?.replace(/\D/g, '') || null,
		specs: txt('specs'),
		extras: txt('extras'),
		note: txt('note'),
	}
}

// Utgavene til en bibliotekrad. Formater i `library.formats` som ingen utgave har (gamle rader, «Legg til i mitt bibliotek»,
// CLZ-import), blir en ny utgave med utgiveren og strekkoden fra raden, så alt som står i biblioteket også står som utgave.
export async function editionsFor(c: Ctx, libId: number): Promise<Edition[]> {
	const lib = await c.env.DB.prepare(`SELECT formats, distributor, barcode, added_date FROM library WHERE id = ?`)
		.bind(libId)
		.first<{ formats: string; distributor: string | null; barcode: string | null; added_date: string | null }>()
	if (!lib) return []
	const list = async () => (await c.env.DB.prepare(`SELECT ${COLS} FROM library_editions WHERE library_id = ? ORDER BY id`).bind(libId).all<Edition>()).results
	let rows = await list()
	const have = new Set(rows.flatMap((r) => r.format.split('|')))
	const missing = String(lib.formats ?? '').split('|').filter((f) => f && !have.has(f))
	if (missing.length) {
		// Første gang: én utgave med alle formatene (CLZ har ofte «4K UHD|Blu-ray» for én kombipakke). Senere: én per nytt format.
		const groups = rows.length ? missing.map((f) => [f]) : [missing]
		const first = !rows.length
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
		rows = await list()
	}
	return rows
}

// Sammendraget i `library`: alle formatene og utgiverne fra utgavene
async function syncLibrary(c: Ctx, libId: number) {
	const rows = (await c.env.DB.prepare(`SELECT format, label FROM library_editions WHERE library_id = ? ORDER BY id`).bind(libId).all<{ format: string; label: string | null }>()).results
	if (!rows.length) return
	const formats = [...new Set(rows.flatMap((r) => r.format.split('|')).filter(Boolean))].sort().join('|')
	const labels = [...new Set(rows.map((r) => r.label?.trim()).filter(Boolean))].join(' / ')
	await c.env.DB.prepare(`UPDATE library SET formats = ?, distributor = ? WHERE id = ?`).bind(formats, labels || null, libId).run()
}

const idOf = (v: string) => Math.trunc(Number(v)) || 0

// Utgavene til en film i biblioteket (alle ser alle biblioteker)
app.get('/api/library/:id/editions', async (c) => {
	const id = idOf(c.req.param('id'))
	if (id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	const owner = await c.env.DB.prepare(`SELECT owner FROM library WHERE id = ?`).bind(id).first<{ owner: string }>()
	if (!owner) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	return c.json({ editions: await editionsFor(c, id), formats: FORMATS })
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
	await c.env.DB.prepare(
		`INSERT INTO library_editions (library_id, format, label, edition, country, region, discs, released, barcode, specs, extras, note, added_date)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
	)
		.bind(id, e.format, e.label, e.edition, e.country, e.region, e.discs, e.released, e.barcode, e.specs, e.extras, e.note)
		.run()
	await syncLibrary(c, id)
	return c.json({ ok: true, editions: await editionsFor(c, id) })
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
		`UPDATE library_editions SET format = ?, label = ?, edition = ?, country = ?, region = ?, discs = ?, released = ?, barcode = ?, specs = ?, extras = ?, note = ? WHERE id = ?`,
	)
		.bind(e.format, e.label, e.edition, e.country, e.region, e.discs, e.released, e.barcode, e.specs, e.extras, e.note, row.id)
		.run()
	await syncLibrary(c, row.library_id)
	return c.json({ ok: true, editions: await editionsFor(c, row.library_id) })
})

// Slette en utgave. Den siste kan ikke slettes her (bruk «Fjern fra biblioteket»), så filmen ikke står uten format.
app.delete('/api/library/editions/:eid', async (c) => {
	const row = await editionRow(c, idOf(c.req.param('eid')))
	if (!row) return c.json({ error: 'Fant ikke utgaven' }, 404)
	const denied = await libRowDenied(c, row.library_id)
	if (denied) return denied
	const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM library_editions WHERE library_id = ?`).bind(row.library_id).first<number>('n')
	if ((n ?? 0) <= 1) return c.json({ error: 'Dette er den eneste utgaven. Bruk «Fjern fra biblioteket» for å fjerne filmen.' }, 400)
	await c.env.DB.prepare(`DELETE FROM library_editions WHERE id = ?`).bind(row.id).run()
	await syncLibrary(c, row.library_id)
	return c.json({ ok: true, editions: await editionsFor(c, row.library_id) })
})

// Når et format eller hele filmen fjernes fra biblioteket (legg-til.ts): ta formatet ut av utgavene, og slett utgaver
// som da står uten format. Feiler stille hvis tabellen ikke finnes ennå.
export async function removeEditionFormat(c: Ctx, libId: number, format: string | null) {
	try {
		if (!format) {
			await c.env.DB.prepare(`DELETE FROM library_editions WHERE library_id = ?`).bind(libId).run()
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
