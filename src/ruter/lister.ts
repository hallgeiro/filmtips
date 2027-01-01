import { byTitle } from '../felles/tittelsortering'
import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { ownedFormats } from '../felles/bibliotek'
import { fillDirectors, filmInfoCols, filmInfoJoin } from '../felles/filminfo'
import { canEditItems, canEditList, getList, LIST_CATEGORIES, insertListItems, listFields, listMembers, MAX_LIST_ITEMS, touchList } from '../felles/lister'
import type { ListRow } from '../felles/lister'
import { actAs, getIdentity, getUsers } from '../felles/tilgang'
import { POSTER_RE } from '../felles/tmdb'
import type { Ctx } from '../felles/typer'
import { fyllUtgaveomslag } from '../felles/utgaveomslag'
import { velgBoksomslag } from '../felles/boksomslag'
import type { BoksKandidat } from '../felles/boksomslag'
import { lesWikiLenke, wikiFraLenke } from '../felles/wikipedia'

const app = new Hono<{ Bindings: Bindings }>()

app.get('/api/lists', async (c) => {
	// Valgfritt ?tmdb_id=&media_type= gir `has_item`, `item_id` og `item_rank` (plass i listen) per liste (finnes filmen allerede i listen?)
	const tmdbId = Number(c.req.query('tmdb_id')) || 0
	const mediaType = c.req.query('media_type') === 'tv' ? 'tv' : 'movie'
	const { results } = await c.env.DB.prepare(
		`SELECT l.*, (SELECT COUNT(*) FROM film_list_items i WHERE i.list_id = l.id) AS item_count,
		        (SELECT group_concat(m.username, '|') FROM film_list_members m WHERE m.list_id = l.id) AS members,
		        EXISTS (SELECT 1 FROM film_list_items i WHERE i.list_id = l.id AND i.tmdb_id = ? AND i.media_type = ?) AS has_item,
		        (SELECT i.id FROM film_list_items i WHERE i.list_id = l.id AND i.tmdb_id = ? AND i.media_type = ?) AS item_id,
		        (SELECT COUNT(*) + 1 FROM film_list_items j WHERE j.list_id = l.id
		           AND j.position < (SELECT i.position FROM film_list_items i WHERE i.list_id = l.id AND i.tmdb_id = ? AND i.media_type = ?)) AS item_rank
		 FROM film_lists l ORDER BY l.updated_at DESC, l.id DESC LIMIT 5000`,
	)
		.bind(tmdbId, mediaType, tmdbId, mediaType, tmdbId, mediaType)
		.all<ListRow & { item_count: number; members: string | null; has_item: number; item_id: number | null; item_rank: number }>()
	// De fire første plakatene per liste, til forhåndsvisning i Lister. Filmvinduet (med tmdb_id) bruker dem ikke, så de hoppes
	// over der. Med ROW_NUMBER leses hver rad én gang; den gamle varianten talte rader foran hver rad og leste 1,8 millioner
	// rader (over 200 ms) med festivallistene (punkt 571).
	const { results: posters } = tmdbId
		? { results: [] as { list_id: number; poster_path: string }[] }
		: await c.env.DB.prepare(
				`SELECT list_id, poster_path FROM (
				   SELECT list_id, poster_path, position, ROW_NUMBER() OVER (PARTITION BY list_id ORDER BY position) AS rn
				   FROM film_list_items WHERE poster_path IS NOT NULL)
				 WHERE rn <= 4 ORDER BY list_id, position`,
			).all<{ list_id: number; poster_path: string }>()
	const byList = new Map<number, string[]>()
	for (const p of posters) byList.set(p.list_id, [...(byList.get(p.list_id) ?? []), p.poster_path])
	// Bokslister (kategori «… / Bokser», punkt 593 og 607): vis forsiden til samme box set i et bibliotek over plakatene.
	// Kandidatene er alle utgaver (også enkeltutgaver) som inneholder minst én av listens filmer; velgBoksomslag velger.
	const { results: kandidater } = tmdbId
		? { results: [] as BoksKandidat[] }
		: await c.env.DB.prepare(
				`SELECT i.list_id, b.edition_id, COUNT(DISTINCT i.id) AS hits,
				        (SELECT COUNT(*) FROM film_list_items x WHERE x.list_id = i.list_id) AS n,
				        e.edition, e.label, e.format
				 FROM film_list_items i
				 JOIN film_lists fl ON fl.id = i.list_id AND fl.category LIKE '% / Bokser'
				 JOIN library lb ON lb.tmdb_id = i.tmdb_id AND lb.media_type = i.media_type
				 JOIN (SELECT edition_id, library_id FROM edition_films UNION SELECT id, library_id FROM library_editions) b
				   ON b.library_id = lb.id
				 JOIN library_editions e ON e.id = b.edition_id
				 GROUP BY i.list_id, b.edition_id`,
			).all<BoksKandidat>()
	const titler = new Map(results.map((l) => [l.id, l.title]))
	const perListe = new Map<number, BoksKandidat[]>()
	for (const k of kandidater) perListe.set(k.list_id, [...(perListe.get(k.list_id) ?? []), k])
	const boks = new Map<number, string>()
	for (const [id, ks] of perListe) {
		const eid = velgBoksomslag(titler.get(id) ?? '', ks)
		if (eid) boks.set(id, `/api/library/editions/${eid}/front`)
	}
	return c.json({
		results: results.map((l) => ({ ...l, members: l.members ? String(l.members).split('|') : [], posters: byList.get(l.id) ?? [], box_cover: boks.get(l.id) ?? null })),
	})
})

