// Nettlesertest (idé fra Karmøy-fiskeappen og Samler, 2026-12-22): starter appen lokalt med en tom database og går
// gjennom den i Chrome på mobil og bred skjerm. Ingen npm-pakker ut over wrangler; nettleseren styres direkte.
// Kjør: npm run test:nettleser   (krever google-chrome). Skjermbilder havner i /tmp/filmtips-bilder/.
// FILMTIP_ADRESSE=http://… bruker en server som allerede kjører i stedet for å starte wrangler.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'

const PORT = 8787
const DEBUG = 9333
const BASE = process.env.FILMTIP_ADRESSE || `http://localhost:${PORT}`
const DATA = '/tmp/filmtips-e2e'
const BILDER = '/tmp/filmtips-bilder'
const ADMIN = 'test-admin-passord'
const sov = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync(BILDER, { recursive: true })

const prosesser = []
// Egen prosessgruppe, så også prosessene wrangler og Chrome starter, stoppes
const start = (kommando, args) => {
	const p = spawn(kommando, args, { stdio: 'ignore', detached: true })
	prosesser.push(p)
	return p
}
const rydd = () => {
	for (const p of prosesser) {
		try {
			process.kill(-p.pid, 'SIGKILL')
		} catch {}
	}
}
process.on('exit', rydd)

async function vent(fn, hva, ms = 10_000) {
	const t = Date.now()
	let sist = ''
	while (Date.now() - t < ms) {
		try {
			const svar = await fn()
			if (svar) return svar
		} catch (e) {
			sist = e.message
		}
		await sov(150)
	}
	throw new Error(`Tidsavbrudd: ${hva} ${sist}`)
}

// ---------- Server ----------
if (!process.env.FILMTIP_ADRESSE) {
	fs.rmSync(DATA, { recursive: true, force: true })
	const d1 = (...args) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', `--persist-to=${DATA}`, ...args], { stdio: 'pipe' })
	d1('--file=schema.sql')
	d1('--command', "INSERT INTO library (title, year, formats, owner) VALUES ('Testfilmen', 2000, 'DVD', 'Hallgeir'), ('Kveldens overraskelse', 1975, 'Blu-ray', 'Hallgeir')")
	// Knytt til min film (punkt 460): samme film hos Hallgeir (id 3, bare formatet) og Odd Harald (id 4, utgave med opplysninger)
	d1('--command', "INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Felles film', 1982, 'Blu-ray', 'Hallgeir', 990001, 'movie'), ('Felles film', 1982, 'Blu-ray', 'Odd Harald', 990001, 'movie')")
	d1('--command', "INSERT INTO library_editions (library_id, format, label, edition, description, extras, note) VALUES (4, 'Blu-ray', 'Arrow', 'Limited Edition', 'En omtale fra butikken.', 'Kommentarspor', 'Privat merknad\nKilde: https://www.arrowfilms.com/product/felles-film')")
	// Legg i mitt bibliotek (punkt 462): Odd Haralds box set (utgave 2) med Felles film og Felles oppfølger (id 5), som Hallgeir ikke har
	d1('--command', "INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Felles oppfølger', 1985, 'Blu-ray', 'Odd Harald', 990002, 'movie')")
	d1('--command', "INSERT INTO library_editions (library_id, format, label, edition) VALUES (4, 'Blu-ray', 'Arrow', 'Felles-samlingen')")
	d1('--command', 'INSERT INTO edition_films (edition_id, library_id, ord) VALUES (2, 4, 1), (2, 5, 2)')
	// TV-sesonger (punkt 487): Testserien (id 6) med sesong 1 som utgave, og sesong 2 som egen rad fra CLZ (id 7)
	d1('--command', "INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Testserien', 2024, 'Blu-ray', 'Hallgeir', 990010, 'tv'), ('Testserien: Season 2', 2025, 'DVD', 'Hallgeir', 990010, 'tv')")
	d1('--command', "INSERT INTO library_editions (library_id, format, label, edition) VALUES (6, 'Blu-ray', 'HBO', 'Sesong 1')")
	// Serie uten registrerte sesonger (punkt 501): «Har alle»
	d1('--command', "INSERT INTO library (title, year, formats, owner, tmdb_id, media_type) VALUES ('Tomserien', 2015, 'Blu-ray', 'Hallgeir', 990011, 'tv')")
	// Lang tittel i listevisningen på mobil (punkt 553b): raden skal ikke bli altfor høy (id 9)
	d1('--command', "INSERT INTO library (title, year, formats, owner, director, runtime) VALUES ('Female Prisoner Scorpion: #701''s Grudge Song', 1973, 'Blu-ray', 'Hallgeir', 'Yasuharu Hasebe|Roscoe ''Fatty'' Arbuckle|Buster Keaton', 89)")
	// Referanselister med nivå under kategorien (punkt 512): Den Norske Filmfestivalen → 1996, og en vanlig referanseliste
	d1('--command', "INSERT INTO film_lists (username, title, ranked, locked, category) VALUES ('Hallgeir', 'Den Norske Filmfestivalen 1996: Hovedprogram', 0, 1, 'Den Norske Filmfestivalen / 1996'), ('Hallgeir', 'Den Norske Filmfestivalen 1996: Barnefilmfest', 0, 1, 'Den Norske Filmfestivalen / 1996'), ('Hallgeir', 'Den Norske Filmfestivalen 1995: Hovedprogram', 0, 1, 'Den Norske Filmfestivalen / 1995'), ('Hallgeir', 'IMDb 250', 1, 1, 'Nettsteder'), ('Hallgeir', 'Gullpalmen', 0, 1, 'Filmfestivaler og Filmpriser')")
	// DVDBeaver under Nettsteder (punkt 590): år som nivå, gruppen Bokser med én liste per boks, så Blu-ray og 4K UHD
	d1('--command', "INSERT INTO film_lists (username, title, ranked, locked, category) VALUES ('Hallgeir', 'DVDBeaver 2026: 4K UHD', 1, 1, 'DVDBeaver / 2026'), ('Hallgeir', 'DVDBeaver 2026: Blu-ray', 1, 1, 'DVDBeaver / 2026'), ('Hallgeir', 'DVDBeaver 2026: 2. Boks B', 0, 1, 'DVDBeaver / 2026 / Bokser'), ('Hallgeir', 'DVDBeaver 2026: 1. Boks A', 0, 1, 'DVDBeaver / 2026 / Bokser')")
	start('npx', ['wrangler', 'dev', `--port=${PORT}`, `--persist-to=${DATA}`, '--var', 'APP_PASSWORD:test-signeringsnokkel', '--var', `ADMIN_PASSWORD:${ADMIN}`, '--var', 'TMDB_API_KEY:test'])
}
await vent(async () => (await fetch(`${BASE}/api/login-info`)).ok, 'serveren starter', 90_000)

