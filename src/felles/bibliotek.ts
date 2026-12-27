import { directorSortKey } from './matching'
import { getIdentity, getUsers, isAdmin } from './tilgang'
import { credits, peopleInRole, tmdb } from './tmdb'
import type { Hit, Role } from './tmdb'
import type { Ctx } from './typer'

// ---------- Egne biblioteker (punkt 148) ----------
// Hver rad i `library` har en eier (`owner`, et navn fra USERS). Alle innloggede ser alle biblioteker, men bare eieren
// endrer sitt eget. Admin kan i tillegg rette enkeltrader i andres biblioteker (Rett match, cover, fjern).
// Klienten sender biblioteket som er valgt i Bibliotek-menyen i headeren `x-bibliotek` (URI-kodet). Det styrer listen i
// Bibliotek og «N i biblioteket» i personsøket. 📀-merkene i Søk, lister, Sett, Vil se og filmkveld viser derimot alle
// bibliotekene med eierens initialer (ownedFormats, punkt 151). Medvirkende (library_people) deles av alle.
export const FIRST_LIB = 'Hallgeir' // eieren av det opprinnelige biblioteket (alle rader fra før 2026-12-11)

// Biblioteket som vises: ?owner=, ellers headeren, ellers ditt eget
export async function viewLib(c: Ctx): Promise<string> {
	const users = getUsers(c.env)
	let want = (c.req.query('owner') ?? '').trim()
	if (!want) {
		try {
			want = decodeURIComponent(c.req.header('x-bibliotek') ?? '').trim()
		} catch {}
	}
	if (users.includes(want)) return want
	return (await myLib(c)) ?? FIRST_LIB
}

// Ditt eget bibliotek (det du kan legge til i og importere til). Admin uten PIN-identitet regnes som eieren av det første.
export async function myLib(c: Ctx): Promise<string | null> {
	return (await getIdentity(c)) ?? ((await isAdmin(c)) ? FIRST_LIB : null)
}

// Feilsvar hvis bibliotekraden ikke finnes eller ikke kan endres av den innloggede, ellers null
export async function libRowDenied(c: Ctx, id: number): Promise<Response | null> {
	if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
	const r = await c.env.DB.prepare(`SELECT owner FROM library WHERE id = ?`).bind(id).first<{ owner: string }>()
	if (!r) return c.json({ error: 'Fant ikke filmen i biblioteket' }, 404)
	if (r.owner === (await myLib(c)) || (await isAdmin(c))) return null
	return c.json({ error: 'Du kan bare endre ditt eget bibliotek' }, 403)
}

// 📀-merket viser alle bibliotekene som har filmen, med eieren foran hvert format: «Hallgeir:Blu-ray|Roy:DVD»
// (ønsket av eieren 2026-12-11; klienten viser initialene). `a` er tabellaliaset med punktum, f.eks. 'l.'.
export const ownedFormats = (a = '') => `${a}owner || ':' || replace(${a}formats, '|', '|' || ${a}owner || ':')`


// Opplysninger fra TMDB til biblioteket: tittel, år, regissør (TV: skaper), spilletid, sjangre og plakat
export type TmdbDetails = { title: string | null; year: number; director: string | null; runtime: number | null; genres: string | null; poster_path: string | null }
export async function tmdbDetails(c: Ctx, mt: 'movie' | 'tv', id: number): Promise<TmdbDetails> {
	const m = await tmdb(c, `/${mt}/${id}`, { language: 'en-US', ...(mt === 'movie' ? { append_to_response: 'credits' } : {}) }, 86400)
	const names = mt === 'tv' ? ((m.created_by ?? []) as any[]).map((p) => p.name) : ((m.credits?.crew ?? []) as any[]).filter((p) => p.job === 'Director').map((p) => p.name)
	return {
		title: (mt === 'tv' ? m.name : m.title) ?? null,
		year: Number(String((mt === 'tv' ? m.first_air_date : m.release_date) ?? '').slice(0, 4)) || 0,
		director: [...new Set(names.filter(Boolean))].join(' | ') || null,
		runtime: (mt === 'tv' ? Number(m.episode_run_time?.[0]) : Number(m.runtime)) || null,
		genres: ((m.genres ?? []) as any[]).map((g) => g.name).join(' | ') || null,
		poster_path: m.poster_path ?? null,
	}
}
// Fyll bare inn det som mangler (år 0, tom regissør, spilletid, sjangre, plakat). Endrer aldri det som finnes.
// OR IGNORE: hvis nytt år gir samme tittel + år som en annen rad (UNIQUE), hoppes raden over.
export const fillMissing = (c: Ctx, id: number, d: TmdbDetails) =>
	c.env.DB.prepare(
		`UPDATE OR IGNORE library SET year = CASE WHEN year = 0 THEN ? ELSE year END, director = COALESCE(NULLIF(director, ''), ?),
		   director_sort = COALESCE(NULLIF(director_sort, ''), ?), runtime = COALESCE(runtime, ?), genres = COALESCE(NULLIF(genres, ''), ?),
		   poster_path = COALESCE(poster_path, ?) WHERE id = ?`,
	)
		.bind(d.year, d.director, directorSortKey(d.director), d.runtime, d.genres, d.poster_path, id)
		.run()

