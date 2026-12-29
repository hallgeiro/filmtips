# Sesjonsnotat

Sist oppdatert 2026-12-29. Formålet er at neste økt (som ikke husker denne) kan fortsette uten å spørre om det samme igjen. Les «Start her neste sesjon», «Regler som gjelder hele tiden» og «Bestemt for neste økt» først. Full kronologi og API-oversikt står i [../ARBEIDSLOGG.md](../ARBEIDSLOGG.md). Arbeidsmåten står i [../CLAUDE.md](../CLAUDE.md), og den gjelder foran alt annet her.

## Start her neste sesjon: Oppsummering 2026-12-29 natt (festivalkatalogene)

**Kantonesisk og Mandarin som ett språk (punkt 587, tråden «Slå sammen kinesiske språk i Filmtip»):** språkfilteret i Bibliotek viste både «Cn» (TMDBs kode for kantonesisk, som nettleseren ikke kjenner) og «Kinesisk» (zh). TMDB blander de to, så nå er de ett valg, «Kantonesisk og Mandarin», i språkfilteret i Bibliotek, Sett, Vil se og lister, på info-linjen i Bibliotek, i Statistikk og i språkvalget i Stream. Ny fil `src/felles/sprak.ts`; dataene i D1 er ikke endret (ingen D1-endring). Ikke sett i Safari på iPhone.

**Festivalen under Filmfestivaler og Filmpriser (punkt 586, tråden «Flytt Filmfestivalen under Festivaler og filmpriser»):** Hallgeir ville ha Haugesund-festivalen under «Filmfestivaler og Filmpriser» i Referanselister. Bare visningen er endret (`REF_FORELDER` i `public/js/lister.js`); kategorien på listene i D1 er den samme, så ingen D1-endring. Årene, forsidene, merknadene, rekkefølgen og Tilbake til året er som før (nettlesertesten sjekker det). Ikke sett i Safari på iPhone. Samler har ingen kategorier i flere nivåer, så det passer ikke der nå.

**Datofeltet i «Dine visninger» (punkt 584, tråden «Rett datofeltet i Dine visninger»):** datoen sto øverst i feltet på iPhone. Feltet sentrerer nå teksten loddrett (`public/ikoner.css`). Ikke sett i Safari på iPhone før Hallgeir sjekker.

**Plakater på filmer uten plakat (punkt 583, tråden «Legg inn plakat på festivalfilmer»):** Hallgeir spurte hvordan han legger inn plakaten på Frygtelig lykkelig. 1 158 listerader i 210 lister (nesten alle festivallistene) har TMDB-id men ingen plakat. Nytt: **Hent plakater** i admin-linjen fyller inn plakatene fra TMDB (bare tomme felt), og **Last opp plakat** under omslaget i filmvinduet (admin) lagrer et eget bilde i R2. Ingen ny tabell i D1, men knappene skriver `poster_path`. Første kjøring ga bare 256 av 1 158 (TMDB fikk for mange oppslag samtidig); rettet i punkt 585 med 5 om gangen og nytt forsøk. Andre kjøring (29.12 ettermiddag): 1 016 av 1 158 har nå plakat, også Frygtelig lykkelig og Looking for Eric; **142 mangler fortsatt** (TMDB har trolig ingen plakat, eller id-en fra Letterboxd er feil). Hallgeir: «Alt virker» 29.12. Ingen plakater er lastet opp i appen ennå. Tidligere tekst:; deretter kan id-kontrollen for Letterboxd-treffene (under) gjøres. Ikke testet mot ekte TMDB eller på iPhone.

**Like knapper i filmvinduet (punkt 580, tråden «Gjør knappene i filmvinduet like»):** knappene var 40, 44 og 48 px, noen runde og noen med hjørner. Hallgeir fikk før og to forslag (`filmtips/knapper-filmvindu/`). Med A er alle knappene i filmvinduet 44 px med 12 px hjørner som feltene, og regelen står i `docs/profil.md` («Knapperegelen»). Ikke sett i Safari på iPhone. Live med PR #572. Punkt 581: resten av Filmtip har fått 12 px hjørner med samme høyde som før (Hallgeir: «firkantet men likevel like høye som nå»), og segmentvelgerne i Lister og Statistikk ser ut som fanene i filmvinduet. Punkt 582: også valg, brikker og verktøy er firkantet (8 px på lave knapper), og personsiden er ryddet, etter Hallgeirs «Sjekk over alt». Samler venter (to-do-punktet der må få med punkt 582).

**Andres lister som nedtrekk (punkt 578, tråden «Gjør listene i filmvinduet til nedtrekk»):** «På andres lister og referanselister» i filmvinduet er et lukket nedtrekk med antallet, som «Velg lister». Festivalnavn og år står ikke lenger to ganger på raden. Hallgeir valgte det etter før/etter-bilde (`filmtips/andres-lister/`). Ikke sett i Safari på iPhone. Samler: albumvinduet kan få samme nedtrekk hvis det viser mange lister.

