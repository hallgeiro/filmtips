import { getIdentity, isAdmin } from './tilgang'
import type { Ctx } from './typer'

export const MAX_LIST_ITEMS = 200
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
