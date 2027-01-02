// Safari-test (punkt 568, 2026-12-29): det samme som har gitt Safari-feil på iPhone i det siste, kjørt i WebKit (motoren i
// Safari) med iPhone-størrelse via Playwright. Fanger mange Safari-feil før de går live, men er ikke helt lik en ekte iPhone.
// Bruker de oppdiktede filmene og den falske TMDB-en fra skjermbildene i Hjelp (scripts/hjelpebilder/), så filmvinduet
// kan åpnes. Innloggingen skjer med et kall til API-et, ikke i skjemaet, så testen ikke arver feilen i punkt 501.
// Kjør: npx playwright install webkit (første gang), så npm run test:safari. Skjermbilder i /tmp/filmtips-safari/.
// MOTOR=chromium kjører det samme i Chromium (der WebKit ikke kan lastes ned, f.eks. i skyøkta).
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import { chromium, devices, webkit } from 'playwright'
import { FILMER, plakat, plakatSti } from '../scripts/hjelpebilder/demo.mjs'
import { startTmdb } from '../scripts/hjelpebilder/tmdb-demo.mjs'

const PORT = 8791
const BASE = `http://localhost:${PORT}`
const DATA = '/tmp/filmtips-safari-data'
const BILDER = '/tmp/filmtips-safari'
const MOTOR = process.env.MOTOR || 'webkit'
const sov = (ms) => new Promise((r) => setTimeout(r, ms))
const start0 = Date.now()
fs.mkdirSync(BILDER, { recursive: true })

// ---------- Data ----------
const sql = (s) => `'${String(s).replace(/'/g, "''")}'`
const rader = []
FILMER.slice(0, 8).forEach((f, i) => {
	rader.push(`INSERT INTO library (title, year, formats, runtime, director, tmdb_id, tmdb_title, poster_path, match, owner, media_type) VALUES (${sql(f.title)}, ${f.year}, ${sql(f.format)}, ${f.runtime}, ${sql(f.regi)}, ${f.id}, ${sql(f.title)}, ${sql(plakatSti(f))}, 'exact', 'Hallgeir', 'movie');`)
	const imdb = `tt9${String(f.id).slice(-6)}`
	rader.push(`INSERT INTO imdb_ids (media_type, tmdb_id, imdb_id) VALUES ('movie', ${f.id}, '${imdb}');`)
	rader.push(`INSERT INTO imdb_ratings (imdb_id, rating, votes) VALUES ('${imdb}', ${f.imdb}, ${20000 + i * 3100});`)
	if (i % 2 === 0) rader.push(`INSERT INTO ratings (tmdb_id, title, poster_path, username, rating) VALUES (${f.id}, ${sql(f.title)}, ${sql(plakatSti(f))}, 'Hallgeir', ${7 + (i % 3)});`)
})
// Lang tittel og tre regissører uten TMDB (punkt 553b): raden skal ikke bli høyere enn de andre
rader.push(`INSERT INTO library (title, year, formats, owner, director, runtime) VALUES ('Female Prisoner Scorpion: #701''s Grudge Song', 1973, 'Blu-ray', 'Hallgeir', 'Yasuharu Hasebe|Roscoe ''Fatty'' Arbuckle|Buster Keaton', 89);`)
// Den Norske Filmfestivalen 1996 med to lister (punkt 512–517 og 556)
rader.push(`INSERT INTO film_lists (id, username, title, ranked, locked, category) VALUES (1, 'Hallgeir', 'Den Norske Filmfestivalen 1996: Hovedprogram', 0, 1, 'Den Norske Filmfestivalen / 1996'), (2, 'Hallgeir', 'Den Norske Filmfestivalen 1996: Barnefilmfest', 0, 1, 'Den Norske Filmfestivalen / 1996');`)
FILMER.slice(0, 4).forEach((f, n) => rader.push(`INSERT INTO film_list_items (list_id, tmdb_id, title, year, poster_path, position) VALUES (${n < 3 ? 1 : 2}, ${f.id}, ${sql(f.title)}, '${f.year}', ${sql(plakatSti(f))}, ${n + 1});`))

