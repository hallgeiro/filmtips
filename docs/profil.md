# Felles profil for Filmtip og Samler

Filmtip (filmtip.fun, repo `hallgeiro/filmtips`) og Samler (samler.fun, repo `hallgeiro/cd-samling`) skal se ut som
én programpakke (Hallgeirs ønske 2026-12-14). Denne filen ligger likt i begge repoene. Endres profilen i den ene appen,
skal den andre følge etter, og begge kopiene av filen oppdateres.

## Farger

| Rolle | Lyst (standard) | Mørkt |
|---|---|---|
| Bakgrunn, topplinje | `#f2f1ec` (mose, varm gråbeige) | `#0f172a` |
| Kort, vinduer, felt | `#ffffff` | `#1e293b` |
| Kant | `#e4e4e7` | `#334155` |
| Tekst | `#18181b` | `#f1f5f9` |
| Dempet tekst | `#71717a` | `#94a3b8` |
| Aksent (logo, valgt fane nederst, lenker) | `#4a5a3a` (mose) | `#fbbf24` |
| Lys aksentflate (banner, merker) / kant / ring | `#e9ece0` / `#cfd6be` / `#8a9a6c` | – |
| Hovedknapp | svart `#18181b`, hvit tekst | gul `#fbbf24`, mørk tekst |
| Skygge på kort | `0 1px 2px rgba(0,0,0,.05), 0 4px 14px rgba(0,0,0,.05)` | ingen |

Filmtip har fargene som variabler øverst i `public/lys.css`; Samler har dem i blokken «Grafisk profil som Filmtip»
og «Felles profil med Filmtip» sist i `public/style.css`.

**Mose (Hallgeir 2026-12-15):** lyst utseende byttet fra oransje (`#c2410c`, ferskenflater) til mosegrønt, fordi oransje så rosa ut på Mac. Valgt blant fire dempede jordfarger (`designforslag/jordfarger2-*.png` i prosjektmappen). Det mørke utseendet er uendret.

## Form og typografi

- Skrift: systemskriften (`ui-sans-serif, system-ui, …`), ingen nettfonter.
- Toppen: logo (Lucide-ikon i aksentfargen) og appnavnet i fet 20 px til venstre, navnet på den innloggede og «Admin»
  til høyre. Ingen strek under, samme farge som bakgrunnen med uskarphet.
- Fanelinje nederst: Lucide-ikon over 12 px tekst, valgt fane i aksentfargen.
- Knapper og felt avrundet (8–12 px), valg og verktøy som piller (helt runde) med ikon, plakater og cover med rette hjørner.
- Innlogging: hvitt kort med logo og appnavn på én linje.

## Merker, knapper og utgaver (Hallgeir 2026-12-17)

Hallgeir: «Det er for mange forskjellige knapper og ikoner, ønsker mer enhetlig utseende» og «Det lysegrønne stikker seg
for mye ut flere steder i appen». Valgt skisse A («én stil for alt»), og Samler skal følge etter.

- **Merker** (format, karakterkilder, eierinitialer): svarte `#111` med hvit, fet tekst, 3 px hjørner og tynn lys kant
  (`inset 0 0 0 1px rgba(255,255,255,.25)`), likt i lyst og mørkt. Filmtip: `.fmt-ikon` (4K UHD, Blu-ray, DVD, Fil) og
  Filmtip/initialer i filmvinduet. Samler: `.fmt-merke` (CD, Vinyl …) på albumsiden og i Utgaver.
- **Filmtip-merket er svart overalt** (Hallgeir 2026-12-29: «Det viktigste er at design oppsettet følges som bestemt tidligere»):
  i lister, rader, plakatkort, personsiden og filmvinduet, i lyst og mørkt tema. Ikke oransje eller logofarget noe sted.
  Stilen står ett sted (`.ft-badge b` i `public/js/imdbkarakter.js`); lag ikke egne varianter per side.
- **Eierinitialene er svarte overalt** (Hallgeir 2026-12-29: «Rydd, initialer svarte overalt» og «Ja, legg det ut» etter bilder før og etter):
  i filmradene i Lister, Søk, Stream og på personsiden og i filmvinduet, også dine egne, i lyst og mørkt. Stilen står ett sted
  (`.owner-chip` i `public/ikoner.css`). Biblioteksmerkene med plate-ikon («💿 HO Blu-ray») er ikke endret.
