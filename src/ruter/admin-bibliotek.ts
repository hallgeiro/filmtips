import { applyGenreEdits } from '../felles/sjangre'
import { clzLabel, fellesLabel } from '../felles/labelnavn'
import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { episodeCredits, fillEpisodePeople, fillMissing, fillPeople, fillSearchKeys, libRowDenied, myLib, parseEpisode, peopleSoon, tmdbDetails } from '../felles/bibliotek'
import type { TmdbDetails } from '../felles/bibliotek'
import { filmInfoFor, infoCache } from '../felles/filminfo'
import { directorSortKey, imdbIdOf, imdbMatch, isCollection, matchTitle, verifiedMatch, wikidataMatch } from '../felles/matching'
import type { Match, RematchRow } from '../felles/matching'
import { isAdmin } from '../felles/tilgang'
import { sammeNavn } from './boxset-forslag'
import { WRITER_JOBS } from '../felles/tmdb'

const app = new Hono<{ Bindings: Bindings }>()

// Admin: importer en bunke (maks 8) filmer fra CLZ. Kan kjøres på nytt uten å lage duplikater.
// Punkt 435 (CLZ-eksporten med flere felt, eieren 2026-12-27: «Ta alle forslagene dine»): strekkode, IMDb-id, label fra
// Distributor/Title Extension/Tags, originaltittel og utgavedetaljer. Strekkoden og originaltittelen fyller bare tomme felt;
// IMDb-id-en brukes til TMDB-treffet før tittelen; utgavedetaljene skrives bare i en egen utgave som finnes fra før (aldri
// nye, tomme utgaver), og bare i tomme felt. Svaret har `ulik`: filmer der CLZ og Filmtip har ulik IMDb-id.
const BORT_UTGAVE = /^(single disc|\d+\s*discs?|blu-?ray( disc)?( edition)?|dvd( edition)?|4k( uhd)?( edition)?|standard( edition)?|the criterion collection|criterion collection)$/i
const EMBALLASJE: Record<string, string> = { steelbook: 'SteelBook', 'steelbook™': 'SteelBook', mediabook: 'Mediabook', digipak: 'Digipak' }
export function clzDetaljer(i: any) {
	const t = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
	let edition: string | null = t(i?.edition, 150)
	if (BORT_UTGAVE.test(edition)) edition = ''
	const pack = EMBALLASJE[t(i?.packaging, 40).toLowerCase()] ?? ''
	edition = [edition, pack].filter(Boolean).join(' · ') || null
	const discs = Math.trunc(Number(i?.discs))
	const year = t(i?.released, 30).match(/\b(19|20)\d{2}\b/)?.[0] ?? null
	const extras = String(i?.extras ?? '').split('|').map((x) => x.trim()).filter(Boolean).join('\n').slice(0, 6000) || null
	const barcode = t(i?.barcode, 20).replace(/\D/g, '') || null
	return { edition, discs: discs > 1 && discs < 100 ? discs : null, released: year, extras, barcode }
}

