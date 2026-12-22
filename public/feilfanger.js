// Felles feilfanger (idé fra Karmøy-fiskeappen, 2026-12-22). Feil ingen kode tar seg av, gir brukeren en kort melding,
// og admin ser antall per dag og fil. Bare filnavnet sendes: ingen feilmelding, innhold eller navn.
(() => {
	const vis = (tekst) => {
		const boks = document.createElement('div')
		boks.setAttribute('role', 'status')
		boks.textContent = tekst
		boks.style.cssText = 'position:fixed;left:16px;right:16px;bottom:96px;margin:0 auto;max-width:28rem;z-index:100;padding:12px 16px;border-radius:12px;background:#18181b;color:#fff;font-size:14px'
		document.body.append(boks)
		setTimeout(() => boks.remove(), 6000)
	}
	const MELDING = 'Noe gikk galt i appen. Virker den ikke som den skal, lukk den og åpne den på nytt.'
	// Nettet falt ut, økta er utløpt eller støy fra nettleseren: det er ikke feil i appen
	const UVESENTLIG = /ResizeObserver loop|^\s*Script error\.?|Failed to fetch|NetworkError|Load failed|AbortError|TimeoutError|operation was aborted|Ikke innlogget/i
	// Filnavnet uten sti og endelse («lister»), eller '' når det ikke er kjent. Ingen andre opplysninger sendes.
	const kildeFra = (fil, stakk) => {
		const treff = /([\w-]+)\.m?js\b/.exec(String(fil || '')) || /([\w-]+)\.m?js\b/.exec(String(stakk || ''))
		return ((treff && treff[1]) || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40)
	}
	let sistVist = -Infinity
	let sendt = 0
	const meld = (tekst, fil, stakk) => {
		if (UVESENTLIG.test(tekst)) return
		// Høyst fem per åpning, så en feil i en løkke ikke fyller tellingen
		if (sendt < 5) {
			sendt++
			fetch('/api/feil', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kilde: kildeFra(fil, stakk) }) }).catch(() => {})
		}
		if (Date.now() - sistVist < 30000) return
		sistVist = Date.now()
		vis(MELDING)
	}
	window.addEventListener('error', (e) => {
		// Bilder og skript som ikke lot seg laste, gir «error» uten melding
		if (!e.message && !e.error) return
		meld(`${(e.error && e.error.name) || ''} ${e.message || ''}`, e.filename, e.error && e.error.stack)
	})
	window.addEventListener('unhandledrejection', (e) => {
		const g = e.reason
		// status: serveren har svart med en forklaring (ApiError), ikke en feil i koden
		if (g && g.status) return
		meld(`${(g && g.name) || ''} ${(g && g.message) || g || ''}`, '', g && g.stack)
	})
})()
