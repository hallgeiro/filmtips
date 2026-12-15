import type { Ctx } from './typer'
import { groupOf } from './sjangergrupper'

// ---------- Sjangre rettet av brukerne (punkt 246) ----------
// En rettelse ligger i `genre_edits` og gjelder for alle brukere. Den skrives også inn i `library.genres` og
// `film_info.genres`, der listene, filtrene og statistikken allerede leser sjangrene, så de trenger ingen endring.
// TMDB-henting («Hent filminfo») og CLZ-import skriver ikke over den: de bruker rettelsen i stedet (se under).
export const MAX_GENRES = 10
export const MAX_GENRE_LEN = 40

// Sjangrene som «A | B» (samme form som i library og film_info). Tomme, for lange og like navn tas bort.
export function cleanGenres(list: unknown): string[] | null {
	if (!Array.isArray(list)) return null
	const out: string[] = []
	for (const g of list) {
		const name = String(g ?? '').replace(/[|\s]+/g, ' ').trim()
		if (!name || name.length > MAX_GENRE_LEN) continue
		if (!out.some((x) => x.toLowerCase() === name.toLowerCase())) out.push(name)
	}
	return out.slice(0, MAX_GENRES)
}

export type GenreEdit = { genres: string; edited_by: string; edited_at: string }

export async function genreEdit(c: Ctx, kind: 'movie' | 'tv', id: number): Promise<GenreEdit | null> {
	return c.env.DB.prepare(`SELECT genres, edited_by, edited_at FROM genre_edits WHERE media_type = ? AND tmdb_id = ?`)
		.bind(kind, id)
		.first<GenreEdit>()
		.catch(() => null) // tabellen finnes ikke (ennå)
}

// Legger rettede sjangre inn igjen på bibliotekrader som har fått andre (etter CLZ-import, Plex-import eller «Legg til»)
export async function applyGenreEdits(c: Ctx) {
	await c.env.DB.prepare(
		`UPDATE library SET genres = (SELECT g.genres FROM genre_edits g WHERE g.media_type = library.media_type AND g.tmdb_id = library.tmdb_id)
		 WHERE tmdb_id IN (SELECT tmdb_id FROM genre_edits)
		   AND genres IS NOT (SELECT g.genres FROM genre_edits g WHERE g.media_type = library.media_type AND g.tmdb_id = library.tmdb_id)
		   AND EXISTS (SELECT 1 FROM genre_edits g WHERE g.media_type = library.media_type AND g.tmdb_id = library.tmdb_id)`,
	)
		.run()
		.catch(() => {})
	await applyGenreRules(c).catch(() => {}) // sjangre som er flyttet til tagger (punkt 258)
}

// ---------- Sjangre som skal være tagger eller fjernes (punkt 258) ----------
// Admin velger en sjanger (f.eks. «Criterion», som er et selskap) og flytter den til en tagg eller fjerner den. Regelen ligger i
// `genre_rules` og brukes på alt som finnes nå og på det som kommer senere (CLZ-/Plex-import, «Legg til», TMDB-henting og
// sjangerrettelser), så sjangeren ikke kommer tilbake.
export type GenreRule = { genre: string; tag: string | null } // tag null = sjangeren fjernes
let rulesCache: { at: number; rules: GenreRule[] } | null = null
export const forgetGenreRules = () => void (rulesCache = null)

export async function genreRules(c: Ctx): Promise<GenreRule[]> {
	if (rulesCache && Date.now() - rulesCache.at < 60_000) return rulesCache.rules
	const { results } = await c.env.DB.prepare(`SELECT genre, tag FROM genre_rules ORDER BY genre`)
		.all<GenreRule>()
		.catch(() => ({ results: [] as GenreRule[] })) // tabellen finnes ikke (ennå)
	rulesCache = { at: Date.now(), rules: results }
	return results
}