app.post('/api/lists', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const f = listFields(b)
	if (typeof f === 'string') return c.json({ error: f }, 400)
	// Nye lister lages alltid åpne; de låses etterpå med «Rediger» når filmene er på plass (punkt 279)
	const res = await c.env.DB.prepare(`INSERT INTO film_lists (username, title, description, ranked) VALUES (?, ?, ?, ?)`)
		.bind(who.user, f.title, f.description, f.ranked)
		.run()
	return c.json({ ok: true, id: res.meta.last_row_id }, 201)
})

// Felles «Best 2026»: lister med samme navn fra flere lister slås sammen til en levende, rangert visning.
// Poeng per liste: plass 1 = 1, synker jevnt til 1/N for siste plass (uordnet liste gir 0,5), pluss 0,25 per liste filmen er med på.
// Plassering teller mest, men en film som er på flere lister vinner over en som bare er nr. 1 på én.
export const COMBINED_VOTE_BONUS = 0.25
export async function combinedLists(c: Ctx) {
	const { results: lists } = await c.env.DB.prepare(`SELECT id, username, title, ranked FROM film_lists`).all<{ id: number; username: string; title: string; ranked: number }>()
	const { results: rows } = await c.env.DB.prepare(
		`SELECT list_id, tmdb_id, media_type, title, year, poster_path, position FROM film_list_items ORDER BY list_id, position, id`,
	).all<{ list_id: number; tmdb_id: number; media_type: string; title: string; year: string | null; poster_path: string | null; position: number }>()
	const { results: mem } = await c.env.DB.prepare(`SELECT list_id, username FROM film_list_members`).all<{ list_id: number; username: string }>()
	const itemsByList = new Map<number, typeof rows>()
	for (const r of rows) itemsByList.set(r.list_id, [...(itemsByList.get(r.list_id) ?? []), r])
	const membersByList = new Map<number, string[]>()
	for (const m of mem) membersByList.set(m.list_id, [...(membersByList.get(m.list_id) ?? []), m.username])

	const groups = new Map<string, typeof lists>()
	for (const l of lists) {
		const key = normListTitle(l.title)
		if (key) groups.set(key, [...(groups.get(key) ?? []), l])
	}
	const out = []
	for (const [key, ls] of groups) {
		const withItems = ls.filter((l) => (itemsByList.get(l.id)?.length ?? 0) > 0)
		if (withItems.length < 2) continue
		type Film = { tmdb_id: number; media_type: string; title: string; year: string | null; poster_path: string | null; genres: string | null; score: number; lists: number; places: { user: string; place: number | null }[] }
		const films = new Map<string, Film>()
		for (const l of withItems) {
			const items = itemsByList.get(l.id) ?? []
			const n = items.length
			items.forEach((it, idx) => {
				const k = `${it.media_type}:${it.tmdb_id}`
				const f = films.get(k) ?? { tmdb_id: it.tmdb_id, media_type: it.media_type, title: it.title, year: it.year, poster_path: it.poster_path, genres: null, score: 0, lists: 0, places: [] }
				f.score += (l.ranked ? (n - idx) / n : 0.5) + COMBINED_VOTE_BONUS
				f.lists += 1
				f.places.push({ user: [l.username, ...(membersByList.get(l.id) ?? [])].join(' + '), place: l.ranked ? idx + 1 : null })
				if (!f.poster_path && it.poster_path) f.poster_path = it.poster_path
				films.set(k, f)
			})
		}
		const ranked = [...films.values()]
			.map((f) => ({ ...f, score: Math.round(f.score * 100) / 100 }))
			.sort((a, b) => b.score - a.score || b.lists - a.lists || byTitle(a.title, b.title))
		out.push({
			key,
			title: withItems[0].title.trim(),
			list_count: withItems.length,
			contributors: [...new Set(withItems.flatMap((l) => [l.username, ...(membersByList.get(l.id) ?? [])]))],
			film_count: ranked.length,
			films: ranked,
		})
	}
	out.sort((a, b) => b.list_count - a.list_count || a.title.localeCompare(b.title))
	return out
}
export const normListTitle = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ')

