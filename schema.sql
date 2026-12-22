-- Kjør: npm run db:setup (lokalt)  |  npm run db:setup:remote (produksjon)
-- Utgangspunktet fra før nummererte databaseendringer (punkt 403). Endres ikke mer: nye endringer legges i src/felles/skjema.ts.
CREATE TABLE IF NOT EXISTS recommendations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  tmdb_id     INTEGER NOT NULL,
  title       TEXT    NOT NULL,
  poster_path TEXT,
  username    TEXT    NOT NULL,
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 10),  -- karakter 1–10 (var 1–6 terningkast før)
  comment     TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  -- Hver person har én anbefaling per film (kan oppdateres)
  UNIQUE (tmdb_id, username)
);

CREATE INDEX IF NOT EXISTS idx_recommendations_created ON recommendations (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_recommendations_tmdb ON recommendations (tmdb_id);

-- Karakterer 1–10: alle brukere, film og TV. Karakter i en anbefaling lagres også her.
CREATE TABLE IF NOT EXISTS ratings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  tmdb_id     INTEGER NOT NULL,
  media_type  TEXT    NOT NULL DEFAULT 'movie',         -- 'movie' eller 'tv'
  title       TEXT    NOT NULL,
  poster_path TEXT,
  username    TEXT    NOT NULL,
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 10),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tmdb_id, media_type, username)
);

-- Sett film: avkrysning uten karakter. Å gi karakter regnes alltid som sett (raden opprettes automatisk).
CREATE TABLE IF NOT EXISTS seen_films (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  tmdb_id     INTEGER NOT NULL,
  media_type  TEXT    NOT NULL DEFAULT 'movie',
  title       TEXT    NOT NULL,
  year        TEXT,
  poster_path TEXT,
  username    TEXT    NOT NULL,
  seen_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  how         TEXT,                                    -- utgått: bruk viewings
  seen_on     TEXT,                                    -- utgått: bruk viewings
  UNIQUE (tmdb_id, media_type, username)
);
-- Eksisterende database: ALTER TABLE seen_films ADD COLUMN how TEXT; ALTER TABLE seen_films ADD COLUMN seen_on TEXT;
CREATE INDEX IF NOT EXISTS idx_seen_user ON seen_films (username, seen_at DESC);

