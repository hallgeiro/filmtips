import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { ownedFormats } from '../felles/bibliotek'
import { actAs, getIdentity, getUsers, isAdmin } from '../felles/tilgang'
import { alleSperrer } from '../felles/omrader'
import { POSTER_RE } from '../felles/tmdb'
import { pushIBakgrunn } from '../felles/push'
import type { Ctx } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

export const MAX_WISHES = 3 // ønsker per person per kveld
export const RSVP_STATUSER = ['yes', 'maybe', 'no'] // påmelding til filmkveld

// ---------- Inviterte til filmkveld (punkt 167) ----------
// Den som oppretter en kveld kan velge hvem som er invitert (tabellen `night_invites`). Ingen rader = alle er invitert
// (slik er alle kvelder fra før). Andre ser verken kvelden, varselet eller ønskene: alle ruter under sjekker dette på
// serveren. Den som opprettet kvelden ser den alltid. Admin ser alle kvelder (eieren 2026-12-11: «som admin skal jeg
// kunne se alle filmkvelder»).
export const NIGHT_VISIBLE = `(NOT EXISTS (SELECT 1 FROM night_invites i WHERE i.night_id = n.id) OR n.created_by = ? OR EXISTS (SELECT 1 FROM night_invites i WHERE i.night_id = n.id AND i.username = ?))`

// Hvem filmkveldene vises for: navnet ditt, eller null for admin (ser alt)
export const nightViewer = async (c: Ctx) => ((await isAdmin(c)) ? null : getIdentity(c))

// Kvelden hvis den finnes og du kan se den, ellers null (samme svar for begge, så skjulte kvelder ikke avsløres)
export async function visibleNight<T = Record<string, unknown>>(c: Ctx, id: number): Promise<T | null> {
	if (!Number.isInteger(id)) return null
	const me = await nightViewer(c)
	if (!me) return c.env.DB.prepare(`SELECT * FROM movie_nights WHERE id = ?`).bind(id).first<T>()
	return c.env.DB.prepare(`SELECT n.* FROM movie_nights n WHERE n.id = ? AND ${NIGHT_VISIBLE}`).bind(id, me, me).first<T>()
}

export async function nightInvites(c: Ctx, id: number): Promise<string[]> {
	const { results } = await c.env.DB.prepare(`SELECT username FROM night_invites WHERE night_id = ? ORDER BY username`).bind(id).all<{ username: string }>()
	return results.map((r) => r.username)
}

// Gyldig invitasjonsliste fra klienten: null/ikke sendt = alle. Den som oppretter er alltid med. Er alle krysset av, regnes
// det som «alle» (ingen rader), så nye brukere også ser kvelden.
// Alle som kan være med på filmkvelder: brukerne uten de som ikke har tilgang til Filmkveld (punkt 263)
async function nightUsers(c: Ctx): Promise<string[]> {
	const off = await alleSperrer(c)
	return getUsers(c.env).filter((u) => !off[u]?.includes('nights'))
}

export function parseInvites(c: Ctx, raw: unknown, by: string | null): { invited: string[] } | { error: string } {
	if (raw === undefined || raw === null) return { invited: [] }
	if (!Array.isArray(raw)) return { error: 'Ugyldig liste over inviterte' }
	const users = getUsers(c.env)
	const set = new Set(raw.map((x) => String(x).trim()))
	for (const u of set) if (!users.includes(u)) return { error: `Ukjent navn: ${u}` }
	if (by) set.add(by)
	if (set.size < (by ? 2 : 1)) return { error: 'Velg minst én å invitere' }
	if (users.every((u) => set.has(u))) return { invited: [] }
	return { invited: users.filter((u) => set.has(u)) }
}

