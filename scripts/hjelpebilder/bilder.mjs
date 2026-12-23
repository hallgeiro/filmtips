// Skjermbildene i Hjelp (public/hjelp/*.jpg). Starter appen lokalt med oppdiktede filmer og brukere (demo.mjs) og
// en falsk TMDB (tmdb-demo.mjs), og tar bildene i Chromium på iPhone-bredde. Tallene i de gule rundingene tegnes inn
// av skriptet og hører til de nummererte stegene i hjelp.html.
// Kjør: node scripts/hjelpebilder/bilder.mjs [navn …]   (krever Playwright med Chromium; bare til utvikling)
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { FILMER, TJENESTER, finnFilm, logo, plakat, plakatSti, portrett, slug } from './demo.mjs'
import { startTmdb } from './tmdb-demo.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright')
const PORT = 8790
const BASE = `http://localhost:${PORT}`
const DATA = '/tmp/filmtips-hjelpebilder'
const UT = new URL('../../public/hjelp/', import.meta.url).pathname
const BARE = process.argv.slice(2)
const sov = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync(UT, { recursive: true })

// ---------- Data ----------
const sql = (s) => `'${String(s).replace(/'/g, "''")}'`
const GENRE_EN = { 18: 'Drama', 80: 'Crime', 53: 'Thriller', 10749: 'Romance', 878: 'Science Fiction', 16: 'Animation', 10751: 'Family', 28: 'Action', 12: 'Adventure', 99: 'Documentary', 35: 'Comedy', 27: 'Horror', 37: 'Western', 10402: 'Music', 9648: 'Mystery', 36: 'History' }
const dag = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
const rader = []
FILMER.forEach((f, i) => {
	const eier = i < 13 ? 'Kari' : 'Ola'
	rader.push(
		`INSERT INTO library (title, year, formats, genres, runtime, director, distributor, added_date, tmdb_id, tmdb_title, poster_path, match, owner) VALUES (${sql(f.title)}, ${f.year}, ${sql(f.format)}, ${sql(f.genres.map((g) => GENRE_EN[g]).join(' | '))}, ${f.runtime}, ${sql(f.regi)}, ${sql(f.label)}, ${sql(dag(i * 9))}, ${f.id}, ${sql(f.title)}, ${sql(plakatSti(f))}, 'exact', ${sql(eier)});`,
	)
})
// Noen filmer finnes også hos Ola
for (const i of [0, 3, 9]) {
	const f = FILMER[i]
	rader.push(`INSERT INTO library (title, year, formats, genres, director, tmdb_id, tmdb_title, poster_path, match, owner) VALUES (${sql(f.title)}, ${f.year}, 'Blu-ray', 'Drama', ${sql(f.regi)}, ${f.id}, ${sql(f.title)}, ${sql(plakatSti(f))}, 'exact', 'Ola');`)
}
const anbef = [
	[0, 'Ola', 9, 'Nydelig foto. Se den på stor skjerm!'],
	[6, 'Siri', 8, 'Rolig og vakker.'],
	[1, 'Ola', 8, 'Spennende hele veien.'],
	[10, 'Siri', 9, ''],
	[7, 'Kari', 7, 'Morsom familiefilm.'],
	[3, 'Siri', 6, ''],
]
for (const [i, u, r, k] of anbef) {
	const f = FILMER[i]
	rader.push(`INSERT INTO recommendations (tmdb_id, title, poster_path, username, rating, comment, created_at) VALUES (${f.id}, ${sql(f.title)}, ${sql(plakatSti(f))}, ${sql(u)}, ${r}, ${sql(k)}, datetime('now', '-${i} hours'));`)
	rader.push(`INSERT INTO ratings (tmdb_id, title, poster_path, username, rating) VALUES (${f.id}, ${sql(f.title)}, ${sql(plakatSti(f))}, ${sql(u)}, ${r});`)
	rader.push(`INSERT INTO seen_films (tmdb_id, title, year, poster_path, username) VALUES (${f.id}, ${sql(f.title)}, '${f.year}', ${sql(plakatSti(f))}, ${sql(u)});`)
}
for (const [i, r] of [[2, 8], [9, 9], [11, 7], [4, 6]]) {
	const f = FILMER[i]
	rader.push(`INSERT OR IGNORE INTO ratings (tmdb_id, title, poster_path, username, rating) VALUES (${f.id}, ${sql(f.title)}, ${sql(plakatSti(f))}, 'Kari', ${r});`)
	rader.push(`INSERT OR IGNORE INTO seen_films (tmdb_id, title, year, poster_path, username) VALUES (${f.id}, ${sql(f.title)}, '${f.year}', ${sql(plakatSti(f))}, 'Kari');`)
	rader.push(`INSERT INTO viewings (tmdb_id, username, how, seen_on) VALUES (${f.id}, 'Kari', 'bluray', ${sql(dag(i * 11))});`)
}
for (const i of [5, 12, 13, 14, 15]) {
	const f = FILMER[i]
	rader.push(`INSERT INTO watchlist (tmdb_id, title, year, poster_path, username) VALUES (${f.id}, ${sql(f.title)}, '${f.year}', ${sql(plakatSti(f))}, 'Kari');`)
}
const lister = [
	['Kari', 'Favoritter', 1, [0, 10, 9, 2, 6]],
	['Kari', 'Til juleferien', 0, [4, 7, 13, 5]],
	['Ola', 'Nordisk krim', 1, [1, 11, 15]],
	['Siri', 'Filmer med havet', 0, [8, 14, 5, 4]],
]
lister.forEach(([u, t, ranked, filmer], n) => {
	rader.push(`INSERT INTO film_lists (id, username, title, ranked) VALUES (${n + 1}, ${sql(u)}, ${sql(t)}, ${ranked});`)
	filmer.forEach((i, pos) => {
		const f = FILMER[i]
		rader.push(`INSERT INTO film_list_items (list_id, tmdb_id, title, year, poster_path, position) VALUES (${n + 1}, ${f.id}, ${sql(f.title)}, '${f.year}', ${sql(plakatSti(f))}, ${pos + 1});`)
	})
})
const kveld = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10)
rader.push(`INSERT INTO movie_nights (id, title, date, note, created_by) VALUES (1, 'Filmkveld hos Ola', ${sql(kveld)}, 'Vi starter kl. 19. Ta med snacks!', 'Ola');`)
;[[1, 'Ola'], [6, 'Siri'], [3, 'Kari']].forEach(([i, u], n) => {
	const f = FILMER[i]
	rader.push(`INSERT INTO wishes (id, night_id, tmdb_id, title, year, poster_path, username) VALUES (${n + 1}, 1, ${f.id}, ${sql(f.title)}, ${f.year}, ${sql(plakatSti(f))}, ${sql(u)});`)
	rader.push(`INSERT INTO wish_votes (wish_id, username) VALUES (${n + 1}, ${sql(u)});`)
})
rader.push(`INSERT INTO wish_votes (wish_id, username) VALUES (1, 'Siri');`)
rader.push(`INSERT INTO night_rsvps (night_id, username, status) VALUES (1, 'Ola', 'yes'), (1, 'Siri', 'yes'), (1, 'Hallgeir', 'maybe');`)
for (const [i, r] of FILMER.map((f, i) => [i, f.imdb])) {
	const f = FILMER[i]
	const imdb = `tt9${String(f.id).slice(-6)}`
	rader.push(`INSERT INTO imdb_ids (media_type, tmdb_id, imdb_id) VALUES ('movie', ${f.id}, '${imdb}');`)
	rader.push(`INSERT INTO imdb_ratings (imdb_id, rating, votes) VALUES ('${imdb}', ${r}, ${20000 + i * 3100});`)
}

