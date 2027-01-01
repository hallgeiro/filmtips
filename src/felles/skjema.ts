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

// Punkt 432 (eieren 2026-12-25): like labels slås sammen til ett navn, se src/felles/labelnavn.ts. Skriver om eksisterende
// labels i library.distributor, library_editions.label og buy_wishes.label én gang. Listen er skrevet ut her (ikke laget fra
// LABEL_GRUPPER), så endringen ikke forandrer seg når lista i koden får nye navn. Flere utgivere («A / B») rettes enkeltvis.
const ENDRING_6 = [
	`UPDATE library SET distributor = 'Criterion' WHERE trim(distributor) COLLATE NOCASE IN ('Criterion', 'Criterion Collection', 'The Criterion Collection', 'Eclipse (Criterion)', 'Eclipse') AND distributor IS NOT 'Criterion'`,
	`UPDATE library SET distributor = 'Arrow' WHERE trim(distributor) COLLATE NOCASE IN ('Arrow', 'Arrow Films', 'Arrow Video', 'Arrow Academy') AND distributor IS NOT 'Arrow'`,
	`UPDATE library SET distributor = 'Radiance Films' WHERE trim(distributor) COLLATE NOCASE IN ('Radiance Films', 'Radiance') AND distributor IS NOT 'Radiance Films'`,
	`UPDATE library SET distributor = 'Powerhouse Films' WHERE trim(distributor) COLLATE NOCASE IN ('Powerhouse Films', 'Power House', 'Powerhouse', 'Indicator') AND distributor IS NOT 'Powerhouse Films'`,
	`UPDATE library SET distributor = 'Warner Bros.' WHERE trim(distributor) COLLATE NOCASE IN ('Warner Bros.', 'Warner Home Video', 'Warner Brothers Home Video', 'Warner Brothers', 'Warner Bros. Entertainment Inc.', 'Warner Bros. Entertainment UK', 'Warner Bros. Pictures', 'Warner Bros. Home Entertainment') AND distributor IS NOT 'Warner Bros.'`,
	`UPDATE library SET distributor = 'Universal' WHERE trim(distributor) COLLATE NOCASE IN ('Universal', 'Universal Studios', 'Universal Pictures', 'Universal Pictures UK', 'Universal Studios Home Entertainment', 'Universal Pictures Video', 'Universal Pictures Home Entertainment') AND distributor IS NOT 'Universal'`,
	`UPDATE library SET distributor = 'Paramount' WHERE trim(distributor) COLLATE NOCASE IN ('Paramount', 'Paramount Home Entertainment', 'Paramount Pictures', 'Paramount Pictures Home Entertainment', 'Paramount Home Entertainment (UK)') AND distributor IS NOT 'Paramount'`,
	`UPDATE library SET distributor = 'Sony Pictures' WHERE trim(distributor) COLLATE NOCASE IN ('Sony Pictures', 'Sony Pictures Home Entertainment', 'Sony', 'Columbia TriStar Home Entertainment', 'Columbia TriStar') AND distributor IS NOT 'Sony Pictures'`,
	`UPDATE library SET distributor = '20th Century Fox' WHERE trim(distributor) COLLATE NOCASE IN ('20th Century Fox', '20th Century Fox Home Entertainment', 'Twentieth Century Fox Home Entertainment', 'Twentieth Century Fox Entertainment', 'Twentieth Century Fox', 'Fox') AND distributor IS NOT '20th Century Fox'`,
	`UPDATE library SET distributor = 'Disney' WHERE trim(distributor) COLLATE NOCASE IN ('Disney', 'Walt Disney Studios Home Entertainment', 'Walt Disney Video', 'Walt Disney', 'Walt Disney Home Video', 'Buena Vista', 'Buena Vista Home Entertainment', 'Touchstone Home Entertainment', 'Touchstone') AND distributor IS NOT 'Disney'`,
	`UPDATE library SET distributor = 'Lionsgate' WHERE trim(distributor) COLLATE NOCASE IN ('Lionsgate', 'Lions Gate', 'Lion''s Gate Home Entertainment', 'Lionsgate Home Entertainment') AND distributor IS NOT 'Lionsgate'`,
	`UPDATE library SET distributor = 'Kino Lorber' WHERE trim(distributor) COLLATE NOCASE IN ('Kino Lorber', 'Kino Lorber Incorporated', 'Kino Lorber Studio Classics', 'KINO VIDEO') AND distributor IS NOT 'Kino Lorber'`,
	`UPDATE library SET distributor = 'StudioCanal' WHERE trim(distributor) COLLATE NOCASE IN ('StudioCanal', 'Studio Canal') AND distributor IS NOT 'StudioCanal'`,
	`UPDATE library SET distributor = 'SF Studios' WHERE trim(distributor) COLLATE NOCASE IN ('SF Studios', 'Svensk Filmindustri', 'AB Svensk Filmindustri', 'SF Film') AND distributor IS NOT 'SF Studios'`,
	`UPDATE library SET distributor = 'HBO' WHERE trim(distributor) COLLATE NOCASE IN ('HBO', 'HBO Home Video') AND distributor IS NOT 'HBO'`,
	`UPDATE library SET distributor = 'ITV' WHERE trim(distributor) COLLATE NOCASE IN ('ITV', 'ITV Studios') AND distributor IS NOT 'ITV'`,
	`UPDATE library SET distributor = 'BFI' WHERE trim(distributor) COLLATE NOCASE IN ('BFI', 'BFI (British Film Institute)', 'British Film Institute') AND distributor IS NOT 'BFI'`,
	`UPDATE library SET distributor = 'Scanbox' WHERE trim(distributor) COLLATE NOCASE IN ('Scanbox', 'Scanbox Entertainment') AND distributor IS NOT 'Scanbox'`,
	`UPDATE library SET distributor = 'Anchor Bay' WHERE trim(distributor) COLLATE NOCASE IN ('Anchor Bay', 'Anchor Bay Entertainment') AND distributor IS NOT 'Anchor Bay'`,
	`UPDATE library SET distributor = 'Panorama' WHERE trim(distributor) COLLATE NOCASE IN ('Panorama', 'Panorama Corporation Limited') AND distributor IS NOT 'Panorama'`,
	`UPDATE library SET distributor = 'Eagle Vision' WHERE trim(distributor) COLLATE NOCASE IN ('Eagle Vision', 'Eagle Vision USA') AND distributor IS NOT 'Eagle Vision'`,
	`UPDATE library SET distributor = 'New Line' WHERE trim(distributor) COLLATE NOCASE IN ('New Line', 'New Line Cinema', 'New Line Home Video') AND distributor IS NOT 'New Line'`,
	`UPDATE library SET distributor = 'WEA' WHERE trim(distributor) COLLATE NOCASE IN ('WEA', 'WEA International') AND distributor IS NOT 'WEA'`,
	`UPDATE library SET distributor = 'Eureka Entertainment' WHERE trim(distributor) COLLATE NOCASE IN ('Eureka Entertainment', 'Eureka', 'Eureka Video') AND distributor IS NOT 'Eureka Entertainment'`,
	`UPDATE library SET distributor = 'Second Sight Films' WHERE trim(distributor) COLLATE NOCASE IN ('Second Sight Films', 'Second Sight') AND distributor IS NOT 'Second Sight Films'`,
	`UPDATE library SET distributor = 'Criterion / Disney' WHERE distributor = 'The Criterion Collection / Buena Vista Home Entertainment'`,
	`UPDATE library SET distributor = 'Disney / 20th Century Fox' WHERE distributor = 'Buena Vista Home Entertainment / 20th Century Fox Home Entertainment'`,
	`UPDATE library SET distributor = 'Criterion / Arrow' WHERE distributor = 'The Criterion Collection / Arrow Films'`,
	`UPDATE library SET distributor = 'Warner Bros.' WHERE distributor = 'Warner Bros. / Warner Home Video'`,
	`UPDATE library SET distributor = 'StudioCanal / Criterion' WHERE distributor = 'Studio Canal / Criterion'`,
	`UPDATE library SET distributor = 'Powerhouse Films / Twilight Time' WHERE distributor = 'Power House / Twilight Time'`,
	`UPDATE library SET distributor = 'Sony Pictures / Universal' WHERE distributor = 'Sony Pictures Home Entertainment / Universal Pictures'`,
	`UPDATE library SET distributor = 'Warner Bros.' WHERE distributor = 'Warner Bros. Entertainment Inc. / Warner Home Video'`,
	`UPDATE library SET distributor = 'Warner Bros.' WHERE distributor = 'Warner Bros. Pictures / Warner Home Video'`,
	`UPDATE library_editions SET label = 'Criterion' WHERE trim(label) COLLATE NOCASE IN ('Criterion', 'Criterion Collection', 'The Criterion Collection', 'Eclipse (Criterion)', 'Eclipse') AND label IS NOT 'Criterion'`,
	`UPDATE library_editions SET label = 'Arrow' WHERE trim(label) COLLATE NOCASE IN ('Arrow', 'Arrow Films', 'Arrow Video', 'Arrow Academy') AND label IS NOT 'Arrow'`,
	`UPDATE library_editions SET label = 'Radiance Films' WHERE trim(label) COLLATE NOCASE IN ('Radiance Films', 'Radiance') AND label IS NOT 'Radiance Films'`,
	`UPDATE library_editions SET label = 'Powerhouse Films' WHERE trim(label) COLLATE NOCASE IN ('Powerhouse Films', 'Power House', 'Powerhouse', 'Indicator') AND label IS NOT 'Powerhouse Films'`,
	`UPDATE library_editions SET label = 'Warner Bros.' WHERE trim(label) COLLATE NOCASE IN ('Warner Bros.', 'Warner Home Video', 'Warner Brothers Home Video', 'Warner Brothers', 'Warner Bros. Entertainment Inc.', 'Warner Bros. Entertainment UK', 'Warner Bros. Pictures', 'Warner Bros. Home Entertainment') AND label IS NOT 'Warner Bros.'`,
	`UPDATE library_editions SET label = 'Universal' WHERE trim(label) COLLATE NOCASE IN ('Universal', 'Universal Studios', 'Universal Pictures', 'Universal Pictures UK', 'Universal Studios Home Entertainment', 'Universal Pictures Video', 'Universal Pictures Home Entertainment') AND label IS NOT 'Universal'`,
	`UPDATE library_editions SET label = 'Paramount' WHERE trim(label) COLLATE NOCASE IN ('Paramount', 'Paramount Home Entertainment', 'Paramount Pictures', 'Paramount Pictures Home Entertainment', 'Paramount Home Entertainment (UK)') AND label IS NOT 'Paramount'`,
	`UPDATE library_editions SET label = 'Sony Pictures' WHERE trim(label) COLLATE NOCASE IN ('Sony Pictures', 'Sony Pictures Home Entertainment', 'Sony', 'Columbia TriStar Home Entertainment', 'Columbia TriStar') AND label IS NOT 'Sony Pictures'`,
	`UPDATE library_editions SET label = '20th Century Fox' WHERE trim(label) COLLATE NOCASE IN ('20th Century Fox', '20th Century Fox Home Entertainment', 'Twentieth Century Fox Home Entertainment', 'Twentieth Century Fox Entertainment', 'Twentieth Century Fox', 'Fox') AND label IS NOT '20th Century Fox'`,
	`UPDATE library_editions SET label = 'Disney' WHERE trim(label) COLLATE NOCASE IN ('Disney', 'Walt Disney Studios Home Entertainment', 'Walt Disney Video', 'Walt Disney', 'Walt Disney Home Video', 'Buena Vista', 'Buena Vista Home Entertainment', 'Touchstone Home Entertainment', 'Touchstone') AND label IS NOT 'Disney'`,
	`UPDATE library_editions SET label = 'Lionsgate' WHERE trim(label) COLLATE NOCASE IN ('Lionsgate', 'Lions Gate', 'Lion''s Gate Home Entertainment', 'Lionsgate Home Entertainment') AND label IS NOT 'Lionsgate'`,
	`UPDATE library_editions SET label = 'Kino Lorber' WHERE trim(label) COLLATE NOCASE IN ('Kino Lorber', 'Kino Lorber Incorporated', 'Kino Lorber Studio Classics', 'KINO VIDEO') AND label IS NOT 'Kino Lorber'`,
	`UPDATE library_editions SET label = 'StudioCanal' WHERE trim(label) COLLATE NOCASE IN ('StudioCanal', 'Studio Canal') AND label IS NOT 'StudioCanal'`,
	`UPDATE library_editions SET label = 'SF Studios' WHERE trim(label) COLLATE NOCASE IN ('SF Studios', 'Svensk Filmindustri', 'AB Svensk Filmindustri', 'SF Film') AND label IS NOT 'SF Studios'`,
	`UPDATE library_editions SET label = 'HBO' WHERE trim(label) COLLATE NOCASE IN ('HBO', 'HBO Home Video') AND label IS NOT 'HBO'`,
	`UPDATE library_editions SET label = 'ITV' WHERE trim(label) COLLATE NOCASE IN ('ITV', 'ITV Studios') AND label IS NOT 'ITV'`,
	`UPDATE library_editions SET label = 'BFI' WHERE trim(label) COLLATE NOCASE IN ('BFI', 'BFI (British Film Institute)', 'British Film Institute') AND label IS NOT 'BFI'`,
	`UPDATE library_editions SET label = 'Scanbox' WHERE trim(label) COLLATE NOCASE IN ('Scanbox', 'Scanbox Entertainment') AND label IS NOT 'Scanbox'`,
	`UPDATE library_editions SET label = 'Anchor Bay' WHERE trim(label) COLLATE NOCASE IN ('Anchor Bay', 'Anchor Bay Entertainment') AND label IS NOT 'Anchor Bay'`,
	`UPDATE library_editions SET label = 'Panorama' WHERE trim(label) COLLATE NOCASE IN ('Panorama', 'Panorama Corporation Limited') AND label IS NOT 'Panorama'`,
	`UPDATE library_editions SET label = 'Eagle Vision' WHERE trim(label) COLLATE NOCASE IN ('Eagle Vision', 'Eagle Vision USA') AND label IS NOT 'Eagle Vision'`,
	`UPDATE library_editions SET label = 'New Line' WHERE trim(label) COLLATE NOCASE IN ('New Line', 'New Line Cinema', 'New Line Home Video') AND label IS NOT 'New Line'`,
	`UPDATE library_editions SET label = 'WEA' WHERE trim(label) COLLATE NOCASE IN ('WEA', 'WEA International') AND label IS NOT 'WEA'`,
	`UPDATE library_editions SET label = 'Eureka Entertainment' WHERE trim(label) COLLATE NOCASE IN ('Eureka Entertainment', 'Eureka', 'Eureka Video') AND label IS NOT 'Eureka Entertainment'`,
	`UPDATE library_editions SET label = 'Second Sight Films' WHERE trim(label) COLLATE NOCASE IN ('Second Sight Films', 'Second Sight') AND label IS NOT 'Second Sight Films'`,
	`UPDATE library_editions SET label = 'Criterion / Disney' WHERE label = 'The Criterion Collection / Buena Vista Home Entertainment'`,
	`UPDATE library_editions SET label = 'Disney / 20th Century Fox' WHERE label = 'Buena Vista Home Entertainment / 20th Century Fox Home Entertainment'`,
	`UPDATE library_editions SET label = 'Criterion / Arrow' WHERE label = 'The Criterion Collection / Arrow Films'`,
	`UPDATE library_editions SET label = 'Warner Bros.' WHERE label = 'Warner Bros. / Warner Home Video'`,
	`UPDATE library_editions SET label = 'StudioCanal / Criterion' WHERE label = 'Studio Canal / Criterion'`,
	`UPDATE library_editions SET label = 'Powerhouse Films / Twilight Time' WHERE label = 'Power House / Twilight Time'`,
	`UPDATE library_editions SET label = 'Sony Pictures / Universal' WHERE label = 'Sony Pictures Home Entertainment / Universal Pictures'`,
	`UPDATE library_editions SET label = 'Warner Bros.' WHERE label = 'Warner Bros. Entertainment Inc. / Warner Home Video'`,
	`UPDATE library_editions SET label = 'Warner Bros.' WHERE label = 'Warner Bros. Pictures / Warner Home Video'`,
	`UPDATE buy_wishes SET label = 'Criterion' WHERE trim(label) COLLATE NOCASE IN ('Criterion', 'Criterion Collection', 'The Criterion Collection', 'Eclipse (Criterion)', 'Eclipse') AND label IS NOT 'Criterion'`,
	`UPDATE buy_wishes SET label = 'Arrow' WHERE trim(label) COLLATE NOCASE IN ('Arrow', 'Arrow Films', 'Arrow Video', 'Arrow Academy') AND label IS NOT 'Arrow'`,
	`UPDATE buy_wishes SET label = 'Radiance Films' WHERE trim(label) COLLATE NOCASE IN ('Radiance Films', 'Radiance') AND label IS NOT 'Radiance Films'`,
	`UPDATE buy_wishes SET label = 'Powerhouse Films' WHERE trim(label) COLLATE NOCASE IN ('Powerhouse Films', 'Power House', 'Powerhouse', 'Indicator') AND label IS NOT 'Powerhouse Films'`,
	`UPDATE buy_wishes SET label = 'Warner Bros.' WHERE trim(label) COLLATE NOCASE IN ('Warner Bros.', 'Warner Home Video', 'Warner Brothers Home Video', 'Warner Brothers', 'Warner Bros. Entertainment Inc.', 'Warner Bros. Entertainment UK', 'Warner Bros. Pictures', 'Warner Bros. Home Entertainment') AND label IS NOT 'Warner Bros.'`,
	`UPDATE buy_wishes SET label = 'Universal' WHERE trim(label) COLLATE NOCASE IN ('Universal', 'Universal Studios', 'Universal Pictures', 'Universal Pictures UK', 'Universal Studios Home Entertainment', 'Universal Pictures Video', 'Universal Pictures Home Entertainment') AND label IS NOT 'Universal'`,
	`UPDATE buy_wishes SET label = 'Paramount' WHERE trim(label) COLLATE NOCASE IN ('Paramount', 'Paramount Home Entertainment', 'Paramount Pictures', 'Paramount Pictures Home Entertainment', 'Paramount Home Entertainment (UK)') AND label IS NOT 'Paramount'`,
	`UPDATE buy_wishes SET label = 'Sony Pictures' WHERE trim(label) COLLATE NOCASE IN ('Sony Pictures', 'Sony Pictures Home Entertainment', 'Sony', 'Columbia TriStar Home Entertainment', 'Columbia TriStar') AND label IS NOT 'Sony Pictures'`,
	`UPDATE buy_wishes SET label = '20th Century Fox' WHERE trim(label) COLLATE NOCASE IN ('20th Century Fox', '20th Century Fox Home Entertainment', 'Twentieth Century Fox Home Entertainment', 'Twentieth Century Fox Entertainment', 'Twentieth Century Fox', 'Fox') AND label IS NOT '20th Century Fox'`,
	`UPDATE buy_wishes SET label = 'Disney' WHERE trim(label) COLLATE NOCASE IN ('Disney', 'Walt Disney Studios Home Entertainment', 'Walt Disney Video', 'Walt Disney', 'Walt Disney Home Video', 'Buena Vista', 'Buena Vista Home Entertainment', 'Touchstone Home Entertainment', 'Touchstone') AND label IS NOT 'Disney'`,
	`UPDATE buy_wishes SET label = 'Lionsgate' WHERE trim(label) COLLATE NOCASE IN ('Lionsgate', 'Lions Gate', 'Lion''s Gate Home Entertainment', 'Lionsgate Home Entertainment') AND label IS NOT 'Lionsgate'`,
	`UPDATE buy_wishes SET label = 'Kino Lorber' WHERE trim(label) COLLATE NOCASE IN ('Kino Lorber', 'Kino Lorber Incorporated', 'Kino Lorber Studio Classics', 'KINO VIDEO') AND label IS NOT 'Kino Lorber'`,
	`UPDATE buy_wishes SET label = 'StudioCanal' WHERE trim(label) COLLATE NOCASE IN ('StudioCanal', 'Studio Canal') AND label IS NOT 'StudioCanal'`,
	`UPDATE buy_wishes SET label = 'SF Studios' WHERE trim(label) COLLATE NOCASE IN ('SF Studios', 'Svensk Filmindustri', 'AB Svensk Filmindustri', 'SF Film') AND label IS NOT 'SF Studios'`,
	`UPDATE buy_wishes SET label = 'HBO' WHERE trim(label) COLLATE NOCASE IN ('HBO', 'HBO Home Video') AND label IS NOT 'HBO'`,
	`UPDATE buy_wishes SET label = 'ITV' WHERE trim(label) COLLATE NOCASE IN ('ITV', 'ITV Studios') AND label IS NOT 'ITV'`,
	`UPDATE buy_wishes SET label = 'BFI' WHERE trim(label) COLLATE NOCASE IN ('BFI', 'BFI (British Film Institute)', 'British Film Institute') AND label IS NOT 'BFI'`,
	`UPDATE buy_wishes SET label = 'Scanbox' WHERE trim(label) COLLATE NOCASE IN ('Scanbox', 'Scanbox Entertainment') AND label IS NOT 'Scanbox'`,
	`UPDATE buy_wishes SET label = 'Anchor Bay' WHERE trim(label) COLLATE NOCASE IN ('Anchor Bay', 'Anchor Bay Entertainment') AND label IS NOT 'Anchor Bay'`,
	`UPDATE buy_wishes SET label = 'Panorama' WHERE trim(label) COLLATE NOCASE IN ('Panorama', 'Panorama Corporation Limited') AND label IS NOT 'Panorama'`,
	`UPDATE buy_wishes SET label = 'Eagle Vision' WHERE trim(label) COLLATE NOCASE IN ('Eagle Vision', 'Eagle Vision USA') AND label IS NOT 'Eagle Vision'`,
	`UPDATE buy_wishes SET label = 'New Line' WHERE trim(label) COLLATE NOCASE IN ('New Line', 'New Line Cinema', 'New Line Home Video') AND label IS NOT 'New Line'`,
	`UPDATE buy_wishes SET label = 'WEA' WHERE trim(label) COLLATE NOCASE IN ('WEA', 'WEA International') AND label IS NOT 'WEA'`,
	`UPDATE buy_wishes SET label = 'Eureka Entertainment' WHERE trim(label) COLLATE NOCASE IN ('Eureka Entertainment', 'Eureka', 'Eureka Video') AND label IS NOT 'Eureka Entertainment'`,
	`UPDATE buy_wishes SET label = 'Second Sight Films' WHERE trim(label) COLLATE NOCASE IN ('Second Sight Films', 'Second Sight') AND label IS NOT 'Second Sight Films'`,
	`UPDATE buy_wishes SET label = 'Criterion / Disney' WHERE label = 'The Criterion Collection / Buena Vista Home Entertainment'`,
	`UPDATE buy_wishes SET label = 'Disney / 20th Century Fox' WHERE label = 'Buena Vista Home Entertainment / 20th Century Fox Home Entertainment'`,
	`UPDATE buy_wishes SET label = 'Criterion / Arrow' WHERE label = 'The Criterion Collection / Arrow Films'`,
	`UPDATE buy_wishes SET label = 'Warner Bros.' WHERE label = 'Warner Bros. / Warner Home Video'`,
	`UPDATE buy_wishes SET label = 'StudioCanal / Criterion' WHERE label = 'Studio Canal / Criterion'`,
	`UPDATE buy_wishes SET label = 'Powerhouse Films / Twilight Time' WHERE label = 'Power House / Twilight Time'`,
	`UPDATE buy_wishes SET label = 'Sony Pictures / Universal' WHERE label = 'Sony Pictures Home Entertainment / Universal Pictures'`,
	`UPDATE buy_wishes SET label = 'Warner Bros.' WHERE label = 'Warner Bros. Entertainment Inc. / Warner Home Video'`,
	`UPDATE buy_wishes SET label = 'Warner Bros.' WHERE label = 'Warner Bros. Pictures / Warner Home Video'`,
]

