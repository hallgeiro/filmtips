// Statistikk-dashboardet (punkt 189, skisse D valgt av eieren 2026-12-12).
// GET /api/stats?users=Hallgeir,Roy&from=2026-01-01&to=2026-12-31 gir tall for hver valgt person, regnet ut her i
// Workeren med noen få spørringer mot D1. Uten from/to gjelder tallene alle år.
//
// Trinn 1 (punkt 189) bruker bare data appen har i dag: «Sett» (seen_films), visninger med dato (viewings), karakterer (ratings),
// biblioteket (library), Vil se (watchlist), lister, anbefalinger og filmkveld. Spilletid og sjanger for sette filmer,
// land, språk, TMDB-snitt, mål og topplister kommer i egne trinn (se ARBEIDSLOGG 189).
// Trinn 2 (punkt 192): timer sett, lange/korte, sjangre og regissører fra biblioteket eller film_info (søk 14).
// Trinn 4a (punkt 199): mål for året (tabellen stat_goals, søk 15) og milepæler (antall filmer i «Sett», med dato).
// Trinn 3 (punkt 195): land, originalspråk og TMDB-snitt fra film_info (søk 14), og egen karakter mot TMDB-snittet.
//
// Periode: en visning hører til perioden etter datoen den ble sett (seen_on, ellers datoen den ble registrert).
// Filmer som bare er krysset av som sett (uten visning) telles i perioden etter datoen de ble krysset av (seen_films.seen_at,
// punkt 197) som «filmer sett», med spilletid, sjanger, land og karakter, men ikke som visninger (kalender, rekker, ukedag).
// Dager der noen krysset av mer enn BULK filmer, er etterregistrering (f.eks. Letterboxd-import) og telles ikke i perioder.
import { groupLabels } from './felles/sjangergrupper'
import { sprakKode } from './felles/sprak'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_USERS = 8
const BULK = 20 // flere avkrysninger enn dette på én dag regnes som etterregistrering
const SEP = '\u001f' // skilletegn i group_concat (kan ikke stå i navn eller karakterer)

type Period = { from: string; to: string } | null
type Viewing = { u: string; d: string; how: string | null; tmdb_id: number; media_type: string; year: string | null }

