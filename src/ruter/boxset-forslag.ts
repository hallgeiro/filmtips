import { Hono } from 'hono'
import { myLib } from '../felles/bibliotek'
import { clzLabel } from '../felles/labelnavn'
import { imdbIdOf } from '../felles/matching'
import type { Bindings, Ctx } from '../felles/typer'
import { FORMATS } from './legg-til'
import { MAX_BOX } from './utgaver'

// ---------- Forslag til box set (punkt 435, CLZ-eksporten 2026-12-27) ----------
// Eieren: «Ta alle forslagene dine» og «Ta det fra min export». To kilder, og brukeren godkjenner hvert sett selv:
// 1. CLZ-filen brukeren importerer (feltet Box Set): settene leses i nettleseren og sendes hit etter importen.
// 2. Den felles listen `boxset_katalog` (fylles fra alle CLZ-importer, også de 117 settene i eierens fil) og box set som er
//    lagret i andre biblioteker: har brukeren minst to av filmene (samme TMDB-id eller IMDb-id), foreslås settet. Bare
//    navnet, label, format og hvilke filmer som hører til deles. Eieren 2026-12-27: Odd Harald skal få spørsmål om settene
//    ett om gangen, uten å være avhengig av at Hallgeir har lagret dem, og ikke bli spurt igjen om dem han har svart nei til.
// Svarene lagres i `boxset_svar` ('nei' = ikke spør igjen). Et godkjent forslag lagres med de vanlige rutene
// (POST /api/library/:id/boxset, eller /api/library/:id/to-boxset når et gammelt CLZ-box set står som egen film).

export type Forslag = {
	key: string // navnKey(navnet): samme sett fra CLZ-filen, den felles listen og andre biblioteker har samme nøkkel
	name: string
	label: string | null
	format: string
	library_ids: number[]
	films: { id: number; title: string; year: number }[]
	total: number // filmer i settet (i filen eller i det andre biblioteket)
	missing: string[] // filmer i settet som ikke ble funnet i biblioteket
	collection_id: number | null // gammelt CLZ-box set som egen film med samme navn (gjøres om til box set)
	from: string | null // eieren av box setet eller CLZ-filen forslaget kommer fra (kilde 2)
}

export const navnKey = (s: string | null | undefined) =>
	String(s ?? '')
		.toLowerCase()
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.replace(/\b(the|box ?set|collection|blu-?ray|4k|uhd|limited edition|le)\b/g, ' ')
		.replace(/[^\p{L}\p{N}]/gu, '')
// Samme sett når navnene er like, eller det ene begynner med det andre («Radical Japan: Survival and Desire - Six Films …»)
export const sammeNavn = (a: string, b: string) => {
	const x = navnKey(a)
	const y = navnKey(b)
	if (!x || !y) return false
	return x === y || (Math.min(x.length, y.length) >= 10 && (x.startsWith(y) || y.startsWith(x)))
}

const FORMAT_MAP: Record<string, string> = { 'blu-ray disc': 'Blu-ray', 'blu-ray': 'Blu-ray', '4k uhd': '4K UHD', dvd: 'DVD' }
const cleanFormat = (v: unknown) =>
	[...new Set(String(v ?? '').split('|').map((f) => FORMAT_MAP[f.trim().toLowerCase()] ?? f.trim()).filter((f) => FORMATS.includes(f) && f !== 'Digital'))].sort().join('|') || 'Blu-ray'

// Box set brukeren har fra før: navn og filmer
async function mineBoxset(c: Ctx, owner: string) {
	const { results } = await c.env.DB.prepare(
		`SELECT e.id, e.edition, f.library_id FROM library_editions e JOIN edition_films f ON f.edition_id = e.id
		 WHERE e.library_id IN (SELECT id FROM library WHERE owner = ?)`,
	)
		.bind(owner)
		.all<{ id: number; edition: string | null; library_id: number }>()
	const sets = new Map<number, { name: string; ids: Set<number> }>()
	for (const r of results) {
		const s = sets.get(r.id) ?? { name: r.edition ?? '', ids: new Set<number>() }
		s.ids.add(r.library_id)
		sets.set(r.id, s)
	}
	return [...sets.values()]
}
// Settet finnes fra før når et box set har samme navn, eller har alle filmene (minus én når det er minst tre; f.eks. når én
// av filmene står som egen DVD i biblioteket)
export const finnesFra = (have: { name: string; ids: Set<number> }[], name: string, ids: number[]) =>
	have.some((h) => {
		if (sammeNavn(h.name, name)) return true
		const inne = ids.filter((id) => h.ids.has(id)).length
		return ids.length > 0 && (inne === ids.length || (ids.length >= 3 && inne >= ids.length - 1))
	})