// ---------- Nettleser ----------
fs.rmSync('/tmp/filmtips-chrome', { recursive: true, force: true })
start(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${DEBUG}`, '--user-data-dir=/tmp/filmtips-chrome', 'about:blank'])
const side = await vent(async () => (await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()).find((t) => t.type === 'page'), 'Chrome starter', 30_000)
const ws = new WebSocket(side.webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let id = 0
const venter = new Map()
const problemer = []
ws.onmessage = (m) => {
	const d = JSON.parse(m.data)
	if (d.id && venter.has(d.id)) {
		const { ok, feil } = venter.get(d.id)
		venter.delete(d.id)
		return d.error ? feil(new Error(d.error.message)) : ok(d.result)
	}
	const p = d.params
	// Trege svar (punkt 579): forespørsler som stoppes av treg(), slippes videre etter tregMs
	if (d.method === 'Fetch.requestPaused') return setTimeout(() => send('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {}), tregMs)
	if (d.method === 'Runtime.exceptionThrown') problemer.push(`JS-feil: ${p.exceptionDetails.exception?.description || p.exceptionDetails.text}`)
	if (d.method === 'Runtime.consoleAPICalled' && p.type === 'error') problemer.push(`console.error: ${p.args.map((a) => a.value || a.description).join(' ')}`)
	// Brudd på sikkerhetsreglene (CSP) og serverfeil. Svar som 401 før innlogging er ventet.
	if (d.method === 'Log.entryAdded' && p.entry.level === 'error' && /Content Security Policy/i.test(p.entry.text)) problemer.push(p.entry.text)
	if (d.method === 'Network.responseReceived' && p.response.url.startsWith(`${BASE}/`) && p.response.status >= 500) problemer.push(`${p.response.status} ${p.response.url}`)
}
const send = (method, params = {}) =>
	new Promise((ok, feil) => {
		venter.set(++id, { ok, feil })
		ws.send(JSON.stringify({ id, method, params }))
	})
const ev = async (uttrykk) => {
	const r = await send('Runtime.evaluate', { expression: uttrykk, awaitPromise: true, returnByValue: true })
	if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
	return r.result.value
}
// Gjør svarene på adresser som passer mønsteret (f.eks. '*/api/config') trege, for å teste kappløp i appen (punkt 579)
let tregMs = 0
const treg = (monster, ms) => ((tregMs = ms), send('Fetch.enable', { patterns: [{ urlPattern: monster }] }))
const utenTreg = () => send('Fetch.disable')
const til = (uttrykk, hva) => vent(() => ev(uttrykk), hva)
const synlig = (sel) => `!!document.querySelector('${sel}') && document.querySelector('${sel}').getClientRects().length > 0`
const trykk = (sel) => ev(`document.querySelector('${sel}').click()`)
const bilde = async (navn) => {
	const r = await send('Page.captureScreenshot', { format: 'png' })
	fs.writeFileSync(`${BILDER}/${navn}.png`, Buffer.from(r.data, 'base64'))
}

let antall = 0
async function steg(navn, fn) {
	try {
		await fn()
		antall++
		console.log(`ok   ${navn}`)
	} catch (e) {
		await bilde('feil').catch(() => {})
		const tekst = `${navn}: ${e.message}\n${problemer.join('\n')}`
		console.log(`FEIL ${tekst}`)
		// Vises som merknad på sjekken i GitHub
		if (process.env.GITHUB_ACTIONS) console.log(`::error title=Nettlesertest::${tekst.replace(/%/g, '%25').replace(/\n/g, '%0A')}`)
		process.exit(1)
	}
}
const ingenProblemer = () => assert.deepEqual(problemer, [], 'feil i nettleseren')

await send('Page.enable')
await send('Runtime.enable')
await send('Log.enable')
await send('Network.enable')

const FANER = ['search', 'library', 'lists', 'nights', 'stats', 'chat']
for (const [skjerm, width, height, mobile] of [['mobil', 390, 844, true], ['bred', 1280, 800, false]]) {
	await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
	await send('Network.clearBrowserCookies')
	await send('Page.navigate', { url: `${BASE}/` })

	await steg(`${skjerm}: innlogging med navn og PIN`, async () => {
		await til(`${synlig('#pin-login-form')} && document.querySelector('#login-user').options.length > 0`, 'innloggingen')
		await ev(`(() => { const n = document.querySelector('#login-user'); n.value = 'Hallgeir'; n.dispatchEvent(new Event('change'))
			for (const s of ['#login-pin', '#login-pin2']) document.querySelector(s).value = '123456' })()`)
		await trykk('#login-btn')
		// Feiler dette av og til i GitHub (bred, punkt 501): skriv ut hva innloggingen viser, så årsaken kan finnes
		await til(synlig('#app'), 'appen åpnes').catch(async (e) => {
			const tilstand = await ev(`JSON.stringify({ feil: document.querySelector('#pin-login-error')?.textContent, login: !document.querySelector('#login').classList.contains('hidden'), app: !document.querySelector('#app').classList.contains('hidden'), bruker: document.querySelector('#login-user').value, pin: document.querySelector('#login-pin').value.length, knapp: document.querySelector('#login-btn').textContent, url: location.href })`).catch(() => '?')
			throw new Error(`${e.message} ${tilstand}`)
		})
	})

	for (const fane of FANER) {
		await steg(`${skjerm}: fanen ${fane} åpnes uten feil og uten sidelengs rulling`, async () => {
			await trykk(`[data-tab="${fane}"]`)
			await til(synlig(`#tab-${fane}`), 'fanen vises')
			await sov(600)
			assert.ok(await ev('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'siden er bredere enn skjermen')
			await bilde(`${skjerm}-${fane}`)
			ingenProblemer()
		})
	}

	// Punkt 428: tastaturet dekket skrivefeltet i chatten på iPhone. Tastaturet etterlignes med et lavere vindu.
	if (mobile)
		await steg('mobil: chatten gir plass til tastaturet mens man skriver', async () => {
			await trykk('[data-tab="chat"]')
			await til(synlig('#chat-text'), 'skrivefeltet')
			await ev(`document.querySelector('#chat-text').focus()`)
			await send('Emulation.setDeviceMetricsOverride', { width, height: 420, deviceScaleFactor: 1, mobile })
			await til(`document.body.classList.contains('chat-skriver') && !(${synlig('nav[role="tablist"]')}) && !(${synlig('#side-tittel')})`, 'fanelinjen og sidetittelen skjules')
			await sov(600)
			// Punkt 429: på iPhone ruller iOS siden når tastaturet kommer. Chatten skal da ligge fast over det synlige området.
			for (const rull of [0, 300]) {
				await ev(`window.scrollTo(0, ${rull}); window.dispatchEvent(new Event('resize'))`)
				await sov(600)
				const m = await ev(`(() => { const vv = visualViewport, r = (s) => document.querySelector(s).getBoundingClientRect(); return { topp: r('#tab-chat').top, form: r('#chat-form').bottom, synligTopp: vv.offsetTop, synlig: vv.offsetTop + vv.height, liste: r('#chat-list').height } })()`)
				assert.ok(m.form <= m.synlig + 1, `skrivefeltet står bak tastaturet: ${JSON.stringify(m)}`)
				assert.ok(m.topp >= m.synligTopp - 1, `chatten starter over det synlige: ${JSON.stringify(m)}`)
				assert.ok(m.liste >= 150, `meldingslisten er for lav: ${JSON.stringify(m)}`)
			}
			await bilde('mobil-chat-tastatur')
			await ev(`document.querySelector('#chat-text').blur()`)
			await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
			await til(`!document.body.classList.contains('chat-skriver') && ${synlig('nav[role="tablist"]')}`, 'fanelinjen kommer tilbake')
			ingenProblemer()
		})

	await steg(`${skjerm}: filmen i biblioteket vises`, async () => {
		await trykk('[data-tab="library"]')
		await til(`document.querySelector('#lib-list').textContent.includes('Testfilmen') || !!document.querySelector('#lib-list [title*="Testfilmen"], #lib-list [alt*="Testfilmen"]')`, 'Testfilmen')
	})
}

// ---------- Hovedløypene (punkt 410) ----------
const skriv = (sel, tekst) => ev(`(() => { const el = document.querySelector('${sel}'); el.value = ${JSON.stringify(tekst)}; el.dispatchEvent(new Event('input', { bubbles: true })) })()`)
const libTekst = `document.querySelector('#lib-list').innerHTML`

await steg('søk i biblioteket viser bare filmene som passer', async () => {
	await trykk('[data-tab="library"]')
	await til(`${libTekst}.includes('Testfilmen') && ${libTekst}.includes('Kveldens overraskelse')`, 'begge filmene')
	await skriv('#lib-q', 'overraskelse')
	await til(`${libTekst}.includes('Kveldens overraskelse') && !${libTekst}.includes('Testfilmen')`, 'bare treffet står igjen')
	await skriv('#lib-q', '')
	await til(`${libTekst}.includes('Testfilmen')`, 'alle filmene tilbake')
	ingenProblemer()
})

