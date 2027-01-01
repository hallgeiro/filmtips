import { Hono } from 'hono'
import { isAdmin } from '../felles/tilgang'
import type { Bindings } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

// ---------- Sikkerhetskopi ----------
// Alle tabeller med appens data som én JSON-fil. `user_pins` er bevisst utelatt: en 6-sifret PIN kan gjettes ut fra
// hashen hvis filen kommer på avveie. Etter en gjenoppretting lager hver bruker PIN på nytt. `library_people` er også
// utelatt (stor, og kan hentes på nytt fra TMDB med «Hent medvirkende»).
export const BACKUP_TABLES = [
	'library', 'library_editions', 'edition_films', 'covers', 'recommendations', 'rec_comments', 'film_comments', 'ratings', 'seen_films', 'viewings',
	'film_lists', 'film_list_items', 'film_list_members', 'movie_nights', 'wishes', 'wish_votes', 'night_rsvps', 'night_invites', 'watchlist', 'import_fix', 'genre_edits', 'film_tags', 'genre_rules', 'user_access', 'app_users',
	// Årsmål i Statistikk (punkt 371): manglet i kopien før
	'stat_goals',
	// Kjøpeønsker (punkt 378)
	'buy_wishes',
	// Varsler og personer man følger (punkt 421)
	'follows', 'notices',
	// Utlån (punkt 420)
	'loans',
	// Box set-forslag (punkt 435): felles liste fra CLZ-importene og svarene per bibliotek
	'boxset_katalog', 'boxset_svar',
	// Svarene på «Ting å prøve» (punkt 509)
	'prove_svar',
	// Tekster om stedene i Referanselister (punkt 595)
	'ref_tekster',
	// Sesonger som ikke finnes på disk (punkt 491)
	'sesong_uten_disk',
	// Medvirkende (punkt 159): stor (over 100 000 rader), men uten den må alt hentes fra TMDB på nytt etter en gjenoppretting
	'library_people',
]
// Tabeller som bevisst ikke er med: PIN-er og sperrer (se over), hurtiglagre som hentes på nytt fra TMDB og IMDb,
// feiltellingen og databasens versjonsnummer. En ny tabell må inn i en av de to listene: test/sikkerhetskopi.test.ts
// feiler ellers (punkt 404; stat_goals manglet i kopien fram til punkt 371).
export const BACKUP_UTEN = ['user_pins', 'login_locks', 'film_info', 'imdb_ids', 'imdb_ratings', 'title_en', 'stream_titles', 'stream_progress', 'app_errors', 'schema_version', 'release_seen',
	// Push (punkt 422): appens private nøkkel skal ikke ligge i kopiene, og enhetene melder seg på igjen selv når appen åpnes
	'push_subs', 'push_keys',
	// Labelkatalogen (punkt 423) bygges på nytt fra Wikipedia og butikkene
	'label_releases']
export const BACKUP_PAGE = 20000 // store tabeller leses i bolker (etter rowid), så ingen enkelt spørring blir for stor
export const BACKUP_KEEP = 30 // antall nattlige kopier som beholdes i R2

// Kopien bygges bolk for bolk som bytes (punkt 406): hver bolk på BACKUP_PAGE rader gjøres om til JSON-tekst og bytes
// med en gang, og radene slippes. Før lå alle radene som objekter og hele kopien som én tekst i minnet samtidig
// (målt 2026-12-22: ca. 25 MB JSON, derav 18 MB medvirkende; en Worker har 128 MB). Filformatet er uendret.
export async function makeBackup(env: Bindings): Promise<Blob> {
	const enc = new TextEncoder()
	const parts: Uint8Array[] = []
	const skriv = (t: string) => parts.push(enc.encode(t))
	skriv(`{"app":"filmtips","format":1,"created":${JSON.stringify(new Date().toISOString())},"note":"user_pins er ikke med","tables":{`)
	let førsteTabell = true
	for (const t of BACKUP_TABLES) {
		skriv(`${førsteTabell ? '' : ','}${JSON.stringify(t)}:[`)
		førsteTabell = false
		try {
			let after = -1
			let førsteRad = true
			for (;;) {
				const { results } = await env.DB.prepare(`SELECT rowid AS _rowid, * FROM ${t} WHERE rowid > ? ORDER BY rowid LIMIT ${BACKUP_PAGE}`)
					.bind(after)
					.all<Record<string, unknown>>()
				if (results.length) {
					after = results[results.length - 1]._rowid as number
					for (const r of results) delete r._rowid
					skriv((førsteRad ? '' : ',') + results.map((r) => JSON.stringify(r)).join(','))
					førsteRad = false
				}
				if (results.length < BACKUP_PAGE) break
			}
		} catch {
			// tabellen finnes ikke (ennå): tom liste
		}
		skriv(']')
	}
	// Chatmeldingene ligger i Durable Object-et, ikke i D1 (punkt 371). Med i kopien som `chat` (utenfor `tables`, så
	// «Gjenopprett» ikke prøver å legge dem i D1). En feil her stopper ikke resten av kopien.
	const chat = await chatMessages(env).catch(() => null)
	skriv(`},"chat":${JSON.stringify(chat)}}`)
	return new Blob(parts, { type: 'application/json' })
}

