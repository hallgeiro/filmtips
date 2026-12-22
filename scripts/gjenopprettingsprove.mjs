// Gjenopprettingsprøve (punkt 408, gjennomgangen 2026-12-22 nr. 6): øver på en full gjenoppretting mot en
// prøvedatabase på maskinen der skriptet kjøres. Rører aldri den ekte databasen.
//
// Slik går prøven:
//   1. Starter appen lokalt (wrangler dev) med tom database fra schema.sql.
//   2. Fyller den med data i samme størrelse som den ekte (bibliotek, medvirkende, sett, lister, utgaver …).
//   3. Laster ned en sikkerhetskopi (A), som knappen «Last ned» gjør.
//   4. Ødelegger databasen: sletter alle tabellene i kopien.
//   5. Gjenoppretter alle tabellene fra A, med de samme kallene som «Gjenopprett…» i appen sender.
//   6. Laster ned en ny kopi (B) og krever at A og B er like, tabell for tabell og rad for rad.
// I tillegg sjekkes det at hver tabell i kopien kan velges i «Gjenopprett…» (RESTORE_LABEL).
//
// Kjør: node scripts/gjenopprettingsprove.mjs            (tar et par minutter)
//       node scripts/gjenopprettingsprove.mjs --liten    (en tidel av radene, til en rask sjekk)
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'

const PORT = 8791
const BASE = `http://localhost:${PORT}`
const DATA = '/tmp/filmtips-gjenoppretting'
const ADMIN = 'test-admin-passord'
const LITEN = process.argv.includes('--liten')
const N = (n) => (LITEN ? Math.ceil(n / 10) : n)
const sov = (ms) => new Promise((r) => setTimeout(r, ms))

// Radtall omtrent som i den ekte databasen 2026-12-22
const ANTALL = { library: N(7500), per_film: 16, seen: N(8400), lister: 40, per_liste: 26, utgaver: N(1600), ratings: N(3000) }

const d1 = (sql) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', `--persist-to=${DATA}`, '--command', sql], { stdio: 'pipe' })
const tall = (n) => `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${n})`

fs.rmSync(DATA, { recursive: true, force: true })
execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', `--persist-to=${DATA}`, '--file=schema.sql'], { stdio: 'pipe' })
console.log('Fyller prøvedatabasen …')
d1(`${tall(ANTALL.library)} INSERT INTO library (title, year, formats, genres, runtime, director, distributor, added_date, tmdb_id, tmdb_title, poster_path, media_type, owner)
	SELECT 'Film nr. ' || i || ' – æøå «test»', 1950 + i % 75, CASE i % 3 WHEN 0 THEN '4K UHD|Blu-ray' WHEN 1 THEN 'Blu-ray' ELSE 'DVD' END, 'Drama|Krim', 90 + i % 60,
	       'Regissør ' || (i % 900), 'Label ' || (i % 40), '2026-01-01', i, 'Film ' || i, '/plakat' || i || '.jpg', 'movie', CASE i % 5 WHEN 0 THEN 'Roy' ELSE 'Hallgeir' END FROM n`)
d1(`${tall(ANTALL.library * ANTALL.per_film)} INSERT INTO library_people (tmdb_id, media_type, person_id, name, role, note, ord, name_key)
	SELECT 1 + (i - 1) / ${ANTALL.per_film}, 'movie', i, 'Person ' || i || ' Øverås', CASE i % ${ANTALL.per_film} WHEN 0 THEN 'director' WHEN 1 THEN 'photo' WHEN 2 THEN 'writer' ELSE 'actor' END,
	       'Rolle "' || i || '"', i % ${ANTALL.per_film}, 'person' || i || 'overas' FROM n`)
d1(`${tall(ANTALL.seen)} INSERT INTO seen_films (tmdb_id, media_type, title, year, poster_path, username) SELECT i, 'movie', 'Film ' || i, '2001', '/p' || i || '.jpg', CASE i % 2 WHEN 0 THEN 'Roy' ELSE 'Hallgeir' END FROM n`)
d1(`${tall(ANTALL.ratings)} INSERT INTO ratings (tmdb_id, media_type, title, username, rating) SELECT i, 'movie', 'Film ' || i, 'Hallgeir', 1 + i % 10 FROM n`)
d1(`${tall(ANTALL.lister)} INSERT INTO film_lists (username, title, description, ranked) SELECT 'Hallgeir', 'Liste ' || i, 'Beskrivelse', i % 2 FROM n`)
d1(`${tall(ANTALL.lister * ANTALL.per_liste)} INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, year, position) SELECT 1 + (i - 1) / ${ANTALL.per_liste}, i, 'movie', 'Film ' || i, '1999', i % ${ANTALL.per_liste} FROM n`)
d1(`${tall(ANTALL.utgaver)} INSERT INTO library_editions (library_id, format, label, edition, discs, extras, note) SELECT i, 'Blu-ray', 'Label ' || (i % 40), 'Limited Edition', 2, 'Kommentarspor' || char(10) || 'Intervju', 'Kilde: https://example.com/' || i FROM n`)
d1(`INSERT INTO stat_goals (username, year, films) VALUES ('Hallgeir', 2026, 150); INSERT INTO film_tags (media_type, tmdb_id, tag, added_by) VALUES ('movie', 1, 'Criterion', 'Hallgeir')`)

