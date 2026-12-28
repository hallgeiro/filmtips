# Kilder for fysiske utgaver (DVD, Blu-ray, 4K UHD)

Undersøkt 2026-12-15 (punkt 342), bare research, ingen kodeendring. Spørsmålet fra eieren:
«CLZ får opplysninger om Blu-ray/4K osv. fra et sted, de kan ikke sitte å skrive inn alt dette selv,
cover art må kunne hentes et sted» og «når man leser strekkode er det stort sett nye utgivelser som
allerede er på plass ved release date».

Priser og vilkår er hentet fra nettsøk samme dag. Flere sider (blu-ray.com, dvdcompare) kunne ikke
åpnes direkte fra skyøkta, så det som står om dem er ikke lest i originalteksten. Sjekk før vi bygger.

## Hvor CLZ får dataene fra

CLZ har sin egen database, **CLZ Core**, med utgaver, strekkoder og cover. Den er ikke åpen for andre.

- Filmopplysninger (skuespillere, handling, karakter) kommer fra **IMDb**, som CLZ har en betalt lisens for.
- Utgavene (strekkode, format, utgiver, cover) bygges av CLZ selv og av brukerne: skanner noen en
  ukjent strekkode, kan de melde den inn eller legge den til i Core selv, og en CLZ-ansatt eller frivillig
  retter. En frivillig går gjennom filmcoverne hver dag («Check Covers», 90 % dekning i 2024).
- For tegneserier har CLZ et eget team som legger inn 400–700 nye utgivelser hver uke. For film fant jeg
  ikke noe tilsvarende ukentlig team; det ser ut til å bygge på brukerinnmelding og at mange tusen
  brukere skanner de samme nye utgivelsene.

Kort sagt: CLZ kjøper ikke utgavene fra én leverandør. De har bygget dem selv over 20 år med stor
brukermasse. Det er grunnen til at nye utgivelser «allerede er på plass»: noen andre har skannet dem først.

## Kildene vi kan bruke

| Kilde | Hva den gir | Nye utgivelser / Norden | Cover og lov til å lagre | API og pris |
|---|---|---|---|---|
| **UPCitemdb** (brukes i dag) | Produktnavn, merke, noen bilder, butikkpriser | Mest USA; nordiske EAN-er (70…, 73…, 57…, 64…) mangler ofte. Trolig hovedgrunnen til at strekkodeleseren «sjelden finner filmen» | Bilder er butikkbilder fra tredjepart; ingen lisens til å lagre | Gratis 100 oppslag/dag uten nøkkel; DEV 99 $/mnd |
| **Barcode Lookup** (barcodelookup.com) | Navn, kategori, bilder, butikker | Bred, men butikkbasert og USA-tung | Som over | Fra 249 $/mnd (25 000 kall); gratis testkonto |
| **Go-UPC** | Navn, beskrivelse, bilde | Påstår global dekning | Som over | Ingen gratisplan; ca. 75 $/mnd (oppgitt av tredjepart) |
| **EAN-Search.org** | Navn og kategori per EAN, sterk på europeiske EAN | Bedre på Europa enn UPCitemdb | Lite bilder | Betalt API (pris ikke funnet i søk) |
| **Verified by GS1** | Merke, beskrivelse, bilde-URL fra eieren av strekkoden (utgiveren) | Det offisielle registeret; dekker også norske utgivere hvis de har lagt inn data | Bilde-URL fra utgiveren | 30 gratis oppslag/dag på nett; API bare via GS1-medlemskap |
| **Open Products Facts** | Åpen dugnadsdatabase for ikke-matvarer (søster av Open Food Facts) | Lite filmdata i dag | Åpen lisens (ODbL, bilder CC BY-SA) – lov å lagre med kreditering | Gratis åpent API |
| **TMDB** (har vi allerede) | Film, plakater, og «release dates» med type *Physical* (dato og f.eks. «4K Ultra HD / Blu-ray / DVD» per land) | God på dato for fysisk utgivelse, også Norge av og til | Plakater, ikke cover av utgaven. Lov å bruke ikke-kommersielt med kreditering; mellomlagring bare «rimelig» lenge | Gratis (ikke-kommersielt) |
| **Blu-ray.com** | Den beste databasen for utgaver: format, region, utgiver, steelbook, cover, utgivelsesdato, mange land | Svært god, også nordiske utgaver og forhåndslistede nye utgivelser | Cover er deres/utgivernes; ingen lisens. Ingen offentlig API | Ingen API. Søk på strekkode finnes på nettsiden; systematisk skraping er etter det ToS;DR oppgir ikke greit |
| **dvdcompare.net** | Detaljerte utgaver per land, bildekvalitet, ekstramateriale | God på britiske/europeiske utgaver | Ingen lisens | Ingen API |
| **Discogs** | Utgaver med strekkode og bilder | Bare video der *musikk* er hovedinnholdet (konsertfilmer, musikkvideoer). Ikke vanlige filmer | Bilder via API med token, vilkår for gjenbruk | Gratis API (Samler bruker det) |
| **Amazon (PA-API → Creators API)** | Produktdata med EAN, gode coverbilder, utgivelsesdato | Svært god på nye utgivelser (Amazon.de/.se) | Bilder bare så lenge de vises med Amazon-lenke; ikke lagre | Krever Amazon-tilknyttet konto og minst 10 salg siste 30 dager, ellers avvises kallene. PA-API 5 er stengt i 2026 |
| **Butikkfeeder (CDON, Platekompaniet o.l.)** | Produktfeed med EAN, tittel, format, bilde, dato | Svært god på nordiske nye utgivelser | Bilder bare til å markedsføre butikken | Via affiliate-nettverk (Adtraction o.l.); krever godkjent nettsted som sender trafikk. Ikke funnet om de tar inn en privat familieapp |