app.get('/api/nights', async (c) => {
	const me = await nightViewer(c)
	const { results } = await c.env.DB.prepare(
		`SELECT n.*, (SELECT COUNT(*) FROM wishes w WHERE w.night_id = n.id) AS wish_count,
		        (SELECT group_concat(i.username, '|') FROM night_invites i WHERE i.night_id = n.id) AS invited,
		        (SELECT w.title FROM wishes w WHERE w.id = n.winner_wish_id) AS winner_title,
		        (SELECT w.tmdb_id FROM wishes w WHERE w.id = n.winner_wish_id) AS winner_tmdb_id,
		        (SELECT w.poster_path FROM wishes w WHERE w.id = n.winner_wish_id) AS winner_poster,
		        (SELECT COUNT(*) FROM night_rsvps r WHERE r.night_id = n.id AND r.status = 'yes') AS yes_count,
		        (SELECT group_concat(r.username || ':' || r.status, '|') FROM night_rsvps r WHERE r.night_id = n.id) AS rsvps,
		        (SELECT group_concat(v.username, '|') FROM wish_votes v JOIN wishes w ON w.id = v.wish_id WHERE w.night_id = n.id) AS vote_users
		 FROM movie_nights n
		 ${me ? `WHERE ${NIGHT_VISIBLE}` : ''}
		 ORDER BY (n.status = 'open') DESC, CASE WHEN n.status = 'open' THEN n.date END ASC, n.date DESC`,
	)
		.bind(...(me ? [me, me] : []))
		.all<Record<string, unknown>>()
	return c.json({ results: results.map((n) => ({ ...n, invited: n.invited ? String(n.invited).split('|') : [] })) })
})

app.get('/api/nights/:id', async (c) => {
	const id = Number(c.req.param('id'))
	const night = await visibleNight(c, id)
	if (!night) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	const invited = await nightInvites(c, id)
	const { results } = await c.env.DB.prepare(
		`SELECT w.*, (SELECT group_concat(v.username, '|') FROM wish_votes v WHERE v.wish_id = w.id) AS voters,
		        (SELECT group_concat(${ownedFormats('l.')}, '|') FROM library l WHERE l.tmdb_id = w.tmdb_id AND l.media_type = 'movie') AS library_formats
		 FROM wishes w WHERE w.night_id = ?`,
	)
		.bind(id)
		.all<any>()
	const wishes = results
		.map((w) => ({ ...w, voters: w.voters ? String(w.voters).split('|') : [] }))
		.sort((a, b) => b.voters.length - a.voters.length || a.id - b.id)
	const rsvps = await c.env.DB.prepare(`SELECT username, status FROM night_rsvps WHERE night_id = ?`).bind(id).all<{ username: string; status: string }>()
	// users = de som er invitert (alle når listen er tom); brukes til «Ikke svart»
	return c.json({ night, wishes, max_wishes: MAX_WISHES, rsvps: rsvps.results, invited, users: invited.length ? invited : await nightUsers(c) })
})