app.post('/api/admin/library/import', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const body = await c.req.json<{ items?: any[] }>().catch(() => ({ items: undefined }))
	const raw = Array.isArray(body.items) ? body.items.slice(0, 8) : []

	const items = raw
		.map((i) => ({
			title: String(i?.title ?? '').trim().slice(0, 200),
			year: Math.min(Math.max(Math.trunc(Number(i?.year)) || 0, 0), 2100),
			formats: String(i?.formats ?? '').trim().slice(0, 100),
			genres: String(i?.genres ?? '').slice(0, 200) || null,
			runtime: Math.trunc(Number(i?.runtime)) || null,
			director: String(i?.director ?? '').slice(0, 200) || null,
			distributor: clzLabel(i?.distributor, i?.title_ext, i?.tags),
			added_date: String(i?.added_date ?? '').slice(0, 30) || null,
			imdb: imdbIdOf(i?.imdb),
			tv: i?.tv === true,
			original_title: String(i?.original_title ?? '').trim().slice(0, 200) || null,
			details: clzDetaljer(i),
		}))
		.filter((i) => i.title && i.formats)

	// Radene fra forrige import, hentet i ett oppslag for hele bunken (punkt 438: importen ble tregere med punkt 435,
	// fordi hver film fikk flere oppslag etter hverandre). Filmer som allerede er matchet, slås ikke opp hos TMDB på nytt.
	const { results: old } = await c.env.DB.prepare(
		`SELECT id, COALESCE(source_title, title) AS t, year, manual, tmdb_id FROM library WHERE owner = ? AND COALESCE(source_title, title) IN (SELECT value FROM json_each(?)) ORDER BY id`,
	)
		.bind(owner, JSON.stringify([...new Set(items.map((i) => i.title))]))
		.all<{ id: number; t: string; year: number; manual: number; tmdb_id: number | null }>()
	const matched = new Set(old.filter((r) => r.tmdb_id != null).map((r) => `${r.t}\u0000${r.year}`))

	const matches = await Promise.all(
		items.map(async (i) => {
			if (matched.has(`${i.title}\u0000${i.year}`)) return null
			const m = i.imdb ? await imdbMatch(c, i.imdb, i.tv) : null
			return m ?? matchTitle(c, i.title, i.year)
		}),
	)

	// Finn raden fra forrige import på importtittelen (`source_title`), så titler som er rettet for hånd ikke gir dobbeltrader:
	// samme år først, ellers en rad rettet for hånd (`manual`). Rader merket `manual` får bare nye formater og det som mangler;
	// tittel, år og regissør beholdes. Utgiveren beholdes når filmen har utgaver (den kommer da fra utgavene, punkt 348), og
	// når CLZ ikke har noen. Alle endringene for bunken går i én batch.
	// Punkt 439 (eieren 2026-12-27, etter importen av den nye eksporten): en film CLZ har fått annen tittel eller annet år
	// enn importtittelen i appen («Dial M For Murder» mot «Dial M for Murder», «The Road Warrior» mot «Mad Max 2»), ble en
	// ny rad selv om filmen fantes. Uten rad på importtittelen brukes nå raden med samme TMDB-id, og formatene legges til.
	// Gamle CLZ-box set som er gjort om til ekte box set (samme navn), lages ikke på nytt som film.
	const tmdbKeys = items
		.map((i, k) => (matches[k]?.tmdb_id ? `${matches[k]!.media_type}:${matches[k]!.tmdb_id}` : ''))
		.filter(Boolean)
	const { results: sameTmdb } = tmdbKeys.length
		? await c.env.DB.prepare(
				`SELECT id, tmdb_id, media_type, formats FROM library WHERE owner = ? AND collection = 0 AND (media_type || ':' || tmdb_id) IN (SELECT value FROM json_each(?)) ORDER BY id`,
			)
				.bind(owner, JSON.stringify([...new Set(tmdbKeys)]))
				.all<{ id: number; tmdb_id: number; media_type: string; formats: string }>()
		: { results: [] as { id: number; tmdb_id: number; media_type: string; formats: string }[] }
	const boxNames = (
		await c.env.DB.prepare(`SELECT edition FROM library_editions WHERE edition IS NOT NULL AND id IN (SELECT edition_id FROM edition_films) AND library_id IN (SELECT id FROM library WHERE owner = ?)`)
			.bind(owner)
			.all<{ edition: string }>()
	).results.map((r) => r.edition)
	let merged = 0
	let skippedBox = 0

	const stmts: D1PreparedStatement[] = []
	const detIdx: number[] = [] // plassen til hver utgave-oppdatering i batchen (for å telle `detaljer`)
	const ids: number[] = []
	const insIdx = new Map<number, number>() // film → plassen til INSERT-en i batchen (for id-en til den nye raden)
	for (const [k, i] of items.entries()) {
		const m = matches[k] ?? { tmdb_id: null, tmdb_title: null, poster_path: null, media_type: 'movie' as const, match: 'none' as const }
		const cand = old.filter((r) => r.t === i.title && (r.year === i.year || r.manual === 1))
		const row = cand.find((r) => r.year === i.year && r.manual === 1) ?? cand.find((r) => r.year === i.year) ?? cand.find((r) => r.manual === 1)
		if (row) {
			ids.push(row.id)
			stmts.push(
				c.env.DB.prepare(
					`UPDATE library SET formats = ?, genres = COALESCE(?, genres), runtime = COALESCE(runtime, ?), added_date = ?,
					   distributor = CASE WHEN EXISTS (SELECT 1 FROM library_editions WHERE library_id = library.id) OR EXISTS (SELECT 1 FROM edition_films WHERE library_id = library.id) THEN distributor ELSE COALESCE(?, distributor) END,
					   director = CASE WHEN manual = 1 AND director IS NOT NULL AND director <> '' THEN director ELSE ? END,
					   director_sort = CASE WHEN manual = 1 AND director IS NOT NULL AND director <> '' THEN director_sort ELSE ? END,
					   tmdb_id = COALESCE(tmdb_id, ?), tmdb_title = COALESCE(tmdb_title, ?), poster_path = COALESCE(poster_path, ?),
					   media_type = CASE WHEN tmdb_id IS NULL THEN ? ELSE media_type END, match = CASE WHEN tmdb_id IS NULL THEN ? ELSE match END,
					   barcode = COALESCE(NULLIF(barcode, ''), ?), original_title = COALESCE(NULLIF(original_title, ''), ?)
					 WHERE id = ?`,
				).bind(i.formats, i.genres, i.runtime, i.added_date, i.distributor, i.director, directorSortKey(i.director), m.tmdb_id, m.tmdb_title, m.poster_path, m.media_type, m.match, i.details.barcode, i.original_title, row.id),
			)
			// Utgavedetaljer (punkt 435, forslag 6): bare når filmen har akkurat én egen utgave som ikke er et box set.
			// En ny rad har ingen utgaver, så dette gjelder bare rader som finnes.
			const d = i.details
			if (d.edition || d.discs || d.released || d.extras || d.barcode) {
				detIdx.push(stmts.length)
				stmts.push(
					c.env.DB.prepare(
						`UPDATE library_editions SET edition = COALESCE(edition, ?1), discs = COALESCE(discs, ?2), released = COALESCE(released, ?3),
						   extras = COALESCE(extras, ?4), barcode = COALESCE(NULLIF(barcode, ''), ?5)
						 WHERE library_id = ?6 AND id NOT IN (SELECT edition_id FROM edition_films)
						   AND (SELECT COUNT(*) FROM library_editions e WHERE e.library_id = ?6 AND e.id NOT IN (SELECT edition_id FROM edition_films)) = 1
						   AND ((edition IS NULL AND ?1 IS NOT NULL) OR (discs IS NULL AND ?2 IS NOT NULL) OR (released IS NULL AND ?3 IS NOT NULL)
						     OR (extras IS NULL AND ?4 IS NOT NULL) OR (COALESCE(barcode, '') = '' AND ?5 IS NOT NULL))`,
					).bind(d.edition, d.discs, d.released, d.extras, d.barcode, row.id),
				)
			}
		} else if (m.tmdb_id && sameTmdb.some((r) => r.tmdb_id === m.tmdb_id && r.media_type === m.media_type)) {
			const r = sameTmdb.find((r) => r.tmdb_id === m.tmdb_id && r.media_type === m.media_type)!
			const formats = [...new Set([...r.formats.split('|'), ...i.formats.split('|')].filter(Boolean))].sort().join('|')
			r.formats = formats
			ids.push(r.id)
			merged++
			stmts.push(
				c.env.DB.prepare(
					`UPDATE library SET formats = ?, genres = COALESCE(genres, ?), runtime = COALESCE(runtime, ?),
					   distributor = CASE WHEN EXISTS (SELECT 1 FROM library_editions WHERE library_id = library.id) OR EXISTS (SELECT 1 FROM edition_films WHERE library_id = library.id) THEN distributor ELSE COALESCE(NULLIF(distributor, ''), ?) END,
					   barcode = COALESCE(NULLIF(barcode, ''), ?), original_title = COALESCE(NULLIF(original_title, ''), ?)
					 WHERE id = ?`,
				).bind(formats, i.genres, i.runtime, i.distributor, i.details.barcode, i.original_title, r.id),
			)
		} else if (!m.tmdb_id && boxNames.some((n) => sammeNavn(n, i.title))) {
			ids.push(0)
			skippedBox++
		} else {
			ids.push(0)
			insIdx.set(k, stmts.length)
			stmts.push(
				c.env.DB.prepare(
					`INSERT INTO library (title, source_title, year, formats, genres, runtime, director, director_sort, distributor, added_date, tmdb_id, tmdb_title, poster_path, media_type, match, owner, barcode, original_title)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, date('now')), ?, ?, ?, ?, ?, ?, ?, ?)`,
				).bind(i.title, i.title, i.year, i.formats, i.genres, i.runtime, i.director, directorSortKey(i.director), i.distributor, i.added_date, m.tmdb_id, m.tmdb_title, m.poster_path, m.media_type, m.match, owner, i.details.barcode, i.original_title),
			)
		}
	}
	const res = stmts.length ? await c.env.DB.batch(stmts) : []
	const detaljer = detIdx.reduce((n, j) => n + (res[j]?.meta.changes ?? 0), 0)
	for (const [k, j] of insIdx) ids[k] = Number(res[j]?.meta.last_row_id) || 0

	// Ulik IMDb-id i CLZ og Filmtip (punkt 435, forslag 2), i ett oppslag
	const ulik: { id: number; title: string; year: number; clz: string; app: string }[] = []
	const withImdb = items.map((i, k) => ({ i, id: ids[k] })).filter((x) => x.id && x.i.imdb)
	if (withImdb.length) {
		const { results: app } = await c.env.DB.prepare(
			`SELECT l.id, i.imdb_id FROM library l JOIN imdb_ids i ON i.tmdb_id = l.tmdb_id AND i.media_type = l.media_type WHERE l.id IN (SELECT value FROM json_each(?)) AND i.imdb_id <> ''`,
		)
			.bind(JSON.stringify(withImdb.map((x) => x.id)))
			.all<{ id: number; imdb_id: string }>()
		for (const { i, id } of withImdb) {
			const a = app.find((r) => r.id === id)?.imdb_id
			if (a && a !== i.imdb) ulik.push({ id, title: i.title, year: i.year, clz: i.imdb, app: a })
		}
	}

	await applyGenreEdits(c) // sjangre rettet av brukerne gjelder foran CLZ (punkt 246)
	const count = (k: string) => matches.filter((m) => m?.match === k).length
	return c.json({
		imported: items.length,
		exact: count('exact'),
		fuzzy: count('fuzzy'),
		none: count('none'),
		skipped: matches.filter((m) => m === null).length,
		merged, // la til formater i en film som fantes med annen tittel (punkt 439)
		skipped_box: skippedBox, // gammelt CLZ-box set som finnes som ekte box set
		detaljer,
		ulik,
	})
})

