-- Punkt 179: kommentarer på filmer uten anbefaling. Kjøres i D1-konsollen (filmtips) før sammenslåing.
CREATE TABLE IF NOT EXISTS film_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tmdb_id    INTEGER NOT NULL,
  media_type TEXT    NOT NULL DEFAULT 'movie',
  username   TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_film_comments_film ON film_comments (tmdb_id, media_type, created_at);
