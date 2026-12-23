// Falsk TMDB med de oppdiktede filmene i demo.mjs. Workeren sendes hit av worker.ts under fotograferingen.
import http from 'node:http'
import { FILMER, PERSONER, TJENESTER, finnFilm, plakatSti } from './demo.mjs'

const NAVN = { 18: 'Drama', 80: 'Crime', 53: 'Thriller', 10749: 'Romance', 878: 'Science Fiction', 16: 'Animation', 10751: 'Family', 28: 'Action', 12: 'Adventure', 99: 'Documentary', 35: 'Comedy', 27: 'Horror', 37: 'Western', 10402: 'Music', 9648: 'Mystery', 36: 'History' }
const SKUESPILLERE = PERSONER.filter((p) => p.job === 'Acting')
const regissor = (f) => PERSONER.find((p) => p.name === f.regi)

const treff = (f) => ({
	id: f.id,
	media_type: 'movie',
	title: f.title,
	original_title: f.title,
	original_language: 'no',
	release_date: `${f.year}-03-01`,
	poster_path: plakatSti(f),
	backdrop_path: plakatSti(f),
	overview: `${f.title} er en oppdiktet film laget til bruksanvisningen.`,
	genre_ids: f.genres,
	popularity: 100 - (f.id % 100),
	vote_average: f.imdb,
	vote_count: 1200,
})
const credits = (f) => ({
	id: f.id,
	cast: SKUESPILLERE.map((p, i) => ({ id: p.id, name: p.name, character: ['Kari', 'Johan', 'Fyrvokteren', 'Liv'][i], profile_path: `/demo-person-${p.id}.jpg`, order: i, known_for_department: 'Acting' })),
	crew: [
		{ id: regissor(f).id, name: f.regi, job: 'Director', department: 'Directing', profile_path: `/demo-person-${regissor(f).id}.jpg` },
		{ id: 800021, name: 'Ola Fjeld', job: 'Director of Photography', department: 'Camera' },
		{ id: 800022, name: 'Hanne Rød', job: 'Screenplay', department: 'Writing' },
	],
})
const detaljer = (f) => ({
	...treff(f),
	genres: f.genres.map((id) => ({ id, name: NAVN[id] })),
	runtime: f.runtime,
	tagline: '',
	status: 'Released',
	production_countries: [{ iso_3166_1: 'NO', name: 'Norway' }],
	spoken_languages: [{ iso_639_1: 'no', name: 'Norsk' }],
	imdb_id: `tt9${String(f.id).slice(-6)}`,
	external_ids: { imdb_id: `tt9${String(f.id).slice(-6)}` },
	credits: credits(f),
})
const tilbydere = (f) => {
	const t = TJENESTER.filter((_, i) => (f.id + i) % 3 === 0).slice(0, 2)
	const p = (x, i) => ({ provider_id: x.provider_id, provider_name: x.provider_name, logo_path: `/demo-logo-${x.provider_id}.jpg`, display_priority: i })
	return { id: f.id, results: { NO: { link: 'https://www.themoviedb.org', flatrate: t.map(p), rent: [p(TJENESTER[5], 9)] } } }
}
const side = (liste, page = 1) => ({ page, results: liste, total_pages: 1, total_results: liste.length })
const passer = (q, tekst) => tekst.toLowerCase().includes(String(q || '').toLowerCase().trim())

function svar(u) {
	const p = u.pathname.replace(/^\/3/, '')
	const q = u.searchParams.get('query')
	let m
	if (p === '/search/movie' || p === '/search/multi') return side(FILMER.filter((f) => passer(q, f.title)).map(treff))
	if (p === '/search/tv') return side([])
	if (p === '/search/person') return side(PERSONER.filter((x) => passer(q, x.name)).map((x) => ({ id: x.id, name: x.name, known_for_department: x.job, profile_path: `/demo-person-${x.id}.jpg`, popularity: 10, known_for: FILMER.filter((f) => f.regi === x.name).map(treff) })))
	if (p.startsWith('/discover/movie')) {
		const g = (u.searchParams.get('with_genres') || '').split(/[,|]/).filter(Boolean).map(Number)
		return side(FILMER.filter((f) => !g.length || f.genres.some((x) => g.includes(x))).map(treff))
	}
	if (p.startsWith('/discover/tv')) return side([])
	if (p.startsWith('/watch/providers/')) return { results: TJENESTER.map((t, i) => ({ provider_id: t.provider_id, provider_name: t.provider_name, logo_path: `/demo-logo-${t.provider_id}.jpg`, display_priorities: { NO: i }, display_priority: i })) }
	if ((m = p.match(/^\/find\//))) return { movie_results: [], tv_results: [], person_results: [] }
	if ((m = p.match(/^\/person\/(\d+)\/(movie|combined)_credits/))) {
		const x = PERSONER.find((y) => y.id === Number(m[1]))
		const egne = FILMER.filter((f) => f.regi === x?.name)
		return { id: Number(m[1]), cast: x?.job === 'Acting' ? FILMER.slice(0, 8).map((f) => ({ ...treff(f), character: 'Rolle' })) : [], crew: egne.map((f) => ({ ...treff(f), job: 'Director', department: 'Directing' })) }
	}
	if ((m = p.match(/^\/person\/(\d+)$/))) {
		const x = PERSONER.find((y) => y.id === Number(m[1])) || PERSONER[0]
		return { id: x.id, name: x.name, known_for_department: x.job, biography: `${x.name} er en oppdiktet person laget til bruksanvisningen.`, birthday: '1970-05-17', place_of_birth: 'Bergen, Norge', profile_path: `/demo-person-${x.id}.jpg` }
	}
	if ((m = p.match(/^\/movie\/(\d+)(\/.*)?$/))) {
		const f = finnFilm(m[1])
		if (!f) return null
		const rest = m[2] || ''
		if (rest === '/credits') return credits(f)
		if (rest === '/watch/providers') return tilbydere(f)
		if (rest === '/videos') return { id: f.id, results: [] }
		if (rest === '/translations') return { id: f.id, translations: [] }
		if (rest === '/alternative_titles') return { id: f.id, titles: [] }
		if (rest === '/release_dates') return { id: f.id, results: [] }
		if (rest === '/external_ids') return { id: f.id, imdb_id: detaljer(f).imdb_id }
		if (rest === '/recommendations' || rest === '/similar') return side(FILMER.filter((x) => x.id !== f.id).slice(0, 6).map(treff))
		if (!rest) return detaljer(f)
		return {}
	}
	if (p.startsWith('/tv/')) return null
	return {}
}

export function startTmdb(port) {
	return new Promise((ok) => {
		const s = http.createServer((req, res) => {
			const d = svar(new URL(req.url, 'http://x'))
			res.writeHead(d ? 200 : 404, { 'content-type': 'application/json' })
			res.end(JSON.stringify(d ?? { status_code: 34, status_message: 'Ikke funnet' }))
		})
		s.listen(port, '127.0.0.1', () => ok(s))
	})
}