**Tidsavbrudd i testene (punkt 579, tråden «Få slutt på tidsavbrudd i testene»):** nettlesertesten feilet 9 ganger 29.12 og gikk gjennom på nytt forsøk. Årsaken var tre kappløp i appen: innloggingen ble vist to ganger og tømte PIN-en, appen satte Søk over en fane man rakk å trykke på ved oppstart, og et tregt svar for en liste man hadde gått fra ble tegnet over den neste listen. Alle tre er rettet, og et nytt teststeg gjør svarene trege med vilje så de prøves hver gang. Tidsgrensene er ikke endret. Grønn 5 ganger på rad lokalt; følg med på om «Tester» holder seg grønn i GitHub de neste dagene.

**88 Films-varsler (punkt 575, tråden «Rett varsler om nye 88 Films-utgaver»):** nattrapporten viste «utgaver 88films: HTTP 404». Kilden for varsler leser nå fra `88-films.myshopify.com` (88films.co.uk er bare en ramme), som labelkatalogen alt gjorde, og butikklenker fra 88films.co.uk hentes også derfra. «Personer: 0 sjekket» er riktig, ingen følger noen person. Sjekk nattrapporten 30.12 at linjen «Varsler om nytt» er grønn.

**Karakter-delen i filmvinduet (punkt 573, tråden «Rydd Karakter-delen i filmvinduet»):** Hallgeir fikk fire forslag (før/etter-bilder i prosjektmappen `filmtips/karakter-delen/`) og valgte B med familien kompakt og uten overskriften «Familien»: «Sett» og «Vil se» som like knapper, verdien i overskriften over stjernene, visninger i like høye felt med kryss i datofeltet og søppelbøtte, og de andres karakterer som brikker under snittet. Live med PR #564 (bygget og live-sjekken grønne 29.12). Ikke sett i Safari på iPhone av Hallgeir. **Hjelp-bildet `public/hjelp/karakter.jpg` viser fortsatt den gamle utgaven**; lag det på nytt med `scripts/hjelpebilder/bilder.mjs` når TMDB virker fra økta. **Anbefalinger og kommentarer som faner (punkt 574):** Hallgeir valgte forslag D (bilder i `filmtips/kommentarer-anbefalinger/`): segmentvelger nederst i filmvinduet, ett skrivefelt om gangen, «Anbefal med ★ 8» (grå uten karakter). Live med PR #565. Ikke sett i Safari på iPhone av Hallgeir; hjelpebildet `anbefal.jpg` må også lages på nytt. Samme ryddeprinsipp (like knapper, felt i 44 px, kompakte brikker) kan passe i albumvinduet i Samler.

**Leie/Kjøp i filmvinduet (punkt 576–577, tråden «Slå sammen leie og kjøp i filmvinduet»):** «Hvor kan du se den i Norge?» har én gruppe «Leie/Kjøp» der hver tjeneste står én gang (Hallgeirs formulering). Etter skjermbildet fra iPhone valgte Hallgeir forslag A: etiketten over, 36 px logoer med lik rute og tynn kant så mørke logoer ikke ser mindre ut. Ikke sett i Safari på iPhone. Kan passe i Samler hvis albumvinduet viser butikker med logoer.

**Raskere filmvindu (punkt 571, tråden «Få filmvinduet til å åpne raskere»):** filmvinduet hentet alle listene med de fire første plakatene per liste, og plakatspørringen leste 1,8 millioner rader (ca. 210 ms i D1) etter at festivallistene kom (5 771 listefilmer, 4 718 av dem fra 24.12.). Nå hoppes plakatene over i filmvinduet, og Lister henter dem med `ROW_NUMBER` (16 000 rader, ca. 3 ms, samme svar). Gjelder både Lister og Bibliotek. Ikke målt med innlogging i appen.

**Blinking ved bytte til plakatvisning (punkt 570, tråden «Fjern blinking ved bytte til plakatvisning»):** en åpen liste tegnes nå om uten å hentes på nytt når man bytter mellom liste og plakater. Ikke sett i Safari på iPhone ennå. Live med PR #561. Bibliotek har fått samme rettelse (punkt 572), unntatt når alle overskrifter er foldet sammen; der hentes listen på nytt som før.

**Safari-test (punkt 568, 2026-12-29, tråden «Fang Safari-feil før de går live»):** `e2e/safari.mjs` (`npm run test:safari`) kjører appen i WebKit, motoren i Safari, i iPhone 13-størrelse med Playwright (ny utviklingspakke). Den sjekker fanene, Bibliotek-listen (radhøyde, 2:3, merkene 48 × 16 px), filmvinduet og Den Norske Filmfestivalen med Tilbake og Rediger. Testen går som egen jobb «Safari (WebKit, iPhone)» samtidig med «tester», tar rundt 70 s og gjør ikke sjekkene tregere. Innloggingen skjer via API-et, så punkt 501 arves ikke. Første funn: toppen var 5 px for bred i Bibliotek (også under 375 px i Chrome), og nå kortes sidenavnet med …. WebKit kan ikke lastes ned i skyøkta; der kjøres `MOTOR=chromium`. Testen er ikke en ekte iPhone (tastatur og iOS-rulling fanges ikke). **Forslag:** legg nye Safari-feil inn som steg her når de rettes. Samler kan få det samme senere, men har regelen «ingen npm-pakker».

