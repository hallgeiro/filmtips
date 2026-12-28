import { byTitle } from '../felles/tittelsortering'
import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { searchKey, viewLib, withLibrary } from '../felles/bibliotek'
import { fillDirectors } from '../felles/filminfo'
import { ratingsFor, type ImdbRating } from '../felles/imdb'
import { norm } from '../felles/matching'
import { wikiOmtale } from '../felles/wikipedia'
import { asRole, plainQuery, credits, DEPT_ROLE, IMDB_RE, peopleInRole, providers, ROLE_DEPT, ROLES, hitFrom, searchTmdbKinds, searchTmdbPage, shownTitle, TMDB_GENRES, tmdb, trailer, WRITER_JOBS } from '../felles/tmdb'
import type { Hit, PersonHit, Role } from '../felles/tmdb'
import type { Ctx } from '../felles/typer'
import { groupOfId, idsOf, knownGroups, onlyFits, parseLabels } from '../felles/sjangergrupper'
import { ALLE_TAGGER } from '../felles/alletagger'

const app = new Hono<{ Bindings: Bindings }>()

app.get('/api/search', async (c) => {
	const q = plainQuery(c.req.query('q') ?? '')
	// kinds=movie,tv fra Søk-fanen (punkt 275); ellers som før: type=multi (film + TV, én side) eller bare filmer
	const kq = c.req.query('kinds')
	const kinds = kq != null ? (['movie', 'tv'] as const).filter((k) => kq.split(',').includes(k)) : null
	// Søk innenfor en sjanger og/eller tagg (punkt 292): valgt før søket, og søketeksten kan være tom
	// Flere sjangre og «Ikke vis» (punkt 322): genre = engelske navn treffene må ha (kommaseparert), no_genre = sjangre som skjules
	const names = (v: string | undefined) => [...new Set((v ?? '').split(',').map((g) => g.trim()).filter((g) => GENRE_NAMES.has(g)))].slice(0, 20)
	const genres = names(c.req.query('genre'))
	const noGenres = names(c.req.query('no_genre')).filter((g) => !genres.includes(g))
	// Én sjangerliste (punkt 322) med de felles sjangrene (punkt 327): only = de avkryssede etikettene («Krim og thriller»);
	// treffene må ha minst én av dem (punkt 331). hide = «Skjul titler med» (punkt 332): ingen av disse.
	const only = parseLabels(c.req.query('only'))
	const hide = parseLabels(c.req.query('hide')).filter((l) => !only.includes(l))
	const tag = (c.req.query('tag') ?? '').trim()
	// IMDb-karakter (punkt 300): «8-11» = 8 og over, «1-6» = under 6. Treffene får `imdb` ({ imdb, rating, votes }) uansett.
	const im = /^(\d{1,2})-(\d{1,2})$/.exec(c.req.query('imdb') ?? '')
	const imdb = im ? { lo: Number(im[1]), hi: Number(im[2]) } : null
	const page = Math.max(1, Math.trunc(Number(c.req.query('page'))) || 1)
	// total: antall filmer i taggsøket (punkt 312); gjelder bare uten IMDb-filter, som kan ta bort treff
	const done = async (hits: Hit[], more: boolean, next?: number, total?: number) => {
		const results = await withImdb(c, await withGenresAndTags(c, await fillDirectors(c, await withLibrary(c, hits), 'id')), imdb)
		return c.json({ results, more, ...(next ? { next } : {}), ...(total != null && !imdb ? { total } : {}) })
	}
	if (genres.length || noGenres.length || only.length || hide.length || tag) {
		try {
			const r = await scopedSearch(c, q, kinds?.length ? [...kinds] : ['movie'], genres, noGenres, tag, page, only, hide)
			return done(r.hits, r.more, r.next, r.total)
		} catch {
			return c.json({ error: 'Søket mot TMDB feilet' }, 502)
		}
	}
	// Bare IMDb-karakter, uten tekst: titlene med IMDb-karakter i intervallet, best først (minst 1 000 stemmer)
	if (imdb && q.length < 2) {
		try {
			const r = await imdbScope(c, kinds?.length ? [...kinds] : ['movie'], imdb, page)
			return done(r.hits, r.more, r.next)
		} catch {
			return c.json({ error: 'Søket mot TMDB feilet' }, 502)
		}
	}
	if (q.length < 2) return c.json({ results: [] })
	try {
		const { hits, more } = kinds
			? await searchTmdbKinds(c, q, kinds.length ? [...kinds] : ['movie'], c.req.query('page') ?? '1')
			: await searchTmdbPage(c, q, c.req.query('type') === 'multi' ? 'multi' : 'movie', c.req.query('page') ?? '1')
		return done(hits, more)
	} catch {
		return c.json({ error: 'Søket mot TMDB feilet' }, 502)
	}
})