// ---------- Server ----------
const prosesser = []
process.on('exit', () => prosesser.forEach((p) => { try { process.kill(-p.pid, 'SIGKILL') } catch {} }))
fs.rmSync(DATA, { recursive: true, force: true })
const d1 = (...args) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', `--persist-to=${DATA}`, ...args], { stdio: 'pipe' })
d1('--file=schema.sql')
fs.writeFileSync(`${DATA}/demo.sql`, rader.join('\n'))
d1(`--file=${DATA}/demo.sql`)
await startTmdb(9911)
const vars = ['APP_PASSWORD:demo-signeringsnokkel', 'ADMIN_PASSWORD:demo-admin', 'TMDB_API_KEY:demo', 'USERS:Kari,Ola,Siri,Hallgeir', 'INITIALS:Kari=KN,Ola=OB,Siri=SL,Hallgeir=HO']
prosesser.push(spawn('npx', ['wrangler', 'dev', 'scripts/hjelpebilder/worker.ts', `--port=${PORT}`, `--persist-to=${DATA}`, ...vars.flatMap((v) => ['--var', v])], { stdio: 'ignore', detached: true }))
for (let t = Date.now(); ; ) {
	try { if ((await fetch(`${BASE}/api/login-info`)).ok) break } catch {}
	if (Date.now() - t > 90000) throw new Error('serveren startet ikke')
	await sov(300)
}

