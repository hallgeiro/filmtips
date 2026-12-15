-- Kjøpeønsker (punkt 378, F-B): utgaver man vil kjøpe. Én rad per ønsket utgave. Bare en ny tabell; ingenting
-- eksisterende endres. Kjøres i D1-konsollen (filmtips) før koden slås sammen.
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
