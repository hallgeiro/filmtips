// Databaseendringer som nummererte lister (punkt 403, samme ordning som i Karmøy-fiskeappen). Workeren kjører de
// endringene databasen mangler, første gang den brukes etter en publisering. SQL limes ikke lenger inn i D1-konsollen.
//
// Slik endrer du databasen: legg en NY liste med SQL-setninger nederst i ENDRINGER, og fingeravtrykket i
// test/skjema.test.ts. Endre aldri en endring som er publisert: D1 har kjørt den og kjører den ikke igjen.
// schema.sql er utgangspunktet fra før nummereringen og endres ikke mer: en ny database får schema.sql først
// (npm run db:setup), og så endringene herfra ved første forespørsel.

/** Endring 1: tabellen fra punkt 401. Den finnes alt i D1; endringen viser at ordningen virker uten å røre noe. */
const ENDRING_1 = [
	`CREATE TABLE IF NOT EXISTS app_errors (
		day    TEXT    NOT NULL,
		source TEXT    NOT NULL,
		count  INTEGER NOT NULL DEFAULT 1,
		PRIMARY KEY (day, source)
	)`,
]

/**
 * Endring 2: varsler om nytt (punkt 421). Bare nye tabeller.
 * - follows: personer (regissører m.fl.) en bruker følger, i én rolle
 * - notices: varslene, én rad per hendelse og bruker (også grunnlaget for varsler på telefonen)
 * - release_seen: varer og filmer nattjobben har sett, så de ikke varsles to ganger (hurtiglager, ikke i sikkerhetskopien)
 */
const ENDRING_2 = [
	`CREATE TABLE IF NOT EXISTS follows (
		username     TEXT    NOT NULL,
		person_id    INTEGER NOT NULL,
		name         TEXT    NOT NULL,
		profile_path TEXT,
		role         TEXT    NOT NULL DEFAULT 'director',
		added_at     TEXT    NOT NULL DEFAULT (datetime('now')),
		checked_at   TEXT,
		PRIMARY KEY (username, person_id)
	)`,
	`CREATE TABLE IF NOT EXISTS notices (
		id          INTEGER PRIMARY KEY AUTOINCREMENT,
		username    TEXT    NOT NULL,
		kind        TEXT    NOT NULL,
		key         TEXT    NOT NULL,
		media_type  TEXT    NOT NULL DEFAULT 'movie',
		tmdb_id     INTEGER,
		title       TEXT    NOT NULL,
		year        INTEGER,
		poster_path TEXT,
		detail      TEXT,
		url         TEXT,
		created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
		read_at     TEXT,
		UNIQUE (username, key)
	)`,
	`CREATE INDEX IF NOT EXISTS idx_notices_user ON notices (username, read_at)`,
	`CREATE TABLE IF NOT EXISTS release_seen (
		source  TEXT NOT NULL,
		key     TEXT NOT NULL,
		seen_at TEXT NOT NULL DEFAULT (datetime('now')),
		PRIMARY KEY (source, key)
	)`,
]

/** Endring 3: utlån (punkt 420). Ny tabell, rører ingen andre data. returned_on er NULL så lenge filmen er ute. */
const ENDRING_3 = [
	`CREATE TABLE IF NOT EXISTS loans (
		id          INTEGER PRIMARY KEY AUTOINCREMENT,
		owner       TEXT    NOT NULL,
		library_id  INTEGER NOT NULL,
		edition_id  INTEGER,
		borrower    TEXT    NOT NULL,
		lent_on     TEXT    NOT NULL,
		due_on      TEXT,
		returned_on TEXT,
		note        TEXT,
		created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
	)`,
	'CREATE INDEX IF NOT EXISTS idx_loans_owner ON loans (owner, returned_on)',
	'CREATE INDEX IF NOT EXISTS idx_loans_library ON loans (library_id, returned_on)',
]

