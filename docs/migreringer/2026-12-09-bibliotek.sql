-- Ombygging av biblioteket 2026-12-09 (ARBEIDSLOGG punkt 89). Kjøres i D1-konsollen (eller av Claude) FØR koden slås sammen.
-- Alle rader beholder id og alle verdier (manuelle rettinger, treff, egne cover og sammenslåtte formater).

-- 1. Sikkerhetskopi av biblioteket slik det er nå (kan slettes når alt er sjekket: DROP TABLE library_backup_20261209;)
CREATE TABLE library_backup_20261209 AS SELECT * FROM library;

-- 2. Ny tabell uten UNIQUE (title, year), med source_title, manual og people_at
CREATE TABLE library_new (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  year        INTEGER NOT NULL DEFAULT 0,
  formats     TEXT    NOT NULL,
  genres      TEXT,
  runtime     INTEGER,
  director    TEXT,
  distributor TEXT,
  added_date  TEXT,
  tmdb_id     INTEGER,
  tmdb_title  TEXT,
  poster_path TEXT,
  barcode     TEXT,
  media_type  TEXT    NOT NULL DEFAULT 'movie',
  collection  INTEGER NOT NULL DEFAULT 0,
  director_sort TEXT,
  match       TEXT    NOT NULL DEFAULT 'none' CHECK (match IN ('exact', 'fuzzy', 'none')),
  source_title TEXT,
  manual      INTEGER NOT NULL DEFAULT 0,
  people_at   TEXT
);
INSERT INTO library_new (id, title, year, formats, genres, runtime, director, distributor, added_date, tmdb_id, tmdb_title, poster_path, barcode, media_type, collection, director_sort, match, source_title, manual, people_at)
  SELECT id, title, year, formats, genres, runtime, director, distributor, added_date, tmdb_id, tmdb_title, poster_path, barcode, media_type, collection, director_sort, match, title, 0, NULL FROM library;

-- 3. Merk rader som er rettet for hånd (Small Axe-titlene og egne cover), og husk Plex-tittelen til Lovers Rock
UPDATE library_new SET manual = 1 WHERE id IN (6672, 6673, 6674) OR poster_path LIKE '/api/cover/%';
UPDATE library_new SET source_title = '2020 Alex Wheatle Steve McQueen Small Axe Project 4 of 5' WHERE id = 6672;
UPDATE library_new SET source_title = '2020 Lovers Rock Steve McQueen Small Axe Project 2 of 5' WHERE id = 6673;
UPDATE library_new SET source_title = '2020 Mangrove Steve McQueen Small Axe Project 1 of 5' WHERE id = 6674;

-- 4. Bytt tabellene og lag indeksene på nytt
DROP TABLE library;
ALTER TABLE library_new RENAME TO library;
CREATE INDEX IF NOT EXISTS idx_library_tmdb ON library (tmdb_id);
CREATE INDEX IF NOT EXISTS idx_library_title ON library (title COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_library_title_year ON library (title, year);
CREATE INDEX IF NOT EXISTS idx_library_barcode ON library (barcode);

-- 5. Medvirkende
CREATE TABLE IF NOT EXISTS library_people (
  tmdb_id    INTEGER NOT NULL,
  media_type TEXT    NOT NULL DEFAULT 'movie',
  person_id  INTEGER NOT NULL,
  name       TEXT    NOT NULL,
  role       TEXT    NOT NULL CHECK (role IN ('director', 'actor', 'photo', 'writer')),
  note       TEXT,
  ord        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tmdb_id, media_type, person_id, role)
);
CREATE INDEX IF NOT EXISTS idx_library_people_person ON library_people (person_id, role);
CREATE INDEX IF NOT EXISTS idx_library_people_name ON library_people (name COLLATE NOCASE);
