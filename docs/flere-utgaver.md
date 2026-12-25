# Flere utgaver av samme film (bygget i punkt 348)

Skrevet 2026-12-15 (punkt 344). Eierens ønske: «muligheten for forskjellige releaser fra forskjellige
labels», f.eks. Mulholland Drive i 4K UHD fra både Canal+ (StudioCanal) og Criterion, «men forskjellig
innhold og spesifikasjoner». Start i Filmtip, samme idé i Samler senere. Eieren valgte «Ja, bygg forslaget»
2026-12-15; bygget i punkt 348. Endringer fra forslaget: ingen fremmednøkkel (utgavene slettes i koden når filmen
fjernes, og sikkerhetskopien kan legges tilbake i vilkårlig rekkefølge), og gamle data kopieres ikke med SQL: en film
får sin første utgave første gang filmvinduet viser den.

## Slik er det i dag

- Én rad i `library` per film i biblioteket. Feltet `formats` («4K UHD|Blu-ray») og `distributor`
  («Studio Canal») gjelder hele raden, ikke én utgave.
- CLZ-importen slår sammen alle CLZ-rader med samme tittel og år til én rad (`groupClz` i
  `public/js/admin-verktoy.js`): formatene legges sammen, og utgiverne skrives som «A / B» (12 rader har det).
  Skillet mellom utgavene går tapt.
- Mulholland Dr. (id 913) har i dag `4K UHD|Blu-ray`, utgiver «Studio Canal». Criterion-utgaven finnes ikke.
- 27 filmer står to ganger i samme bibliotek med samme TMDB-id, men det er sesonger av TV-serier og ulike
  klipp (Apocalypse Now / Redux, Once Upon a Time in America / Extended). De skal ikke slås sammen automatisk.

## Forslag: ny tabell `library_editions`

Filmen blir stående som én rad i `library` (lister, sett, karakterer, søk og tellinger virker som før).
Hver fysiske utgave blir en rad under den:

```sql
CREATE TABLE IF NOT EXISTS library_editions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  library_id  INTEGER NOT NULL,     -- library.id
  format      TEXT    NOT NULL,     -- '4K UHD', 'Blu-ray', 'DVD', 'Digital' (en kombipakke: '4K UHD|Blu-ray')
  label       TEXT,                 -- utgiver/label: 'Criterion', 'StudioCanal', 'Arrow', 'Second Sight'
  edition     TEXT,                 -- navn på utgaven: 'Criterion Collection #1072', 'Steelbook', 'Limited Edition'
  country     TEXT,                 -- landet utgaven er gitt ut i: 'US', 'UK', 'NO'
  region      TEXT,                 -- 'A', 'B', 'ABC', 'Regionfri'
  discs       INTEGER,              -- antall plater
  released    TEXT,                 -- utgivelsesdato for utgaven (YYYY eller YYYY-MM-DD)
  barcode     TEXT,                 -- EAN/UPC for akkurat denne utgaven
  specs       TEXT,                 -- bilde og lyd, fritekst: 'Dolby Vision, HDR10, DTS-HD MA 5.1, norsk tekst'
  extras      TEXT,                 -- ekstramateriale, fritekst (én ting per linje)
  note        TEXT,                 -- egen merknad
  added_date  TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_editions_library ON library_editions (library_id);
CREATE INDEX IF NOT EXISTS idx_editions_barcode ON library_editions (barcode);
```

Hvorfor slik:
- **Ingen endring i `library`.** Alt som bruker biblioteket i dag, virker uendret. Risikoen er lav.
- **Bilde og lyd og ekstramateriale som fritekst.** Det er ingen kilde vi kan hente det fra automatisk
  (se [fysiske-utgaver.md](fysiske-utgaver.md)), så eieren skriver eller limer inn selv (f.eks. fra
  blu-ray.com). Fritekst er raskest å fylle ut og kan søkes i.
- **Strekkode per utgave.** Strekkodeleseren kan senere treffe riktig utgave, ikke bare filmen.
- `library.formats` og `library.distributor` holdes oppdatert som et sammendrag av utgavene, så merkene
  (4K, Blu-ray) og filtrene i Bibliotek virker som før.

## Eksisterende data

Første gang en film vises i filmvinduet, lages én utgave fra det som står i dag (`format` = `formats`,
`label` = `distributor`, `barcode` = `barcode`). Ingen kopiering av de 6 683 radene i D1 trengs. Rader med «A / B» i utgiver (12 stk.) kan eieren dele i to utgaver for hånd.

CLZ-importen endres så den ikke rører utgaver som er lagt inn eller rettet for hånd. (Om importen skal lage
én utgave per CLZ-rad i stedet for å slå sammen, kan avgjøres senere.)