// Medvirkende for en bibliotekrad: vanlige filmer via TMDB-id, filmer koblet til en TV-episode via bibliotekets id
// (`media_type = 'episode'`, `tmdb_id = library.id`). Brukes i søk og personfilter i Bibliotek.
export const LP_MATCH = `((p.tmdb_id = library.tmdb_id AND p.media_type = library.media_type) OR (library.episode IS NOT NULL AND p.media_type = 'episode' AND p.tmdb_id = library.id))`

// Søkenøkkel: små bokstaver uten aksenter, mellomrom og tegn, så «almodovar» finner «Almodóvar», «koreeda» «Kore-eda»,
// «oconnor» «O'Connor» og «detoth» «André de Toth». Lagres i library.search_key (tittel + TMDB-tittel + regissør) og
// library_people.name_key. Fylles av fillSearchKeys (NULL = ikke laget ennå; en trigger i D1 nullstiller library.search_key
// når tittel eller regissør endres).
export const KEY_FOLD: Record<string, string> = { ø: 'o', ł: 'l', æ: 'ae', ß: 'ss', đ: 'd', œ: 'oe', ı: 'i', ð: 'd', þ: 'th', ħ: 'h', ĸ: 'k', ŋ: 'n' }
export function searchKey(s: string | null | undefined): string {
	return String(s ?? '')
		.toLowerCase()
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.replace(/[øłæßđœıðþħĸŋ]/g, (ch) => KEY_FOLD[ch] ?? ch)
		.replace(/[^\p{L}\p{N}]/gu, '')
}
export const libKey = (r: { title?: string | null; tmdb_title?: string | null; director?: string | null; original_title?: string | null }) =>
	searchKey(r.title) + searchKey(r.tmdb_title) + searchKey(r.director) + searchKey(r.original_title) // originaltittel fra CLZ (punkt 435)

// Lager søkenøkler for rader som mangler dem (nye, endrede eller fra før kolonnene fantes). Én spørring per 1000 rader.
export async function fillSearchKeys(db: D1Database, libLimit: number, peopleLimit: number): Promise<number> {
	const stmts: D1PreparedStatement[] = []
	const lib = (
		await db.prepare(`SELECT id, title, tmdb_title, director, original_title FROM library WHERE search_key IS NULL LIMIT ?`).bind(libLimit).all<{ id: number; title: string; tmdb_title: string | null; director: string | null; original_title: string | null }>()
	).results
	const ppl = (await db.prepare(`SELECT rowid AS id, name FROM library_people WHERE name_key IS NULL LIMIT ?`).bind(peopleLimit).all<{ id: number; name: string }>()).results
	const upd = (table: string, col: string, idCol: string, pairs: [number, string][]) => {
		for (let i = 0; i < pairs.length; i += 1000)
			stmts.push(
				db
					.prepare(`UPDATE ${table} SET ${col} = j.k FROM (SELECT value ->> 0 AS id, value ->> 1 AS k FROM json_each(?)) AS j WHERE ${table}.${idCol} = j.id`)
					.bind(JSON.stringify(pairs.slice(i, i + 1000))),
			)
	}
	upd('library', 'search_key', 'id', lib.map((r) => [r.id, libKey(r)]))
	upd('library_people', 'name_key', 'rowid', ppl.map((r) => [r.id, searchKey(r.name)]))
	if (stmts.length) await db.batch(stmts)
	return lib.length + ppl.length
}