// ---------- Server ----------
const prosesser = []
process.on('exit', () => prosesser.forEach((p) => { try { process.kill(-p.pid, 'SIGKILL') } catch {} }))
fs.rmSync(DATA, { recursive: true, force: true })
const d1 = (...args) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', `--persist-to=${DATA}`, ...args], { stdio: 'pipe' })
d1('--file=schema.sql')
fs.writeFileSync(`${DATA}/safari.sql`, rader.join('\n'))
d1(`--file=${DATA}/safari.sql`)
const tmdb = await startTmdb(9911)
const vars = ['APP_PASSWORD:test-signeringsnokkel', 'ADMIN_PASSWORD:test-admin', 'TMDB_API_KEY:test']
prosesser.push(spawn('npx', ['wrangler', 'dev', 'scripts/hjelpebilder/worker.ts', `--port=${PORT}`, `--persist-to=${DATA}`, ...vars.flatMap((v) => ['--var', v])], { stdio: 'ignore', detached: true }))
for (let t = Date.now(); ; ) {
	try { if ((await fetch(`${BASE}/api/login-info`)).ok) break } catch {}
	if (Date.now() - t > 90000) throw new Error('serveren startet ikke')
	await sov(300)
}
const klar = Date.now()

// ---------- Nettleser ----------
const { defaultBrowserType, ...iphone } = devices['iPhone 13']
const nettleser = await (MOTOR === 'chromium' ? chromium : webkit).launch()
const ctx = await nettleser.newContext({ ...iphone, locale: 'nb-NO', timezoneId: 'Europe/Oslo', serviceWorkers: 'block' })
await ctx.route('https://image.tmdb.org/**', (route) => {
	const navn = new URL(route.request().url()).pathname.split('/').pop()
	const film = FILMER.find((f) => plakatSti(f).slice(1) === navn)
	return film ? route.fulfill({ status: 200, contentType: 'image/svg+xml', body: plakat(film) }) : route.fulfill({ status: 404 })
})
const problemer = []
const side = await ctx.newPage()
side.on('pageerror', (e) => problemer.push(`JS-feil: ${e.message}`))
side.on('console', (m) => m.type() === 'error' && !/status of 40[134]/.test(m.text()) && problemer.push(`console.error: ${m.text()}`))
side.on('response', (r) => r.url().startsWith(`${BASE}/`) && r.status() >= 500 && problemer.push(`${r.status()} ${r.url()}`))
side.setDefaultTimeout(10_000)
const bilde = (navn) => side.screenshot({ path: `${BILDER}/${navn}.png` })

let antall = 0
async function steg(navn, fn) {
	const t = Date.now()
	try {
		await fn()
		antall++
		console.log(`ok   ${navn} (${((Date.now() - t) / 1000).toFixed(1)} s)`)
	} catch (e) {
		await bilde('feil').catch(() => {})
		const tekst = `${navn}: ${e.message}\n${problemer.join('\n')}`
		console.log(`FEIL ${tekst}`)
		if (process.env.GITHUB_ACTIONS) console.log(`::error title=Safari-test (${MOTOR})::${tekst.replace(/%/g, '%25').replace(/\n/g, '%0A')}`)
		process.exit(1)
	}
}
const ingenProblemer = () => assert.deepEqual(problemer, [], 'feil i nettleseren')
// Feiler med de ytterste elementene som stikker ut til høyre, så årsaken kan finnes fra loggen alene
const ingenSidelengs = async () => {
	const m = await side.evaluate(() => {
		const navn = (e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 4).join('.') : ''}`
		const ut = [...document.querySelectorAll('body *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1)
		const ytterst = ut.filter((e) => !ut.includes(e.parentElement)).slice(0, 6).map((e) => `${navn(e)} ${Math.round(e.getBoundingClientRect().left)}–${Math.round(e.getBoundingClientRect().right)} «${(e.textContent || '').trim().slice(0, 30)}»`)
		return { bredde: document.documentElement.scrollWidth, skjerm: innerWidth, ytterst }
	})
	assert.ok(m.bredde <= m.skjerm + 1, `siden er bredere enn skjermen: ${m.bredde} > ${m.skjerm}\n${m.ytterst.join('\n')}`)
}
// Bredde og høyde på etiketten i karaktermerkene (Filmtip og IMDb), avrundet
const merkeMal = (sel) => side.evaluate((sel) => [...document.querySelectorAll(sel)].filter((b) => b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10] }), sel)

await steg('innlogging (via API-et) og appen åpnes', async () => {
	const r = await ctx.request.post(`${BASE}/api/pin-login`, { data: { username: 'Hallgeir', pin: '123456', create: true } })
	assert.equal(r.status(), 200, await r.text())
	await side.goto(`${BASE}/`)
	await side.waitForSelector('#app:not(.hidden)')
	assert.equal(await side.evaluate(() => innerWidth), 390)
})

for (const fane of ['search', 'library', 'lists', 'nights', 'stats', 'chat']) {
	await steg(`fanen ${fane} åpnes uten feil og uten sidelengs rulling`, async () => {
		await side.click(`[data-tab="${fane}"]`)
		await side.waitForSelector(`#tab-${fane}:not(.hidden)`)
		await sov(500)
		await ingenSidelengs()
		await bilde(`fane-${fane}`)
		ingenProblemer()
	})
}

