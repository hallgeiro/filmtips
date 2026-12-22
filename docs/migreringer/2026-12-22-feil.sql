-- Telling av feil i appen (punkt 401). Kjøres i D1-konsollen for «filmtips».
CREATE TABLE IF NOT EXISTS app_errors (
	day    TEXT    NOT NULL,
	source TEXT    NOT NULL,
	count  INTEGER NOT NULL DEFAULT 1,
	PRIMARY KEY (day, source)
);