export type UserStats = {
	name: string
	seen_total: number // filmer i «Sett» (alle år)
	films: number // filmer sett i perioden (alle år: seen_total)
	viewings: number // visninger i perioden
	rewatches: number // visninger av en film med en tidligere visning
	days_with_film: number
	streak_best: number // flest dager på rad med film i perioden
	streak_now: number // dager på rad fram til i dag/i går (alle år)
	days: Record<string, number> // dato → antall visninger i perioden
	weekday: number[] // mandag … søndag
	months: Record<string, number> // 'YYYY-MM' → visninger
	how: Record<string, number> // kino, streaming, … (bare visninger der «hvordan» er fylt inn)
	decades: Record<string, number> // '1990' → filmer
	age_avg: number | null // snittalder på filmen ved visning (år)
	ratings: { count: number; avg: number | null; dist: number[] } // dist: 1–10 (halve karakterer rundes ned)
	top: { tmdb_id: number; media_type: string; title: string; poster_path: string | null; rating: number }[]
	library: { count: number; seen: number; minutes: number; with_runtime: number; formats: Record<string, number>; added: Record<string, number> }
	watchlist: { count: number; oldest: { tmdb_id: number; media_type: string; title: string; added_at: string } | null }
	lists: { lists: number; items: number }
	recommendations: number
	nights: { attended: number; wins: number }
	// Trinn 2 (punkt 192): spilletid, sjanger og regissør fra biblioteket eller film_info (TMDB)
	time: {
		minutes: number // minutter sett (alle år: hver film én gang + gjensyn; periode: hver visning)
		films: number // filmer i grunnlaget
		known: number // av dem med kjent spilletid
		avg: number | null // snittlengde på filmene med kjent spilletid (minutter)
		buckets: number[] // filmer under 90, 90–119, 120–149 og 150+ minutter
		longest: FilmRef | null
		shortest: FilmRef | null
	}
	genres: { known: number; counts: Record<string, number> } // filmer med kjent sjanger; engelske navn som i CLZ/TMDB
	directors: { name: string; n: number }[] // mest sette regissører (antall filmer), topp 10
	goal: { year: number; films: number | null; hours: number | null } | null // mål for året i perioden (eller i år)
	milestones: { reached: { n: number; date: string; tmdb_id: number; media_type: string; title: string; poster_path: string | null }[]; next: number | null }
	marked: number // filmer i perioden som bare er krysset av som sett (uten visning), talt etter avkrysningsdatoen (punkt 197)
	bulk_skipped: number // avkrysninger i perioden som ikke telles fordi de ble gjort på en dag med mer enn BULK avkrysninger
	// Trinn 3 (punkt 195): fra film_info (TMDB). Samme grunnlag som `time` (alle sette filmer, eller filmene sett i perioden)
	world: {
		known: number // filmer med kjent land
		countries: Record<string, number> // ISO-kode → filmer (en film kan ha flere land)
		languages: Record<string, number> // originalspråk (ISO 639-1) → filmer
		lang_known: number
	}
	tmdb: {
		known: number // filmer med TMDB-snitt
		avg: number | null // TMDB-snitt for filmene man har sett
		fame: number[] // filmer med under 100, 100–999, 1 000–9 999 og 10 000+ stemmer på TMDB
		rated: number // filmer med både egen karakter og TMDB-snitt (minst MIN_VOTES stemmer)
		mine: number | null // egen snittkarakter på de filmene
		theirs: number | null // TMDB-snittet på de samme filmene
		above: TmdbRef[] // høyest over TMDB-snittet, topp 5
		below: TmdbRef[] // lavest under, topp 5
		gems: TmdbRef[] // høyest egen karakter på filmer med under 1 000 stemmer («skjulte perler»), topp 5
	}
}
type FilmRef = { tmdb_id: number; media_type: string; title: string; poster_path: string | null; runtime: number }
type TmdbRef = { tmdb_id: number; media_type: string; title: string; poster_path: string | null; mine: number; vote: number; votes: number }
type SeenInfo = {
	u: string
	tmdb_id: number
	media_type: string
	title: string
	poster_path: string | null
	rt: number | null
	g: string | null
	dir: string | null
	c: string | null // land «US|GB»
	lang: string | null
	vote: number | null
	votes: number | null
	my: number | null // egen karakter
	sd: string // dato filmen ble krysset av som sett (YYYY-MM-DD)
	hv: number // 1 = har minst én visning
	first: string | null // første visning (YYYY-MM-DD)
	year: string | null
}
const MIN_VOTES = 25 // TMDB-snitt med færre stemmer er for tilfeldig til å sammenligne med
const splitNames = (x: string | null) => [...new Set(String(x ?? '').split('|').map((n) => n.trim()).filter(Boolean))]

export type StatsResult = {
	period: Period
	users: UserStats[]
	pairs: { a: string; b: string; common: number; mad: number | null }[]
	disagreements: { tmdb_id: number; media_type: string; title: string; poster_path: string | null; spread: number; ratings: Record<string, number> }[]
}

// Leser og sjekker spørringen. Ukjente navn tas ikke med; uten navn brukes `fallback` (den innloggede).
export function parseStatsQuery(q: { users?: string; from?: string; to?: string }, known: string[], fallback: string | null) {
	const wanted = String(q.users ?? '')
		.split(',')
		.map((s) => s.trim())
		.filter((s) => known.includes(s))
	const users = [...new Set(wanted.length ? wanted : fallback ? [fallback] : [])].slice(0, MAX_USERS)
	const from = String(q.from ?? ''), to = String(q.to ?? '')
	const period: Period = DATE_RE.test(from) && DATE_RE.test(to) && from <= to ? { from, to } : null
	return { users, period }
}

const inDays = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000)
const yearOf = (y: unknown) => {
	const m = String(y ?? '').match(/^(1[89]|20)\d\d/)
	return m ? Number(m[0]) : null
}
const round1 = (x: number) => Math.round(x * 10) / 10

// Milepæler: film nr. 1, 100, 250, 500, 1 000, 1 500, 2 000, 2 500 og så hver tusende, etter datoen filmen ble krysset av
// (eller første visning, om den er tidligere). Etterregistrerte filmer får importdatoen.
const MILESTONES = [1, 100, 250, 500, 1000, 1500, 2000, 2500, ...Array.from({ length: 47 }, (_, i) => 3000 + i * 1000)]
function milestonesOf(films: SeenInfo[]) {
	const when = (f: SeenInfo) => (f.first && f.first < f.sd ? f.first : f.sd)
	const sorted = [...films].sort((a, b) => when(a).localeCompare(when(b)) || a.tmdb_id - b.tmdb_id)
	const reached = MILESTONES.filter((n) => n <= sorted.length).map((n) => {
		const f = sorted[n - 1]
		return { n, date: when(f), tmdb_id: f.tmdb_id, media_type: f.media_type, title: f.title, poster_path: f.poster_path }
	})
	return { reached: reached.reverse(), next: MILESTONES.find((n) => n > sorted.length) ?? null }
}

