import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import type { Context } from 'hono'
import { fillSearchKeys, LP_MATCH, myLib, searchKey, viewLib } from '../felles/bibliotek'
import { SPRAK_SQL, sprakKode } from '../felles/sprak'
import { getUsers } from '../felles/tilgang'
import { groupLabels, namesOf } from '../felles/sjangergrupper'

// Sjanger (punkt 180, felles sjangre i punkt 327): et av navnene i gruppen, hele navnet mellom skilletegnene
const genreWhere = (col: string, label: string) => ({ sql: `(${namesOf(label).map(() => `(' | ' || ${col} || ' | ') LIKE ?`).join(' OR ')})`, args: namesOf(label).map((n) => `% | ${n} | %`) })
import { asRole, IMDB_RE, plainQuery, searchTmdb } from '../felles/tmdb'
import type { Hit } from '../felles/tmdb'
import { ALLE_TAGGER, harTagg, taggerKolonne } from '../felles/alletagger'
import { sortTitleSql, titleLetterSql } from '../felles/tittelsortering'

const app = new Hono<{ Bindings: Bindings }>()

// «Jan 24, 2024» → «2024-01-24»; ISO-datoer brukes som de er
const ADDED_ISO = `CASE WHEN added_date LIKE '____-__-__%' THEN substr(added_date, 1, 10)
	ELSE substr(added_date, -4) || '-' || printf('%02d', (instr('JanFebMarAprMayJunJulAugSepOctNovDec', substr(added_date, 1, 3)) + 2) / 3) || '-' || printf('%02d', CAST(substr(added_date, 5, 2) AS INTEGER)) END`

const ADDED_KEY = `CASE WHEN added_date IS NULL OR added_date = '' THEN NULL ELSE ${ADDED_ISO} END`
// ? er et JSON-objekt {"i<id>": "ÅÅÅÅ-MM-DD"} for filmene uten dato, fra addedFill()
// En ny utgave av en film man har fra før (nytt format eller ny strekkode) teller som lagt til den dagen (punkt 484,
// eieren 2026-12-28: «De grønne slagtere» på Blu-ray kom ikke øverst fordi filmen lå der som fil fra 2024). Filmens egen dato beholdes.
const NEWEST_EDITION = `(SELECT MAX(substr(e.added_date, 1, 10)) FROM library_editions e WHERE e.library_id = library.id AND e.added_date LIKE '____-__-__%')`
const ADDED_EFF = `NULLIF(MAX(COALESCE(${ADDED_KEY}, json_extract(?, '$.i' || id), ''), COALESCE(${NEWEST_EDITION}, '')), '')`

// Datoen filmer uten «Lagt til» sorteres etter: den nyeste datoen blant filmene med lavere id i samme bibliotek
async function addedFill(db: D1Database, owner: string) {
	const { results } = await db
		.prepare(
			`SELECT id, eff FROM (SELECT id, added_date, MAX(${ADDED_KEY}) OVER (ORDER BY id ROWS UNBOUNDED PRECEDING) AS eff FROM library WHERE owner = ?)
			 WHERE (added_date IS NULL OR added_date = '') AND eff IS NOT NULL`,
		)
		.bind(owner)
		.all<{ id: number; eff: string }>()
	return JSON.stringify(Object.fromEntries(results.map((r) => [`i${r.id}`, r.eff])))
}

// Tittelen som vises (eieren 2026-12-28: A–Å fulgte CLZ-tittelen, mens Bibliotek viser TMDB-tittelen, så «Wings of Desire»
// sto under D for «Der Himmel über Berlin»). I Box set-filteret er det navnet på box setet som vises, så det sorteres på det.
const SHOWN = "COALESCE(NULLIF(tmdb_title, ''), title)"
// Sortert på ordet etter en ledende «The», «A» eller «An» (2026-12-28, src/felles/tittelsortering.ts)
const SORT_TITLE = `${sortTitleSql(SHOWN)} COLLATE NOCASE`
const BOX_NAME = '(SELECT e.edition FROM library_editions e WHERE e.library_id = library.id AND e.id IN (SELECT edition_id FROM edition_films) ORDER BY e.id LIMIT 1)'
// I Box set-filteret (box=1) sorteres og grupperes det på navnet på box setet i stedet for tittelen
const boxed = (c: Context<{ Bindings: Bindings }>, sql: string) => (c.req.query('box') === '1' ? sql.replaceAll(SHOWN, `COALESCE(${BOX_NAME}, ${SHOWN})`) : sql)

