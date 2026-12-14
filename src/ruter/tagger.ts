import { Hono } from 'hono'
import { actAs } from '../felles/tilgang'
import type { Bindings } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Tagger på filmer (punkt 254) ----------
// Appens egne merkelapper ved siden av sjangrene, f.eks. «Director's cut» (eieren 2026-12-14). Felles for alle brukere,
// og alle innloggede kan sette dem. Brukes som filter over listene og i Bibliotek (`tags` i filmInfoCols og library).
export const MAX_TAGS = 20
export const MAX_TAG_LEN = 40

const kindOf = (v: string) => (v === 'tv' ? 'tv' : v === 'movie' ? 'movie' : null)

// Taggene som «A | B»: tomme, for lange og like navn (uansett stor/liten bokstav) tas bort
export function cleanTags(list: unknown): string[] | null {
	if (!Array.isArray(list)) return null
	const out: string[] = []
	for (const t of list) {
		const name = String(t ?? '').replace(/[|\s]+/g, ' ').trim()
		if (!name || name.length > MAX_TAG_LEN) continue
		if (!out.some((x) => x.toLowerCase() === name.toLowerCase())) out.push(name)
	}
	return out.slice(0, MAX_TAGS)
}

// Alle taggene i appen med antall filmer
app.get('/api/tags', async (c) => {
	const { results } = await c.env.DB.prepare(`SELECT tag AS name, COUNT(*) AS n FROM film_tags GROUP BY tag ORDER BY n DESC, tag`).all<{ name: string; n: number }>()
	return c.json({ tags: results })
})

app.get('/api/tags/:kind/:id', async (c) => {
	const kind = kindOf(c.req.param('kind'))
	const id = Number(c.req.param('id'))
	if (!kind || !Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	const { results } = await c.env.DB.prepare(`SELECT tag FROM film_tags WHERE media_type = ? AND tmdb_id = ? ORDER BY added_at, tag`)
		.bind(kind, id)
		.all<{ tag: string }>()
	return c.json({ tags: results.map((r) => r.tag) })
})

// Sett taggene for en film: { username, tags: ['Director\'s cut'] }. Tom liste fjerner alle.
app.put('/api/tags/:kind/:id', async (c) => {
	const kind = kindOf(c.req.param('kind'))
	const id = Number(c.req.param('id'))
	if (!kind || !Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	const b = await c.req.json<{ username?: string; tags?: unknown }>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const tags = cleanTags(b.tags)
	if (!tags) return c.json({ error: 'Taggene mangler' }, 400)
	// Samme tagg som finnes fra før med annen stor/liten bokstav, skrives som den som finnes
	const { results: known } = await c.env.DB.prepare(`SELECT DISTINCT tag FROM film_tags`).all<{ tag: string }>()
	const list = tags.map((t) => known.find((k) => k.tag.toLowerCase() === t.toLowerCase())?.tag ?? t)
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM film_tags WHERE media_type = ? AND tmdb_id = ? AND tag NOT IN (SELECT value FROM json_each(?))`).bind(kind, id, JSON.stringify(list)),
		...list.map((t) => c.env.DB.prepare(`INSERT OR IGNORE INTO film_tags (media_type, tmdb_id, tag, added_by) VALUES (?, ?, ?, ?)`).bind(kind, id, t, who.user)),
	])
	const { results } = await c.env.DB.prepare(`SELECT tag FROM film_tags WHERE media_type = ? AND tmdb_id = ? ORDER BY added_at, tag`)
		.bind(kind, id)
		.all<{ tag: string }>()
	return c.json({ ok: true, tags: results.map((r) => r.tag) })
})

export default app