await steg('Tittel A–Å og Å–A har bokstaver som kan foldes sammen (2026-12-28)', async () => {
	await trykk('[data-tab="library"]')
	await til(`${libTekst}.includes('Testfilmen')`, 'Testfilmen')
	const velgSort = (v) => ev(`(() => { const s = document.querySelector('#lib-sort'); s.value = '${v}'; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
	const hoder = `[...document.querySelectorAll('#lib-list [data-gruppe]')].map((h) => h.dataset.gruppe).join(',')`
	await velgSort('title')
	await til(`${hoder} === 'F,K,T'`, 'bokstavene F, K og T')
	await velgSort('title_desc')
	await til(`${hoder} === 'T,K,F'`, 'bokstavene T, K og F i Å–A')
	await trykk('#lib-list [data-gruppe="T"]')
	await til(`document.querySelector('#lib-list [data-g="T"]').hidden && !document.querySelector('#lib-list [data-g="K"]').hidden`, 'T er foldet sammen')
	await trykk('#lib-list [data-gruppe="T"]')
	await til(`!document.querySelector('#lib-list [data-g="T"]').hidden`, 'T er åpen igjen')
	await bilde('bibliotek-bokstaver')
	await velgSort('title')
	ingenProblemer()
})

await steg('listevisning på mobil: alle radene er like høye, plakaten er hel i 2:3, og ingen «Rett» oppå plakaten (punkt 553b–559)', async () => {
	await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
	await trykk('[data-tab="library"]')
	await til(`${libTekst}.includes('Female Prisoner')`, 'den lange tittelen')
	const tilListe = `localStorage.getItem('filmtips_lib_view') === 'list'`
	if (!(await ev(tilListe))) await trykk('#lib-view')
	await til(`${tilListe} && !!document.querySelector('#lib-list [data-lid="9"]')`, 'listevisningen')
	const m = await ev(`(() => { const knapp = document.querySelector('#lib-list [data-lid="9"]'), rad = knapp.parentElement, plakat = knapp.firstElementChild.getBoundingClientRect(); return { hoyde: rad.getBoundingClientRect().height, bredde: plakat.width, plakatHoyde: plakat.height, rett: document.querySelectorAll('#lib-list .fix-btn').length, fiks: knapp.hasAttribute('data-fixitem') } })()`)
	assert.ok(m.hoyde <= 150, `raden er for høy: ${JSON.stringify(m)}`)
	assert.ok(Math.abs(m.plakatHoyde / m.bredde - 1.5) < 0.02, `plakaten er ikke 2:3 (punkt 555b): ${JSON.stringify(m)}`)
	assert.equal(m.rett, 0, '«Rett» skal ikke stå oppå plakatene (punkt 559)')
	assert.ok(m.fiks, 'en film uten TMDB skal åpne Rett match når man trykker på den (punkt 559)')
	const hoyder = await ev(`[...new Set([...document.querySelectorAll('#lib-list .lib-item')].filter((b) => b.getClientRects().length).map((b) => Math.round(b.parentElement.getBoundingClientRect().height)))]`)
	assert.equal(hoyder.length, 1, `radene har ulik høyde: ${JSON.stringify(hoyder)}`)
	await bilde('bibliotek-liste-mobil')
	await trykk('#lib-view')
	await til(`localStorage.getItem('filmtips_lib_view') !== 'list'`, 'tilbake til bildegalleriet')
	await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
	ingenProblemer()
})

await steg('bytte mellom liste og plakater i Bibliotek tegner om med en gang, uten å tømme og hente på nytt (punkt 572)', async () => {
	await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
	await trykk('[data-tab="library"]')
	await til(`document.querySelectorAll('#lib-list .lib-item').length > 0`, 'filmene i biblioteket')
	const for_ = await ev(`document.querySelectorAll('#lib-list .lib-item').length`)
	// Sjekkes i samme øyeblikk som trykket: før punkt 572 ble listen tømt («Henter…») til den var hentet på nytt
	for (let i = 0; i < 2; i++) {
		const r = await ev(`(() => { const f = window.fetch; let hentet = 0; window.fetch = (...a) => (String(a[0]).includes('/api/library?') && hentet++, f(...a)); document.querySelector('#lib-view').click(); window.fetch = f; const el = document.querySelector('#lib-list'); return { liste: localStorage.getItem('filmtips_lib_view') === 'list', grid: el.classList.contains('grid'), filmer: el.querySelectorAll('.lib-item').length, hentet } })()`)
		assert.ok(r.hentet === 0 && r.filmer === for_ && r.grid === !r.liste, JSON.stringify({ ...r, for_ }))
	}
	await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
	ingenProblemer()
})

await steg('en film kan lånes ut, får merket «Utlånt», står i listen og kommer tilbake (punkt 420)', async () => {
	await trykk('[data-tab="library"]')
	await til(`${libTekst}.includes('Testfilmen')`, 'Testfilmen')
	const svar = await ev(`fetch('/api/library/loans', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ library_id: 1, borrower: 'Ola', lent_on: '2026-12-01', due_on: '2026-12-10' }) }).then((r) => r.status)`)
	assert.equal(svar, 200)
	await ev('loadLibrary(true)')
	await til(`${libTekst}.includes('Lånt ut til Ola') && !!document.querySelector('#lib-list .utlant-merke')`, 'merket i Bibliotek')
	await ev(`document.querySelector('#lib-meny').open = true`)
	await til(synlig('#lib-loans'), 'valget Utlånt')
	await trykk('#lib-loans')
	await til(`document.querySelector('#loan-list').textContent.includes('Testfilmen') && document.querySelector('#loan-list').textContent.includes('Over fristen')`, 'listen over utlån')
	assert.ok(!(await ev(synlig('#lib-list'))), 'resten av Bibliotek er skjult')
	await bilde('utlant-liste')
	await trykk('#loan-list [data-utlan-tilbake]')
	await til(`document.querySelector('#loan-list').textContent.includes('Ingenting er lånt ut')`, 'tom liste')
	await trykk('#lib-loans')
	await til(`${libTekst}.includes('Testfilmen') && !${libTekst}.includes('Lånt ut til')`, 'merket er borte')
	ingenProblemer()
})

await steg('«Legg utgaven i mitt bibliotek» fra en DVDBeaver-liste fyller inn skjemaet for ny utgave (punkt 595)', async () => {
	// Knappen i Lister setter forslaget og åpner filmvinduet; her tegnes Utgaver alene, som i steget under
	assert.deepEqual(await ev(`utgaveFraTekst('Radiance, Blu-ray')`), { label: 'Radiance', format: 'Blu-ray', edition: '' })
	assert.deepEqual(await ev(`utgaveFraTekst('Radical Japan: Survival and Desire (Radiance)')`), { label: 'Radiance', format: 'Blu-ray', edition: 'Radical Japan: Survival and Desire' })
	assert.equal(await ev(`utgaveFraTekst('Bruce Lee at Golden Harvest (Arrow, 4K UHD)').format`), '4K UHD')
	await ev(`(() => { const d = document.createElement('div'); d.id = 'editions'; d.dataset.for = 'movie:990001'; d.dataset.open = '1'
		d.style.cssText = 'position:fixed;inset:0;z-index:9999;overflow:auto;padding:12px;background:#0f172a'; document.body.prepend(d)
		utgaveForslag = { id: 990001, media_type: 'movie', label: 'Radiance', format: '4K UHD', edition: 'Testboks' } })()`)
	await ev(`api('/api/library?tmdb_id=990001&media_type=movie&all=1').then((d) => renderEditions(d.results))`)
	await til(`document.querySelector('#editions [data-f="label"]')?.value === 'Radiance'`, 'skjemaet med labelen fylt inn')
	const f = await ev(`({ navn: document.querySelector('#editions [data-f="edition"]').value, fmt: [...document.querySelectorAll('#editions [data-fmt-knapp][aria-pressed="true"]')].map((b) => b.dataset.fmtKnapp), brukt: utgaveForslag })`)
	assert.deepEqual(f, { navn: 'Testboks', fmt: ['4K UHD'], brukt: null })
	await bilde('utgave-fra-liste')
	await ev(`document.querySelector('#editions').remove()`)
	ingenProblemer()
})

await steg('«Knytt til min film» gir en kopi av utgaven Odd Harald har (punkt 460)', async () => {
	// Filmvinduet trenger TMDB, så boksen Utgaver tegnes alene her, med de samme radene som filmvinduet bruker
	await ev(`(() => { const d = document.createElement('div'); d.id = 'editions'; d.dataset.for = 'test'; d.dataset.open = '1'
		d.style.cssText = 'position:fixed;inset:0;z-index:9999;overflow:auto;padding:12px;background:#0f172a'; document.body.prepend(d) })()`)
	await ev(`api('/api/library?tmdb_id=990001&media_type=movie&all=1').then((d) => renderEditions(d.results))`)
	await til(`document.querySelector('#editions').textContent.includes('Finnes hos Odd Harald') && !!document.querySelector('#editions [data-ed-knytt]')`, 'knappen Knytt til min film')
	await bilde('knytt-utgave-for')
	await trykk('#editions [data-ed-knytt]')
	const mine = await vent(async () => {
		const e = (await ev(`api('/api/library/3/editions').then((d) => d.editions)`)) || []
		return e.length && e[0].label === 'Arrow' ? e : null
	}, 'utgaven i Hallgeirs bibliotek')
	assert.equal(mine.length, 1)
	assert.equal(mine[0].description, 'En omtale fra butikken.')
	assert.equal(mine[0].note, 'Kilde: https://www.arrowfilms.com/product/felles-film') // den private merknaden følger ikke med
	await ev(`api('/api/library?tmdb_id=990001&media_type=movie&all=1').then((d) => renderEditions(d.results))`)
	// Samme utgave vises bare én gang (punkt 488): Hallgeirs kort med «Odd Harald har også denne», og ikke kortet til Odd Harald
	await til(`document.querySelector('#editions').textContent.includes('Odd Harald har også denne')`, '«Odd Harald har også denne»')
	assert.equal(await ev(`(document.querySelector('#editions').textContent.match(/Limited Edition/g) || []).length`), 1)
	await bilde('knytt-utgave-etter')
	await ev(`document.querySelector('#editions').remove()`)
	ingenProblemer()
})

await steg('«Legg til tagg» ruller ned til velgeren, som står langt under knappen (punkt 507)', async () => {
	// Som i filmvinduet: taggene øverst, medvirkende og omtale imellom, og velgeren langt nede
	await ev(`(() => { const d = document.createElement('div'); d.id = 'tagg-test'
		d.style.cssText = 'position:fixed;inset:0;z-index:9999;overflow:auto;padding:12px;background:#0f172a'
		d.innerHTML = '<div id="modal-tags"></div><div style="height:2500px">Medvirkende og omtale</div><div id="tag-editor" class="hidden"></div>'
		document.body.prepend(d); initModalTags({ id: 990001 }, 'movie') })()`)
	await til(`!!document.querySelector('#tag-edit')`, 'knappen Legg til tagg')
	await trykk('#tag-edit')
	await til(`(() => { const r = document.querySelector('#tag-editor [data-chip-save]')?.getBoundingClientRect(); return !!r && r.top >= 0 && r.bottom <= innerHeight })()`, 'velgeren synlig på skjermen')
	await bilde('tagg-velger-synlig')
	await ev(`document.querySelector('#tagg-test').remove()`)
	ingenProblemer()
})

await steg('TV-sesonger: sesongraden og avkrysning for sesonger (punkt 487)', async () => {
	await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }) // bildene er til eieren
	await ev(`(() => { const d = document.createElement('div'); d.id = 'editions'; d.dataset.for = 'test'; d.dataset.open = '1'
		d.style.cssText = 'position:fixed;inset:0;z-index:9999;overflow:auto;padding:12px;background:' + getComputedStyle(document.body).backgroundColor; document.body.prepend(d) })()`)
	// TMDB er ikke tilgjengelig her: svaret fra TMDB (3 sendte sesonger, sesong 4 kommer) legges på svaret fra serveren
	await ev(`(() => { window.ektApi = api; api = (u, o) => ektApi(u, o).then((d) => (/\\/editions$/.test(u) && !o ? { ...d, serie: { utgitt: 3, episoder: 30, kommer: { nr: 4, dato: '2027-06-01' } } } : d)) })()`)
	const tegn = () => ev(`api('/api/library?tmdb_id=990010&media_type=tv&all=1').then((d) => renderEditions(d.results))`)
	await tegn()
	await til(`document.querySelectorAll('#editions [data-ses]').length === 3`, 'sesongraden')
	const t = await ev(`document.querySelector('#editions').textContent`)
	assert.ok(t.includes('Har 2 av 3 sesonger som er sendt') && t.includes('kommer 1. juni 2027'), t)
	await bilde('tv-sesonger-rad')
	// Sesong 3 merkes «Ikke utgitt på disk» (punkt 491), og så tilbake
	await trykk('#editions [data-ses="3"]:not([data-eid])')
	await til(synlig('#editions [data-ses-udisk="3"]'), 'valgene for sesong 3')
	await trykk('#editions [data-ses-udisk="3"]')
	await vent(async () => (await ev(`ektApi('/api/library/6/editions').then((d) => d.uten_disk.join(','))`)) === '3', 'merket i databasen')
	await tegn()
	await til(`document.querySelector('#editions').textContent.includes('3 · ikke på disk') && document.querySelector('#editions').textContent.includes('Har alle 2 sesongene som finnes')`, 'sesong 3 ikke på disk')
	await bilde('tv-sesonger-ikke-pa-disk')
	await trykk('#editions [data-ses="3"][data-udisk]')
	await til(synlig('#editions [data-ses-udisk="3"][data-av]'), 'valget Finnes på disk')
	await trykk('#editions [data-ses-udisk="3"][data-av]')
	await vent(async () => (await ev(`ektApi('/api/library/6/editions').then((d) => d.uten_disk.length)`)) === 0, 'merket er borte')
	await tegn()
	// Sesong 3 legges inn
	await til(synlig('#editions [data-ses="3"]:not([data-eid])'), 'sesong 3 igjen')
	await trykk('#editions [data-ses="3"]:not([data-eid])')
	await til(synlig('#editions [data-ses-legg="3"]'), 'Legg inn')
	await trykk('#editions [data-ses-legg="3"]')
	await vent(async () => (await ev(`ektApi('/api/library/6/editions').then((d) => d.editions.length)`)) === 2, 'utgaven for sesong 3')
	await tegn() // utenfor filmvinduet tegnes boksen ikke på nytt av seg selv
	await til(`document.querySelector('#editions').textContent.includes('Har alle 3 sesongene som finnes')`, 'sesong 3 lagt inn')
	const e = await ev(`ektApi('/api/library/6/editions').then((d) => d.editions.map((x) => x.edition).join(','))`)
	assert.equal(e, 'Sesong 1,Sesong 3')
	// Skjemaet: kryss av for sesonger, navnet fylles inn
	await trykk('#editions [data-ed-add="6"]')
	await til(synlig('[data-add-valg="selv"]'), 'valgene')
	await trykk('[data-add-valg="selv"]')
	await til(`document.querySelectorAll('[data-ses-valg]').length === 3`, 'avkrysning for sesongene')
	await trykk('[data-ses-valg="1"]')
	await trykk('[data-ses-valg="2"]')
	await trykk('[data-ses-valg="3"]')
	assert.equal(await ev(`document.querySelector('[data-f="edition"]').value`), 'Sesong 1–3')
	await ev(`document.querySelector('[data-ses-valg]').scrollIntoView()`)
	await bilde('tv-sesonger-skjema')
	// Semi-offisiell (punkt 501): kryss av og lagre, så får kortet merket og sesongen «semi»
	await ev(`document.querySelector('[data-semi]').click()`)
	await trykk('[data-fmt-knapp="Blu-ray"]')
	await trykk('[data-sk-lagre]')
	await vent(async () => (await ev(`ektApi('/api/library/6/editions').then((d) => d.editions.some((x) => x.semi === 1 && x.edition === 'Sesong 1–3'))`)), 'semi lagret')
	await tegn()
	await til(`document.querySelector('#editions').textContent.includes('Semi-offisiell') && document.querySelector('#editions').textContent.includes('· semi')`, 'merket Semi-offisiell')
	await bilde('semi-offisiell')
	// «Har alle» for en serie uten registrerte sesonger
	await ev(`api('/api/library?tmdb_id=990011&media_type=tv&all=1').then((d) => renderEditions(d.results))`)
	await til(`document.querySelector('#editions').textContent.includes('Sesongene er ikke registrert') && !!document.querySelector('#editions [data-ses-alle]')`, 'Sesongene er ikke registrert')
	await bilde('har-alle')
	await trykk('#editions [data-ses-alle]')
	await vent(async () => (await ev(`ektApi('/api/library/8/editions').then((d) => d.editions.map((x) => x.edition).join(','))`)) === 'Sesong 1,Sesong 2,Sesong 3', 'alle sesongene lagt inn')
	await ev(`(() => { api = ektApi; document.querySelector('#editions').remove() })()`)
	await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
	ingenProblemer()
})

await steg('«Legg i mitt bibliotek» i box set-vinduet legger inn settet og filmen som mangler (punkt 462)', async () => {
	await ev('openBoxSet(2)')
	await til(synlig('[data-box-mitt]'), 'knappen Legg i mitt bibliotek')
	await bilde('boxset-legg-i-mitt')
	await trykk('[data-box-mitt]')
	await til(`!document.querySelector('[data-box-mitt]') && document.querySelector('#modal-body').textContent.includes('Rediger box set og filmene')`, 'box setet er Hallgeirs')
	const rader = await ev(`api('/api/library?tmdb_id=990002&media_type=movie&all=1').then((d) => d.results.map((r) => r.owner).sort().join(','))`)
	assert.equal(rader, 'Hallgeir,Odd Harald')
	await ev('closeModal(true)')
	ingenProblemer()
})

await steg('en ny liste kan lages og åpnes', async () => {
	await trykk('[data-tab="lists"]')
	await til(synlig('#list-new'), 'knappen Ny liste')
	await trykk('#list-new')
	await til(synlig('#list-create [name=title]'), 'skjemaet')
	await ev(`(() => { const f = document.querySelector('#list-create form'); f.querySelector('[name=title]').value = 'Prøveliste fra testen'; f.requestSubmit() })()`)
	await til(`document.querySelector('#tab-lists').textContent.includes('Prøveliste fra testen')`, 'listen vises')
	await bilde('ny-liste')
	ingenProblemer()
})

await steg('«Om listen» kan skrives under Rediger og vises med kilde (punkt 486)', async () => {
	await til(synlig('[data-list-edit]'), 'knappen Rediger')
	await trykk('[data-list-edit]')
	await til(synlig('#list-edit [name=about]'), 'feltet Om listen')
	await ev(`(() => { const f = document.querySelector('#list-edit form'); f.querySelector('[name=about]').value = 'Kritikere stemmer hvert tiende år.'; f.querySelector('[name=about_url]').value = 'https://en.wikipedia.org/wiki/Sight_and_Sound'; f.requestSubmit() })()`)
	await til(synlig('[data-om-listen]'), 'Om listen')
	await ev(`document.querySelector('[data-om-listen]').open = true`)
	const t = await ev(`document.querySelector('[data-om-listen]').textContent`)
	assert.ok(t.includes('hvert tiende år') && t.includes('Sight and Sound på Wikipedia'), t)
	await bilde('om-listen')
	ingenProblemer()
})

await steg('film uten plakat får omslag i stil med gamle filmplakater etter sjanger (punkt 495)', async () => {
	const ut = await ev(`(() => { const d = document.createElement('div'); d.style.cssText = 'width:160px;aspect-ratio:2/3'; d.innerHTML = posterTag(null, 'Bride of the Desert', 'w342', { genres: 'Western|Drama', year: '1929' }); document.body.append(d); const r = { cls: d.firstElementChild.className, tittel: getComputedStyle(d.querySelector('.vp-tittel')).display, bredde: d.querySelector('.vp-motiv').getBoundingClientRect().width, ukjent: posterTag(null, 'X').includes('vp-film') }; d.remove(); return r })()`)
	assert.ok(ut.cls.includes('vp-western'), JSON.stringify(ut))
	assert.ok(ut.tittel !== 'none' && ut.bredde > 60 && ut.ukjent, JSON.stringify(ut))
	assert.equal(await ev(`fetch('/vendor/fonter/oswald-700.woff2').then((r) => r.status)`), 200, 'plakatskriften ligger i appen')
	ingenProblemer()
})

await steg('film uten TMDB kan legges i en liste og åpnes med omslaget (punkt 502)', async () => {
	await til(synlig('#list-add'), 'Legg til film')
	await ev(`(() => { document.querySelector('#list-egen').open = true; const el = document.querySelector('#list-egen-form').elements; el.title.value = 'Phantom of the Desert'; el.year.value = '1930'; el.genres.value = 'Western'; el.director.value = 'Harry Webb'; document.querySelector('#list-egen-form').requestSubmit() })()`)
	await til(`[...document.querySelectorAll('#list-items .list-movie')].some((e) => e.textContent.includes('Phantom of the Desert'))`, 'filmen i listen')
	await ev(`[...document.querySelectorAll('#list-items .list-movie')].find((e) => e.textContent.includes('Phantom of the Desert')).click()`)
	await til(`${synlig('#modal')} && document.querySelector('#modal-body .vplakat.vp-western') !== null`, 'filmvinduet med omslag')
	const t = await ev(`document.querySelector('#modal-body').textContent`)
	assert.ok(t.includes('Harry Webb') && t.includes('finnes ikke på TMDB'), t)
	await bilde('film-uten-tmdb')
	await trykk('#modal-close')
	ingenProblemer()
})

await steg('Karakter-delen i filmvinduet: Sett og Vil se som like knapper, hele «Hvordan?», familien kompakt (punkt 573)', async () => {
	await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }) // bildet er til eieren
	// Filmvinduet trenger TMDB, så Karakter-delen tegnes alene her (som Utgaver over), i et vindu med samme bredde og stil
	await ev(`(() => { const v = document.createElement('div'); v.id = 'test-vindu'; v.className = 'bg-slate-800 p-5'; v.style.cssText = 'position:fixed;inset:0;z-index:60;overflow:auto'; v.innerHTML = '<div id="ratings" class="text-sm text-slate-400"></div>'; document.body.append(v); initRatings({ id: 990001, title: 'Felles film', year: 1982 }, 'movie') })()`)
	await til(synlig('#seen-btn'), 'Sett-knappen')
	const k = await ev(`(() => { const a = document.querySelector('#seen-btn').getBoundingClientRect(), b = document.querySelector('#want-btn').getBoundingClientRect(); return { ah: a.height, bh: b.height, aw: Math.round(a.width), bw: Math.round(b.width), topp: a.top === b.top } })()`)
	assert.ok(k.ah >= 44 && k.ah === k.bh && k.aw === k.bw && k.topp, JSON.stringify(k))
	await trykk('#seen-btn')
	await til(`document.querySelector('#seen-btn')?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('#view-add')`, 'sett og Legg til visning')
	await trykk('#view-add')
	await til(`!!document.querySelector('.kar-visning')`, 'en visning')
	// Nedtrekket, datofeltet og søppelbøtta er like høye, og «Hvordan?» får plass (før: «Hvord» på iPhone)
	const v = await ev(`(() => { const r = document.querySelector('.kar-visning'), s = r.querySelector('select'), d = r.querySelector('input[type=date]'), x = r.querySelector('[data-view-del]'); const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(s).font; const ord = c.measureText('Hvordan?').width; const st = getComputedStyle(s); return { sh: s.getBoundingClientRect().height, dh: d.getBoundingClientRect().height, xh: x.getBoundingClientRect().height, plass: s.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight), ord, hoyre: Math.round(r.getBoundingClientRect().right), vindu: Math.round(document.querySelector('#test-vindu').getBoundingClientRect().right) - 20 } })()`)
	assert.ok(v.sh === 44 && v.dh === 44 && v.xh === 44 && v.plass >= v.ord && v.hoyre <= v.vindu, JSON.stringify(v))
	await trykk('[data-view-date]')
	await til(`document.querySelector('.kar-visning input[type=date]')?.value !== ''`, 'datoen i dag')
	// Karakter 8 med piltastene: verdien står i overskriften, Sett låses, og snittet og brikken vises
	await ev(`(() => { const r = document.querySelector('#rate-stars'); for (let i = 0; i < 15; i++) r.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })()`)
	await til(`document.querySelector('#rate-value')?.textContent === '8 av 10' && document.querySelector('#seen-btn')?.disabled && !!document.querySelector('.kar-brikke')`, 'karakteren lagret')
	const t = await ev(`document.querySelector('#ratings').textContent`)
	assert.ok(t.includes('snitt av 1') && !t.includes('Familien') && !t.includes('Sett av'), t)
	const smaa = await ev(`[...document.querySelectorAll('#ratings *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map((e) => e.textContent.trim())`)
	assert.deepEqual(smaa, [], 'tekst under 12 px')
	await bilde('karakter-delen')
	await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
	await sov(200)
	const pc = await ev(`(() => { const d = document.querySelector('.kar-visning input[type=date]'); return { b: d.clientWidth, s: d.scrollWidth } })()`)
	assert.ok(pc.s <= pc.b + 1, 'datoen får plass på PC ' + JSON.stringify(pc))
	await bilde('karakter-delen-pc')
	// Rydd: fjern karakteren og visningen, så resten av testen ser filmen som før
	await trykk('#rate-clear')
	await til(`document.querySelector('#rate-value')?.textContent === 'Ingen karakter' && !document.querySelector('#seen-btn').disabled`, 'karakteren fjernet')
	await trykk('[data-view-del]')
	await til(`!document.querySelector('.kar-visning')`, 'visningen fjernet')
	await trykk('#seen-btn')
	await til(`document.querySelector('#seen-btn')?.getAttribute('aria-pressed') === 'false'`, 'ikke sett')
	await ev(`document.querySelector('#test-vindu').remove()`)
	ingenProblemer()
})

