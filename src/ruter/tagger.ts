import { Hono } from 'hono'
import { actAs } from '../felles/tilgang'
import type { Bindings } from '../felles/typer'
import { ALLE_TAGGER, labelTagger } from '../felles/alletagger'
import { fellesNavn } from '../felles/labelnavn'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Tagger på filmer (punkt 254) ----------
// Appens egne merkelapper ved siden av sjangrene, f.eks. «Director's cut» (eieren 2026-12-14). Felles for alle brukere,
// og alle innloggede kan sette dem. Brukes som filter over listene og i Bibliotek (`tags` i filmInfoCols og library).
export const MAX_TAGS = 20
export const MAX_TAG_LEN = 40

const kindOf = (v: string) => (v === 'tv' ? 'tv' : v === 'movie' ? 'movie' : null)

// Taggene til én film: tags = alle (lagrede først, så labelene), labels = de som kommer fra labelfeltene (punkt 440)
async function taggerTil(db: D1Database, kind: 'movie' | 'tv', id: number): Promise<{ tags: string[]; labels: string[] }> {
	const [lagret, fraLabel] = await db.batch<{ tag: string }>([
		db.prepare(`SELECT tag FROM film_tags WHERE media_type = ? AND tmdb_id = ? ORDER BY added_at, tag`).bind(kind, id),
		// kind og id er sjekket (kindOf og heltall), så de kan stå i SQL-en; labelTagger bruker dem i hver del
		db.prepare(`SELECT DISTINCT tag FROM (${labelTagger((l) => `${l}.media_type = '${kind}' AND ${l}.tmdb_id = ${Math.trunc(id)}`, '')}) ORDER BY tag`),
	])
	const tags = lagret.results.map((r) => r.tag)
	const labels = fraLabel.results.map((r) => r.tag).filter(Boolean)
	for (const l of labels) if (!tags.includes(l)) tags.push(l)
	return { tags, labels }
}

// Taggene som «A | B»: tomme, for lange og like navn (uansett stor/liten bokstav) tas bort. En tagg som er en variant av
// en label, får labelens felles navn («Radiance» → «Radiance Films», punkt 440, samme regler som labelene i punkt 432).
export function cleanTags(list: unknown): string[] | null {
	if (!Array.isArray(list)) return null
	const out: string[] = []
	for (const t of list) {
		const name = fellesNavn(String(t ?? '').replace(/[|\s]+/g, ' ').trim())
		if (!name || name.length > MAX_TAG_LEN) continue
		if (!out.some((x) => x.toLowerCase() === name.toLowerCase())) out.push(name)
	}
	return out.slice(0, MAX_TAGS)
}

// Alle taggene i appen med antall filmer, også labelene (punkt 440)
app.get('/api/tags', async (c) => {
	const { results } = await c.env.DB.prepare(`SELECT tag AS name, COUNT(*) AS n FROM ${ALLE_TAGGER} GROUP BY tag ORDER BY n DESC, tag`).all<{ name: string; n: number }>()
	return c.json({ tags: results })
})

app.get('/api/tags/:kind/:id', async (c) => {
	const kind = kindOf(c.req.param('kind'))
	const id = Number(c.req.param('id'))
	if (!kind || !Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	return c.json(await taggerTil(c.env.DB, kind, id))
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
	const { results: known } = await c.env.DB.prepare(`SELECT DISTINCT tag FROM ${ALLE_TAGGER}`).all<{ tag: string }>()
	// Labelene til filmen er tagger av seg selv (punkt 440) og lagres ikke i film_tags. De kan ikke fjernes her, og en
	// lagret tagg med samme navn som en av labelene (f.eks. Criterion fra sjangerregelen) blir stående.
	const { labels } = await taggerTil(c.env.DB, kind, id)
	const erLabel = (t: string) => labels.some((l) => l.toLowerCase() === t.toLowerCase())
	const valgt = tags.map((t) => known.find((k) => k.tag.toLowerCase() === t.toLowerCase())?.tag ?? t)
	const list = valgt.filter((t) => !erLabel(t))
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM film_tags WHERE media_type = ? AND tmdb_id = ? AND tag NOT IN (SELECT value FROM json_each(?))`).bind(kind, id, JSON.stringify([...list, ...labels])),
		...list.map((t) => c.env.DB.prepare(`INSERT OR IGNORE INTO film_tags (media_type, tmdb_id, tag, added_by) VALUES (?, ?, ?, ?)`).bind(kind, id, t, who.user)),
	])
	return c.json({ ok: true, ...(await taggerTil(c.env.DB, kind, id)) })
})

export default app
