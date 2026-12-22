#!/usr/bin/env node
// Sjekker den publiserte appen etter en sammenslåing (idé fra Karmøy-fiskeappen, 2026-12-22):
// 1) venter til GitHub-sjekken «Workers Builds: filmtips» på commiten er ferdig, og
// 2) spør forsiden, noen filer og API-et, også en rute som leser databasen og en som krever innlogging.
// Kjøres av .github/workflows/etter-publisering.yml. For hånd: node scripts/sjekk-publisert.mjs --uten-bygg
// Skriptet leser bare; det logger ikke inn og sender ingenting.

const ADRESSE = 'https://filmtip.fun'
const BYGGSJEKK = 'Workers Builds: filmtips'
const VENT_MAKS_MS = 10 * 60_000
const VENT_PAUSE_MS = 15_000
const TIDSFRIST_MS = 20_000

const json = (tekst) => {
	try {
		return JSON.parse(tekst)
	} catch {
		return null
	}
}

// Hver spørring: sti, ventet status og eventuelt et krav som gir en feiltekst når noe mangler
const SJEKKER = [
	{
		navn: 'forsiden med sikkerhetsregler',
		sti: '/',
		krav: (svar, tekst) => {
			if (!tekst.includes('<title>Filmtip</title>')) return 'fant ikke tittelen'
			return svar.headers.get('content-security-policy') ? null : 'Content-Security-Policy mangler'
		},
	},
	{ navn: 'appkoden', sti: '/js/navigasjon.js', krav: (_svar, tekst) => (tekst.includes('checkVersion') ? null : 'fila ser ikke riktig ut') },
	{ navn: 'service workeren', sti: '/sw.js', krav: (_svar, tekst) => (tekst.includes('filmtip-skall') ? null : 'fila ser ikke riktig ut') },
	{ navn: 'versjonen', sti: '/api/version', krav: (_svar, tekst) => (json(tekst)?.version ? null : 'svaret har ingen versjon') },
	{ navn: 'brukerlista (leser databasen)', sti: '/api/login-info', krav: (_svar, tekst) => (json(tekst)?.users?.length ? null : 'ingen brukere i svaret') },
	{ navn: 'statistikken uten innlogging', sti: '/api/stats', status: 401 },
]

/** Venter til Cloudflares bygg av commiten er ferdig. Gir en feiltekst, eller null når bygget gikk bra. */
async function ventPåBygg() {
	const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha, GITHUB_TOKEN: nøkkel } = process.env
	if (!repo || !sha || !nøkkel) return 'GITHUB_REPOSITORY, GITHUB_SHA eller GITHUB_TOKEN mangler (bruk --uten-bygg for hånd)'
	const adresse = `https://api.github.com/repos/${repo}/commits/${sha}/check-runs?check_name=${encodeURIComponent(BYGGSJEKK)}`
	const start = Date.now()
	let sist = 'ikke startet'
	while (Date.now() - start < VENT_MAKS_MS) {
		try {
			const svar = await fetch(adresse, { headers: { authorization: `Bearer ${nøkkel}` }, signal: AbortSignal.timeout(TIDSFRIST_MS) })
			const bygg = svar.ok ? (await svar.json()).check_runs?.[0] : null
			if (bygg?.status === 'completed') return bygg.conclusion === 'success' ? null : `«${BYGGSJEKK}» endte med ${bygg.conclusion}`
			sist = bygg?.status ?? (svar.ok ? 'ikke startet' : `GitHub svarte ${svar.status}`)
		} catch (e) {
			sist = e.message
		}
		await new Promise((r) => setTimeout(r, VENT_PAUSE_MS))
	}
	return `ventet på «${BYGGSJEKK}» i ${VENT_MAKS_MS / 60_000} minutter (sist: ${sist})`
}

/** Spør én adresse, med et tall bak så svaret ikke kommer fra en hurtigbuffer. */
async function sjekk({ sti, status = 200, krav }) {
	try {
		const svar = await fetch(`${ADRESSE}${sti}?sjekk=${Date.now()}`, { signal: AbortSignal.timeout(TIDSFRIST_MS) })
		const tekst = await svar.text()
		if (svar.status !== status) return `ga status ${svar.status}, ventet ${status}`
		return krav?.(svar, tekst) ?? null
	} catch (e) {
		return e.message
	}
}

let alleOk = true
if (!process.argv.includes('--uten-bygg')) {
	const feil = await ventPåBygg()
	console.log(feil ? `FEIL bygget: ${feil}` : 'OK   bygget er ferdig')
	alleOk = !feil
}
for (const s of SJEKKER) {
	const feil = await sjekk(s)
	console.log(`${feil ? 'FEIL' : 'OK  '} ${s.navn} (${s.sti})${feil ? `: ${feil}` : ''}`)
	alleOk &&= !feil
}
if (!alleOk) {
	console.error('Den publiserte appen svarer ikke som ventet. Se linjene merket FEIL over.')
	process.exit(1)
}
console.log('Den publiserte appen svarer som ventet.')