await steg('Anbefalinger og kommentarer i filmvinduet som faner, med felt og Send i samme høyde (punkt 574)', async () => {
	await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }) // bildene er til eieren
	// Uten TMDB i testen: filmvinduet åpnes med opplysningene vi har (medvirkende og strømmetjenester mangler da)
	await ev(`window.confirm = () => true; openMovie({ id: 990001, title: 'Felles film', year: 1982, media_type: 'movie' })`)
	await til(`${synlig('[data-ak="recs"]')} && document.querySelector('#recs')?.textContent.includes('Ingen har anbefalt')`, 'fanene')
	let r = await ev(`({ recs: !document.querySelector('[data-ak-panel="recs"]').hidden, kom: document.querySelector('[data-ak-panel="comments"]').hidden, knapp: document.querySelector('#rec-btn').disabled, tekst: document.querySelector('#rec-btn').textContent.trim() })`)
	assert.ok(r.recs && r.kom && r.knapp && r.tekst === 'Gi karakter først', JSON.stringify(r))
	await trykk('[data-ak="comments"]')
	await til(synlig('[data-fc-form] textarea'), 'kommentarfeltet')
	const h = await ev(`(() => { const t = document.querySelector('[data-fc-form] textarea').getBoundingClientRect(), b = document.querySelector('[data-fc-form] button').getBoundingClientRect(); return { t: t.height, b: b.height, topp: Math.round(t.top) === Math.round(b.top) } })()`)
	assert.ok(h.t === 44 && h.b === 44 && h.topp, 'feltet og Send er like høye ' + JSON.stringify(h))
	await ev(`(() => { const t = document.querySelector('[data-fc-form] textarea'); t.value = 'Musikken er nydelig.'; t.closest('form').requestSubmit() })()`)
	await til(`document.querySelector('#film-comments .ak-innlegg')?.textContent.includes('Musikken') && document.querySelector('[data-ak-antall="comments"]').textContent === '1'`, 'kommentaren og antallet')
	await bilde('faner-kommentarer')
	// Med karakter blir anbefal-knappen aktiv og viser karakteren
	await ev(`(() => { const r = document.querySelector('#rate-stars'); for (let i = 0; i < 15; i++) r.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })()`)
	await til(`document.querySelector('#rec-btn') && !document.querySelector('#rec-btn').disabled && document.querySelector('#rec-btn').textContent.includes('Anbefal med')`, 'anbefal-knappen med karakter')
	await trykk('[data-ak="recs"]')
	await ev(`document.querySelector('[data-ak-panel="recs"]').scrollIntoView()`)
	await bilde('faner-anbefalinger')
	const smaa = await ev(`[...document.querySelectorAll('[data-ak-panel] *, .ak-faner *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map((e) => e.textContent.trim())`)
	assert.deepEqual(smaa, [], 'tekst under 12 px')
	// Rydd: slett kommentaren og karakteren
	await trykk('[data-ak="comments"]')
	await trykk('[data-fc-del]')
	await til(`!document.querySelector('[data-fc-del]')`, 'kommentaren slettet')
	await trykk('#rate-clear')
	await til(`document.querySelector('#rec-btn')?.disabled`, 'karakteren fjernet')
	await trykk('#seen-btn')
	await til(`document.querySelector('#seen-btn')?.getAttribute('aria-pressed') === 'false'`, 'ikke sett')
	await trykk('#modal-close')
	await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
	// TMDB-kallene for den falske filmen svarer 502 i testen; det er ventet
	for (let k = problemer.length - 1; k >= 0; k--) if (/\/api\/movie\/990001\/(trailer|credits|providers)/.test(problemer[k])) problemer.splice(k, 1)
	ingenProblemer()
})

