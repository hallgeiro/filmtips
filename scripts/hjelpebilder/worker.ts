// Den ekte Workeren, men kall til TMDB går til den falske TMDB-en i tmdb-demo.mjs (bare til skjermbildene i Hjelp).
// Startes av bilder.mjs med `wrangler dev scripts/hjelpebilder/worker.ts`.
import worker from '../../src/index'
export { ChatRoom } from '../../src/index'

const ekte = globalThis.fetch
globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
	const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
	if (url.hostname === 'api.themoviedb.org') return ekte(`http://127.0.0.1:9911${url.pathname}${url.search}`, { headers: init?.headers })
	return ekte(input as RequestInfo, init)
}

export default worker
