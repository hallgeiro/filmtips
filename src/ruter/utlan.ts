import { Hono } from 'hono'
import { myLib } from '../felles/bibliotek'
import type { Bindings, Ctx } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Utlån (punkt 420, samme løsning som i Samler) ----------
// «Lånt ut til …» med dato på en film i ditt eget bibliotek, eventuelt én bestemt utgave. Én rad per utlån i `loans`;
// returned_on er NULL så lenge filmen er ute, så historikken blir stående. Bare eieren ser og endrer sine utlån
// (andre ser ikke hvem du har lånt ut til). Listen «Utlånt» i Bibliotek viser det som er ute, eldste først.

export type Loan = {
	id: number
	owner: string
	library_id: number
	edition_id: number | null
	borrower: string
	lent_on: string
	due_on: string | null
	returned_on: string | null
	note: string | null
	created_at: string
}

const COLS = 'l.id, l.owner, l.library_id, l.edition_id, l.borrower, l.lent_on, l.due_on, l.returned_on, l.note, l.created_at'
// Filmen og utgaven ved siden av utlånet, så listen kan vises uten flere oppslag
const JOIN_COLS = `${COLS}, b.title, b.year, b.poster_path, b.tmdb_id, b.media_type, e.format AS edition_format, e.label AS edition_label, e.edition AS edition_name`
const FROM = 'FROM loans l JOIN library b ON b.id = l.library_id LEFT JOIN library_editions e ON e.id = l.edition_id'
const MAX_LOANS = 5000 // per bruker, med historikk

const DATO = /^\d{4}-\d{2}-\d{2}$/
const idag = () => new Date().toISOString().slice(0, 10)
const dato = (v: unknown): string | null => {
	const s = String(v ?? '').trim()
	return DATO.test(s) && !Number.isNaN(Date.parse(s)) ? s : null
}
const txt = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max) || null
const idOf = (v: unknown) => Math.trunc(Number(v)) || 0

// Feltene som kan endres, ryddet. `error` = noe mangler eller er feil.
function cleanLoan(b: any): { borrower: string; lent_on: string; due_on: string | null; note: string | null } | { error: string } {
	const borrower = txt(b?.borrower, 100)
	if (!borrower) return { error: 'Skriv hvem du låner ut til' }
	const lent_on = b?.lent_on ? dato(b.lent_on) : idag()
	if (!lent_on) return { error: 'Ugyldig dato for utlånet' }
	const due_on = b?.due_on ? dato(b.due_on) : null
	if (b?.due_on && !due_on) return { error: 'Ugyldig dato for «tilbake innen»' }
	if (due_on && due_on < lent_on) return { error: '«Tilbake innen» kan ikke være før utlånet' }
	return { borrower, lent_on, due_on, note: txt(b?.note, 500) }
}

const loanRow = (c: Ctx, id: number) => c.env.DB.prepare(`SELECT ${JOIN_COLS} ${FROM} WHERE l.id = ?`).bind(id).first<Loan>()

// Utlånet finnes og er ditt, ellers et feilsvar
async function ownLoan(c: Ctx, id: number): Promise<{ loan: Loan; owner: string } | Response> {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre utlånene dine' }, 403)
	const loan = id > 0 ? await loanRow(c, id) : null
	if (!loan || loan.owner !== owner) return c.json({ error: 'Fant ikke utlånet' }, 404)
	return { loan, owner }
}

// Dine utlån. Uten noe: det som er ute nå, eldste først. ?library_id= gir alle utlån av den filmen (også tilbakelevert),
// utgavene den har og navnene du har lånt ut til før (forslag i skjemaet). ?all=1 tar med de tilbakeleverte.
app.get('/api/library/loans', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å se utlånene dine' }, 403)
	const libId = idOf(c.req.query('library_id'))
	if (libId > 0) {
		const film = await c.env.DB.prepare(`SELECT id FROM library WHERE id = ? AND owner = ?`).bind(libId, owner).first()
		if (!film) return c.json({ error: 'Fant ikke filmen i biblioteket ditt' }, 404)
		const [loans, editions, names] = await c.env.DB.batch([
			c.env.DB.prepare(`SELECT ${JOIN_COLS} ${FROM} WHERE l.library_id = ? AND l.owner = ? ORDER BY (l.returned_on IS NOT NULL), l.lent_on DESC, l.id DESC`).bind(libId, owner),
			c.env.DB.prepare(`SELECT id, format, label, edition FROM library_editions WHERE library_id = ? ORDER BY id`).bind(libId),
			c.env.DB.prepare(`SELECT borrower FROM loans WHERE owner = ? GROUP BY borrower COLLATE NOCASE ORDER BY MAX(lent_on) DESC LIMIT 30`).bind(owner),
		])
		return c.json({ loans: loans.results, editions: editions.results, borrowers: (names.results as { borrower: string }[]).map((r) => r.borrower) })
	}
	const all = c.req.query('all') === '1'
	const { results } = await c.env.DB.prepare(
		`SELECT ${JOIN_COLS} ${FROM} WHERE l.owner = ?${all ? '' : ' AND l.returned_on IS NULL'} ORDER BY (l.returned_on IS NOT NULL), l.lent_on, l.id`,
	)
		.bind(owner)
		.all<Loan>()
	return c.json({ loans: results, today: idag() })
})

