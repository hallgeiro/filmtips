# Driftsveiledning

For den som skal drifte eller endre Filmtip uten hjelp fra Claude. Skrevet 2027-01-02 ut fra koden og dokumentasjonen i repoet. Ingen har gått gjennom alle trinnene ennå, så rett det som ikke stemmer.

Appen bruker ikke Claude når den kjører. Koden er lest gjennom 2027-01-02, og det finnes ingen kall til Claude eller andre KI-tjenester i den.

## Hva appen består av

| Del | Hvor | Hva skjer hvis den er borte |
|---|---|---|
| Appen og tjeneren | Cloudflare Worker `filmtips` | Appen kan ikke åpnes |
| Data | Cloudflare D1 `filmtips` | Data må hentes fra en kopi |
| Chatten | Durable Object i samme Worker | Meldingene er borte fra appen, men ligger i nattkopien |
| Nattkopi | R2 `filmtips-backup` | Ingen nye kopier. Appen virker |
| Bilder av utgaver | R2 `filmtips-bilder` | Bildene mangler. Kopi ligger i nattkopien og på serveren hos DigitalOcean |
| Kopi utenfor Cloudflare, og strekkodeoppslag | Server hos DigitalOcean, felles med Samler | Kopien utenfor Cloudflare stopper, og strekkodeoppslag får mindre kvote |
| Koden | GitHub `hallgeiro/filmtips` | Appen virker, men kan ikke endres |
| Domenet `filmtip.fun` | Cloudflare | Den gamle adressen filmtips.hallgeirolsen.com virker så lenge det domenet er fornyet |

## Det eieren må ha selv

Lagre dette i en passordbehandler, aldri i koden eller i en chat:
- innlogging med totrinn og reservekoder til Cloudflare og GitHub
- innlogging til DigitalOcean
- `APP_PASSWORD` (signerer innlogginger), `ADMIN_PASSWORD`, `TMDB_API_KEY`, `OMDB_API_KEY` og `UPC_PROXY_KEY`. De ligger i Cloudflare under Settings, Variables and Secrets, og kan ikke leses ut igjen der
- Andre tjenester appen bruker: TMDB (filmdata, nødvendig), OMDb, IMDb sine datafiler og UPCitemdb

Alle appene til eieren ligger på den samme Cloudflare-kontoen. Mister du den kontoen, mister du alle samtidig. Bruk totrinnsinnlogging, og ta vare på reservekodene.

## Hver måned

- Åpne Nattrapport i admin. Alt skal være grønt.
- Se til serveren hos DigitalOcean: [driftsveiledningen for Samler](https://github.com/hallgeiro/cd-samling/blob/main/docs/drift.md) (privat repo).
- Se at domenet fornyes av seg selv, og at betalingskortet i Cloudflare ikke går ut.

## Hente data tilbake

| Hva har skjedd | Gjør dette |
|---|---|
| Én film eller liste er feil | Rett den i appen |
| En del av dataene er borte | Admin, Sikkerhetskopi, «Gjenopprett». Følg [gjenoppretting.md](gjenoppretting.md), punkt 2 |
| Hele databasen er feil | Time Travel, se under |
| Cloudflare er borte | Bruk kopien på serveren hos DigitalOcean, og følg [flytting.md](flytting.md) |

**Time Travel** setter hele databasen tilbake til et tidspunkt. Alt som er ført etterpå, går tapt. Det går 30 dager tilbake på den betalte planen og 7 dager på gratisplanen. Det krever en terminal der du er logget inn med `npx wrangler login`:

```
npx wrangler d1 time-travel info filmtips --timestamp=2027-01-02T08:00:00Z
npx wrangler d1 time-travel restore filmtips --timestamp=2027-01-02T08:00:00Z
```

Tidspunktet er i UTC. Norsk tid er én time foran om vinteren og to om sommeren.

## Endre appen

1. Lag en gren på GitHub. Endre koden.
2. Kjør testene: `npm ci`, `npm run typecheck` og `npm test`.
3. Åpne en pull request mot `main`, og vent til sjekken «Tester» er grønn.
4. Slå sammen. Cloudflare legger ut `main` av seg selv i løpet av noen minutter. Se under Deployments at det gikk bra.

**Endre databasen:** legg en ny liste nederst i `ENDRINGER` i `src/felles/skjema.ts`, og fingeravtrykket i `test/skjema.test.ts`. Endre aldri en som er lagt ut. Ta en kopi først.

## Når noe er galt

| Det du ser | Gjør dette |
|---|---|
| «Nattkopien mangler» eller «Ingen nattjobber har kjørt» | Last ned en kopi med «Sikkerhetskopi» med en gang. Åpne så Cloudflare, Workers & Pages, `filmtips`, Settings, og se at Cron Triggers står der. Se etter feil under Logs. Legg ut på nytt ved å trykke Retry på siste bygg |
| Filmsøk gir ingenting | TMDB er nede, eller `TMDB_API_KEY` er sperret. Lag en ny nøkkel hos TMDB og bytt den i Cloudflare |
| En bruker har glemt PIN | Admin, Tilgang, nullstill PIN |
| Alle er logget ut | `APP_PASSWORD` er byttet. Det er ufarlig, alle logger inn på nytt |
| Appen ble ødelagt av en ny versjon | Cloudflare, Workers & Pages, velg appen, Deployments, de tre prikkene ved den forrige versjonen, og Rollback. Det endrer bare koden, ikke dataene. Rett så feilen i GitHub, ellers kommer den tilbake ved neste utlegging |
| Noe annet feiler på tjeneren | Cloudflare, Workers & Pages, velg appen, Logs |

## Kilder

- [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
- [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [Rulle tilbake en Worker](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