// Endre hvem som er invitert: den som opprettet kvelden, eller admin. invited: null = alle.
app.put('/api/nights/:id/invites', async (c) => {
	const id = Number(c.req.param('id'))
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const night = await visibleNight<{ created_by: string | null }>(c, id)
	if (!night) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	if (!(await isAdmin(c)) && (await getIdentity(c)) !== night.created_by)
		return c.json({ error: 'Bare den som opprettet kvelden (eller admin) kan endre hvem som er invitert' }, 403)
	const p = parseInvites(c, b.invited, night.created_by)
	if ('error' in p) return c.json({ error: p.error }, 400)
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM night_invites WHERE night_id = ?`).bind(id),
		...p.invited.map((u) => c.env.DB.prepare(`INSERT INTO night_invites (night_id, username) VALUES (?, ?)`).bind(id, u)),
	])
	return c.json({ ok: true, invited: p.invited })
})

// Svar på om du kommer (yes / maybe / no), eller ta svaret tilbake (status: null). Virker også etter at vinneren er valgt.
app.post('/api/nights/:id/rsvp', async (c) => {
	const id = Number(c.req.param('id'))
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const status = b.status === null ? null : String(b.status)
	if (status !== null && !RSVP_STATUSER.includes(status)) return c.json({ error: 'Ugyldig svar' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const night = await visibleNight(c, id)
	if (!night) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	if (status === null) await c.env.DB.prepare(`DELETE FROM night_rsvps WHERE night_id = ? AND username = ?`).bind(id, who.user).run()
	else
		await c.env.DB.prepare(
			`INSERT INTO night_rsvps (night_id, username, status) VALUES (?, ?, ?)
			 ON CONFLICT (night_id, username) DO UPDATE SET status = excluded.status, updated_at = datetime('now')`,
		)
			.bind(id, who.user, status)
			.run()
	return c.json({ ok: true, status })
})

// Opprett en filmkveld: admin via /api/admin/nights, alle andre (med bekreftet navn) via /api/nights
export async function createNight(c: Ctx, b: any, by: string | null) {
	const title = String(b?.title ?? '').trim()
	const date = String(b?.date ?? '').trim()
	const note = String(b?.note ?? '').trim()
	if (!title || title.length > 100) return c.json({ error: 'Gi kvelden en tittel (maks 100 tegn)' }, 400)
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return c.json({ error: 'Velg en dato' }, 400)
	if (note.length > 500) return c.json({ error: 'Notatet er for langt (maks 500 tegn)' }, 400)
	const p = parseInvites(c, b?.invited, by)
	if ('error' in p) return c.json({ error: p.error }, 400)
	// Kvelden og invitasjonene i én batch (én transaksjon), så en kveld aldri står synlig for alle uten invitasjonene sine.
	// MAX(id) er kvelden som nettopp ble lagt inn (AUTOINCREMENT, og batchen kjører samlet).
	const [res] = await c.env.DB.batch([
		c.env.DB.prepare(`INSERT INTO movie_nights (title, date, note, created_by) VALUES (?, ?, ?, ?)`).bind(title, date, note || null, by),
		...p.invited.map((u) => c.env.DB.prepare(`INSERT INTO night_invites (night_id, username) SELECT MAX(id), ? FROM movie_nights`).bind(u)),
	])
	// Varsel på telefonen (punkt 422) til dem som er invitert (alle som ser Filmkveld når listen er tom)
	const til = (p.invited.length ? p.invited : await nightUsers(c)).filter((u) => u !== by)
	const dag = new Date(`${date}T12:00:00Z`).toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
	pushIBakgrunn(c, til, 'night', { title: `Ny filmkveld: ${title}`, body: `${by ? `${by} inviterer · ` : ''}${dag}`, url: `/?vis=filmkveld&id=${res.meta.last_row_id}`, tag: `kveld-${res.meta.last_row_id}` })
	return c.json({ ok: true, id: res.meta.last_row_id, invited: p.invited }, 201)
}

app.post('/api/admin/nights', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	return createNight(c, await c.req.json<any>().catch(() => null), await getIdentity(c))
})

// Alle brukere kan foreslå en filmkveld. Admin velger fortsatt vinner og kan slette kvelder.
app.post('/api/nights', async (c) => {
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	return createNight(c, b, who.user)
})

// Ta med ønskene som ikke vant til en annen åpen kveld. Hvert ønske får forslagsstillerens stemme, som et nytt ønske.
// Filmer som allerede er ønsket der, og ønsker over grensen per person, hoppes over.
app.post('/api/nights/:id/carry', async (c) => {
	const from = Number(c.req.param('id'))
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const to = Number(b.to)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	if (!Number.isInteger(to) || to === from) return c.json({ error: 'Velg en annen kveld' }, 400)
	const src = await visibleNight<{ id: number; winner_wish_id: number | null }>(c, from)
	const dst = await visibleNight<{ status: string }>(c, to)
	if (!src || !dst) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	if (dst.status !== 'open') return c.json({ error: 'Den kvelden er avsluttet' }, 409)
	const { results: wishes } = await c.env.DB.prepare(`SELECT id, tmdb_id, title, year, poster_path, username, comment FROM wishes WHERE night_id = ? AND id IS NOT ? ORDER BY id`)
		.bind(from, src.winner_wish_id)
		.all<{ id: number; tmdb_id: number; title: string; year: number | null; poster_path: string | null; username: string; comment: string | null }>()
	const { results: existing } = await c.env.DB.prepare(`SELECT tmdb_id, username FROM wishes WHERE night_id = ?`).bind(to).all<{ tmdb_id: number; username: string }>()
	const have = new Set(existing.map((e) => e.tmdb_id))
	const perUser = new Map<string, number>()
	for (const e of existing) perUser.set(e.username, (perUser.get(e.username) ?? 0) + 1)
	const stmts: D1PreparedStatement[] = []
	let skipped = 0
	for (const w of wishes) {
		if (have.has(w.tmdb_id) || (perUser.get(w.username) ?? 0) >= MAX_WISHES) {
			skipped++
			continue
		}
		have.add(w.tmdb_id)
		perUser.set(w.username, (perUser.get(w.username) ?? 0) + 1)
		stmts.push(
			c.env.DB.prepare(`INSERT INTO wishes (night_id, tmdb_id, title, year, poster_path, username, comment) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(to, w.tmdb_id, w.title, w.year, w.poster_path, w.username, w.comment),
			c.env.DB.prepare(`INSERT OR IGNORE INTO wish_votes (wish_id, username) SELECT id, ? FROM wishes WHERE night_id = ? AND tmdb_id = ?`).bind(w.username, to, w.tmdb_id),
		)
	}
	if (stmts.length) await c.env.DB.batch(stmts)
	return c.json({ ok: true, copied: stmts.length / 2, skipped })
})