// IMDb-karakter på treffene i Søk (punkt 300), og bare treffene i intervallet når `imdb` er valgt
async function withImdb<T>(c: Ctx, hits: (T & { id?: number; media_type?: string })[], imdb: { lo: number; hi: number } | null): Promise<(T & { imdb: ImdbRating | null })[]> {
	const keys = hits.map((h) => ({ kind: (h.media_type === 'tv' ? 'tv' : 'movie') as 'movie' | 'tv', id: Number(h.id) }))
	const r = keys.length ? await ratingsFor(c.env, keys, 40).catch(() => ({}) as Record<string, ImdbRating>) : {}
	const out = hits.map((h) => ({ ...h, imdb: r[`${h.media_type}:${h.id}`] ?? null }))
	return imdb ? out.filter((h) => h.imdb?.rating != null && h.imdb.rating >= imdb.lo && h.imdb.rating < imdb.hi) : out
}

// Bare IMDb-karakter valgt i Søk (punkt 300): titler med kjent TMDB-id (filmene i appen og titler som er vist før) og
// IMDb-karakter i intervallet, best først. 40 per side; tittel og plakat fra TMDB (hurtigbufret et døgn).
async function imdbScope(c: Ctx, kinds: ('movie' | 'tv')[], imdb: { lo: number; hi: number }, page: number): Promise<{ hits: Hit[]; more: boolean; next: number }> {
	const { results } = await c.env.DB.prepare(
		`SELECT i.media_type, i.tmdb_id FROM imdb_ids i JOIN imdb_ratings r ON r.imdb_id = i.imdb_id
		 WHERE i.media_type IN (SELECT value FROM json_each(?)) AND r.rating >= ? AND r.rating < ? AND r.votes >= 1000
		 ORDER BY r.rating DESC, r.votes DESC LIMIT ? OFFSET ?`,
	)
		.bind(JSON.stringify(kinds), imdb.lo, imdb.hi, PER_PAGE + 1, (page - 1) * PER_PAGE)
		.all<{ media_type: 'movie' | 'tv'; tmdb_id: number }>()
	const hits = await Promise.all(
		results.slice(0, PER_PAGE).map(async (r) => {
			const d = await tmdb(c, `/${r.media_type}/${r.tmdb_id}`, { language: 'en-US' }, 86400).catch(() => null)
			return d ? hitFrom({ ...d, genre_ids: ((d.genres ?? []) as any[]).map((g) => g.id) }, r.media_type) : null
		}),
	)
	return { hits: hits.filter((h): h is Hit => !!h), more: results.length > PER_PAGE, next: page + 1 }
}

// Sjangre og tagger på treffene i Søk, til nedtrekkene under søkefeltet (punkt 284): `genres` «Drama|Thriller» fra TMDB,
// og `tags` «Criterion|4K» fra taggene i appen (film_tags). genre_ids sendes ikke videre.
async function withGenresAndTags<T extends Hit>(c: Ctx, hits: T[]): Promise<(Omit<T, 'genre_ids'> & { genres: string; tags: string })[]> {
	const tags = new Map<string, string[]>()
	const ids = [...new Set(hits.map((h) => h.id))]
	if (ids.length) {
		const { results } = await c.env.DB.prepare(`SELECT media_type, tmdb_id, tag FROM ${ALLE_TAGGER} WHERE tmdb_id IN (SELECT value FROM json_each(?)) ORDER BY tag`)
			.bind(JSON.stringify(ids))
			.all<{ media_type: string; tmdb_id: number; tag: string }>()
			.catch(() => ({ results: [] as { media_type: string; tmdb_id: number; tag: string }[] }))
		for (const r of results) tags.set(`${r.media_type}:${r.tmdb_id}`, [...(tags.get(`${r.media_type}:${r.tmdb_id}`) ?? []), r.tag])
	}
	return hits.map(({ genre_ids, ...h }) => ({
		...h,
		// Treff fra taggsøket har sjangrene fra biblioteket eller film_info allerede (ingen genre_ids)
		genres: genre_ids?.length ? [...new Set(genre_ids.map((g) => TMDB_GENRES[g]).filter(Boolean))].join('|') : String((h as { genres?: string }).genres ?? ''),
		tags: (tags.get(`${h.media_type}:${h.id}`) ?? []).join('|'),
	}))
}

// TMDB bruker andre sjanger-id-er for TV-serier: navnene som finnes for begge, og de som er slått sammen hos TMDB
const TV_GENRE: Record<string, number> = {
	Action: 10759, Adventure: 10759, Animation: 16, Comedy: 35, Crime: 80, Documentary: 99, Drama: 18, Family: 10751, Fantasy: 10765,
	Mystery: 9648, 'Science Fiction': 10765, War: 10768, Western: 37,
}
// Taggsøket viser alle filmene på én gang (punkt 312: Criterion har 269 filmer; med 40 per side så det ut som noen manglet)
const TAG_PAGE = 500
// Sjanger-id-er for film og for TV-serier hos TMDB (TMDB_GENRES har begge); «TV Movie» og de felles (16, 35 …) er film
// Sjangernavnene Søk godtar: de engelske navnene til film-sjangrene hos TMDB, og «Kids» (Barn, bare for TV-serier; punkt 322)
const GENRE_NAMES = new Set([...Object.entries(TMDB_GENRES).filter(([id]) => Number(id) < 10759 || Number(id) === 10770).map(([, n]) => n), 'Kids'])
const PER_PAGE = 40