## Slik ser det ut i appen

- **Filmvinduet:** ny boks «Utgaver» med ett kort per utgave: format, label, utgavenavn, land/region,
  plater, og «Bilde og lyd» og «Ekstramateriale» som kan foldes ut. Knappen «+ Legg til utgave» og
  «Rediger» / «Slett» per utgave (bare eieren av biblioteket).
- **Bibliotek:** uendret i første omgang. Antall per format («4K ×2») og filteret «Label» (Criterion, Arrow …)
  kan komme senere.
- **Hjelp-siden** og `docs/bruksanvisning.md` oppdateres når det er bygget.

## Samler senere

Samme mønster i `hallgeiro/cd-samling`: albumet er én rad, utgavene (CD, vinyl, label, katalognummer,
land, år) under. Discogs har allerede utgaver («releases»), så der kan mye hentes automatisk.

## Box set og farge (punkt 354)

Eieren 2026-12-15 («Ja, begge deler»), etter skjermbilder fra CLZ av «Radical Japan: Survival and Desire» (seks filmer,
én strekkode). Utgaven står under den første filmen, og de andre filmene fra samme bibliotek kobles i tabellen
`edition_films (edition_id, library_id, ord)`. Alle filmene viser utgaven med filmlisten. Kolonnen
`library_editions.color` har «Farge», «Svart-hvitt» eller «Farge og svart-hvitt».

## Box set som eget valg (punkt 356)

Eieren syntes det var vanskelig å legge til filmer fra redigeringsskjemaet. Nå er det en egen knapp «Legg i box set»
i Utgaver: velg et box set i biblioteket eller lag et nytt. Appen spør også etter «Legg til i mitt bibliotek».
Et box set kjennes på at det har rader i `edition_films`; filmen det står under har en merkerad med `ord` 0.

## Bilder (punkt 358)

Forside, bakside og andre bilder per utgave og box set. Lagres i R2-bøtta `filmtips-bilder` (binding `IMAGES`) som
`utgaver/<utgave-id>/<type>-<tid>.jpg`; listen leses fra R2, så ingen D1-tabell trengs. Fra punkt 360 kopieres nye bilder hver
natt til sikkerhetskopibøtta `filmtips-backup` under `bilder/`.

## Box set som egen enhet (punkt 370)

Eieren 2026-12-15: et box set skal være sin egen enhet, ikke vises som filmen det står under. Box set-raden i Bibliotek
(Box set-filteret) viser forsiden og navnet og åpner et eget box set-vindu med forsiden som hovedbilde, opplysningene,
bildene og filmene (trykk åpner filmen, × går tilbake til box setet). I filmvinduet åpner «Åpne box set» det samme vinduet.
Datamodellen er uendret: `library_editions.library_id` er bare et internt anker. Navn, label og filmliste endres fortsatt
med blyanten under Utgaver i en av filmene. En egen tabell for box set uten anker kan vurderes senere (krever D1-endring).

## Mer informasjon på box set (punkt 374)

Nye kolonner i `library_editions` (kjørt i D1 2026-12-15 etter eierens ja): `description`, `catalog`, `cert`, `years`, `limited`.
Box set-vinduet viser omtale, faktaboks og ekstramateriale som liste, og har «Rediger box set» for eieren.

## Forenklet (punkt 433, 2026-12-25)

Eieren ba om fem forslag til forenkling og svarte «Gjør alt»:

1. **Én knapp** «＋ Legg til utgave» med valgene Fra label, Fra butikklenke, Skriv selv og Box set du har.
2. **Ett skjema** for utgaver og box set (`utgaveSkjema` i `public/js/utgaver.js`), med de vanligste feltene øverst og resten
   under «Flere detaljer». Butikklenken er et eget felt; en ny lenke henter tekst og bilder ved lagring.
3. **Ingen tomme utgaver:** formater uten utgave vises som virtuelle utgaver (`id: 0, virtual: true`) og blir rader først når
   de trengs (`POST /api/library/:id/editions/materialize`). `syncLibrary` beholder formater uten utgave. De gamle tomme radene
   ryddes i egen pull request (punkt 434).
4. **Box set:** alt endres i box set-vinduet, også filmene. Box setet flyttes til en annen film når filmen det står under tas
   ut eller fjernes. Gamle CLZ-box set (`collection = 1`) gjøres om med `POST /api/library/:id/to-boxset`. En egen
   box set-tabell er vurdert og ikke laget: ankeret er usynlig for brukeren nå, og tabellen ville kreve flytting av R2-bilder,
   utlån og mange spørringer.
5. **Henting om natten:** `nattButikk` etter sikkerhetskopien; knappene «Hent fra butikkene» er borte.
