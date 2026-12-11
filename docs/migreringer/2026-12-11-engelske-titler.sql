-- Engelske titler lagret i D1 (ARBEIDSLOGG punkt 162). Kjøres i D1-konsollen FØR koden slås sammen.
-- Bare en ny, tom tabell; ingen eksisterende data endres. Fylles av seg selv når filmene vises.
CREATE TABLE IF NOT EXISTS title_en (
  kind       TEXT    NOT NULL CHECK (kind IN ('movie', 'tv')),
  tmdb_id    INTEGER NOT NULL,
  title      TEXT    NOT NULL,
  fetched_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (kind, tmdb_id)
);
