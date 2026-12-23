// Service worker (punkt 409, etter Samler og Karmøy-fiskeappen): lagrer selve appen (sidene, skriptene, stilene og
// ikonene), så den starter raskt ved dårlig dekning og kan åpnes uten nett. Innholdet (filmer, lister, bibliotek)
// hentes alltid fra /api/ og lagres aldri her, så innlogget data blir ikke liggende i nettleseren.
//
// Ingen filliste å vedlikeholde: ved installering leses forsiden, og filene den peker på lagres. Alt annet fra
// appen lagres første gang det hentes. Nettet går alltid først, så en ny versjon kommer med en gang nettet svarer.
const CACHE = 'filmtip-skall-v1'
// Svarer ikke nettet innen så mange ms når appen åpnes, startes den fra lagret kopi
const TREG_NETT_MS = 1500

// /hjelp.html svarer med en omdirigering til /hjelp. Et omdirigert svar kan ikke brukes til å åpne en side fra lageret,
// så svaret lagres som et vanlig svar med samme innhold.
const ren = async (res) => (res.redirected ? new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers }) : res)

const filerI = (html) => [...new Set([...html.matchAll(/(?:src|href)="(\/[^"#?]+\.(?:js|css|svg|png|webmanifest|html))["#?]/g)].map((m) => m[1]))]

self.addEventListener('install', (e) => {
	e.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE)
			const svar = await fetch('/', { cache: 'no-store' })
			if (!svar.ok) throw new Error('forsiden svarte ikke')
			const html = await svar.clone().text()
			await cache.put('/', svar)
			await Promise.all(
				filerI(html).map(async (fil) => {
					const res = await fetch(fil, { cache: 'no-store' })
					if (!res.ok) throw new Error(`${fil} svarte ${res.status}`)
					await cache.put(fil, await ren(res))
				}),
			)
			await self.skipWaiting()
		})(),
	)
})

self.addEventListener('activate', (e) => {
	e.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
			.then(() => self.clients.claim()),
	)
})

self.addEventListener('fetch', (e) => {
	const req = e.request
	const url = new URL(req.url)
	if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
	e.respondWith(nettForst(req))
})

// true når siden ble åpnet fra lagret kopi: da tas resten av filene også derfra, så alle er fra samme versjon
let fraLagret = false

async function nettForst(req) {
	const cache = await caches.open(CACHE)
	if (req.mode === 'navigate') {
		fraLagret = false
		const kopi = await cache.match(req, { ignoreSearch: true })
		if (kopi) {
			const nett = fetch(req).catch(() => null)
			let timer
			const svar = await Promise.race([nett, new Promise((los) => (timer = setTimeout(() => los(null), TREG_NETT_MS)))])
			clearTimeout(timer)
			// Et svar som kommer for sent, lagres ikke, så kopien ikke blir en blanding av to versjoner
			if (!svar || !svar.ok) {
				fraLagret = true
				return kopi
			}
			await cache.put(req, await ren(svar.clone()))
			return svar
		}
	} else if (fraLagret) {
		const kopi = await cache.match(req, { ignoreSearch: true })
		if (kopi) return kopi
	}
	try {
		const res = await fetch(req)
		if (res.ok) await cache.put(req, await ren(res.clone()))
		return res
	} catch {
		return (await cache.match(req, { ignoreSearch: true })) || Response.error()
	}
}

// ---------- Varsler på telefonen (punkt 422) ----------
// Serveren sender { title, body, url, tag } kryptert (src/felles/webpush.ts); nettleseren dekrypterer før dette.
// iPhone krever at hvert push viser et varsel, så det vises alltid ett, også om innholdet mangler.
self.addEventListener('push', (e) => {
	let d = {};
	try {
		d = e.data ? e.data.json() : {};
	} catch {
		d = { body: e.data ? e.data.text() : '' };
	}
	e.waitUntil(
		Promise.all([
			self.registration.showNotification(d.title || 'Filmtip', {
				body: d.body || '',
				icon: '/ikon/ikon-192.png',
				badge: '/ikon/ikon-192.png',
				tag: d.tag || undefined,
				data: { url: typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/' },
			}),
			self.navigator.setAppBadge ? self.navigator.setAppBadge().catch(() => {}) : null,
		]),
	)
})

// Trykk på varselet: et åpent Filmtip-vindu får beskjed og kommer fram, ellers åpnes appen på adressen i varselet
self.addEventListener('notificationclick', (e) => {
	e.notification.close()
	const url = e.notification.data?.url || '/'
	e.waitUntil(
		(async () => {
			const vinduer = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
			const v = vinduer.find((c) => new URL(c.url).origin === location.origin)
			if (v) {
				await v.focus().catch(() => {})
				v.postMessage({ type: 'push-klikk', url })
				return
			}
			await self.clients.openWindow(url)
		})(),
	)
})
