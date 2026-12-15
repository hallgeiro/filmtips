# Uavhengig av Cloudflare: vurdering og plan

Skrevet 2026-12-15 (ARBEIDSLOGG punkt 369) etter eierens ønske: «Jeg ønsker at appene skal være plattformuavhengige,
slik at dersom jeg vil flytte til andre hostere, så kan jeg det.» **Dette er en vurdering. Ingen kode og ingen D1 er
endret.** Eieren velger fra planen nederst før noe bygges. Samme vurdering for Samler ligger i
`hallgeiro/cd-samling` (`docs/portabilitet.md`). Den eldre flytteplanen til egen server står i [flytting.md](flytting.md);
denne filen erstatter tabellen der.

## Kort svar

Filmtip er allerede nesten flyttbar. Hono kjører likt på Node, Bun og Deno, og D1 er vanlig SQLite. Det som er
Cloudflare-spesifikt, er samlet på få steder. Det største enkeltstykket er chatten (Durable Object med WebSocket).
Det som mangler mest i dag, er **en kopi av alle data utenfor Cloudflare**: alle sikkerhetskopiene ligger i samme
Cloudflare-konto som appen.

## Kartlegging (sjekket i koden 2026-12-15)

| Cloudflare-ting | Hvor | Omfang | Erstatning utenfor Cloudflare |
|---|---|---|---|
| D1 (`c.env.DB`: `prepare/bind/all/first/run/batch`, `res.meta.changes`) | 30 filer i `src/`, ca. 350 kall | Stort i antall, men ett og samme API | Tynt lag `src/plattform/db.ts` som etterligner D1-API-et over `better-sqlite3`/`node:sqlite` (ca. 60 linjer). Resten av koden røres ikke. SQL-en er SQLite (`INSERT OR`, `ON CONFLICT`, `strftime`, `json_*`): Postgres krever omskriving av ca. 100 spørringer, så **SQLite anbefales** |
| R2 `BACKUP` (nattlige kopier, `natt/`, `bilder/`) | `src/ruter/sikkerhetskopi.ts` | 13 kall | Lag `src/plattform/lagring.ts` med `put/get/list/delete` mot S3-kompatibel lagring (R2, Backblaze B2, DigitalOcean Spaces, MinIO) eller en mappe på disk |
| R2 `IMAGES` (bilder av utgaver og box set) | `src/ruter/utgaver.ts`, `sikkerhetskopi.ts` | 15 kall | Samme lag. R2 er selv S3-kompatibel, så bildene kan kopieres ut med vanlige S3-verktøy (`rclone`, `aws s3 sync`) |
| Durable Object `ChatRoom` (WebSocket, hibernation, egen SQLite) | `src/chat.ts`, `src/ruter/chat.ts` | 1 fil | Vanlig WebSocket-server (`ws`/`@hono/node-ws`) med meldingene i en D1/SQLite-tabell `chat_messages`. **Meldingene er ikke med i sikkerhetskopien i dag** |
| Cron Triggers (`scheduled`, 02:17 og 04:41 UTC) | nederst i `src/index.ts`, `wrangler.jsonc` | 2 jobber | `node-cron` i samme prosess, eller systemd-timer/cron som kaller en beskyttet rute |
| `ctx.waitUntil` | `src/index.ts`, `felles/titler.ts`, `felles/bibliotek.ts` | 3 steder | I Node: bare la løftet gå videre (prosessen lever videre) |
| `fetch(…, { cf: { cacheTtl } })` mot TMDB m.fl. | `felles/tmdb.ts`, `felles/matching.ts`, `ruter/legg-til.ts` | 5 steder | `cf` ignoreres utenfor Cloudflare. Uten buffer blir det flere TMDB-kall: legg til en liten minne- eller SQLite-buffer i `tmdb()` |
| `cf-connecting-ip` (innloggingssperre per IP) | `felles/tilgang.ts` | 1 sted | Les `x-forwarded-for` fra egen proxy (Caddy) i stedet |
| `CF_VERSION_METADATA` («ny versjon»-varsel) | `felles/typer.ts`, `ruter/apne.ts` | 1 sted | Git-commit eller byggetid som miljøvariabel |
| Statiske filer (`assets`, `run_worker_first`) | `wrangler.jsonc`, `env.ASSETS` i `src/index.ts` | 1 sted | `serveStatic` fra Hono, eller Caddy direkte fra `public/` |
| Hemmeligheter og `vars` (`USERS`, `INITIALS`) | Cloudflare «Variables and Secrets», `wrangler.jsonc` | – | `.env`-fil / miljøvariabler |
| Domener og HTTPS (custom domains) | `wrangler.jsonc` | 3 domener | DNS til ny vert; Caddy henter sertifikat selv |
| Publisering (Workers Builds fra `main`) | Cloudflare | – | GitHub Action som bygger et Docker-bilde (ghcr.io) og ruller det ut |
| Tester (`@cloudflare/vitest-plugin`, Miniflare) | `vitest.config.ts`, `test/` | 23 testfiler | Kan beholdes. Med laget over kan de også kjøres mot Node-versjonen |

