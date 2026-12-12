-- Punkt 180: sjanger, regissør og spilletid fra TMDB for filmer som ikke er i biblioteket (filtrene over listene).
-- Kjøres i D1-konsollen (filmtips) før sammenslåing. Endrer ingen eksisterende tabeller.
CREATE TABLE IF NOT EXISTS film_info (
  media_type TEXT    NOT NULL CHECK (media_type IN ('movie', 'tv')),
  tmdb_id    INTEGER NOT NULL,
  genres     TEXT,
  director   TEXT,
  runtime    INTEGER,
  fetched_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (media_type, tmdb_id)
);
