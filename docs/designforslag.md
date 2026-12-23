# Designgjennomgang 22.12.2026: Filmtip og Samler

Hallgeir ba om en gjennomgang som for fiskeappen, med ønske om et moderne uttrykk «men ikke på bekostning av
konsistens og funksjonalitet». Samme fil ligger i begge repoene. **Ingenting her er bygget.** Hallgeir velger numre;
de valgte bygges i rekkefølge med bilder før og etter før noe legges ut. Forrige gjennomgang (15.12, F1–F10 og S1–S6,
alt bygget unntatt S4) ligger i [arkiv/designforslag-2026-12-15.md](arkiv/designforslag-2026-12-15.md).

**Slik er det målt:** lokal kopi av `main` i begge appene (Filmtip commit 34c0550 med 14 testfilmer og ekte
TMDB-plakater, Samler commit 3ee82d0 med testdataene fra nettlesertesten), Playwright/Chromium i iPhone-bredde
(390 × 844) og PC-bredde (1280), lyst og mørkt, alle hovedfanene. Tellingene er gjort med `getComputedStyle` på alt
som er synlig. **Ikke sett:** ekte iPhone/Safari, live-data, filmvinduet i Filmtip (trenger TMDB) og albumsiden i
Samler. Bilder: prosjektmappen `designgjennomgang-2026-12-22/`. Størrelse: liten = under en time, middels = noen
timer, stor = en hel økt.