// Endring 4 (2026-12-23, punkt 422): varsler på telefonen (push). Bare nye tabeller, ingen data endres.
// push_subs: én rad per enhet som har slått på varsler (endepunktet hos push-tjenesten og nøklene fra nettleseren),
// kinds = hva enheten vil ha varsel om. push_keys: appens eget nøkkelpar (VAPID), lages av Workeren første gang.
const ENDRING_4 = [
	`CREATE TABLE IF NOT EXISTS push_subs (
		endpoint    TEXT    PRIMARY KEY,
		username    TEXT    NOT NULL,
		p256dh      TEXT    NOT NULL,
		auth        TEXT    NOT NULL,
		kinds       TEXT    NOT NULL DEFAULT 'rec,comment,night,notice',
		created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
		last_ok_at  TEXT,
		fails       INTEGER NOT NULL DEFAULT 0
	)`,
	'CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subs (username)',
	`CREATE TABLE IF NOT EXISTS push_keys (
		id          INTEGER PRIMARY KEY CHECK (id = 1),
		public_key  TEXT    NOT NULL,
		private_jwk TEXT    NOT NULL,
		created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
	)`,
]

// Punkt 423: katalog over utgivelser per label (Criterion fra Wikipedia, labelenes nettbutikker), se src/felles/labelkatalog.ts.
// Felles for alle, bygges på nytt fra kildene og er ikke med i sikkerhetskopien. `tkey` = tittelen uten «The», aksenter og tegn.
const ENDRING_5 = [
	`CREATE TABLE IF NOT EXISTS label_releases (
		id          INTEGER PRIMARY KEY AUTOINCREMENT,
		source      TEXT    NOT NULL,
		key         TEXT    NOT NULL,
		label       TEXT    NOT NULL,
		title       TEXT    NOT NULL,
		tkey        TEXT    NOT NULL,
		year        INTEGER,
		director    TEXT,
		catalog     TEXT,
		box         TEXT,
		format      TEXT,
		url         TEXT,
		image       TEXT,
		seen_at     TEXT    NOT NULL DEFAULT (datetime('now')),
		UNIQUE (source, key)
	)`,
	'CREATE INDEX IF NOT EXISTS idx_label_releases_tkey ON label_releases (tkey)',
]

export const ENDRINGER: string[][] = [ENDRING_1, ENDRING_2, ENDRING_3, ENDRING_4, ENDRING_5]

// Én rad som sier hvilket nummer databasen er kommet til
const VERSJONSTABELL = 'CREATE TABLE IF NOT EXISTS schema_version (id INTEGER PRIMARY KEY CHECK (id = 1), nr INTEGER NOT NULL)'
const LES_NR = 'SELECT nr FROM schema_version WHERE id = 1'
const SETT_NR = 'INSERT INTO schema_version (id, nr) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET nr = excluded.nr'

async function lesNr(db: D1Database): Promise<number> {
	const [, lest] = await db.batch<{ nr: number }>([db.prepare(VERSJONSTABELL), db.prepare(LES_NR)])
	return lest.results[0]?.nr ?? 0
}

/**
 * Kjører endringene databasen mangler. Hver endring er én `batch` (en transaksjon i D1) sammen med det nye nummeret,
 * så en endring som feiler, ikke blir halvveis. To Worker-instanser kan starte samtidig etter en publisering: feiler
 * en endring fordi den andre instansen rakk den først, leses nummeret på nytt og oppgraderingen fortsetter derfra.
 */
export async function oppgraderSkjema(db: D1Database, endringer: string[][] = ENDRINGER): Promise<{ fra: number; til: number }> {
	const fra = await lesNr(db)
	let nr = fra
	while (nr < endringer.length) {
		try {
			await db.batch([...endringer[nr].map((sql) => db.prepare(sql)), db.prepare(SETT_NR).bind(nr + 1)])
			nr++
		} catch (e) {
			const nå = await lesNr(db)
			if (nå <= nr) throw e
			nr = nå
		}
	}
	return { fra, til: nr }
}

const klart = new WeakMap<D1Database, Promise<unknown>>()

/** Én gang per Worker-instans. Feiler det, prøves det igjen ved neste forespørsel. */
export function skjemaKlart(db: D1Database): Promise<unknown> {
	let p = klart.get(db)
	if (!p) {
		p = oppgraderSkjema(db).catch((e) => {
			klart.delete(db)
			throw e
		})
		klart.set(db, p)
	}
	return p
}
