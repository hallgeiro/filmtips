-- Punkt 245: sjangre rettet av brukerne. Kjøres i D1-konsollen (Storage & databases → D1 → filmtips → Console)
-- FØR pull requesten slås sammen. Lager bare en ny, tom tabell; ingen eksisterende data endres.
CREATE TABLE IF NOT EXISTS genre_edits (
  media_type TEXT    NOT NULL CHECK (media_type IN ('movie', 'tv')),
  tmdb_id    INTEGER NOT NULL,
  genres     TEXT    NOT NULL,
  edited_by  TEXT    NOT NULL,
  edited_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (media_type, tmdb_id)
);
-- Sjekk: skal gi 0
SELECT COUNT(*) AS n FROM genre_edits;