- **Unntak: IMDb** beholder sin gule farge (`#f5c518`) overalt, også i filmvinduet (Hallgeir 2026-12-17).
- **Filmtip- og IMDb-merket er like store overalt** (Hallgeir 2026-12-29: «Lag imdb boxen samme størrelse som filmtip
  boxen (ikonet) samme høyde også»): etiketten er 3 × 1 rem (`.kar-merke b`, fast bredde og høyde, 12 px skrift uten tettere bokstaver),
  i lister, rader, kort, personsiden og filmvinduet, i lyst og mørkt tema. Bare fargen skiller dem, ingen av dem har
  kant (Hallgeir 2026-12-29 valgte «Liten (12 px)» etter før/etter-bilder i `filmtips/bibliotek-liste/forslag/fs-*.png`:
  «syns ikonene er for brede, de skal ikke klikkes på»). 3 rem er det smaleste «Filmtip» i 12 px får plass i.
- **Andre opplysninger og tagger:** grå piller (bunn som flate-dempet/`--chip`, helt runde).
- **Handlinger i film-/albumvinduet:** like knapper i to kolonner, 44 px høye med 12 px hjørner (knapperegelen under; før helt runde), hvite med kant, ikon og kort tekst
  (Filmtip: Mitt bibliotek, Vil kjøpe, Del i chat, Fjern; Samler: Rediger, Lister, Flere valg). «Fjern» har bare rød tekst.
  Et åpent skjema tar hele bredden. En hovedhandling som står alene (Samler: «Kjøpt, flytt til biblioteket») er svart og
  tar hele bredden.
- **Utgaver:** lukket som standard, én lav linje med små cover (like bildefiler én gang), «N utgaver» og formatmerkene.
  Trykk viser alle utgavene.
- **Ikke lysegrønt:** grønne knapper er svarte hovedknapper (gule i mørkt i Samler), grønne merker er grå. Grønt bare i
  små bekreftelser («✓ Lagt til»).

## Designrunde 1 (23.12.2026, designforslag 2, 4, 5 og 12)

Hallgeir sa ja til alle de 15 designforslagene i `docs/designforslag.md` (22.12.2026). Runde 1, likt i begge appene:

- **Trykkflater (nr. 2):** på berøringsskjerm er alle knapper, valg og felt minst 44 px høye. Brikker i rader (Søk-valgene,
  filterbrikkene i Lister) er 36 px synlig med 4 px usynlig trykkflate over og under.
- **Hovedknapp i mørkt (nr. 4):** alltid gul med mørk tekst; valgt visning (Liste/Kort/Bilder, Cover/Liste) i samme farge.
- **Fanelinjen nederst (nr. 5):** valgt fane har en myk pille bak ikonet (aksentfargen, 16 % dekkevne), og linjen er
  halvgjennomsiktig glass (88 %, uskarphet 20 px). På PC er fanene like brede over hele bredden i begge appene.
- **Piler (nr. 12):** ▾/▴ er byttet til en tegnet pil (`.pil`, `.pil-opp`) i samme strektykkelse som Lucide-ikonene;
  ✕ og ✓ som knappeikoner er Lucide `x` og `check`. ✓ i korte bekreftelser («✓ Lagt til») står som før.

## Designrunde 2 (23.12.2026, designforslag 3 og 7)

- **Tre hjørneradier (nr. 7):** knapper, felt, kort og vinduer 12 px; valg, brikker og verktøy som piller; plakater og
  cover rette. Små merker (format, TV, eier) beholder 3 px.
- **Segmentvelger (nr. 3):** «velg én av få» ser likt ut overalt: grå skinne (6 % svart i lyst, 8 % hvit i mørkt), delene
  som piller, valgt del i hovedknappfargen. Filmtip: Mine lister/Referanselister og delene i Statistikk. Samler:
  Liste/Kort/Bilder, Cover/Liste, Mine lister/Referanselister, Alle/Annet/Samlet og fanene i skjemaene.
- **Brikker (nr. 3):** uvalgte brikker har kort-bunn og tynn kant, og 14 px tekst, i begge appene.

## Knapperegelen (Hallgeir 2026-12-29)

Hallgeir: «Er knappene her i ulik størrelse, og hadde de vært finere mer firkantet?» om filmvinduet, der knappene var 40, 44
og 48 px høye, noen helt runde og noen med 12 px hjørner. Valgt forslag A (bilder i prosjektmappen `filmtips/knapper-filmvindu/`).

- **Alt man trykker på for å gjøre noe** (handlinger, «Sett»/«Vil se», hovedknapper som «Anbefal», «Lagre», «Opprett»):
  **44 px høyt og 12 px hjørner**, det samme som feltene. Ingen knapper som piller, og ingen hovedknapp høyere enn de andre.