const server = spawn('npx', ['wrangler', 'dev', `--port=${PORT}`, `--persist-to=${DATA}`, '--var', 'APP_PASSWORD:test-signeringsnokkel', '--var', `ADMIN_PASSWORD:${ADMIN}`, '--var', 'TMDB_API_KEY:test'], { stdio: 'ignore', detached: true })
process.on('exit', () => {
	try {
		process.kill(-server.pid, 'SIGKILL')
	} catch {}
})
for (let i = 0; ; i++) {
	if (await fetch(`${BASE}/api/login-info`).then((r) => r.ok, () => false)) break
	if (i > 300) throw new Error('Serveren startet ikke')
	await sov(300)
}

// ---------- Innlogging som admin ----------
let cookie = ''
async function api(path, body) {
	const res = await fetch(BASE + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) })
	const nye = res.headers.getSetCookie().map((c) => c.split(';')[0])
	if (nye.length) cookie = [cookie, ...nye].filter(Boolean).join('; ')
	if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`)
	return res
}
await api('/api/pin-login', { username: 'Hallgeir', pin: '123456', create: true })
await api('/api/admin/login', { password: ADMIN })

const hentKopi = async () => {
	const t = Date.now()
	const tekst = await (await api('/api/admin/backup')).text()
	return { data: JSON.parse(tekst), mb: tekst.length / 1e6, sek: (Date.now() - t) / 1000 }
}

// ---------- 3. Kopi A ----------
const A = await hentKopi()
const tabeller = Object.keys(A.data.tables)
const rader = Object.fromEntries(tabeller.map((t) => [t, A.data.tables[t].length]))
console.log(`Kopi A: ${A.mb.toFixed(1)} MB på ${A.sek.toFixed(1)} s, ${Object.values(rader).reduce((a, b) => a + b, 0)} rader i ${tabeller.length} tabeller`)
assert.equal(rader.library, ANTALL.library)
assert.equal(rader.library_people, ANTALL.library * ANTALL.per_film)

// Hver tabell i kopien skal kunne velges i «Gjenopprett…»
const klient = fs.readFileSync(new URL('../public/js/admin-verktoy.js', import.meta.url), 'utf8')
const etiketter = klient.slice(klient.indexOf('const RESTORE_LABEL = {'), klient.indexOf('let restoreData'))
const uten = tabeller.filter((t) => !new RegExp(`\\b${t}:`).test(etiketter))
assert.deepEqual(uten, [], `tabeller i kopien som ikke kan velges i «Gjenopprett…»: ${uten.join(', ')}`)

// ---------- 4. Uhellet ----------
d1(tabeller.map((t) => `DELETE FROM ${t}`).join('; '))
const tom = await hentKopi()
assert.equal(Object.values(tom.data.tables).reduce((a, r) => a + r.length, 0), 0, 'databasen er tom etter uhellet')
console.log('Alle tabellene er tømt. Gjenoppretter …')

// ---------- 5. Gjenoppretting, med de samme kallene som appen ----------
const t0 = Date.now()
const { safety } = await (await api('/api/admin/restore/start', {})).json()
assert.match(safety, /^for-gjenoppretting\//)
let kall = 0
for (const t of tabeller) {
	const rows = A.data.tables[t]
	const size = t === 'covers' ? 10 : 200
	for (let i = 0; i === 0 || i < rows.length; i += size) {
		await api('/api/admin/restore/table', { table: t, clear: i === 0, rows: rows.slice(i, i + size) })
		kall++
	}
}
const brukt = (Date.now() - t0) / 1000

// ---------- 6. Kopi B skal være lik A ----------
const B = await hentKopi()
const sortert = (r) => r.map((x) => JSON.stringify(x)).sort()
for (const t of tabeller) assert.deepEqual(sortert(B.data.tables[t]), sortert(A.data.tables[t]), `tabellen ${t} er ikke lik etter gjenoppretting`)
assert.deepEqual(B.data.chat, A.data.chat)

console.log(`\nGjenopprettingen virker: ${tabeller.length} tabeller er like rad for rad etter ${kall} kall på ${brukt.toFixed(0)} s.`)
console.log(`Største tabeller: ${Object.entries(rader).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, n]) => `${t} ${n}`).join(', ')}`)
process.exit(0)