await steg('Bibliotek-listen: like høye rader, hele plakater i 2:3, og Filmtip- og IMDb-merket like store (punkt 553b–566)', async () => {
	await side.click('[data-tab="library"]')
	await side.waitForSelector('#lib-list [data-lid]')
	if ((await side.evaluate(() => localStorage.getItem('filmtips_lib_view'))) !== 'list') await side.click('#lib-view')
	await side.waitForFunction(() => localStorage.getItem('filmtips_lib_view') === 'list' && document.querySelector('#lib-list .lib-item .imdb-badge'))
	await sov(400)
	const m = await side.evaluate(() =>
		[...document.querySelectorAll('#lib-list .lib-item')].filter((b) => b.getClientRects().length).map((b) => {
			const p = b.firstElementChild.getBoundingClientRect()
			return { tittel: b.textContent.trim().slice(0, 30), hoyde: Math.round(b.parentElement.getBoundingClientRect().height), forhold: p.height / p.width }
		}),
	)
	assert.ok(m.length >= 9, `for få rader: ${m.length}`)
	const hoyder = [...new Set(m.map((r) => r.hoyde))]
	assert.equal(hoyder.length, 1, `radene har ulik høyde: ${JSON.stringify(m.map((r) => [r.tittel, r.hoyde]))}`)
	assert.ok(hoyder[0] <= 150, `radene er for høye: ${hoyder[0]} px`)
	for (const r of m) assert.ok(Math.abs(r.forhold - 1.5) < 0.02, `plakaten er ikke 2:3: ${JSON.stringify(r)}`)
	const ft = await merkeMal('#lib-list .ft-badge:not(.kar-tom) b')
	const imdb = await merkeMal('#lib-list .imdb-badge b')
	assert.ok(ft.length && imdb.length, `mangler merker: Filmtip ${ft.length}, IMDb ${imdb.length}`)
	const alle = [...new Set([...ft, ...imdb].map((s) => s.join('×')))]
	assert.deepEqual(alle, ['48×16'], `merkene har ulik størrelse (skal være 48×16 px): ${alle.join(', ')}`)
	await ingenSidelengs()
	await bilde('bibliotek-liste')
	ingenProblemer()
})

