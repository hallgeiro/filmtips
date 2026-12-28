# Når noe går galt med dataene

Skrevet 2026-12-11 (ARBEIDSLOGG punkt 159). Kort oppskrift for eieren, som ikke har terminal. Velg den minste
løsningen som holder.

## 1. Én film eller én liste er feil

Rett den i appen: «Rett match», «Fyll inn manglende», rediger listen osv. Ingen gjenoppretting trengs.

## 2. En del av dataene er borte eller ødelagt (f.eks. biblioteket eller listene)

Bruk gjenopprettingen i appen. Den virker fra mobil eller PC, uten terminal.

1. Logg inn som admin.
2. Finn en kopi fra før uhellet:
   - **Nattlig kopi i skyen:** de siste 30 nettene ligger i R2-bøtta `filmtips-backup` (mappen `natt/`). Last ned
     den du vil ha i Cloudflare-dashbordet: Storage & databases → R2 → filmtips-backup → natt → filen → Download.
   - **Egen kopi:** filen du lastet ned med «💾 Sikkerhetskopi ▾ → ⬇ Last ned».
3. Nederst på siden: «💾 Sikkerhetskopi ▾ → ↺ Gjenopprett…» → velg filen.
4. Kryss av **bare** delene som skal tilbake (f.eks. «Bibliotek» og «Medvirkende (bibliotek)»). Delene du ikke
   krysser av, røres ikke.
5. Skriv GJENOPPRETT og trykk «Gjenopprett». La siden stå åpen til den sier «Ferdig». Medvirkende (over 100 000
   rader) tar flere minutter.

Før noe endres, lagres en ny kopi av alt i `for-gjenoppretting/` i samme R2-bøtte. Angrer du, gjenoppretter du
fra den. Stopper det underveis, kjør det på nytt med samme fil.

Ikke med i kopiene: PIN-kodene (`user_pins`) og innloggingssperrene (`login_locks`). Etter en full gjenoppretting
beholder alle PIN-en sin, siden den tabellen ikke røres.

## 3. Hele databasen er ødelagt, eller du vil tilbake til et bestemt minutt

Cloudflare D1 har **Time Travel**: databasen kan settes tilbake til et hvilket som helst minutt de siste 30 dagene
(Workers Paid). Det overskriver hele databasen, også PIN-er og alt som er gjort etter tidspunktet, men kan angres.
Time Travel finnes bare som kommando (`wrangler d1 time-travel restore filmtips --timestamp=…`) og API, ikke som
knapp i dashbordet. Si fra til Claude med tidspunktet (norsk tid) og hva som skjedde. Claude trenger da et
Cloudflare API-token med D1-tilgang for å gjøre det for deg; ellers må det gjøres fra en maskin med terminal.

## Kopi utenfor Cloudflare

Fra punkt 371 (satt opp og bekreftet av eieren 2026-12-15) henter Droplet-en hos DigitalOcean de nattlige kopiene og bildene hver natt og lager en vanlig SQLite-fil (`/var/lib/kopi/filmtip/filmtip.db`). Oppsett og sjekk: `docs/kopi-utenfor-cloudflare.md` i `hallgeiro/cd-samling`. Chatmeldingene er med i kopiene (feltet `chat`), men legges ikke tilbake av «Gjenopprett».

## Sjekk av og til

- Etter «⬇ Last ned» viser appen hvor mange nattlige kopier som finnes og datoen for den siste. Er den eldre enn et
  par dager, si fra.
- Gjenopprettingen prøves automatisk i testene (`test/sikkerhetskopi.test.ts`) på hver pull request.
- **Full øvelse (punkt 408, 2026-12-22):** `npm run prove:gjenoppretting` fyller en prøvedatabase på størrelse med den
  ekte, tømmer den og gjenoppretter alt fra en kopi, og krever at alt er likt etterpå. Sist kjørt 2026-12-22: 28
  tabeller, 141 582 rader, 9 sekunder. En liten utgave kjøres i «Tester» på hver pull request. Den ekte
  databasen røres ikke.
- **Ekte nattkopi (2026-12-28):** Droplet-en la nattkopien fra 2026-12-28 inn i en tom SQLite-fil (35 tabeller), og tallene stemte med D1 (karakterer 8 380, sett 8 392, listeoppføringer 1 054 lagt til før kopien). Samme dag ble en feil på Droplet-en rettet: omgjøringen gikk tom for minne fra 2026-12-25 og loggen sa likevel at det gikk bra (se `docs/kopi-utenfor-cloudflare.md` i `hallgeiro/cd-samling`, PR #128 og #129 der). Ikke prøvd: å legge en ekte nattkopi tilbake i D1 med «Gjenopprett» (det gjøres bare ved behov).