await steg('bytte mellom liste og plakater i en åpen liste tegner om med en gang, uten å hente listen på nytt (punkt 570)', async () => {
	await til(synlig('#list-view'), 'visningsknappen')
	// Sjekkes i samme øyeblikk som trykket: før punkt 570 sto de gamle radene i rutenettet til listen var hentet på nytt
	for (let i = 0; i < 2; i++) {
		const r = await ev(`(() => { const f = window.fetch; let hentet = 0; window.fetch = (...a) => (String(a[0]).includes('/api/lists') && hentet++, f(...a)); document.querySelector('#list-view').click(); window.fetch = f; const el = document.querySelector('#list-items'), kort = el.querySelectorAll('.plakatkort').length, alle = el.querySelectorAll('.list-movie').length; return { grid: el.classList.contains('grid'), kort, alle, hentet } })()`)
		assert.ok(r.hentet === 0 && r.alle > 0 && (r.grid ? r.kort === r.alle : r.kort === 0), JSON.stringify(r))
	}
	ingenProblemer()
})

await steg('raden med utgave i en DVDBeaver-liste holder seg hel på PC og iPhone, med en liten knapp ved utgaven (punkt 597)', async () => {
	// Kolonnen edition kommer med endring 15, som Workeren kjører selv, så raden legges inn her og ikke før serveren starter
	if (!process.env.FILMTIP_ADRESSE) execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', `--persist-to=${DATA}`, '--command', "INSERT INTO film_list_items (list_id, tmdb_id, media_type, title, year, position, edition) SELECT id, 990001, 'movie', 'Felles film', '1950', 1, 'Radiance, Blu-ray' FROM film_lists WHERE title = 'DVDBeaver 2026: Blu-ray'"], { stdio: 'pipe' })
	await trykk('[data-tab="lists"]')
	const lid = await ev(`api('/api/lists').then((d) => (d.lists || d.results).find((l) => l.title === 'DVDBeaver 2026: Blu-ray').id)`)
	if ((await ev('lib.view')) !== 'list') await trykk('#list-view')
	for (const [w, h, mobil, navn] of [[1280, 800, false, 'utgave-rad-pc'], [390, 844, true, 'utgave-rad-iphone']]) {
		await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobil ? 2 : 1, mobile: mobil })
		await ev(`openList(${lid})`)
		await til(`!!document.querySelector('#list-items [data-utgave]')`, 'utgavelinjen')
		const r = await ev(`(() => { const u = document.querySelector('#list-items [data-utgave]'); const rad = u.closest('button.list-movie'); const k = u.querySelector('[data-utgave-legg]'); return { iRaden: !!rad, bunn: !!rad?.querySelector('.rad-bunn'), knappIRad: !!k && rad.contains(k), knapperIRad: rad?.querySelectorAll('button').length, hoyde: k?.getBoundingClientRect().height, bredde: k?.getBoundingClientRect().width } })()`)
		assert.ok(r.iRaden && r.bunn && r.knappIRad && r.knapperIRad === 0 && r.hoyde < 26 && r.bredde < 140, JSON.stringify(r))
		await bilde(navn)
	}
	await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
	await trykk('#list-back')
	ingenProblemer()
})