export async function statsFor(db: D1Database, users: string[], period: Period, today: string): Promise<StatsResult> {
	if (!users.length) return { period, users: [], pairs: [], disagreements: [] }
	const ph = users.map(() => '?').join(',')
	// Karakterer i perioden: filmer med en visning i perioden
	// Karakterer i perioden: filmer med en visning i perioden, eller krysset av som sett i perioden uten visning (ikke på
	// en dag med mer enn BULK avkrysninger), som i JS-koden under
	const pRating = period
		? `AND (EXISTS (SELECT 1 FROM viewings v WHERE v.username = r.username AND v.tmdb_id = r.tmdb_id AND v.media_type = r.media_type
		     AND COALESCE(v.seen_on, substr(v.created_at, 1, 10)) BETWEEN ? AND ?)
		   OR EXISTS (SELECT 1 FROM seen_films s WHERE s.username = r.username AND s.tmdb_id = r.tmdb_id AND s.media_type = r.media_type
		     AND substr(s.seen_at, 1, 10) BETWEEN ? AND ?
		     AND NOT EXISTS (SELECT 1 FROM viewings v WHERE v.username = s.username AND v.tmdb_id = s.tmdb_id AND v.media_type = s.media_type)
		     AND (SELECT COUNT(*) FROM seen_films s2 WHERE s2.username = s.username AND s2.seen_at >= substr(s.seen_at, 1, 10)
		          AND s2.seen_at < date(s.seen_at, '+1 day')) <= ${BULK}))`
		: ''
	const pArgs = period ? [period.from, period.to, period.from, period.to] : []
	const q = (sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args)
	// Året målet gjelder: perioden når den er ett helt år, ellers inneværende år
	const goalYear = period && period.from.slice(0, 4) === period.to.slice(0, 4) && period.from.endsWith('-01-01') && period.to.endsWith('-12-31') ? Number(period.from.slice(0, 4)) : Number(today.slice(0, 4))
	const res = await db.batch([
		/* 0 */ q(`SELECT username u, COUNT(*) n FROM seen_films WHERE username IN (${ph}) GROUP BY username`, ...users),
		/* 1 */ q(
			`SELECT v.username u, COALESCE(v.seen_on, substr(v.created_at, 1, 10)) d, v.how, v.tmdb_id, v.media_type, s.year
			 FROM viewings v LEFT JOIN seen_films s ON s.username = v.username AND s.tmdb_id = v.tmdb_id AND s.media_type = v.media_type
			 WHERE v.username IN (${ph}) ORDER BY d, v.id`,
			...users,
		),
		/* 2 */ q(
			`SELECT username u, CAST(substr(year, 1, 3) AS INTEGER) * 10 dec, COUNT(*) n FROM seen_films
			 WHERE username IN (${ph}) AND year GLOB '[12][0-9][0-9][0-9]*' GROUP BY 1, 2`,
			...users,
		),
		/* 3 */ q(
			`SELECT r.username u, CAST(r.rating AS INTEGER) k, COUNT(*) n, SUM(r.rating) s FROM ratings r
			 WHERE r.username IN (${ph}) ${pRating} GROUP BY 1, 2`,
			...users,
			...pArgs,
		),
		/* 4 */ q(
			`SELECT * FROM (SELECT r.username u, r.tmdb_id, r.media_type, r.title, r.poster_path, r.rating,
			   ROW_NUMBER() OVER (PARTITION BY r.username ORDER BY r.rating DESC, r.updated_at DESC, r.id DESC) rn
			 FROM ratings r WHERE r.username IN (${ph}) ${pRating}) WHERE rn <= 5`,
			...users,
			...pArgs,
		),
		/* 5 */ q(
			`SELECT a.username a, b.username b, COUNT(*) n, AVG(ABS(a.rating - b.rating)) mad FROM ratings a
			 JOIN ratings b ON b.tmdb_id = a.tmdb_id AND b.media_type = a.media_type AND b.username > a.username
			 WHERE a.username IN (${ph}) AND b.username IN (${ph}) GROUP BY 1, 2`,
			...users,
			...users,
		),
		/* 6 */ q(
			`SELECT r.tmdb_id, r.media_type, MAX(r.title) title, MAX(r.poster_path) poster_path, MAX(r.rating) - MIN(r.rating) spread,
			   group_concat(r.username || '${SEP}' || r.rating, '${SEP}${SEP}') rs
			 FROM ratings r WHERE r.username IN (${ph}) GROUP BY r.tmdb_id, r.media_type
			 HAVING COUNT(*) >= 2 AND spread > 0 ORDER BY spread DESC, COUNT(*) DESC, MAX(r.updated_at) DESC LIMIT 8`,
			...users,
		),
		/* 7 */ q(
			`SELECT owner u, COUNT(*) n, SUM(CASE WHEN runtime > 0 THEN runtime ELSE 0 END) mins, SUM(runtime > 0) with_rt,
			   SUM(EXISTS (SELECT 1 FROM seen_films s WHERE s.username = l.owner AND s.tmdb_id = l.tmdb_id AND s.media_type = l.media_type)) seen,
			   SUM(instr('|' || formats || '|', '|4K UHD|') > 0) f4k, SUM(instr('|' || formats || '|', '|Blu-ray|') > 0) fbd,
			   SUM(instr('|' || formats || '|', '|DVD|') > 0) fdvd, SUM(instr('|' || formats || '|', '|Digital|') > 0) fdig
			 FROM library l WHERE owner IN (${ph}) GROUP BY owner`,
			...users,
		),
		/* 8 */ q(
			`SELECT owner u, CASE WHEN added_date GLOB '[12][0-9][0-9][0-9]-*' THEN substr(added_date, 1, 4) ELSE substr(added_date, -4) END y, COUNT(*) n
			 FROM library WHERE owner IN (${ph}) AND added_date IS NOT NULL AND added_date <> '' GROUP BY 1, 2`,
			...users,
		),
		/* 9 */ q(
			`SELECT u, n, tmdb_id, media_type, title, added_at FROM (SELECT username u, COUNT(*) OVER (PARTITION BY username) n, tmdb_id, media_type, title, added_at,
			   ROW_NUMBER() OVER (PARTITION BY username ORDER BY added_at, id) rn FROM watchlist WHERE username IN (${ph})) WHERE rn = 1`,
			...users,
		),
		/* 10 */ q(
			`SELECT l.username u, COUNT(DISTINCT l.id) lists, COUNT(i.id) items FROM film_lists l LEFT JOIN film_list_items i ON i.list_id = l.id
			 WHERE l.username IN (${ph}) GROUP BY 1`,
			...users,
		),
		/* 11 */ q(`SELECT username u, COUNT(*) n FROM recommendations WHERE username IN (${ph}) GROUP BY 1`, ...users),
		/* 12 */ q(
			`SELECT r.username u, COUNT(*) n FROM night_rsvps r JOIN movie_nights m ON m.id = r.night_id
			 WHERE r.status = 'yes' AND m.date <= ? AND r.username IN (${ph}) GROUP BY 1`,
			today,
			...users,
		),
		/* 13 */ q(
			`SELECT w.username u, COUNT(*) n FROM movie_nights m JOIN wishes w ON w.id = m.winner_wish_id WHERE w.username IN (${ph}) GROUP BY 1`,
			...users,
		),
		/* 14 */ q(
			// Spilletid, sjanger og regissør for hver sett film: biblioteket først, så film_info (som i listene, punkt 180)
			`SELECT s.username u, s.tmdb_id, s.media_type, s.title, s.poster_path, s.year,
			   COALESCE((SELECT MAX(l.runtime) FROM library l WHERE l.tmdb_id = s.tmdb_id AND l.media_type = s.media_type AND l.runtime > 0), NULLIF(fi.runtime, 0)) rt,
			   COALESCE((SELECT MAX(l.genres) FROM library l WHERE l.tmdb_id = s.tmdb_id AND l.media_type = s.media_type AND l.genres <> ''), NULLIF(fi.genres, '')) g,
			   COALESCE((SELECT MAX(l.director) FROM library l WHERE l.tmdb_id = s.tmdb_id AND l.media_type = s.media_type AND l.director <> ''), NULLIF(fi.director, '')) dir,
			   NULLIF(fi.countries, '') c, NULLIF(fi.language, '') lang, fi.vote, fi.votes,
			   (SELECT r.rating FROM ratings r WHERE r.username = s.username AND r.tmdb_id = s.tmdb_id AND r.media_type = s.media_type) my,
			   substr(s.seen_at, 1, 10) sd,
			   (SELECT MIN(COALESCE(v.seen_on, substr(v.created_at, 1, 10))) FROM viewings v WHERE v.username = s.username AND v.tmdb_id = s.tmdb_id AND v.media_type = s.media_type) first,
			   EXISTS (SELECT 1 FROM viewings v WHERE v.username = s.username AND v.tmdb_id = s.tmdb_id AND v.media_type = s.media_type) hv
			 FROM seen_films s LEFT JOIN film_info fi ON fi.media_type = s.media_type AND fi.tmdb_id = s.tmdb_id
			 WHERE s.username IN (${ph})`,
			...users,
		),
	])
	res.push(
		await q(`SELECT username u, year, films, hours FROM stat_goals WHERE year = ? AND username IN (${ph})`, goalYear, ...users)
			.all()
			.catch(() => ({ results: [] }) as any), // /* 15 */ tåler at tabellen mangler
	)
	const rows = (i: number) => (res[i].results ?? []) as any[]
	const byUser = (i: number) => {
		const m = new Map<string, any[]>()
		for (const r of rows(i)) m.set(r.u, [...(m.get(r.u) ?? []), r])
		return m
	}
	const one = (i: number) => new Map(rows(i).map((r) => [r.u, r]))

	const seenTotal = one(0)
	const views = byUser(1) as Map<string, Viewing[]>
	const decades = byUser(2)
	const dist = byUser(3)
	const tops = byUser(4)
	const lib = one(7)
	const libAdded = byUser(8)
	const wl = one(9)
	const lists = one(10)
	const recs = one(11)
	const attended = one(12)
	const wins = one(13)
	const info = byUser(14) as Map<string, SeenInfo[]>
	const goals = one(15)

	const out: UserStats[] = users.map((name) => {
		const all = views.get(name) ?? []
		const inPeriod = period ? all.filter((v) => v.d >= period.from && v.d <= period.to) : all
		// Gjensyn: visninger av en film man har en tidligere visning av (sortert på dato)
		const films = new Map((info.get(name) ?? []).map((f) => [`${f.media_type}:${f.tmdb_id}`, f]))
		const rtOf = (key: string) => films.get(key)?.rt ?? 0
		const seenBefore = new Set<string>()
		let rewatches = 0
		let rewatchMinutes = 0
		for (const v of all) {
			const key = `${v.media_type}:${v.tmdb_id}`
			if (seenBefore.has(key) && (!period || (v.d >= period.from && v.d <= period.to))) (rewatches++, (rewatchMinutes += rtOf(key)))
			seenBefore.add(key)
		}
		// Filmer som bare er krysset av som sett, i perioden (punkt 197). Dager med mer enn BULK avkrysninger hoppes over.
		const perDay = new Map<string, number>()
		for (const f of films.values()) perDay.set(f.sd, (perDay.get(f.sd) ?? 0) + 1)
		const markedAll = period ? [...films.values()].filter((f) => !f.hv && f.sd >= period.from && f.sd <= period.to) : []
		const marks = markedAll.filter((f) => (perDay.get(f.sd) ?? 0) <= BULK)
		// Grunnlaget for spilletid, sjanger og regissør: alle sette filmer, eller filmene med visning eller avkrysning i perioden
		const viewedKeys = new Set(inPeriod.map((v) => `${v.media_type}:${v.tmdb_id}`))
		const base = period
			? [...[...viewedKeys].map((k) => films.get(k)).filter((f): f is SeenInfo => !!f), ...marks]
			: [...films.values()]
		const timed = base.filter((f) => (f.rt ?? 0) > 0)
		const buckets = [0, 0, 0, 0]
		for (const f of timed) buckets[f.rt! < 90 ? 0 : f.rt! < 120 ? 1 : f.rt! < 150 ? 2 : 3]++
		const movies = timed.filter((f) => f.media_type === 'movie').sort((a, b) => b.rt! - a.rt!)
		const ref = (f: SeenInfo | undefined): FilmRef | null =>
			f ? { tmdb_id: f.tmdb_id, media_type: f.media_type, title: f.title, poster_path: f.poster_path, runtime: f.rt! } : null
		const minutes = period
			? inPeriod.reduce((sum, v) => sum + rtOf(`${v.media_type}:${v.tmdb_id}`), 0) + marks.reduce((sum, f) => sum + (f.rt ?? 0), 0)
			: timed.reduce((sum, f) => sum + f.rt!, 0) + rewatchMinutes
		const genreCounts: Record<string, number> = {}
		let genreKnown = 0
		const dirCounts = new Map<string, number>()
		for (const f of base) {
			const gs = groupLabels(f.g) // felles sjangre (punkt 327)
			if (gs.length) genreKnown++
			for (const g of gs) genreCounts[g] = (genreCounts[g] ?? 0) + 1
			for (const d of splitNames(f.dir)) dirCounts.set(d, (dirCounts.get(d) ?? 0) + 1)
		}
		const directors = [...dirCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([n, c]) => ({ name: n, n: c }))
		// Land, språk og TMDB (trinn 3)
		const countries: Record<string, number> = {}
		const languages: Record<string, number> = {}
		let landKnown = 0, langKnown = 0, voteSum = 0, voteN = 0
		const fame = [0, 0, 0, 0]
		const rated: TmdbRef[] = []
		for (const f of base) {
			const cs = splitNames(f.c)
			if (cs.length) landKnown++
			for (const x of cs) countries[x] = (countries[x] ?? 0) + 1
			if (f.lang) (langKnown++, (languages[sprakKode(f.lang)] = (languages[sprakKode(f.lang)] ?? 0) + 1))
			if (f.vote != null && f.votes) {
				voteSum += f.vote
				voteN++
				fame[f.votes < 100 ? 0 : f.votes < 1000 ? 1 : f.votes < 10000 ? 2 : 3]++
				if (f.my != null && f.votes >= MIN_VOTES)
					rated.push({ tmdb_id: f.tmdb_id, media_type: f.media_type, title: f.title, poster_path: f.poster_path, mine: f.my, vote: f.vote, votes: f.votes })
			}
		}
		const gap = (r: TmdbRef) => r.mine - r.vote
		const byGap = [...rated].sort((a, b) => gap(b) - gap(a) || b.votes - a.votes)
		const tmdbStats = {
			known: voteN,
			avg: voteN ? round1(voteSum / voteN) : null,
			fame,
			rated: rated.length,
			mine: rated.length ? round1(rated.reduce((a, r) => a + r.mine, 0) / rated.length) : null,
			theirs: rated.length ? round1(rated.reduce((a, r) => a + r.vote, 0) / rated.length) : null,
			above: byGap.filter((r) => gap(r) > 0).slice(0, 5),
			below: byGap.filter((r) => gap(r) < 0).reverse().slice(0, 5),
			gems: rated.filter((r) => r.votes < 1000 && r.mine >= 8).sort((a, b) => b.mine - a.mine || a.votes - b.votes).slice(0, 5),
		}
		const days: Record<string, number> = {}
		const months: Record<string, number> = {}
		const how: Record<string, number> = {}
		const weekday = [0, 0, 0, 0, 0, 0, 0]
		const filmYears = new Map<string, number | null>()
		let ageSum = 0, ageN = 0
		for (const v of inPeriod) {
			if (!DATE_RE.test(v.d)) continue
			days[v.d] = (days[v.d] ?? 0) + 1
			months[v.d.slice(0, 7)] = (months[v.d.slice(0, 7)] ?? 0) + 1
			if (v.how) how[v.how] = (how[v.how] ?? 0) + 1
			weekday[(new Date(v.d + 'T00:00:00Z').getUTCDay() + 6) % 7]++
			const fy = yearOf(v.year)
			filmYears.set(`${v.media_type}:${v.tmdb_id}`, fy)
			const vy = Number(v.d.slice(0, 4))
			if (fy && vy >= fy) (ageSum += vy - fy), ageN++
		}
		for (const f of marks) filmYears.set(`${f.media_type}:${f.tmdb_id}`, yearOf(f.year))
		// Rekker: flest dager på rad i perioden, og rekken som pågår nå (fram til i dag eller i går)
		const sorted = Object.keys(days).sort()
		let best = 0, run = 0
		sorted.forEach((d, i) => {
			run = i && inDays(sorted[i - 1], d) === 1 ? run + 1 : 1
			best = Math.max(best, run)
		})
		const allDays = [...new Set(all.map((v) => v.d).filter((d) => DATE_RE.test(d)))].sort()
		let now = 0
		const last = allDays[allDays.length - 1]
		if (last && inDays(last, today) <= 1) {
			now = 1
			for (let i = allDays.length - 1; i > 0 && inDays(allDays[i - 1], allDays[i]) === 1; i--) now++
		}
		// Tiår: alle år fra «Sett», ellers filmene med visning i perioden
		const dec: Record<string, number> = {}
		if (period) {
			for (const y of filmYears.values()) if (y) dec[String(Math.floor(y / 10) * 10)] = (dec[String(Math.floor(y / 10) * 10)] ?? 0) + 1
		} else for (const r of decades.get(name) ?? []) dec[String(r.dec)] = r.n
		const d10 = Array(10).fill(0)
		let rc = 0, rs = 0
		for (const r of dist.get(name) ?? []) {
			const k = Math.min(10, Math.max(1, Number(r.k)))
			d10[k - 1] += r.n
			rc += r.n
			rs += r.s
		}
		const l = lib.get(name)
		const w = wl.get(name)
		return {
			name,
			seen_total: seenTotal.get(name)?.n ?? 0,
			films: period ? viewedKeys.size + marks.length : seenTotal.get(name)?.n ?? 0,
			viewings: inPeriod.length,
			rewatches,
			days_with_film: sorted.length,
			streak_best: best,
			streak_now: now,
			days,
			weekday,
			months,
			how,
			decades: dec,
			age_avg: ageN ? round1(ageSum / ageN) : null,
			ratings: { count: rc, avg: rc ? round1(rs / rc) : null, dist: d10 },
			top: (tops.get(name) ?? []).map((r) => ({ tmdb_id: r.tmdb_id, media_type: r.media_type, title: r.title, poster_path: r.poster_path, rating: r.rating })),
			library: {
				count: l?.n ?? 0,
				seen: l?.seen ?? 0,
				minutes: l?.mins ?? 0,
				with_runtime: l?.with_rt ?? 0,
				formats: (l ? { '4K UHD': l.f4k, 'Blu-ray': l.fbd, DVD: l.fdvd, Digital: l.fdig } : {}) as Record<string, number>,
				added: Object.fromEntries((libAdded.get(name) ?? []).filter((r) => /^\d{4}$/.test(r.y)).map((r) => [r.y, r.n])),
			},
			watchlist: { count: w?.n ?? 0, oldest: w ? { tmdb_id: w.tmdb_id, media_type: w.media_type, title: w.title, added_at: w.added_at } : null },
			lists: { lists: lists.get(name)?.lists ?? 0, items: lists.get(name)?.items ?? 0 },
			recommendations: recs.get(name)?.n ?? 0,
			nights: { attended: attended.get(name)?.n ?? 0, wins: wins.get(name)?.n ?? 0 },
			time: { minutes, films: base.length, known: timed.length, avg: timed.length ? Math.round(timed.reduce((a, f) => a + f.rt!, 0) / timed.length) : null, buckets, longest: ref(movies[0]), shortest: ref(movies[movies.length - 1]) },
			genres: { known: genreKnown, counts: genreCounts },
			directors,
			goal: goals.get(name) ? { year: goalYear, films: goals.get(name).films ?? null, hours: goals.get(name).hours ?? null } : { year: goalYear, films: null, hours: null },
			milestones: milestonesOf(info.get(name) ?? []),
			marked: marks.length,
			bulk_skipped: markedAll.length - marks.length,
			world: { known: landKnown, countries, languages, lang_known: langKnown },
			tmdb: tmdbStats,
		}
	})

	const pairs = rows(5).map((r) => ({ a: r.a, b: r.b, common: r.n, mad: r.mad == null ? null : Math.round(r.mad * 100) / 100 }))
	const disagreements = rows(6).map((r) => ({
		tmdb_id: r.tmdb_id,
		media_type: r.media_type,
		title: r.title,
		poster_path: r.poster_path,
		spread: r.spread,
		ratings: Object.fromEntries(
			String(r.rs)
				.split(SEP + SEP)
				.map((p) => p.split(SEP))
				.map(([u, v]) => [u, Number(v)]),
		),
	}))
	return { period, users: out, pairs, disagreements }
}

