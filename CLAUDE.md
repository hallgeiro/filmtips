# Prosjektkontekst for Claude

**Filmtips** er en ikke-kommersiell filmapp for familie og venner (anbefalinger, bibliotek,
lister, «sett», filmkveld). Cloudflare Worker (Hono, TypeScript) + D1 + vanlig JS i `public/`.
Struktur, API-ruter, valg og historikk: [ARBEIDSLOGG.md](ARBEIDSLOGG.md). Les den før større
endringer, og legg nye punkter i kronologien når noe endres. Oppsett: [README.md](README.md).
Status, arbeidsregler, lærdom og oppstartsprompt: [docs/sesjonsnotat.md](docs/sesjonsnotat.md). **Les først.**
Plan for eventuell flytting til egen server: [docs/flytting.md](docs/flytting.md).
Drift uten Claude: [docs/drift.md](docs/drift.md). Oppdater den når tjenester, hemmeligheter, nattjobber, kopier eller publisering endres.

Live: <https://filmtip.fun> (fra punkt 214; appen heter «Filmtip» for brukerne) og <https://filmtips.hallgeirolsen.com>. Språk i appen, kommentarer og dokumentasjon: norsk bokmål.

## Dokumentasjon (gjelder alltid i dette repoet)

Samme regler som i `hallgeiro/om-sorg`. Eieren ønsker dette hver gang:

- **Dokumenter underveis, i samme commit som endringen:** nytt punkt i kronologien i
  `ARBEIDSLOGG.md`, `src/felles/skjema.ts` ved databaseendring, og `docs/sesjonsnotat.md` etter en større
  endring og alltid ved slutten av en økt («Status nå», «Hva som ikke er testet», «Bestemt for
  neste økt», «Lærdom»).
- **Oppsummering ved hver pause og slutt på økta (eieren 2026-12-15, «gjør dette alltid»):** skriv
  «Oppsummering <dato>» øverst i `docs/sesjonsnotat.md` (live i dag med PR-numre, hva som gjenstår for
  eieren, neste steg, lærdom), og oppdater Hjelp-siden (`public/hjelp.html`) når noe synlig er endret.
- **Hold notatet kort (fra 2026-12-22):** behold de to nyeste oppsummeringene, og flytt eldre uendret til
  `docs/arkiv/` (nyeste øverst).
- **Hold oppstartsprompten nederst i `docs/sesjonsnotat.md` oppdatert**, slik at neste økt kan
  fortsette uten å spørre om det samme igjen.
- Skriv aldri at noe er dokumentert eller gjort uten at det er det. Skriv «virker live» først
  når eieren har bekreftet det. Si ærlig hva som ikke er testet.

## Arbeidsmåte

Eieren bestemmer, Claude implementerer og sier fra når noe virker feil. Vis en plan før
endringer i mange filer. Ikke skriv om git-historikken.

**Publisering – alltid denne veien.** Eieren har ikke terminal på jobb-PC-en og publiserer
aldri med `wrangler deploy` selv. Foreslå det heller ikke.

1. Arbeid på en gren (aldri rett på `main`). Test, commit og push grenen.
2. Åpne en pull request mot `main`. `gh pr create` virker ikke (GraphQL er blokkert); bruk
   `gh api repos/hallgeiro/filmtips/pulls -f title=… -f head=… -f base=main -f body=…`.
3. Si fra til eieren, med lenke, og spør «Skal jeg slå sammen?». **Først når eieren svarer ja i
   chatten** slår Claude sammen med
   `gh api -X PUT repos/hallgeiro/filmtips/pulls/<n>/merge -f merge_method=merge` og går til
   punkt 5. Aldri uten ja, og Claude pusher aldri
   direkte til `main`. Eieren kan fortsatt trykke «Merge pull request» selv.
4. Cloudflare Workers Builds publiserer automatisk når `main` endres.
5. Etter sammenslåing: sjekk at siden er live, f.eks. en endret fil på
   <https://filmtips.hallgeirolsen.com> med `?sjekk=<tall>` bak adressen for å komme rundt
   hurtigbufring. Byggestatus står i GitHub-sjekken «Workers Builds».

**Databaseendringer (D1) kjører Workeren selv (punkt 403).** Legg en ny liste med SQL-setninger nederst i
`ENDRINGER` i `src/felles/skjema.ts` og fingeravtrykket i `test/skjema.test.ts`. Endre aldri en publisert endring,
og ikke `schema.sql`. Endringen kjøres ved første forespørsel etter publisering, så eieren trenger ikke lime inn SQL.
Sammenslåingen er derfor det som endrer databasen: **spør alltid før du slår sammen en slik pull request**, si hva
SQL-en gjør, og si fra om den sletter eller skriver om data (da: sikkerhetskopi først). Nye tabeller med brukerdata
skal også inn i `BACKUP_TABLES` i `src/ruter/sikkerhetskopi.ts`.
**Fast regel (eieren 2026-12-11, utvidet 2026-12-15):** En pull request som *bare* endrer dokumentasjon
(`.md`-filer) kan Claude slå sammen uten å spørre. **Fra 2026-12-15** kan Claude også slå sammen kodeendringer
uten å spørre når testene er grønne og pull requesten ikke endrer D1. Spør fortsatt (punkt 3) når pull
requesten trenger en D1-endring, eller når det har vært diskusjon eller usikkerhet rundt løsningen.
**Erfaringer med arbeidsmåten:** Grenbygg i Cloudflare er slått av 2026-12-11 (eieren, Settings → Build
→ Branch control); bare `main` bygges, så pull requests skal ikke lenger få et rødt «Workers Builds». Eieren kan slå sammen en pull request mens Claude
fortsatt jobber, og alt som pushes til grenen etterpå havner ikke på `main`. Sjekk
`gh api repos/hallgeiro/filmtips/pulls/<n> --jq .merged` før en ny push, og lag ellers en ny gren
fra `origin/main` og en ny pull request.

Hemmeligheter (`TMDB_API_KEY`, `ADMIN_PASSWORD` m.fl.) settes under Settings → Variables and
Secrets (Runtime), aldri i koden – repoet er offentlig.