// Endring 7 (punkt 435, CLZ-eksporten 2026-12-27): originaltittel fra CLZ (Original Title, f.eks. «Classe tous risques»),
// så søket finner filmen også på den. Ny kolonne, tom for alle rader; fylles ved neste CLZ-import. Søkenøkkelen
// (search_key) tar den med, og triggeren nullstiller nøkkelen også når originaltittelen endres. To nye tabeller for
// box set-forslag: boxset_katalog og boxset_svar. Rører ingen andre data.
const ENDRING_7 = [
	`ALTER TABLE library ADD COLUMN original_title TEXT`,
	`DROP TRIGGER IF EXISTS library_key_reset`,
	`CREATE TRIGGER IF NOT EXISTS library_key_reset AFTER UPDATE OF title, tmdb_title, director, original_title ON library
	 BEGIN
	   UPDATE library SET search_key = NULL WHERE id = NEW.id;
	 END`,
	// Felles liste over box set fra CLZ-importene (feltet Box Set), så andre brukere får forslag uten at den som importerte
	// har lagret settene. key = navnet uten tegn og fyllord (navnKey i src/ruter/boxset-forslag.ts). films: JSON
	// [{ t, y, imdb, tmdb, mt }] (tittel, år, IMDb-id, TMDB-id og type når filmen ble funnet i biblioteket til den som importerte).
	`CREATE TABLE IF NOT EXISTS boxset_katalog (
	   key        TEXT PRIMARY KEY,
	   name       TEXT NOT NULL,
	   label      TEXT,
	   format     TEXT NOT NULL,
	   films      TEXT NOT NULL,
	   owner      TEXT NOT NULL,
	   updated_at TEXT NOT NULL DEFAULT (datetime('now'))
	 )`,
	// Svar på box set-forslag per bibliotek: 'nei' (ikke spør igjen) eller 'ja' (lagt inn)
	`CREATE TABLE IF NOT EXISTS boxset_svar (
	   owner      TEXT NOT NULL,
	   key        TEXT NOT NULL,
	   svar       TEXT NOT NULL CHECK (svar IN ('ja', 'nei')),
	   created_at TEXT NOT NULL DEFAULT (datetime('now')),
	   PRIMARY KEY (owner, key)
	 )`,
]

