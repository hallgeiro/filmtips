import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { canEditItems, getList, insertListItems, listFields, MAX_LIST_ITEMS, touchList } from '../felles/lister'
import { matchTitle } from '../felles/matching'
import { unwantStmt, yearOf } from '../felles/sett'
import { actAs } from '../felles/tilgang'
import { POSTER_RE, shownTitle, tmdb } from '../felles/tmdb'
import type { Ctx } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

// Letterboxd-import av én liste (lists/<navn>.csv fra Letterboxd-eksporten). Appen leser CSV-filen i nettleseren,
// finner filmene her i bolker på 8 (samme treff-logikk som CLZ-importen), og lagrer så hele listen med ett kall.
app.post('/api/import/letterboxd/match', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	const items = Array.isArray(b?.items) ? (b.items as any[]).slice(0, 8) : null
	if (!items) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const results = await Promise.all(
		items.map(async (it) => {
			const name = String(it?.name ?? '').trim().slice(0, 200)
			const year = Math.trunc(Number(it?.year)) || 0
			if (!name) return { match: 'none' }
			const m = await matchTitle(c, name, year, false, true)
			return m.tmdb_id ? { tmdb_id: m.tmdb_id, media_type: m.media_type, title: m.tmdb_title || name, year: year ? String(year) : null, poster_path: m.poster_path, match: m.match } : { match: 'none' }
		}),
	)
	return c.json({ results })
})

// IMDb-import (punkt 234): lister, watchlist og ratings eksportert som CSV fra IMDb. Hver rad har IMDb-koden (Const, tt…),
// som slås opp direkte i TMDB (/find). Uten treff der brukes tittel + år som for Letterboxd. Samme svar som /letterboxd/match,
// så appen lagrer med de samme kallene (liste, «Vil se», sett med karakter). Episoder slås ikke opp på serien (havner i «Å rette»).
app.post('/api/import/imdb/match', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	const items = Array.isArray(b?.items) ? (b.items as any[]).slice(0, 8) : null
	if (!items) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const results = await Promise.all(
		items.map(async (it) => {
			const name = String(it?.name ?? '').trim().slice(0, 200)
			const year = Math.trunc(Number(it?.year)) || 0
			const imdb = /^tt\d{6,10}$/i.test(String(it?.imdb ?? '')) ? String(it.imdb).toLowerCase() : ''
			const tv = it?.tv === true
			if (imdb) {
				const f = await tmdb(c, `/find/${imdb}`, { external_source: 'imdb_id', language: 'en-US' }, 86400).catch(() => null)
				const movie = f?.movie_results?.[0]
				const show = f?.tv_results?.[0]
				const pick = tv ? (show ? { r: show, t: 'tv' as const } : movie ? { r: movie, t: 'movie' as const } : null) : movie ? { r: movie, t: 'movie' as const } : show ? { r: show, t: 'tv' as const } : null
				if (pick) {
					const tmdbYear = String((pick.t === 'tv' ? pick.r.first_air_date : pick.r.release_date) ?? '').slice(0, 4)
					return {
						tmdb_id: pick.r.id,
						media_type: pick.t,
						title: shownTitle(pick.r, pick.t) || name,
						year: year ? String(year) : tmdbYear || null,
						poster_path: pick.r.poster_path ?? null,
						match: 'exact',
					}
				}
			}
			if (!name || it?.episode === true) return { match: 'none' }
			const m = await matchTitle(c, name, year, false, !tv)
			return m.tmdb_id ? { tmdb_id: m.tmdb_id, media_type: m.media_type, title: m.tmdb_title || name, year: year ? String(year) : null, poster_path: m.poster_path, match: imdb ? 'fuzzy' : m.match } : { match: 'none' }
		}),
	)
	return c.json({ results })
})

