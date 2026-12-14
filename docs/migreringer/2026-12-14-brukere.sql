-- Punkt 268: brukere lagt til i appen. Kjøres i D1-konsollen (Storage & databases → D1 → filmtips → Console)
-- FØR pull requesten slås sammen (sikkerhetskopien leser tabellen). Lager bare en ny, tom tabell.
CREATE TABLE IF NOT EXISTS app_users (
  username   TEXT PRIMARY KEY,
  initials   TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Sjekk: skal gi 0
SELECT COUNT(*) AS n FROM app_users;
