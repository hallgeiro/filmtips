# Sesjonsnotat

Skrevet 2026-12-09, sist oppdatert ved slutten av økta 2026-12-17 (se «Oppsummering 2026-12-17» øverst); før det 2026-12-15 (punkt 268–333, PR #251–297: Hjelp-side, Stream, Søk med sjanger/tagg/IMDb, 14 felles sjangre, referanselister, IMDb-karakterer, admin-passord). Les «Oppsummering 2026-12-15» rett under «Start her» først. Eieren tok pause her. Formålet er at neste økt (som ikke husker denne) kan fortsette uten å spørre om det samme igjen. Les «Start her neste sesjon», «Status nå» og «Bestemt for neste økt» først. Full kronologi og API-oversikt står i [../ARBEIDSLOGG.md](../ARBEIDSLOGG.md).

## Nytt 2026-12-22: forslag fra fiskeappen

**Live:** sjekk etter publisering (PR #374, punkt 400), kortere notat (PR #375, eldre stoff i [arkiv/](arkiv/sesjonsnotat-2026-12.md)) og feilfanger (PR #376, punkt 401). Tabellen `app_errors` ble laget i D1 før sammenslåing etter eierens ja. «Publisert og svarer» ble grønn. **Ikke testet:** telefon, feilmeldingen i en ekte nettleser og visningen «Feil i appen» på skjerm. **Ikke bekreftet av eieren.** Nattlig databasekopi for fiskeappen står i to do-listen der (karmoy PR #173).

**Nettlesertester** (punkt 402, PR #378): slått sammen, kjører i «Tester». **Nummererte databaseendringer** (punkt 403): egen pull request, venter på eierens ja. Etter sammenslåing: sjekk at `schema_version` i D1 har `nr = 1`. **Lærdom:** `wrangler` finnes ikke lokalt i Claude sin økt; nettlesertesten kan prøves mot en falsk server med `FILMTIP_ADRESSE`.

## Nytt 2026-12-21: formatraden i andres bibliotek (punkt 399)

Når man byttet til en annens bibliotek, viste formatraden (4K UHD, Blu-ray, DVD, Fil) fortsatt tallene fra det forrige biblioteket, så knappene så ut til å ikke virke. Rettet i `loadFormatCounts` (biblioteket er nå med i nøkkelen). Ingen D1-endring. Live (PR #372), **bekreftet av eieren 2026-12-21** («Testet, virker nå»). Se ARBEIDSLOGG 399.

## Start her neste sesjon: Oppsummering 2026-12-17 (punkt 393–398, PR #359–#368)

Eieren avsluttet for dagen 2026-12-17. Les dette først, så «Oppsummering 2026-12-15 kveld» lenger ned.

**Live i dag (slått sammen etter eierens ja, «Tester» og «Workers Builds» grønne):**
- Stream fornyes om natten (nattjobb `53 0-5 * * *` UTC, 600 sider per kjøring), nettleseren henter bare kataloger over tre døgn, og lista blir stående mens noe hentes (punkt 393, PR #359).
- Alle formatmerker ser ut som 4K-merket (punkt 394, PR #361).
- Medvirkende rett under plakaten i filmvinduet (punkt 395, PR #362).
- Filmvinduet etter skisse A: svarte merker, like knapper i to kolonner, liten lukket Utgaver-linje med forsider, mindre lysegrønt i lyst utseende (punkt 396, PR #364).
- IMDb-merket beholder gul farge overalt (punkt 397, PR #367).
- Designprofilen er felles med Samler: `docs/profil.md` (PR #366), Samler fulgte etter (cd-samling #87, #88).

**Bekreftet av eieren:** Stream gikk raskt igjen etter at katalogene var hentet («Det går raskt nå»).

**Ikke testet live:** ingen av endringene er sett på filmtip.fun fra økta (vertsnavnet er ikke tillatt i nettverket); testet med Playwright og falskt API. Nattjobben har ikke kjørt ennå.

**Venter på eieren:**
- Si ja til PR #368 (hjelp.html med dagens endringer).
- Se på filmvinduet og Utgaver-linjen på mobil, og si fra om Stream er rask første gang i morgen.

**Neste steg:** en planlagt påminnelse 2026-12-18 kl. 07:34 sjekker i D1 at `stream_progress.finished_at` er fra natten (00:53–05:53 UTC) og at ingen er NULL, og melder fra til eieren.

**To-do:**
- [x] Stream rask igjen (393)
- [x] Like formatmerker, medvirkende under plakaten, enhetlig filmvindu (394–396)
- [x] IMDb gul overalt (397), Samler følger profilen
- [x] Sjekk nattjobben 18.12 morgen (22 fornyet, 15 under 20 t gamle, ingen uferdige)
- [x] Hjelp-siden (PR #368) slått sammen etter ja

## Nytt 2026-12-17: Stream fornyes om natten (punkt 393)

Stream var treg første gang den ble åpnet hver dag, fordi alle 15 valgte kataloger ble hentet på nytt fra TMDB når de var over et døgn gamle (ca. 4 minutter). Ny nattjobb fornyer dem hver time kl. 01:53–06:53, nettleseren henter bare kataloger som mangler eller er over tre døgn gamle, og lista blir stående mens noe hentes. Se ARBEIDSLOGG 393. **Slått sammen (PR #359) 2026-12-17 etter eierens ja; «Tester» og «Workers Builds» grønne.** Ikke sjekket på live-siden fra økta (filmtip.fun er ikke tillatt i nettverket der). **Sjekket 2026-12-18 morgen i D1:** nattjobben virker. 22 av 37 kataloger ble fornyet i natt (kjøringene 00:53, 01:53 og 02:53 UTC; 03:53–05:53 hadde ingenting å gjøre). De 15 andre ble hentet 17.12 kl. 12:05–18:45 og var under 20 timer gamle, så de fornyes neste natt, som planlagt. Ingen uferdige (ingen `finished_at` er NULL). **Bekreftet av eieren 2026-12-18:** «Stream var rask» første gang på dagen. Punkt 393 er ferdig.

**Også 2026-12-17:** formatmerkene (Blu-ray, DVD, Fil) ser ut som 4K-merket (punkt 394, PR #361) og medvirkende står rett under plakaten i filmvinduet (punkt 395, PR #362). Begge slått sammen etter eierens ja, «Tester» og «Workers Builds» grønne. Ikke bekreftet live av eieren.

**Også 2026-12-17 (punkt 396):** filmvinduet etter skisse A (svarte merker, like knapper i to kolonner, liten lukket Utgaver-linje med forsider) og mindre lysegrønt i lyst utseende. Slått sammen (PR #364) etter eierens ja, «Tester» og «Workers Builds» grønne; ikke bekreftet live. **Samler bør følge etter** (profilregelen); spør eieren.

## Start her neste sesjon: Oppsummering 2026-12-15 kveld (punkt 377–390, PR #330–356, utgaver og butikklenker)

Eieren avsluttet for dagen 2026-12-15 ca. kl. 21.50. Les dette først, så «Start her neste sesjon» i [arkivet](arkiv/sesjonsnotat-2026-12.md) for resten.

**Live i dag (alt slått sammen og sjekket på filmtip.fun):**
- Box set som egen enhet og info-felt (PR #330, #334; D1-kolonnene laget etter eierens ja).
- Radiance: import av hele katalogen (145 utgaver, 16 nye filmer), tagger med underlabels, henting av tekst og forsider (PR #342–#345, #349, #354). **Alle 178 Radiance-utgaver har nå tekst** (sjekket i D1 kl. 21.51: 0 tomme).
- «Utgave fra butikklenke» under Importer ▾, «Hent fra lenke» på hver utgave og i box set-vinduet (PR #346, #348).
- Blu-ray.com tolkes ryddig: label, år, dato, Bilde og lyd, plater, region, handling, ekstramateriale med plateoverskrifter, omslag Front/Back/Slip/Slipback (PR #350, #351).
- Ekstramateriale vises med «mer»-knapp på lange punkter (PR #350). Kilde-lenker i egen nedtrekksmeny «Kilde» (PR #353).
- «Hent fra lenke» legger til bildetyper utgaven mangler, så tekst fra én butikk (Orbit DVD) kan kombineres med omslag fra blu-ray.com (PR #352).
- «Hent fra butikkene (alle)» prøver på nytt og hopper over ved feil (PR #354).
- Box set viser filmenes årsspenn og «utgitt <år>»; Arrow gir utgivelsesdato; flere år blir spenn (PR #355, #356).

**Bekreftet av eieren:** blu-ray.com-hentingen og Kilde-nedtrekket («Dette virker»), Orbit-teksten er bra, Arrow-henting for A Better Tomorrow «ble bra».

**Dataretting i D1 i dag (ikke skjema):** Mulholland StudioCanal-utgaven (id 1) ryddet; box set 22, 174, 175, 176, 195 fikk årsspenn (195 også utgivelsesdato); box set «V-Cinema Essentials: Bullets & Betrayal» lagt inn (utgave 198, filmene 114–122 knyttet til, utgiver Arrow Films). Tekst og bilder til V-Cinema hentes når eieren åpner box setet.

**Ikke testet:** Orbit DVD fra her (vertsnavnet er ikke i nettverkslisten, men eieren sier teksten ble bra). Overstyringen av ett årstall for box set har ingen egen enhetstest. Diabolik og criterion.com blokkerer automatisk henting; Zavvi svarer ikke herfra.

**Venter på eieren:** åpne V-Cinema-box setet én gang så tekst og bilder hentes; slette eventuelle feile bilder på Mulholland StudioCanal med ✕.

**Neste steg (forslag):** ingen åpne pull requests. Mulige forbedringer: egen tolkning for Orbit DVD hvis teksten blir rotete; Arrow-år «1989 1990 …» er rettet for nye hentinger.

**Lærdom:** blu-ray.com-søk er stengt for roboter («noindex»), bruk websøk for å finne riktig utgave-id. Sidene deler «| år | min» på egne linjer i `pageLines`, så les undertittelen linje for linje. Lange hentinger fra klienten må tåle at enkeltkall feiler.

## Hva prosjektet er

«Filmtips» er en ikke-kommersiell filmapp for familie og venner: anbefalinger med karakter 1–10, bibliotek (CLZ-import, fysisk og filsamling), filmlister (også delte), «sett» med visninger, kommentarer og filmkveld med ønsker, avstemning og påmelding. Cloudflare Worker (Hono, TypeScript) + D1 + vanlig JS i `public/` med Tailwind som ferdig CSS-fil (`public/tailwind.css`). Live: <https://filmtips.hallgeirolsen.com>. Språk i appen, kommentarer og dokumentasjon: norsk bokmål. Oppsett: [../README.md](../README.md).

## Om brukeren og arbeidsmåten

Samme regler som i om-sorg (`hallgeiro/om-sorg`, docs/sesjonsnotat.md):

- Skriver norsk (Europe/Oslo). Svar på norsk, kort og konkret, uten å gjenta hele historikken. Brukerens gjøremål punktvis.
- **Har ikke terminal på jobb-PC-en.** Alt brukeren skal gjøre må kunne gjøres i nettleseren, i GitHub eller i Cloudflare-dashbordet. Publisering skjer bare via pull request som brukeren selv slår sammen (se [../CLAUDE.md](../CLAUDE.md)).
- **Alt arbeid dokumenteres underveis i `.md`-filer i repoet. Oppdater dokumentasjonen i samme commit som endringen:** nytt punkt i kronologien i `ARBEIDSLOGG.md`, `src/felles/skjema.ts` ved databaseendring, og dette sesjonsnotatet ved slutten av en økt eller etter en større endring. Skriv aldri at noe er dokumentert eller gjort uten at det faktisk er gjort. Skriv «virker live» først når brukeren har bekreftet det.
- Foretrekker å velge mellom alternativer (spørsmål med valg) fremfor åpne spørsmål. Vis en plan før endringer i mange filer.
- Test selv før push, og si ærlig hva som ikke er testet. Spør bare når noe ikke kan angres eller er uklart.

## Regler som gjelder hele tiden

- Arbeid på en gren, aldri rett på `main`. Pull request mot `main`. Claude spør «Skal jeg slå sammen?», og slår bare sammen (`gh api -X PUT …/pulls/<n>/merge`) etter at brukeren har svart ja i chatten (bestemt 2026-12-09). Aldri push til `main`. Sjekk `gh api repos/hallgeiro/filmtips/pulls/<n> --jq .merged` før hver ny push.
- Databaseendringer (D1) legges i `src/felles/skjema.ts`; Workeren kjører dem etter publisering (punkt 403). Spør alltid før en slik pull request slås sammen.
- Hemmeligheter settes bare i Cloudflare (Runtime), aldri i koden. Repoet er offentlig.
- Titler vises på engelsk automatisk (se «Status nå»). Lagre ikke egne titlerettelser i tabellene; vis-laget tar seg av det.
- Ikke rør andre prosjekter på Cloudflare-kontoen (`cd-samling`, `vindusrekka`, `om-sorg`, `karmoy-fiskeapp`).
- En pull request som *bare* endrer dokumentasjon (`.md`) kan Claude slå sammen uten å spørre (eieren 2026-12-11). Kode og D1 krever fortsatt ja.
- **Høyst to tråder (oppgaver) jobber samtidig** (regel fra sjette økt 2026-12-12). Flere samtidige pull requests ga gjentatte konflikter i `ARBEIDSLOGG.md`, `sesjonsnotat.md`, `index.html` og `tailwind.css`.

## Status nå

Status står i oppsummeringene øverst, og historikken i [../ARBEIDSLOGG.md](../ARBEIDSLOGG.md). Statustabellen
fra 2026-12-12, eldre oppsummeringer og øktlogger ligger uendret i [arkiv/sesjonsnotat-2026-12.md](arkiv/sesjonsnotat-2026-12.md).
Behold de to nyeste oppsummeringene her, og flytt eldre uendret til arkivet (nyeste øverst).

## Plex-idé fra eieren (2026-12-09; importen er laget og kjørt, se ARBEIDSLOGG 72–73 og 85. «Tilgjengelig på Plex»-merke og -lenke er ikke laget)

Eieren limte inn denne beskrivelsen og vil at den følger med til neste økt. Teksten står her slik han ga den (uten å være verifisert av Claude); kommentarer fra Claude står under.

> **Slik utnytter du Plex-serveren i appen din**
>
> **Lynrask import på sekunder (uten å mase på TMDB):** Du kan kalle Plex sitt lokale API direkte på nettverket ditt (én enkelt forespørsel til `http://[DIN-PLEX-IP]:32400/library/sections/[ID]/all?includeGuids=1&X-Plex-Token=[DIN-TOKEN]`). Dette gir deg en ferdig liste over alle 5 000 filmene med ferdig matchet TMDB-ID, tittel, årstall, oppløsning (4K/1080p) og Plex-ID. Importen som ellers ville tatt flere minutter med gjetting på filnavn, blir nå 100 % nøyaktig og tar bare noen få sekunder.
>
> **Direkte «Se på Plex»-knapp i anbefalingsappen:** Hvis familie og venner allerede har tilgang til Plex-serveren din (eller når dere sitter i stua og bruker appen), kan appen vise en grønn/oransje [▶️ Tilgjengelig på Plex]-merkelapp på alle de 5 000 filmene. Du kan til og med legge inn en direktelenke (`https://plex.tv[SERVER-ID]/details?key=%2Flibrary%2Fmetadata%2F[PLEX-ID]`) som åpner filmen rett i Plex med ett klikk!
>
> **Enkel synkronisering når du legger til nye filmer:** Siden det bare er ett API-kall mot Plex, kan du kjøre dette synkroniseringsskriptet på nytt når som helst (eller sette det opp som en automatisk jobb) for å oppdatere appen med nye filmer du legger inn på Plex.

Claudes kommentarer (til å bygge videre på):

- Eieren har filene i Plex Media Server på en Mac, og var ikke ved den maskinen da dette kom opp. Plex-serveren kan ikke nås fra skyen eller fra Claudes skall; bare mapper koblet til via Claude-appen på Macen («Add folder») er tilgjengelige.
- Tokenet (`X-Plex-Token`) er en hemmelighet: aldri i chatten, i koden eller i repoet. Eieren åpner adressen selv i nettleseren og lagrer svaret som `plex-filmer.xml` i en mappe som kobles til chatten.
- Detaljer å sjekke mot ekte XML før import: at `Guid`-elementene faktisk har `tmdb://`-id-er (ellers: bruk tittel og år og TMDB-søk), at antallet stemmer (eieren sier 5 000), at serier og filmer holdes fra hverandre, og hvordan oppløsning (`videoResolution` i `Media`) skal vises.
- Direktelenken i teksten over ser ikke helt riktig ut (Plex-lenker til filmer pleier å se ut som `https://app.plex.tv/desktop/#!/server/<SERVER-ID>/details?key=%2Flibrary%2Fmetadata%2F<PLEX-ID>`). Sjekk riktig format mot en ekte lenke fra eierens Plex før den bygges inn. Lenkene virker bare for dem som har tilgang til serveren.
- «Tilgjengelig på Plex»-merke bygges på den importerte listen (en kolonne eller tabell med Plex-id per film), siden appen kjører i skyen og ikke kan spørre serveren direkte. Databaseendring betyr D1-SQL kjørt før sammenslåing, og bare når eieren ber om det.
- Synkronisering senere: et skript på Macen som henter listen og sender den til appen (admin-rute med innlogging), eller ny manuell import med samme fremgangsmåte. Spør eieren hva han vil.

## Slik henter du Plex-listen (for Plex-importen, punkt 72)

1. Åpne Plex i nettleseren (app.plex.tv eller `http://localhost:32400/web` på Macen). Serveren må være på.
2. Åpne en hvilken som helst film → ⋯ → «Get Info» → «View XML». Det åpnes en adresse som slutter med `…/library/metadata/<tall>?…X-Plex-Token=<nøkkel>`.
3. Finn `librarySectionID="<nr>"` i XML-en som vises (nummeret til filmbiblioteket).
4. I adressefeltet: bytt ut `/library/metadata/<tall>` med `/library/sections/<nr>/all`, og legg til `includeGuids=1&` rett etter `?`. Behold `X-Plex-Token=…` slik den er.
5. Lagre siden (Ctrl+S / Cmd+S) som `plex-filmer.xml`.
6. I Filmtips: Admin → «Importer Plex-XML…» → velg filen → les oversikten → OK.

Nøkkelen (`X-Plex-Token`) er et passord: aldri i chatten eller i repoet. Filen kan importeres på nytt senere; filmer som har Fil fra før, endres ikke.

## Slik importerer du fra Letterboxd (punkt 108 og 122)

Samme tekst står i appen under «Slik henter du filene fra Letterboxd» i Lister.

1. letterboxd.com i nettleseren (PC/Mac er enklest) → profilbildet → Settings → fanen Data → «Export your data». Du får en ZIP-fil (nedlasting eller e-post).
2. Åpne ZIP-filen (Windows: høyreklikk → «Pakk ut alle»).
3. **Én liste:** Filmtips → Lister → «⬆ Fra Letterboxd ▾» → «Én liste…» → velg en fil i mappen `lists` (likes/films.csv går også). **Vil se:** «⬆ Fra Letterboxd ▾» → «Vil se…» → velg `watchlist.csv`. Rett navnet, velg nummerert eller ikke, «Finn filmene», søk opp dem som ikke ble funnet, «Lagre liste».
4. **Sett, karakterer og dagbok:** Lister → «⬆ Fra Letterboxd ▾» → «Sett, karakterer og dagbok…» → velg `watched.csv`, `ratings.csv` og `diary.csv` samtidig (Ctrl/Cmd + klikk). «Finn filmene» (ca. 1 min per 250 filmer, la siden stå åpen), søk opp dem som ikke ble funnet, «Lagre som sett». Det som finnes fra før, endres ikke.

## Gjøremål for eieren (sikkerhet og rydding, fra gjennomgangen 2026-12-09)

- [ ] Last ned en sikkerhetskopi av og til (Admin → «⬇ Sikkerhetskopi») og legg den i Google Drive eller på PC. Sjekk av og til at det kommer nattlige kopier (meldingen etter nedlasting viser antall og siste dato).
- [x] Sikkerhetskopiene `library_backup_20261209` og `library_backup_20261211` er slettet i D1 2026-12-11 etter eierens ja (punkt 166). Nattlige kopier i R2 og D1s egen tilbakespoling (30 dager) finnes fortsatt.
- [ ] Sjekk at `ADMIN_PASSWORD` er langt og tilfeldig (Cloudflare → Workers & Pages → filmtips → Settings → Variables and Secrets). Admin-cookien gjelder i 90 dager og kan bare trekkes tilbake ved å bytte passordet.
- [x] Slå av grenbygg (Cloudflare → filmtips → Settings → Build → Branch control). Gjort av eieren 2026-12-11.
- [ ] Slå på «Automatically delete head branches» (GitHub → hallgeiro/filmtips → Settings → General → Pull Requests). Claude kan ikke endre repo-innstillinger herfra.
- [ ] Slett gamle grener (52 grener 2026-12-09) under GitHub → Branches, eller la dem stå; de er alle slått sammen.
- [ ] 4–5-sifrede PIN-er godtas ikke lenger (punkt 153). Alle PIN-ene i D1 er laget 2026-11-23 eller senere; får noen beskjed om å be admin nullstille, gjør det med «🔑 Nullstill PIN».
- (Lav prioritet) PBKDF2 med 100 000 runder er under dagens anbefaling.

## Hva som ikke er testet mot virkeligheten

- Filmtip- og IMDb-merkene i kolonner (punkt 329): Chromium 390 px mot lokal `wrangler dev` med fem filmer (Bibliotek liste og plakater, filmvinduet, lyst og mørkt). Stream, Søk, lister og PC-bredde ikke sett; IMDb-gjenforsøket i Stream bare prøvd i vitest. Ikke live.

- Stor plakat i Bibliotek etter bytte av visning på personsiden (punkt 294): gjenskapt og rettet i Chromium mot lokal `wrangler dev` (bytte kalt direkte, ikke via ekte personside med TMDB); ikke live.
- Sjanger og tagg før søket i Søk (punkt 292): vitest og Chromium mot lokal `wrangler dev` (tagg ekte, sjanger med falskt søkesvar); TMDB discover og søk i sjanger ikke prøvd mot ekte TMDB, ikke live.
- TV-serier i Søk med knappene Filmer / TV-serier (punkt 275): bare vitest med falske TMDB-svar og knappene sett i Chromium lokalt; ingen ekte søk, ikke live. Be eieren søke på f.eks. «Lost» med begge på.
- Sjanger og tagg sammen i Bibliotek (punkt 281): bare vitest og Chromium mot lokal `wrangler dev` med tre filmer, ikke ekte data eller live.
- Grupper og «Rekkefølge» i Søk (punkt 245): bekreftet av eieren i gallerivisning; listevisningen er ikke sett.
- Filtrene i Lister, Sett og Vil se med `textMatch()` (punkt 252): ikke prøvd med ekte data.
- Lister over 200 filmer (punkt 217): bare prøvd i vitest med lokal D1, ikke importert ekte Letterboxd-fil live.
- Anbefalinger under Lister (punkt 204): bare prøvd i Chromium mot lokal `wrangler dev` uten anbefalinger i databasen, ikke på mobil eller live.
- Nedlasting i hjemskjerm-appen på iPhone (punkt 168): delingsarket og reserveknappen er bare prøvd i Chromium med falsk `navigator.share`, ikke på iPhone.
- Listevisning i CLZ-stil (punkt 52): `filmRow()` er bare kjørt i Node mot en stubb, ikke sett i nettleser. Plakathøyde (min. 7,5 rem), tekstbryting på smal skjerm og rader uten plakat er ikke kontrollert visuelt.
- Filmkveld C–F (punkt 65): prøvd i Chromium på 390 px med falsk API (skjema for vanlig bruker, etter-kvelden-boksen, kopiert tekst, `seen`- og `carry`-kall, presist banner), men aldri mot ekte data. Rutene `POST /api/nights` og `POST /api/nights/:id/carry` er bare syntakssjekket og SQL-semantikken (`id IS NOT ?`) prøvd i SQLite, ikke kjørt i Workers/D1. «Kopier» bruker utklippstavlen; på telefon uten HTTPS-tillatelse brukes en reserve (`execCommand`), ikke prøvd der.
- Filmkveld steg og sortering (punkt 64): prøvd i Chromium på 390 px med falsk API (steg, «Leder: Beta (3 stemmer)», sortering, ingen JS-feil), men ikke mot ekte data og ikke sett av eieren. Visningen etter at vinner er valgt er ikke prøvd; da skjules stegene hvis kvelden er avsluttet uten vinner.
- Fjerning fra biblioteket (punkt 62): ikke bekreftet av eieren. Slettingen kan ikke angres (filmen kan legges til igjen).
- Tilbake til regissørlisten (punkt 61): ikke sett i nettleser. Telefonens tilbake-knapp lukker vinduet fra punkt 154.
- Dobbel liste (punkt 60): rettelsen er ikke sett i nettleser.
- Regissør (punkt 59): regissørsiden ble brukt av brukeren (Tavernier) og viste filmene riktig i biblioteket, bortsett fra dobbeltvisningen. Resten er ikke bekreftet. ikke sett i nettleser, og TMDB-oppslagene er ikke prøvd mot ekte data. Uten person-id søkes det på navn, så to regissører med samme navn kan forveksles (id brukes bare fra regissørtreff i Søk). Regissørsiden viser bare filmer, ikke TV. Filmer uten utgivelsesår havner nederst under «Uten år».
- Tøm-knapp (punkt 57): ikke prøvd på mobil. Feltene pakkes inn i en boks ved oppstart; hvis et søkefelt ser forskjøvet ut (bredde, avstand over), er det her feilen ligger. Kode som setter verdien i feltet direkte, oppdaterer ikke knappen før feltet får fokus.
- Medvirkende i filmvinduet (punkt 55–56): oppslaget virker i praksis (brukeren så «The Dark Knight» på mobil 2026-12-09 med regi, foto, manus og ti skuespillere). Den kompakte mobilvisningen og «Mer»-knappen er ikke sett ennå. Jobbtitlene (`Director of Photography`, `Screenplay`, `Writer`, `Story`, `Novel`) er TMDBs; filmer som bruker andre titler, kan mangle foto eller manus. Oversikten viser ikke bilder av skuespillerne.
- Anbefalinger i ny stil (punkt 54): ikke sett i nettleser. Feeden viser ikke år (tabellen `recommendations` har ingen årskolonne). Kommentartråden under hver rad er flyttet inn i samme blokk og ikke testet.
- Regissør i listevisninger (punkt 53): TMDB-oppslag for regissør er ikke prøvd mot ekte data (TMDB nås ikke fra skyøkta). Antall oppslag per innlasting er begrenset til 15, så regissør kan mangle på noen filmer første gang en stor liste vises.
- Samarbeid og felleslister (PR #9): koden er syntakssjekket (`node --experimental-strip-types --check`) og SQL er prøvd mot SQLite, men ikke kjørt i appen. Poengberegningen i `GET /api/lists/combined` er ikke kjørt mot ekte data.
- Automatiske titler: maks 40 nye TMDB-oppslag per forespørsel; titlene lagres i D1-tabellen `title_en` (punkt 162), som ble tømt 2026-12-11 da nordiske originaltitler kom (163). Store lister kan derfor vise blandede titler de første gangene de åpnes.
- Femte økt (2026-12-11), prøvd i Chromium med iPhone-emulering og tester, men **ikke på ekte iPhone eller bekreftet live av eieren:** tilbake mellom faner (157), «til toppen» (164), inviterte til filmkveld (167), nedlasting på iPhone (168), «HO 19» (169). Strekkodeskanning med kamera etter sikkerhetshodene (161) er ikke prøvd; feiler den, mangler noe i `public/_headers`. Innloggingssperren (153) er bare prøvd lokalt.
- Spilletid overalt (punkt 66): `fillDirectors` prøvd i Node med falsk TMDB (bibliotek beholdes, manglende spilletid og regissør fylles, TV bruker `episode_run_time`). Ikke kjørt mot ekte TMDB. Nyere TV-serier har ofte tom `episode_run_time` og får da ingen spilletid.
- Lagre fellesliste og varsel om ny liste (punkt 67–68): prøvd i Chromium (390 px) med falsk API (banner, prikk, «Åpne» fjerner varselet og overlever ny innlasting, lagring sender riktig navn/nøkkel/beskrivelse). Ruten `POST /api/lists/combined/save` er bare syntakssjekket, ikke kjørt mot D1. Varselet huskes per nettleser, så det kan komme igjen på en ny enhet.
- Lyst utseende (punkt 69): sett i Chromium på 390 px (Anbefalinger, Lister, bunnteksten, begge utseender) med falsk API og Tailwind bygget lokalt. Filmvinduet, Bibliotek, Søk, Filmkveld, admin-vinduene og innloggingen er ikke kontrollert i lyst utseende; enkelte farger der kan se rare ut og rettes i `lys.css`.
- Plex-import (punkt 72): lesing av XML, oversikt og bolkene er prøvd i Chromium med en liten falsk Plex-fil og falsk API; SQL-en er prøvd i SQLite. Ruten `POST /api/admin/library/plex` er ikke kjørt i Workers/D1, og ekte Plex-XML er ikke sett (feltnavnene er Plex sine vanlige). D1-grensen på spørringer per forespørsel er grunnen til bolker på 8; går det for sakte, kan det økes forsiktig.
- Gjenoppretting (punkt 91) med de nye tabellene `watchlist` og `import_fix` er ikke prøvd.
- Letterboxd-import av sett/karakterer/dagbok kjørt én gang med ekte data (over 8 000 filmer); ny kjøring skal ikke gi dubletter (prøvd i SQLite), men er ikke kjørt live.
- Stjernevelgeren (138): virker live ifølge eieren; at halve karakterer (f.eks. 7,5) lagres riktig i D1, er ikke sjekket i databasen. Andre visninger av egne karakterer (Sett-listen, karaktermerker) viser «7.5» med punktum. Prøvd i Chromium på 390 px med berøring og falskt API, ikke på ekte iPhone/Android. Sjekk at dra langs stjernene ikke ruller siden, og at loddrett rulling over stjernene ikke lagrer noe.
- `tsc` lar seg ikke kjøre i skyøkta (mangler `node_modules` og `@cloudflare/workers-types`).

## Bestemt for neste økt, i rekkefølge

**Hallgeirs valg 2026-12-15 kveld («8, 9 og 10 foreløpig»):** fra [sammenligning-med-samler.md](sammenligning-med-samler.md):
- **8 / F-B Kjøpeønsker for utgaver** (prioritet, pristak, butikk, «Kjøpt»): bygget i punkt 378. Tabellen `buy_wishes` er laget i D1 etter Hallgeirs ja. Ikke testet av Hallgeir ennå.
- **9 / F-C Overskrifter i Bibliotek** (regissør, label, tiår, format) med antall og «Fold sammen»: bygget i punkt 376, live (PR #341).
- **10 / F-D Velg flere og rediger samlet** (tagg, format, label, slett): bygget i punkt 375, live (PR #341).

**Ny på to-do (eieren 2026-12-15 kl. 21.59, ikke bygg før han ber om det):** «Knytt utgave til min film»: alle med eget bibliotek skal kunne koble en eksisterende utgave (med hentede opplysninger og bilder) til filmen i sitt bibliotek uten å hente på nytt, f.eks. når to brukere har The Dead Mother. Mulig løsning: knapp «Jeg har denne også» på en annens utgave som kopierer raden (og R2-bildene) til eget bibliotek, eller en felles utgave koblet via `edition_films`. Trolig D1-endring hvis den skal deles: spør først.

**Senere (avslått eller utsatt av Hallgeir 2026-12-15, ta ikke opp igjen uten at han spør):** felles liste, «Hørt»-logg og «Hør på»-lenker (Samler), faste sjangre og tagger, statistikk og tilgang per bruker i Samler, «Å rette»-kø i Samler, visning Liste/Kort/Bilder (F-F), bokstavliste til høyre (F-G), duplikatfinner (F-E) og «se endringer siden en kopi» (F-H).


0. **Strekkodeleseren finner svært sjelden filmen (eieren 2026-12-14). **Les [fysiske-utgaver.md](fysiske-utgaver.md) først (punkt 342):** UPCitemdb er svak på nordiske strekkoder; anbefalt løsning står der. På vent (eieren 2026-12-15: vanskelig å teste der han var); spør før du starter.** Gjelder også Samler (samler.fun); punktet står i `docs/todo.md` i `hallgeiro/cd-samling`, og løsningen bør deles. Gjelder «Legg til film (strekkode eller tittel)» i Bibliotek (`/api/admin/barcode/:code` i `src/ruter/legg-til.ts`). Start med å finne ut om feilen er i lesingen av koden (kamera) eller i oppslaget av koden.
0c. ~~Fargepalett i natur- og jordfarger~~ **Gjort 2026-12-15 (punkt 359):** Hallgeir så fortsatt rosa på Mac og valgte «Mose» blant fire dempede forslag (`designforslag/jordfarger2-*.png`). Lyst utseende er mosegrønt (#4a5a3a) på #f2f1ec i begge appene; mørkt er uendret.
0d. **Ideer fra CLZ Movies (eieren 2026-12-15, skjermbilder i chatten, «Ja» til å legge dem inn):**
   - **Bokssett og farge/svart-hvitt:** bygget i punkt 354, slått sammen (PR #314, punkt 355).
   - **Mapper etter format med antall, A–Z-overskrifter, formatikoner, mer i listeraden (label, utgaver, språk, land), sortering på «Lagt til» og uskarp plakat i filmvinduet:** bygget i punkt 363. Ikke bekreftet live. Gjenstår: bokstavliste til høyre (Bibliotek hentes 60 om gangen) og uskarp plakat i Bibliotek-lista.
0b. **Logoen fra Tilgang-vinduet (punkt 270, 2026-12-15):** ferdig. Logoen lukker nå «🔒 Tilgang» og «Sjangre → tagger». PR #251 slått sammen etter eierens ja; «Tester» og «Workers Builds» grønne. Live-siden nås ikke fra skyøkta, så filen er ikke sjekket der, og eieren har ikke bekreftet det live.

**Navnebytte og nytt domene (punkt 214, 2026-12-13):** appen heter «Filmtip» for brukerne, og `filmtip.fun` + `www.filmtip.fun` er lagt inn som egne domener i `wrangler.jsonc` ved siden av `filmtips.hallgeirolsen.com`. Interne navn (repo, Worker, D1, R2, informasjonskapsler) heter fortsatt `filmtips`. Slått sammen (PR #197) og rullet ut 2026-12-13; alle er logget ut. Ca. kl. 10:10 svarte `www.filmtip.fun` (innloggingssiden «Filmtip»), men ikke `filmtip.fun`. Sjekk ved neste start; svarer det ikke: Workers & Pages → filmtips → Settings → Domains & Routes → se om `filmtip.fun` er «Active», ellers «+ Add» → Custom domain → `filmtip.fun`. Bekreftet av eieren 2026-12-15 at `filmtip.fun` svarer.

Ingen pull requests står åpne ved slutten av sjette økt 2026-12-12 (siste: PR #186 og dokumentasjons-PR-en etter den). Alt fra fjerde økt er bekreftet live. 2026-12-11: PR #105, #106, #109, #110, #113 og #117 slått sammen (punkt 132–138a). Small Axe-koblingen (136, 137, 138a) virker live; 132, 133 og 135a er ikke bekreftet hver for seg.


**Statistikk-dashboardet (punkt 189, eieren valgte skisse D 2026-12-12):** trinn 1 (189), 2 (192, spilletid, sjanger og regissør fra `film_info`) og 3 (195, land, språk og TMDB-snitt, fanen «Verden») er laget. Etter trinn 3 må eieren kjøre «Hent filminfo» (5–15 minutter første gang). Trinn 4a (199, mål og milepæler) og 4b (201, fanen «Oppdag»: klassikere du ikke har sett og Vil se på strømming) er laget; alle planlagte trinn er ferdige. Eieren bør importere IMDb Top 250 og Sight and Sound som lister fra Letterboxd.
0b. **UI-gjennomgangen (rapport <https://claude.ai/artifact/Gk9oPyKvfuAjKen36Mkhuj>):** kontrast og etiketter (punkt 213) og større ✕-knapper, 12 px i fanelinjen, ekte ikoner, lat lasting og `aria-label` (punkt 232) er gjort. Fargevariablene i `lys.css` er laget (punkt 236, se 0c). Seks faner nederst (anbefalt høyst fem) er eierens valg. Regler: skillen «filmtips-ui-gjennomgang».
0c. **Fargevariabler i `lys.css` (punkt 236, slått sammen 2026-12-14 etter eierens ja, PR #219):** alle farger står nå som variabler øverst i `public/lys.css` (`:root` mørkt, `html.lys` lyst), og `tailwind.config.js` lar fargeklassene peke dit. Mørkt er piksel-likt, lyst nesten likt (rangeringsnummeret på plakater er nå lyst i lyst utseende). Vil eieren endre en farge, endres én linje i `html.lys`-blokken. Etter sammenslåing: sjekk chat, «Å rette», Stream og innlogging i lyst utseende live.
1. **Anmeldelser fra Letterboxd** (reviews.csv) som anbefalinger: foreslått, ikke bestemt. Anbefalinger ser alle, så eieren bør krysse av for hvilke som tas med. Spør og vis plan først.
2. **Test filmkveld** med ekte data (sjekkliste: vanlig bruker foreslår kveld; svar på «Kommer du?»; foreslå og stem, «Leder: …»; admin velger vinner og «Åpne igjen»; «Etter kvelden» med sett/karakter/«Ta med»; «Kopier oppsummering»; kveld i fortiden). Sletting av egen kveld virker live (punkt 80). Tips: «Vil se» kan kobles til filmkveld (ønsker) senere; spør først.
3. **Bruksanvisning** (punkt 272–274, 2026-12-15, PR #253 og #254 slått sammen, bygg grønt, ikke bekreftet live): eieren valgte en «Hjelp»-side i appen. Den ligger i `public/hjelp.html` (hovedversjonen; `docs/bruksanvisning.md` peker dit) og lenkes fra innloggingen og «Hjelp»-knappen nederst. Skrevet ut fra koden og arbeidsloggen, ikke prøvd knapp for knapp. Eieren leser den og sier fra om noe stemmer dårlig. Hold den oppdatert når funksjoner endres.
4. **TV-visning for Google TV** (eieren ønsker det, «kan vente»): stor tekst og plakater, piltaster (fokusmarkering), f.eks. filmkveld på storskjerm. Spør hvilke visninger og vis skisse. Eierens TV: TCL 85" C735 (Google TV, AirPlay 2).
5. **TV-titler i biblioteket (eieren tar det selv senere).** Seks titler står som TV, men kan være filmer eller laget for TV. Eieren ser over dem med «📺 TV» og «Rett match» (velg film hvis TMDB har den som film, ellers la stå), og kjører «👥 Hent medvirkende» etterpå. Bibliotek-id i parentes:
    - The Hidden Room (1949, 424)
    - Ten Dark Women (1961, 76)
    - Head Over Heels (1979, 1909)
    - The Assembly (2007, 2484)
    - George Harrison: Living in the Material World (2011, 2770)
    - Elvis Presley: The Searcher (2018, 1534)
    Painted Skin (2155) er rettet til film. Det er mer å gjøre med TV-oppføringene generelt; eieren vil ta den jobben senere.
6. **Feile TMDB-treff (2026-12-11):** 16 filmer har feil treff, og riktig treff er funnet. Eieren retter dem med «Rett match» (liste i prosjektmappen `filmtips/mulig-feil-tmdb-treff.md`: Birdman, Dark Mirror → 1946, I Love You I Love You, Mirror, Split, Stairs, Talk to Me, Tango, The Chair, The Code = «Thick as Thieves», The King, The Sparrow, The Visitor, The Witch, Under the Skin, Sønner av Norge → 2011). Last of the Badmen, Slender Man og Tim Minchin har riktig treff, men feil regissørfelt. Lovers Rock skal stå som egen film uten treff (eieren fjerner treffet selv).
7. **Film koblet til TV-episode (136–138a):** ferdig og bekreftet live 2026-12-11. Mangrove, Lovers Rock og Alex Wheatle er koblet (kolonnen `episode` finnes i D1). Ingen andre episode-tilfeller funnet i biblioteket. Kjente begrensninger: antallet «i biblioteket» på personsiden teller bare TMDB-filmer, og episodefilmer har ikke karakter, lister eller anbefalinger. Shi (2010) har feil treff (riktig: Poetry, TMDB 47909), se lista i punkt 6.
8. Rett match: 12 Plex-filer uten treff (ARBEIDSLOGG 85) og de ca. 30 eldre. Automatisk avslutning av filmkveld (krever kolonne, spør først). Stemmebonus i felleslister etter bruk.
9. Ikke bekreftet av eieren: varsel om ny liste (68), datofeltet i «Ny filmkveld» på mobil (80a), beskrivelsen med «Mer ▾» (79). «Å rette» er bare prøvd live for «Vil se»; retting til en liste (plass) og til «Sett» (karakter, datoer) er bare prøvd i SQLite/Chromium.
10. Gjøremål for eieren står under «Gjøremål for eieren» (ADMIN_PASSWORD, automatisk sletting av grener, gamle grener, gamle PIN-er, sikkerhetskopi i Google Drive). Grenbygg er slått av og de gamle kopitabellene er slettet.
11. Flytting til egen server er utredet i [flytting.md](flytting.md); ikke bestemt. Ta det bare opp hvis eieren spør.
12. **Stream (punkt 222, laget 2026-12-13):** strømmekatalogen åpnes fra knappen «Stream» rett under søkefeltet i Søk (flyttet fra Lister i punkt 225, PR #208 slått sammen 2026-12-13; ikke egen hovedfane). Velg tjeneste, se alle filmene i Norge som plakater med sjanger, språk, sortering, «Skjul sette» og merkene Sett/Vil se. Slått sammen (PR #206) 2026-12-13, koden er live; **ikke prøvd mot ekte TMDB**. Sjekk etter sammenslåing at Filmoteket og NRK TV finnes blant tjenestene (TMDB/JustWatch). **Punkt 229 (2026-12-14):** hele katalogen lagres i D1, «Skjul sette» og sortering gjelder alle filmene, flere tjenester samtidig. **Punkt 243 (2026-12-14, niende økt):** TV-serier som valg (Filmer/TV-serier), personfelt «Regissør eller skuespiller…» i Stream og «Strømmes nå» på personsiden. Tabellene `stream_titles` og `stream_progress` er laget i D1 og PR #226 slått sammen 2026-12-14 (punkt 244), bygget grønt. `stream_catalog` og `stream_sync` er slettet (punkt 251). Eieren prøvde med MUBI 2026-12-14: virket delvis. Rettet i punkt 248 (PR #229, slått sammen og bygget grønt, kolonnene laget i D1; punkt 249): sesonger/episoder i stedet for minutter for serier (nye kolonner `film_info.seasons`/`episodes`), og klikkbare foto/manus/skuespillere i filmvinduet for serier. **Virker live** (eieren 2026-12-14: «ser bra ut nå»). «Strømmes nå» på personsiden er en nedtrekk, sammenfoldet som standard (punkt 256, virker live). De gamle tabellene `stream_catalog` og `stream_sync` er slettet i D1 (punkt 251).
13. **Node 20-varselet i «Tester»** (punkt 272, 2026-12-15): `.github/workflows/tester.yml` bruker nå `actions/checkout@v7` og `actions/setup-node@v7` (Node 24 som kjøremiljø; siste hovedversjon av begge 2026-12-15). Ingen av endringene i v5–v7 gjelder vår workflow. Kodeendring, så eieren må si ja før sammenslåing. Sjekk at varselet er borte i neste kjøring.
14. Arbeidsflyt som virket: plan først, gren, test (Chromium med falsk API og Tailwind bygget lokalt, SQL i SQLite), pull request, eieren svarer ja, Claude slår sammen og venter på grønt bygg, eieren bekrefter, dokumentasjon i egen liten PR.
15. **Forslag (ikke bestemt): interne navn til «filmtip».** Repo, Worker, D1, R2 og informasjonskapsler heter fortsatt `filmtips`. Det virker, og brukerne ser det ikke, så Claude anbefaler å la det stå. Vil eieren endre det senere: reponavnet kan byttes i GitHub (Settings → General, gamle lenker sendes videre), men Workers Builds må kobles til på nytt. Nytt Worker-navn gir en ny Worker (domener, hemmeligheter, cron, Durable Object for chatten og R2-binding må flyttes, og chatmeldingene følger ikke med). D1- og R2-navn kan ikke byttes uten å lage nye og kopiere data. Nytt navn på informasjonskapsler logger alle ut igjen. Gjør det eventuelt i én samlet økt, med plan først.
16. **Import fra IMDb (punkt 234, slått sammen PR #217 2026-12-14 etter eierens ja; «Tester» og «Workers Builds» grønne, `js/imdb.js` sett på filmtip.fun):** «Importer ▾» i Lister → IMDb «Liste, watchlist eller karakterer…» → én CSV-fil fra IMDb. Liste blir ny liste, watchlist går til «Vil se», ratings blir sett med karakter. IMDb-koden slås opp direkte i TMDB. **Virker live** (eieren 2026-12-14, niende økt: «Imdb er testet og virker med ekte export»). Ferdig, trenger ikke tas opp igjen.
17. **Justere Statistikk (eieren 2026-12-14, lagt nederst i lista etter eierens ønske i niende økt):** «Statistikk virker med ekte data, jeg vil gjøre noen justeringer senere». Spør hva som skal justeres.
18. **Tagger (punkt 254, eieren sa ja 2026-12-14):** egen tabell `film_tags`, «🏷» i filmvinduet og menyen «Alle tagger» over Bibliotek, Sett, Vil se og lister. `film_tags` laget i D1 2026-12-14 etter eierens ja, PR #237 slått sammen. **Virker live** (eieren 2026-12-14). Mulig neste steg: vise taggene på kortene i listene.
19. **Sjangre → tagger (punkt 258, 2026-12-14):** admin-knappen «🏷 Sjangre → tagger» med eierens godkjente forslag (Criterion, Special Interest, Late Night, Dir cut, Noir Archive, filmonFilm, Elvis film → tagger; Foreign fjernes). Tabellen `genre_rules` laget i D1 2026-12-14 etter eierens ja, PR #240 slått sammen. **Virker live** (eieren 2026-12-14: «Tagger er i orden»; 11 regler og 639 tagger i D1). Taggene «TV movie» og «TV Movie» slått sammen 2026-12-14 (punkt 261). Ikke avgjort: Tv, TV Movie, Silent, Exercise.

## Lærdom fra økta

- To tråder som jobber samtidig kan gi samme punktnummer i arbeidsloggen (260–261 ble brukt to ganger 2026-12-14, rettet til 264–265). Sjekk siste nummer i `origin/main` rett før sammenslåing, og slå `main` inn i grenen.
- En klasse som setter `display` (f.eks. `.tab { display: inline-flex }` i `ikoner.css`) overstyrer Tailwinds `.hidden`. Legg til `.tab.hidden { display: none; }` e.l. (punkt 263).
- Ny ekstern kilde i appen (bilder, iframe) må også inn i CSP-en i `public/_headers`, ellers blokkerer nettleseren den uten synlig feil for brukeren (punkt 260).
- (2026-12-14) Sjangre leses fra `library.genres` først og så `film_info.genres` (`filmInfoCols`). En sjangerrettelse (`genre_edits`, punkt 246) skrives inn i begge; ny kode som skriver sjangre må bruke rettelsen (`genreEdit`/`applyGenreEdits` i `src/felles/sjangre.ts`), ellers forsvinner den.
- (2026-12-14) TMDB gir 20 treff per side og rangerer etter popularitet. Vanlige ord som «Tarzan» har hundrevis av treff, så det man leter etter ligger ofte etter treff 20. Sjekk antall treff på themoviedb.org/search før du leter etter feil i tegnsettingen.

- (2026-12-14) Filmtip og Samler deler profil ([profil.md](profil.md)). En endring i utseendet i den ene appen bør tas i den andre også, og begge kopiene av profil.md oppdateres. Mens `wrangler dev` kjører, kan to vitest-tester (`sett`, `strom`) gå i tidsavbrudd; kjør dem på nytt uten wrangler.

- (2026-12-14) `public/ikoner.css` lastes etter `tailwind.css`, så en egen klasse med `display` (som `.knapp-ik`) overstyrer Tailwinds `hidden`. Legg til `.klasse.hidden { display: none; }`. Fjernes den siste bruken av en Tailwind-klasse, må `npm run css` kjøres, ellers feiler «Tester».
- (2026-12-14) D1 krever at antall bundne verdier stemmer nøyaktig med plassholderne i spørringen («Wrong number of parameter bindings»), også med nummererte `?1`. Bind bare det spørringen bruker (punkt 229).
- (2026-12-12) Chatten (187) er et Durable Object med egen SQLite-lagring. Det krever `durable_objects` og `migrations` i `wrangler.jsonc`; en ny klasse trenger en ny migrering med ny `tag`, og en klasse må aldri fjernes eller gis nytt navn uten en `deleted_classes`/`renamed_classes`-migrering. Chatmeldingene er ikke i D1 og ikke i sikkerhetskopien. Lokalt: `wrangler dev` kjører objektet, og testene kan åpne WebSocket med `SELF.fetch(…, { headers: { upgrade: 'websocket' } })`.
- (2026-12-12) Store svar (Sett med 8 000+ filmer) blir trege av mange D1-runder etter hverandre, ikke av selve SQL-en. Send mange id-er som én JSON-verdi med `json_each` og kjør bolker i parallell. Lokal D1 har nesten ingen ventetid, så lokale målinger viser for lite av forskjellen. Admin-cookie til lokal test: HMAC-SHA256 av `ADMIN_PASSWORD` med teksten `filmtips-admin-v1` (krever også `APP_PASSWORD` i `.dev.vars`).
- (2026-12-12) Sjanger, regissør og spilletid for filmer utenfor biblioteket ligger i `film_info` (180). Nye listespørringer bør bruke `filmInfoCols(a)` og `filmInfoJoin(a)` i `src/index.ts`, og `fillDirectors` etterpå. `wrangler dev` lokalt trenger `APP_PASSWORD` i `.dev.vars` (signeringsnøkkel), ellers gir innlogging 500.

- (2026-12-11) Flere tråder jobbet samtidig mot samme repo. ARBEIDSLOGG-nummer og radene i «Status nå» kolliderer da: hent `origin/main` rett før commit, ta neste ledige nummer, og løs konflikter ved å beholde begge. Sjekk `gh api …/pulls?state=all` før en ny PR.
- (2026-12-11) Sjekken «Tester» feiler hvis `public/tailwind.css` ikke er bygget på nytt etter nye Tailwind-klasser (`npm run css`). Eieren får e-post fra GitHub ved hver feil, også på grener.
- (2026-12-11) Bytte av gren kan ødelegge `node_modules` (vitest-plugin); kjør `npm ci` på nytt. Lokal test: `npx wrangler dev` med `.dev.vars` (ikke i git) og Playwright med iPhone 13-emulering.
- (2026-12-11) Live-siden kan sjekkes med den innebygde nettleseren på eierens maskin når den er koblet til økta, ikke fra skallet.

- (2026-12-11) I hjemskjerm-appen på iPhone gir en vanlig nedlastingslenke en forhåndsvisning uten lukkeknapp. Bruk `saveFile()` i `app.js` (delingsark i hjemskjerm-modus) for alle nedlastinger.
- (2026-12-11) Spørringer mot `library` må filtrere på `owner` (valgt bibliotek med `viewLib`, eget med `myLib`). Spilletid og regissør kan hentes fra alle bibliotekene, men formater (📀-merket) bare fra valgt bibliotek. Workeren kan kjøres i Node (`--experimental-strip-types`) mot `node:sqlite` med en liten falsk D1 og falsk `fetch`; `crypto.subtle.timingSafeEqual` må da lages med `node:crypto`.
- (2026-12-11) Lasttest: k6 (binær fra GitHub-releases) mot `wrangler dev` med lokal D1 og en falsk TMDB-tjener virker i skyøkta (sett `NO_PROXY=127.0.0.1`, `WRANGLER_SEND_METRICS=false`). Live-siden testes ikke uten eierens ja, og nesten alt der krever innlogging. Skript og syntetiske data: prosjektmappen `filmtips/lasttest/`. Kontoen står på Workers Paid (D1: 25 mrd. leste rader/mnd inkludert), så gratisgrensene gjelder ikke; hold likevel tunge spørringer billige.
- (Fjerde økt) Eieren vil ha plakatvisning (▦/☰, delt valg via `lib.view`) på alle nye lister og listesider.
- (Fjerde økt) Eieren vil ikke ha «rolle» om regi/skuespill/manus/foto (betyr skuespillerrolle på norsk); bruk «bidrag» i synlige tekster, også «Vis bidrag» (ikke «bidragene»).
- (Fjerde økt) `matchTitle` kan velge en TV-tittel når filmen ikke gir et sikkert treff (f.eks. «Force of Evil» 1948 → tv 43448). Sjekk `media_type` i D1 når en film vises som «TV» uten plakat.
- (Fjerde økt) Eieren har over 8 000 sette filmer etter Letterboxd-importen. Ruter og visninger som henter «alt» for en person, må tåle det (ingen skjulte `LIMIT`, tegn i porsjoner).
- (Fjerde økt) Filmtips-repoet kan legges til i en annen økt (f.eks. om-sorg) med `add_repo`; da ligger det i `/home/user/filmtips`, og D1 nås med Cloudflare-verktøyet (database-id `4f6442be-788c-4b71-a21d-c2c4f2cf5b6c`).
- (Fjerde økt) Et filter eller valg som huskes i nettleseren, kan skjule nye ting (kortet «Å rette» under filteret «Vil se»). Viktige meldinger skal vises uansett filter.
- (Fjerde økt) TMDB `/search/multi` er upålitelig for mindre kjente TV-serier; søk film og TV hver for seg. Voksenmerkede titler finnes bare med IMDb-kode.
- (Fjerde økt) D1 `batch()` med over 100 setninger virker (liste på 104 filmer, 25 filmer × flere setninger i sett-importen).
- (Fjerde økt) Når en film ikke blir funnet i søket (f.eks. voksenmerket hos TMDB), virker IMDb-kode eller -lenke i søkefeltet (slås opp direkte med `/find`).
- (Fjerde økt) Sjekk alltid i D1 når eieren melder at en jobb er ferdig: første «0 igjen» var en gammel melding, og `MAX(people_at)` viste at ingenting var skrevet i dag. D1 godtar nummererte parametere (`?1` brukt to ganger med én verdi).
- (Fjerde økt) Repoet ble lagt til i en om-sorg-økt med `add_repo`; da ligger det i `/home/user/filmtips`. Skisser tas med hele `public/` servert via Playwright-ruter, falskt API og Tailwind bygget i skrapemappen.

- (Tredje økt) Når flere PR-er endrer `ARBEIDSLOGG.md` og `docs/sesjonsnotat.md`, får den siste konflikt. Slå `origin/main` inn i grenen og løs konflikten (ta begge punktene), eller legg dokumentasjonsendringen i samme PR. Hent `main` med `git fetch --depth=30 origin main:refs/remotes/origin/main`.
- (Tredje økt) D1: høyst 100 bundne verdier per spørring og et begrenset antall spørringer per forespørsel; jobb i bolker på 8 (TMDB) eller 200 rader. `json_each(?)` gir en hel id-liste som én verdi. Store endringer: kopier tabellen først (`CREATE TABLE … AS SELECT`), kontroller med en sammenligning, bytt så.
- (Tredje økt) Plex: adressen er `http://127.0.0.1:32400/library/sections/<nr>/all?includeGuids=1&X-Plex-Token=…` (ikke `librarysections`, ingen anførselstegn rundt nummeret). Filer Plex ikke kjenner, får filnavnet som tittel og år 0.
- (Tredje økt) Repo-innstillinger og grener kan ikke endres fra økta (proxyen avviser). R2-bøtter som lages med Cloudflare-verktøyet, havner i ENAM; EU må velges i dashbordet.
- (Tredje økt) En «Ja» fra eieren gjelder spørsmålet som ble stilt. Spør igjen før SQL i D1, og vis tallene før og etter.

- (Andre økt) Brukeren kan sende skjermbilder fra nettleseren på PC; be om dem når noe ser feil ut. «Autocompact near 400k» er Claude-appens grense for når samtalen oppsummeres, ikke noe i appen.
- (Andre økt) Når en PR slås sammen etter at en annen er slått sammen, kan dokumentasjonen få konflikt (`ARBEIDSLOGG.md`, `docs/sesjonsnotat.md`). Slå `origin/main` inn i grenen, løs konflikten, push og slå sammen. Hent `main` med `git fetch --depth=20 origin main:refs/remotes/origin/main` før en ny gren, ellers står `origin/main` på en gammel commit.
- (Andre økt) Live-siden og TMDB nås ikke fra skyøkta (heller ikke via web-fetch). Sjekk byggestatus med `gh api repos/hallgeiro/filmtips/commits/<sha>/check-runs` og be eieren bekrefte.

- Sammenslåing via `gh api -X PUT repos/hallgeiro/filmtips/pulls/<n>/merge -f merge_method=merge` virker (prøvd med PR #10, 2026-12-09; `main` er ikke beskyttet). Bygget for `main` ble grønt etter ca. 90 sekunder, og live-filen kan sjekkes med WebFetch på `app.js?sjekk=<tall>`.
- Verktøyet som kjører SQL mot D1 (Cloudflare-connector) ble avvist for `CREATE TABLE` da jeg ba om det på egen hånd, men fungerte etter at brukeren eksplisitt ba om at SQL-en skulle kjøres. Les kan gjøres fritt; skriving krever tydelig bestilling fra brukeren.
- `gh pr create` virker ikke; bruk `gh api repos/hallgeiro/filmtips/pulls -f …`.
- Hono: en middleware gjelder bare ruter som er registrert *etter* den. Titlene-middlewaren ligger før alle film-rutene.
- TMDB gir originaltittelen (f.eks. kinesisk) når `nb-NO`/`en-US` mangler tittel. Løsning: `/translations`, så `/alternative_titles`.
- Når en Python-heredoc skriver filer: `'\\n'` blir en bokstavelig `\n` i filen. Sjekk filen etterpå.
- D1 tillater høyst 100 bundne parametere per spørring. Del lange `IN (…)`-lister i bolker (se `withLibrary`).
- `setTab('library')` laster biblioteket selv. Kall aldri `loadLibrary(true)` rett etter, ellers får man dobbel liste. `loadLibrary` har nå en vakt mot samtidige kall.
- Brukeren oppdager ting ved å bruke siden. Be om hvor feilen vises (eller skjermbilde) før du gjetter.
- Tailwind ligger som ferdig fil (`public/tailwind.css`, punkt 158), så skjermbilder i Playwright trenger ikke lenger CDN-triks. Før 158 måtte CSS-en bygges lokalt og legges inn via en rute for CDN-adressen.
- Nettverk i skyøkta er begrenset til en tillatelsesliste (npm, GitHub osv.). TMDB nås ikke fra skallet, så TMDB-oppslag kan ikke prøves lokalt.

## Oppstartsprompt til neste økt

Skrevet ved slutten av femte økt 2026-12-11, oppdatert ved pausen 2026-12-15 (etter PR #297). Kopier blokken under inn som første melding i en ny økt.

```
Du fortsetter arbeidet på «Filmtips», en filmapp for familie og venner (Cloudflare Worker + Hono + D1 + R2 + vanlig JS i public/). Svar på norsk. Repoet er hallgeiro/filmtips (gren main, offentlig). Live: https://filmtip.fun (appen heter «Filmtip» for brukerne, punkt 214; gammel adresse https://filmtips.hallgeirolsen.com virker fortsatt).

START
1. Klon repoet. Les CLAUDE.md (arbeidsmåte) og docs/sesjonsnotat.md («Status nå», «Gjøremål for eieren», «Hva som ikke er testet mot virkeligheten», «Bestemt for neste økt» og «Lærdom») først, deretter ARBEIDSLOGG.md (punkt 1–334). Les «Oppsummering 2026-12-15» øverst i sesjonsnotatet. Følg reglene. Oppdater dokumentasjonen i samme commit som endringene, og skriv aldri at noe er gjort uten at det er det.
2. Sjekk hvilke pull requests som står åpne (gh api repos/hallgeiro/filmtips/pulls). Ved pausen 2026-12-15 var alle slått sammen (siste PR #297 og dokumentasjons-PR-en etter den).
3. Følg «Start her neste sesjon» øverst i sesjonsnotatet først. Høyst to oppgaver (tråder) samtidig. Vis to-do-listen for Filmtip og Samler fra «Bestemt for neste økt» (strekkodeleseren står øverst, og gjelder begge appene) og spør hva som er viktigst. Feile TMDB-treff og TV-titlene retter jeg selv.

SLIK ER DET SATT OPP
- Kode: src/index.ts (setter sammen backend; koden ligger i src/felles/ og src/ruter/, se «Hvor ligger koden» i ARBEIDSLOGG), public/js/*.js (appen i 14 filer som lastes i rekkefølge; kode som kjører ved lasting kan bare bruke navn fra samme eller tidligere fil, se «Hvor ligger koden (app)» i ARBEIDSLOGG), public/index.html, public/lys.css (lyst utseende, standard; det gamle mørke skal ikke endres), public/ikoner.svg + public/ikoner.css (Lucide-ikoner, ik('navn') i public/js/; bruk ikoner, ikke emoji, i nye knapper), public/tailwind.css (bygget), public/tema.js, public/_headers (CSP), public/manifest.webmanifest, schema.sql (utgangspunktet, frosset), src/felles/skjema.ts (databaseendringer), wrangler.jsonc (D1, R2-binding BACKUP, version_metadata, nattlig cron), test/ (Vitest), docs/migreringer/ (SQL kjørt i D1).
- Chat (punkt 187): src/chat.ts (Durable Object ChatRoom, WebSocket, meldinger i objektets egen SQLite, ikke D1) og public/chat.js (fanen Chat, «Del i chat» i filmvinduet). Ruten er GET /api/chat; navnet kommer fra Workeren. Chatmeldinger er ikke med i sikkerhetskopien.
- Strømmekatalog «Stream» (punkt 222, 225, 229): knappen under søkefeltet i Søk åpner <section id="tab-stream"> (setTab('stream')); public/js/strom.js og src/ruter/strom.ts (GET /api/stream/providers, /api/stream, POST /api/stream/sync, /api/stream/marks), hjelpere i src/felles/strom.ts. Katalogen hentes fra TMDB discover (watch_region=NO), filmer og TV-serier hver for seg (punkt 243), og lagres i D1 (stream_titles, stream_progress; før punkt 242 stream_catalog og stream_sync), fornyet etter ett døgn. Personfilter og «Strømmes nå» på personsiden bruker TMDB combined_credits.
- Statistikk (punkt 189–202): src/statistikk.ts (GET /api/stats, /api/stats/list, /api/stats/streaming, PUT /api/stats/goal) og public/statistikk.js + statistikk.css. Land, språk og TMDB-snitt fra film_info (fylles med «Hent filminfo» i admin-linjen); mål i stat_goals.
- Kommentarer: på anbefalinger i rec_comments (tråd under anbefalingen), på filmen alene i film_comments (filmvinduet, punkt 179). Bare den som skrev (og admin) sletter.
- Tilgang per bruker (punkt 263): src/felles/omrader.ts og tabellen user_access (bare det som er slått av; ingen rad = alt). Mellomvarene omradeSperre (403) og utenBibliotek (fjerner library_formats/in_library fra svarene) ligger rett etter kreverInnlogging i src/index.ts. Nye API-ruter for Stream, Bibliotek, Lister, Filmkveld, Statistikk eller Chat må ligge under prefiksene i STIER, og nye bibliotekfelt i svar må inn i BIBLIOTEKFELT. Admin ser alltid alt. Brukerne er vars.USERS + tabellen app_users (admin legger til i «🔒 Tilgang», punkt 268); bruk getUsers(c.env), aldri env.USERS direkte.
- Filmkveld: inviterte i tabellen night_invites (punkt 167); ingen rader = alle invitert. Brukere uten Filmkveld kan ikke inviteres. Nedlastinger går alltid via saveFile() i public/js/ (delingsark i iPhone-appen, punkt 168).
- Publisering: alltid gren + pull request mot main. Spør meg «Skal jeg slå sammen?» og slå sammen først når jeg svarer ja (gh api -X PUT …/pulls/<n>/merge). Unntak: en PR som bare endrer dokumentasjon slår du sammen uten å spørre. Vent på grønt «Workers Builds» for main. Aldri push til main. gh pr create virker ikke; bruk gh api. Grenbygg er slått av (bare main bygges). Flere PR-er som endrer dokumentasjonen, gir konflikt: slå main inn i grenen og løs den.
- Databaseendringer: legg dem i src/felles/skjema.ts (punkt 403); Workeren kjører dem etter publisering. Spør før en slik PR slås sammen. Rettinger av data med SQL i remote D1 «filmtips» bare når jeg har sagt ja, og vis tallene før og etter. Lesing (tellinger, oppslag) kan gjøres fritt; PIN-tabellen leses aldri utover navn.
- Film koblet til TV-episode: `library.episode = '<serie>/<sesong>/<episode>'` og `tmdb_id` NULL; medvirkende i library_people med media_type 'episode' og tmdb_id = library.id. Lenken limes inn i «Rett match».
- Søk i Bibliotek bruker søkenøkler (`library.search_key`, `library_people.name_key`, laget med searchKey() i Workeren; en trigger i D1 nullstiller search_key når tittel/regissør endres). Nye rader får nøkkel ved søk eller «Hent medvirkende».
- Biblioteket: `manual = 1` på rader jeg har rettet for hånd (tittel/år/regissør/match/cover). Import skal aldri overskrive tittel, år eller regissør på dem. `source_title` er importtittelen. Medvirkende ligger i library_people. Tittel + år er ikke unikt lenger.
- Når noe går galt med dataene: følg docs/gjenoppretting.md.
- Sikkerhetskopi: «💾 Sikkerhetskopi ▾» nederst på siden (admin) → «⬇ Last ned» (lokal fil), og nattlig kopi i R2 (30 beholdes). Gjenoppretting: samme meny → «↺ Gjenopprett…» (tar ny kopi først). Import (CLZ, Plex): «⬆ Importer ▾» nederst. user_pins er aldri med.
- Innlogging: navn + 6-sifret PIN. Sperre ved feil i tabellen login_locks (punkt 153): 5 feil per nett-adresse, 20 per navn, låsetid som dobles opptil 24 t; samme for admin-passordet.
- Sikkerhetshoder (CSP) står i public/_headers. Nye eksterne skript, bilder eller kall må legges til der, ellers blokkeres de (punkt 161).
- Tailwind: kjør `npm run css` etter endringer i klasser i public/index.html eller public/js/, og sjekk inn public/tailwind.css (punkt 158).
- Tester: `npm test` og `npm run test:nettleser` (e2e/, punkt 402) før hver push, eller la «Tester» i GitHub kjøre dem; `npm test` (test/*.test.ts, Vitest med @cloudflare/vitest-plugin). Nye regler for tilgang skal ha en test. GitHub-sjekken «Tester» skal være grønn før jeg spør om sammenslåing.
- Titler vises på engelsk automatisk via en middleware på GET /api/* (ARBEIDSLOGG 45–46), lagret i tabellen title_en (punkt 162). Norske, svenske og danske filmer vises med originaltittel (shownTitle, punkt 163).
- Egne biblioteker (punkt 148): library.owner er eieren (navn fra USERS; alt fra før 2026-12-11 er mitt). Alle ser alle biblioteker via menyen i Bibliotek; klienten sender valget i headeren x-bibliotek, og det styrer listen i Bibliotek. 📀-merkene viser alle bibliotekene med eierens initialer (vars.INITIALS, punkt 151), mitt eget i aksentfarge. Bare eieren endrer (admin kan rette alle rader). Kryssjekk, Fyll inn og «⬇ Last ned mitt bibliotek» (CSV) ligger i Bibliotek for hver eier; sikkerhetskopi og gjenoppretting av hele databasen bare for admin. Navn i USERS må aldri endres eller fjernes (eierskap, karakterer, lister og sett er knyttet til navnet). Medvirkende (library_people) og søkenøkler deles. Nye spørringer mot library må ta stilling til owner.
- Letterboxd-import (alle brukere, Lister → «⬆ Fra Letterboxd ▾»): én liste, sett/karakterer/dagbok, og «Vil se» (watchlist). Filmer som ikke blir funnet, lagres i «🛠 Å rette» (tabell import_fix). «Vil se» ligger i tabellen watchlist; en film fjernes når den blir sett første gang, eller ved en ny visning hvis den var sett fra før (punkt 173). Jeg har over 8 000 sette filmer: ingen skjulte LIMIT, tegn i porsjoner.
- Utseende: alle lister og listesider skal ha plakatvisning (▦/☰, delt valg lib.view). Om regi/skuespill/manus/foto sier vi «bidrag», ikke «rolle».
- Søk film+TV (type=multi) søker film og TV hver for seg. Voksenmerkede titler finnes bare med IMDb-kode.
- TMDB og live-siden nås ikke fra skyøkta. Test i Chromium med falsk API og Tailwind bygget lokalt, og SQL i SQLite. Si ærlig hva som ikke er prøvd.
- Secrets settes i Cloudflare (Runtime), aldri i koden. Ikke rør andre Workers på kontoen. Repo-innstillinger kan ikke endres herfra.
- Flytting til egen server er utredet i docs/flytting.md (ikke bestemt).
- Lasttest (k6 mot lokal wrangler dev, skript i prosjektmappen filmtips/lasttest/): appen tåler mange flere enn familien. Cloudflare-kontoen står på Workers Paid og R2 Paid, så gratisgrensene (f.eks. 5 mill. leste D1-rader per døgn) gjelder ikke. Hold likevel tunge spørringer (søk i Bibliotek, «alt for en person») billige.

VIKTIG
- Jeg har ikke terminal på jobb-PC-en. Alt jeg skal gjøre må være klikk i nettleser, GitHub eller Cloudflare. Plex-filer hentes på Macen hjemme; Plex-tokenet skal aldri i chatten.
- Dokumenter underveis, alltid, i samme PR som endringen: nytt punkt i ARBEIDSLOGG.md, src/felles/skjema.ts ved databaseendring, Hjelp-siden (public/hjelp.html) når noe synlig endres, og docs/sesjonsnotat.md. Ved hver pause og slutt på økta: skriv en oppsummering øverst i sesjonsnotatet (live, gjenstår, neste steg) og oppdater oppstartsprompten. «Virker live» skrives først når jeg har bekreftet.
- Vis meg en plan før endringer i mange filer, og en skisse (skjermbilde) før synlige endringer. Gi meg valg når noe er uklart.
- Korte, konkrete svar med mine gjøremål punktvis.
```