// Endring 8 (punkt 441, eieren 2026-12-27: «Slå sammen i tagger etter samme regler som vi slo sammen labels tidligere»,
// og valgte «Radiance og Fun City» på kortet). Labelene er nå tagger (src/felles/alletagger.ts), så de gamle taggene med
// et annet navn på samme label gis labelens felles navn: «Radiance» (268 filmer) → «Radiance Films» og «Fun City» (3) →
// «Fun City Editions». De andre taggene som er labels, hadde riktig navn. Bare film_tags; ingen regler i genre_rules
// brukte navnene. OR IGNORE og DELETE etterpå tar seg av en film som allerede har begge.
const ENDRING_8 = [
	`UPDATE OR IGNORE film_tags SET tag = 'Radiance Films' WHERE tag = 'Radiance'`,
	`DELETE FROM film_tags WHERE tag = 'Radiance'`,
	`UPDATE OR IGNORE film_tags SET tag = 'Fun City Editions' WHERE tag = 'Fun City'`,
	`DELETE FROM film_tags WHERE tag = 'Fun City'`,
	`UPDATE genre_rules SET tag = 'Radiance Films' WHERE tag = 'Radiance'`,
	`UPDATE genre_rules SET tag = 'Fun City Editions' WHERE tag = 'Fun City'`,
]