// ---------- Oppdag (trinn 4b, punkt 201) ----------
// Klassikere du ikke har sett: hvor mange av filmene i en liste i appen (f.eks. IMDb Top 250 eller Sight and Sound, importert
// fra Letterboxd som vanlig liste) hver valgt person har sett, og de første usette i listens rekkefølge.
export type ListProgress = {
	lists: { id: number; title: string; username: string; count: number }[] // lister med minst 10 filmer, størst først
	list: { id: number; title: string; username: string; count: number } | null
	users: { name: string; seen: number }[]
	unseen: { tmdb_id: number; media_type: string; title: string; year: string | null; poster_path: string | null; place: number; seen_by: string[]; missing: string[] }[]
}
export async function listProgress(db: D1Database, users: string[], listId: number | null): Promise<ListProgress> {
	const { results: lists } = await db
		.prepare(
			`SELECT l.id, l.title, l.username, (SELECT COUNT(*) FROM film_list_items i WHERE i.list_id = l.id) count FROM film_lists l
			 WHERE (SELECT COUNT(*) FROM film_list_items i WHERE i.list_id = l.id) >= 10 ORDER BY count DESC, l.id LIMIT 2000`,
		)
		.all<{ id: number; title: string; username: string; count: number }>()
	const list = lists.find((l) => l.id === listId) ?? lists[0] ?? null
	if (!list || !users.length) return { lists, list, users: users.map((name) => ({ name, seen: 0 })), unseen: [] }
	const ph = users.map(() => '?').join(',')
	const { results: items } = await db
		.prepare(
			`SELECT i.tmdb_id, i.media_type, i.title, i.year, i.poster_path,
			   (SELECT group_concat(s.username, '|') FROM seen_films s WHERE s.tmdb_id = i.tmdb_id AND s.media_type = i.media_type AND s.username IN (${ph})) seen
			 FROM film_list_items i WHERE i.list_id = ? ORDER BY i.position, i.id`,
		)
		.bind(...users, list.id)
		.all<{ tmdb_id: number; media_type: string; title: string; year: string | null; poster_path: string | null; seen: string | null }>()
	const rows = items.map((r, i) => ({ ...r, place: i + 1, seen_by: r.seen ? String(r.seen).split('|') : [] }))
	return {
		lists,
		list,
		users: users.map((name) => ({ name, seen: rows.filter((r) => r.seen_by.includes(name)).length })),
		// Usette for minst én av de valgte, i listens rekkefølge (høyst 30)
		unseen: rows
			.filter((r) => r.seen_by.length < users.length)
			.slice(0, 30)
			.map(({ seen, ...r }) => ({ ...r, missing: users.filter((u) => !r.seen_by.includes(u)) })),
	}
}

