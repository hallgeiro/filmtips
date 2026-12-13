import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { ownedFormats } from '../felles/bibliotek'
import { fillDirectors, filmInfoCols, filmInfoJoin } from '../felles/filminfo'
import { markSeen, SEEN_HOW, validRating, yearOf } from '../felles/sett'
import { actAs, getIdentity, getUsers, isAdmin } from '../felles/tilgang'
import { POSTER_RE } from '../felles/tmdb'
import type { Ctx } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

app.get('/api/ratings', async (c) => {
	const tmdbId = Number(c.req.query('tmdb_id'))
	const mediaType = c.req.query('media_type') === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdbId) || tmdbId <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	const { results } = await c.env.DB.prepare(`SELECT username, rating FROM ratings WHERE tmdb_id = ? AND media_type = ? ORDER BY updated_at DESC, id DESC`)
		.bind(tmdbId, mediaType)
		.all<{ username: string; rating: number }>()
	const count = results.length
	const avg = count ? Math.round((results.reduce((a, r) => a + r.rating, 0) / count) * 10) / 10 : null
	// Hvem har sett filmen (avkrysset «sett» eller gitt karakter)
	const { results: seenRows } = await c.env.DB.prepare(`SELECT username FROM seen_films WHERE tmdb_id = ? AND media_type = ?`)
		.bind(tmdbId, mediaType)
		.all<{ username: string }>()
	const { results: viewings } = await c.env.DB.prepare(
		`SELECT id, username, how, seen_on FROM viewings WHERE tmdb_id = ? AND media_type = ? ORDER BY COALESCE(seen_on, '') DESC, id DESC`,
	)
		.bind(tmdbId, mediaType)
		.all<{ id: number; username: string; how: string | null; seen_on: string | null }>()
	const seen = [...new Set([...seenRows.map((r) => r.username), ...results.map((r) => r.username)])]
	const { results: wantRows } = await c.env.DB.prepare(`SELECT username FROM watchlist WHERE tmdb_id = ? AND media_type = ?`)
		.bind(tmdbId, mediaType)
		.all<{ username: string }>()
	return c.json({ results, count, avg, seen, viewings, want: wantRows.map((r) => r.username) })
})

// Gi (eller fjern, med rating: null) din karakter på en film eller serie
app.post('/api/ratings', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const tmdb_id = Number(b.tmdb_id)
	const media_type = b.media_type === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)

	if (b.rating === null || b.rating === 0) {
		// Har du en anbefaling på filmen, hører karakteren til den. Slett anbefalingen først.
		if (media_type === 'movie') {
			const rec = await c.env.DB.prepare(`SELECT 1 AS ok FROM recommendations WHERE tmdb_id = ? AND username = ?`).bind(tmdb_id, who.user).first()
			if (rec) return c.json({ error: 'Du har en anbefaling på denne filmen. Endre karakteren der, eller slett anbefalingen først.' }, 400)
		}
		await c.env.DB.prepare(`DELETE FROM ratings WHERE tmdb_id = ? AND media_type = ? AND username = ?`).bind(tmdb_id, media_type, who.user).run()
		return c.json({ ok: true })
	}

	const rating = Number(b.rating)
	const title = String(b.title ?? '').trim()
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	if (!validRating(rating)) return c.json({ error: 'Karakter må være 1–10, i halve steg' }, 400)
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	await c.env.DB.prepare(
		`INSERT INTO ratings (tmdb_id, media_type, title, poster_path, username, rating) VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT (tmdb_id, media_type, username) DO UPDATE SET title = excluded.title, poster_path = excluded.poster_path, rating = excluded.rating, updated_at = datetime('now')`,
	)
		.bind(tmdb_id, media_type, title, poster_path, who.user, rating)
		.run()
	await markSeen(c, { tmdb_id, media_type, title, year: yearOf(b.year), poster_path, username: who.user })
	// Hold en eventuell anbefaling i samsvar med karakteren
	if (media_type === 'movie') {
		await c.env.DB.prepare(`UPDATE recommendations SET rating = ? WHERE tmdb_id = ? AND username = ?`).bind(rating, tmdb_id, who.user).run()
	}
	return c.json({ ok: true })
})

/* ---------- Sett film (uten karakter) og oversikt per bruker ---------- */