-- Visninger: en film kan sees flere ganger. Hver visning har egen måte og dato (begge valgfrie).
CREATE TABLE IF NOT EXISTS viewings (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tmdb_id    INTEGER NOT NULL,
  media_type TEXT    NOT NULL DEFAULT 'movie',
  username   TEXT    NOT NULL,
  how        TEXT,                                     -- kino, streaming, bluray, 4k, dvd, fil, tv, annet
  seen_on    TEXT,                                     -- YYYY-MM-DD
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_viewings_film ON viewings (tmdb_id, media_type, username);

-- Kommentarer på andres (og egne) anbefalinger
CREATE TABLE IF NOT EXISTS rec_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  rec_id     INTEGER NOT NULL,                       -- recommendations.id
  username   TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_rec_comments_rec ON rec_comments (rec_id, created_at);

-- Kommentarer på en film uten anbefaling (punkt 173). Slettes bare av den som skrev (eller admin).
CREATE TABLE IF NOT EXISTS film_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tmdb_id    INTEGER NOT NULL,
  media_type TEXT    NOT NULL DEFAULT 'movie',       -- 'movie' eller 'tv'
  username   TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_film_comments_film ON film_comments (tmdb_id, media_type, created_at);

-- Filmlister: brukerne lager egne lister (f.eks. favoritter, film noir), rangerte eller ikke
CREATE TABLE IF NOT EXISTS film_lists (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  username    TEXT    NOT NULL,
  title       TEXT    NOT NULL,
  description TEXT,
  ranked      INTEGER NOT NULL DEFAULT 0,              -- 1 = rangert (nummerert)
  locked      INTEGER NOT NULL DEFAULT 0,              -- 1 = låst referanseliste (punkt 279): filmene kan ikke legges til, fjernes eller flyttes
  category    TEXT,                                    -- kategori i Referanselister (Nettsteder, Magasiner …), bare for låste lister
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS film_list_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id    INTEGER NOT NULL,                         -- film_lists.id
  tmdb_id    INTEGER NOT NULL,
  media_type TEXT    NOT NULL DEFAULT 'movie',         -- 'movie' eller 'tv'
  title      TEXT    NOT NULL,
  year       TEXT,
  poster_path TEXT,
  position   INTEGER NOT NULL,
  added_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (list_id, tmdb_id, media_type)
);
-- Samarbeid om lister: medlemmer kan legge til, fjerne og flytte filmer (eieren styrer medlemmene)
CREATE TABLE IF NOT EXISTS film_list_members (
  list_id    INTEGER NOT NULL,                         -- film_lists.id
  username   TEXT    NOT NULL,
  added_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (list_id, username)
);
CREATE INDEX IF NOT EXISTS idx_film_lists_user ON film_lists (username);
CREATE INDEX IF NOT EXISTS idx_film_list_items_list ON film_list_items (list_id, position);

-- PIN per bruker (PBKDF2-hash, aldri klartekst). Sperren ved feil PIN ligger i login_locks (punkt 153);
-- failed_attempts og locked_until her brukes ikke lenger.
CREATE TABLE IF NOT EXISTS user_pins (
  username        TEXT PRIMARY KEY,
  pin_hash        TEXT    NOT NULL,
  salt            TEXT    NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until    TEXT,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Sperre ved feil innlogging (punkt 153). Én rad per teller: «pin:<navn>@<adresse>» og «admin@<adresse>» (5 feil
-- låser den adressen), «pin:<navn>» og «admin» (20 feil fra alle adresser låser navnet). Låsetiden dobles per runde
-- (15 min … 24 t). Riktig PIN/passord sletter radene. Ikke med i sikkerhetskopien.
CREATE TABLE IF NOT EXISTS login_locks (
  key          TEXT PRIMARY KEY,
  failed       INTEGER NOT NULL DEFAULT 0,
  rounds       INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Bibliotek importert fra CLZ Movies (egne filmer, adskilt fra anbefalinger)
CREATE TABLE IF NOT EXISTS library (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  year        INTEGER NOT NULL DEFAULT 0,
  formats     TEXT    NOT NULL,            -- f.eks. '4K UHD|Blu-ray'
  genres      TEXT,
  runtime     INTEGER,
  director    TEXT,
  distributor TEXT,
  added_date  TEXT,
  tmdb_id     INTEGER,                     -- NULL = ikke matchet mot TMDB ennå
  tmdb_title  TEXT,
  poster_path TEXT,
  barcode     TEXT,                        -- EAN/UPC fra skanning (valgfri)
  media_type  TEXT    NOT NULL DEFAULT 'movie',   -- 'movie' eller 'tv' (TMDB-id er bare unik innen hver type)
  collection  INTEGER NOT NULL DEFAULT 0,          -- 1 = bokssett/samling, ikke én film
  director_sort TEXT,                      -- første regissør som 'Etternavn, Fornavn' (for sortering)
  match       TEXT    NOT NULL DEFAULT 'none' CHECK (match IN ('exact', 'fuzzy', 'none')),
  source_title TEXT,                       -- tittelen fra importen (CLZ/Plex); nye importer finner raden på den selv om tittelen er rettet
  manual      INTEGER NOT NULL DEFAULT 0,  -- 1 = rettet for hånd (tittel/år/regissør/match/cover); import overskriver ikke tittel, år og regissør
  people_at   TEXT,                        -- når medvirkende ble hentet til library_people (NULL = ikke ennå)
  episode     TEXT,                        -- film som hos TMDB bare er en episode: '<serie-id>/<sesong>/<episode>' (tmdb_id er da NULL; medvirkende i library_people med media_type 'episode' og tmdb_id = library.id)
  search_key  TEXT,                        -- søkenøkkel: tittel + TMDB-tittel + regissør uten aksenter, mellomrom og tegn (searchKey i src/index.ts; NULL = lages ved neste søk eller «Hent medvirkende»)
  owner       TEXT    NOT NULL DEFAULT 'Hallgeir'  -- eieren av biblioteket raden hører til (navn fra USERS). Alle ser alle biblioteker; bare eieren endrer (punkt 148)
);
-- Lagt til 2026-12-11 (punkt 148, kjørt i D1 etter sikkerhetskopi i library_backup_20261211):
--   ALTER TABLE library ADD COLUMN owner TEXT NOT NULL DEFAULT 'Hallgeir';
CREATE INDEX IF NOT EXISTS idx_library_owner ON library (owner, tmdb_id, media_type);
-- Lagt til 2026-12-11: ALTER TABLE library ADD COLUMN episode TEXT;
-- Lagt til 2026-12-11: ALTER TABLE library ADD COLUMN search_key TEXT; (indeks og trigger under library_people)
CREATE INDEX IF NOT EXISTS idx_library_tmdb ON library (tmdb_id);
CREATE INDEX IF NOT EXISTS idx_library_title ON library (title COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_library_title_year ON library (title, year);
-- Tittel + år er ikke lenger unikt (fjernet 2026-12-09): samme tittel og år kan finnes som ulike utgaver, og retting for hånd skal ikke stoppes.
CREATE INDEX IF NOT EXISTS idx_library_barcode ON library (barcode);
-- Eksisterende database uten kolonnene: ALTER TABLE library ADD COLUMN barcode TEXT; ALTER TABLE library ADD COLUMN director_sort TEXT; ALTER TABLE library ADD COLUMN media_type TEXT NOT NULL DEFAULT 'movie'; ALTER TABLE library ADD COLUMN collection INTEGER NOT NULL DEFAULT 0;

-- Flere utgaver av samme film (punkt 348, docs/flere-utgaver.md): én rad per fysisk utgave under filmen i `library`.
-- library.formats og library.distributor er et sammendrag av utgavene. Rader uten utgave får en ved første visning.
CREATE TABLE IF NOT EXISTS library_editions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  library_id  INTEGER NOT NULL,     -- library.id (slettes sammen med filmen i /api/admin/library/remove)
  format      TEXT    NOT NULL,     -- '4K UHD', 'Blu-ray', 'DVD', 'Digital'; kombipakke: '4K UHD|Blu-ray'
  label       TEXT,                 -- utgiver/label: 'Criterion', 'StudioCanal'
  edition     TEXT,                 -- navn på utgaven: 'Criterion Collection #1072', 'Steelbook'
  country     TEXT,                 -- landet utgaven er gitt ut i
  region      TEXT,                 -- 'A', 'B', 'Regionfri'
  discs       INTEGER,              -- antall plater
  color       TEXT,                 -- 'Farge', 'Svart-hvitt' eller 'Farge og svart-hvitt' (punkt 354)
  released    TEXT,                 -- utgivelsesdato for utgaven (YYYY, YYYY-MM eller YYYY-MM-DD)
  barcode     TEXT,                 -- EAN/UPC for akkurat denne utgaven
  specs       TEXT,                 -- bilde og lyd, fritekst
  extras      TEXT,                 -- ekstramateriale, fritekst (én ting per linje)
  note        TEXT,                 -- egen merknad
  description TEXT,                 -- omtale av utgaven/box setet (punkt 374)
  catalog     TEXT,                 -- katalognummer: 'RAD212UHDLE'
  cert        TEXT,                 -- aldersgrense: '18'
  years       TEXT,                 -- år eller periode for filmene: '1958–1964'
  limited     TEXT,                 -- opplag: 'Limited Edition of 5000 copies'
  added_date  TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_editions_library ON library_editions (library_id);
CREATE INDEX IF NOT EXISTS idx_editions_barcode ON library_editions (barcode);
-- Lagt til 2026-12-15 (punkt 354): ALTER TABLE library_editions ADD COLUMN color TEXT;
-- Lagt til 2026-12-15 (punkt 374): ALTER TABLE library_editions ADD COLUMN description/catalog/cert/years/limited TEXT;

-- Bokssett (punkt 354): én utgave med flere filmer, f.eks. «Radical Japan» med seks filmer og én strekkode. Utgaven står
-- under den første filmen (library_editions.library_id); de andre filmene fra samme bibliotek kobles her, i rekkefølge.
CREATE TABLE IF NOT EXISTS edition_films (
  edition_id  INTEGER NOT NULL,     -- library_editions.id
  library_id  INTEGER NOT NULL,     -- library.id (samme eier som filmen utgaven står under)
  ord         INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (edition_id, library_id)
);
CREATE INDEX IF NOT EXISTS idx_edition_films_library ON edition_films (library_id);

-- Filmkveld: admin oppretter kvelder, brukerne legger inn ønsker og stemmer
CREATE TABLE IF NOT EXISTS movie_nights (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  title          TEXT    NOT NULL,
  date           TEXT    NOT NULL,                       -- YYYY-MM-DD
  note           TEXT,
  status         TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  winner_wish_id INTEGER,
  created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  created_by     TEXT                                     -- navnet til den som opprettet kvelden (kan slette den); NULL for eldre kvelder
);
-- Eksisterende database uten kolonnen: ALTER TABLE movie_nights ADD COLUMN created_by TEXT;
CREATE TABLE IF NOT EXISTS wishes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  night_id    INTEGER NOT NULL,
  tmdb_id     INTEGER NOT NULL,
  title       TEXT    NOT NULL,
  year        INTEGER,
  poster_path TEXT,
  username    TEXT    NOT NULL,
  comment     TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (night_id, tmdb_id)
);
CREATE TABLE IF NOT EXISTS wish_votes (
  wish_id  INTEGER NOT NULL,
  username TEXT    NOT NULL,
  PRIMARY KEY (wish_id, username)
);
CREATE INDEX IF NOT EXISTS idx_wishes_night ON wishes(night_id);

-- Påmelding til filmkveld: ett svar per bruker per kveld (yes / maybe / no). Ikke svart = ingen rad.
CREATE TABLE IF NOT EXISTS night_rsvps (
  night_id   INTEGER NOT NULL,
  username   TEXT    NOT NULL,
  status     TEXT    NOT NULL CHECK (status IN ('yes','maybe','no')),
  updated_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (night_id, username)
);

-- Inviterte til filmkveld (punkt 167): én rad per invitert. Ingen rader for en kveld = alle er invitert (alle eldre kvelder).
-- Den som opprettet kvelden er alltid med. Andre ser verken kvelden, varselet eller ønskene (sjekkes i Workeren).
CREATE TABLE IF NOT EXISTS night_invites (
  night_id INTEGER NOT NULL,
  username TEXT    NOT NULL,
  PRIMARY KEY (night_id, username)
);

-- Eget cover for titler uten plakat hos TMDB (admin laster opp; bildet er lite og lagret som base64)
CREATE TABLE IF NOT EXISTS covers (
  library_id INTEGER PRIMARY KEY,                    -- library.id
  mime       TEXT    NOT NULL,                       -- image/jpeg, image/png eller image/webp
  data       TEXT    NOT NULL,                       -- base64
  updated_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Medvirkende til filmene i biblioteket (fra TMDB): søk på skuespillere i Bibliotek og «Vis i biblioteket» fra personsiden
CREATE TABLE IF NOT EXISTS library_people (
  tmdb_id    INTEGER NOT NULL,
  media_type TEXT    NOT NULL DEFAULT 'movie',
  person_id  INTEGER NOT NULL,                       -- TMDB person-id
  name       TEXT    NOT NULL,
  role       TEXT    NOT NULL CHECK (role IN ('director', 'actor', 'photo', 'writer')),
  note       TEXT,                                   -- rollenavn (skuespiller) eller jobb (manus)
  ord        INTEGER NOT NULL DEFAULT 0,             -- rekkefølge hos TMDB
  name_key   TEXT,                                   -- navnet uten aksenter, mellomrom og tegn (searchKey i src/index.ts)
  PRIMARY KEY (tmdb_id, media_type, person_id, role)
);
CREATE INDEX IF NOT EXISTS idx_library_people_person ON library_people (person_id, role);
CREATE INDEX IF NOT EXISTS idx_library_people_name ON library_people (name COLLATE NOCASE);

-- Søkenøkler (lagt til 2026-12-11, punkt 145). Eksisterende database:
--   ALTER TABLE library ADD COLUMN search_key TEXT;
--   ALTER TABLE library_people ADD COLUMN name_key TEXT;
-- Radene uten nøkkel finnes raskt, og nøkkelen nullstilles når tittel eller regissør endres (lages på nytt i Workeren).
CREATE INDEX IF NOT EXISTS idx_library_nokey ON library (id) WHERE search_key IS NULL;
CREATE INDEX IF NOT EXISTS idx_library_people_nokey ON library_people (person_id) WHERE name_key IS NULL;
CREATE TRIGGER IF NOT EXISTS library_key_reset AFTER UPDATE OF title, tmdb_title, director ON library
BEGIN
  UPDATE library SET search_key = NULL WHERE id = NEW.id;
END;

-- «Vil se» (watchlist): filmer en person vil se. Kan ha filmer man har sett; fjernes når filmen blir sett første gang eller ved ny visning (ARBEIDSLOGG 173). Opprettet i D1 2026-12-10.
CREATE TABLE IF NOT EXISTS watchlist (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  tmdb_id     INTEGER NOT NULL,
  media_type  TEXT    NOT NULL DEFAULT 'movie',
  title       TEXT    NOT NULL,
  year        TEXT,
  poster_path TEXT,
  username    TEXT    NOT NULL,
  added_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tmdb_id, media_type, username)
);
CREATE INDEX IF NOT EXISTS idx_watchlist_user ON watchlist (username, added_at DESC);

-- «Å rette»: filmer som ikke ble funnet ved import (Letterboxd). kind: 'list' (list_id, position), 'seen' (rating, dates JSON, seen_at) eller 'want' (added).
-- Slettes når personen velger riktig film eller fjerner raden. Opprettet i D1 2026-12-10.
CREATE TABLE IF NOT EXISTS import_fix (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  username    TEXT    NOT NULL,
  kind        TEXT    NOT NULL,
  name        TEXT    NOT NULL,
  year        INTEGER NOT NULL DEFAULT 0,
  list_id     INTEGER NOT NULL DEFAULT 0,
  position    INTEGER,
  rating      INTEGER,
  dates       TEXT,
  seen_at     TEXT,
  added       TEXT,
  source      TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (username, kind, name, year, list_id)
);

-- Engelske titler fra TMDB (punkt 162). Vis-laget (middleware på GET /api/*) bytter lagrede titler til engelsk og
-- henter dem herfra i stedet for fra TMDB hver gang. Fylles av seg selv; titler eldre enn 180 dager hentes på nytt.
CREATE TABLE IF NOT EXISTS title_en (
  kind       TEXT    NOT NULL CHECK (kind IN ('movie', 'tv')),
  tmdb_id    INTEGER NOT NULL,
  title      TEXT    NOT NULL,
  fetched_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (kind, tmdb_id)
);

-- Sjanger, regissør og spilletid fra TMDB for filmer som ikke er i biblioteket (punkt 180). Brukes av filtrene over listene
-- (Sett, Vil se, egne lister). Fylles av seg selv (15 per innlasting) og med «🏷 Hent sjangre» (admin). genres: «Drama | Crime»
-- (engelske navn som i biblioteket), director: «A|B». En rad med bare fetched_at betyr at TMDB ikke svarte (prøves ikke igjen).
CREATE TABLE IF NOT EXISTS film_info (
  media_type TEXT    NOT NULL CHECK (media_type IN ('movie', 'tv')),
  tmdb_id    INTEGER NOT NULL,
  genres     TEXT,
  director   TEXT,
  runtime    INTEGER,
  countries  TEXT,      -- produksjonsland som ISO-koder «US|GB» ('' = ingen/TMDB svarte ikke, NULL = ikke hentet etter punkt 195)
  language   TEXT,      -- originalspråk, ISO 639-1 («en»)
  vote       REAL,      -- TMDB-snitt 0–10 (NULL uten stemmer)
  votes      INTEGER,   -- antall stemmer på TMDB
  seasons    INTEGER,   -- TV-serier (punkt 248): antall sesonger (NULL = ikke hentet ennå)
  episodes   INTEGER,   -- TV-serier: antall episoder
  fetched_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (media_type, tmdb_id)
);
-- Lagt til 2026-12-12 (punkt 195, statistikk trinn 3):
--   ALTER TABLE film_info ADD COLUMN countries TEXT; ALTER TABLE film_info ADD COLUMN language TEXT;
--   ALTER TABLE film_info ADD COLUMN vote REAL; ALTER TABLE film_info ADD COLUMN votes INTEGER;

-- Mål for året i statistikken (punkt 199): hver person sitt mål for antall filmer og/eller timer i et år.
-- Lagt til 2026-12-12 (SQL i docs/migreringer/2026-12-12-stat-goals.sql).
CREATE TABLE IF NOT EXISTS stat_goals (
  username   TEXT    NOT NULL,
  year       INTEGER NOT NULL,
  films      INTEGER,            -- mål for antall filmer (NULL = ikke satt)
  hours      INTEGER,            -- mål for antall timer (NULL = ikke satt)
  updated_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (username, year)
);

-- Strømmekatalog (punkt 229, TV-serier fra punkt 243): hele utvalget av filmer og TV-serier til hver strømmetjeneste i
-- Norge fra TMDB discover, lagret så «Skjul sette», sortering og flere tjenester samtidig gjelder hele katalogen. Fornyes
-- når den er over ett døgn gammel. media_type er 'movie' eller 'tv' (film og serie kan ha samme tmdb_id).
-- genre_ids er «|28|18|». run_id er starttiden til hentingen som sist så tittelen; eldre rader slettes når en henting er ferdig.
-- Erstatter stream_catalog og stream_sync fra punkt 229 (filmene ble kopiert over, de gamle tabellene slettes etterpå).
CREATE TABLE IF NOT EXISTS stream_titles (
	provider_id INTEGER NOT NULL,
	media_type TEXT NOT NULL DEFAULT 'movie',
	tmdb_id INTEGER NOT NULL,
	title TEXT NOT NULL,
	original_title TEXT,
	year INTEGER,
	release_date TEXT,
	poster_path TEXT,
	genre_ids TEXT,
	lang TEXT,
	popularity REAL,
	vote_average REAL,
	vote_count INTEGER,
	run_id TEXT NOT NULL,
	PRIMARY KEY (provider_id, media_type, tmdb_id)
);
CREATE INDEX IF NOT EXISTS stream_titles_tmdb ON stream_titles (media_type, tmdb_id);

-- Hvor langt hentingen av katalogen til en tjeneste har kommet, for filmer og TV-serier hver for seg
-- (next_page = neste side som skal hentes)
CREATE TABLE IF NOT EXISTS stream_progress (
	provider_id INTEGER NOT NULL,
	media_type TEXT NOT NULL DEFAULT 'movie',
	run_id TEXT NOT NULL,
	next_page INTEGER NOT NULL,
	total_pages INTEGER,
	total_results INTEGER,
	started_at TEXT NOT NULL,
	finished_at TEXT,
	PRIMARY KEY (provider_id, media_type)
);

-- Sjangre rettet av brukerne (punkt 246). Gjelder for alle brukere og overstyrer CLZ og TMDB. Sjangrene skrives også inn i
-- library.genres og film_info.genres, der appen leser dem; denne tabellen sørger for at «Hent filminfo» og CLZ-import ikke
-- skriver over rettelsen. genres: «Drama | Crime» (engelske navn for sjangrene appen kjenner, ellers navnet slik det ble skrevet).
CREATE TABLE IF NOT EXISTS genre_edits (
  media_type TEXT    NOT NULL CHECK (media_type IN ('movie', 'tv')),
  tmdb_id    INTEGER NOT NULL,
  genres     TEXT    NOT NULL,
  edited_by  TEXT    NOT NULL,
  edited_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (media_type, tmdb_id)
);

-- Tagger på filmer (punkt 254): appens egne merkelapper ved siden av sjangrene, f.eks. «Director's cut». Felles for alle brukere.
CREATE TABLE IF NOT EXISTS film_tags (
  media_type TEXT    NOT NULL CHECK (media_type IN ('movie', 'tv')),
  tmdb_id    INTEGER NOT NULL,
  tag        TEXT    NOT NULL,
  added_by   TEXT    NOT NULL,
  added_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (media_type, tmdb_id, tag)
);
CREATE INDEX IF NOT EXISTS film_tags_tag ON film_tags (tag);

-- Sjangre som er flyttet til tagger eller fjernet av admin (punkt 258), f.eks. «Criterion» (et selskap). Gjelder alt som finnes og alt som
-- kommer senere (CLZ-import, TMDB-henting). tag NULL = sjangeren fjernes uten tagg.
CREATE TABLE IF NOT EXISTS genre_rules (
  genre      TEXT PRIMARY KEY COLLATE NOCASE,
  tag        TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Tilgang per bruker (punkt 263): delene av appen admin har slått av for en bruker, f.eks. «library,nights,stats».
-- Ingen rad = full tilgang (alle som fantes før beholder alt). Se src/felles/omrader.ts.
CREATE TABLE IF NOT EXISTS user_access (
  username   TEXT PRIMARY KEY,
  blocked    TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Brukere lagt til av admin i appen (punkt 268), i tillegg til navnene i vars.USERS i wrangler.jsonc. Navn endres eller
-- slettes aldri (karakterer, lister, bibliotek og sett er knyttet til navnet). initials: til 📀-merket, NULL = forbokstavene.
CREATE TABLE IF NOT EXISTS app_users (
  username   TEXT PRIMARY KEY,
  initials   TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- IMDb-karakterer (punkt 295): snitt og antall stemmer fra IMDbs ikke-kommersielle datasett (title.ratings.tsv.gz), hentet
-- hver natt (src/felles/imdb.ts). imdb_ids: TMDB-id → IMDb-id fra TMDB ('' = TMDB har ingen). imdb_ratings: bare titler i
-- imdb_ids og titler med minst 10 000 stemmer (ikke hele datasettet). Raden '_hentet' sier når datasettet sist ble lest
-- (votes = antall rader lagret). Lagt til 2026-12-15 (SQL i docs/migreringer/2026-12-15-imdb.sql).
CREATE TABLE IF NOT EXISTS imdb_ids (
  media_type TEXT    NOT NULL CHECK (media_type IN ('movie', 'tv')),
  tmdb_id    INTEGER NOT NULL,
  imdb_id    TEXT    NOT NULL,
  fetched_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (media_type, tmdb_id)
);
CREATE INDEX IF NOT EXISTS idx_imdb_ids_imdb ON imdb_ids (imdb_id);
CREATE TABLE IF NOT EXISTS imdb_ratings (
  imdb_id    TEXT    PRIMARY KEY,
  rating     REAL    NOT NULL,
  votes      INTEGER NOT NULL,
  updated_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Kjøpeønsker (punkt 378): utgaver man vil kjøpe, se docs/migreringer/2026-12-15-kjopeonsker.sql. «Kjøpt» legger filmen
-- i biblioteket som en utgave og sletter ønsket. Lagt til 2026-12-15.
CREATE TABLE IF NOT EXISTS buy_wishes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  owner       TEXT    NOT NULL,                       -- hvem som ønsker (navn fra brukerlisten)
  media_type  TEXT    NOT NULL DEFAULT 'movie' CHECK (media_type IN ('movie', 'tv')),
  tmdb_id     INTEGER NOT NULL,
  title       TEXT    NOT NULL,
  year        INTEGER NOT NULL DEFAULT 0,
  poster_path TEXT,
  format      TEXT    NOT NULL,                       -- ett format fra FORMATS, f.eks. '4K UHD'
  label       TEXT,                                   -- f.eks. Criterion
  edition     TEXT,                                   -- f.eks. Limited Edition
  priority    INTEGER NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3), -- 1 = høy, 2 = middels, 3 = lav
  max_price   INTEGER,                                -- pristak i kroner
  store       TEXT,                                   -- butikk eller lenke
  note        TEXT,
  added_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_buy_wishes_owner ON buy_wishes (owner, media_type, tmdb_id);

-- Telling av feil i appen (punkt 401). Ikke med i sikkerhetskopien.
CREATE TABLE IF NOT EXISTS app_errors (
	day    TEXT    NOT NULL,
	source TEXT    NOT NULL,
	count  INTEGER NOT NULL DEFAULT 1,
	PRIMARY KEY (day, source)
);
