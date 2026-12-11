-- Sperre ved feil innlogging (ARBEIDSLOGG punkt 152). Kjøres i D1-konsollen FØR koden slås sammen.
-- Bare en ny, tom tabell; ingen eksisterende data endres.
CREATE TABLE IF NOT EXISTS login_locks (
  key          TEXT PRIMARY KEY,
  failed       INTEGER NOT NULL DEFAULT 0,
  rounds       INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);
