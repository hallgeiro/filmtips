import { getIdentity, isAdmin } from './tilgang'
import type { Ctx } from './typer'

// Største liste (punkt 217: var 200, så IMDb Top 250 og andre store Letterboxd-lister ble kuttet uten at det var tydelig).
// Filmene lagres og flyttes med én spørring (json_each), så antallet påvirker ikke hvor mange D1-kall som trengs.
export const MAX_LIST_ITEMS = 1000
export type ListRow = { id: number; username: string; title: string; description: string | null; ranked: number; created_at: string; updated_at: string }

export const getList = (c: Ctx, id: number) => c.env.DB.prepare(`SELECT * FROM film_lists WHERE id = ?`).bind(id).first<ListRow>()
// Eier eller admin kan endre en liste
export async function canEditList(c: Ctx, list: ListRow): Promise<boolean> {
	return (await isAdmin(c)) || (await getIdentity(c)) === list.username
}
// Medlemmer (samarbeid): kan legge til, fjerne og flytte filmer, men ikke endre navn, slette eller styre medlemmer
export const listMembers = async (c: Ctx, id: number): Promise<string[]> =>
	(await c.env.DB.prepare(`SELECT username FROM film_list_members WHERE list_id = ? ORDER BY added_at, username`).bind(id).all<{ username: string }>()).results.map((r) => r.username)
export async function canEditItems(c: Ctx, list: ListRow): Promise<boolean> {
	if (await canEditList(c, list)) return true
	const me = await getIdentity(c)
	return !!me && (await listMembers(c, list.id)).includes(me)
}
export const touchList = (c: Ctx, id: number) => c.env.DB.prepare(`UPDATE film_lists SET updated_at = datetime('now') WHERE id = ?`).bind(id).run()

export function listFields(b: { title?: unknown; description?: unknown; ranked?: unknown }): { title: string; description: string | null; ranked: number } | string {
	const title = String(b.title ?? '').trim()
	const description = String(b.description ?? '').trim()
	if (!title) return 'Gi listen et navn'
	if (title.length > 100) return 'Navnet er for langt (maks 100 tegn)'
	if (description.length > 500) return 'Beskrivelsen er for lang (maks 500 tegn)'
	return { title, description: description || null, ranked: b.ranked ? 1 : 0 }
}

type NewItem = { tmdb_id: number; media_type: string; title: string; year: string | null; poster_path: string | null }
// Legger filmene inn i listen med posisjon 1, 2, 3 … i én spørring (dubletter hoppes over av UNIQUE)
export const insertListItems = (db: D1Database, listId: number, items: NewItem[]) =>
	db
		.prepare(
			`INSERT OR IGNORE INTO film_list_items (list_id, tmdb_id, media_type, title, year, poster_path, position)
			 SELECT ?, value ->> 'tmdb_id', value ->> 'media_type', value ->> 'title', value ->> 'year', value ->> 'poster_path', key + 1
			 FROM json_each(?) ORDER BY key`,
		)
		.bind(listId, JSON.stringify(items.map((m) => ({ tmdb_id: m.tmdb_id, media_type: m.media_type, title: m.title, year: m.year, poster_path: m.poster_path }))))
		.run()