// Overskrifter i Bibliotek (forslag F-C, 2026-12-15): nøkkelen hver film grupperes etter. Samme regel som i klienten
// (groupKeyOf i public/js/bibliotek.js): første regissør, første label (utgiverne står som «A / B»), tiår, beste format.
const FIRST_DIR = "NULLIF(trim(CASE WHEN instr(director, '|') > 0 THEN substr(director, 1, instr(director, '|') - 1) ELSE director END), '')"
const FIRST_LABEL = "NULLIF(trim(CASE WHEN instr(distributor, ' / ') > 0 THEN substr(distributor, 1, instr(distributor, ' / ') - 1) ELSE distributor END), '')"
const BEST_FORMAT = "CASE WHEN formats LIKE '%4K UHD%' THEN 1 WHEN formats LIKE '%Blu-ray%' THEN 2 WHEN formats LIKE '%DVD%' THEN 3 WHEN formats LIKE '%Digital%' THEN 4 ELSE 5 END"
export const GROUP_KEYS: Record<string, string> = {
	// Bokstavene i Tittel A–Å og Å–A (eieren 2026-12-28: «de bør kunne foldes sammen slik som tiår»)
	title: titleLetterSql(SHOWN),
	title_desc: titleLetterSql(SHOWN),
	director: FIRST_DIR,
	label: FIRST_LABEL,
	decade: "CASE WHEN year > 0 THEN (year / 10) * 10 END",
	year_desc: "NULLIF(year, 0)",
	year_asc: "NULLIF(year, 0)",
	format: BEST_FORMAT,
}

export const LIB_SORTS: Record<string, string> = {
	title: `${SORT_TITLE}`,
	title_desc: `${SORT_TITLE} DESC`, // Tittel Å–A (2026-12-28)
	year_desc: `(year = 0), year DESC, ${SORT_TITLE}`,
	year_asc: `(year = 0), year ASC, ${SORT_TITLE}`,
	director: `(director_sort IS NULL OR director_sort = ''), director_sort COLLATE NOCASE, year, ${SORT_TITLE}`,
	// «Lagt til» (CLZ-ideene 2026-12-15): datoene står både som «2024-06-10» og «Jan 24, 2024» (CLZ), så de gjøres om til ÅÅÅÅ-MM-DD
	// Uten dato (f.eks. hele Odd Haralds bibliotek, 2026-12-24) eller samme dato: rekkefølgen filmene kom inn i (id), så nyest og eldst ikke blir like
	// Filmer uten dato (2026-12-28) får datoen til den nyeste filmen med lavere id (se addedFill), så en film lagt inn i appen
	// står over CLZ-filmene fra før; har ingen film dato (Odd Harald), står de sist i rekkefølgen de kom inn. Lik dato: id.
	added_desc: `COALESCE(${ADDED_EFF}, '') DESC, id DESC`,
	added_asc: `COALESCE(${ADDED_EFF}, '9999') ASC, id ASC`,
	runtime_desc: `(runtime IS NULL OR runtime = 0), runtime DESC, ${SORT_TITLE}`,
	label: `(${FIRST_LABEL} IS NULL), ${FIRST_LABEL} COLLATE NOCASE, ${SORT_TITLE}`,
	decade: `(year = 0), year ASC, ${SORT_TITLE}`,
	format: `${BEST_FORMAT}, ${SORT_TITLE}`,
}

