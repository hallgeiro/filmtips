import { Hono } from 'hono'
import { fellesLabel } from '../felles/labelnavn'
import { myLib, viewLib } from '../felles/bibliotek'
import type { Bindings, Ctx } from '../felles/typer'
import { addToLibrary, FORMATS } from './legg-til'
import { editionsFor, syncLibrary } from './utgaver'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Kjøpeønsker (punkt 378, F-B i docs/sammenligning-med-samler.md) ----------
// Som Ønskeliste i Samler, men for utgaver: «Vil se» er å se, dette er å kjøpe (f.eks. Criterion i 4K). Én rad per ønsket
// utgave i `buy_wishes`. Alle innloggede ser alle ønskelister (som bibliotekene); bare eieren endrer sine. «Kjøpt» legger
// filmen i biblioteket som en utgave med format, label og utgave fra ønsket, og sletter ønsket.

export type Wish = {
	id: number
	owner: string
	media_type: 'movie' | 'tv'
	tmdb_id: number
	title: string
	year: number
	poster_path: string | null
	format: string
	label: string | null
	edition: string | null
	priority: number
	max_price: number | null
	store: string | null
	note: string | null
	added_at: string
}

const COLS = 'id, owner, media_type, tmdb_id, title, year, poster_path, format, label, edition, priority, max_price, store, note, added_at'
const MAX_WISHES = 1000 // per bruker

// Feltene som kan endres, ryddet. `null` = ugyldig format.
function cleanWish(b: any) {
	const format = String(b?.format ?? '').trim()
	if (!FORMATS.includes(format)) return null
	const txt = (k: string, max: number) => String(b?.[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, max) || null
	const pr = Math.trunc(Number(b?.priority))
	const price = Math.round(Number(String(b?.max_price ?? '').replace(/[^\d.,]/g, '').replace(',', '.')))
	return {
		format,
		label: fellesLabel(txt('label', 100)),
		edition: txt('edition', 150),
		priority: pr >= 1 && pr <= 3 ? pr : 2,
		max_price: price > 0 && price < 1_000_000 ? price : null,
		store: txt('store', 300),
		note: txt('note', 1000),
	}
}

const idOf = (v: string) => Math.trunc(Number(v)) || 0
const wishRow = (c: Ctx, id: number) => c.env.DB.prepare(`SELECT ${COLS} FROM buy_wishes WHERE id = ?`).bind(id).first<Wish>()

// Ønsket finnes og er ditt, ellers et feilsvar
async function ownWish(c: Ctx, id: number): Promise<{ wish: Wish; owner: string } | Response> {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre kjøpeønskene dine' }, 403)
	const wish = id > 0 ? await wishRow(c, id) : null
	if (!wish) return c.json({ error: 'Fant ikke kjøpeønsket' }, 404)
	if (wish.owner !== owner) return c.json({ error: 'Du kan bare endre dine egne kjøpeønsker' }, 403)
	return { wish, owner }
}

// Ønskelisten til et bibliotek, høyest prioritet først. ?tmdb_id=&media_type= gir bare den filmen.
app.get('/api/library/buy', async (c) => {
	const owner = await viewLib(c) // ?owner=, ellers biblioteket som er valgt i menyen, ellers ditt eget
	const tmdbId = Math.trunc(Number(c.req.query('tmdb_id'))) || 0
	const mt = c.req.query('media_type') === 'tv' ? 'tv' : 'movie'
	const { results } = await (tmdbId > 0
		? c.env.DB.prepare(`SELECT ${COLS} FROM buy_wishes WHERE owner = ? AND tmdb_id = ? AND media_type = ? ORDER BY priority, id`).bind(owner, tmdbId, mt)
		: c.env.DB.prepare(`SELECT ${COLS} FROM buy_wishes WHERE owner = ? ORDER BY priority, title COLLATE NOCASE, year, id`).bind(owner)
	).all<Wish>()
	return c.json({ wishes: results, owner, mine: owner === (await myLib(c)), formats: FORMATS })
})

// Nytt kjøpeønske
app.post('/api/library/buy', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å lage kjøpeønsker' }, 403)
	const b = await c.req.json().catch(() => null)
	const w = cleanWish(b)
	if (!w) return c.json({ error: 'Velg et format' }, 400)
	const tmdbId = Math.trunc(Number(b?.tmdb_id))
	const mt = b?.media_type === 'tv' ? 'tv' : 'movie'
	const title = String(b?.title ?? '').trim().slice(0, 200)
	if (!(tmdbId > 0) || !title) return c.json({ error: 'Ugyldig tittel' }, 400)
	const year = Math.trunc(Number(b?.year)) || 0
	const poster = /^\/[\w.-]+$/.test(String(b?.poster_path ?? '')) ? String(b.poster_path) : null
	const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM buy_wishes WHERE owner = ?`).bind(owner).first<number>('n')
	if ((n ?? 0) >= MAX_WISHES) return c.json({ error: `Maks ${MAX_WISHES} kjøpeønsker` }, 400)
	const r = await c.env.DB.prepare(
		`INSERT INTO buy_wishes (owner, media_type, tmdb_id, title, year, poster_path, format, label, edition, priority, max_price, store, note)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(owner, mt, tmdbId, title, year, poster, w.format, w.label, w.edition, w.priority, w.max_price, w.store, w.note)
		.run()
	return c.json({ ok: true, wish: await wishRow(c, Number(r.meta.last_row_id)) })
})

