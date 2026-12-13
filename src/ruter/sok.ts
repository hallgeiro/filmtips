import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { ownedFormats } from '../felles/bibliotek'
import { fillDirectors } from '../felles/filminfo'
import { norm } from '../felles/matching'
import { asRole, credits, DEPT_ROLE, IMDB_RE, peopleInRole, providers, ROLE_DEPT, ROLES, searchTmdb, shownTitle, tmdb } from '../felles/tmdb'
import type { Hit, PersonHit, Role } from '../felles/tmdb'
import type { Ctx } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

// Legger `library_formats` på treff som finnes i biblioteket (samme TMDB-id og type), slik at klienten kan merke dem
export async function withLibrary(c: Ctx, hits: Hit[]): Promise<(Hit & { library_formats: string | null; avg_rating: number | null; director: string | null; runtime: number | null })[]> {
	const ids = [...new Set(hits.map((h) => h.id))]
	if (!ids.length) return []
	// D1 tillater høyst 100 bundne parametere per spørring, så lange lister (f.eks. en regissør med over 100 filmer)
	// deles i bolker og kjøres som ett batch-kall.
	const chunks: number[][] = []
	for (let i = 0; i < ids.length; i += 90) chunks.push(ids.slice(i, i + 90))
	const marks = (n: number[]) => n.map(() => '?').join(',')
	const stmts = [
		...chunks.map((n) =>
			c.env.DB.prepare(`SELECT tmdb_id, media_type, group_concat(${ownedFormats()}, '|') AS formats, MAX(director) AS director, MAX(runtime) AS runtime FROM library WHERE tmdb_id IN (${marks(n)}) GROUP BY tmdb_id, media_type`).bind(...n),
		),
		// Snittkarakter fra brukerne i appen (1–10), for filmer noen har gitt karakter
		...chunks.map((n) =>
			c.env.DB.prepare(`SELECT tmdb_id, media_type, ROUND(AVG(rating), 1) AS avg FROM ratings WHERE tmdb_id IN (${marks(n)}) GROUP BY tmdb_id, media_type`).bind(...n),
		),
	]
	const out = await c.env.DB.batch(stmts)
	const libRows = out.slice(0, chunks.length).flatMap((r) => r.results as { tmdb_id: number; media_type: string; formats: string; director: string | null; runtime: number | null }[])
	const avgRows = out.slice(chunks.length).flatMap((r) => r.results as { tmdb_id: number; media_type: string; avg: number }[])
	const byKey = new Map(libRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.formats]))
	const dirByKey = new Map(libRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.director]))
	const rtByKey = new Map(libRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.runtime]))
	const avgByKey = new Map(avgRows.map((r) => [`${r.media_type}:${r.tmdb_id}`, r.avg]))
	return hits.map((h) => ({ ...h, library_formats: byKey.get(`${h.media_type}:${h.id}`) ?? null, avg_rating: avgByKey.get(`${h.media_type}:${h.id}`) ?? null, director: dirByKey.get(`${h.media_type}:${h.id}`) || null, runtime: rtByKey.get(`${h.media_type}:${h.id}`) || null }))
}

app.get('/api/search', async (c) => {
	const q = (c.req.query('q') ?? '').trim()
	if (q.length < 2) return c.json({ results: [] })
	try {
		const hits = await searchTmdb(c, q, c.req.query('type') === 'multi' ? 'multi' : 'movie', c.req.query('page') ?? '1')
		return c.json({ results: await fillDirectors(c, await withLibrary(c, hits), 'id') })
	} catch {
		return c.json({ error: 'Søket mot TMDB feilet' }, 502)
	}
})

app.get('/api/search/people', async (c) => {
	const q = (c.req.query('q') ?? '').trim()
	if (q.length < 3 || IMDB_RE.test(q)) return c.json({ results: [] })
	try {
		const d = await tmdb(c, '/search/person', { query: q, language: 'en-US', include_adult: 'false' }, 3600)
		const people = ((d.results ?? []) as any[]).filter((p) => DEPT_ROLE[p.known_for_department]).slice(0, 5)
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
		return c.json({ results })
	} catch {
		return c.json({ results: [] })
	}
})

app.get('/api/director', async (c) => {
	let id = Math.trunc(Number(c.req.query('id'))) || 0
	const name = (c.req.query('name') ?? '').trim()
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
		hits.sort((a, b) => (b.year ?? '').localeCompare(a.year ?? '') || a.title.localeCompare(b.title))
		const films = await fillDirectors(c, await withLibrary(c, hits.slice(0, 200)), 'id')
		return c.json({ role: all ? 'all' : role, person: { id, name: p.name, profile_path: p.profile_path ?? null, born: p.birthday ?? null, place: p.place_of_birth ?? null }, films })
	} catch {
		return c.json({ error: 'Kunne ikke hente personen' }, 502)
	}
})

app.get('/api/movie/:id/credits', (c) => credits(c, 'movie'))
app.get('/api/tv/:id/credits', (c) => credits(c, 'tv'))

app.get('/api/movie/:id/providers', (c) => providers(c, 'movie'))
app.get('/api/tv/:id/providers', (c) => providers(c, 'tv'))

/* ---------- Anbefalinger (D1) ---------- */


export default app