// Hvor-delen av bibliotekspørringen. folders = true (mappene etter format) tar ikke med format, box set, TV og «Å sjekke»,
// så hver mappe kan telles med de andre filtrene (søk, tiår, sjanger, karakter, person …).
async function libQuery(c: Context<{ Bindings: Bindings }>, folders = false) {
	const q = plainQuery(c.req.query('q') ?? '') // ’ fra mobiltastaturet som ' (punkt 242)
	const format = (c.req.query('format') ?? '').trim()
	const director = (c.req.query('director') ?? '').trim()
	const decade = Math.trunc(Number(c.req.query('decade'))) || 0
	const tmdbId = Number(c.req.query('tmdb_id')) || 0
	// ids: kommaliste med TMDB-id-er (filmer), f.eks. filmene til en skuespiller fra personsiden. json_each gir én bundet verdi.
	const ids = (c.req.query('ids') ?? '').split(',').map((x) => Math.trunc(Number(x))).filter((x) => x > 0).slice(0, 500)
	const unmatched = c.req.query('unmatched') === '1'
	let orderBy = LIB_SORTS[c.req.query('sort') ?? ''] ?? LIB_SORTS.title
	if (!folders) orderBy = boxed(c, orderBy)
	const orderArgs: string[] = []
	const limit = Math.min(Math.max(Number(c.req.query('limit')) || 60, 1), 200)
	const offset = Math.max(Number(c.req.query('offset')) || 0, 0)

	// Filmvinduet (tmdb_id + all=1): radene fra alle bibliotekene, så merket kan vise hvem som har filmen
	const allLibs = c.req.query('all') === '1' && tmdbId > 0
	const where: string[] = allLibs ? [] : ['owner = ?']
	const args: (string | number)[] = allLibs ? [] : [await viewLib(c)]
	if (q) {
		const imdb = q.match(IMDB_RE)
		if (imdb) {
			// IMDb-kode: finn TMDB-id(er) og se om de finnes i biblioteket
			let hits: Hit[] = []
			try {
				hits = await searchTmdb(c, imdb[0], 'multi')
			} catch {}
			if (!hits.length) where.push('0')
			else (where.push('(' + hits.map(() => '(tmdb_id = ? AND media_type = ?)').join(' OR ') + ')'), hits.forEach((h) => args.push(h.id, h.media_type)))
		} else {
			// Tittel, regissør, eller en person i medvirkende (skuespiller, foto, manus) fra `library_people`. I tillegg søkenøklene:
			// hvert ord i søket (uten aksenter og tegn) må finnes i tittel/regissør, eller i navnet til én og samme person.
			await fillSearchKeys(c.env.DB, 200, 500).catch(() => 0) // nye og endrede rader; resten fylles av «Hent medvirkende»
			const raw = [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 6)
			const words = [...new Set(raw.map(searchKey).filter(Boolean))]
			// Flere ord (2026-12-28: «la elva» traff «El vampiro negro / The Black Vampire», fordi søkenøkkelen er uten mellomrom
			// og «elva» står i «elvampiro» og «la» i «black»): enten står ordene etter hverandre i nøkkelen («de toth»), eller hvert
			// ord står først i et ord i tittel, regissør eller originaltittel (eller i navnet til én person). Ett ord: som før, hvor
			// som helst i nøkkelen, så «koreeda», «detoth» og titler skrevet uten mellomrom fortsatt gir treff.
			const multi = words.length > 1
			const keyArgs: string[] = []
			const keyCond = (keyCol: string, text: string) => {
				if (!multi) {
					keyArgs.push(...words.map((w) => `%${w}%`))
					return words.map(() => `${keyCol} LIKE ?`).join(' AND ')
				}
				const ws = `(' ' || lower(replace(replace(replace(replace(${text}, '-', ' '), ':', ' '), '|', ' '), '(', ' ')))`
				keyArgs.push(`%${words.join('')}%`)
				const starts = raw.map((r) => {
					const k = searchKey(r)
					keyArgs.push(`% ${r}%`, `% ${k || r}%`)
					return `(${ws} LIKE ? OR ${ws} LIKE ?)`
				})
				return `${keyCol} LIKE ? OR (${starts.join(' AND ')})`
			}
			const libText = "COALESCE(title, '') || ' ' || COALESCE(tmdb_title, '') || ' ' || COALESCE(director, '') || ' ' || COALESCE(original_title, '')"
			const libKeyCond = words.length ? keyCond('search_key', libText) : ''
			const libKeyArgs = keyArgs.splice(0)
			const pKeyCond = words.length ? keyCond('p.name_key', "COALESCE(p.name, '')") : ''
			const pKeyArgs = keyArgs.splice(0)
			// Medvirkende sjekkes i ett EXISTS (navn eller søkenøkkel), så hver film leser sine medvirkende bare én gang.
			// Lasttesten 2026-12-11: to EXISTS og egen telling ga ca. 500 000 leste D1-rader per søk (gratisplanen: 5 mill. per døgn).
			where.push(
				`(title LIKE ? OR tmdb_title LIKE ? OR director LIKE ? OR original_title LIKE ?` +
					(words.length ? ` OR (${libKeyCond})` : '') +
					` OR EXISTS (SELECT 1 FROM library_people p WHERE ${LP_MATCH} AND (p.name LIKE ?` +
					(words.length ? ` OR (${pKeyCond})` : '') +
					')))',
			)
			args.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, ...libKeyArgs, `%${q}%`, ...pKeyArgs)
		}
		// Treff i tittelen først, så regissør, så treff via medvirkende; valgt sortering innenfor hver gruppe (eieren 2026-12-15:
		// «mulholland» ga Bad Boys og Crimes of the Future, med skuespilleren Declan Mulholland, før Mulholland Drive)
		if (!imdb) {
			orderBy = `CASE WHEN title LIKE ? OR tmdb_title LIKE ? THEN 0 WHEN director LIKE ? THEN 1 ELSE 2 END, ${orderBy}`
			orderArgs.push(`%${q}%`, `%${q}%`, `%${q}%`)
		}
	}
	if (KIND_SQL[c.req.query('kind') ?? '']) where.push(KIND_SQL[c.req.query('kind') ?? ''])
	// Flere formater med komma (avkrysning, 2026-12-15): «4K UHD,Blu-ray» gir filmer med minst ett av dem
	const fmts = format.split(',').map((f) => f.trim()).filter(Boolean).slice(0, 6)
	if (fmts.length && !folders) (where.push('(' + fmts.map(() => 'formats LIKE ?').join(' OR ') + ')'), args.push(...fmts.map((f) => `%${f}%`)))
	if (director) {
		// Også uten aksenter, så «Shōhei Imamura» finner «Shohei Imamura» fra CLZ
		const plain = director.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
		where.push('(director LIKE ? OR director LIKE ?)')
		args.push(`%${director}%`, `%${plain}%`)
	}
	if (decade > 0) (where.push('(year >= ? AND year < ?)'), args.push(decade, decade + 10))
	// Sjanger (punkt 180): hele navnet mellom skilletegnene, så «Drama» ikke treffer «Historical Drama»
	const genre = (c.req.query('genre') ?? '').trim()
	if (genre) {
		const g = genreWhere('genres', genre)
		where.push(g.sql)
		args.push(...g.args)
	}
	// Tagg (punkt 254): filmer med taggen i film_tags eller labelen (punkt 441)
	const tag = (c.req.query('tag') ?? '').trim()
	if (tag) (where.push(harTagg('library.media_type', 'library.tmdb_id')), args.push(tag))
	// Originalspråk (punkt 219): ISO 639-1 fra film_info («Hent filminfo»)
	const lang = (c.req.query('lang') ?? '').trim()
	if (/^[a-z]{2,3}$/.test(lang))
		(where.push(`EXISTS (SELECT 1 FROM film_info fi WHERE fi.media_type = library.media_type AND fi.tmdb_id = library.tmdb_id AND ${SPRAK_SQL('fi.language')} = ?)`), args.push(sprakKode(lang)))
	// Karakter (punkt 180): snittet vårt i [lo, hi), eller «none» for filmer uten karakter
	const rating = (c.req.query('rating') ?? '').trim()
	const avgSql = '(SELECT ROUND(AVG(r.rating), 1) FROM ratings r WHERE r.tmdb_id = library.tmdb_id AND r.media_type = library.media_type)'
	const rr = rating.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/)
	if (rating === 'none') where.push(`${avgSql} IS NULL`)
	else if (rr) (where.push(`${avgSql} >= ? AND ${avgSql} < ?`), args.push(Number(rr[1]), Number(rr[2])))
	if (tmdbId) (where.push('tmdb_id = ?'), args.push(tmdbId))
	// Personfilter fra personsiden: filmene med personen i rollen (library_people), og/eller TMDB-id-ene fra personsiden (ids)
	const personId = Math.trunc(Number(c.req.query('person'))) || 0
	const personRole = c.req.query('role') && c.req.query('role') !== 'all' ? asRole(c.req.query('role')) : null
	if (personId || c.req.query('ids') !== undefined) {
		const parts: string[] = []
		if (personId)
			(parts.push(`EXISTS (SELECT 1 FROM library_people p WHERE ${LP_MATCH} AND p.person_id = ?${personRole ? ' AND p.role = ?' : ''})`),
			args.push(personId),
			personRole && args.push(personRole))
		if (c.req.query('ids') !== undefined) (parts.push("(media_type = 'movie' AND tmdb_id IN (SELECT value FROM json_each(?)))"), args.push(JSON.stringify(ids)))
		// Regissør etter navn for filmer uten regi fra TMDB (uten treff, eller tomme TMDB-oppføringer som Small Axe-filmene).
		// Sendes bare når personen har regi blant bidragene, så en skuespiller med samme navn ikke får dem.
		const dirName = (c.req.query('dirname') ?? '').trim()
		if (dirName.length >= 3) {
			const plain = dirName.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
			parts.push(
				`((director LIKE ? OR director LIKE ?) AND NOT EXISTS (SELECT 1 FROM library_people p WHERE ${LP_MATCH} AND p.role = 'director'))`,
			)
			args.push(`%${dirName}%`, `%${plain}%`)
		}
		where.push('(' + parts.join(' OR ') + ')')
	}
	const mediaType = c.req.query('media_type')
	if (!folders && (mediaType === 'movie' || mediaType === 'tv')) (where.push('media_type = ?'), args.push(mediaType))
	if (unmatched) where.push('tmdb_id IS NULL AND episode IS NULL AND collection = 0')
	// Søk-fanen: filmer som ikke finnes som film hos TMDB (uten treff eller koblet til en episode), så de også kan søkes opp der
	if (c.req.query('notmdb') === '1') where.push('tmdb_id IS NULL AND collection = 0')
	// Box set (punkt 357 og 361): én rad per box set: rader som selv er en samling fra CLZ, og filmen et box set i Utgaver
	// står under (library_editions med rader i edition_films), ikke alle filmene i det
	if (!folders && c.req.query('box') === '1')
		where.push('(collection = 1 OR id IN (SELECT library_id FROM library_editions WHERE id IN (SELECT edition_id FROM edition_films)))')
	if (!folders && c.req.query('review') === '1') where.push("((tmdb_id IS NULL AND episode IS NULL AND collection = 0) OR match = 'fuzzy')")
	// Én overskrift (punkt 430): filmene under én overskrift, så Bibliotek kan hente dem først når en sammenfoldet overskrift
	// åpnes. group_by er nøkkelen fra GROUP_KEYS, group verdien fra /api/library/groups; group_null=1 er «Ukjent …»/«Uten label».
	const groupExpr = GROUP_KEYS[c.req.query('group_by') ?? ''] && boxed(c, GROUP_KEYS[c.req.query('group_by') ?? ''])
	if (groupExpr && c.req.query('group_null') === '1') where.push(`(${groupExpr}) IS NULL`)
	else if (groupExpr && c.req.query('group') !== undefined) (where.push(`CAST(${groupExpr} AS TEXT) = ?`), args.push(String(c.req.query('group'))))
	const w = where.length ? 'WHERE ' + where.join(' AND ') : ''
	// «Lagt til»: siste ? i orderBy (søket over legger sin CASE foran, så argumentene står i riktig rekkefølge)
	const sort = c.req.query('sort') ?? ''
	if (sort === 'added_desc' || sort === 'added_asc') orderArgs.push(allLibs ? '{}' : await addedFill(c.env.DB, String(args[0])))
	return { w, args, orderBy, orderArgs, limit, offset }
}