// Vil se på strømming: filmene på Vil se for de valgte, med strømmetjenestene de er inkludert i (abonnement) i Norge.
// `lookup` henter tjenestene for én film (TMDB/JustWatch, hurtigbufret et døgn). Høyst MAX_STREAM filmer, 8 oppslag om gangen.
const MAX_STREAM = 400
export async function watchlistStreaming(
	db: D1Database,
	users: string[],
	lookup: (kind: 'movie' | 'tv', id: number) => Promise<{ id: number; name: string; logo_path: string | null }[] | null>,
) {
	if (!users.length) return { checked: 0, failed: 0, total: 0, services: [] as any[] }
	const ph = users.map(() => '?').join(',')
	const { results } = await db
		.prepare(
			`SELECT tmdb_id, media_type, MAX(title) title, MAX(year) year, MAX(poster_path) poster_path, group_concat(username, '|') who
			 FROM watchlist WHERE username IN (${ph}) GROUP BY tmdb_id, media_type ORDER BY MIN(added_at) DESC`,
		)
		.bind(...users)
		.all<{ tmdb_id: number; media_type: string; title: string; year: string | null; poster_path: string | null; who: string }>()
	const films = results.slice(0, MAX_STREAM)
	const found: ({ id: number; name: string; logo_path: string | null }[] | null)[] = new Array(films.length)
	let next = 0
	await Promise.all(
		Array.from({ length: 8 }, async () => {
			while (next < films.length) {
				const i = next++
				const f = films[i]
				found[i] = await lookup(f.media_type === 'tv' ? 'tv' : 'movie', f.tmdb_id).catch(() => null)
			}
		}),
	)
	const services = new Map<number, { id: number; name: string; logo_path: string | null; films: any[]; by: Record<string, number> }>()
	films.forEach((f, i) => {
		for (const p of found[i] ?? []) {
			const s = services.get(p.id) ?? { ...p, films: [], by: {} }
			const who = String(f.who).split('|')
			s.films.push({ tmdb_id: f.tmdb_id, media_type: f.media_type, title: f.title, year: f.year, poster_path: f.poster_path, who })
			for (const u of who) s.by[u] = (s.by[u] ?? 0) + 1
			services.set(p.id, s)
		}
	})
	return {
		total: results.length,
		checked: films.length,
		failed: found.filter((x) => x === null).length,
		services: [...services.values()].sort((a, b) => b.films.length - a.films.length || a.name.localeCompare(b.name)),
	}
}
