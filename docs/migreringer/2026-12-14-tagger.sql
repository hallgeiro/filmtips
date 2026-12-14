-- Punkt 254: tagger på filmer. Kjøres i D1-konsollen (Storage & databases → D1 → filmtips → Console)
-- FØR pull requesten slås sammen (Sett, Vil se, lister og Bibliotek leser tabellen). Lager bare en ny, tom tabell.
CREATE TABLE IF NOT EXISTS film_tags (
  media_type TEXT    NOT NULL CHECK (media_type IN ('movie', 'tv')),
  tmdb_id    INTEGER NOT NULL,
  tag        TEXT    NOT NULL,
  added_by   TEXT    NOT NULL,
  added_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (media_type, tmdb_id, tag)
);
CREATE INDEX IF NOT EXISTS film_tags_tag ON film_tags (tag);
-- Sjekk: skal gi 0
SELECT COUNT(*) AS n FROM film_tags;