// Admin: rett (eller fjern) TMDB-match for en film/serie i biblioteket. Tittel og plakat hentes fra TMDB.
// Admin: rett tittel, år og regissør for hånd (f.eks. Plex-filer der filnavnet ble tittel, eller titler uten treff hos TMDB).
// Har tittelen treff hos TMDB, settes også den viste tittelen (tmdb_title). En ny «Rett match» kan bytte den tilbake.
app.patch('/api/admin/library/:id/info', async (c) => {
	const id = Number(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const b = await c.req.json<any>().catch(() => ({}))
	const title = String(b.title ?? '').trim()
	const year = b.year === '' || b.year == null ? 0 : Math.trunc(Number(b.year))
	const director = String(b.director ?? '').trim() || null
	if (!title || title.length > 200) return c.json({ error: 'Skriv en tittel (maks 200 tegn)' }, 400)
	if (!Number.isInteger(year) || (year !== 0 && (year < 1880 || year > new Date().getFullYear() + 2))) return c.json({ error: 'Ugyldig år' }, 400)
	if (director && director.length > 200) return c.json({ error: 'Regissørnavnet er for langt' }, 400)
	const res = await c.env.DB.prepare(
		`UPDATE library SET title = ?, year = ?, director = ?, director_sort = ?, manual = 1, source_title = COALESCE(source_title, title),
		   tmdb_title = CASE WHEN tmdb_id IS NULL THEN tmdb_title ELSE ? END WHERE id = ?`,
	)
		.bind(title, year, director, directorSortKey(director), title, id)
		.run()
	return res.meta.changes ? c.json({ ok: true }) : c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
})

app.patch('/api/admin/library/:id', async (c) => {
	const id = Number(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const body = await c.req.json<{ tmdb_id?: number | null; media_type?: string }>().catch(() => ({} as { tmdb_id?: number | null; media_type?: string }))

	if (body.tmdb_id === null) {
		// Eget cover («/api/cover/…») beholdes; bare plakaten fra TMDB fjernes
		const res = await c.env.DB.prepare(
			`UPDATE library SET tmdb_id = NULL, tmdb_title = NULL, poster_path = CASE WHEN poster_path LIKE '/api/cover/%' THEN poster_path ELSE NULL END, media_type = 'movie', match = 'none', episode = NULL WHERE id = ?`,
		)
			.bind(id)
			.run()
		await c.env.DB.prepare(`DELETE FROM library_people WHERE media_type = 'episode' AND tmdb_id = ?`).bind(id).run()
		return res.meta.changes ? c.json({ ok: true }) : c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	}
	const tmdbId = Number(body.tmdb_id)
	const mt: 'movie' | 'tv' = body.media_type === 'tv' ? 'tv' : 'movie'
	if (!Number.isInteger(tmdbId) || tmdbId <= 0) return c.json({ error: 'Ugyldig TMDB-id' }, 400)

	let d: TmdbDetails
	try {
		d = await tmdbDetails(c, mt, tmdbId)
	} catch {
		return c.json({ error: 'Fant ikke denne tittelen i TMDB' }, 404)
	}
	const res = await c.env.DB.prepare(`UPDATE library SET tmdb_id = ?, tmdb_title = ?, poster_path = CASE WHEN poster_path LIKE '/api/cover/%' THEN poster_path ELSE ? END, media_type = ?, match = 'exact', manual = 1, people_at = NULL, episode = NULL WHERE id = ?`)
		.bind(tmdbId, d.title, d.poster_path, mt, id)
		.run()
	if (!res.meta.changes) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	await c.env.DB.prepare(`DELETE FROM library_people WHERE media_type = 'episode' AND tmdb_id = ?`).bind(id).run()
	await fillMissing(c, id, d)
	peopleSoon(c, tmdbId, mt)
	return c.json({ ok: true })
})

// ---------- Eget cover (admin) ----------
// For titler uten plakat hos TMDB. Nettleseren gjør bildet lite (ca. 342 px bredt, JPEG) og sender det som data-URL.
// Bildet lagres i tabellen `covers` (D1), og `library.poster_path` settes til `/api/cover/<id>?v=<tid>`.
// posterTag i public/js/sok.js bruker slike stier direkte i stedet for TMDB-adressen. En senere TMDB-match beholder eget cover.
export const COVER_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/
app.post('/api/admin/library/:id/cover', async (c) => {
	const id = Number(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const b = await c.req.json<{ data?: string }>().catch(() => ({} as { data?: string }))
	const m = COVER_RE.exec(String(b.data ?? ''))
	if (!m) return c.json({ error: 'Ugyldig bilde (bruk JPEG, PNG eller WebP)' }, 400)
	if (m[2].length > 400_000) return c.json({ error: 'Bildet er for stort' }, 400)
	const row = await c.env.DB.prepare(`SELECT id FROM library WHERE id = ?`).bind(id).first()
	if (!row) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	const path = `/api/cover/${id}?v=${Date.now()}`
	await c.env.DB.batch([
		c.env.DB.prepare(`INSERT INTO covers (library_id, mime, data) VALUES (?, ?, ?) ON CONFLICT (library_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = datetime('now')`).bind(id, m[1], m[2]),
		c.env.DB.prepare(`UPDATE library SET poster_path = ?, manual = 1 WHERE id = ?`).bind(path, id),
	])
	return c.json({ ok: true, poster_path: path })
})

// Fjern eget cover: plakaten fra TMDB brukes igjen (hvis filmen har treff)
app.delete('/api/admin/library/:id/cover', async (c) => {
	const id = Number(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const r = await c.env.DB.prepare(`SELECT tmdb_id, media_type FROM library WHERE id = ?`).bind(id).first<{ tmdb_id: number | null; media_type: string }>()
	if (!r) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	let poster: string | null = null
	if (r.tmdb_id) poster = (await tmdbDetails(c, r.media_type === 'tv' ? 'tv' : 'movie', r.tmdb_id).catch(() => null))?.poster_path ?? null
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM covers WHERE library_id = ?`).bind(id),
		c.env.DB.prepare(`UPDATE library SET poster_path = ? WHERE id = ?`).bind(poster, id),
	])
	return c.json({ ok: true, poster_path: poster })
})

app.get('/api/cover/:id', async (c) => {
	const r = await c.env.DB.prepare(`SELECT mime, data FROM covers WHERE library_id = ?`).bind(Number(c.req.param('id'))).first<{ mime: string; data: string }>()
	if (!r) return c.json({ error: 'Ikke funnet' }, 404)
	const bytes = Uint8Array.from(atob(r.data), (ch) => ch.charCodeAt(0))
	// Adressen har ?v=<tid>, så et nytt bilde får ny adresse og kan hurtigbufres lenge
	return new Response(bytes, { headers: { 'content-type': r.mime, 'cache-control': 'private, max-age=31536000, immutable' } })
})

// Admin: koble en bibliotekrad til en episode (lenke fra themoviedb.org eller '90705/1/2')
app.post('/api/admin/library/:id/episode', async (c) => {
	const id = Number(c.req.param('id'))
	const denied = await libRowDenied(c, id)
	if (denied) return denied
	const b = await c.req.json<{ episode?: string }>().catch(() => ({} as { episode?: string }))
	const ep = parseEpisode(b.episode)
	if (!ep) return c.json({ error: 'Lim inn en episodelenke som themoviedb.org/tv/90705/season/1/episode/2' }, 400)
	let d: any
	try {
		d = await episodeCredits(c, ep)
	} catch {
		return c.json({ error: 'Fant ikke episoden hos TMDB' }, 404)
	}
	const res = await c.env.DB.prepare(
		`UPDATE library SET episode = ?, tmdb_id = NULL, tmdb_title = NULL, media_type = 'movie', match = 'none', manual = 1,
		   poster_path = CASE WHEN poster_path LIKE '/api/cover/%' THEN poster_path ELSE COALESCE(poster_path, ?) END WHERE id = ?`,
	)
		.bind(ep.join('/'), d.still_path ?? null, id)
		.run()
	if (!res.meta.changes) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	const people = await fillEpisodePeople(c, id, d)
	return c.json({ ok: true, episode: ep.join('/'), name: d.name ?? null, people })
})

// Filmvinduet for en film koblet til en episode: beskrivelse og medvirkende fra episoden
app.get('/api/episode/:tv/:season/:episode', async (c) => {
	const ep = parseEpisode(`${c.req.param('tv')}/${c.req.param('season')}/${c.req.param('episode')}`)
	if (!ep) return c.json({ error: 'Ugyldig episode' }, 400)
	try {
		const d = await episodeCredits(c, ep)
		const uniq = (a: (string | undefined)[]) => [...new Set(a.filter((n): n is string => !!n))]
		const crew = (d.crew ?? []) as any[]
		const crewWith = (...jobs: string[]) => uniq(crew.filter((p) => jobs.includes(p.job)).map((p) => p.name))
		const cast = [...((d.guest_stars ?? []) as any[]), ...((d.credits?.cast ?? []) as any[])]
		const seen = new Set<number>()
		return c.json({
			name: d.name ?? null,
			overview: d.overview ?? '',
			air_date: d.air_date ?? null,
			runtime: d.runtime ?? null,
			directors: crewWith('Director'),
			photo: crewWith('Director of Photography'),
			writers: crewWith(...WRITER_JOBS),
			cast: cast.filter((p) => p?.id && !seen.has(p.id) && seen.add(p.id)).slice(0, 10).map((p) => ({ name: p.name, character: p.character || null })),
		})
	} catch {
		return c.json({ error: 'Kunne ikke hente episoden' }, 502)
	}
})

app.post('/api/admin/library/people', async (c) => {
	if (!(await myLib(c))) return c.json({ error: 'Ikke innlogget' }, 403)
	const { results } = await c.env.DB.prepare(
		`SELECT MIN(id) AS id, tmdb_id, media_type FROM library WHERE tmdb_id IS NOT NULL AND people_at IS NULL GROUP BY tmdb_id, media_type ORDER BY MIN(id) LIMIT 8`,
	).all<{ id: number; tmdb_id: number; media_type: string }>()
	let people = 0
	let failed = 0
	for (const r of results) {
		try {
			people += await fillPeople(c, r.tmdb_id, r.media_type)
		} catch {
			failed++
		}
		// Merkes også ved feil, så én film som ikke finnes hos TMDB ikke stopper resten (kan hentes på nytt via «Rett match»)
		await c.env.DB.prepare(`UPDATE library SET people_at = datetime('now') WHERE tmdb_id = ? AND media_type = ?`).bind(r.tmdb_id, r.media_type).run()
	}
	// Filmer koblet til en TV-episode (uten TMDB-id): medvirkende fra episoden
	const { results: eps } = await c.env.DB.prepare(`SELECT id, episode FROM library WHERE episode IS NOT NULL AND people_at IS NULL ORDER BY id LIMIT 4`).all<{ id: number; episode: string }>()
	for (const r of eps) {
		const ep = parseEpisode(r.episode)
		try {
			if (!ep) throw new Error('Ugyldig episode')
			people += await fillEpisodePeople(c, r.id, await episodeCredits(c, ep))
		} catch {
			failed++
			await c.env.DB.prepare(`UPDATE library SET people_at = datetime('now') WHERE id = ?`).bind(r.id).run()
		}
	}
	const left = await c.env.DB.prepare(
		`SELECT (SELECT COUNT(DISTINCT tmdb_id || ':' || media_type) FROM library WHERE tmdb_id IS NOT NULL AND people_at IS NULL) + (SELECT COUNT(*) FROM library WHERE episode IS NOT NULL AND people_at IS NULL) AS n`,
	).first<{ n: number }>()
	return c.json({ films: results.length + eps.length, people, failed, left: left?.n ?? 0 })
})

// Admin: «🏷 Hent filminfo» (punkt 180, utvidet i 195). Sjanger, regissør, spilletid, land, språk og TMDB-snitt fra TMDB til
// film_info for alle filmer i Sett, Vil se, lister, anbefalinger og biblioteket (biblioteket tatt med i punkt 219, for språknedtrekket).
// En rad uten land (countries IS NULL) er hentet før punkt 195 og hentes på nytt. 40 filmer per kall; klienten kaller i løkke
// til `left` er 0. Filmer TMDB ikke svarer på, får countries = '', så de ikke hentes igjen og igjen (sett NULL for å prøve på nytt).
export const FILM_INFO_TODO = `FROM (SELECT media_type, tmdb_id FROM seen_films UNION SELECT media_type, tmdb_id FROM watchlist
	  UNION SELECT media_type, tmdb_id FROM film_list_items UNION SELECT 'movie', tmdb_id FROM recommendations
	  UNION SELECT media_type, tmdb_id FROM library WHERE tmdb_id IS NOT NULL) x
	WHERE x.tmdb_id > 0 AND NOT EXISTS (SELECT 1 FROM film_info fi WHERE fi.media_type = x.media_type AND fi.tmdb_id = x.tmdb_id AND fi.countries IS NOT NULL)`
app.post('/api/admin/film-info', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const { results } = await c.env.DB.prepare(`SELECT x.media_type, x.tmdb_id ${FILM_INFO_TODO} LIMIT 40`).all<{ media_type: string; tmdb_id: number }>()
	let failed = 0
	await Promise.all(
		results.map(async (r) => {
			const kind = r.media_type === 'tv' ? 'tv' : 'movie'
			infoCache.delete(`${kind}:${r.tmdb_id}`)
			if (await filmInfoFor(c, kind, r.tmdb_id)) return
			failed++
			await c.env.DB.prepare(
				`INSERT INTO film_info (media_type, tmdb_id, countries, fetched_at) VALUES (?, ?, '', datetime('now'))
				 ON CONFLICT (media_type, tmdb_id) DO UPDATE SET countries = COALESCE(film_info.countries, '')`,
			)
				.bind(kind, r.tmdb_id)
				.run()
		}),
	)
	const left = await c.env.DB.prepare(`SELECT COUNT(*) AS n ${FILM_INFO_TODO}`).first<{ n: number }>()
	return c.json({ films: results.length, failed, left: left?.n ?? 0 })
})

// Admin: søkenøkler for rader som mangler dem (første gang alle ~120 000). Kalles i løkke etter «Hent medvirkende».
app.post('/api/admin/library/keys', async (c) => {
	if (!(await myLib(c))) return c.json({ error: 'Ikke innlogget' }, 403)
	const done = await fillSearchKeys(c.env.DB, 2000, 5000)
	const left = await c.env.DB.prepare(
		`SELECT (SELECT COUNT(*) FROM library WHERE search_key IS NULL) + (SELECT COUNT(*) FROM library_people WHERE name_key IS NULL) AS n`,
	).first<{ n: number }>()
	return c.json({ done, left: left?.n ?? 0 })
})

// Admin: fyll inn manglende år, regissør og spilletid for titler som har TMDB-treff. 8 om gangen, fortsett fra after_id.
app.post('/api/admin/library/fill', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const b = await c.req.json<{ after_id?: number }>().catch(() => ({} as { after_id?: number }))
	const after = Math.max(Math.trunc(Number(b.after_id)) || 0, 0)
	const { results } = await c.env.DB.prepare(
		`SELECT id, tmdb_id, media_type FROM library WHERE id > ? AND owner = ? AND tmdb_id IS NOT NULL AND collection = 0
		   AND (year = 0 OR director IS NULL OR director = '' OR runtime IS NULL OR poster_path IS NULL) ORDER BY id LIMIT 8`,
	)
		.bind(after, owner)
		.all<{ id: number; tmdb_id: number; media_type: string }>()
	let filled = 0
	for (const r of results) {
		try {
			const before = await c.env.DB.prepare(`SELECT year, director, runtime FROM library WHERE id = ?`).bind(r.id).first<any>()
			await fillMissing(c, r.id, await tmdbDetails(c, r.media_type === 'tv' ? 'tv' : 'movie', r.tmdb_id))
			const after = await c.env.DB.prepare(`SELECT year, director, runtime FROM library WHERE id = ?`).bind(r.id).first<any>()
			if (JSON.stringify(before) !== JSON.stringify(after)) filled++
		} catch {}
	}
	return c.json({ checked: results.length, filled, last_id: results.at(-1)?.id ?? after, more: results.length === 8 })
})

// Admin: kryssjekk titler uten treff og usikre treff (3 om gangen pga. grensen på 50 oppslag). Klienten sender last_id videre til alle er gått gjennom.
app.post('/api/admin/library/rematch', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const body = await c.req.json<{ after_id?: number }>().catch(() => ({} as { after_id?: number }))
	const after = Math.trunc(Number(body.after_id)) || 0
	const where = `id > ? AND owner = ? AND collection = 0 AND episode IS NULL AND (tmdb_id IS NULL OR (match = 'fuzzy' AND media_type = 'movie'))`
	const { results: rows } = await c.env.DB.prepare(`SELECT id, title, year, director, tmdb_id, match FROM library WHERE ${where} ORDER BY id LIMIT 3`)
		.bind(after, owner)
		.all<RematchRow>()

	const out = await Promise.all(
		rows.map(async (r): Promise<{ kind: 'collection' | 'upgraded' | 'found' | 'same'; m?: Match }> => {
			if (!r.tmdb_id && isCollection(r.title)) return { kind: 'collection' }
			try {
				const v = await verifiedMatch(c, r.title, r.year, r.director, r.tmdb_id)
				if (v) return { kind: r.tmdb_id ? 'upgraded' : 'found', m: v }
				if (r.tmdb_id) return { kind: 'same' }
				const base = await matchTitle(c, r.title, r.year, true)
				if (base.match !== 'none') return { kind: 'found', m: base }
				const w = await wikidataMatch(c, r.title, r.year)
				return w ? { kind: 'found', m: w } : { kind: 'same' }
			} catch {
				return { kind: 'same' }
			}
		}),
	)

	const stmts = rows.flatMap((r, k) => {
		const o = out[k]
		if (o.kind === 'collection') return [c.env.DB.prepare(`UPDATE library SET collection = 1 WHERE id = ?`).bind(r.id)]
		if (!o.m) return []
		return [
			c.env.DB.prepare(`UPDATE library SET tmdb_id = ?, tmdb_title = ?, poster_path = CASE WHEN poster_path LIKE '/api/cover/%' THEN poster_path ELSE ? END, media_type = ?, match = ? WHERE id = ?`).bind(
				o.m.tmdb_id,
				o.m.tmdb_title,
				o.m.poster_path,
				o.m.media_type,
				o.m.match,
				r.id,
			),
		]
	})
	if (stmts.length) await c.env.DB.batch(stmts)

	const lastId = rows.length ? rows[rows.length - 1].id : after
	const left = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM library WHERE ${where}`).bind(lastId, owner).first<{ n: number }>()
	const found = out.filter((o) => o.m && o.kind !== 'upgraded')
	return c.json({
		processed: rows.length,
		exact: out.filter((o) => o.m?.match === 'exact').length,
		fuzzy: found.filter((o) => o.m?.match === 'fuzzy').length,
		tv: found.filter((o) => o.m?.media_type === 'tv').length,
		collection: out.filter((o) => o.kind === 'collection').length,
		none: out.filter((o) => o.kind === 'same').length,
		last_id: lastId,
		remaining: left?.n ?? 0,
	})
})


export default app