**Hallgeir 22.12.2026 kl. 00.57: «Ja til alle dine forslag», i den rekkefølgen Claude synes er best.** Bygges i rundene under «Anbefalt rekkefølge». **Runde 1 (nr. 2, 4, 5, 12) og runde 2 (nr. 3, 7) bygget og live 23.12.2026** (Filmtip PR #388, Samler PR #108). **Runde 3 (nr. 1, og nr. 11 for Bibliotek i Samler) bygget 23.12.2026** (Filmtip første plakat 490 → 212 px, Samler første cover 542 → 326 px for admin; bilder `runde3-bibliotek-for-etter.png`), live samme dag. **Runde 4 (nr. 6, 8, 9, 10, 15) live 23.12.2026** (bilder `runde4-for-etter.png`). **Runde 5 (nr. 13, 14) live 23.12.2026** (bilder `runde5-for-etter.png`); alle 15 er bygget og live (Filmtip PR #387–#392, Samler PR #107–#112) (se `docs/profil.md`).

## De fem som merkes mest på iPhone

| # | Hva | Målt nå | Forslag | Størrelse |
|---|---|---|---|---|
| 1 | **Bibliotek: innholdet starter for langt ned** (begge) | Første plakat 552 px ned av 844 i Filmtip, første cover 477 px i Samler; to tredjedeler av skjermen er valg og knapper | Én verktøylinje (søk + ikonknapper for filter, sortering og visning), biblioteksvelgeren som overskrift («Mitt bibliotek ▾ · 14»), «Legg til» som rund +-knapp nede til høyre, vedlikehold (Kryssjekk, Fyll inn, Last ned) i en ⋯-meny. Mål: første plakat under 250 px | middels |
| 2 | **Trykkflater under 44 px** (begge) | Filmtip: Søk-valgene 28 px, filterbrikkene i Lister ca. 24 px, «Mine lister/Referanselister» 32 px, «Rett» på plakat 24 px, Kryssjekk/Fyll inn 34 px. Samler: Velg 36, Cover/Liste 36, Mine lister 38, Importer/Eksporter 38 | Minst 44 px trykkflate overalt (brikken kan se lik ut, men får usynlig margin) | liten |
| 3 | **Samme slags valg ser ulikt ut** (begge) | 6–16 ulike knappeutseender per side i Filmtip (Lister: 16), 4–9 i Samler; mål er 3. «Velg én av flere» har fem utseender: firkantede faner (Filmtip Lister), piller (Søk), understrek (Statistikk), sammenhengende med rette hjørner (Samler Liste/Kort/Bilder) og piller (Samler Cover/Liste) | Ett felles sett i begge: hovedknapp, sekundærknapp, tekstlenke, én segmentvelger (grå skinne med hvit markør som glir, som i iOS) og én brikke | middels |
| 4 | **Mørkt: hovedknappen har to farger** (Filmtip, litt i Samler) | Filmtip: «Legg til film» og «Ny liste» grønne, «Ny filmkveld» og «Ditt filmår» gule. Samler: gul overalt, men valgt «Kort»/«Cover» er hvit mens andre valgte er gule | Gul hovedknapp og gul valgt-markør overalt i mørkt, slik profilen sier | liten |
| 5 | **Valgt fane nederst er svak** (begge) | Bare fet tekst og mørkere grønt (#4a5a3a mot grå #71717a) i 12 px. På PC: seks like brede faner i Filmtip, venstrestilte i Samler | Myk pille bak ikonet på valgt fane (som iOS 26 og Material 3) og fanelinje i halvgjennomsiktig glass. Samme fanerad på PC i begge | liten |

## Resten

| # | Hva | Målt nå | Forslag | Størrelse |
|---|---|---|---|---|
| 6 | Skriftstørrelser | Samler 8–10 per side (13,6 / 14,08 / 14,4 / 14,72 / 15,2 px …, fordi størrelsene er i em); Filmtip 3–4 på mobil, 7 på PC | Fast skala 12 · 14 · 16 · 20 · 28 px i begge | liten–middels |
| 7 | Hjørneradier | Filmtip opptil 6 (pille, 12, 8, 6, 4, 3), Samler 4 (pille, 12, 10, 8); hovedknappen 8 px i Filmtip og 10 px i Samler | Tre: pille for brikker og valg, 12 px for knapper, felt og kort, 0 for plakater og cover | liten |
| 8 | Minste tekst | Formatmerkene i Bibliotek på PC 7 og 10 px («4K UHD»), Statistikk 11 px, Samler 11,5 px | Minst 12 px | liten |
| 9 | Tomme sider | Filmtip Statistikk: ti ruter med 0 for ny bruker. Samler Statistikk: «– betalt», «– verdi nå». Samler Lister: bare «Ingen lister her.» | Kort oppfordring med knapp, slik Ønskelisten i Samler alt gjør | liten |
| 10 | Tekstvegger | Samler Søk: 7 linjer Discogs-tekst på iPhone. Filmtip: TMDB-teksten nederst på alle faner, forklaringsavsnitt i Statistikk | Én kort linje, resten under «Om» i Hjelp; forklaringer bak et (i) | liten |
| 11 | Samler Bibliotek på PC | Søkefeltet en tredjedel bredt, valgene i to kolonner med tomrom til venstre, visningsvalget midt på | Én rad som i Filmtip | liten |
| 12 | Tegn brukt som ikoner | Ingen emoji funnet, men ▾ ✓ ✕ står som tekst ved Lucide-ikoner (Sjanger ▾, ✓ Filmer, ✕ i banneret, Importer ▾) | Lucide `chevron-down`, `check`, `x` | liten |
| 13 | Moderne: store sidetitler | Ingen sidetittel; bare logoen viser hvor man er | Fet 28 px tittel («Bibliotek», «Lister») som krymper inn i topplinjen ved rulling, som i iOS-apper | liten–middels |
| 14 | Moderne: myke overganger | Vinduer og faner bytter brått, tomme grå flater mens bilder lastes | Film-/albumvinduet glir opp fra plakaten (View Transitions), grå «skjelett»-plakater mens bilder lastes, ingen bevegelse når «Reduser bevegelse» er på | middels |
| 15 | «Hva skal vi se/høre?» ulikt plassert | Samler: stort kort på Søk og terning i toppen. Filmtip: knapp i Bibliotek | Samme plass i begge (terningen i toppen) | liten |

## Anbefalt rekkefølge

1. **4, 2, 5, 12** (små, merkes hver dag; én PR per app).
2. **3 og 7** sammen (felles knapp- og valgsett, beskrevet i `docs/profil.md`).
3. **1** (Bibliotek), vis skisse først.
4. **6, 8, 9, 10, 11, 15**, så **13 og 14** til slutt.
