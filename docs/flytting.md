# Flytteplan: fra Cloudflare til egen server (f.eks. VPS hos Gigahost)

**Oppdatert kartlegging og plan (2026-12-15):** se [portabilitet.md](portabilitet.md). Tabellen under er fra 2026-12-09 og mangler bildebøtta `IMAGES`, chatten (Durable Object) og nattjobben for IMDb.

Skrevet 2026-12-09 etter spørsmål fra eieren («ikke nå, men kanskje senere»). **Ingenting er gjort ennå.** Planen beskriver hva som må til, så neste økt kan starte direkte. Sjekk koden mot planen før start; tallene under gjelder 2026-12-09.

## Kort svar

Flytting er mulig. Appen er Hono (kjører også på Node.js) med SQLite (D1 er SQLite). Det som er Cloudflare-spesifikt, er få og avgrensede steder i `src/index.ts`.

## Hva som er bundet til Cloudflare i dag

| I dag | På egen server | Hvor i koden | Arbeid |
|---|---|---|---|
| Worker (`export default { fetch, scheduled }`) | Node.js med `@hono/node-server` | nederst i `src/index.ts` | Liten ny oppstartsfil (`server.ts`) |
| D1 (`c.env.DB`: `prepare`, `bind`, `all`, `first`, `run`, `batch`) | SQLite-fil via `better-sqlite3` | ca. 158 steder, alle samme API | Tynn mellomdel som etterligner D1-API-et (ca. 50 linjer), så resten av koden er uendret |
| R2 (`c.env.BACKUP`: `put`, `list`, `get`, `delete`) | Mappe på disk (`/var/lib/filmtips/backup`) | «Sikkerhetskopi» og «Gjenoppretting» | Liten mellomdel med samme fire metoder |
| Cron Trigger (`scheduled`, `wrangler.jsonc`) | `cron`/systemd-timer som kaller nattlig kopi | `nightlyBackup` | Lite |
| `fetch(..., { cf: { cacheTtl ... } })` mot TMDB m.fl. | `cf` ignoreres i Node; uten buffer blir det flere TMDB-oppslag | 5 steder (`tmdb()`, OMDb/Wikidata, strekkode, JustWatch) | Enkel minnebuffer med levetid i `tmdb()` |
| Statiske filer (`ASSETS`, `public/`) | `serveStatic` i Hono, eller Caddy direkte | `app.notFound` | Lite |
| Hemmeligheter (Cloudflare «Variables and Secrets») | `.env`-fil som bare tjenesten kan lese | `Bindings` | `APP_PASSWORD`, `ADMIN_PASSWORD`, `TMDB_API_KEY`, `OMDB_API_KEY`, `USERS` |
| Domene og HTTPS (custom domain i Cloudflare) | Caddy med automatisk Let's Encrypt | `wrangler.jsonc` → DNS | DNS for `filmtips.hallgeirolsen.com` peker til VPS-ens IP |

## Data

- **Alt unntatt PIN-er:** sikkerhetskopifilen (Admin → «⬇ Sikkerhetskopi», JSON) leses inn i SQLite med et lite skript (samme logikk som «Gjenopprett»).
- **PIN-er (`user_pins`):** hentes ut fra D1 på flyttedagen (Claude kan lese tabellen via Cloudflare-verktøyet), så ingen må lage ny PIN. Filen med PIN-hasher skal ikke lagres andre steder enn på serveren.
- **Medvirkende (`library_people`):** hentes på nytt med «Hent medvirkende», eller eksporteres fra D1 samme dag.
- **Egne cover (`covers`):** er med i sikkerhetskopien.
- Skjemaet står i `schema.sql` (kjøres først i den nye databasen).

## Oppsett av virtuell server

1. **VPS:** minste størrelse holder (1 vCPU, 1–2 GB minne, 20 GB disk). Databasen er rundt 10 MB (2026-12-09). Ubuntu 24.04 LTS. Velg datasenter i Norge.
2. **Tilgang:** innlogging med SSH-nøkkel, passordinnlogging av, egen bruker med `sudo` (ikke root). Krever terminal: Macen hjemme, ikke jobb-PC-en.
3. **Brannmur:** `ufw` som bare åpner 22 (SSH), 80 og 443.
4. **Oppdateringer:** `unattended-upgrades` for automatiske sikkerhetsoppdateringer.
5. **Programvare:** Node.js 22 LTS, Caddy (webserver og HTTPS), SQLite.
6. **Appen:** egen systembruker `filmtips`, koden i `/opt/filmtips`, databasen i `/var/lib/filmtips/filmtips.db`, `.env` med rettighet 600. Kjører som systemd-tjeneste (`Restart=always`), Caddy videresender `filmtips.hallgeirolsen.com` til `localhost:3000`.
7. **Sikkerhetskopi:** hver natt `sqlite3 .backup` til `/var/lib/filmtips/backup` (behold 30), og kopi **et annet sted** (Google Drive via `rclone`, eller annen lagringstjeneste). Uten kopi utenfor serveren går alt tapt hvis serveren går tapt.
8. **Publisering:** i dag publiserer Cloudflare automatisk fra `main`. På egen server trengs en erstatning: enten en GitHub Action som logger inn med SSH-nøkkel og kjører `git pull && npm ci && systemctl restart filmtips`, eller et skript eieren kjører selv.
9. **Overvåking:** enkel oppetidsjekk (f.eks. en gratis tjeneste som sjekker forsiden og sender e-post), og varsel ved full disk.

## Fremgangsmåte på flyttedagen

1. Lag og test Node-versjonen på en gren (mellomdel for D1 og R2, `server.ts`, minnebuffer for TMDB). Kjør den lokalt mot en kopi av dataene.
2. Sett opp VPS-en (punktene over) og installer appen.
3. Ta en fersk sikkerhetskopi, hent `user_pins` og `library_people` fra D1, og les alt inn på serveren.
4. Sjekk på serverens IP-adresse (eller et testnavn) at innlogging, bibliotek, lister og filmkveld virker.
5. Sett appen i Cloudflare i «bare lesing» (eller avtal at ingen bruker den) mens DNS flyttes, så ingen data går tapt mellom kopien og byttet.
6. Pek DNS for `filmtips.hallgeirolsen.com` til VPS-en. Caddy henter sertifikat automatisk.
7. La Cloudflare-versjonen og D1 stå urørt noen uker som reserve før de slettes.

## Fordeler og ulemper

- **For:** data i Norge hos norsk leverandør, full kontroll, ingen grenser per forespørsel (D1-grenser, CPU-tid).
- **Mot:** drift, sikkerhetsoppdateringer, sikkerhetskopi og overvåking blir eierens ansvar; krever terminal; automatisk publisering må settes opp på nytt. Cloudflare-oppsettet i dag krever nesten ikke vedlikehold.
- **Pris:** sjekk leverandørens priser på flyttetidspunktet (ikke undersøkt).

## Alternativ uten egen server

Vil man bare ha dataene i Norge eller mindre avhengighet av én leverandør, er det enklere å beholde Cloudflare og ta sikkerhetskopiene (lokal fil og nattlig kopi) til et sted man selv kontrollerer, f.eks. Google Drive.