// Kryss av (seen: true) eller fjern (seen: false) «sett». Har du gitt karakter, må den fjernes først.
app.post('/api/seen', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const tmdb_id = Number(b.tmdb_id)
	const media_type = b.media_type === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)

	if (b.seen === false) {
		const rated = await c.env.DB.prepare(`SELECT 1 AS ok FROM ratings WHERE tmdb_id = ? AND media_type = ? AND username = ?`).bind(tmdb_id, media_type, who.user).first()
		if (rated) return c.json({ error: 'Du har gitt karakter på denne. Fjern karakteren først.' }, 400)
		await c.env.DB.prepare(`DELETE FROM seen_films WHERE tmdb_id = ? AND media_type = ? AND username = ?`).bind(tmdb_id, media_type, who.user).run()
		return c.json({ ok: true })
	}

	const title = String(b.title ?? '').trim()
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	await markSeen(c, { tmdb_id, media_type, title, year: yearOf(b.year), poster_path, username: who.user })
	return c.json({ ok: true })
})

// Visninger: en film kan sees flere ganger, hver med egen måte (how) og dato (seen_on). Å legge til en visning markerer filmen som sett.
export function viewingFields(b: { how?: unknown; seen_on?: unknown }): { how: string | null; seen_on: string | null } | string {
	const how = b.how ? String(b.how) : null
	if (how && !SEEN_HOW.includes(how)) return 'Ugyldig valg for hvordan filmen ble sett'
	const seen_on = b.seen_on ? String(b.seen_on) : null
	if (seen_on && (!/^\d{4}-\d{2}-\d{2}$/.test(seen_on) || Number.isNaN(Date.parse(seen_on)))) return 'Ugyldig dato'
	if (seen_on && (Number(seen_on.slice(0, 4)) < 1900 || Number(seen_on.slice(0, 4)) > new Date().getFullYear() + 1)) return 'Ugyldig år'
	return { how, seen_on }
}