// Søk innenfor en sjanger og/eller tagg (punkt 292). page er siden i appen; next sier hvilken side som hentes ved «Vis flere treff».
// - Tagg: filmene med taggen i appen (film_tags), med tittel fra biblioteket (ellers TMDB), søketeksten må finnes i tittelen,
//   og sjangeren (om valgt) blant filmens sjangre. Alfabetisk, 40 per side.
// - Bare sjanger, uten tekst: TMDB discover, mest populære først.
// - Sjanger og tekst: vanlig TMDB-søk, bare treffene i sjangeren; leser inntil 5 sider om gangen til det er minst 20 treff.
// Punkt 321: flere sjangre (alle må finnes) og sjangre som skjules (noGenres). En type (film/TV) som mangler en av de valgte
// sjangrene, gir ingen treff; sjangre som skjules og ikke finnes for typen, ignoreres.
async function scopedSearch(c: Ctx, q: string, kinds: ('movie' | 'tv')[], genres: string[], noGenres: string[], tag: string, page: number, only: string[] = [], hide: string[] = []): Promise<{ hits: Hit[]; more: boolean; next: number; total?: number }> {
	const genreId = (kind: 'movie' | 'tv', genre: string) => {
		if (kind === 'tv') return TV_GENRE[genre] ?? Number(Object.entries(TMDB_GENRES).find(([id, n]) => n === genre && Number(id) >= 10759)?.[0] ?? 0)
		return Number(Object.entries(TMDB_GENRES).find(([id, n]) => n === genre && (Number(id) < 10759 || Number(id) === 10770))?.[0] ?? 0)
	}
	if (tag) {
		const { results } = await c.env.DB.prepare(
			`SELECT t.media_type, t.tmdb_id, MAX(l.title) AS title, MAX(l.tmdb_title) AS tmdb_title, MAX(l.year) AS year, MAX(l.poster_path) AS poster_path,
			        MAX(l.genres) AS lgenres, MAX(fi.genres) AS fgenres
			 FROM ${ALLE_TAGGER} t
			 LEFT JOIN library l ON l.media_type = t.media_type AND l.tmdb_id = t.tmdb_id
			 LEFT JOIN film_info fi ON fi.media_type = t.media_type AND fi.tmdb_id = t.tmdb_id
			 WHERE t.tag = ? AND t.media_type IN (SELECT value FROM json_each(?))
			 GROUP BY t.media_type, t.tmdb_id`,
		)
			.bind(tag, JSON.stringify(kinds))
			.all<{ media_type: 'movie' | 'tv'; tmdb_id: number; title: string | null; tmdb_title: string | null; year: number | null; poster_path: string | null; lgenres: string | null; fgenres: string | null }>()
		// Taggede filmer som ikke er i noe bibliotek: tittel og plakat fra TMDB (hurtigbufret et døgn), høyst 40 per søk
		await Promise.all(
			results
				.filter((r) => !r.title)
				.slice(0, 40)
				.map(async (r) => {
					const d = await tmdb(c, `/${r.media_type}/${r.tmdb_id}`, { language: 'en-US' }, 86400).catch(() => null)
					if (!d) return
					r.title = shownTitle(d, r.media_type)
					r.year = Number(String((r.media_type === 'tv' ? d.first_air_date : d.release_date) ?? '').slice(0, 4)) || null
					r.poster_path = d.poster_path ?? null
					if (!r.fgenres) r.fgenres = ((d.genres ?? []) as any[]).map((g) => g.name).join('|')
				}),
		)
		const words = q.split(/\s+/).map(searchKey).filter(Boolean)
		const want = genres.map((g) => g.toLowerCase())
		const skip = noGenres.map((g) => g.toLowerCase())
		const hits: Hit[] = results
			.filter((r) => r.title)
			.map((r) => ({ ...r, genres: [...new Set(`${r.lgenres ?? ''}|${r.fgenres ?? ''}`.split('|').map((g) => g.trim()).filter(Boolean))].join('|') }))
			.filter((r) => !words.length || words.every((w) => searchKey(`${r.title} ${r.tmdb_title ?? ''}`).includes(w)))
			.filter((r) => {
				const gs = r.genres.toLowerCase().split('|')
				if ((only.length || hide.length) && !onlyFits(knownGroups(r.genres), only, hide)) return false
				return want.every((g) => gs.includes(g)) && !skip.some((g) => gs.includes(g))
			})
			.sort((a, b) => byTitle(a.title, b.title))
			.map((r) => ({ id: r.tmdb_id, media_type: r.media_type, title: String(r.title), original_title: null, year: r.year ? String(r.year) : null, poster_path: r.poster_path, overview: '', genres: r.genres }) as Hit)
		return { hits: hits.slice((page - 1) * TAG_PAGE, page * TAG_PAGE), more: hits.length > page * TAG_PAGE, next: page + 1, total: hits.length }
	}
	const withIds = (k: 'movie' | 'tv') => [...new Set(genres.map((g) => genreId(k, g)))]
	// «only»: TMDB-id-ene til de valgte gruppene, minst én (with_genres med |; punkt 331, før også without_genres for resten).
	// Sjangre rettet i filmvinduet (genre_edits) går foran TMDB sine.
	const onlyIds = (k: 'movie' | 'tv') => [...new Set(only.flatMap((l) => idsOf(l, k)))]
	const withoutIds = (k: 'movie' | 'tv') => [...new Set([...noGenres.map((g) => genreId(k, g)).filter(Boolean), ...hide.flatMap((l) => idsOf(l, k))])]
	const ks = kinds.filter((k) => !withIds(k).includes(0) && (!only.length || onlyIds(k).length))
	if (!ks.length) return { hits: [], more: false, next: page }
	const edited = new Map<string, string>()
	if (only.length || hide.length) {
		const { results } = await c.env.DB.prepare(`SELECT media_type, tmdb_id, genres FROM genre_edits LIMIT 5000`)
			.all<{ media_type: string; tmdb_id: number; genres: string }>()
			.catch(() => ({ results: [] as { media_type: string; tmdb_id: number; genres: string }[] }))
		for (const e of results) edited.set(`${e.media_type}:${e.tmdb_id}`, e.genres)
	}
	const fits = (h: Hit) => {
		const ids = h.genre_ids ?? []
		if (only.length || hide.length) {
			const k = h.media_type as 'movie' | 'tv'
			const own = edited.get(`${k}:${h.id}`)
			const groups = own != null ? knownGroups(own) : [...new Set(ids.map((id) => groupOfId(k, id)).filter((g): g is string => !!g))]
			if (!onlyFits(groups, only, hide)) return false
			return withIds(k).every((g) => ids.includes(g)) && !noGenres.map((g) => genreId(k, g)).some((g) => ids.includes(g))
		}
		return withIds(h.media_type as 'movie' | 'tv').every((g) => ids.includes(g)) && !withoutIds(h.media_type as 'movie' | 'tv').some((g) => ids.includes(g))
	}
	if (q.length < 2) {
		// Mest populære i sjangeren hos TMDB: to sider per type (bare én når både filmer og TV-serier er valgt)
		const per = ks.length > 1 ? 1 : 2
		const parts = await Promise.all(
			ks.flatMap((k) =>
				Array.from({ length: per }, (_, i) =>
					tmdb(c, `/discover/${k}`, { ...(withIds(k).length ? { with_genres: withIds(k).join(',') } : only.length ? { with_genres: onlyIds(k).join('|') } : {}), ...(withoutIds(k).length ? { without_genres: withoutIds(k).join(',') } : {}), sort_by: 'popularity.desc', include_adult: 'false', language: 'en-US', page: String(per * (page - 1) + i + 1) }, 86400)
						.then((d) => ({ hits: ((d.results ?? []) as any[]).map((x) => ({ ...hitFrom(x, k), pop: Number(x.popularity) || 0 })).filter(fits), total: Number(d.total_pages) || 0, per, kind: k, count: Number(d.total_results) || 0 }))
						.catch(() => ({ hits: [] as Hit[], total: 0, per, kind: k, count: 0 })),
				),
			),
		)
		const pop = (h: Hit) => (h as any).pop ?? 0
		const hits = parts.flatMap((p) => p.hits).sort((a, b) => pop(b) - pop(a))
		// Antall titler i sjangeren hos TMDB (punkt 340), vist over listen i Søk. Omtrentlig: rettede sjangre i appen er ikke med.
		const count = ks.reduce((n, k) => n + Math.max(0, ...parts.filter((p) => p.kind === k).map((p) => p.count)), 0)
		return { hits, more: parts.some((p) => p.total > per * page), next: page + 1, total: count }
	}
	// Tekst og sjanger: vanlig søk, bare treffene som passer sjangervalget
	const out: Hit[] = []
	let p = page
	let more = true
	for (let i = 0; i < 5 && more && out.length < 20; i++, p++) {
		const r = await searchTmdbKinds(c, q, ks, String(p))
		more = r.more
		out.push(...r.hits.filter(fits))
	}
	return { hits: out, more, next: p }
}

