-- Punkt 258: sjangre som flyttes til tagger eller fjernes (admin). Kjøres i D1-konsollen FØR pull requesten slås sammen.
-- Lager bare en ny, tom tabell.
CREATE TABLE IF NOT EXISTS genre_rules (
  genre      TEXT PRIMARY KEY COLLATE NOCASE,
  tag        TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Sjekk: skal gi 0
SELECT COUNT(*) AS n FROM genre_rules;