// ---------- Nettleser ----------
const nettleser = await chromium.launch({ args: ['--lang=nb-NO'], env: { ...process.env, LANG: 'nb_NO.UTF-8', LANGUAGE: 'nb_NO:nb' } })
const ctx = await nettleser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'nb-NO', timezoneId: 'Europe/Oslo', permissions: ['notifications'] })
await ctx.route('https://image.tmdb.org/**', (route) => {
	const navn = new URL(route.request().url()).pathname.split('/').pop()
	let svg
	const film = FILMER.find((f) => plakatSti(f).slice(1) === navn)
	if (film) svg = plakat(film)
	else if (navn.startsWith('demo-logo-')) svg = logo(TJENESTER.find((t) => navn === `demo-logo-${t.provider_id}.jpg`) || TJENESTER[0])
	else if (navn.startsWith('demo-person-')) svg = portrett(['Lars Strand', 'Eva Moe', 'Tor Hagen', 'Nora Lie', 'Ingrid Holm', 'Per Aune'][Number(navn.match(/\d+/)[0]) % 6])
	return svg ? route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }) : route.fulfill({ status: 404 })
})
// Hodeløs Chromium svarer «denied» på varsler; vis valget slik en telefon som ikke har svart ennå, ser det
await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
const side = await ctx.newPage()
const feil = []
side.on('pageerror', (e) => feil.push(e.message))

// Tegner gule rundinger med tall ved elementene (velger → tall), og et valgfritt utsnitt
async function merk(merker) {
	await side.evaluate((merker) => {
		document.querySelectorAll('.hjelp-merke').forEach((m) => m.remove())
		for (const [sel, nr, hvor] of merker) {
			if (!sel) continue
			const synlig = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'
			// «tekst:Vil se» = synlig knapp, lenke eller tekst som begynner med teksten (den korteste); ellers en CSS-velger
			const el = sel.startsWith('tekst:')
				? [...document.querySelectorAll('button, a, summary, label, select, [role=button], h2, h3, div, p, span')].filter((e) => synlig(e) && e.innerText?.trim().startsWith(sel.slice(6))).sort((a, b) => a.innerText.length - b.innerText.length || b.querySelectorAll('*').length - a.querySelectorAll('*').length)[0]
				: [...document.querySelectorAll(sel)].find(synlig)
			if (!el) { window.__mangler = (window.__mangler || []).concat(sel); continue }
			const r = el.getBoundingClientRect()
			const m = document.createElement('div')
			m.className = 'hjelp-merke'
			m.textContent = nr
			// h = høyre kant (standard), v = til venstre for elementet, o = øvre høyre hjørne, m = midt på, u = under midten
			const S = 26
			let x = r.width < 60 ? r.right + 2 : r.right - S / 2, y = r.top + r.height / 2 - S / 2
			if (hvor === 'v') x = r.left > S + 6 ? r.left - S - 4 : r.left - S / 2
			if (hvor === 'o') { x = r.right - S + 6; y = r.top - 14 }
			if (hvor === 'm') x = r.left + r.width / 2 - S / 2
			if (hvor === 'u') { x = r.left + r.width / 2 - S / 2; y = r.bottom - 6 }
			Object.assign(m.style, { position: 'fixed', left: Math.max(2, Math.min(innerWidth - S - 2, x)) + 'px', top: Math.max(2, y) + 'px', width: S + 'px', height: S + 'px', borderRadius: '50%', background: '#f59e0b', color: '#1c1917', font: `800 15px/${S}px Inter, sans-serif`, textAlign: 'center', boxShadow: '0 0 0 3px #fff, 0 2px 8px rgba(0,0,0,.45)', zIndex: 99999, pointerEvents: 'none' })
			document.body.appendChild(m)
		}
	}, merker)
}
// Utsnitt: fra toppen av `fra` til bunnen av `til` (CSS-velgere eller «tekst:…»), med litt luft
async function boks(sel) {
	return side.evaluate((sel) => {
		const synlig = (e) => e.getClientRects().length > 0
		const el = sel.startsWith('tekst:') ? [...document.querySelectorAll('h2, h3, div, button, a, summary, label, p, section, form, li')].filter((e) => synlig(e) && e.innerText?.trim().startsWith(sel.slice(6))).sort((a, b) => a.innerText.length - b.innerText.length)[0] : [...document.querySelectorAll(sel)].find(synlig)
		if (!el) return null
		const r = el.getBoundingClientRect()
		return { top: r.top, bottom: r.bottom }
	}, sel)
}
async function ta(navn, { merker = [], fra, til, pad = 12 } = {}) {
	if (BARE.length && !BARE.includes(navn)) return
	await sov(700)
	await merk(merker)
	let clip
	if (fra || til) {
		const vp = side.viewportSize()
		const a = fra ? await boks(fra) : { top: 0 }
		const b = til ? await boks(til) : a && fra ? await boks(fra) : null
		if (!a || !b) throw new Error(`fant ikke utsnittet for ${navn}`)
		const y = Math.max(0, a.top - pad)
		clip = { x: 0, y, width: vp.width, height: Math.min(vp.height, b.bottom + pad) - y }
	}
	await side.screenshot({ path: `${UT}${navn}.jpg`, type: 'jpeg', quality: 78, clip })
	const mangler = await side.evaluate(() => { const m = window.__mangler || []; window.__mangler = []; document.querySelectorAll('.hjelp-merke').forEach((x) => x.remove()); return m })
	if (mangler.length) console.log(`  ${navn}: fant ikke`, mangler)
	console.log('bilde', navn)
}
const fane = async (t) => {
	await side.click(`[data-tab="${t}"]`)
	await sov(900)
}

