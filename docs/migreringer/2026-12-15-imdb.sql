-- IMDb-karakterer (punkt 292). Kjøres i D1-konsollen (filmtips) før koden slås sammen. Lager bare to nye tabeller.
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
