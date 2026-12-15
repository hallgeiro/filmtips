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

## Ikoner

- Ikonsettet er Lucide (ISC-lisens) i `public/ikoner.svg` i begge appene.
- Logo: Filmtip `clapperboard`, Samler `disc-3`.
- Hjemskjerm-ikon: begge på gul bunn `#fbbf24` med flat mørk tegning (`#3f3f46`): Filmtip en klapper, Samler en plate
  (valgt av Hallgeir 2026-12-14, alternativ A). Statuslinjefarge (`theme-color`) `#0f172a` i begge.

## Lenke mellom appene

- Filmtip: nederst på siden, «Fra samme familie: Samler».
- Samler: nederst i Mer, «Fra samme familie: Filmtip».