Allerede plattformnøytralt: `crypto.subtle`, `DecompressionStream`, `fetch`, `Request/Response` (alt finnes i Node 22),
og hele klienten i `public/`.

## Plan i tre steg (eieren velger)

### Steg 1: Eksport ut av Cloudflare (minst arbeid, størst nytte nå)

**Valgt av eieren 2026-12-15 og bygget (punkt 371).** Chatmeldingene og årsmålene er med i kopien, og alle tabellene kan gjenopprettes. Kopien utenfor Cloudflare ble enklere enn punkt 3 under: et skript på Droplet-en henter de nattlige kopiene og bildene rett fra R2 med en lesenøkkel (ingen ny rute i appen). Oppskrift: `docs/kopi-utenfor-cloudflare.md` i `hallgeiro/cd-samling`. PIN-ene er fortsatt ikke med. Venter på at eieren setter det opp.

Mål: alle data i åpne formater, også et sted utenfor Cloudflare.

1. **Full eksport for admin**: ny knapp «⬇ Full eksport» som gir én fil med *alle* tabeller (også de som mangler i
   dagens kopi: `title_en`, `film_info`, `stat_goals`, `stream_titles`, `stream_progress`, `imdb_ids`, `imdb_ratings`,
   `login_locks`) og chatmeldingene, som JSON per tabell + `schema.sql`. PIN-ene (`user_pins`) holdes fortsatt utenfor
   filen som lastes ned (sikkerhet), men tas med i kopien til egen server (punkt 3).
2. **Bilder**: liste over alle bilder (`bilder.json`), og filene kan hentes med `rclone` mot R2 (S3-API) eller via en
   beskyttet nedlastingsrute.
3. **Kopi utenfor Cloudflare hver natt**: DigitalOcean Droplet-en som Samler allerede har (discogs-proxy), henter
   eksporten og nye bilder fra en beskyttet rute (egen nøkkel i Secrets) og lagrer dem på disk. Der gjøres JSON om til
   en vanlig **SQLite-fil** (`filmtips.db`) som kan åpnes i hvilket som helst SQLite-verktøy. Behold 30 netter. Ingen
   ny leverandør trengs. (Alternativ: Cloudflare sitt D1-eksport-API, som gir en full `.sql`-dump, men krever et
   API-token på Droplet-en.)
4. **Prøve å lese inn**: en test som leser eksporten inn i tom SQLite og sjekker antall rader per tabell.

Ingen D1-endring for 1, 2 og 4. Punkt 3 krever en ny hemmelighet og et skript på Droplet-en.

### Steg 2: Tynt plattformlag (appen kan kjøre utenfor Cloudflare, men blir der)

1. `src/plattform/` med tre små grensesnitt: `db` (D1-API), `lagring` (put/get/list/delete) og `planlagt` (cron).
   På Cloudflare peker de rett på D1/R2; utenfor på SQLite-fil og S3/disk.
2. `src/server.ts` (Node-oppstart med `@hono/node-server`, statiske filer, cron, WebSocket for chatten).
3. Chatten flyttes fra Durable Object til tabellen `chat_messages` (**D1-endring, spør først**), med vanlig WebSocket
   i Node og Durable Object beholdt som «postkontor» på Cloudflare. Alternativ: enkel henting hvert 5. sekund i
   stedet for WebSocket (mindre kode, litt tregere).
4. `Dockerfile` og `docker-compose.yml` (app + Caddy), og en GitHub-sjekk som starter Docker-versjonen og kjører en
   røyktest, så den ikke råtner.
5. Liten buffer for TMDB i stedet for `cf.cacheTtl`.

Appen kjører fortsatt på Cloudflare etter steg 2; ingenting endres for brukerne.

### Steg 3: Flytting (bare hvis eieren vil)

Se [flytting.md](flytting.md): ny vert (VPS eller en Docker-tjeneste som Fly.io/Railway/Hetzner), les inn siste
eksport, pek DNS, la Cloudflare stå som reserve noen uker.

## Anbefaling

Steg 1 nå (data trygt utenfor Cloudflare, lite arbeid, ingen risiko for appen), deretter steg 2 i en egen runde.
Steg 3 venter til eieren faktisk vil flytte. Samme rekkefølge i Samler, og Droplet-skriptet kan ta begge appene.

## Ikke undersøkt

- Priser hos andre verter.
- Hvor stor bildebøtta `filmtips-bilder` er nå (nylig opprettet, trolig liten).
- Om Cloudflare sitt D1-eksport-API virker for databasen (krever API-token).
