-- Punkt 260: tilgang per bruker. Kjøres i D1-konsollen (Storage & databases → D1 → filmtips → Console)
-- FØR pull requesten slås sammen (sikkerhetskopien leser tabellen). Lager bare en ny, tom tabell; ingen rader = alle har full tilgang.
CREATE TABLE IF NOT EXISTS user_access (
  username   TEXT PRIMARY KEY,
  blocked    TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Sjekk: skal gi 0
SELECT COUNT(*) AS n FROM user_access;
