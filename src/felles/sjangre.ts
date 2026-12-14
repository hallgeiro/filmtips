import type { Ctx } from './typer'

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
}
