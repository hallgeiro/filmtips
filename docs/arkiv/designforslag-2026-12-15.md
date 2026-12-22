# Forslag til design og navigering (gjennomgang 15.12.2026)

Claude gikk gjennom **filmtip.fun** og **samler.fun** i en ekte nettleser (Chromium) 15.12.2026, innlogget som
testbrukeren «Hallgeir Test», på PC-bredde (1280 px) og iPhone-bredde (iPhone 13, 390 px). Bare sett og klikket;
ingen data endret utover at testbrukeren fikk satt PIN i Filmtip ved første innlogging. Admin ble ikke åpnet.
Samme fil ligger i begge repoene (`docs/designforslag.md`).

**Ingenting her er bygget.** Hallgeir velger hva som skal gjøres. Størrelse: liten = under en time,
middels = noen timer, stor = en hel økt.

**Begrensninger:** sett i Chromium med iPhone-mål, ikke på ekte iPhone/Safari. Testbrukeren i Samler har bare
ett album, så Bibliotek ble sett via «Andres bibliotek» (Hallgeir, 2334 album). Stream og trailer-avspilling
ble ikke prøvd.

## Filmtip

| # | Hva | Hvorfor | Størrelse |
|---|---|---|---|
| F1 | **Regissørlenken i lister og rutenett åpner filmen på mobil** (bare i filmvinduet er regissøren en lenke), eller blir en egen liten knapp med god avstand | Hallgeir treffer ofte regissøren når han vil åpne filmen. Lenken er 17 px høy og står rett under tittelen, midt i raden. | liten |
| F2 | **Filmkveld-banneret krympes til én linje** («Filmkveld lør 19.12 · Svar →») på alle faner unntatt Filmkveld | På iPhone tar det ca. en firedel av skjermen på hver fane, også i Bibliotek og Lister. | liten |
| F3 | **Handlingene i filmvinduet flyttes opp**: Sett · Vil se · Din karakter · Legg i liste rett under tittelen/plakaten; trailer og medvirkende under | I dag må man forbi trailer, regi, foto, manus og fem skuespillere før «Jeg har sett denne» og stjernene. | liten–middels |
| F4 | **Filterpanel i Bibliotek på mobil**: søkefelt + sortering synlig, resten (format, tiår, sjanger, regissør, karakter, språk, tagg) bak én knapp «Filter (2)», med valgte filtre som små brikker | Ca. tolv kontroller står over første film; på iPhone ser man ingen filmer før man ruller. | middels |
| F5 | **Filmkveld-fanen: kommende kvelder først**, «+ Ny filmkveld» som knapp som åpner skjemaet | Skjemaet for ny kveld står øverst; kvelden man skal svare på kommer under. | liten |
| F6 | **Profilmeny i toppen** (rund knapp med initialer): navn, Admin, Mørkt utseende, Hjelp, Bytt PIN, Logg ut. Samme i Samler | På iPhone brytes «Logg ut» på to linjer og navnevelgeren tar halve bredden. Innstillinger ligger også nederst på Søk-siden. | liten–middels |
| F7 | **Søk: filmtreff før personer** når søket treffer en tittel | «alien» viser to ukjente personer før filmen Alien. | liten |
| F8 | **Bredere side på PC** (ca. 1100–1200 px), 5–6 plakater per rad | Appen er 768 px bred på en 1280 px skjerm; tre store plakater per rad gir mye rulling. | liten–middels |
| F9 | **Filterraden i Søk (Filmer, TV-serier, Sjanger, Tagg, IMDb) kuttes på iPhone**: kortere etiketter, eller vis at raden kan rulles | «IMDb» er skjult til høyre uten at det synes. | liten |
| F10 | Teknisk: innholdsreglene (CSP) stopper Cloudflare Web Analytics, så hver side gir en feil i konsollen | Slå av Web Analytics for domenet i Cloudflare, eller tillat skriptet i CSP. Ingen synlig feil for brukerne. | liten |

## Samler

| # | Hva | Hvorfor | Størrelse |
|---|---|---|---|
| S1 | **Vedlikeholdsknappene ut av Bibliotek** («Fyll ut cover og spor», «Hent beskrivelser», «Finn duplikater») og inn i profilmenyen/admin-linjen | De står øverst over albumene og skyver samlingen ned, men brukes sjelden. | liten |
| S2 | **Søk «Prince»: Princes egne album først** når første artist er eksakt treff; mindre knapper (ikon «+» og «♡») per treff | Album-delen viser «Peter Prince», «Spinach Prince», «BEST-PRINCE» osv. Hver rad har to store knapper, så lista blir lang og det er lett å trykke «Legg til» ved et uhell. | liten–middels |
| S3 | **Lik bredde på alle faner på PC**, søkefeltet i Bibliotek og Ønskeliste i vanlig høyde, større cover | Søk og Ønskeliste er smale, Bibliotek bred, så siden hopper ved fanebytte. Søkefeltet er dobbelt så høyt som menyene ved siden av. | liten |
| S4 | **Andres bibliotek som eget Bibliotek i lesemodus** (cover, sortering, mapper, sjanger) | I dag en enkel liste uten sortering, mapper eller coverrutenett. | middels |
| S5 | **Albumsiden**: artistnavnet må se ut som en lenke, og toppen kan vise artist i stedet for bare «Album» | Artisten står i grått og ser ikke klikkbar ut. | liten |
| S6 | **Profilmeny som F6**: Mørkt utseende, Importer, Eksporter, Bytt PIN og Discogs-teksten flyttes fra Søk-siden | Søk-siden blir ren, og appene blir like. | liten–middels |

## Felles for begge (profilregelen)

- F6/S6 (profilmeny) bør bygges likt i begge appene samtidig. Det samme gjelder et felles filterpanel (F4 og Samlers Bibliotek/Ønskeliste, som har samme problem med mange kontroller over innholdet).
- Begge viser «Admin»-knappen også for testbrukeren. Kan skjules for brukere som ikke er admin, eller ligge i profilmenyen.

## Anbefalt rekkefølge

1. **F1, F2, F5, S1** (små, merkes hver dag på iPhone; én PR per app).
2. **F3 og S2** (raskere til det man vil gjøre).
3. **F6/S6 profilmeny i begge** (vis skisse først).
4. **F4 filterpanel**, deretter **F8/S3** (PC-bredde) og **S4**.

## Gjentakelse

Det fantes ingen ferdig skill for dette. Gjennomgangen ble gjort med Playwright i skyøkta (vertene `filmtip.fun`,
`samler.fun` og `image.tmdb.org` er lagt til i miljøets nettverksliste 15.12.2026), og kan gjentas på samme måte
etter større endringer.
