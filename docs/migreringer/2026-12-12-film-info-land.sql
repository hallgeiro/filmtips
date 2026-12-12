-- Punkt 195 (statistikk trinn 3): land, originalspråk og TMDB-snitt i film_info.
-- Kjøres i D1-konsollen (Storage & databases → D1 → filmtips → Console) FØR koden slås sammen.
ALTER TABLE film_info ADD COLUMN countries TEXT;
ALTER TABLE film_info ADD COLUMN language TEXT;
ALTER TABLE film_info ADD COLUMN vote REAL;
ALTER TABLE film_info ADD COLUMN votes INTEGER;