// Logg inn som Kari (første gang lages PIN-en)
await side.goto(BASE + '/')
await side.waitForSelector('#login-user option', { state: 'attached' })
await side.selectOption('#login-user', 'Kari')
await ta('innlogging', { merker: [['#login-user', 1], ['#login-pin', 2], ['#login-btn', 3]], fra: '#pin-login-form', pad: 24 })
await side.fill('#login-pin', '123456')
if (await side.isVisible('#login-pin2')) await side.fill('#login-pin2', '123456')
await side.click('#login-btn')
await side.waitForSelector('#app:not(.hidden)')
await sov(800)

// ---------- Bildene ----------
const d1sql = (q) => d1('--command', q)
await side.evaluate(() => fetch('/api/notices?count=1')) // lager tabellene for varsler og utlån
d1sql(`INSERT INTO notices (username, kind, key, tmdb_id, title, year, poster_path, detail, url, created_at) VALUES
 ('Kari', 'utgave', 'demo1', 900012, 'Snøblind', 2017, '${plakatSti(FILMER[11])}', 'Ny utgave: 4K UHD fra Polar Film, kommer 15. januar', 'https://www.blu-ray.com', datetime('now', '-2 hours')),
 ('Kari', 'film', 'demo2', 900015, 'Vinterhavn', 2010, '${plakatSti(FILMER[14])}', 'Ny film fra Ingrid Holm, som du følger', NULL, datetime('now', '-1 day'))`)
// Utgivelser fra (oppdiktede) labels av Fjordlys (tabellen lages av Workeren ved første forespørsel, derfor her), til bildet av «Fra label» under Utgaver
d1(`--command=INSERT INTO label_releases (source, key, label, title, tkey, year, director, catalog, format, url, image) VALUES ('demo', 'fjordlys-1', 'Nordlys Classics', 'Fjordlys', 'fjordlys', 2019, 'Ingrid Holm', 'Spine #1201', NULL, NULL, NULL), ('demo', 'fjordlys-2', 'Fjordfilm Arkiv', 'Fjordlys (Limited Edition)', 'fjordlys', NULL, NULL, NULL, '4K UHD', 'https://example.com/fjordlys', 'https://image.tmdb.org/t/p/w342${plakatSti(FILMER[0])}')`)
const lan = (b) => side.evaluate((b) => fetch('/api/library/loans', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.status), b)
await lan({ library_id: 2, borrower: 'Per', lent_on: dag(30), due_on: dag(5) })
await lan({ library_id: 8, borrower: 'Anne', lent_on: dag(3), due_on: dag(-25) })
await side.reload()
await side.waitForSelector('#app:not(.hidden)')
await sov(1200)

// Oversikt: Søk med «Ny her?», bjellen, profilknappen, ? og fanene
await fane('search')
await side.evaluate(() => { localStorage.removeItem('filmtip_hjelp_tips'); document.querySelector('#hjelp-tips').classList.remove('hidden') })
await ta('oversikt', { merker: [['#hjelp-tips-lenke', 1, 'o'], ['#side-hjelp', 2], ['#notice-bell', 3, 'v'], ['#profile-menu summary', 4, 'u'], ['nav[role=tablist] [data-tab=lists]', 5, 'o']] })
await side.click('#hjelp-tips-lukk')
await side.evaluate(() => document.querySelectorAll('[data-banner-hide]').forEach((b) => b.click()))