// Letterboxd: sett, karakterer og dagbok (watched.csv, ratings.csv, diary.csv), opptil 25 filmer per kall.
// Filmen merkes som sett (dato fra Letterboxd), karakter (1–10) legges inn bare hvis personen ikke har gitt karakter fra før,
// og hver dagbokdato blir en visning, men ikke hvis samme dato finnes fra før. Alt i én batch.
app.post('/api/import/letterboxd/seen', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const DAY = /^\d{4}-\d{2}-\d{2}$/
	const okDay = (d: unknown) => typeof d === 'string' && DAY.test(d) && !Number.isNaN(Date.parse(d)) && Number(d.slice(0, 4)) >= 1900
	const stmts: D1PreparedStatement[] = []
	const kinds: ('seen' | 'unwant' | 'rating' | 'viewing')[] = []
	for (const it of (Array.isArray(b.items) ? (b.items as any[]) : []).slice(0, 25)) {
		const tmdb_id = Number(it?.tmdb_id)
		const media_type = it?.media_type === 'tv' ? 'tv' : 'movie'
		const title = String(it?.title ?? '').trim().slice(0, 200)
		if (!Number.isInteger(tmdb_id) || tmdb_id <= 0 || !title) continue
		const poster_path = typeof it?.poster_path === 'string' && POSTER_RE.test(it.poster_path) ? it.poster_path : null
		const dates = [...new Set((Array.isArray(it?.dates) ? (it.dates as unknown[]) : []).filter(okDay) as string[])].slice(0, 50)
		const first = okDay(it?.seen_at) ? (it.seen_at as string) : dates.slice().sort()[0]
		// Fjern fra «Vil se» hvis filmen ikke var sett før, eller en visning i dagboken er fra etter at den kom på listen
		stmts.push(unwantStmt(c, tmdb_id, media_type, who.user, dates.slice().sort().pop() ?? null))
		kinds.push('unwant')
		stmts.push(
			c.env.DB.prepare(
				`INSERT OR IGNORE INTO seen_films (tmdb_id, media_type, title, year, poster_path, username, seen_at) VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
			).bind(tmdb_id, media_type, title, yearOf(it?.year), poster_path, who.user, first ? `${first} 12:00:00` : null),
		)
		kinds.push('seen')
		const rating = Math.trunc(Number(it?.rating))
		if (rating >= 1 && rating <= 10) {
			stmts.push(
				c.env.DB.prepare(`INSERT OR IGNORE INTO ratings (tmdb_id, media_type, title, poster_path, username, rating) VALUES (?, ?, ?, ?, ?, ?)`).bind(
					tmdb_id,
					media_type,
					title,
					poster_path,
					who.user,
					rating,
				),
			)
			kinds.push('rating')
		}
		for (const d of dates) {
			stmts.push(
				c.env.DB.prepare(
					`INSERT INTO viewings (tmdb_id, media_type, username, how, seen_on) SELECT ?, ?, ?, NULL, ?
					 WHERE NOT EXISTS (SELECT 1 FROM viewings WHERE tmdb_id = ? AND media_type = ? AND username = ? AND seen_on = ?)`,
				).bind(tmdb_id, media_type, who.user, d, tmdb_id, media_type, who.user, d),
			)
			kinds.push('viewing')
		}
	}
	if (!stmts.length) return c.json({ error: 'Ingen filmer å lagre' }, 400)
	const out = await c.env.DB.batch(stmts)
	const n = { seen: 0, unwant: 0, rating: 0, viewing: 0 }
	out.forEach((r, i) => (n[kinds[i]] += r.meta.changes ?? 0))
	return c.json({ ok: true, new_seen: n.seen, new_ratings: n.rating, new_viewings: n.viewing })
})

// Letterboxd watchlist.csv → «Vil se», opptil 50 filmer per kall. Filmer som står på listen fra før, hoppes over (sette filmer tas med).
app.post('/api/import/letterboxd/watchlist', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const stmts: D1PreparedStatement[] = []
	for (const it of (Array.isArray(b.items) ? (b.items as any[]) : []).slice(0, 50)) {
		const tmdb_id = Number(it?.tmdb_id)
		const media_type = it?.media_type === 'tv' ? 'tv' : 'movie'
		const title = String(it?.title ?? '').trim().slice(0, 200)
		if (!Number.isInteger(tmdb_id) || tmdb_id <= 0 || !title) continue
		const poster_path = typeof it?.poster_path === 'string' && POSTER_RE.test(it.poster_path) ? it.poster_path : null
		const added = typeof it?.added === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(it.added) ? `${it.added} 12:00:00` : null
		stmts.push(
			c.env.DB.prepare(
				`INSERT OR IGNORE INTO watchlist (tmdb_id, media_type, title, year, poster_path, username, added_at)
				 VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
			).bind(tmdb_id, media_type, title, yearOf(it?.year), poster_path, who.user, added),
		)
	}
	if (!stmts.length) return c.json({ error: 'Ingen filmer å lagre' }, 400)
	const out = await c.env.DB.batch(stmts)
	return c.json({ ok: true, added: out.reduce((a, r) => a + (r.meta.changes ?? 0), 0), sent: stmts.length })
})