// Nytt utlån. Samme film (eller utgave) kan ikke være lånt ut to ganger samtidig.
app.post('/api/library/loans', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å låne ut' }, 403)
	const b = await c.req.json().catch(() => null)
	const libId = idOf(b?.library_id)
	const film = libId > 0 ? await c.env.DB.prepare(`SELECT id FROM library WHERE id = ? AND owner = ?`).bind(libId, owner).first() : null
	if (!film) return c.json({ error: 'Fant ikke filmen i biblioteket ditt' }, 404)
	const editionId = idOf(b?.edition_id) || null
	if (editionId && !(await c.env.DB.prepare(`SELECT id FROM library_editions WHERE id = ? AND library_id = ?`).bind(editionId, libId).first()))
		return c.json({ error: 'Fant ikke utgaven' }, 400)
	const l = cleanLoan(b)
	if ('error' in l) return c.json({ error: l.error }, 400)
	const out = await c.env.DB.prepare(
		`SELECT borrower FROM loans WHERE library_id = ? AND returned_on IS NULL AND (edition_id IS NULL OR ? IS NULL OR edition_id = ?) LIMIT 1`,
	)
		.bind(libId, editionId, editionId)
		.first<{ borrower: string }>()
	if (out) return c.json({ error: `Allerede lånt ut til ${out.borrower}` }, 409)
	const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM loans WHERE owner = ?`).bind(owner).first<number>('n')
	if ((n ?? 0) >= MAX_LOANS) return c.json({ error: `Maks ${MAX_LOANS} utlån` }, 400)
	const r = await c.env.DB.prepare(`INSERT INTO loans (owner, library_id, edition_id, borrower, lent_on, due_on, note) VALUES (?, ?, ?, ?, ?, ?, ?)`)
		.bind(owner, libId, editionId, l.borrower, l.lent_on, l.due_on, l.note)
		.run()
	return c.json({ ok: true, loan: await loanRow(c, Number(r.meta.last_row_id)) })
})

// Endre hvem, datoene eller merknaden
app.put('/api/library/loans/:id', async (c) => {
	const own = await ownLoan(c, idOf(c.req.param('id')))
	if (own instanceof Response) return own
	const l = cleanLoan(await c.req.json().catch(() => null))
	if ('error' in l) return c.json({ error: l.error }, 400)
	await c.env.DB.prepare(`UPDATE loans SET borrower = ?, lent_on = ?, due_on = ?, note = ? WHERE id = ?`).bind(l.borrower, l.lent_on, l.due_on, l.note, own.loan.id).run()
	return c.json({ ok: true, loan: await loanRow(c, own.loan.id) })
})

// Kommet tilbake (i dag, eller datoen som sendes). { undo: true } gjør filmen utlånt igjen.
app.post('/api/library/loans/:id/returned', async (c) => {
	const own = await ownLoan(c, idOf(c.req.param('id')))
	if (own instanceof Response) return own
	const b = await c.req.json().catch(() => null)
	const på = b?.undo ? null : (b?.returned_on ? dato(b.returned_on) : idag())
	if (!b?.undo && !på) return c.json({ error: 'Ugyldig dato' }, 400)
	await c.env.DB.prepare(`UPDATE loans SET returned_on = ? WHERE id = ?`).bind(på, own.loan.id).run()
	return c.json({ ok: true, loan: await loanRow(c, own.loan.id) })
})

// Slette et utlån (f.eks. registrert ved en feil)
app.delete('/api/library/loans/:id', async (c) => {
	const own = await ownLoan(c, idOf(c.req.param('id')))
	if (own instanceof Response) return own
	await c.env.DB.prepare(`DELETE FROM loans WHERE id = ?`).bind(own.loan.id).run()
	return c.json({ ok: true })
})

export default app