// Medvirkende i biblioteket (`library_people`): regi, foto, manus og de 15 første skuespillerne per film, fra TMDB.
// Brukes til søk på skuespillere i Bibliotek og til «Vis i biblioteket» fra personsiden. `library.people_at` markerer
// rader som er hentet. TV-serier hentes ikke (markeres bare). Nøkkel er TMDB-id, så dobbeltrader deler medvirkende.
export async function fillPeople(c: Ctx, tmdbId: number, mt: string): Promise<number> {
	if (mt === 'tv') return 0
	const cr = await tmdb(c, `/movie/${tmdbId}/credits`, {}, 86400)
	const rows: [number, string, Role, string | null, number][] = []
	const seen = new Set<string>()
	const add = (p: any, role: Role, note: string | null, ord: number) => {
		const k = `${p.id}:${role}`
		if (!p?.id || !p.name || seen.has(k)) return
		seen.add(k)
		rows.push([p.id, String(p.name).slice(0, 200), role, note ? String(note).slice(0, 200) : null, ord])
	}
	for (const r of ['director', 'photo', 'writer'] as Role[]) peopleInRole(cr, r).forEach((p, i) => add(p, r, r === 'writer' ? p.job : null, i))
	;((cr.cast ?? []) as any[]).slice(0, 15).forEach((p, i) => add(p, 'actor', p.character || null, i))
	const stmts = [c.env.DB.prepare(`DELETE FROM library_people WHERE tmdb_id = ? AND media_type = 'movie'`).bind(tmdbId)]
	// Inntil 14 rader per INSERT (7 bundne verdier per rad = 98; D1 tillater høyst 100)
	for (let i = 0; i < rows.length; i += 14) {
		const part = rows.slice(i, i + 14)
		stmts.push(
			c.env.DB.prepare(`INSERT OR IGNORE INTO library_people (tmdb_id, media_type, person_id, name, role, note, ord, name_key) VALUES ${part.map(() => "(?, 'movie', ?, ?, ?, ?, ?, ?)").join(', ')}`).bind(
				...part.flatMap((r) => [tmdbId, ...r, searchKey(r[1])]),
			),
		)
	}
	await c.env.DB.batch(stmts)
	return rows.length
}

// Nye eller rettede filmer får medvirkende med en gang (i bakgrunnen), så personsøket og «Vis i biblioteket»
// finner dem uten at «Hent medvirkende» må kjøres på nytt. Feiler det, tar «Hent medvirkende» dem senere.
export function peopleSoon(c: Ctx, tmdbId: number | null | undefined, mt: string) {
	if (!tmdbId || mt === 'tv') return
	const job = (async () => {
		const row = await c.env.DB.prepare(`SELECT 1 FROM library WHERE tmdb_id = ? AND media_type = ? AND people_at IS NULL LIMIT 1`).bind(tmdbId, mt).first()
		if (!row) return
		await fillPeople(c, tmdbId, mt)
		await c.env.DB.prepare(`UPDATE library SET people_at = datetime('now') WHERE tmdb_id = ? AND media_type = ?`).bind(tmdbId, mt).run()
	})().catch(() => {})
	try {
		c.executionCtx.waitUntil(job)
	} catch {}
}

// ---------- Film koblet til en TV-episode (f.eks. Small Axe) ----------
// Noen filmer finnes hos TMDB bare som en episode i en serie. Raden blir stående som egen film uten TMDB-id
// (tittel, år, regissør og cover fra biblioteket), og `library.episode` = '<serie-id>/<sesong>/<episode>'.
// Medvirkende lagres i `library_people` med `media_type = 'episode'` og `tmdb_id = library.id`.
export const EPISODE_RE = /^(\d+)\/(\d+)\/(\d+)$/
export function parseEpisode(v: unknown): [number, number, number] | null {
	const s = String(v ?? '').trim()
	const m = s.match(/tv\/(\d+)[^/]*\/season\/(\d+)\/episode\/(\d+)/) ?? s.match(EPISODE_RE)
	if (!m) return null
	const n = [Number(m[1]), Number(m[2]), Number(m[3])] as [number, number, number]
	return n[0] > 0 && n[1] >= 0 && n[2] > 0 ? n : null
}
export const episodeCredits = (c: Ctx, [tv, se, ep]: [number, number, number]) => tmdb(c, `/tv/${tv}/season/${se}/episode/${ep}`, { language: 'en-US', append_to_response: 'credits' }, 86400)