app.get('/api/library', async (c) => {
	const { w, args, orderBy, orderArgs, limit, offset } = await libQuery(c)

	// Antallet telles bare for første side, og ikke når klienten ber om å slippe (count=0). Tellingen leser like mange rader som
	// selve søket, så «Vis flere» og hurtigsøkene i Søk og Lister sparer halvparten. total = null betyr «uendret».
	const wantCount = offset === 0 && c.req.query('count') !== '0'
	// Utlån (punkt 420): bare eieren ser hvem en film er lånt ut til, så kolonnen fylles bare i ditt eget bibliotek
	const me = await myLib(c)
	const loanOwner = me && args[0] === me && c.req.query('all') !== '1' ? me : ''
	const [rows, count] = await Promise.all([
		c.env.DB.prepare(
			`SELECT id, owner, title, year, director, genres, formats, runtime, added_date, tmdb_id, tmdb_title, poster_path, media_type, collection, match, episode, manual,
		        (SELECT l.borrower FROM loans l WHERE l.library_id = library.id AND l.returned_on IS NULL AND l.owner = ? LIMIT 1) AS loan_to,${
				c.req.query('box') === '1'
					? ` (SELECT e.edition FROM library_editions e WHERE e.library_id = library.id AND e.id IN (SELECT edition_id FROM edition_films) ORDER BY e.id LIMIT 1) AS box_name,
		        (SELECT json_object('id', e.id, 'format', e.format, 'label', e.label, 'discs', e.discs) FROM library_editions e WHERE e.library_id = library.id AND e.id IN (SELECT edition_id FROM edition_films) ORDER BY e.id LIMIT 1) AS box_info,
		        (SELECT COUNT(DISTINCT f.library_id) FROM edition_films f WHERE f.edition_id = (SELECT e.id FROM library_editions e WHERE e.library_id = library.id AND e.id IN (SELECT edition_id FROM edition_films) ORDER BY e.id LIMIT 1)) AS box_n,`
					: ''
			}
		        (SELECT ROUND(AVG(r.rating), 1) FROM ratings r WHERE r.tmdb_id = library.tmdb_id AND r.media_type = library.media_type) AS avg_rating,
		        ${taggerKolonne('library.media_type', 'library.tmdb_id')} AS tags,
		        distributor,
		        (SELECT COUNT(*) FROM library_editions e WHERE e.library_id = library.id) AS n_editions,
		        (SELECT fi.language FROM film_info fi WHERE fi.media_type = library.media_type AND fi.tmdb_id = library.tmdb_id) AS language,
		        (SELECT fi.countries FROM film_info fi WHERE fi.media_type = library.media_type AND fi.tmdb_id = library.tmdb_id) AS countries
		 FROM library ${w} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
		)
			.bind(loanOwner, ...args, ...orderArgs, limit, offset)
			.all(),
		wantCount ? c.env.DB.prepare(`SELECT COUNT(*) AS n FROM library ${w}`).bind(...args).first<{ n: number }>() : Promise.resolve(null),
	])
	return c.json({ results: rows.results, total: wantCount ? (count?.n ?? 0) : null })
})

// Antall filmer per overskrift (?by=director|label|decade|year_desc|year_asc|format) med de samme filtrene som listen.
// key er null for «Ukjent regissør», «Uten label» og «Ukjent år». Høyst 5000 grupper. Overskriftene kommer i samme rekkefølge
// som i listen (sorteringen i ?sort=), så Bibliotek kan vise alle sammenfoldede overskrifter uten å hente filmene (punkt 430).
app.get('/api/library/groups', async (c) => {
	const expr = GROUP_KEYS[c.req.query('by') ?? ''] && boxed(c, GROUP_KEYS[c.req.query('by') ?? ''])
	if (!expr) return c.json({ error: 'Ukjent gruppering' }, 400)
	const { w, args, orderBy, orderArgs } = await libQuery(c)
	const { results } = await c.env.DB.prepare(
		`SELECT key, COUNT(*) AS n FROM (SELECT ${expr} AS key, ROW_NUMBER() OVER (ORDER BY ${orderBy}) AS rn FROM library ${w})
		 GROUP BY key ORDER BY MIN(rn) LIMIT 5000`,
	)
		.bind(...orderArgs, ...args)
		.all<{ key: string | number | null; n: number }>()
	return c.json({ groups: results })
})

// Mapper etter format med antall (som CLZ, 2026-12-15): «Alle», 4K UHD, Blu-ray, DVD, Fil og Box set med de andre filtrene.
// En kombipakke (4K UHD|Blu-ray) telles i begge mappene, så summen av mappene kan være større enn «Alle».
app.get('/api/library/folders', async (c) => {
	const { w, args } = await libQuery(c, true)
	const box = '(collection = 1 OR id IN (SELECT library_id FROM library_editions WHERE id IN (SELECT edition_id FROM edition_films)))'
	const r = await c.env.DB.prepare(
		`SELECT COUNT(*) AS n, SUM(formats LIKE '%4K UHD%') AS uhd, SUM(formats LIKE '%Blu-ray%') AS bd, SUM(formats LIKE '%DVD%') AS dvd,
		        SUM(formats LIKE '%Digital%') AS fil, SUM(${box}) AS box, SUM(media_type = 'tv') AS tv FROM library ${w}`,
	)
		.bind(...args)
		.first<Record<string, number | null>>()
	const n = (k: string) => Number(r?.[k] ?? 0)
	return c.json({
		all: n('n'),
		folders: [
			{ key: '4K UHD', n: n('uhd') },
			{ key: 'Blu-ray', n: n('bd') },
			{ key: 'DVD', n: n('dvd') },
			{ key: 'Digital', n: n('fil') },
			{ key: '__box', n: n('box') },
			{ key: '__tv', n: n('tv') },
		],
	})
})

// Tiår som finnes i biblioteket (til filterknapper)
// Fysisk bibliotek (plater) eller filsamling (Digital). En film kan være i begge.
export const KIND_SQL: Record<string, string> = {
	physical: `(formats LIKE '%Blu-ray%' OR formats LIKE '%4K UHD%' OR formats LIKE '%DVD%')`,
	files: `formats LIKE '%Digital%'`,
}

// Tiår, sjangre, regissører, originalspråk og tagger (med antall filmer) i valgt bibliotek og type, til nedtrekkene over listen (punkt 180).
// Sjangre og regissører telles per navn: «A | B» og «A|B» deles opp.
// Valgt sjanger, tagg og språk (?genre=, ?tag=, ?lang=) gjelder antallene i de andre menyene, så sjanger og tagg kan kombineres
// og tallene stemmer med det man får (punkt 281). Hver meny teller uten sitt eget valg.
app.get('/api/library/facets', async (c) => {
	const kind = KIND_SQL[c.req.query('kind') ?? ''] ?? '1'
	const owner = await viewLib(c)
	const genre = (c.req.query('genre') ?? '').trim()
	const tag = (c.req.query('tag') ?? '').trim()
	const lang = (c.req.query('lang') ?? '').trim()
	const sel = (skip: '' | 'genre' | 'tag' | 'lang') => {
		const where: string[] = []
		const args: string[] = []
		if (genre && skip !== 'genre') {
			const g = genreWhere('library.genres', genre)
			where.push(g.sql)
			args.push(...g.args)
		}
		if (tag && skip !== 'tag')
			(where.push(harTagg('library.media_type', 'library.tmdb_id')), args.push(tag))
		if (/^[a-z]{2,3}$/.test(lang) && skip !== 'lang')
			(where.push(`EXISTS (SELECT 1 FROM film_info fl WHERE fl.media_type = library.media_type AND fl.tmdb_id = library.tmdb_id AND ${SPRAK_SQL('fl.language')} = ?)`), args.push(sprakKode(lang)))
		return { sql: where.map((w) => ' AND ' + w).join(''), args }
	}
	const all = sel('')
	const forGenre = sel('genre')
	const forLang = sel('lang')
	const forTag = sel('tag')
	const [dec, rows, genreRows, langs, tags] = await Promise.all([
		c.env.DB.prepare(`SELECT (year / 10) * 10 AS decade, COUNT(*) AS n FROM library WHERE owner = ? AND year > 0 AND ${kind} GROUP BY decade ORDER BY decade`)
			.bind(owner)
			.all(),
		// Regissører: med alle valgene
		c.env.DB.prepare(`SELECT director, COUNT(*) AS n FROM library WHERE owner = ? AND ${kind}${all.sql} GROUP BY director`)
			.bind(owner, ...all.args)
			.all<{ director: string | null; n: number }>(),
		// Sjangre: med tagg og språk
		c.env.DB.prepare(`SELECT genres, COUNT(*) AS n FROM library WHERE owner = ? AND ${kind}${forGenre.sql} GROUP BY genres`)
			.bind(owner, ...forGenre.args)
			.all<{ genres: string | null; n: number }>(),
		// Originalspråk (punkt 219) fra film_info; filmer uten treff eller uten hentet filminfo telles ikke
		c.env.DB.prepare(
			`SELECT ${SPRAK_SQL('fi.language')} AS name, COUNT(*) AS n FROM library JOIN film_info fi ON fi.media_type = library.media_type AND fi.tmdb_id = library.tmdb_id
			 WHERE owner = ? AND ${kind} AND fi.language <> ''${forLang.sql} GROUP BY name ORDER BY n DESC, name`,
		)
			.bind(owner, ...forLang.args)
			.all<{ name: string; n: number }>(),
		// Tagger (punkt 254)
		c.env.DB.prepare(
			`SELECT t.tag AS name, COUNT(DISTINCT library.id) AS n FROM library JOIN ${ALLE_TAGGER} t ON t.media_type = library.media_type AND t.tmdb_id = library.tmdb_id
			 WHERE owner = ? AND ${kind}${forTag.sql} GROUP BY t.tag ORDER BY n DESC, name`,
		)
			.bind(owner, ...forTag.args)
			.all<{ name: string; n: number }>(),
	])
	const genres = new Map<string, number>()
	const directors = new Map<string, number>()
	for (const r of genreRows.results)
		for (const g of groupLabels(r.genres)) genres.set(g, (genres.get(g) ?? 0) + r.n) // felles sjangre (punkt 327)
	for (const r of rows.results)
		for (const d of new Set(String(r.director ?? '').split('|').map((x) => x.trim()).filter(Boolean))) directors.set(d, (directors.get(d) ?? 0) + r.n)
	const sorted = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nb')).map(([name, n]) => ({ name, n }))
	return c.json({ decades: dec.results, genres: sorted(genres), directors: sorted(directors), languages: langs.results, tags: tags.results })
})

// Last ned ditt eget bibliotek som CSV (punkt 165; hele databasen kan bare admin ta kopi av og gjenopprette).
// Semikolon som skilletegn og BOM først, så filen åpnes riktig i Excel med norske innstillinger.
app.get('/api/library/export', async (c) => {
	const owner = await myLib(c)
	if (!owner) return c.json({ error: 'Logg inn med navn og PIN' }, 403)
	const cols = ['title', 'year', 'formats', 'director', 'runtime', 'genres', 'media_type', 'tmdb_id', 'tmdb_title', 'episode', 'barcode', 'added_date', 'source_title'] as const
	const { results } = await c.env.DB.prepare(`SELECT ${cols.join(', ')} FROM library WHERE owner = ? ORDER BY ${sortTitleSql('title')} COLLATE NOCASE, year`).bind(owner).all<Record<string, unknown>>()
	const cell = (v: unknown) => {
		const t = v == null ? '' : String(v)
		return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
	}
	const csv = '\ufeff' + [cols.join(';'), ...results.map((r) => cols.map((k) => cell(r[k])).join(';'))].join('\r\n') + '\r\n'
	const day = new Date().toISOString().slice(0, 10)
	const file = `filmtip-bibliotek-${owner.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '-')}-${day}.csv`
	return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${file}"` } })
})

// Bibliotekene som finnes (eier og antall titler), til menyen øverst i Bibliotek
app.get('/api/library/owners', async (c) => {
	const { results } = await c.env.DB.prepare(`SELECT owner, COUNT(*) AS n FROM library GROUP BY owner ORDER BY n DESC`).all<{ owner: string; n: number }>()
	const users = getUsers(c.env)
	return c.json({ owners: results.filter((r) => users.includes(r.owner)), mine: await myLib(c) })
})


export default app