export async function chatMessages(env: Bindings): Promise<unknown[] | null> {
	if (!env.CHAT) return null
	const res = await env.CHAT.get(env.CHAT.idFromName('felles')).fetch('https://chat.intern/eksport')
	return res.ok ? ((await res.json()) as unknown[]) : null
}

// Lokal kopi: admin laster ned filen (knappen «Last ned sikkerhetskopi»)
app.get('/api/admin/backup', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const day = new Date().toISOString().slice(0, 10)
	return new Response(await makeBackup(c.env), {
		headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="filmtip-sikkerhetskopi-${day}.json"` },
	})
})

// Kopiene i skyen (R2): liste og nedlasting av én
// Nattkopien regnes som forsinket når den nyeste er eldre enn 36 timer, eller ingen finnes (punkt 405). Da viser
// admin-linjen et rødt merke. `late` er false når R2 ikke er koblet til (lokalt).
export const BACKUP_LATE_HOURS = 36
export const kopiForsinket = (nyeste: string | null, nå = Date.now()) => !nyeste || nå - Date.parse(nyeste) > BACKUP_LATE_HOURS * 3600 * 1000
app.get('/api/admin/backups', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	if (!c.env.BACKUP) return c.json({ results: [], late: false, error: 'R2 er ikke koblet til' })
	const list = await c.env.BACKUP.list({ prefix: 'natt/' })
	const results = list.objects.map((o) => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString() })).sort((a, b) => b.key.localeCompare(a.key))
	const latest = results.map((r) => r.uploaded).sort().pop() ?? null
	return c.json({ results, latest, late: kopiForsinket(latest) })
})
app.get('/api/admin/backups/:name', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const name = c.req.param('name')
	if (!c.env.BACKUP || !/^[\w.-]+\.json$/.test(name)) return c.json({ error: 'Ikke funnet' }, 404)
	const obj = await c.env.BACKUP.get(`natt/${name}`)
	if (!obj) return c.json({ error: 'Ikke funnet' }, 404)
	return new Response(obj.body, { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="filmtip-${name}"` } })
})

// ---------- Gjenoppretting fra sikkerhetskopi (admin) ----------
// Nettleseren leser filen og sender den tabell for tabell i bolker. Først tas en ny sikkerhetskopi i R2
// (`for-gjenoppretting/<tid>.json`), så tømmes hver valgt tabell (første bolk) og radene settes inn igjen.
// Bare tabellene i BACKUP_TABLES (aldri user_pins), og bare kolonner som finnes i tabellen. Ikke atomisk: stopper det
// underveis, kjøres gjenopprettingen på nytt med samme fil (INSERT OR REPLACE).
app.post('/api/admin/restore/start', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	if (!c.env.BACKUP) return c.json({ error: 'R2 er ikke koblet til, så det kan ikke tas en sikkerhetskopi først' }, 500)
	const key = `for-gjenoppretting/${new Date().toISOString().replace(/[:.]/g, '-')}.json`
	await c.env.BACKUP.put(key, await makeBackup(c.env), { httpMetadata: { contentType: 'application/json' } })
	return c.json({ ok: true, safety: key })
})