// Endring 9 (punkt 467, eieren 2026-12-28: «ok, da må vi lete etter så mange strekkoder som mulig hos labelene», svar på
// forslaget om strekkoder i labelkatalogen med databaseendring). Ny kolonne i label_releases med strekkodene til varen
// som JSON ({"5060974684519":"4K UHD"}); NULL = ikke sjekket ennå, '{}' = sjekket uten strekkode. Rører ingen andre data.
const ENDRING_9 = ['ALTER TABLE label_releases ADD COLUMN barcodes TEXT']

// Endring 10 (punkt 486, eieren 2026-12-28: «Under referanselister ønsker jeg en seksjon som gir en forklaring på listen»).
// To nye kolonner i film_lists: about (forklaringen i «Om listen») og about_url (kilden, en lenke). Begge NULL til de fylles inn.
// Rører ingen andre data.
const ENDRING_10 = ['ALTER TABLE film_lists ADD COLUMN about TEXT', 'ALTER TABLE film_lists ADD COLUMN about_url TEXT']

// Endring 11 (punkt 491, eieren 2026-12-28: «Ja, ny tabell i D1» på kortet om merket «Ikke utgitt på disk», etter «Dag har
// forresten en 4. sesong som ble vist på tv men aldri har blitt utgitt på disc»). Ny tabell: sesonger av en TV-serie som ikke
// finnes på disk, felles for alle bibliotekene. Telles ikke som manglende i sesongraden. Rører ingen andre data.
const ENDRING_11 = [
	`CREATE TABLE IF NOT EXISTS sesong_uten_disk (
		tmdb_id    INTEGER NOT NULL,
		season     INTEGER NOT NULL,
		marked_by  TEXT,
		created_at TEXT    NOT NULL DEFAULT (datetime('now')),
		PRIMARY KEY (tmdb_id, season)
	)`,
]