**Karaktermerkene (punkt 566, tråden «Rett radhøyden i Bibliotek-listen»):** Hallgeir valgte «Liten (12 px)» etter før/etter-bilder: Filmtip- og IMDb-merket er 3 × 1 rem, uten kant. Ikke sett i Safari på iPhone ennå.

**Norske Filmklassikere, oppfølging (punkt 565, 2026-12-29, egen tråd):** skanningen kjenner nå igjen serien fra Wikipedia-listen når Biblioteksentralen ikke oppgir den, og `film_info` (språk og land) hentes når en film legges til og i nattjobben (40 per time 00–05). Seks filmer fikk labelen og fire utgaven i D1 etter eierens ja. Sjekk morgenen etter at Lyst, Hjemsøkt, Jakten, Gylne ungdom, Bobbys krig og Dagny har språk og land (nattrapporten, linjen «filminfo»).

**Den Norske Filmfestivalen 1979–2026 (punkt 512–551, tråden «Lag filmlister fra Filmfestivalen-PDF»):** eieren la seg og ba om «bare jobb på». Alle årene det finnes kilde for, er nå lagt inn i D1 og er live under Referanselister → Den Norske Filmfestivalen, med forsiden som bilde: **1979, 1981, 1983–2001, 2003–2011 og 2021–2026**, 36 år, 2919 plasser. PR #515–#535 er slått sammen (ingen åpne fra tråden). 2021 er bygget fra lommeprogrammet (PR #535), 1979–1985 fra festivalrapportene og Filmdokumentasjon-heftet.
- **Ingen kilde:** 1980 og 1982 finnes ikke i arkivet, 2002-katalogen er fjernet hos Adobe, og 2012–2020 har verken katalog eller lommeprogram (lommeprogram finnes bare for 2021–2026).
- **Usikre punkter (97, sortert etter år):** [festivalkataloger-usikre.md](festivalkataloger-usikre.md) (også i prosjektmappen `filmtips/festivalkataloger/usikre.md`). Hallgeir tar dem når han har anledning.
- **Uten TMDB:** 247 plasser er egne filmer (negativ `tmdb_id`, siste brukte -246).
- **Id fra Letterboxd, uten plakat:** TMDB var sperret fra skyøkta, så id-ene for mange filmer er hentet via Letterboxd. **895 plasser** med TMDB-id mangler plakat (mest 1979–1994, 2006–2011 og 2021). Når TMDB svarer igjen: hent plakatene og kontroller at id-ene stemmer (finn dem med `SELECT … WHERE f.category LIKE 'Den Norske Filmfestivalen / %' AND i.tmdb_id>0 AND i.poster_path IS NULL`).
- **Ikke testet:** listene er ikke sett i appen på telefon; bare `lister.js` og forsidebildene er sjekket live.

**Feil rettet om morgenen (punkt 552):** de andre referanselistene forsvant fra Lister fordi oversikten bare hentet 200 lister. Grensen er nå 5000. Lærdom: sjekk grenser i API-ene før man legger inn hundrevis av rader.