async function svarFor(c: Ctx, owner: string) {
	return new Set((await c.env.DB.prepare(`SELECT key FROM boxset_svar WHERE owner = ? AND svar = 'nei'`).bind(owner).all<{ key: string }>()).results.map((r) => r.key))
}

// Gamle CLZ-box set som står som egen film (collection = 1)
async function samlinger(c: Ctx, owner: string) {
	return (await c.env.DB.prepare(`SELECT id, title FROM library WHERE owner = ? AND collection = 1`).bind(owner).all<{ id: number; title: string }>()).results
}

const app = new Hono<{ Bindings: Bindings }>()

type KatalogFilm = { t: string; y: number; imdb: string; tmdb: number | null; mt: string | null }

// Kilde 1: settene i CLZ-filen. Body: { sets: [{ name, format, distributor, title_ext, tags, films: [{ title, year, imdb }] }] }
// (høyst 40 sett per kall). Filmene finnes på importtittel og år, ellers på IMDb-id. Settene lagres også i den felles
// listen (boxset_katalog), så andre biblioteker kan få dem foreslått. Et sett i listen endres bare av den som la det inn.
app.post('/api/library/boxset-forslag/clz', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const b = await c.req.json<{ sets?: any[] }>().catch(() => null)
	const sets = (Array.isArray(b?.sets) ? b!.sets.slice(0, 40) : [])
		.map((s) => ({
			name: String(s?.name ?? '').trim().slice(0, 150),
			format: cleanFormat(s?.format),
			label: clzLabel(s?.distributor, s?.title_ext, s?.tags),
			films: (Array.isArray(s?.films) ? s.films.slice(0, 200) : []).map((f: any) => ({
				title: String(f?.title ?? '').trim().slice(0, 200),
				year: Math.trunc(Number(f?.year)) || 0,
				imdb: imdbIdOf(f?.imdb),
			})) as { title: string; year: number; imdb: string }[],
		}))
		.filter((s) => s.name && navnKey(s.name) && s.films.length)
	const titles = [...new Set(sets.flatMap((s) => s.films.map((f) => f.title)))]
	const imdbs = [...new Set(sets.flatMap((s) => s.films.map((f) => f.imdb)).filter(Boolean))]
	const { results: rows } = await c.env.DB.prepare(
		`SELECT l.id, COALESCE(l.source_title, l.title) AS t, l.title, l.year, l.tmdb_id, l.media_type, i.imdb_id AS imdb FROM library l
		 LEFT JOIN imdb_ids i ON i.tmdb_id = l.tmdb_id AND i.media_type = l.media_type
		 WHERE l.owner = ? AND l.collection = 0 AND (COALESCE(l.source_title, l.title) IN (SELECT value FROM json_each(?)) OR i.imdb_id IN (SELECT value FROM json_each(?)))`,
	)
		.bind(owner, JSON.stringify(titles), JSON.stringify(imdbs))
		.all<{ id: number; t: string; title: string; year: number; tmdb_id: number | null; media_type: string; imdb: string | null }>()
	const have = await mineBoxset(c, owner)
	const coll = await samlinger(c, owner)
	const nei = await svarFor(c, owner)
	const forslag: Forslag[] = []
	const katalog: D1PreparedStatement[] = []
	for (const s of sets) {
		const films: Forslag['films'] = []
		const missing: string[] = []
		const kf: KatalogFilm[] = []
		for (const f of s.films) {
			const r = rows.find((r) => r.t === f.title && r.year === f.year) ?? (f.imdb ? rows.find((r) => r.imdb === f.imdb) : undefined)
			kf.push({ t: f.title, y: f.year, imdb: f.imdb || r?.imdb || '', tmdb: r?.tmdb_id ?? null, mt: r?.tmdb_id ? r.media_type : null })
			if (r && !films.some((x) => x.id === r.id)) films.push({ id: r.id, title: r.title, year: r.year })
			else if (!r) missing.push(f.year ? `${f.title} (${f.year})` : f.title)
		}
		const key = navnKey(s.name)
		katalog.push(
			c.env.DB.prepare(
				`INSERT INTO boxset_katalog (key, name, label, format, films, owner) VALUES (?, ?, ?, ?, ?, ?)
				 ON CONFLICT (key) DO UPDATE SET name = excluded.name, label = excluded.label, format = excluded.format, films = excluded.films, updated_at = datetime('now')
				 WHERE boxset_katalog.owner = excluded.owner`,
			).bind(key, s.name, s.label, s.format, JSON.stringify(kf), owner),
		)
		const ids = films.map((f) => f.id).slice(0, MAX_BOX + 1)
		if (!ids.length || nei.has(key) || finnesFra(have, s.name, ids)) continue
		forslag.push({
			key,
			name: s.name,
			label: s.label,
			format: s.format,
			library_ids: ids,
			films: films.slice(0, ids.length),
			total: s.films.length,
			missing,
			collection_id: coll.find((x) => sammeNavn(x.title, s.name))?.id ?? null,
			from: null,
		})
	}
	if (katalog.length) await c.env.DB.batch(katalog)
	return c.json({ forslag })
})

