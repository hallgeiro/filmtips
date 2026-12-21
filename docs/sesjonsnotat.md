# Sesjonsnotat

Skrevet 2026-12-09, sist oppdatert ved slutten av økta 2026-12-17 (se «Oppsummering 2026-12-17» øverst); før det 2026-12-15 (punkt 268–333, PR #251–297: Hjelp-side, Stream, Søk med sjanger/tagg/IMDb, 14 felles sjangre, referanselister, IMDb-karakterer, admin-passord). Les «Oppsummering 2026-12-15» rett under «Start her» først. Eieren tok pause her. Formålet er at neste økt (som ikke husker denne) kan fortsette uten å spørre om det samme igjen. Les «Start her neste sesjon», «Status nå» og «Bestemt for neste økt» først. Full kronologi og API-oversikt står i [../ARBEIDSLOGG.md](../ARBEIDSLOGG.md).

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

Eieren avsluttet for dagen 2026-12-15 ca. kl. 21.50. Les dette først, så «Start her neste sesjon» lenger ned for resten.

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

## Uavhengig av Cloudflare (punkt 369, 15.12.2026, bare vurdering)

Eieren vil kunne flytte appene til en annen vert. Vurdering og plan i [portabilitet.md](portabilitet.md) (samme i Samler). Eieren valgte steg 1 (punkt 371): chatmeldingene og årsmålene er med i sikkerhetskopien, «Gjenopprett» viser alle tabellene, og et skript på Droplet-en (i `hallgeiro/cd-samling`, `proxy/kopi/`) henter kopiene og bildene ut av Cloudflare hver natt og lager `filmtip.db`. **Satt opp og virker** (eieren 2026-12-15 kl. 18.59: «Det virket»): Droplet-en henter `filmtips-backup` hver natt kl. 05:30 UTC og lager `/var/lib/kopi/filmtip/filmtip.db`. Oppskrift og sjekk i `docs/kopi-utenfor-cloudflare.md` i cd-samling. Steg 2 (plattformlag, Node/Docker) og steg 3 (flyttedagen) er parkert med ferdig oppskrift i portabilitet.md (punkt 373): eieren sier «Bygg steg 2 i portabilitet.md» når han vil flytte.


**Sammenligning Filmtip ↔ Samler (2026-12-15, Hallgeirs ønske):** prioritert liste over hva den ene appen kan hente fra den andre i [sammenligning-med-samler.md](sammenligning-med-samler.md) (samme fil i Samler). Hallgeir valgte S-A (Hjelp i Samler, gjort), så «begge»: F-A terningen i Filmtip (punkt 372, gjort) og S-B karakter fra flere i Samler.

## Designforslag 15.12.2026 (ikke bygget)

Gjennomgang av filmtip.fun og samler.fun i nettleser (PC og iPhone-bredde, testbrukeren «Hallgeir Test»): prioritert liste i [designforslag.md](designforslag.md). Viktigst: regissørlenken i lister treffes ved uhell på mobil (F1), Filmkveld-banneret tar en firedel av iPhone-skjermen (F2), Sett/karakter langt ned i filmvinduet (F3), kommende filmkveld under skjemaet (F5). Hallgeir sa «Ja til alle forslag» (2026-12-15); bygges i runder i rekkefølgen i designforslag.md. Runde 1 (F1, F2, F5) er punkt 345, runde 2 (F3 filmvinduet, F7 filmer før personer ved eksakt tittel, F9 knapperaden i Søk) er punkt 346, F8 bredere side på PC er punkt 347, F6 profilmeny (også i Samler) er punkt 351 (slått sammen etter Hallgeirs ja), F4 filterpanel i Bibliotek på mobil er punkt 352. Alle Filmtip-forslagene er da bygget; i Samler gjenstår S4 (Andres bibliotek som Bibliotek). F10 er ikke kode: Hallgeir kan slå av Web Analytics for filmtip.fun i Cloudflare (skriptet stoppes uansett av CSP). Fargene: Hallgeir vurderte jordfarger (tre varianter i prosjektmappen `designforslag/jordfarger-varianter.png`), men valgte 2026-12-15 å beholde dagens farger. Fargene: Hallgeir valgte senere samme dag «Mose» (punkt 359, også i Samler). **Ny regel:** kode-PR-er slås sammen uten å spørre når testene er grønne og D1 ikke endres, unntatt ved diskusjon eller usikkerhet om løsningen.

## Bildevisning som i Samler (punkt 368, 15.12.2026)

Filmvinduet viser plakaten og bildene av utgavene som en stripe med prikker; trykk gir stort bilde med piler og ✕ (`public/js/bildevisning.js`, `visBilder`/`bildeStripe`, også for box set-vinduet). «Bilde» under plakaten laster opp forside, bakside eller andre bilder til en av dine utgaver (R2 `filmtips-bilder`, ingen D1). Ikke testet på ekte iPhone. Spør Hallgeir om det fungerer med ekte bilder.

## Kjøpeønsker (punkt 378, 15.12.2026)

«Vil kjøpe» i filmvinduet og «Kjøpeønsker» i Bibliotek: ønsket utgave (format, label, utgave) med prioritet, pristak og butikk. «Kjøpt» legger filmen i biblioteket som en utgave og sletter ønsket. Ny tabell `buy_wishes` (laget i D1 etter Hallgeirs ja), API `/api/library/buy` i `src/ruter/kjopeonsker.ts`, klient `public/js/kjopeonsker.js`. Alle ser alle ønskelister (som bibliotekene), bare eieren endrer. **Ikke testet:** på ekte iPhone og av Hallgeir.

## CLZ-ideene i Bibliotek (punkt 363, 15.12.2026)

Som Samler PR 44/47/50: formatraden med ikon, antall og avkrysning (punkt 365 og 367; raden Fysisk/Filsamling/Alle er fjernet; egen «Mapper»-visning fra punkt 363 ble fjernet fordi den viste det samme som formatraden), A–Z-overskrifter ved sortering på tittel, formatikoner, label/utgaver/språk/land i listeraden, sortering «Lagt til» og «Spilletid», og plakaten som uskarp bakgrunn bak toppen av filmvinduet. Ny rute `GET /api/library/folders`. Ingen D1-endring. Testet i vitest og Chromium med lokale data, ikke på ekte iPhone eller med hele biblioteket. Slått sammen (PR #322, punkt 364) og ute. Spør Hallgeir om mappene og ikonene ser riktige ut, og om bakgrunnen er for sterk/svak.

## Flere utgaver av samme film (punkt 344, 348 og 349, 15.12.2026)

Eieren vil ha flere utgaver av samme film (label, format, innhold, spesifikasjoner). Forslag i [flere-utgaver.md](flere-utgaver.md) (punkt 344, PR #305). Eieren valgte «Ja, bygg forslaget». Bygget i punkt 348 (PR #310): ny D1-tabell `library_editions` (kjørt i D1 2026-12-15 etter eierens ja) og boksen «Utgaver» i filmvinduet. Ikke testet på ekte iPhone eller mot ekte D1. Neste: samme idé i Samler (Discogs har utgaver), og eventuelt filter på label i Bibliotek. **Bokssett og farge/svart-hvitt (punkt 354–355, PR #314):** én utgave kan ha flere filmer (ny D1-tabell `edition_films`) og feltet «Farge» (ny kolonne `library_editions.color`). D1 kjørt 2026-12-15 etter eierens ja. **Box set som eget valg (punkt 356):** knappen «Legg i box set» i Utgaver (velg eller lag nytt), og spørsmål om box set etter «Legg til i mitt bibliotek». **Punkt 357:** filterknappen «Box set» i Bibliotek, og «Box set» (engelsk, eierens ønske) i stedet for «bokssett» overalt. **Punkt 358:** bilder (forside, bakside, andre) per utgave og box set i R2-bøtta `filmtips-bilder`; fra punkt 360 kopieres de hver natt til `filmtips-backup/bilder/`. Ingen D1-endring. Spør om eieren synes det er enklere nå. **Punkt 369 (box set som egen enhet):** Box set-raden i Bibliotek viser forsiden og åpner et eget box set-vindu (forside, opplysninger, bilder, filmene som kan trykkes på); «Åpne box set» i filmvinduet gjør det samme. Ingen D1-endring; box setet ligger fortsatt under én film som internt anker. Spør om Radical Japan nå ser riktig ut. **Punkt 374:** fem nye felt på utgaver og box set (omtale, katalognummer, aldersgrense, år/periode, opplag; D1 kjørt etter eierens ja), faktaboks og ekstramateriale som liste i box set-vinduet, og «Rediger box set» rett i vinduet. Radical Japan er fylt inn. **Punkt 377:** 27 Radiance-box set og 6 LE-utgaver lagt inn i D1 (22 nye filmer uten TMDB-treff, taggen Radiance); tekster og bilder hentes med «Hent fra Radiance» i box set-vinduet. Spør om eieren har trykket knappen, og om de 22 nye filmene skal rettes mot TMDB.

## Start her neste sesjon (oppdatert 2026-12-15 ved slutten av økta, etter PR #297)

**Claude: si dette til Hallgeir først, før noe annet.** Hold det kort, og vis to-do-listen for både Filmtip og Samler (se også `docs/todo.md` i `hallgeiro/cd-samling`).

1. **Strekkodeleseren står på vent** (eieren 2026-12-15: «Vanskelig å teste strekkodeleseren her jeg er nå, sett det på vent»). Den står fortsatt øverst i «Bestemt for neste økt» (punkt 0) og gjelder både Filmtip og Samler; spør om eieren kan teste nå før du starter. Logoen i Tilgang-vinduet er rettet og ute (punkt 270, PR #251).
2. **Tilgang per bruker (punkt 263) virker live** (eieren 2026-12-14: «tilganger virker fint er testet»). **Ny bruker fra Admin (punkt 268):** nederst i «🔒 Tilgang» legger admin til navn, initialer og tilgang; lagres i tabellen `app_users` i tillegg til `vars.USERS`. PR #249 slått sammen 2026-12-14 etter eierens ja; tabellen `app_users` laget i D1 først (0 rader). Spør om eieren har lagt til en bruker. Skillen «filmtips-legg-til-bruker» (endre `wrangler.jsonc`) trengs ikke lenger for nye brukere.
3. **Gjort og bekreftet av eieren 2026-12-14 (trenger ikke spørres om igjen):** søk på «Tarzan» med apostrof og grupper (242, 245, 252), Stream med TV-serier og personer, sesonger og episoder (243, 248, 250), «Strømmes nå» som nedtrekk (256), redigerbare sjangre (246, 253), tagger og «Sjangre → tagger» (254, 258, 264; 11 regler kjørt, «TV movie» slått sammen med «TV Movie», 265), trailer (260, 262), IMDb-import (234).
4. **Bekreftet av eieren 2026-12-15 («Jeg kan bekrefte punkt 3»):** ny bruker fra Admin (268), fargevariablene (236), felles profil med Samler (238) og at `filmtip.fun` svarer. **Fortsatt ikke bekreftet:** UI-gjennomgangen (232) og om resten av familien har logget inn igjen fra filmtip.fun.
4b. **Stream: søk på tittel og «Vis alle tjenester» (punkt 276)** ble slått sammen 2026-12-15 (PR #257). Oppfølgingen med 12 tjenester og «Velg alle 12» (punkt 278) ble slått sammen samme dag (PR #260). Spør om eieren har prøvd med ekte data.
4c. **Låste referanselister (punkt 279):** underfane «📖 Referanselister» i Lister (kategorier som kan foldes sammen, punkt 285; ikonet er en åpen bok på fanen, i filmvinduet og i listehodet, punkt 320, etter hengelås og pokal), gruppert etter kategori; «Rediger» → «Lås som referanseliste» låser en liste (ingen kan legge til, fjerne eller flytte filmer; sett, vil se og karakter virker). De to nye kolonnene i D1 (`film_lists.locked` og `film_lists.category`) ble kjørt 2026-12-15 etter eierens ja, og PR #259 slått sammen. Ikke bekreftet live av eieren; spør om eieren har låst IMDb Top 250 og Letterboxd Top 500.
4d. **Sjanger og tagg sammen i Bibliotek (punkt 281):** menyene under søkefeltet i Bibliotek teller nå med hverandres valg, så sjanger + tagg (og språk) kan kombineres og tallene stemmer. Eieren skrev «i Søk», men bekreftet på beslutningskortet at det gjaldt Bibliotek. PR #262 slått sammen 2026-12-15 (punkt 282). Spør om tallene stemmer med ekte data.
4e. **Sjanger og tagg i Søk-fanen (punkt 284, endret i punkt 292):** menyene «Alle sjangre» og «Alle tagger» under søkefeltet i Søk velges *før* søket og avgrenser det: sjanger søker i alle filmer hos TMDB (uten tekst: de mest populære), tagg søker blant filmene med taggen i appen. PR #271 slått sammen 2026-12-15 (punkt 293). Punkt 297: menyene er runde knapper på raden med Filmer/TV-serier (PR #275 slått sammen, punkt 298). Punkt 312: taggsøket viser alle filmene på én gang og antallet (Criterion: 269 filmer; Bibliotek viser 271 fordi to filmer står der to ganger; PR #280 slått sammen, punkt 313). Spør om det virker med ekte søk, særlig sjanger mot TMDB.
4f. **Lukkekrysset i filmvinduet (punkt 287)** er flyttet 24 px inn så det ikke dekker rullefeltet på PC. Slått sammen (PR #267) etter eierens ja. Spør om eieren har sett det.
4g. **Karaktermenyen lettere å lese (punkt 290):** gruppene er nå 9–10, 7–8, 4–6 og 1–3, og 10 og 9 står også under «Enkeltkarakter». Hvert valg vises som «★ 7–8 · 12 filmer»; karakterer uten filmer er grået ut. Slått sammen (PR #268) 2026-12-15 etter eierens ja, ingen D1-endring. Spør om eieren synes menyen er lettere å lese på iPhone.
4i. **IMDb-karakterer (punkt 295):** gult merke «IMDb 8,7» i søketreff, lister, Sett, Vil se, Bibliotek og Stream, og karakter + stemmer + lenke i filmvinduet. Hentes hver natt (cron `41 4 * * *`) fra IMDbs ikke-kommersielle datasett `title.ratings.tsv.gz`; IMDb-id fra TMDB (`/external_ids`). Tabellene `imdb_ids` og `imdb_ratings` laget i D1 2026-12-15 etter eierens ja. Admin-knappen «⭐ IMDb-karakterer» henter alt med en gang. Slått sammen (PR #273) 2026-12-15 etter eierens ja, «Tester» og «Workers Builds» grønne. **IMDb som filter (punkt 300):** knappen «IMDb» ved Sjanger/Tagg i Søk (8+, 7+, 6+, 5+, under 6; alene viser den titlene med best IMDb-karakter) og gruppen «IMDb-karakter» i karaktermenyen i lister, Sett og Vil se. Spør om merkene og filtrene virker live, og om eieren har trykket «⭐ IMDb-karakterer».
4h. **Bibliotek med én stor plakat i full bredde (punkt 294):** kom når visningen ble byttet (▦/☰) på en personside mens Bibliotek var tegnet i den andre visningen. Rettet: Bibliotek og Søk tegnes på nytt ved hvert bytte. Slått sammen (PR #274) 2026-12-15 etter eierens ja, bygget grønt. Spør om feilen er borte.
4j. **Én sjangerliste i Stream og Søk (punkt 322, erstatter 1-2-3-trykkene i punkt 301):** knappen «Sjanger» ved Filmer/TV-serier gir en liste med avkrysninger; bare titler der alle sjangrene er krysset av, vises (ukrysset = utelatt). I Søk finnes også «Barn» (bare TV-serier). Ingen D1-endring. PR #288 slått sammen 2026-12-15 etter eierens ja, bygget grønt (punkt 326). Spør om eieren synes det er enkelt nok, og om det gir for få treff (mange titler har flere sjangre). Neste: filteret skal bruke de samme sjangrene som redigeringen i filmvinduet.
4l. **14 felles sjangre (punkt 327, slått sammen i PR #292, punkt 328, ikke bekreftet live):** film og TV deler 14 sjangre (oversettelsestabell i `src/felles/sjangergrupper.ts` og `public/js/felles.js`); filter, visning, statistikk og redigering bruker dem, og rettede sjangre teller i Søk og Stream. Ingen D1-endring. Etter sammenslåing: be eieren trykke «Bruk alle forslagene» under «Sjangre → tagger» i Admin (22 undersjangre blir tagger, filmene beholder gruppen). Spør om The Abandons nå kommer med i Stream.
4n. **Sjangerlisten «minst én» (punkt 331, slått sammen i PR #294 med punkt 332, virker live, bekreftet av eieren 2026-12-15):** en tittel vises i Stream og Søk hvis den har minst én avkrysset sjanger (før: alle titlens sjangre måtte være krysset av). Ingen D1-endring. Med «Skjul titler med» (punkt 332) kan sjangre velges bort igjen (f.eks. Animasjon, Barn og familie). Etter sammenslåing: spør om The Abandons kommer med under Western.
4k. **Sette filmer dempes ikke lenger i Stream (punkt 314):** listevisningen i Stream ga sette titler blek rad/plakat; nå vises de som andre titler med sett-merket. Ingen andre lister gjorde dette. PR #285 slått sammen 2026-12-15 etter eierens ja, bygget grønt (punkt 315). Spør om eieren har sett det live.
4m. **Filmtip-karakter før IMDb (punkt 329):** eget merke «Filmtip 8,5» (oransje, logofargen) først og «IMDb 8,7» (gult) under, i én kolonne til høyre i alle lister, på egen linje under tittelen på plakatkortene og øverst i filmvinduet. I samme PR: IMDb-merket manglet på mange filmer i Stream (høyst 24 nye oppslag per kall, resten ble aldri spurt om igjen); nå spør klienten igjen, og nattjobben henter IMDb-id for Stream-katalogen også. Ingen D1-endring. Slått sammen (PR #295) 2026-12-15 etter eierens ja; «Tester» og «Workers Builds: filmtips» grønne. Ikke bekreftet live. Spør om eieren synes merkene står pent, og om Stream nå har IMDb på (nesten) alle filmene.
4o. **Søk og Stream ryddet (punkt 337–340, eieren 2026-12-15, én PR):** personene vises to om gangen med «Vis … personer til» og «Skjul» (huskes, gjelder Søk, Bibliotek og Stream); «Voksen» → «Adult» og «Mysterium» → «Mystery»; antall treff over listen i Søk (også TV-serier + sjanger); felt og menyer har 16 px skrift på mobil så Safari ikke zoomer inn og kutter Stream til høyre (ikke gjenskapt i Chromium, ikke testet på ekte iPhone). Slått sammen (PR #301) etter eierens ja; D1 kjørt først (7 titler har nå taggen «Adult», regelen er Adult → Adult, punkt 341). Ikke bekreftet live. Spør om Stream fortsatt kuttes på iPhone; send i så fall skjermbilde.
4h. **Admin-passordet (punkt 325, eierens valg 2026-12-15):** «Admin ✓» viser/skjuler bare admin-linjen, admin varer 7 dager og gjelder bare for navnet som skrev passordet, «Logg ut av admin» ligger i linjen, og vanlig «Logg ut» fjerner også admin. Samme i Samler. Alle må skrive admin-passordet én gang etter utrullingen. Spør om eieren slipper å skrive passordet hver gang nå.
5. **Vis to-do-listen** i «Bestemt for neste økt» og spør hva som er viktigst. Strekkodeleseren står øverst.
6. **Profilregel:** endres farger, topp, faner eller ikoner i Filmtip, skal Samler følge etter (og omvendt). Se [profil.md](profil.md). Admin-passordet (`ADMIN_PASSWORD`) er det samme i begge appene.
7. **TV-serier i Søk (punkt 275, 2026-12-15):** knappene Filmer / TV-serier under søkefeltet. Slått sammen 2026-12-15 (PR #256, punkt 283). Spør om eieren har prøvd det live.
8. Sjekk at ingen pull requests står åpne (`gh api repos/hallgeiro/filmtips/pulls`). Ved pausen 2026-12-15 var alle slått sammen (siste: PR #297 og dokumentasjons-PR-en etter den).

Samler (repo `hallgeiro/cd-samling`) har eget sesjonsnotat i `docs/sesjonsnotat.md` der.

- **Punkt 390:** V-Cinema Essentials-box set lagt inn (utgave 198, ni filmer). Flere år fra Arrow blir et spenn.
- **Punkt 389:** box set viser filmenes årsspenn og «utgitt <år>». Fem box set rettet i D1.
- **Punkt 388:** «Hent fra butikkene» tåler feil. Eieren må trykke én gang til for de 88 tomme Radiance-utgavene (id 104–192). Sjekk i D1 etterpå: `SELECT count(*) FROM library_editions WHERE note LIKE '%radiancefilms%' AND description IS NULL`.
- **Punkt 387:** Kilde-lenker i egen nedtrekksmeny på utgaven og i box set-vinduet.
- **Punkt 385–386:** apostrof i titler; «Hent fra lenke» legger til manglende bildetyper. Oppskrift for eieren: hent først fra Orbit DVD (god tekst og ekstramateriale), så fra blu-ray.com (forside og bakside). Orbit kan ikke testes herfra (ikke i nettverkslisten).
- **Punkt 384 (blu-ray.com):** egen tolkning, ryddige felt og fire omslagsbilder. Testet mot ekte sider (Mulholland Drive 4K, 12 Monkeys, A Quiet Place in the Country), ikke i nettleser fra appen. Anbefalt kilde for Criterion-utgaver, siden criterion.com blokkerer.
- **Punkt 383:** «Hent fra butikkene» går forbi utgaver som feiler, og ligger også under Importer ▾. Eieren må trykke én gang for de 133 Radiance-utgavene som manglet.
- **Punkt 382 (hent fra lenke på en utgave):** knapp på hver utgave og i box set-vinduet. Ikke prøvd i nettleser.
- **Punkt 381 (utgave fra butikklenke):** Importer ▾ → «Utgave fra butikklenke…». Virker mot Arrow, Eureka og Shopify-butikker; Criterion og Diabolik blokkerer. Ikke testet i nettleser mot ekte butikk fra appen. Katalogsjekk mot Criterion-lista er droppet (eieren 2026-12-15: «ikke gjør det … det blir mye å gå gjennom»). Etterarbeid gjort: 38 Radiance-filmer uten TMDB-treff ble rettet av eieren med Kryssjekk treff og Rett match, og fikk Radiance-tagg og underlabel-tagger.
- **Punkt 380 (hele Radiance-katalogen):** 145 nye Radiance-utgaver, 16 nye filmer (uten TMDB-id, kan ikke tagges før de rettes), tagger med underlabels. Eieren må trykke «Hent fra Radiance» for tekst og forsider. Ikke testet: at alle 145 produktsidene parses riktig.
- **Punkt 379 (Radiance-import):** butikken krever User-Agent; uten den fikk alle box set 403 og ble stående uten forside og tekst. Rettet. Eieren må åpne et Radiance-box set eller trykke «Hent fra Radiance» på nytt.

## Oppsummering 2026-12-15 (punkt 268–333, PR #251–297)

Skrevet ved pausen 2026-12-15 etter eierens ønske: «dokumenter underveis alltid og lag en oppsummering som kan brukes neste gang, gjør dette alltid». **Regel fra nå:** hver tråd dokumenterer i samme PR som endringen, og ved hver pause/slutt på økta skrives en slik oppsummering her (hva som er live, hva som gjenstår, neste steg).

**Live i dag (slått sammen, «Tester» og «Workers Builds» grønne; ikke bekreftet av eieren der ikke annet står).** Ingen pull requests står åpne.

| Område | Punkt | PR |
|---|---|---|
| Logoen lukker Tilgang-vinduet | 270 | #251 |
| Hjelp-side i appen (`public/hjelp.html`, «Hjelp» nederst og på innloggingen) | 272–274 | #253, #254 |
| TV-serier i Søk (Filmer / TV-serier) | 275, 283 | #256 |
| Stream: søk på tittel, «Vis alle tjenester», 12 tjenester og «Velg alle 12» | 276, 278 | #257, #260 |
| Låste referanselister i Lister (kategorier, ikon åpen bok) | 279, 285, 310, 320 | #259, #263, #276, #287 |
| Sjanger og tagg sammen i Bibliotek | 281 | #262 |
| Sjanger og tagg i Søk, valgt *før* søket, som knapper ved Filmer/TV-serier; taggsøk viser alle filmene | 284, 292, 297, 312 | #265, #271, #275, #280 |
| Lukkekrysset i filmvinduet dekker ikke rullefeltet | 287 | #267 |
| Karaktermenyen lettere å lese | 290 | #268 |
| Bibliotek med én stor plakat rettet | 294 | #274 |
| IMDb-karakterer automatisk (nattlig) og som filter i Søk og lister | 295, 300 | #273, #279 |
| Sette filmer dempes ikke lenger i Stream | 314 | #285 |
| Admin-passord: 7 dager, «Admin ✓» viser/skjuler linjen, «Logg ut av admin» (også i Samler) | 325 | #290 |
| Filmtip-karakter før IMDb i egne kolonner, IMDb i hele Stream | 329 | #295 |
| Sjangre: 1-2-3-trykk (301) → én sjangerliste (322) → 14 felles sjangre for film og TV (327) → «Vis titler med» minst én + «Skjul titler med» (331–332) | 301, 322, 327, 331–332 | #281, #288, #292, #294 |

**Sjangrene slik de er nå (viktig for neste økt):** 14 grupper i `src/felles/sjangergrupper.ts` og `public/js/felles.js` (`GENRE_GROUPS`). Sjangrene lagres som før (engelske navn / TMDB-id-er) og oversettes ved visning, telling og filtrering, så import gir ingen konflikter. Rettede sjangre (`genre_edits`) går foran TMDB-katalogen i Stream og Søk. Sjangerpanelet i Stream og Søk: «Vis titler med» (minst én, tom = alle) og «Skjul titler med» (ingen av disse); API-parametrene er `only` og `hide` (etiketter). 22 undersjangre (Film noir, Anime, Biografi …) er forslag under Admin → «Sjangre → tagger».

**Bekreftet live av eieren 2026-12-15 kl. 15.06 («alt dette virker»):** sjangerlisten i Stream (Western under Vis gir The Abandons; Vis/Skjul, punkt 331–332), Stream med 12 tjenester (276, 278), Filmtip-merket foran IMDb (329) og de låste referanselistene (279, 285, 310, 320).

**Gjenstår for eieren (spør om dette først):**
1. Trykke «Bruk alle forslagene» under Admin → «Sjangre → tagger» (22 undersjangre blir tagger og beholder treffene). Ikke bekreftet gjort.
2. Ikke bekreftet ennå: admin-passordet (325, alle må skrive passordet én gang), IMDb-filteret (300), Hjelp-siden med «Vis alle tjenester» (335).
3. Strekkodeleseren står fortsatt på vent (punkt 0 i «Bestemt for neste økt»).

**Neste steg (forslag, eieren velger):** se «Bestemt for neste økt». Ingen D1-endring står ute. Hjelp-siden er oppdatert (PR #299, punkt 335).

**Lærdom fra 2026-12-15:**
- Sjangerfilteret ble endret fire ganger samme dag (301 → 322 → 327 → 331–332). Vis eieren et konkret eksempel med ekte data (f.eks. The Abandons: Drama + Western) før en regel velges; «alle avkryssede» og «bare avkryssede» skjulte serier eieren ventet å se.
- Andre tråder slår sammen mens en PR venter. Sjekk `mergeable_state` (dirty = konflikt) før du venter på CI: GitHub kjører ikke «tester» på en PR med konflikt. Slå `origin/main` inn i grenen og gi punktene nye numre.
- Live-siden (`filmtip.fun`) nås ikke fra skyøkta; «Workers Builds» grønn på `main` er det Claude kan sjekke.

## Hva prosjektet er

«Filmtips» er en ikke-kommersiell filmapp for familie og venner: anbefalinger med karakter 1–10, bibliotek (CLZ-import, fysisk og filsamling), filmlister (også delte), «sett» med visninger, kommentarer og filmkveld med ønsker, avstemning og påmelding. Cloudflare Worker (Hono, TypeScript) + D1 + vanlig JS i `public/` med Tailwind som ferdig CSS-fil (`public/tailwind.css`). Live: <https://filmtips.hallgeirolsen.com>. Språk i appen, kommentarer og dokumentasjon: norsk bokmål. Oppsett: [../README.md](../README.md).

## Om brukeren og arbeidsmåten

Samme regler som i om-sorg (`hallgeiro/om-sorg`, docs/sesjonsnotat.md):

- Skriver norsk (Europe/Oslo). Svar på norsk, kort og konkret, uten å gjenta hele historikken. Brukerens gjøremål punktvis.
- **Har ikke terminal på jobb-PC-en.** Alt brukeren skal gjøre må kunne gjøres i nettleseren, i GitHub eller i Cloudflare-dashbordet. Publisering skjer bare via pull request som brukeren selv slår sammen (se [../CLAUDE.md](../CLAUDE.md)).
- **Alt arbeid dokumenteres underveis i `.md`-filer i repoet. Oppdater dokumentasjonen i samme commit som endringen:** nytt punkt i kronologien i `ARBEIDSLOGG.md`, `schema.sql` ved databaseendring, og dette sesjonsnotatet ved slutten av en økt eller etter en større endring. Skriv aldri at noe er dokumentert eller gjort uten at det faktisk er gjort. Skriv «virker live» først når brukeren har bekreftet det.
- Foretrekker å velge mellom alternativer (spørsmål med valg) fremfor åpne spørsmål. Vis en plan før endringer i mange filer.
- Test selv før push, og si ærlig hva som ikke er testet. Spør bare når noe ikke kan angres eller er uklart.

## Regler som gjelder hele tiden

- Arbeid på en gren, aldri rett på `main`. Pull request mot `main`. Claude spør «Skal jeg slå sammen?», og slår bare sammen (`gh api -X PUT …/pulls/<n>/merge`) etter at brukeren har svart ja i chatten (bestemt 2026-12-09). Aldri før SQL er kjørt, og aldri push til `main`. Sjekk `gh api repos/hallgeiro/filmtips/pulls/<n> --jq .merged` før hver ny push.
- Databaseendringer (D1) kjøres i remote-databasen *før* koden slås sammen, og `schema.sql` oppdateres i samme pull request.
- Hemmeligheter settes bare i Cloudflare (Runtime), aldri i koden. Repoet er offentlig.
- Titler vises på engelsk automatisk (se «Status nå»). Lagre ikke egne titlerettelser i tabellene; vis-laget tar seg av det.
- Ikke rør andre prosjekter på Cloudflare-kontoen (`cd-samling`, `vindusrekka`, `om-sorg`, `karmoy-fiskeapp`).
- En pull request som *bare* endrer dokumentasjon (`.md`) kan Claude slå sammen uten å spørre (eieren 2026-12-11). Kode og D1 krever fortsatt ja.
- **Høyst to tråder (oppgaver) jobber samtidig** (regel fra sjette økt 2026-12-12). Flere samtidige pull requests ga gjentatte konflikter i `ARBEIDSLOGG.md`, `sesjonsnotat.md`, `index.html` og `tailwind.css`.

## Status nå (femte og sjette økt, sist oppdatert 2026-12-12)

| Område | Hva | Status |
|---|---|---|
| Engelske titler | Søk spør TMDB på `en-US` og `nb-NO`, viser engelsk tittel med originaltittel under (ARBEIDSLOGG 45). Lagrede titler byttes til engelsk ved visning av en middleware på `GET /api/*` (46) | I `main`. **Virker live**: «Hard Boiled» og en spansk tittel bekreftet av brukeren 2026-12-09 |
| Samarbeid om lister | Eieren legger til medlemmer direkte; medlemmer kan legge til, fjerne og flytte filmer (47) | Slått sammen (PR #9). Samarbeid **ikke bekreftet** av eieren |
| Felles «Best 2026» | Lister med samme navn slås sammen til en levende rangert visning (plassering + 0,25 per liste) (47) | Slått sammen (PR #9), **i bruk** (eieren lagret en fellesliste 2026-12-09) |
| Knapperad i listevisning | Rediger, Samarbeid og Slett liste i fanestil (49, PR #10) | I `main`. **Virker live**, bekreftet av brukeren 2026-12-09 |
| Listevisning i CLZ-stil | `filmRow()` i Bibliotek, Søk, lister, Sett og fellesliste (52) | Slått sammen (PR #12), **virker live** (sett i eierens skjermbilder 2026-12-09) |
| Regissør i listevisninger | Under tittelen i Bibliotek, Søk, lister, Sett og fellesliste (53) | Slått sammen (PR #13), **virker live** (sett i eierens skjermbilder 2026-12-09) |
| Anbefalinger i ny stil | Feed med `filmRow()`, regissør og engelsk tittel (54) | Slått sammen (PR #14), **virker live** (sett i eierens skjermbilder 2026-12-09) |
| Medvirkende i filmvinduet | Regi, foto, manus og skuespillere (55). Slått sammen (PR #15), trangt på mobil ifølge brukeren, rettet i 56: etikett over navn, 5 skuespillere + «Mer» | Slått sammen (PR #15 og #16), **i bruk**; den kompakte mobilvisningen er ikke eksplisitt bekreftet |
| Tøm-knapp i søkefelt | ✕ i alle søkefelt (57). Slått sammen (PR #17), men ✕ lå langt unna feltet på nett; rettet i 58 | Slått sammen (PR #17 og #18), **ikke bekreftet** av eieren |
| Regissør: søk og regissørside | Regissørtreff i Søk, klikkbare regissørnavn overalt, regissørside med filmene etter år (59) | Slått sammen (PR #19), **virker live** (brukt av eieren, rettet i 71) |
| Dobbel bibliotekliste | «Vis i biblioteket» ga hver film to ganger (60) | Slått sammen (PR #20), **ikke bekreftet av eieren** |
| Tilbake til regissørlisten | Film åpnet fra regissørsiden: × og «←» går tilbake til listen (61) | Slått sammen (PR #21), **ikke bekreftet av eieren** |
| Fjern film fra biblioteket (admin) | «🗑 Fjern fra biblioteket» i filmvinduet og «🗑 Slett film» i Rett match (62) | Slått sammen (PR #22), **ikke bekreftet av eieren** |
| Regissør med mange filmer | Miike ga feilmelding; id-ene deles i bolker (63) | Slått sammen (PR #23), **virker live** (bekreftet av eieren 2026-12-09) |
| Filmkveld: steg og stemmesortering | Stegvisning (Svar → Foreslå → Stem → Vinner) og ønsker sortert etter stemmer med «Leder: …» (64) | Slått sammen (PR #25), **virker live** (bekreftet av eieren 2026-12-09) |
| Filmkveld: C–F | Alle kan foreslå kveld, «Etter kvelden» (sett, karakter, ta med ønsker), presist varsel, kopier oppsummering (65) | Slått sammen (PR #26), **i bruk**; hele flyten er ikke testet (se «Bestemt for neste økt») |
| Spilletid overalt | Spilletid fra TMDB på filmer som ikke er i biblioteket, i alle listevisninger, også Søk, fellesliste og regissørside (66) | Slått sammen (PR #29), **virker live** (bekreftet av eieren 2026-12-09) |
| Lagre fellesliste | «💾 Lagre som min liste» i fellesliste-visningen (67) | Slått sammen (PR #31), **virker live** (bekreftet av eieren 2026-12-09) |
| Varsel om ny liste | Banner og prikk når noen har lagt deg til i en liste (68) | Slått sammen (PR #31), **ikke sett av eieren** |
| Lyst utseende (A) | Lyst som standard, det gamle mørke kan velges nederst på siden; alt lyst i `public/lys.css` (69). Grønt gjort lysere og lettere å lese (70) | Slått sammen (PR #32 og #33). **Virker live** (bekreftet av eieren 2026-12-09: lyst utseende i bruk, grønt lett å lese). Ikke alle skjermbilder er sett enkeltvis |
| Regissørside via filmen | Regissøren finnes i filmens medvirkende i stedet for navnesøk (71), rettet etter tom regissørside for «Tigers Are Not Afraid» og «The Visitor» | Slått sammen (PR #35), **virker live** (bekreftet av eieren 2026-12-09) |
| Plex-import | «Importer Plex-XML…» under Admin: oversikt først, så Fil på eksisterende og nye filmer fra TMDB (72). Kjørt av eieren 2026-12-09 og dobbeltrader ryddet (73) | Slått sammen (PR #37), **virker live** (importen kjørt med ekte Plex-fil, 6 668 titler etter rydding) |
| Logo til start | Trykk på «🎬 Filmtips» går til Søk-fanen og nullstiller (74) | Slått sammen (PR #39), **virker live** (bekreftet av eieren 2026-12-09) |
| «Slett» i Anbefalinger | Flyttet ned til «Kommenter»-linjen, så karakterene står på linje (75). Gjorde at «Kommenter» ikke virket; rettet i 77 | Slått sammen (PR #41 og #43). **Virker live** (bekreftet av eieren 2026-12-09: karakterene står på linje, og kommentering virker) |
| Dato på visning | Årstallet ble feil (0026) mens man skrev; lagres nå først når året er helt (76) | Slått sammen (PR #42), **virker live** (bekreftet av eieren 2026-12-09) |
| Hel beskrivelse | Filmvinduet viser hele beskrivelsen, ikke kuttet etter 300 tegn (78), med ti linjer og «Mer ▾» (79) | Slått sammen (PR #46 og #47), **ikke bekreftet av eieren** |
| Filmkveld: dato og sletting | Synlig datofelt; den som oppretter en kveld kan slette den, med varsel (80). Ny kolonne `movie_nights.created_by` (kjørt i D1 2026-12-09) | Slått sammen (PR #48). Sletting **virker live** (bekreftet av eieren 2026-12-09); datofeltet på mobil ikke eksplisitt bekreftet |
| Fyll inn manglende | «Rett match» fyller inn år/regissør/spilletid, og ny admin-knapp «Fyll inn manglende» for de 58 som mangler (81) | Slått sammen (PR #50), **ikke kjørt ennå** |
| Rutenett: tid og karakter | Spilletid og karaktermerke på kortene i Bibliotek og Søk (82) | Slått sammen (PR #51), **virker live** (sett i eierens skjermbilde 2026-12-09, f.eks. «128 min · Fil») |
| Eget cover | Admin laster opp cover i «Rett match»; lagres i ny tabell `covers` (83). Tabellen ble opprettet i D1 2026-12-09 før sammenslåing | Slått sammen (PR #52), **virker live** (bekreftet av eieren 2026-12-09, f.eks. «Lovers Rock») |
| Rett tittel/år/regissør | Felt i «Rett match» for å rette tittel, år og regissør for hånd (84) | Slått sammen (PR #54), **virker live** (bekreftet av eieren 2026-12-09, Small Axe-titlene rettet) |
| Sikkerhet: PIN-lås | Samtidige PIN-forsøk kan ikke lenger omgå låsen; README oppdatert (86) | Slått sammen (PR #57), live; eieren har ikke meldt om problemer med innlogging |
| Personsider | Søk og sider for skuespillere, foto og manus, som for regissører (87), og «Vis i biblioteket» for alle roller (88) | Slått sammen (PR #58 og #59). 88 **virker live** (eieren fant Christian Bales filmer via «Vis i biblioteket»; 2026-12-10: 19 filmer, som i D1); 87 er i bruk |
| Bibliotekstruktur | Uten UNIQUE(title, year), med `source_title`/`manual`, og `library_people` for søk på skuespillere (89). SQL kjørt i D1 2026-12-09 (6 667 rader, alle like etter kopiering; 3 merket manual) | Slått sammen (PR #60). «Hent medvirkende» **kjørt ferdig** 2026-12-10 (0 igjen i D1, 118 460 medvirkende) |
| Sikkerhetskopi | «⬇ Sikkerhetskopi» (lokal fil) og nattlig kopi til R2 `filmtips-backup`, 30 beholdes (90) | Slått sammen (PR #61). Nedlasting og nattlig kopi **virker live** (eieren 2026-12-10: «Nattlige kopier i skyen: 1, siste 2026-12-10») |
| Gjenoppretting | «↺ Gjenopprett…» under Admin, med ny kopi i R2 først og bekreftelse med GJENOPPRETT (91) | Slått sammen (PR #62), **ikke prøvd mot ekte data** |
| Personkort i Bibliotek | Søk i Bibliotek viser personkort øverst, som i Søk (92) | Slått sammen (PR #63), **virker live** (bekreftet av eieren 2026-12-09) |
| Personsøk per rolle | Én rad per rolle med «N filmer · M i biblioteket» (95) | Slått sammen (PR #69), **virker live** (eieren 2026-12-10: tre rader for Clint Eastwood) |
| Skjul personkort ved filter | Personkortene i Bibliotek skjules mens et person-/regissørfilter er valgt (96) | Slått sammen (PR #70, med i #71), **virker live** (eieren 2026-12-10) |
| Alle roller | Rad «🎞️ alle roller» i personsøket, personside med rollemerker og rollefilter, «Vis i biblioteket» for alle roller (97) | Slått sammen (PR #71), **virker live** (eieren 2026-12-10: rollemerker, rollefilter og «Vis i biblioteket») |
| Fold ut roller | Personer med flere roller vises som én rad; «Vis rollene ▾» folder ut rollene (98) | Slått sammen (PR #72), **virker live** (eieren 2026-12-10). Knappen flyttes inn i raden i 99 |
| Bidrag i raden | «Vis bidrag ▾» inne i raden «alle bidrag» (99), og «roller» heter «bidrag» i alle synlige tekster (100) | Slått sammen (PR #74), **virker live** (eieren 2026-12-10) |
| Navn åpner alle bidrag | Trykk på et navn i filmvinduet eller i lister åpner personsiden med alle bidrag (102) | Slått sammen (PR #76), **virker live** (eieren 2026-12-10: Dirty Harry → Clint Eastwood, og en ren skuespiller som før) |
| Menyer nederst | «💾 Sikkerhetskopi ▾» og «⬆ Importer ▾» ved siden av lyst/mørkt-knappen, statuslinjen flytende nederst (104) | Slått sammen (PR #78), **virker live** (eieren 2026-12-10: menyene og valgene vises; ingen import eller gjenoppretting kjørt fra dem ennå) |
| Admin-knapper øverst | Samme stil som knappene nederst, med ikoner (106) | Slått sammen (PR #80), **virker live** (eieren 2026-12-10: «ser bra ut») |
| Letterboxd-import | Én liste om gangen fra Letterboxd-eksporten, via «⬆ Importer ▾» → «Letterboxd-liste…» (108) | Slått sammen (PR #82), **virker live** (eieren 2026-12-10: 103 av 104 funnet). Retting av filmer som ikke ble funnet (109, PR #83) **virker live** (eieren 2026-12-10: listen importert på nytt, nr. 5 på riktig plass) |
| Letterboxd: bare filmer | Importen søker ikke etter TV-serier (111). Samme tittel med annet år hos TMDB tas med som usikkert treff, og Letterboxd-året beholdes (112) | Slått sammen (PR #85 og #86). «Force of Evil» funnet for hånd og riktig i listen; bibliotekraden rettet med Rett match (113). 112 virker live: ved ny import valgte eieren TMDB-treffet med 1950, og listen viser 1948. «Force of Evil» ble ikke funnet automatisk (det usikre treffet slo ikke inn) og måtte søkes opp |
| TV-knapp i Bibliotek | «📺 TV» blant formatknappene viser bare TV-titler (114) | Slått sammen (PR #88), **virker live** (eieren 2026-12-10: 99 TV-titler i Fysisk bibliotek, 2 til i Filsamling = 101) |
| Lister i plakatvisning | ▦/☰ over filmene i en liste, samme valg som Søk og Bibliotek; nummer i hjørnet og ◀ ▶ ✕ under kortet (116) | Slått sammen (PR #90), **virker live** (eieren 2026-12-10, Scorsese-listen) |
| Letterboxd for alle | «⬆ Importer liste fra Letterboxd» i Lister-fanen, for alle innloggede (118) | Slått sammen (PR #92), **virker live** (eieren 2026-12-10, testet uten admin: listen lagret som hans) |
| Lister som plakatvegg | Kort med plakatrute, filterknapper (Mine, Delt med meg, Andres, Felles, Sett, Alle), søk og sortering (120) | Slått sammen (PR #94), **virker live** (eieren 2026-12-10) |
| Letterboxd: sett, karakterer, dagbok | «⬆ Fra Letterboxd ▾» → «Sett, karakterer og dagbok…» (watched/ratings/diary.csv), og veiledning for å hente filene (122) | Slått sammen (PR #96), **virker live** (eieren 2026-12-10: 8 367 sett, 8 355 karakterer, 2 100 visninger i D1) |
| «Sett» med mange filmer | Ingen grense på 2 000, 200 rader om gangen med «Vis flere», lett oppsummering til kortet i Lister (123) | Slått sammen (PR #97), **virker live** (eieren 2026-12-10: «Alle (8367)», «Vis flere» virker) |
| «Vil se» (watchlist) | Knapp i filmvinduet, kort og filter i Lister, egen side, import av watchlist.csv; fjernes når filmen er sett. Ny tabell `watchlist` (125) | Slått sammen (PR #99), **virker live** (eieren 2026-12-10: 367 filmer importert; knappen virker) |
| «Å rette» | Filmer som ikke ble funnet ved import, lagres og kan rettes senere fra kortet «🛠 Å rette» i Lister; Sett og Vil se med plakatvisning; knappen heter bare «🎯 Vil se». Ny tabell `import_fix` (127) | Slått sammen (PR #100); virker live (4 filmer lagret ved ny watchlist-import, sjekket i D1). Linjen over plakatveggen (128) **virker live**. Søk med TV bygget om (129, PR #102) **virker live** (eieren 2026-12-10: Lisey's Story, Brand New Cherry Flavor og Archie rettet og står på Vil se som TV; Vil se = 371). Tokyo Decadence (trolig voksenmerket hos TMDB, søket bruker `include_adult=false`) ble funnet med IMDb-kode. «Å rette» er tom; Vil se = 372 |
| Likt bibliotekantall for personer | Personkortet i Søk teller som personsiden; «Vis i biblioteket» bruker TMDB-id for alle roller, også regi (CLZ «Shohei Imamura» ≠ TMDB «Shōhei Imamura»); nye/rettede filmer får medvirkende med en gang (132) | Slått sammen (PR #105) 2026-12-11, bygget grønt. **Ikke bekreftet av eieren** (sjekk Imamura og Oshima). Ingen filmer mangler medvirkende lenger (sjekket i D1 2026-12-11) |
| «Fjern match» beholder eget cover (133) | Før ble `poster_path` alltid tømt | Slått sammen (PR #106) 2026-12-11, bygget grønt. **Ikke prøvd live** (Lovers Rock ble koblet til episoden med SQL i stedet, så knappen er ikke brukt) |
| Regi-navn i «Vis i biblioteket» | Bibliotekfilmer med regissørens navn i regissørfeltet tas med når TMDB ikke har regi for filmen (135a) | Slått sammen (PR #109) 2026-12-11. Ikke bekreftet hver for seg |
| Film koblet til TV-episode | Small Axe-filmene (Mangrove, Lovers Rock, Alex Wheatle) er koblet til episodene hos TMDB med medvirkende derfra; ny kolonne `library.episode` (136). Søk viser «📀 Bare i biblioteket» (137). «Hent medvirkende» tar episoderader (138a) | Slått sammen (PR #110, #113, #117) 2026-12-11, bygget grønt. Koblingen gjort med SQL i D1 etter eierens ja. **Virker live** (eieren 2026-12-11: «Virker nå», Lovers Rock finnes i Søk og Bibliotek; 19 medvirkende per film i D1) |
| Søk med person og navn uten aksenter | Personfilter tømmer søkefeltet (143); søkenøkler så «almodovar», «koreeda», «oconnor» og «william wellman» finner riktig (145, kolonnene `search_key` og `name_key`); nytt søk fjerner personfilteret (146) | 143 (PR #119), 145 (PR #122, SQL kjørt i D1 2026-12-11) og 146 (PR #123) slått sammen 2026-12-11, bygget grønt. 145 **virker live** (eieren 2026-12-11: «almodovar» og «koreeda» virker; alle 6 672 filmer og 118 675 medvirkende har nøkkel i D1). 143 og 146 ikke bekreftet hver for seg |
| Like høye plakater | Kort i rutenettet (Søk, Bibliotek, lister) har plakaten øverst, så alle plakater står på linje (135) | Slått sammen (PR #107) 2026-12-11, **virker live** (eieren 2026-12-11, sammen med 139) |
| Rette hjørner på plakatkort | Kortene i rutenettet og plakatveggen i Lister har rette hjørner (139) | Slått sammen (PR #114) 2026-12-11, **virker live** (eieren 2026-12-11: «ser riktig ut nå») |
| Karakter med stjerner | Ti stjerner med halve steg (1, 1,5 … 10) i filmvinduet, trykk eller dra; halve karakterer lagres som desimal uten D1-endring (138) | Slått sammen (PR #112) 2026-12-11, bygget grønt. **Virker live** (eieren 2026-12-11: «Stjerneskalaen virker fint») |
| Nye brukere Roy og Odd Harald | Lagt til i `vars.USERS` i `wrangler.jsonc`; lager PIN selv første gang (144) | Pull request åpnet 2026-12-11. **Ikke bekreftet av eieren**; navnet med mellomrom er ikke prøvd i nettleser |
| Ny bruker Egil (EM) | Lagt til i `vars.USERS` og `vars.INITIALS` i `wrangler.jsonc`; lager PIN selv første gang (171) | Pull request åpnet 2026-12-12. **Ikke bekreftet live** |
| «Vis i biblioteket» følger bidraget (172) | Knappene på personsiden teller bare filmer i bidraget som er valgt (Regi, Manus …); 0 gir ingen knapp, bare «Ingen filmer som regissør i biblioteket» | Pull request åpnet 2026-12-12. Prøvd i Chromium med falske data, **ikke bekreftet live** (sjekk Russell Crowe med Regi og Leonardo DiCaprio med Manus) |
| Sette filmer på «Vil se» (173) | «🎯 Vil se igjen» for filmer man har sett; fjernes først ved ny visning (eller dagbokdato etter at filmen kom på listen). Karakter/avkrysning på en sett film lar den stå. Watchlist-import tar med sette filmer | Slått sammen (PR #153) 2026-12-12 etter eierens ja, bygget grønt; koden er ute på siden (sjekket i nettleser). Testet med `npm test`; **ikke prøvd i appen av eieren** |
| Plakatvisning på personsider (174) | ▦/☰ ved sorteringsknappene på personsiden, samme valg (`lib.view`) som resten av appen; plakatkort som i lister, med bidrag og rollenavn; årsoverskrifter bare i listevisning | Slått sammen (PR #154) 2026-12-12, «Workers Builds» grønn og ny `app.js` ute på siden (sjekket). **Ikke bekreftet av eieren** |
| Rette hjørner på alle plakater | Også filmvinduet, radvisning, søketreff, filmkveld og ønskeliste har rette hjørner (175) | Slått sammen (PR #156) 2026-12-12, bygget grønt og ny `app.js` ute. **Ikke bekreftet av eieren** |
| Hele plakaten i filmvinduet | Plakaten strekkes ikke lenger til tekstens høyde og beskjæres ikke; 2:3 med `self-start` (186) | Slått sammen (PR #170) 2026-12-12, bygget grønt og ny kode ute. **Ikke bekreftet av eieren** |
| IMDb som filter (300) | Knappen «IMDb» i Søk (`imdb=8-11` til `/api/search`), gruppen «IMDb-karakter» i karaktermenyen i lister/Sett/Vil se (`imdb_rating` i `filmInfoCols`) | Slått sammen (PR #279) 2026-12-15 etter eierens ja; «Tester» og «Workers Builds» grønne. Prøvd i vitest og Chromium (karaktermenyen) med falske data; søket med IMDb er bare prøvd i vitest (TMDB er sperret lokalt) |
| IMDb-karakterer (295) | Merke «IMDb 8,7» i kort og rader (`.imdb-slot`, fylt av `public/js/imdbkarakter.js`), karakter og stemmer i filmvinduet. Nattjobb leser IMDbs datasett; lagrer bare filmer i appen, viste søketreff og titler med minst 10 000 stemmer | Tabellene laget i D1 2026-12-15 etter eierens ja. Prøvd i vitest og Chromium mot lokal `wrangler dev` med falske karakterer. **Ikke prøvd mot det ekte datasettet** (adressen er sperret i skyøkta) |
| Stream: 12 tjenester og «Velg alle 12» (278) | MUBI og YouTube Premium med blant de 12; ett kryss velger eller fjerner alle 12; høyst 3 kataloger hentes samtidig | Slått sammen (PR #260) 2026-12-15 etter eierens ja; «Tester» og «Workers Builds» grønne. Prøvd i vitest og Chromium med falske data, **ikke bekreftet live** |
| Stream: søk på tittel og «Vis alle tjenester» (276) | Søkefeltet i Stream søker i tittel/originaltittel (personforslag som før); de 10 mest populære tjenestene vises, avkrysning viser alle | Slått sammen (PR #257) 2026-12-15 etter eierens ja; «Tester» og «Workers Builds» grønne. Prøvd i vitest og Chromium med falske data, **ikke bekreftet live** (hvilke 10 tjenester som vises øverst er ikke sett med ekte TMDB) |
| Tilgang per bruker (263) | «🔒 Tilgang» i admin-raden: avkrysning per bruker for Stream, Bibliotek, Lister, Filmkveld, Statistikk og Chat. 403 fra serveren og bibliotekmerkene fjernet fra svarene; fanene skjules. Ny tabell `user_access` (ingen rad = alt) | PR #247 slått sammen 2026-12-14. **Virker live** (eieren 2026-12-14). Ny bruker fra Admin (268) i egen pull request |
| Trailer (260) | Lite YouTube-bilde med ▶ i film- og TV-vinduet, utvides til full bredde og spilles ved trykk; «YouTube ↗». `GET /api/:type/:id/trailer`, CSP slipper inn `i.ytimg.com` og `youtube-nocookie.com` | Slått sammen (PR #241) 2026-12-14 etter eierens ja; «Tester» og «Workers Builds» grønne, koden ute på siden. Prøvd i vitest og Chromium med falsk trailer, **virker live** (eieren 2026-12-14: «Trailer virker») |
| Tagger (254) | «🏷 Legg til tagg» i filmvinduet (f.eks. «Director's cut»), felles for alle; menyen «Alle tagger» over listene og Bibliotek. Ny tabell `film_tags` | `film_tags` laget i D1 2026-12-14 etter eierens ja, PR #237 slått sammen. **Virker live** (eieren 2026-12-14: «Tagger er i orden») |
| Redigerbare sjangre (246) | «✎» i filmvinduet: velg blant sjangrene i appen eller lag ny; felles for alle, overstyrer TMDB og CLZ. Ny tabell `genre_edits` | `genre_edits` laget i D1 2026-12-14 etter eierens ja, PR #230 slått sammen. Prøvd i vitest og Chromium med falsk TMDB, **ikke bekreftet live** |
| Strømmekatalog «Stream» (222, 225) | Knappen «Stream» under søkefeltet i Søk (flyttet fra Lister i 225): velg norsk strømmetjeneste og se alle filmene der (TMDB discover, JustWatch), med sjanger, språk, sortering, «Skjul sette» og merkene Sett/Vil se | Slått sammen (PR #206 og #208) 2026-12-13 etter eierens ja; «Tester» og «Workers Builds» grønne, koden ute på filmtip.fun. **Ikke prøvd mot ekte TMDB** (Claudes nettleser er ikke logget inn); eieren bedt om å sjekke Filmoteket og NRK TV |
| Backend delt opp (207) | `src/index.ts` delt i `src/felles/` og `src/ruter/`, koden flyttet uendret; se «Hvor ligger koden» i ARBEIDSLOGG | Slått sammen (PR #189) 2026-12-13 etter eierens ja; «Tester» og «Workers Builds» grønne, API-et svarer live (209). **Ikke bekreftet av eieren** i appen |
| Appen delt opp (210) | `public/app.js` delt i 14 filer i `public/js/`, koden flyttet uendret; se «Hvor ligger koden (app)» i ARBEIDSLOGG | Slått sammen (PR #193) 2026-12-13 etter eierens ja; «Tester» og «Workers Builds» grønne, `js/navigasjon.js` ute på live-siden (212). Gammel og ny app gir lik HTML i Chromium. **Ikke bekreftet av eieren** |
| Kalenderen i Statistikk (211) | Forklaring på fargene (visninger per dag) og «Dager med film»/«Beste rekke» for dagene kalenderen viser (ikke alle år) | Slått sammen (PR #194) 2026-12-13 etter eierens ja; «Tester» og «Workers Builds» grønne, ny `statistikk.js` ute på live-siden (sjekket). **Ikke bekreftet av eieren** |
| Statistikk-dashboard, trinn 1 (189) | Ny fane «Statistikk» (skisse D): nedtrekk for personer og periode, underfaner, sammenleggbare kort, «Ditt filmår»; `GET /api/stats` i `src/statistikk.ts`. Bare tall vi har data til i dag | Slått sammen (PR #173) 2026-12-12 etter eierens ja; «Tester» og «Workers Builds» grønne, `statistikk.js` ute på live-siden (sjekket). Prøvd med falske data, **ikke bekreftet av eieren med ekte data** |
| Statistikk-dashboard, trinn 2 (192) | Timer sett, lange/korte, sjangre, mest sette regissører og lengst/kortest i «Ditt filmår», fra biblioteket og `film_info`. Kjør «Hent filminfo» (admin, het «Hent sjangre») for fullstendige tall | Slått sammen (PR #177) 2026-12-12 etter eierens ja; «Tester» og «Workers Builds» grønne, ny `statistikk.js` ute på siden (sjekket). **Ikke bekreftet av eieren**; «Hent sjangre» ikke kjørt ennå |
| Statistikk-dashboard, trinn 3 (195) | Underfanen «Verden» (land, originalspråk, hvor kjente filmene er) og «Smak mot TMDB» under Smak. Fire nye kolonner i `film_info`; «Hent filminfo» henter nå for alle sette filmer | Kolonnene lagt til i D1 etter eierens ja, slått sammen (PR #181) 2026-12-12; «Tester» og «Workers Builds» grønne, ny `statistikk.js` ute på siden (sjekket). **Ikke bekreftet av eieren**; «Hent filminfo» ikke kjørt ennå |
| Statistikk: avkrysset som sett telles i perioden (197) | Filmer uten visning telles i året de ble krysset av (ikke i kalender/rekker); dager med over 20 avkrysninger er etterregistrering og telles bare under «Alle år» | Slått sammen (PR #182) 2026-12-12 etter eierens ja; «Tester» og «Workers Builds» grønne, ny `statistikk.js` ute på siden (sjekket). **Ikke bekreftet av eieren** |
| Statistikk, trinn 4a: mål og milepæler (199) | «Mål for året» (filmer/timer, i rute eller bak) og «Milepæler» under Oversikt. Ny tabell `stat_goals` | Tabellen laget i D1 etter eierens ja, slått sammen (PR #184) 2026-12-12; «Tester» og «Workers Builds» grønne, ny `statistikk.js` ute på siden (sjekket). **Ikke bekreftet av eieren** |
| Statistikk, trinn 4b: «Oppdag» (201) | Klassikere du ikke har sett (fra lister i appen) og Vil se på strømming i Norge | Slått sammen (PR #186) 2026-12-12 etter eierens ja; «Tester» og «Workers Builds» grønne, ny `statistikk.js` ute på siden (sjekket). **Ikke bekreftet av eieren**; strømming ikke prøvd mot TMDB |
| Årstall på plakatene (176) | Plakatvisning sortert på år har ingen årsoverskrifter lenger (ga én plakat per rad for f.eks. Tom Hardy og Kore-eda); årstallet står som merke på hver plakat. Listevisningen beholder overskriftene | Slått sammen (PR #155) 2026-12-12 etter eierens ja, «Workers Builds» grønt, den nye `app.js` er ute på siden. **Ikke bekreftet av eieren** |
| Kommentarer uten anbefaling (179) | Ny del «Kommentarer» i filmvinduet (film og TV): alle ser, bare den som skrev (og admin) kan slette. Ny tabell `film_comments` | Slått sammen (PR #160) 2026-12-12 etter eierens ja; tabellen laget i D1 først. «Workers Builds» grønn, og `app.js` på siden har den nye koden (sjekket). **Ikke prøvd i appen av eieren** |
| Lister som liste (178) | ▦/☰-knapp over plakatveggen i Lister viser listene som rader (plakat, navn, eier, antall); samme valg som ellers i appen | Slått sammen (PR #158) 2026-12-12 etter eierens ja; `app.js` på live-siden har knappen (sjekket med `?sjekk=`). **Ikke bekreftet i appen av eieren** |
| Filter for sjanger, regissør og karakter (180) | Nedtrekk over Bibliotek, Sett, Vil se og egne lister; regissører med antall filmer; karaktergrupper 10, 9, 7–8, 4–6, 1–3 og enkeltkarakter. Sjangre vises på norsk på filmene og i filmvinduet. Ny tabell `film_info` og admin-knappen «🏷 Hent sjangre» | `film_info` laget i D1 2026-12-12 etter eierens ja, deretter slått sammen (PR #161). Admin må kjøre «🏷 Hent sjangre» én gang. Ikke prøvd live |
| «Sett» laster raskere (182) | De 200 nyeste vises først, resten hentes etterpå; filternedtrekkene kommer når alt er hentet; listen huskes per bruker. Engelske titler hentes fra D1 i 9 parallelle spørringer i stedet for 210 etter hverandre | Slått sammen (PR #166) 2026-12-12 etter eierens ja; «Workers Builds» og «Tester» grønne, og ny `app.js` er ute på siden (sjekket). Målt lokalt (første visning 531 → 64 ms), **ikke målt eller bekreftet live** |
| Nye ikoner (184) | Lucide-linjeikoner i stedet for emoji (`public/ikoner.svg`, `ik('navn')` i `app.js`); fanene ligger nederst med ikon over tekst på mobil og iPad, øverst på PC | Slått sammen (PR #167) 2026-12-12 etter eierens ja, bygget grønt. Prøvd i Chromium (iPhone, iPad, PC), **ikke på ekte telefon** og ikke bekreftet av eieren |
| Fanelinjen på mobil (191) | Sju faner: «Anbefalt» i stedet for «Anbefalinger» nederst, 10 px tekst og 22 px ikoner, for lange navn kuttes med … | Slått sammen (PR #176) 2026-12-12 etter eierens ja, bygget grønt. Prøvd i Chromium (360 px og iPhone 13), **ikke på ekte telefon** |
| Chat mellom brukerne (187) | Fanen «Chat»: ett felles rom i sanntid (Durable Object `ChatRoom` + WebSocket), «Pålogget nå», «… skriver …», prikk ved uleste, «Del i chat» i filmvinduet. Meldingene ligger i objektets egen lagring, ikke i D1 (og ikke i sikkerhetskopien) | Slått sammen (PR #172) 2026-12-12 etter eierens ja; «Workers Builds» og «Tester» grønne, og `chat.js` ligger ute på siden (sjekket med `?sjekk=172`). **Ikke prøvd i appen av eieren** eller på ekte telefon |
| Egne biblioteker | Kolonnen `library.owner`; meny «📚 Mitt bibliotek / Hallgeirs bibliotek» i Bibliotek; valgt bibliotek styrer listen og 📀-merkene overalt; bare eieren endrer, admin kan rette alle; medvirkende deles (148) | SQL kjørt i D1 2026-12-11 etter eierens ja (6 671 rader → Hallgeir; kopien `library_backup_20261211` slettet etter 166). Slått sammen (PR #126) 2026-12-11, bygget grønt. Eieren har prøvd som Odd Harald (merket var uklart, rettet i 151) |
| Initialer i 📀-merket | Merket viser alle bibliotekene med initialer (HO, ESO, DGK, RR, OHS, EM i `vars.INITIALS`), eget bibliotek i aksentfarge; legg til/fjern i filmvinduet gjelder alltid eget (151) | Slått sammen (PR #128) 2026-12-11. **Ikke bekreftet live** |
| Flere biblioteker: rettelser | Personkort og personside teller per eier («📀 RR 2 · HO 19») med «Vis i HO (19)» per bibliotek; Kryssjekk og Fyll inn i Bibliotek for hver eier; «⬇ Last ned mitt bibliotek» (CSV); advarsel per eier før Gjenopprett, som fortsatt bare er for admin (165) | Slått sammen (PR #139) 2026-12-11. **Ikke prøvd live** |
| Tryggere innlogging (153) | Sperre per nett-adresse (5 feil) og samlet per navn (20 feil), låsetid som dobles per runde opptil 24 t, også for admin-passordet; 4–5-sifrede PIN-er godtas ikke; «Nullstill PIN» opphever sperren. Ny tabell `login_locks` | Tabellen `login_locks` laget i D1 2026-12-11 etter eierens ja, deretter slått sammen (PR #130). Prøvd lokalt i `wrangler dev`; **ikke bekreftet live** |
| Tilbake-knapp og hjemskjerm (154) | Telefonens tilbake-knapp lukker det øverste vinduet i stedet for å forlate appen; manifest og ikon for «Legg til på startskjermen» | Slått sammen (PR #131) 2026-12-11 etter eierens ja. Prøvd i Chromium med mobilemulering, **ikke på ekte telefon** |
| Tilbake på iPhone (156) | Sveip mot høyre lukker vinduet; historikk-steget legges inn rett etter trykket | Slått sammen (PR #133); **virker live** (eieren 2026-12-11: «lukke filmvinduet virker»). Eieren meldte at tilbake i Chrome på iPhone forlot appen etter 154. Prøvd i Chromium med iPhone-emulering, **ikke på ekte iPhone** |
| Automatiske tester (155) | `npm test` (Vitest i Cloudflares kjøremiljø, tom D1 fra `schema.sql`), 18 tester for innlogging og tilgang; GitHub-sjekken «Tester» på hver PR | Slått sammen (PR #132) 2026-12-11 etter eierens ja; sjekken «Tester» grønn |
| Tilbake mellom faner (157) | Tilbake går til forrige fane eller visning (liste, filmkveld, Sett, Vil se) og til slutt Søk før appen forlates | Slått sammen (PR #134) 2026-12-11. Prøvd i Chromium med iPhone-emulering, **ikke på ekte iPhone** |
| Tailwind som fil (158) | `public/tailwind.css` bygget med `npm run css` i stedet for Play CDN; sjekken «Tester» feiler hvis filen er utdatert | Slått sammen (PR #135) 2026-12-11; live-siden laster `tailwind.css` og ikke CDN-en (sjekket i nettleser). Skjermbilder like før og etter |
| Tryggere sikkerhetskopier (159) | Medvirkende med i alle kopier; gjenoppretting prøves automatisk i testene; oppskrift i `docs/gjenoppretting.md` | Slått sammen (PR #136) 2026-12-11. Ikke prøvd mot ekte data; første nattlige kopi med medvirkende kommer natten etter |
| Ny versjon-knapp (160) | Appen sier selv fra når en ny versjon er lagt ut («🔄 Ny versjon – trykk for å oppdatere»), via `/api/version` og `CF_VERSION_METADATA` | Slått sammen (PR #137) 2026-12-11; `/api/version` svarer live (sjekket). Knappen kan først sees ved neste utrulling |
| Sikkerhetshoder (161) | CSP og andre sikkerhetshoder i `public/_headers` og for API-et; tema-skriptet flyttet til `public/tema.js` | Slått sammen (PR #138) 2026-12-11. Ingen CSP-brudd i Chromium; **strekkodeskanning ikke prøvd** |
| Engelske titler i D1 (162) | Tabellen `title_en` husker engelske titler, så de ikke hentes fra TMDB i hver ny Worker-instans; høyst 40 nye per forespørsel | Tabellen `title_en` laget i D1 2026-12-11 etter eierens ja, deretter slått sammen (PR #140). Ikke bekreftet live |
| Nordiske originaltitler (163) | Norske, svenske og danske filmer vises med originaltittel overalt (søk, personsider, lister, Bibliotek unntatt rader rettet for hånd) | Slått sammen (PR #141) 2026-12-11, `title_en` tømt i D1 etter eierens ja. Ikke bekreftet live |
| «Til toppen»-knapp (164) | Rund ↑-knapp nederst til høyre i alle lange lister og vinduer, vises etter to skjermhøyder rulling | Slått sammen (PR #142) 2026-12-11, filene er ute på siden. Ikke bekreftet på iPhone |
| Lasttest og rettelser (149) | Lasttest med k6 mot lokal kopi (rapport «Lasttest av Filmtips»): ingen feil opp til 200 brukere. Billigere søk i Bibliotek (ett `EXISTS`, telling bare på første side) og ingen 500-feil ved samtidige ønsker/stemmer på filmkveld | Slått sammen (PR #125) 2026-12-11, bygget grønt. **Ikke bekreftet i nettleser.** Kontoen står på **Workers Paid** og R2 Paid (skjermbilde fra eieren 2026-12-11), så D1-grensene på gratisplanen (5 mill. leste rader per døgn) gjelder ikke (150) |
| Inviterte til filmkveld (167) | Den som oppretter en kveld krysser av hvem som inviteres; andre ser verken kvelden, varselet eller ønskene (sjekket på serveren). «Endre» i kvelden. Eldre kvelder er for alle. Ny tabell `night_invites` | Slått sammen (PR #145) 2026-12-11, bygget grønt. Tabellen `night_invites` laget i D1 2026-12-11 etter eierens ja. Admin ser alle kvelder. **Ikke bekreftet live** Prøvd med tester og i Chromium mot lokal D1, ikke live |
| Nedlasting på iPhone (168) | «⬇ Last ned mitt bibliotek» og andre nedlastinger åpner delingsarket i hjemskjerm-appen (felles `saveFile()`), i stedet for en forhåndsvisning uten lukkeknapp | Slått sammen (PR #146) 2026-12-11. Prøvd i Chromium, **ikke på iPhone** |
| «📀 HO 19» samlet (169) | Hardt mellomrom i bibliotekmerket på personsiden og personkort, så «HO» og «19» ikke deles over to linjer | Slått sammen (PR #148) 2026-12-11. **Ikke bekreftet på mobil** |
| Anbefalinger under Lister (204) | Egen fane fjernet (teksten gikk utenfor knappen); «Anbefalinger» er en linje øverst i Lister og åpnes der, med «← Alle lister». Fanelinjen har seks faner | Slått sammen (PR #190) 2026-12-13, ute på live-siden. **Ikke bekreftet** av eieren |
| Roller på linje på personsiden (206) | I plakatvisningen står rollemerkene («som …», Regi, Manus) nederst i kortet, så de ligger på linje i hver rad selv om titler brytes ulikt og noen kort mangler karakter eller HO-merke | Slått sammen (PR #188) 2026-12-13 etter eierens ja, ute på live-siden (sjekket med `?sjekk=`). **Ikke bekreftet** av eieren |
| Kontrast og etiketter (213) | Oransje og grå tekst lettere å lese i begge utseender; synlige etiketter på felt i filmkveld, «Å rette» og listeskjemaet | Slått sammen (PR #195) 2026-12-13 etter eierens ja («Slå sammen begge deler»). Sett i Chromium på 390 px, **ikke i den ekte appen eller på telefon**. Resten av UI-gjennomgangen er gjort i punkt 232 (unntatt fargevariabler i `lys.css`) |
| Resten av UI-gjennomgangen (232) | ✕ og piler som Lucide-ikoner med 44 px trykkfelt, 12 px tekst i fanelinjen, lat lasting av små bilder, `aria-label` på visningsbryterne | Slått sammen (PR #215) 2026-12-14 etter eierens ja; «Tester» og «Workers Builds» grønne, ny `ikoner.css` sett på filmtip.fun. Prøvd i Chromium (iPhone 13 og 360 px), **ikke bekreftet av eieren og ikke på ekte telefon** |
| Alt eldre | Se [../ARBEIDSLOGG.md](../ARBEIDSLOGG.md) punkt 1–44 | Live |

- **Databasen:** tabellen `film_list_members` ble opprettet i remote D1 2026-12-09 (etter at brukeren ba om det) før PR #9. Uten PR #9 i `main` brukes den ikke.
- **Drift:** Cloudflare Workers Builds deployer fra `main`. Grenbygg er slått av av eieren 2026-12-11 (prøvd med PR-en for punkt 152); bare `main` bygges.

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

## Økta 2026-12-09

1. Søk og visning på engelsk tittel, søk på norsk og originaltittel (PR #7, punkt 45). Et admin-verktøy for å rette lagrede titler ble laget (punkt 46 i første versjon), men brukeren ville ha det automatisk.
2. Titler automatisk på engelsk, admin-knappen fjernet, fallback til oversettelser og alternative titler når TMDB gir kinesiske tegn (PR #8, punkt 46). Ingen databaseendring.
3. Samarbeid om lister og levende felleslister (PR #9, punkt 47). Valgt av brukeren: legg til direkte (ingen invitasjon), levende visning, og plassering viktigst men antall lister teller.
4. Listevisningen: Rediger, Samarbeid og Slett liste som knapperad i fanestil (punkt 49, PR #10, **virker live**, bekreftet 2026-12-09). PR #9 er slått sammen; brukeren har sett «Samarbeid»-knappen i appen, men ikke bekreftet at samarbeidet virker.
5. Sammenslåing: brukeren valgte at Claude slår sammen pull requests, men bare etter ja i chatten (punkt 50). Regelen står i `CLAUDE.md`.
6. Listevisning i CLZ-stil etter skjermbilde fra brukeren (punkt 52). Valgt av brukeren: alle fire visninger, og snittkarakter fra appen i det gule merket.
7. Listevisning i CLZ-stil er slått sammen (PR #12, punkt 52, ikke bekreftet av brukeren ennå). Brukeren ba deretter om regissør rett under tittelen i alle listevisninger (punkt 53).
8. Regissør i listevisninger er slått sammen (PR #13, punkt 53). Anbefalinger (feed) fikk samme stil, regissør og engelsk tittel (punkt 54).
9. Anbefalinger i ny stil er slått sammen (PR #14, punkt 54). Filmvinduet fikk regi, foto, manus og ti skuespillere (punkt 55).
10. Filmvinduet fikk medvirkende (PR #15 slått sammen). Brukeren testet på mobil: for trangt. Gjort mer kompakt, fem skuespillere med «Mer» (punkt 56).
11. Medvirkende kompakt på mobil er slått sammen (PR #16, punkt 56). Brukeren fikk ikke tømt søkefeltet på mobil; egen ✕-knapp lagt til (punkt 57).
12. Tøm-knapp (PR #17, punkt 57) slått sammen. Brukeren så at ✕ lå for langt fra feltet på nett (feltet beholdt `flex-1` i boksen); rettet i punkt 58.
13. Tøm-knappen rettet og slått sammen (PR #18, punkt 58). Brukeren ba om regissør som kan søkes på og trykkes, med filmene hans/hennes etter år (punkt 59).
14. Regissørsøk og regissørside slått sammen (PR #19, punkt 59). Brukeren fant at «Vis i biblioteket» ga dobbel liste (Bertrand Tavernier, 3 filmer vist 6 ganger); rettet i punkt 60. Brukerens «Ja» etter PR #19 var uklart og er ikke tolket som bekreftelse.
15. Dobbel liste rettet og slått sammen (PR #20, punkt 60). Brukeren ville tilbake til regissørlisten etter å ha lagt til en film, ikke ett hakk lenger; løst i punkt 61.
16. Tilbake til regissørlisten slått sammen (PR #21, punkt 61). Brukeren la til «The French Minister» som test i biblioteket og fant ingen måte å ta den bort på; admin-fjerning lagt til (punkt 62).
17. Fjerning fra biblioteket slått sammen (PR #22, punkt 62). Brukeren fikk «regissør kan ikke hentes» for Takashi Miike (13 Assassins); sannsynlig årsak var D1s grense på 100 parametere, rettet i punkt 63.
18. Dokumentasjonsreglene fra om-sorg innført: dette sesjonsnotatet, regler i `CLAUDE.md` og oppstartsprompt nederst.
19. Miike-feilen rettet (PR #23, punkt 63), **bekreftet live** av eieren. Eieren fant filmkveld uklar; Claude foreslo seks forbedringer (A–F) og eieren ba om «det du foreslår». Tolket som Claudes anbefaling: A (stegvisning) og B (sortering etter stemmer) i punkt 64. C–F står i «Bestemt for neste økt».
20. Filmkveld A og B slått sammen (PR #25, punkt 64), **bekreftet live** av eieren. Eieren ba om resten, C–F (punkt 65): alle kan foreslå kveld, etter kvelden (sett, karakter, ta med ønsker), presist varsel og kopier oppsummering. Automatisk avslutning utelatt fordi det trenger en databasekolonne.
21. Økt 2 samme dag: eieren ville ha spilletid på alle filmer i alle lister, ikke bare biblioteksfilmene (punkt 66). Slått sammen (PR #29) og bekreftet live av eieren.
22. Eieren ba om å lagre en fellesliste som vanlig liste (punkt 67) og varsel når man blir lagt til i en liste (punkt 68), og deretter forslag til et lysere og mer moderne utseende.
23. Eieren valgte variant A (lys og luftig) av tre skisser og ville at det gamle oppsettet skulle tas vare på. Løst med et lyst lag over det gamle og en bryter nederst på siden (punkt 69). Eieren fant grønn tekst på grønt vanskelig å lese på Filmkveld; rettet i punkt 70 og bekreftet live.

## Tredje økt 2026-12-09 (kort)

Regissørside via filmen (71), hel beskrivelse med «Mer» (78–79), filmkveld: synlig dato og sletting for den som opprettet (80, kolonne `created_by`), fyll inn manglende (81), rutenett med tid og karakter (82), eget cover (83, tabell `covers`), rett tittel/år/regissør (84), Plex-import kjørt og ryddet (72–73, 85), sikkerhetsgjennomgang med PIN-lås og README (86, PR #6 lukket), personsøk og personsider for skuespiller/foto/manus (87–88, 92), ny bibliotekstruktur uten UNIQUE(title, year) med `source_title`, `manual` og `library_people` (89), sikkerhetskopi lokalt og i R2 (90), gjenoppretting (91), flytteplan (93). Detaljer i ARBEIDSLOGG.

## Fjerde økt 2026-12-10 (kort)

Alt under er bekreftet live av eieren, med ARBEIDSLOGG-punkt i parentes.

- **Medvirkende og sikkerhetskopi:** «Hent medvirkende» kjørt ferdig (118 460 medvirkende), nattlig sikkerhetskopi kommer (95).
- **Personer:** personsøk med én rad per bidrag og antall i biblioteket (95), personkort skjules ved filter (96), «alle bidrag» med merker og filter på personsiden (97–100; ordet er «bidrag», ikke «rolle»), «Vis bidrag ▾» i raden (99), navn i filmvinduet åpner alle bidrag (102).
- **Admin:** sikkerhetskopi og import som menyer nederst (104), admin-knapper i samme stil (106), «📺 TV»-knapp i Bibliotek (114).
- **Letterboxd:** import av én liste om gangen, for alle brukere (108–112, 118), med søk og retting og bare filmer/ulikt årstall. Sett, karakterer og dagbok (122: eieren har 8 367 sett, 8 355 karakterer, 2 100 visninger). «Vil se» / watchlist (125–126: 372 på Vil se). «Å rette» for filmer som ikke ble funnet (127–130).
- **Lister og visning:** plakatvisning i lister, Sett og Vil se (116, 127), Lister som plakatvegg med filter, søk og sortering (120), «Sett» tåler over 8 000 filmer (123), film+TV-søk med egne søk for film og TV (129).
- **Database:** to nye tabeller opprettet i D1 av Claude etter ja: `watchlist` og `import_fix`.
- **TV-titler:** Painted Skin rettet til film; seks andre TV-titler ser eieren over senere (0d under).

## Etter sjuende økt 2026-12-13, ettermiddag (punkt 217–225, kort)

Eieren sa ja før hver kodesammenslåing. Ingen D1-endringer. «Tester» og «Workers Builds» grønne for alle.

- **Lister opptil 10 000 filmer** (217, PR #200): **virker live** (eieren: IMDb Top 250 kom inn).
- **«Ikke-engelskspråklig»** i stedet for «Foreign»/«Utenlandsk» (218, PR #202): **virker live** (eieren).
- **Språkmeny og «Alle» som standard i Bibliotek** (219–220, PR #203): **virker live** etter at eieren kjørte «Hent filminfo».
- **Chatten holder full høyde på iPad** (221, PR #204): **virker live** (eieren 2026-12-14).
- **Strømmekatalogen «Stream»** (222, PR #206) med knappen flyttet til forsiden under søkefeltet (225, PR #208): **virker live**, eieren bekreftet 2026-12-14 at NRK TV og Filmoteket viser filmer. Hele katalogen i D1 (229, PR #212) er ikke bekreftet ennå.
- **Nytt på to-do-listen:** import av lister eksportert fra IMDb (punkt 16).

## Etter sjuende økt 2026-12-13: listeimport over 200 (punkt 217)

Eieren importerte IMDb Top 250 fra Letterboxd, men bare 200 kom inn (lagret som «imdb 200»). Årsak: fast grense på 200 filmer per liste. Grensen er nå 10 000 (eieren mente 1 000 kunne være for lavt); filmene lagres 1 000 per spørring i én batch, flytting er én spørring, og listen vises 500 om gangen med «Vis flere». Filmer som ikke får treff i TMDB, vises fortsatt i importvinduet og legges i «Å rette». For å få de 50 manglende inn: slett «imdb 200» og importer filen på nytt. Slått sammen (PR #200) og publisert 2026-12-13; ikke bekreftet live av eieren.

Samme dag: sjangeren «Foreign» (fra CLZ) vises som «Ikke-engelskspråklig» i stedet for «Utenlandsk», som ikke er en sjanger (punkt 218).

Samme dag: nedtrekk for originalspråk over lister, Sett, Vil se og Bibliotek, med norske språknavn og antall filmer (punkt 219). Språket kommer fra «Hent filminfo», som nå også henter for hele biblioteket. **Eieren må trykke «Hent filminfo» i admin-linjen én gang** etter sammenslåing, ellers mangler språk for de fleste bibliotekfilmene (menyen viser bare filmer med kjent språk). Ikke testet mot ekte data. I samme PR: Bibliotek starter på «Alle» i stedet for «Fysisk bibliotek», og alle filtre nullstilles når man bytter bibliotek (punkt 220). Slått sammen (PR #203) 2026-12-13 etter ja fra eieren; «Tester» og «Workers Builds» grønne. Ikke bekreftet live av eieren, og «Hent filminfo» er ikke kjørt ennå.

## Sjuende økt 2026-12-13 (kort)

Alt er slått sammen og bygget grønt («Tester» og «Workers Builds»), og eieren svarte ja før hver kodesammenslåing. Ingen D1-endringer i dag. Ingenting er bekreftet live av eieren. Eieren tar pause etter økta.

- **Kodefilene delt opp (punkt 0 på to-do-listen, ferdig):** `src/index.ts` → `src/felles/` (9 filer) og `src/ruter/` (16 filer) (207, PR #189), og `public/app.js` → 14 filer i `public/js/` (210, PR #193). Koden er flyttet uendret; se «Hvor ligger koden» og «Hvor ligger koden (app)» i ARBEIDSLOGG.
- **Rollene på linje på personsiden** i plakatvisningen (206, PR #188).
- **Anbefalinger flyttet fra fanelinjen inn under Lister** (204, PR #190); fanelinjen har nå seks faner.
- **Kalenderen i Statistikk:** fargeforklaring (visninger per dag) og «Dager med film»/«Beste rekke» for de 12 månedene kalenderen viser under «Alle år» (211, PR #194).
- **UI-gjennomgang** med reglene fra UI UX Pro Max (skillen «filmtips-ui-gjennomgang»). Rapport: <https://claude.ai/artifact/Gk9oPyKvfuAjKen36Mkhuj>. Kontrast (WCAG AA 4,5:1) og synlige etiketter på felt er rettet (213, PR #195). Resten står i 0b under «Bestemt for neste økt».
- **Navnet «Filmtip» og domenet filmtip.fun** (214, PR #197): alt brukeren ser heter «Filmtip»; `filmtip.fun` og `www.filmtip.fun` er egne domener i `wrangler.jsonc` ved siden av `filmtips.hallgeirolsen.com`; alle er logget ut (nye signaturversjoner). Interne navn (repo, Worker, D1, R2, informasjonskapsler) heter fortsatt `filmtips`. Ved slutten av økta svarte www.filmtip.fun, men ikke filmtip.fun (se «Start her»).
- **Ingen endring:** sjangermenyen i Bibliotek fantes fra før (punkt 180, PR #161).

## Sjette økt 2026-12-12 (kort)

Alt er slått sammen og bygget grønt («Workers Builds» og «Tester»). Ingen pull requests står åpne. Ingenting er bekreftet live av eieren ennå, med mindre det står i «Status nå». Arbeidet gikk i flere tråder samtidig; se regelen om høyst to tråder over.

- **Ny bruker Egil (EM)** (171): lagt til i `vars.USERS` og `vars.INITIALS` i `wrangler.jsonc`. Fremgangsmåten er nå skillen `filmtips-legg-til-bruker`.
- **Personsider og lister:** «Vis i biblioteket» følger valgt bidrag (172, PR #152); sette filmer kan legges på «Vil se» igjen (173, PR #153); plakatvisning på personsider (174, PR #154) sortert på år uten årsoverskrifter (176, PR #155); rette hjørner på alle plakater (175, PR #156); listeoversikten i Lister kan vises som liste (178, PR #158).
- **Kommentarer på filmer uten anbefaling** (179, PR #160): ny tabell `film_comments`, i filmvinduet.
- **Filter for sjanger, regissør og karakter** over Bibliotek, Sett, Vil se og egne lister, og sjangre på norsk på filmene (180, PR #161): ny tabell `film_info` (sjanger, regissør, spilletid fra TMDB) og admin-knappen «Hent filminfo» (het «Hent sjangre»).
- **«Sett» laster raskere** (182, PR #166): henter litt om gangen.
- **Nye ikoner (Lucide) og fanelinje nederst på mobil/iPad** (184, PR #167), og mindre trangt med sju faner («Anbefalt» på mobil, 191, PR #176).
- **Hele plakaten i filmvinduet** (186, PR #170).
- **Chat mellom brukerne** (187, PR #172 og #174): Durable Object `ChatRoom` i `src/chat.ts` med WebSocket, meldingene i objektets egen SQLite (ikke D1). **Chatmeldinger er ikke med i sikkerhetskopien.**
- **Statistikk-dashboard** (skisse D valgt av eieren; 189–202, PR #173, #177, #181, #182, #184, #186): fanen «Statistikk» med personvelger, periode og «Ditt filmår»; underfanene Oversikt (nøkkeltall, mål for året, milepæler), Tid og vaner (kalender, rekker, ukedag, lengde, alder), Smak (sjangre, karakterer, regissører, smak mot TMDB, smakslikhet, uenigheter), Verden (land, språk, hvor kjente filmene er), Oppdag (klassikere du ikke har sett, Vil se på strømming) og Bibliotek og lister. Kode i `src/statistikk.ts` og `public/statistikk.js`/`.css`. Filmer som bare er krysset av som sett, telles i perioden etter avkrysningsdatoen, men dager med mer enn 20 avkrysninger (import) telles bare under «Alle år» (197).
- **D1-endringer i dag (alle etter eierens ja, før koden ble slått sammen; `schema.sql` og `docs/migreringer/` er oppdatert):** nye tabeller `film_comments` (179), `film_info` (180) og `stat_goals` (199); nye kolonner `film_info.countries`, `language`, `vote` og `votes` (195). Chatten bruker Durable Object-lagring, ikke D1.
- **Nye skills (Claude-ferdigheter i eierens konto):** `filmtips-legg-til-bruker` (ny bruker med initialer), `filmtips-sla-sammen-og-verifiser` (slå sammen en godkjent PR, vent på grønt bygg, sjekk live) og `find-skills` (finne skills).
- **Live-sjekk:** live-siden nås ikke fra skallet i skyøkta. Den innebygde nettleseren på eierens maskin virker når den er koblet til (`/statistikk.js?sjekk=<tall>`).
- **Arbeidsloggen:** to dobbelte punktnummer rettet til 174a og 179a (203).

## Femte økt 2026-12-11 (kort)

Alt er slått sammen og bygget grønt («Workers Builds» og «Tester»). Ingen pull requests står åpne. «Virker live» bare der eieren har sagt det (se «Status nå»).

- **Egne biblioteker (148, 151, 165, 169; PR #126, #128, #139, #148):** hver bruker har sitt bibliotek (`library.owner`), alle ser alle, 📀-merket med initialer, tall per eier på personsider, verktøy og CSV-nedlasting per eier.
- **Forbedringslisten (forslag 1–6 og 8; PR #130–#140):** tryggere innlogging med sperre (153), tilbake-knapp og hjemskjerm-ikon (154, 156, 157), automatiske tester og sjekken «Tester» (155), Tailwind som ferdig fil (158), tryggere sikkerhetskopier og `docs/gjenoppretting.md` (159), «🔄 Ny versjon – trykk for å oppdatere» (160), sikkerhetshoder/CSP (161), engelske titler lagret i D1 (162). Forslag 7 (dele opp store filer) er neste oppgave.
- **Ønsker fra eieren:** nordiske filmer med originaltittel (163, PR #141), «til toppen»-knapp (164, PR #142), velg hvem som inviteres til filmkveld (167, PR #145), nedlasting i iPhone-appen via delingsarket (168, PR #146), «HO 19» samlet på én linje (169, PR #148).
- **D1-endringer i dag (alle etter eierens ja, før koden ble slått sammen):** `library.owner` fylt (6 671 rader → Hallgeir, 148); nye tabeller `login_locks` (153), `title_en` (162) og `night_invites` (167); `title_en` tømt etter 163; de gamle kopitabellene `library_backup_20261209` og `library_backup_20261211` slettet (166). `schema.sql` er oppdatert. SQL-filene ligger i `docs/migreringer/`.
- **Sjekken «Tester» (GitHub Actions):** feilet én gang 2026-12-11 kl. 11:19 på grenen for flere biblioteker fordi `public/tailwind.css` ikke var bygget på nytt; rettet på grenen, grønn siden. Varselet om at Node 20 fases ut (for `actions/checkout@v4` og `actions/setup-node@v4`) skal være borte etter punkt 272 (v7 av begge); se punkt 13 under «Bestemt for neste økt».
- **Live-sjekk:** live-siden nås ikke fra skallet i skyøkta, men kan sjekkes med den innebygde nettleseren på eierens maskin når den er koblet til (f.eks. `fetch('/app.js?sjekk=<tall>')`).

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
- Kode: src/index.ts (setter sammen backend; koden ligger i src/felles/ og src/ruter/, se «Hvor ligger koden» i ARBEIDSLOGG), public/js/*.js (appen i 14 filer som lastes i rekkefølge; kode som kjører ved lasting kan bare bruke navn fra samme eller tidligere fil, se «Hvor ligger koden (app)» i ARBEIDSLOGG), public/index.html, public/lys.css (lyst utseende, standard; det gamle mørke skal ikke endres), public/ikoner.svg + public/ikoner.css (Lucide-ikoner, ik('navn') i public/js/; bruk ikoner, ikke emoji, i nye knapper), public/tailwind.css (bygget), public/tema.js, public/_headers (CSP), public/manifest.webmanifest, schema.sql, wrangler.jsonc (D1, R2-binding BACKUP, version_metadata, nattlig cron), test/ (Vitest), docs/migreringer/ (SQL kjørt i D1).
- Chat (punkt 187): src/chat.ts (Durable Object ChatRoom, WebSocket, meldinger i objektets egen SQLite, ikke D1) og public/chat.js (fanen Chat, «Del i chat» i filmvinduet). Ruten er GET /api/chat; navnet kommer fra Workeren. Chatmeldinger er ikke med i sikkerhetskopien.
- Strømmekatalog «Stream» (punkt 222, 225, 229): knappen under søkefeltet i Søk åpner <section id="tab-stream"> (setTab('stream')); public/js/strom.js og src/ruter/strom.ts (GET /api/stream/providers, /api/stream, POST /api/stream/sync, /api/stream/marks), hjelpere i src/felles/strom.ts. Katalogen hentes fra TMDB discover (watch_region=NO), filmer og TV-serier hver for seg (punkt 243), og lagres i D1 (stream_titles, stream_progress; før punkt 242 stream_catalog og stream_sync), fornyet etter ett døgn. Personfilter og «Strømmes nå» på personsiden bruker TMDB combined_credits.
- Statistikk (punkt 189–202): src/statistikk.ts (GET /api/stats, /api/stats/list, /api/stats/streaming, PUT /api/stats/goal) og public/statistikk.js + statistikk.css. Land, språk og TMDB-snitt fra film_info (fylles med «Hent filminfo» i admin-linjen); mål i stat_goals.
- Kommentarer: på anbefalinger i rec_comments (tråd under anbefalingen), på filmen alene i film_comments (filmvinduet, punkt 179). Bare den som skrev (og admin) sletter.
- Tilgang per bruker (punkt 263): src/felles/omrader.ts og tabellen user_access (bare det som er slått av; ingen rad = alt). Mellomvarene omradeSperre (403) og utenBibliotek (fjerner library_formats/in_library fra svarene) ligger rett etter kreverInnlogging i src/index.ts. Nye API-ruter for Stream, Bibliotek, Lister, Filmkveld, Statistikk eller Chat må ligge under prefiksene i STIER, og nye bibliotekfelt i svar må inn i BIBLIOTEKFELT. Admin ser alltid alt. Brukerne er vars.USERS + tabellen app_users (admin legger til i «🔒 Tilgang», punkt 268); bruk getUsers(c.env), aldri env.USERS direkte.
- Filmkveld: inviterte i tabellen night_invites (punkt 167); ingen rader = alle invitert. Brukere uten Filmkveld kan ikke inviteres. Nedlastinger går alltid via saveFile() i public/js/ (delingsark i iPhone-appen, punkt 168).
- Publisering: alltid gren + pull request mot main. Spør meg «Skal jeg slå sammen?» og slå sammen først når jeg svarer ja (gh api -X PUT …/pulls/<n>/merge). Unntak: en PR som bare endrer dokumentasjon slår du sammen uten å spørre. Vent på grønt «Workers Builds» for main. Aldri før eventuell SQL er kjørt, og aldri push til main. gh pr create virker ikke; bruk gh api. Grenbygg er slått av (bare main bygges). Flere PR-er som endrer dokumentasjonen, gir konflikt: slå main inn i grenen og løs den.
- Databaseendringer: kjør SQL mot remote D1 «filmtips» (Cloudflare-verktøyet) før koden slås sammen, bare når jeg har sagt ja, og vis tallene før og etter. Oppdater schema.sql i samme PR. Lesing (tellinger, oppslag) kan gjøres fritt; PIN-tabellen leses aldri utover navn.
- Film koblet til TV-episode: `library.episode = '<serie>/<sesong>/<episode>'` og `tmdb_id` NULL; medvirkende i library_people med media_type 'episode' og tmdb_id = library.id. Lenken limes inn i «Rett match».
- Søk i Bibliotek bruker søkenøkler (`library.search_key`, `library_people.name_key`, laget med searchKey() i Workeren; en trigger i D1 nullstiller search_key når tittel/regissør endres). Nye rader får nøkkel ved søk eller «Hent medvirkende».
- Biblioteket: `manual = 1` på rader jeg har rettet for hånd (tittel/år/regissør/match/cover). Import skal aldri overskrive tittel, år eller regissør på dem. `source_title` er importtittelen. Medvirkende ligger i library_people. Tittel + år er ikke unikt lenger.
- Når noe går galt med dataene: følg docs/gjenoppretting.md.
- Sikkerhetskopi: «💾 Sikkerhetskopi ▾» nederst på siden (admin) → «⬇ Last ned» (lokal fil), og nattlig kopi i R2 (30 beholdes). Gjenoppretting: samme meny → «↺ Gjenopprett…» (tar ny kopi først). Import (CLZ, Plex): «⬆ Importer ▾» nederst. user_pins er aldri med.
- Innlogging: navn + 6-sifret PIN. Sperre ved feil i tabellen login_locks (punkt 153): 5 feil per nett-adresse, 20 per navn, låsetid som dobles opptil 24 t; samme for admin-passordet.
- Sikkerhetshoder (CSP) står i public/_headers. Nye eksterne skript, bilder eller kall må legges til der, ellers blokkeres de (punkt 161).
- Tailwind: kjør `npm run css` etter endringer i klasser i public/index.html eller public/js/, og sjekk inn public/tailwind.css (punkt 158).
- Tester: `npm test` før hver push (test/*.test.ts, Vitest med @cloudflare/vitest-plugin). Nye regler for tilgang skal ha en test. GitHub-sjekken «Tester» skal være grønn før jeg spør om sammenslåing.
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
- Dokumenter underveis, alltid, i samme PR som endringen: nytt punkt i ARBEIDSLOGG.md, schema.sql ved databaseendring, Hjelp-siden (public/hjelp.html) når noe synlig endres, og docs/sesjonsnotat.md. Ved hver pause og slutt på økta: skriv en oppsummering øverst i sesjonsnotatet (live, gjenstår, neste steg) og oppdater oppstartsprompten. «Virker live» skrives først når jeg har bekreftet.
- Vis meg en plan før endringer i mange filer, og en skisse (skjermbilde) før synlige endringer. Gi meg valg når noe er uklart.
- Korte, konkrete svar med mine gjøremål punktvis.
```