app.get('/api/lists/combined', async (c) => {
	const out = (await combinedLists(c)).map((g) => ({ ...g, films: g.films.slice(0, 100) }))
	await fillDirectors(c, out.flatMap((g) => g.films))
	return c.json({ results: out })
})

// Lagre en fellesliste som en vanlig, rangert liste (et øyeblikksbilde som ikke endres når de andre listene endres).
// Navnet må være et annet enn fellesnavnet, ellers ville den nye listen selv bli slått sammen med de andre.
app.post('/api/lists/combined/save', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const g = (await combinedLists(c)).find((x) => x.key === String(b.key ?? ''))
	if (!g) return c.json({ error: 'Felleslisten finnes ikke lenger' }, 404)
	const f = listFields({ title: b.title, description: b.description, ranked: true })
	if (typeof f === 'string') return c.json({ error: f }, 400)
	if (normListTitle(f.title) === g.key) return c.json({ error: 'Velg et annet navn enn felleslisten, ellers blir den slått sammen med de andre' }, 400)
	const res = await c.env.DB.prepare(`INSERT INTO film_lists (username, title, description, ranked) VALUES (?, ?, ?, 1)`)
		.bind(who.user, f.title, f.description)
		.run()
	const listId = res.meta.last_row_id
	const films = g.films.slice(0, MAX_LIST_ITEMS)
	if (films.length) await insertListItems(c.env.DB, listId, films)
	return c.json({ ok: true, id: listId, count: films.length }, 201)
})

app.get('/api/lists/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	const { results } = await c.env.DB.prepare(
		`SELECT i.id, i.tmdb_id, i.media_type, i.title, i.year, i.poster_path, i.position, substr(i.added_at, 1, 10) AS added_day, i.edition,
		        i.genres AS egen_genres, i.director AS egen_director,
		        (SELECT ROUND(AVG(r.rating), 1) FROM ratings r WHERE r.tmdb_id = i.tmdb_id AND r.media_type = i.media_type) AS avg_rating,
		        ${filmInfoCols('i')}
		        (SELECT group_concat(${ownedFormats('l.')}, '|') FROM library l WHERE l.tmdb_id = i.tmdb_id AND l.media_type = i.media_type) AS library_formats
		 FROM film_list_items i ${filmInfoJoin('i')} WHERE i.list_id = ? ORDER BY i.position, i.id`,
	)
		.bind(id)
		.all<Record<string, unknown>>()
	// Filmer uten TMDB (punkt 502, tmdb_id under 0) har sjanger og regissør i selve listeraden
	for (const r of results) {
		if (Number(r.tmdb_id) < 0) Object.assign(r, { genres: r.egen_genres ?? null, director: r.egen_director ?? null })
		delete r.egen_genres
		delete r.egen_director
	}
	await fillDirectors(c, results)
	await fyllUtgaveomslag(c, results, id).catch(() => {}) // omslaget til utgaven (punkt 596)
	return c.json({ list, items: results, members: await listMembers(c, id), can_edit: await canEditItems(c, list), is_owner: await canEditList(c, list), max_items: MAX_LIST_ITEMS, categories: LIST_CATEGORIES })
})

app.patch('/api/lists/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	if (!(await canEditList(c, list))) return c.json({ error: 'Bare eieren kan endre listen' }, 403)
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const f = listFields(b)
	if (typeof f === 'string') return c.json({ error: f }, 400)
	// «Om listen» (punkt 486) endres bare når skjemaet sendte feltene, så eldre klienter ikke tømmer forklaringen
	const om = 'about' in b || 'about_url' in b
	await c.env.DB.prepare(
		`UPDATE film_lists SET title = ?, description = ?, ranked = ?, locked = ?, category = ?${om ? ', about = ?, about_url = ?' : ''}, updated_at = datetime('now') WHERE id = ?`,
	)
		.bind(...[f.title, f.description, f.ranked, f.locked, f.category, ...(om ? [f.about, f.about_url] : []), id])
		.run()
	return c.json({ ok: true })
})