// Kilde 2: den felles listen og box set i andre biblioteker, der brukeren har minst to av filmene (eller alle, når settet
// har færre). Sett brukeren har svart nei på, eller har fra før, er med ikke.
type Sett = { key: string; name: string; label: string | null; format: string; from: string; films: KatalogFilm[] }
export async function forslagFor(c: Ctx, owner: string): Promise<Forslag[]> {
	const sett: Sett[] = []
	const kat = (await c.env.DB.prepare(`SELECT key, name, label, format, films, owner FROM boxset_katalog`).all<{ key: string; name: string; label: string | null; format: string; films: string; owner: string }>()).results
	for (const k of kat) {
		let films: KatalogFilm[] = []
		try {
			films = JSON.parse(k.films)
		} catch {}
		if (Array.isArray(films) && films.length) sett.push({ key: k.key, name: k.name, label: k.label, format: k.format, from: k.owner, films })
	}
	const { results } = await c.env.DB.prepare(
		`SELECT e.id AS eid, e.edition, e.label, e.format, lo.owner AS src, l.tmdb_id, l.media_type, l.title, l.year, i.imdb_id
		 FROM library_editions e JOIN library lo ON lo.id = e.library_id
		 JOIN edition_films f ON f.edition_id = e.id JOIN library l ON l.id = f.library_id
		 LEFT JOIN imdb_ids i ON i.tmdb_id = l.tmdb_id AND i.media_type = l.media_type
		 WHERE lo.owner <> ? AND e.edition IS NOT NULL AND e.edition <> ''
		 ORDER BY e.id, f.ord`,
	)
		.bind(owner)
		.all<{ eid: number; edition: string; label: string | null; format: string; src: string; tmdb_id: number | null; media_type: string; title: string; year: number; imdb_id: string | null }>()
	const lib = new Map<number, Sett>()
	for (const r of results) {
		const s = lib.get(r.eid) ?? { key: navnKey(r.edition), name: r.edition, label: r.label, format: r.format, from: r.src, films: [] }
		s.films.push({ t: r.title, y: r.year, imdb: r.imdb_id ?? '', tmdb: r.tmdb_id, mt: r.tmdb_id ? r.media_type : null })
		lib.set(r.eid, s)
	}
	sett.push(...[...lib.values()].filter((s) => s.key))
	if (!sett.length) return []
	const tmdbKeys = [...new Set(sett.flatMap((s) => s.films.filter((f) => f.tmdb).map((f) => `${f.mt}:${f.tmdb}`)))]
	const imdbs = [...new Set(sett.flatMap((s) => s.films.map((f) => f.imdb)).filter(Boolean))]
	const { results: mine } = await c.env.DB.prepare(
		`SELECT l.id, l.title, l.year, l.tmdb_id, l.media_type, i.imdb_id FROM library l
		 LEFT JOIN imdb_ids i ON i.tmdb_id = l.tmdb_id AND i.media_type = l.media_type
		 WHERE l.owner = ? AND l.collection = 0 AND l.tmdb_id IS NOT NULL
		 AND ((l.media_type || ':' || l.tmdb_id) IN (SELECT value FROM json_each(?)) OR i.imdb_id IN (SELECT value FROM json_each(?))) ORDER BY l.id`,
	)
		.bind(owner, JSON.stringify(tmdbKeys), JSON.stringify(imdbs))
		.all<{ id: number; title: string; year: number; tmdb_id: number; media_type: string; imdb_id: string | null }>()
	if (!mine.length) return []
	const byTmdb = new Map<string, (typeof mine)[number]>()
	const byImdb = new Map<string, (typeof mine)[number]>()
	for (const m of mine) {
		if (!byTmdb.has(`${m.media_type}:${m.tmdb_id}`)) byTmdb.set(`${m.media_type}:${m.tmdb_id}`, m)
		if (m.imdb_id && !byImdb.has(m.imdb_id)) byImdb.set(m.imdb_id, m)
	}
	const have = await mineBoxset(c, owner)
	const coll = await samlinger(c, owner)
	const nei = await svarFor(c, owner)
	const out: Forslag[] = []
	for (const s of sett) {
		if (nei.has(s.key)) continue
		const got = s.films.map((f) => (f.tmdb ? byTmdb.get(`${f.mt}:${f.tmdb}`) : undefined) ?? (f.imdb ? byImdb.get(f.imdb) : undefined))
		const ids = [...new Set(got.filter(Boolean).map((m) => m!.id))].slice(0, MAX_BOX + 1)
		if (ids.length < Math.min(2, s.films.length) || finnesFra(have, s.name, ids)) continue
		const f: Forslag = {
			key: s.key,
			name: s.name,
			label: s.label,
			format: s.format,
			library_ids: ids,
			films: ids.map((id) => mine.find((m) => m.id === id)!).map((m) => ({ id: m.id, title: m.title, year: m.year })),
			total: s.films.length,
			missing: s.films.filter((_, i) => !got[i]).map((f) => (f.y ? `${f.t} (${f.y})` : f.t)),
			collection_id: coll.find((x) => sammeNavn(x.title, s.name))?.id ?? null,
			from: s.from === owner ? null : s.from,
		}
		// Samme sett i flere kilder: behold det med flest av brukerens filmer
		const i = out.findIndex((o) => o.key === f.key)
		if (i < 0) out.push(f)
		else if (out[i].library_ids.length < ids.length) out[i] = f
	}
	return out.sort((a, b) => b.library_ids.length / b.total - a.library_ids.length / a.total || a.name.localeCompare(b.name, 'nb'))
}

app.get('/api/library/boxset-forslag', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ forslag: [] })
	return c.json({ forslag: await forslagFor(c, owner) })
})

// Svar på et forslag: { key, svar: 'nei' | 'ja' }. 'nei' = ikke spør igjen; 'ja' lagres når settet er lagt inn.
app.post('/api/library/boxset-forslag/svar', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN for å endre biblioteket ditt' }, 403)
	const b = await c.req.json<{ key?: string; svar?: string }>().catch(() => null)
	const key = String(b?.key ?? '').slice(0, 200)
	const svar = b?.svar === 'ja' ? 'ja' : b?.svar === 'nei' ? 'nei' : ''
	if (!key || !svar) return c.json({ error: 'Ugyldig svar' }, 400)
	await c.env.DB.prepare(`INSERT INTO boxset_svar (owner, key, svar) VALUES (?, ?, ?) ON CONFLICT (owner, key) DO UPDATE SET svar = excluded.svar, created_at = datetime('now')`)
		.bind(owner, key, svar)
		.run()
	return c.json({ ok: true })
})

export default app