app.patch('/api/admin/nights/:id', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const id = Number(c.req.param('id'))
	const b = await c.req.json<{ winner_wish_id?: number | null }>().catch(() => ({} as { winner_wish_id?: number | null }))
	if (b.winner_wish_id === null) {
		await c.env.DB.prepare(`UPDATE movie_nights SET winner_wish_id = NULL, status = 'open' WHERE id = ?`).bind(id).run()
		return c.json({ ok: true })
	}
	const wid = Number(b.winner_wish_id)
	const wish = await c.env.DB.prepare(`SELECT id FROM wishes WHERE id = ? AND night_id = ?`).bind(wid, id).first()
	if (!wish) return c.json({ error: 'Ønsket hører ikke til denne kvelden' }, 400)
	await c.env.DB.prepare(`UPDATE movie_nights SET winner_wish_id = ?, status = 'closed' WHERE id = ?`).bind(wid, id).run()
	return c.json({ ok: true })
})

// Slett en filmkveld: admin, eller den som opprettet den (`created_by`)
app.delete('/api/nights/:id', async (c) => {
	const id = Number(c.req.param('id'))
	if (!Number.isInteger(id)) return c.json({ error: 'Ugyldig forespørsel' }, 400)
	const night = await visibleNight<{ created_by: string | null }>(c, id)
	if (!night) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	if (!(await isAdmin(c))) {
		const me = await getIdentity(c)
		if (!me || me !== night.created_by) return c.json({ error: 'Bare den som opprettet kvelden (eller admin) kan slette den' }, 403)
	}
	return deleteNight(c, id)
})

app.delete('/api/admin/nights/:id', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	return deleteNight(c, Number(c.req.param('id')))
})

export async function deleteNight(c: Ctx, id: number) {
	await c.env.DB.batch([
		c.env.DB.prepare(`DELETE FROM wish_votes WHERE wish_id IN (SELECT id FROM wishes WHERE night_id = ?)`).bind(id),
		c.env.DB.prepare(`DELETE FROM wishes WHERE night_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM night_rsvps WHERE night_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM night_invites WHERE night_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM movie_nights WHERE id = ?`).bind(id),
	])
	return c.json({ ok: true })
}

