-- Punkt 199 (statistikk trinn 4a): mål for året. Kjøres i D1-konsollen FØR koden slås sammen.
CREATE TABLE IF NOT EXISTS stat_goals (
  username   TEXT    NOT NULL,
  year       INTEGER NOT NULL,
  films      INTEGER,
  hours      INTEGER,
  updated_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (username, year)
);
