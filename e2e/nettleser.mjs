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
	d1('--command', "INSERT INTO library (title, year, formats, owner) VALUES ('Testfilmen', 2000, 'DVD', 'Hallgeir')")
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
		await til(synlig('#app'), 'appen åpnes')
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

	await steg(`${skjerm}: filmen i biblioteket vises`, async () => {
		await trykk('[data-tab="library"]')
		await til(`document.querySelector('#lib-list').textContent.includes('Testfilmen') || !!document.querySelector('#lib-list [title*="Testfilmen"], #lib-list [alt*="Testfilmen"]')`, 'Testfilmen')
	})
}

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

await steg('hjelpesiden åpnes', async () => {
	await send('Page.navigate', { url: `${BASE}/hjelp.html` })
	await til(`document.body.innerText.length > 500`, 'hjelpeteksten')
	ingenProblemer()
})

console.log(`\n${antall} nettlesersteg bestått. Skjermbilder: ${BILDER}`)
process.exit(0)