// Bildet av en utgivelse i labelkatalogen (punkt 596), til omslaget på filmer i lister. Bare adressen som står i
// label_releases hentes, så ruten kan ikke brukes til å hente andre sider. Hurtigbufres i Cloudflare et døgn.
app.get('/api/label-bilde/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Ikke funnet' }, 404)
	const rad = await c.env.DB.prepare(`SELECT image FROM label_releases WHERE id = ?`).bind(id).first<{ image: string | null }>()
	const url = rad?.image && /^https:\/\//.test(rad.image) ? rad.image : null
	if (!url) return c.json({ error: 'Ikke funnet' }, 404)
	const svar = await fetch(url, { cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit).catch(() => null)
	const type = svar?.headers.get('content-type') ?? ''
	if (!svar?.ok || !/^image\//.test(type)) return c.json({ error: 'Ikke funnet' }, 404)
	return new Response(svar.body, { headers: { 'content-type': type, 'cache-control': 'private, max-age=86400' } })
})

// «Hent fra Wikipedia» i skjemaet for «Om listen» (punkt 486): innledningen til artikkelen bak lenken i Kilde-feltet.
// Bare den som kan endre listen; ingenting lagres før skjemaet lagres. Teksten er CC BY-SA, så klienten viser kilden.
app.get('/api/lists/:id/wikipedia', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	if (!(await canEditList(c, list))) return c.json({ error: 'Bare eieren kan endre listen' }, 403)
	const lenke = c.req.query('url') ?? ''
	if (!lesWikiLenke(lenke)) return c.json({ error: 'Lim inn en lenke til en artikkel på Wikipedia, f.eks. https://en.wikipedia.org/wiki/IMDb' }, 400)
	try {
		const o = await wikiFraLenke(lenke)
		if (!o) return c.json({ error: 'Fant ikke artikkelen på Wikipedia' }, 404)
		return c.json(o)
	} catch (e) {
		return c.json({ error: e instanceof Error ? e.message : 'Kunne ikke hente fra Wikipedia' }, 502)
	}
})