// Endring 12 (punkt 501, eieren 2026-12-28: «Jeg har noen sesonger av serien Fargo, men de er i semi-offisielle utgaver fra
// kina. Det burde vise et eller annet sted»; «Ny avkrysning (ny kolonne i D1)» på kortet). Ny kolonne i library_editions:
// semi = 1 for en semi-offisiell utgave, ellers NULL. Rører ingen andre data.
const ENDRING_12 = ['ALTER TABLE library_editions ADD COLUMN semi INTEGER']

// Endring 13 (punkt 502, eieren 2026-12-28: «Ja, ny D1-endring» på kortet «Skal filmer som ikke finnes på TMDB kunne stå i
// lister?»). To nye kolonner i film_list_items: genres og director for filmer uten TMDB (tmdb_id under 0). Filmer fra TMDB
// har NULL og henter sjanger og regissør som før. Rører ingen andre data.
const ENDRING_13 = ['ALTER TABLE film_list_items ADD COLUMN genres TEXT', 'ALTER TABLE film_list_items ADD COLUMN director TEXT']

// Endring 14 (punkt 509, eieren 2026-12-28: «Ja, ny tabell i D1» på kortet «Skal svarene 'Virker'/'Feil' lagres i en ny
// liten D1-tabell?»). Ny tabell: eierens svar på «Ting å prøve» i Admin (listen står i src/data/ting-a-prove.ts).
// id = tingens faste id, svar = 'virker' eller 'feil', merknad = hva som var feil. Rører ingen andre data.
const ENDRING_14 = [
	`CREATE TABLE IF NOT EXISTS prove_svar (
		id         TEXT PRIMARY KEY,
		svar       TEXT NOT NULL CHECK (svar IN ('virker', 'feil')),
		merknad    TEXT,
		svart_av   TEXT,
		svart_at   TEXT NOT NULL DEFAULT (datetime('now'))
	)`,
]

