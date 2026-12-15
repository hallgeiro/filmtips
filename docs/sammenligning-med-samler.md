# Filmtip og Samler: hva kan den ene lære av den andre?

Hallgeirs ønske 2026-12-15: «Alt som finnes i Filmtip og som kan brukes i Samler bør vurderes og omvendt.»
Gjennomgått funksjon for funksjon ut fra appene (Hjelp-siden i Filmtip, `docs/struktur.md` og koden i Samler).
**Ingenting er bygget ennå.** Hallgeir velger rekkefølgen.

Omfang: **liten** (under en time), **middels** (noen timer), **stor** (en økt eller mer). Nytte: ★★★ høy, ★★ middels, ★ lav.
D1 = trenger nye tabeller eller kolonner (Samler lager dem selv i `ensureDb`; i Filmtip må SQL kjøres i D1-konsollen først).

Allerede likt i begge: navn + PIN, profilmeny, lyst/mørkt (mose), Lister med referanselister, stor bildevisning med piler og ✕,
uskarp coverbakgrunn, «Ny versjon»-knapp, «Til toppen», nattlig sikkerhetskopi, statistikk, admin-linje.

## Fra Filmtip til Samler

| # | Hva | Hvorfor | Omfang | Nytte |
|---|---|---|---|---|
| S-A | ✅ **Gjort 15.12.2026.** **Hjelp-side** (`hjelp.html`) med bruksanvisning, lenket fra profilmenyen | Samler har ingen bruksanvisning; Filmtip har det, og prosjektregelen sier Hjelp skal oppdateres hver økt | liten–middels | ★★★ |
| S-B | ✅ **Gjort 15.12.2026.** **Karakter og kommentar fra flere** på et album (som «Anbefal» i Filmtip), synlig i andres bibliotek | I dag bare egne stjerner; familien kan anbefale musikk til hverandre | middels, D1 | ★★★ |
| S-D | ✅ **Bygget 15.12.2026.** **Rød prikk for nytt** på fanene (nye album hos andre, nye lister) | Ser at noe har skjedd uten å lete | liten–middels | ★★ |
| S-H | ⏸ **Senere (Hallgeir 15.12.2026: «Visningen er ok, for nå»).** **Tilgang per bruker** (admin bestemmer hva hver ser) | Står som «ikke bestemt» i to-do | middels, D1 | ★ |
| S-I | ⏸ **Senere (Hallgeir 15.12.2026: «Trenger ikke gjøre noe mer for Samler akkurat nå»).** **«Å rette»-kø** for import som ikke fant album | Samme som i Filmtip; nyttig ved store importer | middels | ★ |

## Fra Samler til Filmtip

| # | Hva | Hvorfor | Omfang | Nytte |
|---|---|---|---|---|
| F-A | ✅ **Gjort 15.12.2026 (punkt 372).** **Terning: «Hva skal vi se i kveld?»** Tilfeldig film fra det du ser på nå (Bibliotek, Vil se eller en liste, med filtrene) | Populært i Samler; enkelt og morsomt, passer filmkveld | liten | ★★★ |
| F-B | 🔨 **Neste (Hallgeir valgte 8, 9 og 10 15.12.2026; D1 godkjent).** **Kjøpeønsker for utgaver** (som Ønskeliste i Samler: prioritet, pristak, butikk, «Kjøpt» flytter til biblioteket) | «Vil se» er å se, ikke å kjøpe; nyttig for 4K/Criterion-jakt | middels–stor, D1 | ★★★ |
| F-C | ✅ **Bygget 15.12.2026 (punkt 376).** **Mapper som overskrifter i Bibliotek** (regissør, label, tiår, format), med «Fold sammen» | Bla som i CLZ; Samler har det | middels | ★★ |
| F-D | ✅ **Bygget 15.12.2026 (punkt 375).** **Velg flere + samlet redigering** i Bibliotek (admin): format, label, tagg, slett | Rydding av mange filmer på en gang | middels | ★★ |
| F-E | ⏸ **Senere (Hallgeir valgte 8, 9 og 10 15.12.2026).** **Duplikatfinner** for eget bibliotek (samme film og format to ganger) | Finnes i Samler; ryddehjelp etter CLZ-import | liten–middels | ★★ |
| F-F | ⏸ **Senere (Hallgeir valgte 8, 9 og 10 15.12.2026).** **Visning Liste / Kort / Bilder + størrelse** i Bibliotek | Samler har tre visninger og glidebryter | liten–middels | ★ |
| F-G | ⏸ **Senere (Hallgeir valgte 8, 9 og 10 15.12.2026).** **Bokstavlist til høyre** for å hoppe (A–Å) i lange lister på mobil | Filmtip har bokstavoverskrifter, men ikke hopp | liten | ★ |
| F-H | ⏸ **Senere (Hallgeir valgte 8, 9 og 10 15.12.2026).** **«Se endringer siden en kopi»** (hva som er lagt til/endret siden siste sikkerhetskopi) | Trygghet før større importer | middels | ★ |

Forslag S-C («Hørt»-logg), S-E («Hør på»-lenker), S-F (faste sjangre og tagger) og S-G (statistikk som i Filmtip; «ok foreløpig») er tatt bort etter Hallgeirs ønske 2026-12-15.

## Anbefalt rekkefølge

1. **S-A Hjelp-side i Samler** (liten, oppfyller en fast prosjektregel).
2. **F-A Terning i Filmtip** (liten, synlig glede).
3. **S-B Karakter og kommentar fra flere i Samler** (gjør Samler sosial som Filmtip).
4. **F-B Kjøpeønsker i Filmtip** (størst nytte for samleren, men størst jobb).
5. Deretter F-C, F-D/F-E og resten etter ønske.
