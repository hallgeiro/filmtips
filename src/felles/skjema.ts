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

/** Endring 2: utlån (punkt 420). Ny tabell, rører ingen andre data. returned_on er NULL så lenge filmen er ute. */
const ENDRING_2 = [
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

export const ENDRINGER: string[][] = [ENDRING_1, ENDRING_2]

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
