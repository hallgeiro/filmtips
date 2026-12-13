import type { Ctx } from './typer'

// Karakter 1–10 i halve steg (10 stjerner med halve). Kolonnen er INTEGER, men SQLite/D1 lagrer 7.5 som desimaltall og CHECK 1–10 holder.
export const validRating = (r: number) => Number.isInteger(r * 2) && r >= 1 && r <= 10

// «Vil se» kan også ha filmer man har sett (for å se dem igjen). Filmen fjernes fra «Vil se» når
// (a) den blir sett for første gang (ingen «sett» eller karakter fra før), eller
// (b) det kommer en visning med dato samme dag eller etter at filmen ble lagt på listen (`sinceDay`, YYYY-MM-DD).
// Må kjøres FØR raden i seen_films legges inn (i samme batch), ellers ser (a) filmen som sett allerede.
export const unwantStmt = (c: Ctx, tmdb_id: number, media_type: string, username: string, sinceDay: string | null = null) =>
	c.env.DB.prepare(
		`DELETE FROM watchlist WHERE tmdb_id = ?1 AND media_type = ?2 AND username = ?3 AND (
		   (NOT EXISTS (SELECT 1 FROM seen_films s WHERE s.tmdb_id = ?1 AND s.media_type = ?2 AND s.username = ?3)
		    AND NOT EXISTS (SELECT 1 FROM ratings r WHERE r.tmdb_id = ?1 AND r.media_type = ?2 AND r.username = ?3))
		   OR (?4 IS NOT NULL AND substr(added_at, 1, 10) <= ?4))`,
	).bind(tmdb_id, media_type, username, sinceDay)

// Å gi karakter regnes alltid som å ha sett filmen
// Merker som sett, og fjerner filmen fra personens «Vil se» hvis den ikke var sett før (som Letterboxd).
// Står en film man alt har sett på «Vil se», blir den stående til man legger inn en ny visning.
export const markSeen = (c: Ctx, f: { tmdb_id: number; media_type: string; title: string; year: string | null; poster_path: string | null; username: string }) =>
	c.env.DB.batch([
		unwantStmt(c, f.tmdb_id, f.media_type, f.username),
		c.env.DB.prepare(`INSERT OR IGNORE INTO seen_films (tmdb_id, media_type, title, year, poster_path, username) VALUES (?, ?, ?, ?, ?, ?)`).bind(
			f.tmdb_id,
			f.media_type,
			f.title,
			f.year,
			f.poster_path,
			f.username,
		),
	])
export const yearOf = (v: unknown) => String(v ?? '').trim().slice(0, 4) || null
// Hvordan filmen ble sett (valgfritt)
export const SEEN_HOW = ['kino', 'streaming', 'bluray', '4k', 'dvd', 'fil', 'tv', 'annet']