await steg('filmvinduet åpnes, passer i bredden, har like store merker, og lukkes', async () => {
	await side.click(`#lib-list .lib-item:has-text("${FILMER[0].title}")`)
	await side.waitForSelector('#modal:not(.hidden) #modal-filmtip .ft-badge')
	await side.waitForSelector('#modal-imdb .imdb-badge')
	await sov(600)
	const ft = await merkeMal('#modal-filmtip .ft-badge b')
	const imdb = await merkeMal('#modal-imdb .imdb-badge b')
	assert.deepEqual(ft, imdb, `Filmtip ${JSON.stringify(ft)} og IMDb ${JSON.stringify(imdb)} er ikke like store i filmvinduet (punkt 562)`)
	// Vinduet og knappene i det skal ligge innenfor skjermen (bakgrunnsbildet kan stikke ut, det er klippet)
	const bredde = await side.evaluate(() => {
		const r = document.querySelector('#modal-body').parentElement.getBoundingClientRect()
		const utenfor = [...document.querySelectorAll('#modal-body button, #modal-body a, #modal-body h2, #modal-body img')].filter((e) => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map((e) => [e.textContent.trim().slice(0, 20) || e.tagName, Math.round(e.getBoundingClientRect().left), Math.round(e.getBoundingClientRect().right)]).filter(([, v, h]) => v < -1 || h > innerWidth + 1)
		return { venstre: Math.round(r.left), hoyre: Math.round(r.right), side: document.documentElement.scrollWidth, utenfor }
	})
	assert.ok(bredde.venstre >= 0 && bredde.hoyre <= 390 && bredde.side <= 391 && !bredde.utenfor.length, `filmvinduet er bredere enn skjermen: ${JSON.stringify(bredde)}`)
	const rull = await side.evaluate(() => { const p = document.querySelector('#modal-body').parentElement; return [p.scrollWidth, p.clientWidth] })
	assert.ok(rull[0] <= rull[1] + 1, `filmvinduet kan rulles sidelengs: ${rull}`)
	await bilde('filmvindu')
	await side.click('#modal-close')
	await side.waitForSelector('#modal', { state: 'hidden' })
	ingenProblemer()
})

await steg('Lister → Den Norske Filmfestivalen: én side per nivå (punkt 608), Tilbake går til året, og Rediger følger ikke med til neste liste (punkt 517 og 556)', async () => {
	const mappe = (sti) => `#lists-list > div > [data-ref-mappe="${sti}"]`
	const paNiva = (k) => side.waitForFunction((k) => document.querySelector('[data-ref-hode]')?.dataset.refHode === k && [...document.querySelectorAll('#lists-list [data-list]')].some((b) => b.getClientRects().length), k)
	const liste = (navn) => side.locator('#lists-list [data-list]', { hasText: navn })
	await side.click('[data-tab="lists"]')
	await side.evaluate(() => localStorage.removeItem('filmtips_ref_sti'))
	await side.click('[data-lists-section="ref"]')
	await side.click(mappe('Filmfestivaler og Filmpriser'))
	await side.click(mappe('Filmfestivaler og Filmpriser / Den Norske Filmfestivalen'))
	await side.waitForSelector(`${mappe('Filmfestivaler og Filmpriser / Den Norske Filmfestivalen / 1996')} img`)
	await ingenSidelengs()
	await bilde('festival-aarene')
	await side.click(mappe('Filmfestivaler og Filmpriser / Den Norske Filmfestivalen / 1996'))
	await paNiva('Den Norske Filmfestivalen / 1996')
	await liste('Hovedprogram').click()
	await side.waitForFunction(() => document.querySelector('#list-back')?.textContent.includes('1996'))
	await side.click('[data-list-edit]')
	await side.waitForSelector('#list-edit [data-list-form]')
	await bilde('liste-rediger')
	await side.click('#list-back')
	await paNiva('Den Norske Filmfestivalen / 1996')
	await liste('Barnefilmfest').click()
	await side.waitForFunction(() => document.querySelector('#list-head h2')?.textContent.includes('Barnefilmfest'))
	assert.ok(await side.evaluate(() => document.querySelector('#list-edit').classList.contains('hidden') && !document.querySelector('#list-edit [data-list-form]')), 'skjemaet for Hovedprogram står igjen')
	await ingenSidelengs()
	await side.click('#list-back')
	await paNiva('Den Norske Filmfestivalen / 1996')
	await ingenSidelengs()
	await bilde('festival-aaret')
	// ← går ett nivå opp
	await side.click('[data-ref-opp]')
	await side.waitForFunction(() => document.querySelector('[data-ref-hode]')?.dataset.refHode === 'Den Norske Filmfestivalen')
	ingenProblemer()
})

await nettleser.close()
tmdb.close()
const s = (ms) => `${Math.round(ms / 1000)} s`
console.log(`\n${antall} steg ok i ${MOTOR} (${s(Date.now() - start0)} totalt: ${s(klar - start0)} oppstart, ${s(Date.now() - klar)} i nettleseren). Bilder i ${BILDER}/`)
process.exit(0)