// ---------- «Å rette»: filmer som ikke ble funnet ved import (tabell `import_fix`) ----------
// kind: 'list' (list_id + position: plassen den skal inn på), 'seen' (rating, dates, seen_at) eller 'want' (added).
// Når personen velger riktig film, gjøres det importen skulle gjort, og raden slettes. Hver person ser bare sine egne.
export type FixRow = { id: number; username: string; kind: string; name: string; year: number; list_id: number; position: number | null; rating: number | null; dates: string | null; seen_at: string | null; added: string | null; source: string | null }
export const FIX_KINDS = ['list', 'seen', 'want']
export async function fixUser(c: Ctx, name: unknown) {
	return actAs(c, name)
}

app.post('/api/import/fix', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await fixUser(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const kind = String(b.kind ?? '')
	if (!FIX_KINDS.includes(kind)) return c.json({ error: 'Ugyldig type' }, 400)
	const listId = kind === 'list' ? Math.trunc(Number(b.list_id)) || 0 : 0
	if (kind === 'list') {
		const list = listId ? await getList(c, listId) : null
		if (!list || !(await canEditItems(c, list))) return c.json({ error: 'Listen finnes ikke' }, 404)
	}
	const DAY = /^\d{4}-\d{2}-\d{2}$/
	const day = (d: unknown) => (typeof d === 'string' && DAY.test(d) ? d : null)
	const stmts = (Array.isArray(b.items) ? (b.items as any[]) : []).slice(0, 200).flatMap((it) => {
		const name = String(it?.name ?? '').trim().slice(0, 200)
		if (!name) return []
		const rating = Math.trunc(Number(it?.rating))
		const dates = (Array.isArray(it?.dates) ? (it.dates as unknown[]) : []).map(day).filter(Boolean).slice(0, 50)
		return [
			c.env.DB.prepare(
				`INSERT OR IGNORE INTO import_fix (username, kind, name, year, list_id, position, rating, dates, seen_at, added, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			).bind(
				who.user,
				kind,
				name,
				Math.trunc(Number(it?.year)) || 0,
				listId,
				kind === 'list' ? Math.max(1, Math.trunc(Number(it?.position)) || 1) : null,
				rating >= 1 && rating <= 10 ? rating : null,
				dates.length ? JSON.stringify(dates) : null,
				day(it?.seen_at),
				day(it?.added),
				String(it?.source ?? b.source ?? '').slice(0, 120) || null,
			),
		]
	})
	if (!stmts.length) return c.json({ ok: true, added: 0 })
	const out = await c.env.DB.batch(stmts)
	return c.json({ ok: true, added: out.reduce((a, r) => a + (r.meta.changes ?? 0), 0) })
})

app.get('/api/import/fix', async (c) => {
	const who = await fixUser(c, c.req.query('username'))
	if ('error' in who) return c.json({ error: who.error }, who.status)
	if (c.req.query('summary') === '1') {
		const r = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM import_fix WHERE username = ?`).bind(who.user).first<{ n: number }>()
		return c.json({ count: r?.n ?? 0 })
	}
	const { results } = await c.env.DB.prepare(
		`SELECT f.*, l.title AS list_title FROM import_fix f LEFT JOIN film_lists l ON l.id = f.list_id
		 WHERE f.username = ? ORDER BY f.kind, f.list_id, f.position, f.id LIMIT 5000`,
	)
		.bind(who.user)
		.all<FixRow & { list_title: string | null }>()
	return c.json({ results })
})

export async function ownFix(c: Ctx, id: number, username: unknown) {
	const who = await fixUser(c, username)
	if ('error' in who) return who
	const row = await c.env.DB.prepare(`SELECT * FROM import_fix WHERE id = ? AND username = ?`).bind(id, who.user).first<FixRow>()
	if (!row) return { error: 'Finnes ikke lenger', status: 404 as const }
	return { row }
}

app.delete('/api/import/fix/:id', async (c) => {
	const r = await ownFix(c, Number(c.req.param('id')), c.req.query('username'))
	if ('error' in r) return c.json({ error: r.error }, r.status)
	await c.env.DB.prepare(`DELETE FROM import_fix WHERE id = ?`).bind(r.row.id).run()
	return c.json({ ok: true })
})

// Riktig film valgt: gjør det importen skulle gjort (liste på riktig plass, sett med karakter og datoer, eller «Vil se»)
app.post('/api/import/fix/:id/resolve', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const r = await ownFix(c, Number(c.req.param('id')), b.username)
	if ('error' in r) return c.json({ error: r.error }, r.status)
	const f = r.row
	const tmdb_id = Number(b.tmdb_id)
	const media_type = b.media_type === 'tv' ? 'tv' : 'movie'
	const title = String(b.title ?? '').trim().slice(0, 200)
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0 || !title) return c.json({ error: 'Ugyldig film' }, 400)
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	// Året fra importen beholdes når TMDB har et litt annet år (som i importvinduet)
	const tmdbYear = Number(yearOf(b.year)) || 0
	const year = f.year && (!tmdbYear || Math.abs(tmdbYear - f.year) <= 3) ? String(f.year) : yearOf(b.year)
	const del = c.env.DB.prepare(`DELETE FROM import_fix WHERE id = ?`).bind(f.id)
	const u = f.username
	if (f.kind === 'want') {
		await c.env.DB.batch([
			c.env.DB.prepare(
				`INSERT OR IGNORE INTO watchlist (tmdb_id, media_type, title, year, poster_path, username, added_at) VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
			).bind(tmdb_id, media_type, title, year, poster_path, u, f.added ? `${f.added} 12:00:00` : null),
			del,
		])
		return c.json({ ok: true })
	}
	if (f.kind === 'seen') {
		const dates: string[] = f.dates ? JSON.parse(f.dates) : []
		const first = f.seen_at ?? dates.slice().sort()[0] ?? null
		const stmts = [
			unwantStmt(c, tmdb_id, media_type, u, dates.slice().sort().pop() ?? null),
			c.env.DB.prepare(
				`INSERT OR IGNORE INTO seen_films (tmdb_id, media_type, title, year, poster_path, username, seen_at) VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
			).bind(tmdb_id, media_type, title, year, poster_path, u, first ? `${first} 12:00:00` : null),
			...(f.rating
				? [c.env.DB.prepare(`INSERT OR IGNORE INTO ratings (tmdb_id, media_type, title, poster_path, username, rating) VALUES (?, ?, ?, ?, ?, ?)`).bind(tmdb_id, media_type, title, poster_path, u, f.rating)]
				: []),
			...dates.map((d) =>
				c.env.DB.prepare(
					`INSERT INTO viewings (tmdb_id, media_type, username, how, seen_on) SELECT ?, ?, ?, NULL, ?
					 WHERE NOT EXISTS (SELECT 1 FROM viewings WHERE tmdb_id = ? AND media_type = ? AND username = ? AND seen_on = ?)`,
				).bind(tmdb_id, media_type, u, d, tmdb_id, media_type, u, d),
			),
			del,
		]
		await c.env.DB.batch(stmts)
		return c.json({ ok: true })
	}
	// Liste: sett inn på plassen den hadde, flytt resten ned. Andre filmer som venter på samme liste, flyttes like mye,
	// slik at de også havner riktig uansett hvilken rekkefølge de rettes i (lik plass: lavest id først).
	const list = await getList(c, f.list_id)
	if (!list) {
		await del.run()
		return c.json({ error: 'Listen finnes ikke lenger; filmen er fjernet fra «Å rette»' }, 404)
	}
	if (!(await canEditItems(c, list))) return c.json({ error: 'Du kan ikke endre denne listen' }, 403)
	const exists = await c.env.DB.prepare(`SELECT 1 AS x FROM film_list_items WHERE list_id = ? AND tmdb_id = ? AND media_type = ?`).bind(f.list_id, tmdb_id, media_type).first()
	if (exists) {
		await del.run()
		return c.json({ ok: true, note: 'Filmen sto alt i listen' })
	}
	const count = await c.env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS maxpos FROM film_list_items WHERE list_id = ?`).bind(f.list_id).first<{ n: number; maxpos: number }>()
	if ((count?.n ?? 0) >= MAX_LIST_ITEMS) return c.json({ error: `Listen er full (maks ${MAX_LIST_ITEMS} filmer)` }, 400)
	const p = Math.min(f.position ?? (count?.maxpos ?? 0) + 1, (count?.maxpos ?? 0) + 1)
	await c.env.DB.batch([
		c.env.DB.prepare(`UPDATE film_list_items SET position = position + 1 WHERE list_id = ? AND position >= ?`).bind(f.list_id, p),
		c.env.DB.prepare(`INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, year, poster_path, position) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
			f.list_id,
			tmdb_id,
			media_type,
			title,
			year,
			poster_path,
			p,
		),
		c.env.DB.prepare(`UPDATE import_fix SET position = position + 1 WHERE kind = 'list' AND list_id = ? AND id <> ? AND (position > ? OR (position = ? AND id > ?))`).bind(
			f.list_id,
			f.id,
			p,
			p,
			f.id,
		),
		del,
	])
	await touchList(c, f.list_id)
	return c.json({ ok: true })
})