// Søk
await side.setViewportSize({ width: 390, height: 1400 })
await side.fill('#q', 'Fjordlys')
await side.press('#q', 'Enter')
await sov(1500)
await ta('sok', { merker: [['#q', 1, 'v'], ['#search-kinds', 2], ['tekst:Sjanger', 3, 'o'], ['#results .movie img', 4, 'm']], fra: '#side-tittel', til: '#results .movie', pad: 8 })

// Filmvinduet (høy skjerm, så hele vinduet er synlig, og utsnitt av det)
await side.setViewportSize({ width: 390, height: 3400 })
await side.click('#results .movie')
await sov(2200)
await ta('filmvindu', { merker: [['tekst:Mitt bibliotek', 1, 'v'], ['tekst:Vil kjøpe', 2, 'v'], ['tekst:Lån ut', 3, 'v'], ['tekst:Del i chat', 4, 'v']], fra: '#modal-body', til: 'tekst:Fjern', pad: 16 })
await ta('karakter', { merker: [['tekst:Jeg har sett denne', 1], ['tekst:Vil se', 2, 'o'], ['tekst:Din karakter', 3], ['#ml-details summary', 4]], fra: 'tekst:Karakter', til: 'tekst:Opprett ny liste', pad: 14 })
await ta('anbefal', { merker: [['#comment', 1], ['#rec-btn', 2]], fra: '#rec-title', til: '#rec-btn', pad: 14 })
await side.evaluate(() => { const d = [...document.querySelectorAll('#modal-body details')].find((x) => x.querySelector('summary')?.innerText.includes('tgave')); if (d) d.open = true })
await side.click('[data-ed-label]')
await sov(1200)
await ta('fra-label', { merker: [['[data-ed-label]', 1, 'o'], ['[data-lr]', 2, 'v']], fra: '[data-ed-label]', til: 'tekst:Criterion-listen', pad: 30 })
await side.click('[data-lr-close]').catch(() => {})
await side.click('[data-utlan-ny]')
await sov(800)
await ta('utlan', { merker: [['[name=borrower]', 1, 'o'], ['[name=due_on]', 2, 'o'], ['#modal-body form button[type=submit]', 3]], fra: 'tekst:Lån ut', til: '#modal-body form', pad: 14 })
await side.evaluate(() => closeModal())
await side.setViewportSize({ width: 390, height: 844 })

// Bibliotek
await fane('library')
await side.selectOption('#lib-sort', 'added_desc')
await sov(1200)
await ta('bibliotek', { merker: [['#lib-owner', 1], ['#lib-q', 2], ['#lib-filter-toggle', 3, 'o'], ['#lib-meny summary', 4, 'o'], ['#lib-dice', 5, 'v'], ['#lib-add-fab, .lib-legg-til, #lib-add', 6, 'v']] })
await side.evaluate(() => (document.querySelector('#lib-meny').open = true))
await side.click('#lib-loans')
await sov(1000)
await ta('utlant', { merker: [['#loan-list [data-utlan-tilbake]', 1, 'v']], fra: '#side-tittel', til: '#loan-list', pad: 10 })
await side.evaluate(() => document.querySelector('#lib-loans').click())

// Lister
await fane('lists')
await ta('lister', { merker: [['tekst:Mine lister', 1, 'v'], ['#list-new', 2, 'v'], ['tekst:Vil se', 3, 'o'], ['tekst:Anbefalinger', 4]] })

// Filmkveld
await side.setViewportSize({ width: 390, height: 1500 })
await fane('nights')
await side.click('text=Filmkveld hos Ola')
await sov(1500)
await ta('filmkveld', { merker: [['tekst:Kommer du?', 1], ['#night-q', 2], ['[data-vote]', 3, 'o']], fra: 'tekst:Filmkveld hos Ola', til: 'tekst:Måneskinnsbyen', pad: 14 })
await side.setViewportSize({ width: 390, height: 844 })

// Varsler og profilmenyen
await fane('search')
await side.click('#notice-bell')
await sov(1200)
await ta('varsler', { merker: [['[data-push-on]', 1], ['.varsel-rad', 2, 'v']] })
await side.evaluate(() => closeModal())
await side.evaluate(() => (document.querySelector('#profile-menu').open = true))
await ta('profilmeny', { merker: [['#profile-theme', 1], ['#profile-push', 2], ['#profile-menu a[href="/hjelp.html"]', 3], ['#logout', 4]], fra: 'header', til: '#logout', pad: 14 })

if (feil.length) console.log('Feil i siden:', feil)
await nettleser.close()
process.exit(0)