app.get('/api/search/people', async (c) => {
	const q = plainQuery(c.req.query('q') ?? '') // «O’Connor» = «O'Connor» (punkt 252)
	if (q.length < 3 || IMDB_RE.test(q)) return c.json({ results: [] })
	try {
		const d = await tmdb(c, '/search/person', { query: q, language: 'en-US', include_adult: 'false' }, 3600)
		let people = ((d.results ?? []) as any[]).filter((p) => DEPT_ROLE[p.known_for_department])
		// Bibliotek (sort=bibliotek, eieren 2026-12-28): personene med flest filmer i biblioteket man ser på først, så TMDB-rekkefølgen
		// (popularitet nå). «Carpenter» ga ellers Jennifer og Sabrina før John med 17 filmer. Sorteres før de fem velges, så de tre
		// som får filmografien slått opp, er de med flest filmer. Tellingen her er fra medvirkende i biblioteket («Hent medvirkende»).
		const libOwner = c.req.query('sort') === 'bibliotek' ? await viewLib(c) : ''
		if (libOwner && people.length > 1) {
			const { results: cnt } = await c.env.DB.prepare(
				`SELECT lp.person_id, COUNT(DISTINCT lp.media_type || lp.tmdb_id) AS n FROM library_people lp JOIN library lo
				  ON ((lp.media_type = 'episode' AND lo.id = lp.tmdb_id) OR (lp.media_type <> 'episode' AND lo.tmdb_id = lp.tmdb_id AND lo.media_type = lp.media_type))
				 WHERE lp.person_id IN (SELECT value FROM json_each(?)) AND lo.owner = ? GROUP BY lp.person_id`,
			)
				.bind(JSON.stringify(people.map((p) => p.id)), libOwner)
				.all<{ person_id: number; n: number }>()
				.catch(() => ({ results: [] as { person_id: number; n: number }[] }))
			const n = new Map(cnt.map((r) => [r.person_id, r.n]))
			people = people.map((p, i) => ({ p, i })).sort((a, b) => (n.get(b.p.id) ?? 0) - (n.get(a.p.id) ?? 0) || a.i - b.i).map((x) => x.p)
		}
		people = people.slice(0, 5)
		// Én rad per rolle personen har (f.eks. Clint Eastwood: skuespiller, regissør), flest filmer først.
		// Filmografien slås opp for de tre første treffene; resten får bare hovedrollen sin.
		const filmIds = new Map<PersonHit, number[]>()
		const expanded = await Promise.all(
			people.map(async (p, i): Promise<PersonHit[]> => {
				const main: PersonHit = {
					id: p.id,
					name: p.name,
					role: DEPT_ROLE[p.known_for_department],
					profile_path: p.profile_path ?? null,
					known_for: ((p.known_for ?? []) as any[]).map((k) => k.title ?? k.name).filter(Boolean).slice(0, 3),
				}
				if (i >= 3) return [main]
				try {
					const cr = await tmdb(c, `/person/${p.id}/movie_credits`, { language: 'en-US' }, 86400)
					const rows: PersonHit[] = []
					const all = new Map<number, any>()
					const knownFor = (films: Map<number, any>) =>
						[...films.values()]
							.sort((a, b) => (Number(b.vote_count) || 0) - (Number(a.vote_count) || 0))
							.map((f) => shownTitle(f, 'movie'))
							.filter(Boolean)
							.slice(0, 3)
					for (const role of ROLES) {
						const films = new Map<number, any>()
						for (const f of peopleInRole(cr, role)) if (f?.id && !films.has(f.id)) (films.set(f.id, f), all.set(f.id, f))
						if (!films.size) continue
						rows.push({ ...main, role, count: films.size, known_for: knownFor(films) })
					}
					rows.sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
					// Flere roller: egen rad øverst med alle filmene personen har vært med på
					if (rows.length > 1) rows.unshift({ ...main, role: 'all', count: all.size, known_for: knownFor(all) })
					// Film-id-ene per rad, så «i biblioteket» telles mot biblioteket som på personsiden
					for (const r of rows) filmIds.set(r, r.role === 'all' ? [...all.keys()] : peopleInRole(cr, r.role as Role).map((f) => f?.id).filter(Boolean))
					return rows.length ? rows : [main]
				} catch {
					return [main]
				}
			}),
		)
		const results = expanded.flat()
		// Hvor mange av filmene som står i bibliotekene, per person, rolle og eier (punkt 165: `in_library_by` { eier: antall },
		// samme telling som personsiden). Først fra medvirkende i bibliotekene («Hent medvirkende»).
		if (results.length) {
			type Cnt = { person_id: number; role: string; owner: string; n: number }
			// library_people knyttet til bibliotekraden: episoderader peker på library.id, de andre på TMDB-id + type
			const join = `FROM library_people lp JOIN library lo ON (lp.media_type = 'episode' AND lo.id = lp.tmdb_id)
				OR (lp.media_type <> 'episode' AND lo.tmdb_id = lp.tmdb_id AND lo.media_type = lp.media_type)`
			const perOwner = (extra: string) =>
				`SELECT lp.person_id, lp.role, lo.owner, COUNT(DISTINCT lp.media_type || lp.tmdb_id) AS n ${join}
				  WHERE lp.person_id IN (SELECT value FROM json_each(?1))${extra} GROUP BY lp.person_id, lp.role, lo.owner
				 UNION ALL
				 SELECT lp.person_id, 'all', lo.owner, COUNT(DISTINCT lp.media_type || lp.tmdb_id) ${join}
				  WHERE lp.person_id IN (SELECT value FROM json_each(?1))${extra} GROUP BY lp.person_id, lo.owner`
			const byKey = (rows: Cnt[]) => {
				const m = new Map<string, Record<string, number>>()
				for (const r of rows) {
					const k = `${r.person_id}:${r.role}`
					m.set(k, { ...(m.get(k) ?? {}), [r.owner]: r.n })
				}
				return m
			}
			const { results: inLib } = await c.env.DB.prepare(perOwner(''))
				.bind(JSON.stringify([...new Set(results.map((r) => r.id))]))
				.all<Cnt>()
				.catch(() => ({ results: [] as Cnt[] }))
			const m = byKey(inLib)
			const total = (o: Record<string, number>) => Object.values(o).reduce((a, n) => a + n, 0)
			for (const r of results) {
				r.in_library_by = m.get(`${r.id}:${r.role}`) ?? {}
				r.in_library = total(r.in_library_by)
			}
			// Har vi filmografien fra TMDB (de tre første treffene), telles det som på personsiden: filmene som står i
			// bibliotekene med samme TMDB-id. Da stemmer tallet også for filmer som ikke har fått medvirkende ennå.
			const ids = [...new Set([...filmIds.values()].flat())]
			if (ids.length) {
				const chunks: number[][] = []
				for (let i = 0; i < ids.length; i += 90) chunks.push(ids.slice(i, i + 90))
				const owned = new Map<string, Set<number>>()
				try {
					const out = await c.env.DB.batch(
						chunks.map((n) => c.env.DB.prepare(`SELECT DISTINCT owner, tmdb_id FROM library WHERE media_type = 'movie' AND tmdb_id IN (${n.map(() => '?').join(',')})`).bind(...n)),
					)
					for (const r of out)
						for (const x of r.results as { owner: string; tmdb_id: number }[]) owned.set(x.owner, (owned.get(x.owner) ?? new Set()).add(x.tmdb_id))
					// Filmer koblet til en TV-episode finnes ikke i filmografien; de telles fra medvirkende i bibliotekene
					const { results: eps } = await c.env.DB.prepare(perOwner(" AND lp.media_type = 'episode'"))
						.bind(JSON.stringify([...new Set([...filmIds.keys()].map((r) => r.id))]))
						.all<Cnt>()
					const epN = byKey(eps)
					for (const [r, list] of filmIds) {
						const by: Record<string, number> = {}
						const ep = epN.get(`${r.id}:${r.role}`) ?? {}
						for (const o of new Set([...owned.keys(), ...Object.keys(ep)])) {
							const n = new Set(list.filter((id) => owned.get(o)?.has(id))).size + (ep[o] ?? 0)
							if (n) by[o] = n
						}
						r.in_library_by = by
						r.in_library = total(by)
					}
				} catch {}
			}
		}
		// Bibliotek: endelig rekkefølge etter tallet for biblioteket man ser på (det samme som vises i kortet), radene til
		// én person holdes samlet («alle bidrag» og rollene under), og ellers rekkefølgen over
		if (libOwner) {
			const best = new Map<number, number>()
			for (const r of results) best.set(r.id, Math.max(best.get(r.id) ?? 0, r.in_library_by?.[libOwner] ?? 0))
			const first = new Map<number, number>()
			results.forEach((r, i) => first.has(r.id) || first.set(r.id, i))
			const sorted = results
				.map((r, i) => ({ r, i }))
				.sort((a, b) => (best.get(b.r.id) ?? 0) - (best.get(a.r.id) ?? 0) || (first.get(a.r.id) ?? 0) - (first.get(b.r.id) ?? 0) || a.i - b.i)
				.map((x) => x.r)
			return c.json({ results: sorted })
		}
		return c.json({ results })
	} catch {
		return c.json({ results: [] })
	}
})