await steg('Referanselister: én side per nivå med sti (punkt 612), forsidebilde og korte navn under året (punkt 512), Tilbake går til nivået (punkt 517)', async () => {
	await trykk('[data-tab="lists"]')
	if (await ev(synlig('#list-back'))) await trykk('#list-back')
	await til(synlig('[data-lists-section="ref"]'), 'knappen Referanselister')
	await ev(`localStorage.removeItem('filmtips_ref_sti')`)
	await trykk('[data-lists-section="ref"]')
	const mappe = (sti) => `[data-ref-mappe="${sti}"]:not(nav [data-ref-mappe])`
	const radTekst = (sti) => `document.querySelector('${mappe(sti)}')?.textContent.replace(/\\s+/g, ' ').trim()`
	const listene = `[...document.querySelectorAll('#lists-list [data-list]')].map((x) => x.textContent.replace(/\\s+/g, ' ').trim())`
	const gaa = async (sti) => {
		await til(synlig(mappe(sti)), `mappen ${sti}`)
		await ev(`document.querySelector('${mappe(sti)}').click()`)
		await til(`document.querySelector('[data-ref-hode]')?.dataset.refHode === ${JSON.stringify(sti.split(' / ').filter((x) => !['Nettsteder', 'Filmfestivaler og Filmpriser'].includes(x) || !sti.includes(' / ')).join(' / '))}`, `nivået ${sti}`)
	}
	// Øverste nivå: bare kategoriene som mapper; festivalen ligger under Filmfestivaler og Filmpriser (punkt 586)
	await til(synlig(mappe('Nettsteder')), 'Nettsteder øverst')
	const topp = await ev(`[...document.querySelectorAll('#lists-list > div > [data-ref-mappe]')].map((x) => x.dataset.refMappe)`)
	assert.ok(topp.includes('Nettsteder') && topp.includes('Filmfestivaler og Filmpriser') && !topp.includes('Den Norske Filmfestivalen') && !topp.includes('DVDBeaver'), JSON.stringify(topp))
	assert.equal(await ev(`document.querySelectorAll('#lists-list [data-list]').length`), 0, 'ingen lister på øverste nivå')
	// Tallet er det som ligger rett under (punkt 594): Filmfestivaler = festivalen + Gullpalmen
	assert.ok((await ev(radTekst('Filmfestivaler og Filmpriser'))).includes('2 lister'), await ev(radTekst('Filmfestivaler og Filmpriser')))
	assert.ok(await ev(synlig('#lists-ref-info')), 'forklaringen øverst')
	await gaa('Filmfestivaler og Filmpriser')
	assert.ok(!(await ev(synlig('#lists-ref-info'))), 'forklaringen bare øverst')
	assert.ok((await ev(listene)).some((x) => x.includes('Gullpalmen')), 'Gullpalmen under Filmfestivaler')
	assert.ok((await ev(radTekst('Filmfestivaler og Filmpriser / Den Norske Filmfestivalen'))).includes('2 mapper'), await ev(radTekst('Filmfestivaler og Filmpriser / Den Norske Filmfestivalen')))
	await gaa('Filmfestivaler og Filmpriser / Den Norske Filmfestivalen')
	// Årene som mapper, nyeste først, med forsiden
	const aar = await ev(`[...document.querySelectorAll('#lists-list > div > [data-ref-mappe]')].map((x) => x.dataset.refMappe.split(' / ').pop())`)
	assert.deepEqual(aar, ['1996', '1995'])
	const bilde1996 = await ev(`document.querySelector('${mappe('Filmfestivaler og Filmpriser / Den Norske Filmfestivalen / 1996')} img[data-boksomslag]')?.getAttribute('src')`)
	assert.ok(bilde1996, 'forsiden på raden for 1996')
	assert.equal(await ev(`fetch('${bilde1996}').then((x) => x.status)`), 200, 'forsidebildet finnes')
	await gaa('Filmfestivaler og Filmpriser / Den Norske Filmfestivalen / 1996')
	const hode = await ev(`(() => { const h = document.querySelector('[data-ref-hode]'); return { sti: h.querySelector('nav').textContent.replace(/\\s+/g, ' ').trim(), tittel: h.querySelector('h2').textContent, opp: h.querySelector('[data-ref-opp]').textContent, bilde: !!h.querySelector('img') } })()`)
	assert.ok(hode.sti === 'Referanselister › Filmfestivaler og Filmpriser › Den Norske Filmfestivalen › 1996' && hode.tittel === 'Den Norske Filmfestivalen 1996' && hode.opp.includes('Den Norske Filmfestivalen') && hode.bilde, JSON.stringify(hode))
	// Korte navn, og Hovedprogrammet først (punkt 555)
	const l96 = await ev(listene)
	assert.ok(l96[0].startsWith('Hovedprogram') && !l96.some((x) => x.includes('Den Norske Filmfestivalen 1996:')), JSON.stringify(l96))
	await bilde('referanser-festival')
	// Tilbake fra en liste går til nivået (punkt 517)
	await ev(`[...document.querySelectorAll('#lists-list [data-list]')].find((b) => b.textContent.includes('Hovedprogram')).click()`)
	await til(`${synlig('#list-back')} && document.querySelector('#list-back').textContent.includes('1996')`, 'tilbakeknappen viser året')
	await trykk('#list-back')
	await til(`document.querySelector('[data-ref-hode]')?.dataset.refHode === 'Den Norske Filmfestivalen / 1996' && ${synlig('#lists-list [data-list]')}`, 'året igjen etter Tilbake')
	// Rediger på én liste, Tilbake, så en annen liste: skjemaet for den første skal ikke stå igjen (punkt 556)
	await ev(`[...document.querySelectorAll('#lists-list [data-list]')].find((b) => b.textContent.includes('Hovedprogram')).click()`)
	await til(`${synlig('[data-list-edit]')} && document.querySelector('#list-head h2').textContent.includes('Hovedprogram')`, 'Rediger på Hovedprogram')
	await trykk('[data-list-edit]')
	await til(synlig('#list-edit [data-list-form]'), 'redigeringsskjemaet')
	await trykk('#list-back')
	await til(`document.querySelector('[data-ref-hode]')?.dataset.refHode === 'Den Norske Filmfestivalen / 1996' && ${synlig('#lists-list [data-list]')}`, 'året igjen')
	await ev(`[...document.querySelectorAll('#lists-list [data-list]')].find((b) => b.textContent.includes('Barnefilmfest')).click()`)
	await til(`${synlig('#list-head h2')} && document.querySelector('#list-head h2').textContent.includes('Barnefilmfest')`, 'Barnefilmfest åpnes')
	assert.ok(await ev(`document.querySelector('#list-edit').classList.contains('hidden') && !document.querySelector('#list-edit [data-list-form]')`), 'skjemaet for Hovedprogram står ikke igjen')
	await trykk('#list-back')
	await til(`document.querySelector('[data-ref-hode]')?.dataset.refHode === 'Den Norske Filmfestivalen / 1996'`, 'tilbake til året')
	assert.ok(!(await ev(`!!document.querySelector('.festival-merknader')`)), '1996 har ingen merknader')
	// ← går ett nivå opp, og nettleserens tilbake gjør det samme
	await trykk('[data-ref-opp]')
	await til(`document.querySelector('[data-ref-hode]')?.dataset.refHode === 'Den Norske Filmfestivalen'`, '← til festivalen')
	// Merknadene for et år (punkt 554) står øverst på året
	await gaa('Filmfestivaler og Filmpriser / Den Norske Filmfestivalen / 1995')
	await til(synlig('.festival-merknader summary'), 'merknadene for 1995')
	await trykk('.festival-merknader summary')
	await til(`[...document.querySelectorAll('.festival-merknader li')].some((li) => li.offsetParent && li.textContent.includes('Leikr'))`, 'punktene i merknadene')
	await bilde('referanser-merknader')
	await ev('history.back()')
	await til(`document.querySelector('[data-ref-hode]')?.dataset.refHode === 'Den Norske Filmfestivalen'`, 'nettleserens tilbake går ett nivå opp')
	// Stien: trykk på Referanselister går til toppen
	await ev(`document.querySelector('[data-ref-hode] nav [data-ref-mappe=""]').click()`)
	await til(`!document.querySelector('[data-ref-hode]') && ${synlig(mappe('Nettsteder'))}`, 'stien til toppen')
	// DVDBeaver under Nettsteder: år, gruppen Bokser som mappe (teller som én liste, punkt 606), korte navn (punkt 590)
	assert.ok((await ev(radTekst('Nettsteder'))).includes('2 lister'), await ev(radTekst('Nettsteder')))
	await gaa('Nettsteder')
	assert.ok((await ev(`[...document.querySelectorAll('#lists-list [data-list]')].map((x) => x.parentElement.className)`)).every((c) => c.includes('flex-col')), 'Nettsteder står som rader')
	await gaa('Nettsteder / DVDBeaver')
	assert.ok((await ev(radTekst('Nettsteder / DVDBeaver / 2026'))).includes('3 lister'), await ev(radTekst('Nettsteder / DVDBeaver / 2026')))
	await gaa('Nettsteder / DVDBeaver / 2026')
	assert.equal(await ev(`document.querySelector('[data-ref-hode] h2').textContent`), 'DVDBeaver 2026')
	const l26 = await ev(listene)
	assert.ok(l26.length === 2 && l26[0].startsWith('Blu-ray') && l26[1].startsWith('4K UHD'), JSON.stringify(l26))
	await gaa('Nettsteder / DVDBeaver / 2026 / Bokser')
	const bokser = await ev(listene)
	assert.ok(bokser.length === 2 && bokser[0].startsWith('1. Boks A') && bokser[1].startsWith('2. Boks B'), JSON.stringify(bokser))
	// Lenger ned følger listene valget ▦/☰ (punkt 592 og 605)
	assert.ok(await ev(synlig('#lists-overview-view')), 'visningsknappen i Referanselister')
	const boksKlasse = `document.querySelector('#lists-list [data-list]').parentElement.className`
	const view = await ev('lib.view')
	assert.ok((await ev(boksKlasse)).includes(view === 'list' ? 'flex-col' : 'grid-cols-2'))
	await trykk('#lists-overview-view')
	await til(`${boksKlasse}.includes('${view === 'list' ? 'grid-cols-2' : 'flex-col'}')`, 'byttet visning')
	await trykk('#lists-overview-view')
	await til(`${boksKlasse}.includes('${view === 'list' ? 'flex-col' : 'grid-cols-2'}')`, 'tilbake til forrige visning')
	// Nivået huskes
	assert.equal(await ev(`localStorage.getItem('filmtips_ref_sti')`), JSON.stringify(['Nettsteder', 'DVDBeaver', '2026', 'Bokser']))
	// Søk viser alle treff med stien
	await ev(`(() => { const q = document.querySelector('#lists-q'); q.value = 'boks'; q.dispatchEvent(new Event('input')) })()`)
	await til(`document.querySelectorAll('#lists-list [data-list]').length === 2 && document.querySelector('#lists-list [data-list]').textContent.includes('Nettsteder › DVDBeaver › 2026 › Bokser')`, 'søketreff med sti')
	await ev(`(() => { const q = document.querySelector('#lists-q'); q.value = ''; q.dispatchEvent(new Event('input')) })()`)
	await til(`document.querySelector('[data-ref-hode]')?.dataset.refHode === 'DVDBeaver / 2026 / Bokser'`, 'nivået igjen etter søket')
	await ev(`document.querySelector('[data-ref-hode] nav [data-ref-mappe=""]').click()`)
	await trykk('[data-lists-section="lists"]')
	ingenProblemer()
})

await steg('en filmkveld kan foreslås', async () => {
	await trykk('[data-tab="nights"]')
	await til(`${synlig('#night-new')} || ${synlig('#night-form')}`, 'Filmkveld')
	if (!(await ev(synlig('#night-form')))) await trykk('#night-new')
	await til(synlig('#night-title'), 'skjemaet')
	await ev(`(() => { document.querySelector('#night-title').value = 'Prøvekveld'; document.querySelector('#night-date').value = '2030-01-05'; document.querySelector('#night-form').requestSubmit() })()`)
	await til(`${synlig('#night-view')} && document.querySelector('#night-head').textContent.includes('Prøvekveld')`, 'kvelden åpnes')
	await bilde('filmkveld')
	ingenProblemer()
})

await steg('Varsler viser valget «Varsler på telefonen», og profilmenyen åpner det (punkt 422)', async () => {
	await trykk('#notice-bell')
	await til(`document.querySelector('#push-panel')?.textContent.includes('Varsler på telefonen')`, 'feltet for varsler på telefonen')
	await til(`!!document.querySelector('#push-panel [data-push-on]')`, 'knappen «Slå på varsler her»')
	await bilde('varsler-telefon')
	await ev(`closeModal()`)
	await ev(`document.querySelector('#profile-menu').open = true`)
	await trykk('#profile-push')
	await til(`document.querySelector('#push-panel')?.textContent.includes('Varsler på telefonen')`, 'åpnet fra profilmenyen')
	await ev(`closeModal()`)
	ingenProblemer()
})