app.delete('/api/lists/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ ok: true, deleted: 0 })
	if (!(await canEditList(c, list))) return c.json({ error: 'Bare eieren kan slette listen' }, 403)
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM film_list_items WHERE list_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM film_list_members WHERE list_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM film_lists WHERE id = ?`).bind(id),
	])
	return c.json({ ok: true, deleted: 1 })
})

app.post('/api/lists/:id/items', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	if (!(await canEditItems(c, list))) return c.json({ error: 'Bare eieren og medlemmene kan legge til filmer' }, 403)
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	// Film uten TMDB (punkt 502): `egen: true` med tittel, år, regissør og sjanger. Den får et negativt tmdb_id, så den aldri
	// slås opp hos TMDB og ikke kolliderer med ekte filmer (UNIQUE list_id, tmdb_id, media_type).
	const egen = b.egen === true
	const title = String(b.title ?? '').trim().replace(/\s+/g, ' ')
	const media_type = !egen && b.media_type === 'tv' ? 'tv' : 'movie'
	const year = String(b.year ?? '').trim().slice(0, 4) || null
	const poster_path = !egen && typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	if (!title || title.length > 200) return c.json({ error: 'Ugyldig tittel' }, 400)
	if (year && !/^\d{4}$/.test(year)) return c.json({ error: 'Året må være fire sifre' }, 400)
	const director = egen ? String(b.director ?? '').trim().replace(/\s+/g, ' ').slice(0, 200) || null : null
	const genres = egen ? String(b.genres ?? '').split(/\s*[|,]\s*/).map((g) => g.trim()).filter(Boolean).slice(0, 5).join('|').slice(0, 200) || null : null
	let tmdb_id = Number(b.tmdb_id)
	if (egen) {
		const dup = await c.env.DB.prepare(`SELECT 1 AS x FROM film_list_items WHERE list_id = ? AND tmdb_id < 0 AND lower(title) = lower(?) AND IFNULL(year, '') = ?`)
			.bind(id, title, year ?? '')
			.first()
		if (dup) return c.json({ ok: true, added: 0 }, 201)
		const min = await c.env.DB.prepare(`SELECT MIN(tmdb_id) AS m FROM film_list_items`).first<{ m: number | null }>()
		tmdb_id = Math.min(min?.m ?? 0, 0) - 1
	} else if (!Number.isInteger(tmdb_id) || tmdb_id <= 0) return c.json({ error: 'Ugyldig film' }, 400)
	const count = await c.env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS maxpos FROM film_list_items WHERE list_id = ?`)
		.bind(id)
		.first<{ n: number; maxpos: number }>()
	if ((count?.n ?? 0) >= MAX_LIST_ITEMS) return c.json({ error: `Listen er full (maks ${MAX_LIST_ITEMS} filmer)` }, 400)
	const res = await c.env.DB.prepare(
		`INSERT OR IGNORE INTO film_list_items (list_id, tmdb_id, media_type, title, year, poster_path, position, genres, director) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(id, tmdb_id, media_type, title, year, poster_path, (count?.maxpos ?? 0) + 1, genres, director)
		.run()
	await touchList(c, id)
	return c.json({ ok: true, added: res.meta.changes }, 201)
})

app.delete('/api/lists/:id/items/:itemId', async (c) => {
	const id = Number(c.req.param('id'))
	const itemId = Number(c.req.param('itemId'))
	if (!Number.isInteger(id) || !Number.isInteger(itemId)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	if (!(await canEditItems(c, list))) return c.json({ error: 'Bare eieren og medlemmene kan endre listen' }, 403)
	await c.env.DB.prepare(`DELETE FROM film_list_items WHERE id = ? AND list_id = ?`).bind(itemId, id).run()
	await touchList(c, id)
	return c.json({ ok: true })
})

// Flytt en film ett steg opp eller ned
app.post('/api/lists/:id/items/:itemId/move', async (c) => {
	const id = Number(c.req.param('id'))
	const itemId = Number(c.req.param('itemId'))
	if (!Number.isInteger(id) || !Number.isInteger(itemId)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	if (!(await canEditItems(c, list))) return c.json({ error: 'Bare eieren og medlemmene kan endre listen' }, 403)
	const b = await c.req.json<{ direction?: string }>().catch(() => ({} as { direction?: string }))
	const dir = b.direction === 'up' ? -1 : b.direction === 'down' ? 1 : 0
	if (!dir) return c.json({ error: 'Ugyldig retning' }, 400)
	const { results } = await c.env.DB.prepare(`SELECT id FROM film_list_items WHERE list_id = ? ORDER BY position, id`).bind(id).all<{ id: number }>()
	const ids = results.map((r) => r.id)
	const i = ids.indexOf(itemId)
	const j = i + dir
	if (i < 0 || j < 0 || j >= ids.length) return c.json({ ok: true })
	;[ids[i], ids[j]] = [ids[j], ids[i]]
	// Én spørring for hele listen (før én per film, som ble mange D1-kall i store lister)
	await c.env.DB.prepare(`UPDATE film_list_items SET position = j.key + 1 FROM json_each(?) AS j WHERE film_list_items.id = j.value AND film_list_items.list_id = ?`)
		.bind(JSON.stringify(ids), id)
		.run()
	await touchList(c, id)
	return c.json({ ok: true })
})


// Samarbeid: eieren (eller admin) legger til og fjerner medlemmer. Et medlem kan også forlate listen selv.
app.post('/api/lists/:id/members', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	if (!(await canEditList(c, list))) return c.json({ error: 'Bare eieren kan invitere til listen' }, 403)
	const b = await c.req.json<{ username?: string }>().catch(() => ({} as { username?: string }))
	const user = String(b.username ?? '').trim()
	if (!getUsers(c.env).includes(user)) return c.json({ error: 'Ukjent navn' }, 400)
	if (user === list.username) return c.json({ error: 'Eieren er allerede med' }, 400)
	await c.env.DB.prepare(`INSERT OR IGNORE INTO film_list_members (list_id, username) VALUES (?, ?)`).bind(id, user).run()
	await touchList(c, id)
	return c.json({ ok: true, members: await listMembers(c, id) }, 201)
})

app.delete('/api/lists/:id/members/:username', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const list = await getList(c, id)
	if (!list) return c.json({ error: 'Listen finnes ikke' }, 404)
	const user = decodeURIComponent(c.req.param('username'))
	const me = await getIdentity(c)
	if (!(await canEditList(c, list)) && me !== user) return c.json({ error: 'Bare eieren kan fjerne medlemmer' }, 403)
	await c.env.DB.prepare(`DELETE FROM film_list_members WHERE list_id = ? AND username = ?`).bind(id, user).run()
	await touchList(c, id)
	return c.json({ ok: true, members: await listMembers(c, id) })
})

/* ---------- Filmkveld ---------- */


export default app