**Feil rettet om morgenen (punkt 553b):** radene i Bibliotek-listen ble altfor høye på iPhone fordi «Rett»-knappen hadde egen kolonne og tittelen ble smal. På mobil står «Rett» nå på plakaten (PR #538). Etter Hallgeirs nye skjermbilde (box set ujevne) har alle bibliotekradene på mobil fast høyde, tittelen kortes til to linjer og regissørene til én, og «Rett» står øverst på plakaten (punkt 554b, PR #543). Etter neste skjermbilde (plakatene beskåret, «Rett» over topplinjen) er raden 9rem og plakaten nøyaktig 2:3, datoen står uten «Lagt til:», og «Rett» havner under topplinjen (punkt 555b, PR #545). Samme hele 2:3-plakat i de andre filmradene på mobil (personsiden, Lister, Søk, Sett, Stream; punkt 556). Filmtip-merket er nå svart med hvit tekst overalt, som i filmvinduet (punkt 557, etter «Det viktigste er at design oppsettet følges som bestemt tidligere»; regelen i `docs/profil.md`). Personsiden i listevisning på iPhone viser ikke lenger «som …»-rollen (punkt 558). «Rett» ligger ikke lenger oppå plakatene: «Rett match» er en knapp i filmvinduet, og filmer uten TMDB åpner Rett match når man trykker på dem (punkt 559). Filmtip- og IMDb-merket har fast, lik størrelse (punkt 562); ikke testet i Safari. Testet i nettlesertesten på 390 px; ikke sett av Hallgeir på iPhone. Bibliotek-listen på iPhone følger nå forslag A «Rolig» som Hallgeir valgte: tittel, «år · regissør», karakterene til høyre, format og lengde nederst (punkt 564). Nye Filmtip/IMDb-merker (samme skrift, bredere, uten kantlinje) venter på Hallgeirs godkjenning av skisser.

**Gjennomgang og rydding (punkt 559b–561 og 563, tråden «Gå gjennom og rydd i begge appene»):** grensene i Statistikk → Lister (100 → 2000) og box set (200 → 5000) hevet (PR #548), ingen tekst under 12 px (PR #549), festivallistene i «Nytt i Filmtip» og «Ting å prøve» (PR #550), sesjonsnotatet kortet ned og doble punktnumre i arbeidsloggen merket b/c (dette steget). Eierinitialene er svarte overalt (punkt 567, steg 5). Samler er ikke endret.

**Feil liste etter Rediger (punkt 556):** redigeringsskjemaet ble stående når man gikk til en annen liste; nå lukkes det.

**Rekkefølge under årene (punkt 555):** Hovedprogram først, så flest filmer, låst uansett sortering.

**Merknader under årene (punkt 554):** de usikre punktene vises nå som nedtrekket «Merknader for ÅR» under hvert festivalår (fra `public/js/festival-merknader.js`, laget fra `docs/festivalkataloger-usikre.md`). Jernanger og Vegas er koblet til TMDB (punkt 553).

**Venter på Hallgeir:** se gjennom de usikre punktene og si hva som skal rettes. Resten fra 28.12 kveld under gjelder fortsatt.

**Neste steg:** plakater og id-kontroll for Letterboxd-treffene når TMDB virker; rette det Hallgeir avklarer i den usikre lista.

**Lærdom:** TMDB kan være sperret fra skyøkta i timevis; Letterboxd-sidene har `data-tmdb-id` og holder som reserve (800 ms mellom oppslag). Skannede kataloger med oppslag over to sider må deles i venstre og høyre før OCR. Buffer med engelske titler gir engelske navn i listene: sett norsk navn eksplisitt. Sider kan mangle i skannet (1981, 1994), og da må listen bygges fra andre deler av katalogen. Tilfeldige tidsavbrudd i nettlesertesten var kappløp i appen (punkt 579), ikke for korte tidsgrenser: les hvilket steg som feilet og gjenskap det med et tregt svar (`treg()` i `e2e/nettleser.mjs`) før du kjører på nytt.

## Oppsummering 2026-12-28 kveld (eieren tar kveld)

**«Nytt i Filmtip» (punkt 510, 2026-12-28 kveld, egen tråd):** etter en ny versjon viser appen én gang en kort melding med nyhetene siden sist (fast liste i `public/js/nytt.js`, huskes på enheten, ingen D1-endring). Admin-nyheter bare for admin. Alt igjen under «Nytt i Filmtip» i profilmenyen. **Husk:** legg til et punkt i `NYTT` når noe synlig for brukerne er nytt. Ikke testet på iPhone. Samme kan lages i Samler.

**Nattrapport i Admin (punkt 508, 2026-12-28 kveld, egen tråd):** knappen «Nattrapport» i admin-linjen viser hva nattjobbene gjorde de siste 14 nettene, grønt eller rødt. Lagres i R2 (`filmtips-backup/rapport/`), ingen D1-endring. Første ekte rapport kommer natten etter publisering; sjekk den 29.12 eller 30.12. Samme knapp lages i Samler. Ikke testet mot ekte R2 eller på iPhone.

**«Legg til tagg» på iPhone (punkt 507, 2026-12-28 kveld, egen tråd):** velgeren åpnet seg langt nede i filmvinduet, under medvirkende og omtale, så det så ut som ingenting skjedde. Nå ruller vinduet ned til velgeren (tagger og sjangre). Ingen D1-endring. Ikke testet på iPhone.

**Live i dag (PR #428–#494, alle slått sammen, ingen åpne):** strekkodeoppslaget (Biblioteksentralen, Rarewaves, «Norske filmer på disk», strekkoder i labelkatalogen, UPCitemdb via Droplet-proxyen), labelkatalogen utvidet (Criterion, Eureka, Arrow, Indicator, BFI, Kino Lorber, Warner Archive), «Knytt til min film» og «Legg i mitt bibliotek», «Hent nå», sortering (Å–A, uten The/A/An, tegn først, huskes), originaltitler og bedre søk, Wikipedia-omtale, personsiden (alle filmer, TV-serier, «Sett»-linjen), TV-sesonger som utgaver med varsel om ny sesong, «Ikke utgitt på disk», semi-offisielle utgaver og «Har alle», «Om listen», omslag i 40-tallsstil, filmer uten TMDB i lister, og varsel når sikkerhetskopien svikter. D1-endring 9–13 er kjørt.

**Bekreftet av Hallgeir i dag:** «Lagt til» og søket (punkt 468–469), «Hent nå» (Ghosts of Mars), western-settenes omslag, «Knytt til min film», «Sett»-telleren på Mitchum, 40-tallsomslagene, UPCitemdb via proxyen, og at Droplet-en er oppdatert med kopivarselet (cd-samling PR #133).

**Sjekk i morgen tidlig (29.12):**
- Første kopivakt kl. 07.29: ingen varsel i bjella = alt i orden. Kommer det varsel, les teksten (den sier hva som mangler).
- Nattjobbene: box set-omslag og labelstrekkoder (`SELECT * FROM app_errors WHERE source LIKE 'butikk-%'`), de fire CLZ-samlingene 1720, 2482, 2030 og 2063 skal være borte fra `library` (punkt 438), originaltitler (400 per time kl. 00–05), varsel om ny sesong (første natt huskes bare sesongene).

**Morgensjekken 29.12 kl. 08.00 (gjort):** ingen kopivarsel i bjella (kopivakten fant ingen feil), ingen feil i `app_errors` 28.–29.12, ingen nye varsler om sesonger. Samlingene 2482, 2030 og 2063 er gjort om til box set; **Herzog-samlingen (1720) står fortsatt som CLZ-samling** uten feil i loggen, trolig fordi noen av de 18 filmene fortsatt ikke finnes hos TMDB (punkt 438). Ikke undersøkt videre.

**Venter på Hallgeir:** prøve på iPhone det som ikke er sett der (sesongraden, «Har alle», filmer uten TMDB i lister, omslagene, personsiden med Ken Stott/Messiah og Spielberg/Duel); merke Dag sesong 4 «Ikke utgitt på disk»; si om Fargo har sesong 4; importere CLZ-filen på nytt for box set-forslagene (punkt 435). Ingen pull request venter på ham.

**Ikke testet:** skanning med kamera på telefon med ekte plater, Rarewaves og Wikipedia fra Workeren mot ekte tjenester, blank side etter oppdatering på iPad (punkt 459).

**Fem forslag til i morgen (ikke bestilt, Hallgeir velger):**
1. **Nattrapport i Admin (Filmtip, passer også i Samler):** én side som viser hva nattjobbene gjorde sist natt (omslag hentet, strekkoder, Rarewaves, originaltitler, samlinger gjort om, kopivakten) og feilene fra `app_errors`, så Hallgeir slipper å be Claude kjøre SQL hver morgen. Ingen D1-endring.
2. **Omslag for album uten cover i Samler (fra Filmtip punkt 494/497):** album uten cover får et generisk plateomslag etter sjanger med artist, tittel og år, i stil med gamle LP-omslag. Bare klienten, ingen D1-endring.
3. **Varsel om nytt album i Samler (som ny sesong i Filmtip, punkt 490):** nattjobben ser etter nye utgivelser (MusicBrainz release groups) fra artistene Hallgeir har flest album av, og varsler i bjella og på telefonen. Forsiktig med MusicBrainz-kvoten (få artister per natt, via proxyen).
4. **«Ting å prøve» for eieren (Filmtip og Samler):** sesjonsnotatet har nå rundt 27 punkter med «ikke testet». En enkel liste i Admin (eller i Hjelp) med det som er nytt og ikke bekreftet, med knappene «Virker» og «Feil», så bekreftelser havner ett sted og ikke må fanges opp i chatten. Krever trolig en liten tabell (D1, spør først), eller kan starte som en fast liste i koden.
5. **«Nytt i Filmtip» for familien:** når «Ny versjon» lastes inn, vises en kort melding med de viktigste nyhetene siden sist (hentet fra en fast liste i koden), så Odd Harald og de andre ser «Knytt til min film», TV-sesonger og personsiden uten å lese Hjelp. Samme kan gjøres i Samler. Ingen D1-endring.

**Effektivitet:** øverst i dette notatet står nå mange løse avsnitt fra 28.12. De er beholdt under «Detaljer fra 2026-12-28» under. Neste økt bør skrive nye punkter kort her og la detaljene stå i arbeidsloggen.

## Hva prosjektet er

«Filmtips» er en ikke-kommersiell filmapp for familie og venner: anbefalinger med karakter 1–10, bibliotek (CLZ-import, fysisk og filsamling), filmlister (også delte), «sett» med visninger, kommentarer og filmkveld med ønsker, avstemning og påmelding. Cloudflare Worker (Hono, TypeScript) + D1 + vanlig JS i `public/` med Tailwind som ferdig CSS-fil (`public/tailwind.css`). Live: <https://filmtip.fun> (og <https://filmtips.hallgeirolsen.com>). Språk i appen, kommentarer og dokumentasjon: norsk bokmål. Oppsett: [../README.md](../README.md).

## Om brukeren og arbeidsmåten

Samme regler som i om-sorg (`hallgeiro/om-sorg`, docs/sesjonsnotat.md):

- Skriver norsk (Europe/Oslo). Svar på norsk, kort og konkret, uten å gjenta hele historikken. Brukerens gjøremål punktvis.
- **Har ikke terminal på jobb-PC-en.** Alt brukeren skal gjøre må kunne gjøres i nettleseren, i GitHub eller i Cloudflare-dashbordet. Publisering skjer bare via pull request (se [../CLAUDE.md](../CLAUDE.md)).
- **Alt arbeid dokumenteres underveis i `.md`-filer i repoet. Oppdater dokumentasjonen i samme commit som endringen:** nytt punkt i kronologien i `ARBEIDSLOGG.md`, `src/felles/skjema.ts` ved databaseendring, og dette sesjonsnotatet ved slutten av en økt eller etter en større endring. Skriv aldri at noe er dokumentert eller gjort uten at det faktisk er gjort. Skriv «virker live» først når brukeren har bekreftet det.
- Foretrekker å velge mellom alternativer (spørsmål med valg) fremfor åpne spørsmål. Vis en plan før endringer i mange filer.
- Test selv før push, og si ærlig hva som ikke er testet. Spør bare når noe ikke kan angres eller er uklart.

## Regler som gjelder hele tiden

- **«Ting å prøve» (punkt 509):** alt nytt som eieren ikke har bekreftet, legges øverst i `src/data/ting-a-prove.ts` i samme pull request. Les svarene (`SELECT * FROM prove_svar`) ved start av en økt: «feil» er oppgaver, «virker» betyr bekreftet live.
- Arbeid på en gren, aldri rett på `main`. Pull request mot `main`. Fra 2026-12-15 slår Claude sammen selv (`gh api -X PUT …/pulls/<n>/merge`) når «Tester» er grønn og pull requesten ikke endrer D1. Claude spør «Skal jeg slå sammen?» og venter på ja når D1 endres, eller når det har vært diskusjon eller usikkerhet rundt løsningen. Aldri push til `main`. Sjekk `gh api repos/hallgeiro/filmtips/pulls/<n> --jq .merged` før hver ny push.
- Databaseendringer (D1) legges i `src/felles/skjema.ts`; Workeren kjører dem etter publisering (punkt 403). Spør alltid før en slik pull request slås sammen.
- Hemmeligheter settes bare i Cloudflare (Runtime), aldri i koden. Repoet er offentlig.
- Titler vises på engelsk automatisk (se «Status nå»). Lagre ikke egne titlerettelser i tabellene; vis-laget tar seg av det.
- Ikke rør andre prosjekter på Cloudflare-kontoen (`cd-samling`, `vindusrekka`, `om-sorg`, `karmoy-fiskeapp`).
- En pull request som *bare* endrer dokumentasjon (`.md`) kan Claude slå sammen uten å spørre (eieren 2026-12-11).
- **Høyst to tråder (oppgaver) jobber samtidig** (regel fra sjette økt 2026-12-12). Flere samtidige pull requests ga gjentatte konflikter i `ARBEIDSLOGG.md`, `sesjonsnotat.md`, `index.html` og `tailwind.css`.

## Status nå

Status står i oppsummeringene øverst, og historikken i [../ARBEIDSLOGG.md](../ARBEIDSLOGG.md). Statustabellen
fra 2026-12-12, eldre oppsummeringer og øktlogger ligger uendret i [arkiv/sesjonsnotat-2026-12.md](arkiv/sesjonsnotat-2026-12.md).
Behold de to nyeste oppsummeringene her, og flytt eldre uendret til arkivet (nyeste øverst).

## Oppskrifter

- Plex: [plex.md](plex.md) (slik henter du Plex-listen, og eierens Plex-idé fra 2026-12-09).
- Letterboxd: [letterboxd.md](letterboxd.md) (slik importerer du).
- Når noe går galt med dataene: [gjenoppretting.md](gjenoppretting.md).

## Gjøremål for eieren (sikkerhet og rydding, fra gjennomgangen 2026-12-09)

- [ ] Last ned en sikkerhetskopi av og til (Admin → «⬇ Sikkerhetskopi») og legg den i Google Drive eller på PC. Sjekk av og til at det kommer nattlige kopier (meldingen etter nedlasting viser antall og siste dato).
- [x] Sikkerhetskopiene `library_backup_20261209` og `library_backup_20261211` er slettet i D1 2026-12-11 etter eierens ja (punkt 166). Nattlige kopier i R2 og D1s egen tilbakespoling (30 dager) finnes fortsatt.
- [ ] Sjekk at `ADMIN_PASSWORD` er langt og tilfeldig (Cloudflare → Workers & Pages → filmtips → Settings → Variables and Secrets). Admin-cookien gjelder i 7 dager (`ADMIN_MAX_AGE` i `src/felles/tilgang.ts`) og kan bare trekkes tilbake før det ved å bytte passordet.
- [x] Slå av grenbygg (Cloudflare → filmtips → Settings → Build → Branch control). Gjort av eieren 2026-12-11.
- [ ] Slå på «Automatically delete head branches» (GitHub → hallgeiro/filmtips → Settings → General → Pull Requests). Claude kan ikke endre repo-innstillinger herfra.
- [ ] Slett gamle grener (52 grener 2026-12-09, 290 grener 2026-12-22) under GitHub → Branches, eller la dem stå.
- [ ] 4–5-sifrede PIN-er godtas ikke lenger (punkt 153). Alle PIN-ene i D1 er laget 2026-11-23 eller senere; får noen beskjed om å be admin nullstille, gjør det med «🔑 Nullstill PIN».
- (Lav prioritet) PBKDF2 med 100 000 runder er under dagens anbefaling.

## Hva som ikke er testet mot virkeligheten

Nye ting som eieren ikke har bekreftet, står i «Ting å prøve» i Admin (`src/data/ting-a-prove.ts`, punkt 509), og det er den lista som gjelder. Den gamle lista (punkt 52–330) er flyttet uendret til [arkiv/sesjonsnotat-2026-12.md](arkiv/sesjonsnotat-2026-12.md) 2026-12-29.

## Bestemt for neste økt, i rekkefølge

1. Plakater og id-kontroll for de 895 festivalplassene fra Letterboxd når TMDB svarer (se «Start her neste sesjon»).
2. ~~Eierinitialene svarte overalt~~ gjort i punkt 567 (eieren «Ja, legg det ut» etter bilder før og etter). Samlers `docs/profil.md` mangler regelen til Samler tas.
3. Rette det eieren avklarer i [festivalkataloger-usikre.md](festivalkataloger-usikre.md).
4. **Mulige dubletter (eieren 2026-12-29: «Behold dublettene … sannsynligvis forskjellige utgaver»):** 11 filmer står to ganger i Hallgeirs bibliotek med samme TMDB-id, trolig ulike utgaver (bl.a. Apocalypse Now/Redux 1340/1469, Once Upon a Time in America 2163/2201, Fanny och Alexander 1490/1521, El Dorado 689/2342, Zoku shinobi no mono 203/204, We Have a Pope 6473/6692, Stray Cat Rock 1845/2520, Mad Max: Fury Road / Black and Chrome 1058/1240, Scenes from a Marriage 1496/1502, Logan svart-hvitt 1224/1244, Woman of Evil 16/6730). Beholdes; kan sjekkes senere. Finn dem med `SELECT owner, tmdb_id, group_concat(id) FROM library WHERE tmdb_id > 0 GROUP BY owner, tmdb_id, media_type HAVING COUNT(*) > 1`. De fire gamle sikkerhetskopitabellene er slettet (punkt 569).
5. Samler venter (eieren 2026-12-29: «vent med samler men noter forslagene»): forslagene står i prosjektmappen `gjennomgang-2026-12-29/samler-forslag.md`.

Den gamle lista (eierens valg 2026-12-12 til 2026-12-23, utsatte og avslåtte forslag) er flyttet uendret til [arkiv/sesjonsnotat-2026-12.md](arkiv/sesjonsnotat-2026-12.md) 2026-12-29. Les den før du foreslår noe eieren kan ha avslått.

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

Oppdatert 2026-12-29 (natt, festivalkatalogene). Kopier blokken under inn som første melding i en ny økt.

```
Du fortsetter arbeidet på «Filmtips», en filmapp for familie og venner (Cloudflare Worker + Hono + D1 + R2 + vanlig JS i public/). Svar på norsk. Repoet er hallgeiro/filmtips (gren main, offentlig). Live: https://filmtip.fun (appen heter «Filmtip» for brukerne, punkt 214; gammel adresse https://filmtips.hallgeirolsen.com virker fortsatt).

START
1. Klon repoet. Les CLAUDE.md (arbeidsmåte) og docs/sesjonsnotat.md («Status nå», «Gjøremål for eieren», «Hva som ikke er testet mot virkeligheten», «Bestemt for neste økt» og «Lærdom») først, deretter ARBEIDSLOGG.md (punkt 1–505). Les «Start her neste sesjon» (2026-12-29 natt: festivallistene og docs/festivalkataloger-usikre.md) og oppsummeringen 2026-12-28 kveld ( med morgensjekken 29.12 og fem forslag) øverst i sesjonsnotatet og docs/designforslag.md (15 forslag, eieren har sagt ja til alle; runde 1 og 2 er live, runde 3 er påbegynt på grenen claude/designrunde3-1797984923). Følg reglene. Oppdater dokumentasjonen i samme commit som endringene, og skriv aldri at noe er gjort uten at det er det.
2. Sjekk hvilke pull requests som står åpne (gh api repos/hallgeiro/filmtips/pulls).
3. Følg «Start her neste sesjon» øverst i sesjonsnotatet først. Høyst to oppgaver (tråder) samtidig. Vis to-do-listen for Filmtip og Samler fra «Bestemt for neste økt» (strekkodeleseren står øverst, og gjelder begge appene) og spør hva som er viktigst. Feile TMDB-treff og TV-titlene retter jeg selv.

SLIK ER DET SATT OPP
- Kode: src/index.ts (setter sammen backend; koden ligger i src/felles/ og src/ruter/, se «Hvor ligger koden» i ARBEIDSLOGG), public/js/*.js (appen i 14 filer som lastes i rekkefølge; kode som kjører ved lasting kan bare bruke navn fra samme eller tidligere fil, se «Hvor ligger koden (app)» i ARBEIDSLOGG), public/index.html, public/lys.css (lyst utseende, standard; det gamle mørke skal ikke endres), public/ikoner.svg + public/ikoner.css (Lucide-ikoner, ik('navn') i public/js/; bruk ikoner, ikke emoji, i nye knapper), public/tailwind.css (bygget), public/tema.js, public/_headers (CSP), public/manifest.webmanifest, schema.sql (utgangspunktet, frosset), src/felles/skjema.ts (databaseendringer), wrangler.jsonc (D1, R2-binding BACKUP, version_metadata, nattlig cron), test/ (Vitest), docs/migreringer/ (SQL kjørt i D1).
- Chat (punkt 187): src/chat.ts (Durable Object ChatRoom, WebSocket, meldinger i objektets egen SQLite, ikke D1) og public/chat.js (fanen Chat, «Del i chat» i filmvinduet). Ruten er GET /api/chat; navnet kommer fra Workeren. Chatmeldinger er ikke med i sikkerhetskopien.
- Strømmekatalog «Stream» (punkt 222, 225, 229): knappen under søkefeltet i Søk åpner <section id="tab-stream"> (setTab('stream')); public/js/strom.js og src/ruter/strom.ts (GET /api/stream/providers, /api/stream, POST /api/stream/sync, /api/stream/marks), hjelpere i src/felles/strom.ts. Katalogen hentes fra TMDB discover (watch_region=NO), filmer og TV-serier hver for seg (punkt 243), og lagres i D1 (stream_titles, stream_progress; før punkt 242 stream_catalog og stream_sync), fornyet etter ett døgn. Personfilter og «Strømmes nå» på personsiden bruker TMDB combined_credits.
- Statistikk (punkt 189–202): src/statistikk.ts (GET /api/stats, /api/stats/list, /api/stats/streaming, PUT /api/stats/goal) og public/statistikk.js + statistikk.css. Land, språk og TMDB-snitt fra film_info (fylles med «Hent filminfo» i admin-linjen); mål i stat_goals.
- Kommentarer: på anbefalinger i rec_comments (tråd under anbefalingen), på filmen alene i film_comments (filmvinduet, punkt 179). Bare den som skrev (og admin) sletter.
- Tilgang per bruker (punkt 263): src/felles/omrader.ts og tabellen user_access (bare det som er slått av; ingen rad = alt). Mellomvarene omradeSperre (403) og utenBibliotek (fjerner library_formats/in_library fra svarene) ligger rett etter kreverInnlogging i src/index.ts. Nye API-ruter for Stream, Bibliotek, Lister, Filmkveld, Statistikk eller Chat må ligge under prefiksene i STIER, og nye bibliotekfelt i svar må inn i BIBLIOTEKFELT. Admin ser alltid alt. Brukerne er vars.USERS + tabellen app_users (admin legger til i «🔒 Tilgang», punkt 268); bruk getUsers(c.env), aldri env.USERS direkte.
- Filmkveld: inviterte i tabellen night_invites (punkt 167); ingen rader = alle invitert. Brukere uten Filmkveld kan ikke inviteres. Nedlastinger går alltid via saveFile() i public/js/ (delingsark i iPhone-appen, punkt 168).
- Publisering: alltid gren + pull request mot main. Når «Tester» er grønn og PR-en ikke endrer D1, slår du sammen selv (gh api -X PUT …/pulls/<n>/merge) og sier fra. Spør meg «Skal jeg slå sammen?» når D1 endres eller løsningen har vært diskutert. Vent på grønt «Workers Builds» for main. Aldri push til main. gh pr create virker ikke; bruk gh api. Grenbygg er slått av (bare main bygges). Flere PR-er som endrer dokumentasjonen, gir konflikt: slå main inn i grenen og løs den.
- Databaseendringer: legg dem i src/felles/skjema.ts (punkt 403); Workeren kjører dem etter publisering. Spør før en slik PR slås sammen. Rettinger av data med SQL i remote D1 «filmtips» bare når jeg har sagt ja, og vis tallene før og etter. Lesing (tellinger, oppslag) kan gjøres fritt; PIN-tabellen leses aldri utover navn.
- Film koblet til TV-episode: `library.episode = '<serie>/<sesong>/<episode>'` og `tmdb_id` NULL; medvirkende i library_people med media_type 'episode' og tmdb_id = library.id. Lenken limes inn i «Rett match».
- Søk i Bibliotek bruker søkenøkler (`library.search_key`, `library_people.name_key`, laget med searchKey() i Workeren; en trigger i D1 nullstiller search_key når tittel/regissør endres). Nye rader får nøkkel ved søk eller «Hent medvirkende».
- Biblioteket: `manual = 1` på rader jeg har rettet for hånd (tittel/år/regissør/match/cover). Import skal aldri overskrive tittel, år eller regissør på dem. `source_title` er importtittelen. Medvirkende ligger i library_people. Tittel + år er ikke unikt lenger.
- Når noe går galt med dataene: følg docs/gjenoppretting.md.
- Sikkerhetskopi: «💾 Sikkerhetskopi ▾» nederst på siden (admin) → «⬇ Last ned» (lokal fil), og nattlig kopi i R2 (30 beholdes). Gjenoppretting: samme meny → «↺ Gjenopprett…» (tar ny kopi først). Import (CLZ, Plex): «⬆ Importer ▾» nederst. user_pins er aldri med.
- Innlogging: navn + 6-sifret PIN. Sperre ved feil i tabellen login_locks (punkt 153): 5 feil per nett-adresse, 20 per navn, låsetid som dobles opptil 24 t; samme for admin-passordet.
- Sikkerhetshoder (CSP) står i public/_headers. Nye eksterne skript, bilder eller kall må legges til der, ellers blokkeres de (punkt 161).
- Tailwind: kjør `npm run css` etter endringer i klasser i public/index.html eller public/js/, og sjekk inn public/tailwind.css (punkt 158).
- Tester: `npm test`, `npm run test:nettleser` (e2e/, punkt 402) og `npm run test:safari` (WebKit, punkt 568; `MOTOR=chromium` i skyøkta) før hver push, eller la «Tester» i GitHub kjøre dem; `npm test` (test/*.test.ts, Vitest med @cloudflare/vitest-plugin). Nye regler for tilgang skal ha en test. GitHub-sjekken «Tester» skal være grønn før sammenslåing.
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