// Endre et kjøpeønske
app.put('/api/library/buy/:id', async (c) => {
	const own = await ownWish(c, idOf(c.req.param('id')))
	if (own instanceof Response) return own
	const w = cleanWish(await c.req.json().catch(() => null))
	if (!w) return c.json({ error: 'Velg et format' }, 400)
	await c.env.DB.prepare(`UPDATE buy_wishes SET format = ?, label = ?, edition = ?, priority = ?, max_price = ?, store = ?, note = ? WHERE id = ?`)
		.bind(w.format, w.label, w.edition, w.priority, w.max_price, w.store, w.note, own.wish.id)
		.run()
	return c.json({ ok: true, wish: await wishRow(c, own.wish.id) })
})

// Slette et kjøpeønske
app.delete('/api/library/buy/:id', async (c) => {
	const own = await ownWish(c, idOf(c.req.param('id')))
	if (own instanceof Response) return own
	await c.env.DB.prepare(`DELETE FROM buy_wishes WHERE id = ?`).bind(own.wish.id).run()
	return c.json({ ok: true })
})

// Kjøpt: filmen legges i biblioteket ditt (eller får formatet), som en utgave med label og utgave fra ønsket. Har filmen
// allerede det formatet, blir kjøpet en ny utgave ved siden av den gamle. Ønsket slettes.
app.post('/api/library/buy/:id/bought', async (c) => {
	const own = await ownWish(c, idOf(c.req.param('id')))
	if (own instanceof Response) return own
	const w = own.wish
	const before = await c.env.DB.prepare(`SELECT id, formats FROM library WHERE tmdb_id = ? AND media_type = ? AND owner = ? LIMIT 1`)
		.bind(w.tmdb_id, w.media_type, own.owner)
		.first<{ id: number; formats: string }>()
	const hadFormat = !!before && before.formats.split('|').includes(w.format)
	if (before) await editionsFor(c, before.id) // gamle formater blir utgaver først, så kjøpet ikke slås sammen med dem
	const r = await addToLibrary(c, own.owner, w.tmdb_id, w.media_type, [w.format], '', { title: w.title, year: w.year, poster_path: w.poster_path })
	if ('error' in r) return c.json({ error: r.error }, r.status)
	// editionsFor gjør nye formater i raden til utgaver; den nye utgaven uten label får feltene fra ønsket
	const eds = await editionsFor(c, r.id)
	const fresh = hadFormat ? null : eds.find((e) => e.library_id === r.id && e.format === w.format && !e.label && !e.edition)
	if (fresh) {
		await c.env.DB.prepare(`UPDATE library_editions SET label = ?, edition = ?, added_date = date('now') WHERE id = ?`).bind(w.label, w.edition, fresh.id).run()
	} else {
		await c.env.DB.prepare(`INSERT INTO library_editions (library_id, format, label, edition, added_date) VALUES (?, ?, ?, ?, date('now'))`)
			.bind(r.id, w.format, w.label, w.edition)
			.run()
	}
	await syncLibrary(c, r.id)
	await c.env.DB.prepare(`DELETE FROM buy_wishes WHERE id = ?`).bind(w.id).run()
	return c.json({ ok: true, library_id: r.id, title: r.title, existed: r.existed })
})

export default app