await steg('strekkodeleseren lastes fra appen selv, ikke fra et fremmed nettsted', async () => {
	await trykk('[data-tab="library"]')
	await til(synlig('#lib-add'), 'Legg til film')
	await trykk('#lib-add')
	await til(synlig('#add-scan'), 'vinduet Legg til')
	await trykk('#add-scan')
	// Uten kamera i testnettleseren stopper leseren med en feilmelding; ZXing lastes bare der BarcodeDetector mangler.
	// Her sjekkes at ZXing-fila ligger i appen, og at ingen skript kommer fra fremmede nettsteder.
	await til(`!document.querySelector('#add-error').classList.contains('hidden') || !!window.ZXing`, 'leseren svarte')
	assert.equal(await ev(`fetch('/vendor/zxing-0.21.3.min.js').then((r) => r.status)`), 200, 'ZXing ligger i appen')
	assert.ok(await ev(`![...document.scripts].some((s) => !s.src.startsWith(location.origin) && s.src)`), 'bare skript fra appen')
	await sov(500)
	await trykk('#add-close')
	problemer.length = 0 // uten kamera gir skanneren en feilmelding; den er ventet
})

await steg('appen er lagret på enheten og åpnes uten nett (service worker)', async () => {
	await til(`navigator.serviceWorker.ready.then(() => !!navigator.serviceWorker.controller)`, 'service workeren styrer siden')
	const lagret = await ev(`caches.open('filmtip-skall-v1').then((c) => c.keys()).then((k) => k.map((r) => new URL(r.url).pathname))`)
	for (const fil of ['/', '/js/navigasjon.js', '/js/felles.js', '/tailwind.css', '/ikoner.svg', '/hjelp.html']) assert.ok(lagret.includes(fil), `${fil} er ikke lagret`)
	assert.ok(!lagret.some((f) => f.startsWith('/api/')), 'ingenting fra /api/ skal lagres')
	// Alle skript og stilark som forsiden peker på, skal være lagret
	const trengs = await ev(`[...document.querySelectorAll('script[src], link[rel=stylesheet]')].map((e) => new URL(e.src || e.href).pathname).filter((p) => !p.startsWith('/vendor/'))`)
	assert.deepEqual(trengs.filter((f) => !lagret.includes(f)), [], 'filer som mangler i lageret')
	await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
	await send('Page.reload')
	await til(`document.title === 'Filmtip' && ${synlig('#offline')}`, 'siden lastes fra lageret og sier at nettet mangler')
	await sov(800)
	await bilde('uten-nett')
	await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
	await send('Page.reload')
	await til(synlig('#app'), 'appen åpnes igjen med nett')
	await sov(500)
	problemer.length = 0 // kallene til /api/ feilet mens nettet var av; det er ventet
})

await steg('admin logger inn og ser «Feil i appen»', async () => {
	await ev(`window.prompt = () => '${ADMIN}'`)
	await trykk('#admin')
	await til(synlig('#admin-bar'), 'admin-linjen')
	await trykk('#show-errors')
	await til(`document.querySelector('#errors-box').textContent.includes('Ingen feil')`, 'ingen feil ennå')
	ingenProblemer()
})

await steg('en feil i appen gir melding og telles', async () => {
	await ev(`setTimeout(() => { throw new Error('prøvefeil') })`)
	await til(`document.body.textContent.includes('Noe gikk galt i appen')`, 'meldingen')
	await bilde('feilmelding')
	await sov(500)
	await trykk('#show-errors')
	await trykk('#show-errors')
	await til(`/· 1$/.test(document.querySelector('#errors-box').textContent.trim())`, 'tellingen')
	await bilde('feil-i-appen')
	problemer.length = 0 // prøvefeilen var ventet
})

await steg('admin ser nattrapporten (punkt 508)', async () => {
	await trykk('#show-night')
	await til(`document.querySelector('#night-box').textContent.includes('Ingen nattjobber er logget')`, 'tom nattrapport')
	// Slik ser en natt med linjer ut (samme tegning som med svar fra /api/admin/nattrapport)
	await ev(`(() => {
		const t = (h, m) => new Date(Date.now() - 3600e3 * h - 60e3 * m).toISOString()
		document.querySelector('#night-box').innerHTML = visNattrapport([
			{ jobb: 'kopivakt', start: t(1, 0), ms: 2100, ok: false, tekst: 'Droplet-en (filmtip): klarte ikke å lage filmtip.db (varsel sendt)' },
			{ jobb: 'varsler', start: t(1, 2), ms: 64000, ok: true, tekst: 'Personer: 150 sjekket, 2 varsler · Serier: 88 sjekket, 0 varsler · Push: 1' },
			{ jobb: 'imdb', start: t(3, 30), ms: 41000, ok: true, tekst: '40 nye IMDb-id-er (0 igjen), 120 for Stream, 2 113 karakterer lest' },
			{ jobb: 'opprydding', start: t(5, 50), ms: 300, ok: true, tekst: '0 box set gjort om, 1 tomme utgaver fjernet' },
			{ jobb: 'sikkerhetskopi', start: t(6, 0), ms: 9000, ok: true, tekst: '2026-12-29: 4 210 kB, 3 nye bilder kopiert' },
		], 14)
	})()`)
	await til(`document.querySelector('#night-box').textContent.includes('1 feil')`, 'rød linje i rapporten')
	await bilde('nattrapport')
	await trykk('#show-night') // lukk igjen
	ingenProblemer()
})

await steg('admin kan laste opp plakat på en film uten plakat (punkt 583)', async () => {
	await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }) // bildet er til eieren
	// Meldingen fra steget «en feil i appen» kan stå igjen; fjern den, så en ny melding herfra vises
	await ev(`document.querySelectorAll('body > [role="status"]').forEach((b) => b.textContent.startsWith('Noe gikk galt') && b.remove())`)
	await ev(`openMovie({ id: 990582, title: 'Frygtelig lykkelig', year: 2008, media_type: 'movie', poster_path: null })`)
	await til(synlig('#film-plakat-opp [data-plakat-opp]'), 'knappen «Last opp plakat»')
	await sov(600)
	assert.ok(!(await ev(`[...document.querySelectorAll('body > [role="status"]')].some((b) => b.textContent.startsWith('Noe gikk galt'))`)), 'ingen feilmelding')
	await bilde('plakat-last-opp')
	// Filvelgeren kan ikke styres herfra: last opp et lite bilde med samme kall som knappen gjør
	const sti = await ev(`(async () => {
		const cv = document.createElement('canvas'); cv.width = 20; cv.height = 30; cv.getContext('2d').fillRect(0, 0, 20, 30)
		const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg'))
		const res = await fetch('/api/admin/plakat/movie/990582', { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob })
		return (await res.json()).poster_path
	})()`)
	assert.match(String(sti), /^\/api\/plakat\/movie\/990582\/\d+\.jpg$/)
	await ev(`openMovie({ id: 990582, title: 'Frygtelig lykkelig', year: 2008, media_type: 'movie', poster_path: ${JSON.stringify(sti)} })`)
	await til(`${synlig('[data-plakat-fjern]')} && [...document.querySelectorAll('#film-bilder img')].some((i) => i.complete && i.naturalWidth === 20)`, 'plakaten og «Fjern plakat»')
	await ev(`window.confirm = () => true; document.querySelector('[data-plakat-fjern]').click()`)
	await til(`${synlig('#film-plakat-opp [data-plakat-opp]')} && !document.querySelector('[data-plakat-fjern]')`, 'plakaten fjernet')
	await trykk('#modal-close')
	await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false })
	// TMDB-kallene for den falske filmen svarer 502 i testen; det er ventet. Filmvinduet ble åpnet tre ganger: vent til alle
	// tre har fått svar, så et sent svar ikke havner i neste steg (feilet slik i GitHub)
	await vent(() => problemer.filter((p) => /\/api\/movie\/990582\/credits/.test(p)).length >= 3, 'svarene for den falske filmen')
	await sov(1000)
	for (let k = problemer.length - 1; k >= 0; k--) if (/\/api\/movie\/990582\//.test(problemer[k])) problemer.splice(k, 1)
	ingenProblemer()
})

await steg('tekst om stedene i Referanselister: de første tekstene, og admin kan endre (punkt 600)', async () => {
	await trykk('[data-tab="lists"]')
	if (await ev(synlig('#list-back'))) await trykk('#list-back')
	await ev(`localStorage.setItem('filmtips_ref_sti', '[]')`)
	await trykk('[data-lists-section="ref"]')
	// Teksten står øverst på siden for Nettsteder (punkt 612)
	await til(synlig('#lists-list > div > [data-ref-mappe="Nettsteder"]'), 'Nettsteder')
	await trykk('#lists-list > div > [data-ref-mappe="Nettsteder"]')
	await til(`(document.querySelector('[data-ref-tekst="Nettsteder"]')?.textContent || '').includes('IMDb')`, 'teksten under Nettsteder')
	await ev(`document.querySelector('[data-ref-tekst-rediger="Nettsteder"]').click()`)
	await til(synlig('[data-ref-tekst="Nettsteder"] textarea'), 'tekstfeltet')
	await ev(`(() => { const t = document.querySelector('[data-ref-tekst="Nettsteder"] textarea'); t.value = 'Ny tekst om nettstedene'; document.querySelector('[data-ref-tekst-lagre="Nettsteder"]').click() })()`)
	await til(`(document.querySelector('[data-ref-tekst="Nettsteder"]')?.textContent || '').includes('Ny tekst om nettstedene')`, 'den nye teksten')
	const lagret = await ev(`fetch('/api/ref-tekster').then((r) => r.json()).then((j) => j.tekster.Nettsteder)`)
	assert.equal(lagret, 'Ny tekst om nettstedene')
	ingenProblemer()
})