## Hva det betyr for oss

1. **Ingen åpen kilde gir det CLZ har.** Utgavedata med cover som vi har lov til å lagre, finnes ikke som
   gratis API. De beste kildene (Blu-ray.com, dvdcompare) har ikke API, og butikkene/Amazon krever
   salg eller affiliate-avtale.
2. **Strekkoden trenger bare å gi oss tittelen.** Resten (film, plakat, år, regissør) har vi fra TMDB.
   Formatet (DVD/Blu-ray/4K) kan vi ofte lese ut av produktnavnet («… (Blu-ray)», «4K UHD»), og ellers
   velger eieren det med knappene som i dag.
3. **Den svake lenken er UPCitemdb for nordiske strekkoder.** Det er det første som bør prøves når
   strekkodeleseren tas opp igjen (punkt 0 i «Bestemt for neste økt»).

## Bygget (punkt 427, 2026-12-23)

Steg 1 under er bygget uten EAN-Search (betalt): eget og andres bibliotek først, UPCitemdb, så Open Products Facts,
så tittelsøk. Leseren er byttet til den fra Samler. Neste mulige steg er strekkoder i labelkatalogen (D1-endring).

**Funnet 2026-12-28 (punkt 463):** UPCitemdb gir 100 oppslag per dag *per IP-adresse*. Cloudflare-Workeren deler
adresser med mange andre nettsteder, så kvoten er som regel brukt opp før vi spør (429 `EXCEED_LIMIT`). Den norske
utgaven av «La elva leve» (7041889411528) finnes verken i Open Products Facts eller i vanlig nettsøk. Mulige veier videre:
(1) sende UPCitemdb-kallet via Droplet-proxyen til Samler, slik MusicBrainz gjøres, for egen kvote (eieren må lime inn
ny proxykode i DigitalOcean-konsollen; hjelper mest for britiske og amerikanske utgaver), og (2) at strekkoden lagres når
filmen legges til med tittelsøk, som appen allerede gjør, slik at biblioteket i Filmtip blir den beste kilden for norske utgaver. Eieren valgte (1) samme dag; bygget i punkt 464. I tillegg er **Biblioteksentralen** (søket på bibliotekenes.no) lagt inn som første kilde (punkt 465): den fant alle tre prøvde kodene fra Norske Filmklassikere, med tittel, regi og format. Før den spørres **labelkatalogen** (punkt 467), som får strekkodene fra labelenes Shopify-butikker. Etter den kommer **Rarewaves** (punkt 466), som finner britiske og amerikanske labelutgaver på strekkoden. Platekompaniet er ikke brukt: sidene bygges i nettleseren, søket er stengt i robots.txt, og strekkoden vises ikke.

## Anbefaling

- **Steg 1 (gratis):** Ved ukjent strekkode i UPCitemdb, prøv flere gratis kilder etter hverandre
  (Open Products Facts, og EAN-Search hvis prisen er overkommelig; Verified by GS1 har bare nettsøk uten medlemskap),
  og fall tilbake på tittelsøk som i dag. Lagre strekkoden når eieren har valgt riktig film, slik at
  neste skanning av samme utgave treffer i vårt eget bibliotek (det gjør appen allerede for egne filmer).
  Dette er det samme CLZ gjør: brukerne bygger databasen.
- **Steg 2 (hvis steg 1 ikke holder):** Barcode Lookup eller Go-UPC er det mest realistiske betalte
  alternativet (75–250 $/mnd), men det er dyrt for en familieapp. Ikke anbefalt før vi har målt hvor
  mange skanninger som faktisk bommer.
- **Cover av selve utgaven:** bruk TMDB-plakaten som i dag, eller la eieren ta bilde av coveret med
  mobilen (lagres i R2). Vi bør ikke lagre cover fra Blu-ray.com, Amazon eller butikkene.
- **Ikke anbefalt:** skraping av Blu-ray.com/dvdcompare, Discogs for vanlige filmer, Amazon/butikkfeeder
  (krever salg eller avtale vi ikke har).
- Løsningen bør deles med Samler (samler.fun), som har samme strekkodeproblem.

## Kilder (nettsøk 2026-12-15)

- CLZ Core og IMDb-lisens: <https://collectorz.com/movie/dvd-database>, <https://clz.com/movies/bluray-database>
- CLZ, brukere legger inn manglende strekkoder: <https://club.clz.com/t/upcoming-releases-unrecognized-barcode/18223>
- CLZ, team og frivillig coverarbeid: <https://clz.com/blog/newsletter/2024/12/31/clz-news-improved-web-add-screens-add-comics-by-scanning-covers>
- UPCitemdb, planer: <https://www.upcitemdb.com/wp/docs/main/plan>
- Barcode Lookup, priser: <https://barcodelookup.com/api>
- Go-UPC: <https://go-upc.com/plans/api>, <https://shopsavvy.com/compare/shopsavvy-data-api-vs-go-upc>
- Verified by GS1: <https://support.gs1.org/support/solutions/articles/43000734119-what-information-is-available-in-verified-by-gs1->
- Open Products Facts: <https://www.data.gouv.fr/datasets/open-products-facts/community-resources>
- TMDB, fysiske utgivelser: <https://tmdb.org/movie/577922-tenet/releases>; vilkår: <https://themoviedb.org/api-terms-of-use>
- Blu-ray.com, ToS;DR om skraping: <https://edit.tosdr.org/cases/389>
- Discogs, regel for video: <https://support.discogs.com/hc/articles/360005006334-Database-Guidelines-1-General-Rules>
- Amazon PA-API avvikles: <https://affiliate-program.amazon.com/creatorsapi/docs/en-us/paapiv5-deprecation>