- **Segmentvelgere** (Anbefalinger/Kommentarer, Mine lister/Referanselister, delene i Statistikk): skinnen 44 px med 12 px hjørner, og den valgte delen fyller hele høyden (44 px, 12 px), så alle gule flater er like høye.
- **Valg, brikker og verktøy man kan trykke på** (formatvalg, filterbrikker, sortering, «Følg», «Vis i HO», Filter, Fold sammen) er også firkantet fra punkt 582 (Hallgeir 2026-12-29: «Sjekk over alt», etter skjermbilde av personsiden). De er lavere enn 44 px og får **8 px hjørner**, likeså lave knapper (under 40 px). Høyden er uendret.
- **Fortsatt runde:** runde ikonknapper (til toppen, lukk, profilknappen, ikon-knapper), merker og tall som ikke kan trykkes på (eierinitialer, tagger, karakterbrikker, biblioteksmerkene), og fanelinjen nederst.
- Regelen står ett sted i `public/ikoner.css` («Knapperegelen, punkt 582»), slik at nye knapper med `rounded-full` også blir firkantet.
- **Tekstknapper** («Avbryt», «Fjern» under stjernene) har ingen ramme, men trykkflaten er minst 44 px høy på mobil.
- **Verktøy** i verktøylinjer (Filter, Fold sammen, visningsvalg, ⋯, terning) og runde flytende knapper (til toppen, lukk)
  er fortsatt som før.
- Filmtip: `.film-knapp` og `.ak-hoved` i `public/ikoner.css`, ellers Tailwind `rounded-lg min-h-[44px]`.
- Gjelder filmvinduet fra punkt 580. I resten av Filmtip (utgaver, utlån, kjøpeønsker, Lister, Statistikk, filmkveld,
  Letterboxd, varsler, Admin og skjemaene) har knappene fått 12 px hjørner i punkt 581, men **beholdt høyden**
  (Hallgeir 2026-12-29: «Kan de være firkantet men likevel være like høye som nå»). Samler følger senere.

## Designrunde 3 (23.12.2026, designforslag 1)

- **Bibliotek-verktøylinjen, likt i begge appene:** biblioteksvelgeren er overskrift (fet, uten ramme) med sortering til
  høyre (Filmtip også bilder/liste). På mobil er sorteringen en ikonknapp (`arrow-up-down`, 44 px) med valget usynlig over.
  Søk, **Filter** (bare mobil; filtrene ligger bak) og **⋯** står på én linje. ⋯ har sjeldne valg (Filmtip: terning,
  Velg flere, Kjøpeønsker, kryssjekk/fyll inn/last ned; Samler: Vedlikehold for andre enn administrator).
- **Legg til** er en rund knapp (56 px, hovedknappfargen) nede til høyre på mobil, og den brede knappen på PC.
- Samler: visningen (Liste, Kort, Bilder) står som ikon-segment ved antallet, og filtrene står på én rad på PC.
  Ønskelisten og andres bibliotek har den gamle oppstillingen.

## Designrunde 4 (23.12.2026, designforslag 6, 8, 9, 10 og 15)

- **Skriftskala:** 12 · 14 · 16 · 20 · 28 px i begge appene, ingen tekst under 12 px (også formatmerker og grafetiketter).
  Samler har px i stedet for rem; felt og menyer er 16 px (iPhone zoomer da ikke inn).
- **Tomme sider:** en kort oppfordring med knapp i stedet for nuller (Filmtip Statistikk; Samler Statistikk for pris og
  verdi, og Lister).
- **Tekst:** kildetekstene (TMDB, Discogs) er én linje med lenke til «Om» i Hjelp; lange forklaringer bak «(i)».
- **Terningen** («Hva skal vi se/høre?») står øverst ved profilknappen når Bibliotek er åpent, i begge appene.

## Designrunde 5 (23.12.2026, designforslag 13 og 14)

- **Sidetittel:** hovedsidene har en stor tittel (28 px, fet) øverst. Når den er rullet ut av syne, står den som liten
  tittel ved logoen i topplinjen («Filmtip · Bibliotek», «Samler · Bibliotek»).
- **Bevegelse:** en ny side tones inn (0,22 s), og filmvinduet i Filmtip glir opp nedenfra. Ingen bevegelse når
  «Reduser bevegelse» er på i telefonen. Plakater og cover har grå bunn mens de lastes.

## Ikoner

- Ikonsettet er Lucide (ISC-lisens) i `public/ikoner.svg` i begge appene.
- Logo: Filmtip `clapperboard`, Samler `disc-3`.
- Hjemskjerm-ikon: begge på gul bunn `#fbbf24` med flat mørk tegning (`#3f3f46`): Filmtip en klapper, Samler en plate
  (valgt av Hallgeir 2026-12-14, alternativ A). Statuslinjefarge (`theme-color`) `#0f172a` i begge.

## Lenke mellom appene

- Filmtip: nederst på siden, «Fra samme familie: Samler».
- Samler: nederst i Mer, «Fra samme familie: Filmtip».