await steg('«Ting å prøve» i Admin: antall, «Virker», «Feil» med merknad og angre (punkt 509)', async () => {
	await ev(`proveSjekket = false; sjekkProve()`)
	await til(`/^\\d+$/.test(document.querySelector('#prove-count').textContent)`, 'antallet på knappen')
	const før = Number(await ev(`document.querySelector('#prove-count').textContent`))
	await trykk('#show-prove')
	await til(`document.querySelectorAll('#prove-box [data-prove]').length === ${før}`, 'listen')
	await ev(`document.querySelector('#prove-box [data-prove-svar="virker"]').click()`)
	await til(`document.querySelector('#prove-count').textContent === '${før - 1}' && document.querySelector('#prove-box details')`, '«Virker» flytter tingen til «Bekreftet»')
	await ev(`window.prompt = () => 'Ingen varsel'`)
	await ev(`document.querySelector('#prove-box > div > ul [data-prove-svar="feil"]').click()`)
	await til(`document.querySelector('#prove-box .prove-feil') && document.querySelector('#prove-box').textContent.includes('«Ingen varsel»')`, '«Feil» med merknad')
	await bilde('ting-a-prove')
	await ev(`document.querySelector('#prove-box details [data-prove-svar=""]').click()`)
	await til(`document.querySelector('#prove-count').textContent === '${før}'`, 'angre')
	await ev(`window.prompt = () => '${ADMIN}'`)
	await trykk('#show-prove')
	ingenProblemer()
})

await steg('personsiden viser TV-serier i årslisten, valg for film/TV og «Sett» per bruker (punkt 492, 495 og 500)', async () => {
	// Personsiden trenger TMDB, så den tegnes med et ferdig svar fra /api/director
	await ev(`(() => {
		const f = (id, title, year, roles, seen, mt = 'movie') => ({ id, media_type: mt, title, year, poster_path: null, roles, seen_by: seen, library_formats: null })
		dirState.data = { role: 'all', person: { id: 25136, name: 'Ken Stott' }, films: [f(1, 'The Hobbit', '2012', ['actor'], ['Hallgeir', 'Odd Harald']), f(2, 'Shallow Grave', '1994', ['actor'], ['Hallgeir'])],
			tv: [f(13210, 'Messiah', '2001', ['actor'], ['Odd Harald'], 'tv'), f(13211, 'Rebus', '2006', ['actor'], [], 'tv')], seen_users: ['Hallgeir', 'Odd Harald', 'Eirik'] }
		dirState.role = 'all'; dirState.only = ''; dirState.seenBy = ''; dirState.back = null
		$('#modal').classList.remove('hidden'); renderDirector()
	})()`)
	const tekst = `document.querySelector('#modal-body').textContent`
	await til(`${tekst}.includes('TV-serier (2)') && ${tekst}.includes('Messiah') && ${tekst}.includes('2 TV-serier') && ${tekst}.indexOf('Messiah') < ${tekst}.indexOf('Shallow Grave')`, 'TV-serier i årslisten (Messiah 2001 før Shallow Grave 1994)')
	await til(`!!document.querySelector('[data-dir-seen="Eirik"][disabled]')`, 'Eirik med 0 (punkt 496)')
	await bilde('personside-tv')
	await trykk('[data-dir-seen="Odd Harald"]')
	await til(`${tekst}.includes('Messiah') && !${tekst}.includes('Rebus') && !${tekst}.includes('Shallow Grave')`, 'bare det Odd Harald har sett')
	await bilde('personside-sett')
	// Bare TV-serier valgt i Søk (punkt 499): filmene vises ikke før man trykker «Vis filmer og TV-serier»
	await ev(`(() => { dirState.kinds = ['tv']; dirState.seenBy = ''; renderDirector() })()`)
	await til(`${tekst}.includes('Messiah') && !${tekst}.includes('The Hobbit') && !!document.querySelector('[data-dir-kind="tv"].bg-amber-400')`, 'bare TV-serier')
	await bilde('personside-bare-tv')
	await trykk('[data-dir-kind=""]')
	await til(`${tekst}.includes('The Hobbit') && ${tekst}.includes('Messiah')`, 'filmer og TV-serier igjen')
	// Valget «TV-serier» på siden (punkt 500): seriene øverst uten å rulle forbi filmene
	await trykk('[data-dir-kind="tv"]')
	await til(`${tekst}.includes('Messiah') && !${tekst}.includes('The Hobbit')`, 'TV-serier valgt på siden')
	await bilde('personside-tv-valg')
	await ev(`$('#modal').classList.add('hidden')`)
	ingenProblemer()
})

await steg('«Nytt i Filmtip» vises én gang etter en ny versjon, og igjen fra profilmenyen (punkt 510)', async () => {
	// Ny bruker i en tom nettleser: ingen melding, bare husket
	await til(`!(${synlig('#nytt-modal')}) && Number(localStorage.getItem('filmtip_nytt_sett')) >= 508`, 'første gang uten melding')
	// Har sett punktene til og med 500: det som er nyere, vises
	await ev(`localStorage.setItem('filmtip_nytt_sett', '500')`)
	await send('Page.reload')
	await til(synlig('#app'), 'appen')
	await til(`${synlig('#nytt-modal')} && document.querySelectorAll('#nytt-liste li').length > 0 && !document.querySelector('#nytt-liste').textContent.includes('Omtale fra Wikipedia')`, 'bare det nye siden punkt 500')
	await bilde('nytt-i-filmtip')
	await trykk('#nytt-ok')
	await til(`!(${synlig('#nytt-modal')}) && Number(localStorage.getItem('filmtip_nytt_sett')) >= 508`, 'lukket og husket')
	await send('Page.reload')
	await til(synlig('#app'), 'appen')
	await sov(800)
	assert.ok(!(await ev(synlig('#nytt-modal'))), 'meldingen vises ikke igjen')
	await ev(`document.querySelector('#profile-menu').open = true`)
	await trykk('#profile-nytt')
	await til(`${synlig('#nytt-modal')} && document.querySelector('#nytt-liste').textContent.includes('Omtale fra Wikipedia')`, 'alt nytt fra profilmenyen')
	await trykk('#nytt-ok')
	ingenProblemer()
})

await steg('Hjelp er lett å finne: «Ny her?» og ? ved sidetittelen (punkt 425)', async () => {
	await ev(`localStorage.removeItem('filmtip_hjelp_tips')`)
	await send('Page.reload')
	await til(synlig('#app'), 'appen')
	await til(synlig('#hjelp-tips'), '«Ny her?»')
	await trykk('#hjelp-tips-lukk')
	await til(`!(${synlig('#hjelp-tips')}) && localStorage.getItem('filmtip_hjelp_tips') === '1'`, '«Ny her?» lukkes for godt')
	await trykk('[data-tab="lists"]')
	await til(`document.querySelector('#side-hjelp').getAttribute('href') === '/hjelp.html#lister'`, '? peker på Lister i Hjelp')
	ingenProblemer()
})

await steg('hjelpesiden åpnes, har bilder og søk, og alle ? peker på noe som finnes', async () => {
	await send('Page.navigate', { url: `${BASE}/hjelp.html` })
	await til(`document.body.innerText.length > 500`, 'hjelpeteksten')
	for (const a of ['kom-i-gang', 'sok', 'stream', 'bibliotek', 'lister', 'filmkveld', 'statistikk', 'chat']) assert.ok(await ev(`!!document.getElementById('${a}')`), `#${a} mangler i hjelp.html`)
	const bilder = await ev(`Promise.all([...document.querySelectorAll('img')].map((i) => fetch(i.src).then((r) => r.ok ? '' : i.src)))`)
	assert.deepEqual(bilder.filter(Boolean), [], 'bilder som mangler')
	await skriv('#hjelp-sok', 'utlån')
	await til(`!document.getElementById('utlan').hidden && document.getElementById('chat').hidden`, 'søket viser bare treffene')
	ingenProblemer()
})

// Punkt 579: tre kappløp som av og til ga tidsavbrudd i GitHub. Her gjøres ett svar tregt med vilje, så de prøves hver gang.
await steg('Trege svar tømmer ikke PIN-en, bytter ikke fane og viser ikke feil liste (punkt 579)', async () => {
	// 1. Uten innlogging svarer flere forespørsler 401, og hver viste innloggingen på nytt og tømte PIN-en som var skrevet
	await send('Network.clearBrowserCookies')
	await treg('*/api/config', 800)
	await send('Page.navigate', { url: `${BASE}/` })
	await til(`${synlig('#pin-login-form')} && document.querySelector('#login-user').options.length > 0`, 'innloggingen')
	await ev(`(() => { const n = document.querySelector('#login-user'); n.value = 'Hallgeir'; n.dispatchEvent(new Event('change')); document.querySelector('#login-pin').value = '123456' })()`)
	await sov(1200)
	await trykk('#login-btn')
	await til(synlig('#app'), 'appen åpnes med PIN-en som ble skrevet mens /api/config var treg')
	await utenTreg()
	// 2. Appen viste seg før bibliotekene var hentet, og satte så Søk over fanen man rakk å trykke på
	await treg('*/api/library/owners', 1500)
	await send('Page.reload')
	await til(synlig('#app'), 'appen')
	await trykk('[data-tab="lists"]')
	await sov(2000)
	assert.equal(await ev(`document.querySelector('#side-tittel').textContent`), 'Lister', 'Lister ble byttet tilbake til Søk')
	await utenTreg()
	// 3. Et tregt svar for en liste man har gått fra, ble tegnet over listen man åpnet etterpå
	const ids = await ev(`fetch('/api/lists').then((r) => r.json()).then(({ results }) => Object.fromEntries(results.map((l) => [l.title, l.id])))`)
	const [h, b] = [ids['Den Norske Filmfestivalen 1996: Hovedprogram'], ids['Den Norske Filmfestivalen 1996: Barnefilmfest']]
	await treg(`*/api/lists/${h}`, 1500)
	await ev(`openList(${h}); document.querySelector('#list-back').click(); openList(${b})`)
	await til(`${synlig('#list-head h2')} && document.querySelector('#list-head h2').textContent.includes('Barnefilmfest')`, 'Barnefilmfest åpnes')
	await sov(2000)
	assert.ok(await ev(`document.querySelector('#list-head h2').textContent.includes('Barnefilmfest')`), 'det trege svaret for Hovedprogram ble tegnet over Barnefilmfest')
	await utenTreg()
	ingenProblemer()
})

console.log(`\n${antall} nettlesersteg bestått. Skjermbilder: ${BILDER}`)
process.exit(0)