app.post('/api/admin/restore/table', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const b = await c.req.json<{ table?: string; clear?: boolean; rows?: Record<string, unknown>[] }>().catch(() => null)
	const table = String(b?.table ?? '')
	if (!BACKUP_TABLES.includes(table)) return c.json({ error: 'Ukjent tabell' }, 400)
	const rows = Array.isArray(b?.rows) ? b!.rows.slice(0, 200) : []
	const cols = (await c.env.DB.prepare(`SELECT name FROM pragma_table_info(?)`).bind(table).all<{ name: string }>()).results.map((r) => r.name)
	if (!cols.length) return c.json({ error: `Tabellen ${table} finnes ikke` }, 400)
	const stmts: D1PreparedStatement[] = []
	if (b?.clear) stmts.push(c.env.DB.prepare(`DELETE FROM ${table}`))
	if (rows.length) {
		// Kolonnene som finnes både i filen og i tabellen (navnene kommer fra tabellen, aldri fra filen)
		const use = cols.filter((k) => Object.prototype.hasOwnProperty.call(rows[0], k))
		if (!use.length) return c.json({ error: 'Radene passer ikke til tabellen' }, 400)
		const per = Math.max(1, Math.floor(100 / use.length)) // D1: høyst 100 bundne verdier per spørring
		for (let i = 0; i < rows.length; i += per) {
			const part = rows.slice(i, i + per)
			const val = (v: unknown) => (v === undefined ? null : typeof v === 'object' && v !== null ? JSON.stringify(v) : (v as any))
			stmts.push(
				c.env.DB.prepare(`INSERT OR REPLACE INTO ${table} (${use.join(', ')}) VALUES ${part.map(() => `(${use.map(() => '?').join(', ')})`).join(', ')}`).bind(
					...part.flatMap((r) => use.map((k) => val(r[k]))),
				),
			)
		}
	}
	if (stmts.length) await c.env.DB.batch(stmts)
	return c.json({ ok: true, inserted: rows.length })
})

// Nattlig kopi til R2 (Cron Trigger i wrangler.jsonc). Beholder de siste BACKUP_KEEP.
export async function nightlyBackup(env: Bindings) {
	if (!env.BACKUP) return null
	let bildefeil = ''
	const bilder = await backupImages(env).catch((e) => ((bildefeil = (e as Error).message), 0)) // bildene først; en feil her stopper ikke D1-kopien
	const key = `natt/${new Date().toISOString().slice(0, 10)}.json`
	const blob = await makeBackup(env)
	await env.BACKUP.put(key, blob, { httpMetadata: { contentType: 'application/json' } })
	const list = await env.BACKUP.list({ prefix: 'natt/' })
	const old = list.objects.map((o) => o.key).sort().slice(0, -BACKUP_KEEP)
	if (old.length) await env.BACKUP.delete(old)
	// Sammendrag til nattrapporten (punkt 508)
	return { key, kb: Math.round(blob.size / 1024), bilder, slettet: old.length, ...(bildefeil ? { feil: `Bildene: ${bildefeil}` } : {}) }
}

// Bildene av utgaver og box set (punkt 358 og 360): kopieres fra R2-bøtta filmtips-bilder (IMAGES) til sikkerhetskopibøtta
// under `bilder/` med samme navn. Bildenavnene har tiden i seg og endres aldri, så bare nye bilder kopieres. Bilder som er
// slettet i appen, blir liggende i kopien (trygt ved uhell). Høyst `max` kopier per natt, resten tas neste natt.
export async function backupImages(env: Bindings, max = 500): Promise<number> {
	if (!env.BACKUP || !env.IMAGES) return 0
	const have = new Set<string>()
	let cursor: string | undefined
	do {
		const l = await env.BACKUP.list({ prefix: 'bilder/', cursor })
		l.objects.forEach((o) => have.add(o.key.slice('bilder/'.length)))
		cursor = l.truncated ? l.cursor : undefined
	} while (cursor)
	let copied = 0
	cursor = undefined
	do {
		const l = await env.IMAGES.list({ cursor })
		for (const o of l.objects) {
			if (copied >= max) return copied
			if (have.has(o.key)) continue
			const obj = await env.IMAGES.get(o.key)
			if (!obj) continue
			await env.BACKUP.put('bilder/' + o.key, obj.body, { httpMetadata: obj.httpMetadata })
			copied++
		}
		cursor = l.truncated ? l.cursor : undefined
	} while (cursor)
	return copied
}


export default app