// «A | Criterion | B» → { genres: 'A | B', tags: ['Criterion'] }
// En sjanger som hører til en av de felles sjangrene (punkt 327), f.eks. «Film Noir» i Krim og thriller, blir tagg og
// erstattes av gruppens lagrede navn («Crime»), så filmen beholder sjangeren sin: «Film Noir | Drama» → «Crime | Drama» + tagg.
export function stripGenres(genres: string | null, rules: GenreRule[]): { genres: string; tags: string[] } {
	const tags: string[] = []
	const keep: string[] = []
	const add = (g: string) => keep.some((k) => k.toLowerCase() === g.toLowerCase()) || keep.push(g)
	for (const g of String(genres ?? '').split('|').map((x) => x.trim()).filter(Boolean)) {
		const rule = rules.find((r) => r.genre.toLowerCase() === g.toLowerCase())
		if (!rule) add(g)
		else {
			if (rule.tag) tags.push(rule.tag)
			const group = groupOf(g)
			if (group && rule.tag) add(group.names[0])
		}
	}
	return { genres: keep.join(' | '), tags }
}

// Bruker reglene på biblioteket, film_info og sjangerrettelsene. Bare radene som har en av sjangrene, leses.
// Gir antall filmer (rader) som ble endret.
export async function applyGenreRules(c: Ctx, only?: GenreRule[]): Promise<{ rows: number; tagged: number }> {
	const rules = only ?? (await genreRules(c))
	if (!rules.length) return { rows: 0, tagged: 0 }
	const db = c.env.DB
	const like = rules.map(() => `(' | ' || genres || ' | ') LIKE ?`).join(' OR ')
	const args = rules.map((r) => `% | ${r.genre} | %`)
	const stmts: D1PreparedStatement[] = []
	const tagSet = new Map<string, D1PreparedStatement>()
	const addTags = (kind: string, id: number | null, tags: string[]) => {
		if (!id) return
		for (const t of tags)
			tagSet.set(`${kind}:${id}:${t}`, db.prepare(`INSERT OR IGNORE INTO film_tags (media_type, tmdb_id, tag, added_by) VALUES (?, ?, ?, 'regel')`).bind(kind, id, t))
	}
	const [lib, fi, ed] = await Promise.all([
		db.prepare(`SELECT id, tmdb_id, media_type, genres FROM library WHERE ${like}`).bind(...args).all<{ id: number; tmdb_id: number | null; media_type: string; genres: string }>(),
		db.prepare(`SELECT tmdb_id, media_type, genres FROM film_info WHERE ${like}`).bind(...args).all<{ tmdb_id: number; media_type: string; genres: string }>(),
		db.prepare(`SELECT tmdb_id, media_type, genres FROM genre_edits WHERE ${like}`).bind(...args).all<{ tmdb_id: number; media_type: string; genres: string }>().catch(() => ({ results: [] as any[] })),
	])
	for (const r of lib.results) {
		const s = stripGenres(r.genres, rules)
		stmts.push(db.prepare(`UPDATE library SET genres = ? WHERE id = ?`).bind(s.genres || null, r.id))
		addTags(r.media_type, r.tmdb_id, s.tags)
	}
	for (const r of fi.results) {
		const s = stripGenres(r.genres, rules)
		stmts.push(db.prepare(`UPDATE film_info SET genres = ? WHERE media_type = ? AND tmdb_id = ?`).bind(s.genres, r.media_type, r.tmdb_id))
		addTags(r.media_type, r.tmdb_id, s.tags)
	}
	for (const r of ed.results) {
		const s = stripGenres(r.genres, rules)
		stmts.push(
			s.genres
				? db.prepare(`UPDATE genre_edits SET genres = ? WHERE media_type = ? AND tmdb_id = ?`).bind(s.genres, r.media_type, r.tmdb_id)
				: db.prepare(`DELETE FROM genre_edits WHERE media_type = ? AND tmdb_id = ?`).bind(r.media_type, r.tmdb_id),
		)
		addTags(r.media_type, r.tmdb_id, s.tags)
	}
	const all = [...stmts, ...tagSet.values()]
	for (let i = 0; i < all.length; i += 80) await db.batch(all.slice(i, i + 80))
	return { rows: lib.results.length + fi.results.length, tagged: tagSet.size }
}