// Regi, foto, manus og skuespillere fra episoden (gjester først, så faste), samme regler som fillPeople
export async function fillEpisodePeople(c: Ctx, libId: number, d: any): Promise<number> {
	const crew = ((d.crew ?? d.credits?.crew ?? []) as any[])
	const cast = [...((d.guest_stars ?? d.credits?.guest_stars ?? []) as any[]), ...((d.credits?.cast ?? []) as any[])]
	const cr = { crew, cast }
	const rows: [number, string, Role, string | null, number][] = []
	const seen = new Set<string>()
	const add = (p: any, role: Role, note: string | null, ord: number) => {
		const k = `${p?.id}:${role}`
		if (!p?.id || !p.name || seen.has(k)) return
		seen.add(k)
		rows.push([p.id, String(p.name).slice(0, 200), role, note ? String(note).slice(0, 200) : null, ord])
	}
	for (const r of ['director', 'photo', 'writer'] as Role[]) peopleInRole(cr, r).forEach((p, i) => add(p, r, r === 'writer' ? p.job : null, i))
	cast.slice(0, 15).forEach((p, i) => add(p, 'actor', p.character || null, i))
	const stmts = [c.env.DB.prepare(`DELETE FROM library_people WHERE tmdb_id = ? AND media_type = 'episode'`).bind(libId)]
	for (let i = 0; i < rows.length; i += 14) {
		const part = rows.slice(i, i + 14)
		stmts.push(
			c.env.DB.prepare(`INSERT OR IGNORE INTO library_people (tmdb_id, media_type, person_id, name, role, note, ord, name_key) VALUES ${part.map(() => "(?, 'episode', ?, ?, ?, ?, ?, ?)").join(', ')}`).bind(
				...part.flatMap((r) => [libId, ...r, searchKey(r[1])]),
			),
		)
	}
	stmts.push(c.env.DB.prepare(`UPDATE library SET people_at = datetime('now') WHERE id = ?`).bind(libId))
	await c.env.DB.batch(stmts)
	return rows.length
}

// Legger `library_formats` på treff som finnes i biblioteket (samme TMDB-id og type), slik at klienten kan merke dem
// (flyttet fra src/ruter/sok.ts i punkt 222, brukes også av strømmekatalogen)
export async function withLibrary(c: Ctx, hits: Hit[]): Promise<(Hit & { library_formats: string | null; avg_rating: number | null; director: string | null; runtime: number | null })[]> {
	const ids = [...new Set(hits.map((h) => h.id))]
	if (!ids.length) return []
	// D1 tillater høyst 100 bundne parametere per spørring, så lange lister (f.eks. en regissør med over 100 filmer)
	// deles i bolker og kjøres som ett batch-kall.
	const chunks: number[][] = []
	for (let i = 0; i < ids.length; i += 90) chunks.push(ids.slice(i, i + 90))
	const marks = (n: number[]) => n.map(() => '?').join(',')
	const stmts = [
		...chunks.map((n) =>
			c.env.DB.prepare(`SELECT tmdb_id, media_type, group_concat(${ownedFormats()}, '|') AS formats, MAX(director) AS director, MAX(runtime) AS runtime FROM library WHERE tmdb_id IN (${marks(n)}) GROUP BY tmdb_id, media_type`).bind(...n),
		),
		// Snittkarakter fra brukerne i appen (1–10), for filmer noen har gitt karakter
		...chunks.map((n) =>
			c.env.DB.prepare(`SELECT tmdb_id, media_type, ROUND(AVG(rating), 1) AS avg FROM ratings WHERE tmdb_id IN (${marks(n)}) GROUP BY tmdb_id, media_type`).bind(...n),
		),
	]
	const out = await c.env.DB.batch(stmts)
	const libRows = out.slice(0, chunks.length).flatMap((r) => r.results as { tmdb_id: number; media_type: string; formats: string; director: string | null; runtime: number | null }[])
	const avgRows = out.slice(chunks.length).flatMap((r) => r.results as { tmdb_id: number; media_type: string; avg: number }[])
	const byKey = new Map(libRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.formats]))
	const dirByKey = new Map(libRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.director]))
	const rtByKey = new Map(libRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.runtime]))
	const avgByKey = new Map(avgRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.avg]))
	return hits.map((h) => ({ ...h, library_formats: byKey.get(`${h.media_type}:${h.id}`) ?? null, avg_rating: avgByKey.get(`${h.media_type}:${h.id}`) ?? null, director: dirByKey.get(`${h.media_type}:${h.id}`) || null, runtime: rtByKey.get(`${h.media_type}:${h.id}`) || null }))
}