app.post('/api/lists/import', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const f = listFields(b)
	if (typeof f === 'string') return c.json({ error: f }, 400)
	const seen = new Set<string>()
	const items: { tmdb_id: number; media_type: 'movie' | 'tv'; title: string; year: string | null; poster_path: string | null }[] = []
	for (const it of Array.isArray(b.items) ? (b.items as any[]) : []) {
		const tmdb_id = Number(it?.tmdb_id)
		const media_type = it?.media_type === 'tv' ? 'tv' : 'movie'
		const title = String(it?.title ?? '').trim().slice(0, 200)
		if (!Number.isInteger(tmdb_id) || tmdb_id <= 0 || !title || seen.has(`${media_type}:${tmdb_id}`)) continue
		seen.add(`${media_type}:${tmdb_id}`)
		items.push({
			tmdb_id,
			media_type,
			title,
			year: String(it?.year ?? '').trim().slice(0, 4) || null,
			poster_path: typeof it?.poster_path === 'string' && POSTER_RE.test(it.poster_path) ? it.poster_path : null,
		})
		if (items.length >= MAX_LIST_ITEMS) break
	}
	if (!items.length) return c.json({ error: 'Ingen filmer å lagre' }, 400)
	const res = await c.env.DB.prepare(`INSERT INTO film_lists (username, title, description, ranked) VALUES (?, ?, ?, ?)`)
		.bind(who.user, f.title, f.description, f.ranked)
		.run()
	const listId = res.meta.last_row_id
	await insertListItems(c.env.DB, listId, items)
	return c.json({ ok: true, id: listId, count: items.length }, 201)
})


export default app