// Endring 15 (punkt 595, eieren 2027-01-01: «Utgavene er vesentlig i DVDbeavers lister og det bør komme klart frem hvilken
// utgave som gjelder under hver film og hvert boksset»). Ny kolonne: utgaven en film i en liste gjelder, f.eks. «Radiance,
// Blu-ray» eller boksen den er med i. Tom for alle eksisterende rader; rører ingen andre data.
const ENDRING_15 = ['ALTER TABLE film_list_items ADD COLUMN edition TEXT']

// Endring 16 (punkt 600, eieren 2027-01-01: «Ny liten tabell i D1» på kortet «Skal teksten om hvert nettsted og magasin
// lagres i en ny tabell i D1?», og «legg inn kort tekst på alt som allerede er lagt inn i referanselister»). Ny tabell:
// en kort tekst per kategori eller nivå i Referanselister (nøkkel som i Lister, f.eks. «Nettsteder» eller «DVDBeaver»),
// og de første tekstene. INSERT OR IGNORE, så tekster som alt finnes, blir stående. Rører ingen andre data.
const ENDRING_16 = [
	`CREATE TABLE IF NOT EXISTS ref_tekster (
		kategori   TEXT PRIMARY KEY,
		tekst      TEXT NOT NULL,
		endret_av  TEXT,
		endret_at  TEXT NOT NULL DEFAULT (datetime('now'))
	)`,
	`INSERT OR IGNORE INTO ref_tekster (kategori, tekst) VALUES
			('Nettsteder', 'Lister fra filmnettsteder. IMDb Top 250 er rangert etter stemmene fra brukerne på IMDb, og Letterboxd Top 500 er filmene med høyest snitt blant brukerne på Letterboxd. DVDBeaver anmelder disk-utgaver og kårer årets beste utgivelser.'),
			('DVDBeaver', 'DVDBeaver (dvdbeaver.com), startet av Gary Tooze, anmelder og sammenligner DVD-, Blu-ray- og 4K-utgaver av filmer. Hvert år kåres årets beste utgivelser. Her står listene per år, med bokser, Blu-ray og 4K UHD hver for seg.'),
			('Filmfestivaler og Filmpriser', 'Vinnerne av de store festivalprisene, som Gullpalmen i Cannes og Gulløven i Venezia, og programmet for Den Norske Filmfestivalen i Haugesund.'),
			('Den Norske Filmfestivalen', 'Den Norske Filmfestivalen arrangeres i Haugesund hver august, og Amanda-prisen deles ut der. Listene er programmet for hvert år, hentet fra festivalkatalogene og programmene.'),
			('Magasiner', 'Lister fra filmmagasiner. Sight and Sound, som gis ut av British Film Institute, spør kritikere og regissører hvert tiende år om tidenes beste filmer. Den siste avstemningen var i 2022.'),
			('Bøker og kritikere', 'Lister fra filmbøker og kritikere, som The Aurum Film Encyclopedia om westernfilmen.'),
			('Regisører velger filmer', 'Filmer som regissører har valgt ut og anbefalt, som Martin Scorsese om film noir og Edgar Wrights 1000 favorittfilmer.')`,
]

export const ENDRINGER: string[][] = [ENDRING_1, ENDRING_2, ENDRING_3, ENDRING_4, ENDRING_5, ENDRING_6, ENDRING_7, ENDRING_8, ENDRING_9, ENDRING_10, ENDRING_11, ENDRING_12, ENDRING_13, ENDRING_14, ENDRING_15, ENDRING_16]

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