// Legg inn et ønske (en film) på en åpen filmkveld. Ønsket får automatisk din stemme.
app.post('/api/nights/:id/wishes', async (c) => {
	const nightId = Number(c.req.param('id'))
	const b = await c.req.json<any>().catch(() => null)
	if (!b) return c.json({ error: 'Ugyldig JSON' }, 400)
	const tmdbId = Number(b.tmdb_id)
	const title = String(b.title ?? '').trim()
	const year = Number(b.year) || null
	const comment = String(b.comment ?? '').trim()
	const poster = typeof b.poster_path === 'string' && POSTER_RE.test(b.poster_path) ? b.poster_path : null
	if (!Number.isInteger(tmdbId) || tmdbId <= 0 || !title || title.length > 200) return c.json({ error: 'Ugyldig film' }, 400)
	if (comment.length > 300) return c.json({ error: 'Kommentaren er for lang (maks 300 tegn)' }, 400)
	const who = await actAs(c, b.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)

	const night = await visibleNight<{ status: string }>(c, nightId)
	if (!night) return c.json({ error: 'Fant ikke filmkvelden' }, 404)
	if (night.status !== 'open') return c.json({ error: 'Denne kvelden er avsluttet' }, 409)
	const dup = await c.env.DB.prepare(`SELECT id FROM wishes WHERE night_id = ? AND tmdb_id = ?`).bind(nightId, tmdbId).first()
	if (dup) return c.json({ error: 'Denne filmen er allerede ønsket. Gi den en stemme i stedet.' }, 409)
	const mine = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM wishes WHERE night_id = ? AND username = ?`).bind(nightId, who.user).first<{ n: number }>()
	if ((mine?.n ?? 0) >= MAX_WISHES) return c.json({ error: `Maks ${MAX_WISHES} ønsker per person. Slett et for å legge til et nytt.` }, 409)

	// INSERT OR IGNORE: to samtidige ønsker av samme film ga før 500-feil (UNIQUE), funnet i lasttesten 2026-12-11.
	// Stemmen legges bare inn når ønsket faktisk ble lagt inn nå (changes() > 0); ellers får den andre «allerede ønsket».
	const [ins] = await c.env.DB.batch([
		c.env.DB.prepare(`INSERT OR IGNORE INTO wishes (night_id, tmdb_id, title, year, poster_path, username, comment) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
			nightId,
			tmdbId,
			title,
			year,
			poster,
			who.user,
			comment || null,
		),
		c.env.DB.prepare(`INSERT OR IGNORE INTO wish_votes (wish_id, username) SELECT id, ? FROM wishes WHERE night_id = ? AND tmdb_id = ? AND changes() > 0`).bind(
			who.user,
			nightId,
			tmdbId,
		),
	])
	if (!ins.meta.changes) return c.json({ error: 'Denne filmen er allerede ønsket. Gi den en stemme i stedet.' }, 409)
	return c.json({ ok: true }, 201)
})

// Admin kan slette alle ønsker. Andre bare egne.
app.delete('/api/wishes/:id', async (c) => {
	const id = Number(c.req.param('id'))
	const wish = await c.env.DB.prepare(`SELECT id, username FROM wishes WHERE id = ?`).bind(id).first<{ id: number; username: string }>()
	if (!wish) return c.json({ ok: true, deleted: 0 })
	if (!(await isAdmin(c))) {
		const me = await getIdentity(c)
		if (!me) return c.json({ error: 'Velg navnet ditt først' }, 403)
		if (wish.username !== me) return c.json({ error: 'Du kan bare slette dine egne ønsker' }, 403)
	}
	await c.env.DB.batch([
		c.env.DB.prepare(`UPDATE movie_nights SET winner_wish_id = NULL, status = 'open' WHERE winner_wish_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM wish_votes WHERE wish_id = ?`).bind(id),
		c.env.DB.prepare(`DELETE FROM wishes WHERE id = ?`).bind(id),
	])
	return c.json({ ok: true, deleted: 1 })
})

// Gi eller ta tilbake stemmen din på et ønske
app.post('/api/wishes/:id/vote', async (c) => {
	const id = Number(c.req.param('id'))
	const b = await c.req.json<any>().catch(() => null)
	const who = await actAs(c, b?.username)
	if ('error' in who) return c.json({ error: who.error }, who.status)
	const wn = await c.env.DB.prepare(`SELECT night_id FROM wishes WHERE id = ?`).bind(id).first<{ night_id: number }>()
	const row = wn ? await visibleNight<{ status: string }>(c, wn.night_id) : null
	if (!row) return c.json({ error: 'Fant ikke ønsket' }, 404)
	if (row.status !== 'open') return c.json({ error: 'Denne kvelden er avsluttet' }, 409)
	const del = await c.env.DB.prepare(`DELETE FROM wish_votes WHERE wish_id = ? AND username = ?`).bind(id, who.user).run()
	if (del.meta.changes) return c.json({ ok: true, voted: false })
	// OR IGNORE: dobbelttrykk (to samtidige kall) ga før 500-feil (PRIMARY KEY), funnet i lasttesten 2026-12-11. Nå står stemmen på.
	await c.env.DB.prepare(`INSERT OR IGNORE INTO wish_votes (wish_id, username) VALUES (?, ?)`).bind(id, who.user).run()
	return c.json({ ok: true, voted: true })
})

/* ---------- Bibliotek (importert fra CLZ Movies) ---------- */


export default app