app.post('/api/viewings', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const tmdb_id = Number(b.tmdb_id)
	const media_type = b.media_type === 'tv' ? 'tv' : 'movie'
	const title = String(b.title ?? '').trim()
	const poster_path = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	const f = viewingFields(b)
	if (typeof f === 'string') return c.json({ error: f }, 400)
	const count = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM viewings WHERE tmdb_id = ? AND media_type = ? AND username = ?`)
		.bind(tmdb_id, media_type, who.user)
		.first<{ n: number }>()
	if ((count?.n ?? 0) >= 50) return c.json({ error: 'For mange visninger på samme film (maks 50)' }, 400)
	// En ny visning fjerner filmen fra «Vil se», også om den var sett før (den er registrert etter at filmen kom på listen)
	await c.env.DB.prepare(`DELETE FROM watchlist WHERE tmdb_id = ? AND media_type = ? AND username = ?`).bind(tmdb_id, media_type, who.user).run()
	await markSeen(c, { tmdb_id, media_type, title, year: yearOf(b.year), poster_path, username: who.user })
	const res = await c.env.DB.prepare(`INSERT INTO viewings (tmdb_id, media_type, username, how, seen_on) VALUES (?, ?, ?, ?, ?)`)
		.bind(tmdb_id, media_type, who.user, f.how, f.seen_on)
		.run()
	return c.json({ ok: true, id: res.meta.last_row_id }, 201)
})

// Egne visninger kan endres og slettes av eier, alle av admin
export async function ownViewing(c: Ctx, id: number) {
	const row = await c.env.DB.prepare(`SELECT id, username FROM viewings WHERE id = ?`).bind(id).first<{ id: number; username: string }>()
	if (!row) return { error: 'Visningen finnes ikke', status: 404 as const }
	if (!(await isAdmin(c)) && (await getIdentity(c)) !== row.username) return { error: 'Bare eieren kan endre visningen', status: 403 as const }
	return { row }
}

app.patch('/api/viewings/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const own = await ownViewing(c, id)
	if ('error' in own) return c.json({ error: own.error }, own.status)
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const f = viewingFields(b)
	if (typeof f === 'string') return c.json({ error: f }, 400)
	await c.env.DB.prepare(`UPDATE viewings SET how = ?, seen_on = ? WHERE id = ?`).bind(f.how, f.seen_on, id).run()
	return c.json({ ok: true })
})

app.delete('/api/viewings/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const own = await ownViewing(c, id)
	if ('error' in own) return c.json({ error: own.error }, own.status)
	await c.env.DB.prepare(`DELETE FROM viewings WHERE id = ?`).bind(id).run()
	return c.json({ ok: true })
})

// Alle filmer en bruker har sett, med karakter hvis gitt. Åpent for alle innloggede.
app.get('/api/films/:username', async (c) => {
	const name = c.req.param('username')
	if (!getUsers(c.env).includes(name)) return c.json({ error: 'Ukjent navn' }, 400)
	// ?summary=1: bare tall og fire plakater (til «Sett»-kortet i Lister), uten å hente alle filmene
	if (c.req.query('summary') === '1') {
		const [sum, posters] = await Promise.all([
			c.env.DB.prepare(
				`SELECT COUNT(*) AS n, COUNT(r.rating) AS rated, ROUND(AVG(r.rating), 1) AS avg FROM seen_films s
				 LEFT JOIN ratings r ON r.tmdb_id = s.tmdb_id AND r.media_type = s.media_type AND r.username = s.username WHERE s.username = ?`,
			)
				.bind(name)
				.first<{ n: number; rated: number; avg: number | null }>(),
			c.env.DB.prepare(`SELECT poster_path FROM seen_films WHERE username = ? AND poster_path IS NOT NULL ORDER BY seen_at DESC, id DESC LIMIT 4`)
				.bind(name)
				.all<{ poster_path: string }>(),
		])
		return c.json({ count: sum?.n ?? 0, rated: sum?.rated ?? 0, avg: sum?.avg ?? null, posters: posters.results.map((p) => p.poster_path) })
	}
	// ?limit=&offset=: én side om gangen (punkt 182). Appen henter de 200 nyeste først og resten etterpå, så første visning
	// kommer raskt også med 8 000+ filmer. Uten limit kommer alle. Sorteringen (siste visning, ellers dagen den ble markert)
	// gjøres i SQL, så sidene henger sammen.
	const limit = Math.min(Math.max(Number(c.req.query('limit')) || 0, 0), 20000) || 20000
	const offset = Math.max(Number(c.req.query('offset')) || 0, 0)
	const [films, views, sum] = await Promise.all([
		c.env.DB.prepare(
			`WITH s AS (
			   SELECT s.*, COALESCE((SELECT MAX(v.seen_on) FROM viewings v WHERE v.tmdb_id = s.tmdb_id AND v.media_type = s.media_type
			                           AND v.username = s.username AND v.seen_on IS NOT NULL), substr(s.seen_at, 1, 10)) AS date
			   FROM seen_films s WHERE s.username = ? ORDER BY date DESC, s.id DESC LIMIT ? OFFSET ?
			 )
			 SELECT s.id, s.tmdb_id, s.media_type, s.title, s.year, s.poster_path, substr(s.seen_at, 1, 10) AS seen_day, s.date, r.rating,
			        ${filmInfoCols('s')}
			        (SELECT group_concat(${ownedFormats('l.')}, '|') FROM library l WHERE l.tmdb_id = s.tmdb_id AND l.media_type = s.media_type) AS library_formats
			 FROM s ${filmInfoJoin('s')}
			 LEFT JOIN ratings r ON r.tmdb_id = s.tmdb_id AND r.media_type = s.media_type AND r.username = s.username
			 ORDER BY s.date DESC, s.id DESC`,
		)
			.bind(name, limit, offset)
			.all<any>(),
		c.env.DB.prepare(`SELECT id, tmdb_id, media_type, how, seen_on FROM viewings WHERE username = ? ORDER BY COALESCE(seen_on, '') DESC, id DESC`)
			.bind(name)
			.all<{ id: number; tmdb_id: number; media_type: string; how: string | null; seen_on: string | null }>(),
		// Totalt antall og antall med karakter, så appen kan vise riktige tall før alle sidene er hentet
		c.env.DB.prepare(
			`SELECT COUNT(*) AS n, COUNT(r.rating) AS rated FROM seen_films s
			 LEFT JOIN ratings r ON r.tmdb_id = s.tmdb_id AND r.media_type = s.media_type AND r.username = s.username WHERE s.username = ?`,
		)
			.bind(name)
			.first<{ n: number; rated: number }>(),
	])
	const byFilm = new Map<string, typeof views.results>()
	for (const v of views.results) {
		const k = `${v.media_type}:${v.tmdb_id}`
		byFilm.set(k, [...(byFilm.get(k) ?? []), v])
	}
	// `date` = siste visningsdato, ellers dagen filmen ble markert som sett. Nyeste først (sortert i SQL).
	const results = films.results.map((f) => ({ ...f, viewings: byFilm.get(`${f.media_type}:${f.tmdb_id}`) ?? [] }))
	await fillDirectors(c, results)
	return c.json({ results, total: sum?.n ?? results.length, rated: sum?.rated ?? 0, offset })
})

/* ---------- Kommentarer på anbefalinger ---------- */


export default app