app.get('/api/director', async (c) => {
	let id = Math.trunc(Number(c.req.query('id'))) || 0
	const name = plainQuery(c.req.query('name') ?? '')
	const filmId = Math.trunc(Number(c.req.query('film'))) || 0
	const all = c.req.query('role') === 'all' // alle roller, hver film merket med rollene
	// hint: rollen navnet ble trykket fra (f.eks. skuespiller i filmvinduet); brukes til å finne riktig person når role=all
	const role = asRole(all ? c.req.query('hint') : c.req.query('role'))
	const roles: Role[] = all ? [role, ...ROLES.filter((r) => r !== role)] : [role]
	if (!id && name.length < 2) return c.json({ error: 'Mangler navn' }, 400)
	// Navn sammenlignes uten store/små bokstaver, aksenter og tegnsetting («Issa López» = «issa lopez»)
	const norm = (n: unknown) => String(n ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
	const last = (n: string) => norm(n).split(' ').pop() ?? ''
	try {
		if (!id && filmId && c.req.query('kind') !== 'tv') {
			// Trykket fra en film: finn regissøren i filmens medvirkende. Sikrere enn navnesøk når navnet i
			// biblioteket skrives annerledes enn hos TMDB (f.eks. «Thomas McCarthy» / «Tom McCarthy»).
			try {
				const cr = await tmdb(c, `/movie/${filmId}/credits`, {}, 86400)
				const dirs = roles.flatMap((r) => peopleInRole(cr, r))
				const person = dirs.find((p) => norm(p.name) === norm(name)) ?? dirs.find((p) => last(p.name) === last(name)) ?? (dirs.length === 1 ? dirs[0] : null)
				if (person) id = person.id
			} catch {}
		}
		if (!id && filmId && c.req.query('kind') === 'tv') {
			// Trykket fra en TV-serie (punkt 248): finn personen blant seriens skuespillere og stab (alle sesonger)
			try {
				const d = await tmdb(c, `/tv/${filmId}/aggregate_credits`, {}, 86400)
				const people = [...((d.cast ?? []) as any[]), ...((d.crew ?? []) as any[])].filter((p) => p?.id && p?.name)
				const person = people.find((p) => norm(p.name) === norm(name)) ?? people.find((p) => last(p.name) === last(name))
				if (person) id = person.id
			} catch {}
		}
		if (!id) {
			// Uten id: finn regissøren på navn (helst med regi som hovedyrke og eksakt navn)
			const s = await tmdb(c, '/search/person', { query: name, language: 'en-US', include_adult: 'false' }, 86400)
			const list = (s.results ?? []) as any[]
			const dirs = list.filter((p) => p.known_for_department === ROLE_DEPT[role])
			const exact = (a: any[]) => a.find((p) => norm(p.name) === norm(name))
			const person = exact(dirs) ?? dirs[0] ?? exact(list) ?? list[0]
			if (!person) return c.json({ error: 'Fant ikke personen' }, 404)
			id = person.id
		}
		const [p, cr] = await Promise.all([
			tmdb(c, `/person/${id}`, { language: 'en-US' }, 86400),
			tmdb(c, `/person/${id}/movie_credits`, { language: 'en-US' }, 86400),
		])
		// TV-serier (punkt 495): egen del på personsiden. Talkshow og nyheter, og opptredener «som seg selv», tas ikke med.
		const tvCr = await tmdb(c, `/person/${id}/tv_credits`, { language: 'en-US' }, 86400).catch(() => ({}))
		type PersonFilm = Hit & { as?: string | null; roles: Role[]; character?: string | null; jobs?: string | null }
		const byId = new Map<number, PersonFilm>()
		const jobs = new Map<number, string[]>() // manus: alle jobbene per film («Screenplay, Novel»)
		for (const r of roles) {
			for (const f of peopleInRole(cr, r)) {
				if (!f?.id) continue
				let h = byId.get(f.id)
				if (!h) {
					h = {
						id: f.id,
						media_type: 'movie',
						title: shownTitle(f, 'movie'),
						original_title: f.original_title ?? null,
						year: String(f.release_date ?? '').slice(0, 4) || null,
						poster_path: f.poster_path ?? null,
						overview: '',
						roles: [],
					}
					byId.set(f.id, h)
				}
				if (!h.roles.includes(r)) h.roles.push(r)
				if (r === 'actor' && !h.character) h.character = f.character || null
				if (r === 'writer') jobs.set(f.id, [...(jobs.get(f.id) ?? []), f.job])
			}
		}
		const hits = [...byId.values()]
		for (const h of hits) {
			if (jobs.has(h.id)) h.jobs = [...new Set(jobs.get(h.id))].join(', ')
			// Én rolle: «som …» eller manusjobbene, som før
			if (!all) h.as = role === 'actor' ? h.character ?? null : role === 'writer' ? h.jobs ?? null : null
		}
		// Nyeste først; filmer uten år til slutt
		hits.sort((a, b) => (b.year ?? '').localeCompare(a.year ?? '') || byTitle(a.title, b.title))
		// Alle filmene kommer med (punkt 489). Før ble listen kuttet på 200 nyeste, så skuespillertreff («som seg selv»
		// i dokumentarer) skjøv ut eldre regifilmer hos f.eks. Spielberg og Scorsese. Bare for svært lange lister tas
		// de eldste rene skuespillerrollene bort; regi, foto og manus tas aldri bort.
		const MAKS = 1500
		let keep = hits
		if (hits.length > MAKS) {
			let room = MAKS - hits.filter((h) => h.roles.some((r) => r !== 'actor')).length
			keep = hits.filter((h) => h.roles.some((r) => r !== 'actor') || room-- > 0)
		}
		const tvById = new Map<number, PersonFilm>()
		const SKIP_GENRES = [10763, 10767] // nyheter, talkshow
		const selfRole = /^(self|himself|herself|themselves)\b/i
		for (const r of roles) {
			const list = r === 'writer' ? ((tvCr.crew ?? []) as any[]).filter((p) => [...WRITER_JOBS, 'Creator'].includes(p.job)) : peopleInRole(tvCr, r)
			for (const t of list) {
				if (!t?.id || (t.genre_ids ?? []).some((g: number) => SKIP_GENRES.includes(g))) continue
				if (r === 'actor' && selfRole.test(String(t.character ?? '').trim())) continue
				let h = tvById.get(t.id)
				if (!h) {
					h = {
						id: t.id,
						media_type: 'tv',
						title: shownTitle(t, 'tv'),
						original_title: t.original_name ?? null,
						year: String(t.first_air_date ?? '').slice(0, 4) || null,
						poster_path: t.poster_path ?? null,
						overview: '',
						roles: [],
					}
					tvById.set(t.id, h)
				}
				if (!h.roles.includes(r)) h.roles.push(r)
				if (r === 'actor' && !h.character) h.character = t.character || null
			}
		}
		// Seriene i bibliotekene sjekkes også mot seriens egne medvirkende (punkt 498): Ken Stott hadde ikke «Messiah»
		// i sin TV-liste hos TMDB. Treff på person-id eller navn (TMDB har av og til samme person to ganger).
		try {
			const { results: libTv } = await c.env.DB.prepare(
				`SELECT DISTINCT tmdb_id FROM library WHERE media_type = 'tv' AND tmdb_id IS NOT NULL ORDER BY tmdb_id LIMIT 300`,
			).all<{ tmdb_id: number }>()
			const pname = norm(p.name)
			const todo = libTv.map((r) => r.tmdb_id).filter((t) => !tvById.has(t))
			const found = await Promise.all(
				todo.map((t) =>
					tmdb(c, `/tv/${t}/aggregate_credits`, {}, 86400)
						.then((d) => ({ t, d }))
						.catch(() => null),
				),
			)
			const me = (x: any) => x?.id === id || (!!pname && norm(x?.name) === pname)
			const hits = found.filter((f): f is { t: number; d: any } => !!f)
			const fromLib = new Map<number, { roles: Role[]; character: string | null }>()
			for (const { t, d } of hits) {
				const rs: Role[] = []
				let character: string | null = null
				const castHit = ((d.cast ?? []) as any[]).find(me)
				if (castHit) {
					character = castHit.roles?.[0]?.character || null
					if (!selfRole.test(String(character ?? '').trim())) rs.push('actor')
				}
				const jobsOf = new Set(((d.crew ?? []) as any[]).filter(me).flatMap((x) => (x.jobs ?? []).map((j: any) => j.job)))
				if (jobsOf.has('Director')) rs.push('director')
				if (jobsOf.has('Director of Photography')) rs.push('photo')
				if ([...WRITER_JOBS, 'Creator'].some((j) => jobsOf.has(j))) rs.push('writer')
				const want = rs.filter((r) => roles.includes(r))
				if (want.length) fromLib.set(t, { roles: want, character })
			}
			if (fromLib.size) {
				const info = await Promise.all([...fromLib.keys()].map((t) => tmdb(c, `/tv/${t}`, { language: 'en-US' }, 86400).catch(() => null)))
				;[...fromLib.entries()].forEach(([t, v], i) => {
					const d = info[i] ?? {}
					tvById.set(t, {
						id: t,
						media_type: 'tv',
						title: shownTitle({ ...d, id: t }, 'tv') || String(d.name ?? ''),
						original_title: d.original_name ?? null,
						year: String(d.first_air_date ?? '').slice(0, 4) || null,
						poster_path: d.poster_path ?? null,
						overview: '',
						roles: v.roles,
						character: v.roles.includes('actor') ? v.character : null,
					})
				})
			}
		} catch {}
		const tvHits = [...tvById.values()]
		for (const h of tvHits) if (!all) h.as = role === 'actor' ? h.character ?? null : null
		tvHits.sort((a, b) => (b.year ?? '').localeCompare(a.year ?? '') || byTitle(a.title, b.title))
		const films = (await fillDirectors(c, await withLibrary(c, keep), 'id')) as unknown as (PersonFilm & { seen_by?: string[] })[]
		const tv = (await withLibrary(c, tvHits.slice(0, 500))) as unknown as (PersonFilm & { seen_by?: string[] })[]
		// Hvem har sett hver film og serie (punkt 492 og 495): avkrysset «sett» eller gitt karakter, som i filmvinduet
		const alle = [...films, ...tv]
		if (alle.length) {
			const keys = JSON.stringify(alle.map((f) => `${f.media_type}:${f.id}`))
			const { results: seenRows } = await c.env.DB.prepare(
				`SELECT media_type, tmdb_id, username FROM seen_films WHERE media_type || ':' || tmdb_id IN (SELECT value FROM json_each(?1))
				 UNION SELECT media_type, tmdb_id, username FROM ratings WHERE media_type || ':' || tmdb_id IN (SELECT value FROM json_each(?1))`,
			)
				.bind(keys)
				.all<{ media_type: string; tmdb_id: number; username: string }>()
			const seenBy = new Map<string, string[]>()
			for (const r of seenRows) seenBy.set(`${r.media_type}:${r.tmdb_id}`, [...(seenBy.get(`${r.media_type}:${r.tmdb_id}`) ?? []), r.username])
			for (const f of alle) f.seen_by = seenBy.get(`${f.media_type}:${f.id}`) ?? []
		}
		// Alle som har registrert noe som sett, så de står på «Sett»-linjen også med 0 (punkt 496)
		const { results: seers } = await c.env.DB.prepare(`SELECT username FROM seen_films UNION SELECT username FROM ratings`).all<{ username: string }>()
		return c.json({ role: all ? 'all' : role, person: { id, name: p.name, profile_path: p.profile_path ?? null, born: p.birthday ?? null, place: p.place_of_birth ?? null }, films, tv, seen_users: seers.map((r) => r.username) })
	} catch {
		return c.json({ error: 'Kunne ikke hente personen' }, 502)
	}
})

app.get('/api/movie/:id/credits', (c) => credits(c, 'movie'))
app.get('/api/tv/:id/credits', (c) => credits(c, 'tv'))

app.get('/api/movie/:id/providers', (c) => providers(c, 'movie'))
app.get('/api/tv/:id/providers', (c) => providers(c, 'tv'))

// Trailer fra YouTube (punkt 260)
app.get('/api/movie/:id/trailer', (c) => trailer(c, 'movie'))
app.get('/api/tv/:id/trailer', (c) => trailer(c, 'tv'))

// Omtale fra Wikipedia (punkt 472, src/felles/wikipedia.ts): hentes først når nedtrekket i filmvinduet åpnes
for (const mt of ['movie', 'tv'] as const) {
	app.get(`/api/${mt}/:id/wikipedia`, async (c) => {
		const id = Number(c.req.param('id'))
		if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Ugyldig id' }, 400)
		try {
			return c.json(await wikiOmtale(c, mt, id))
		} catch {
			return c.json({ error: 'Wikipedia svarer ikke akkurat nå. Prøv igjen om litt.' }, 503)
		}
	})
}

/* ---------- Anbefalinger (D1) ---------- */


export default app
