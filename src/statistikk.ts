// Statistikk-dashboardet (punkt 187, skisse D valgt av eieren 2026-12-12).
// GET /api/stats?users=Hallgeir,Roy&from=2026-01-01&to=2026-12-31 gir tall for hver valgt person, regnet ut her i
// Workeren med noen få spørringer mot D1. Uten from/to gjelder tallene alle år.
//
// Trinn 1 bruker bare data appen har i dag: «Sett» (seen_films), visninger med dato (viewings), karakterer (ratings),
// biblioteket (library), Vil se (watchlist), lister, anbefalinger og filmkveld. Spilletid og sjanger for sette filmer,
// land, språk, TMDB-snitt, mål og topplister kommer i egne trinn (se ARBEIDSLOGG 187).
//
// Periode: en visning hører til perioden etter datoen den ble sett (seen_on, ellers datoen den ble registrert).
// Filmer som bare er krysset av som sett (uten visning) har ingen dato, og telles bare under «Alle år».

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_USERS = 8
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
}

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

export async function statsFor(db: D1Database, users: string[], period: Period, today: string): Promise<StatsResult> {
	if (!users.length) return { period, users: [], pairs: [], disagreements: [] }
	const ph = users.map(() => '?').join(',')
	// Karakterer i perioden: filmer med en visning i perioden
	const pRating = period
		? `AND EXISTS (SELECT 1 FROM viewings v WHERE v.username = r.username AND v.tmdb_id = r.tmdb_id AND v.media_type = r.media_type
		     AND COALESCE(v.seen_on, substr(v.created_at, 1, 10)) BETWEEN ? AND ?)`
		: ''
	const pArgs = period ? [period.from, period.to] : []
	const q = (sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args)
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
	])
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

	const out: UserStats[] = users.map((name) => {
		const all = views.get(name) ?? []
		const inPeriod = period ? all.filter((v) => v.d >= period.from && v.d <= period.to) : all
		// Gjensyn: visninger av en film man har en tidligere visning av (sortert på dato)
		const seenBefore = new Set<string>()
		let rewatches = 0
		for (const v of all) {
			const key = `${v.media_type}:${v.tmdb_id}`
			if (seenBefore.has(key) && (!period || (v.d >= period.from && v.d <= period.to))) rewatches++
			seenBefore.add(key)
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
			films: period ? new Set(inPeriod.map((v) => `${v.media_type}:${v.tmdb_id}`)).size : seenTotal.get(name)?.n ?? 0,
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
