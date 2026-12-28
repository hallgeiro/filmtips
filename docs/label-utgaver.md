# Utgaver fra labels (punkt 423)

Eieren 2026-12-23: «Kan vi ha utgivelser fra for eksempel criterion være et valg man kan ta når filmen er lagt i
biblioteket. Dette krever nok en komplett liste over criterion utgivelser men det finnes som liste i letterboxd. Dette
gjelder for alle såkalte butique labels.» Eieren valgte kilden «Wikipedia + labelenes butikker» på beslutningskort samme dag.

## Slik virker det

- Tabellen `label_releases` (D1-endring 5) er en felles katalog: label, tittel, år, regissør, katalognummer (spine),
  box set, format, lenke og bilde. Den er ikke brukerdata og er ikke med i sikkerhetskopien (`BACKUP_UTEN`).
- Nattjobben kl. 07.29 (`nattligeVarsler`) leser hver kilde på nytt når den er en uke gammel (`oppdaterKatalog` i
  `src/felles/labelkatalog.ts`). Admin kan lese alt nå med **Hent labelkatalogen** (`POST /api/admin/labels/run`).
  En kilde som feiler, beholder det den hadde; det som er borte hos kilden, tas bort.
- Filmvinduet: **Fra label** under Utgaver (`GET /api/library/:id/label-releases`) finner utgivelsene på tittel
  (norsk, engelsk, TMDB- og importtittel) og år (±1). Butikkene har ikke år, så der kreves minst seks tegn i tittelen.
  Trykk på formatet du har (`POST /api/library/:id/label-releases/:rid`): utgaven lages med label, katalognummer,
  box set-navn, år og «Kilde: …». Fra butikkene hentes også omtale, opplysninger og bilder (som «Hent fra lenke»).

## Kildene og vilkårene (undersøkt 2026-12-23)

| Kilde | Hva den gir | Vilkår | Brukes |
|---|---|---|---|
| Wikipedia, «List of films in the Criterion Collection» | Rundt 2 100 rader: enkeltfilmer med spine (#1–#1354), box set, regissørbokser og Eclipse, med år og regissør. Også utgåtte titler | CC BY-SA, lov å bruke med kreditering (står i panelet). Wikipedia begrenser mange kall fra samme adresse; vi leser én side i uken | Ja (Criterion) |
| Eierens Letterboxd-liste «criterion complete» (punkt 473) | 295 Criterion-filmer Wikipedia mangler, med tittel og år, uten spine og format. LaserDisc-titler er utelatt | Fast liste i koden (`src/felles/criterion-letterboxd.ts`), legges til Criterion-kilden ved hver henting | Ja (Criterion) |
| Eierens Letterboxd-lister for Eureka (punkt 474): Masters of Cinema, Eureka Classics, Montage Pictures | År og MoC-nummer til butikkvarene, og 533 filmer butikken mangler | Fast liste (`src/felles/eureka-letterboxd.ts`), flettes inn når Eureka-butikken leses | Ja (Eureka) |
| Eierens Letterboxd-lister Arrow Video og Arrow Academy (punkt 474) | 1299 filmer, tittel og år | Egen kilde `arrow` uten nettbutikk; strekkoder fra Rarewaves om natten | Ja (Arrow) |
| Eierens Letterboxd-liste Indicator / Powerhouse Films (punkt 474) | 514 filmer med utgavenummer | Egen kilde `indicator` uten nettbutikk | Ja (Powerhouse Films) |
| Eierens Letterboxd-liste BFI Blu-ray and 4K (punkt 475) | 822 filmer, tittel og år, uten nummer | Egen kilde `bfi` uten nettbutikk | Ja (BFI) |
| Eierens Letterboxd-lister Kino Lorber 4K og Blu-ray (punkt 476) | 3340 filmer fra fire lister (hovedlisten, punkt 477, har 3233), tittel og år, 4K UHD der filmen bare er i 4K-listen, Raro Video og Cohen Media som egne labels | Egen kilde `kino` uten nettbutikk | Ja (Kino Lorber) |
| Eierens Letterboxd-lister Warner Archive Blu-ray og 4K (punkt 478–479) | 669 filmer, tittel og år, box set der beskrivelsen sier det | Egen kilde `warner` uten nettbutikk | Ja (Warner Archive) |
| Labelenes nettbutikker (Shopify: Radiance, 88 Films, Vinegar Syndrome, Severin, Second Sight; WooCommerce: Eureka) | Hele katalogen i salg: tittel, format, katalognr. (SKU), lenke, bilde. Lest 2026-12-23: Eureka 539, Radiance 351. **Strekkoder (punkt 467):** Shopify-butikkene har dem i `/products/<handle>.js` (ikke i `products.json`), hentes 200 per butikk per natt; 88 Films leses fra `88-films.myshopify.com` (88films.co.uk er en ramme). Eureka har ingen | Offentlige produktdata, samme som varslene (punkt 421) og «Hent fra lenke» bruker | Ja |
| criterion.com | Den offisielle listen | Stopper automatiske besøk (Cloudflare-utfordring, 403) | Nei |
| Letterboxd-lister | Brukerlagde lister | API bare etter søknad, og ikke til private prosjekter; automatisk henting frarådes. Eieren kan fortsatt importere en liste selv med Letterboxd-importen | Nei |
| Blu-ray.com | Mest komplett, også utgåtte og nordiske utgaver | Ingen API, uklare vilkår for skraping (fysiske-utgaver.md) | Bare enkeltlenker du limer inn selv |
| DVDBeaver (tips fra eieren 2026-12-23) | Anmeldelser og lister per label, også utgåtte utgaver | Ingen API eller åpen lisens; sidene er håndlagde anmeldelser. Ikke åpnet fra utviklingsmaskinen (ikke tillatt i nettverket der), så ikke vurdert i detalj | Ikke ennå |

## Hva som mangler

- Arrow har ingen åpen katalog (ingen JSON som Shopify); Arrow-utgaver legges fortsatt inn med butikklenke.
- Butikkene viser bare det som er i salg nå. Utgåtte utgaver fra andre labels enn Criterion finnes bare hvis en
  åpen liste dukker opp (Wikipedia har også «List of Masters of Cinema releases», ikke tatt med ennå).
- Criterion-listen gir ikke format; du velger 4K UHD, Blu-ray eller DVD selv.
- Samler: Discogs har allerede alle utgivelsene per label, så Samler trenger ikke en egen katalog.

## Nye kilder som slipper oss inn (undersøkt 2026-12-28, punkt 449)

Eieren 2026-12-28: «Kan du lete etter andre alternative kilder for utgave opplysninger og bilder, som ikke stopper oss
slik som criterion». Testet fra utviklingsmaskinen med Filmtips User-Agent (ikke fra Workeren; Cloudflare-adresser kan
få et annet svar). Bare åpne sider, ingen omgåelse av sperrer.

| Kilde | Resultat | Hva den gir | Vurdering |
|---|---|---|---|
| **Rarewaves** (`rarewaves.com`, Shopify, britisk) | Svarer, robots.txt tillater produkter | `/search/suggest.json?q=<strekkode eller tittel>` og `/products/<handle>.json`. Handle begynner med strekkoden. Seven Samurai (Criterion DVD 0715515286619): Criterions egen omtale og ekstramateriale, forside 1520×2145 og to bilder til. Har også Arrow, Masters of Cinema, Indicator, Criterion UK og 4K | **Best.** Samme Shopify-leser som Radiance, og søk på strekkode |
| **BFI Shop** (`shop.bfi.org.uk`, BigCommerce) | Svarer | JSON-LD Product, SKU = strekkode, omtale, og:image. Har Criterion UK, BFI, Eureka, Radiance, Second Run | God reserve; den generelle leseren i `butikk.ts` tar trolig det meste |
| **Barnes & Noble** (`barnesandnoble.com`, Shopify-bilder) | Svarer (sider på 1,4 MB) | JSON-LD, forside på `cdn.shopify.com` med strekkoden i filnavnet, «Special Features». Hele Criterion-katalogen i USA | Mulig, men tunge sider og ingen åpen JSON |
| **dvdcompare.net** | Svarer | Detaljert ekstramateriale per land | robots.txt: `ai-train=no, use=reference`; ingen lisens for bilder. Bare lenke |
| **HMV** | Cloudflare-utfordring (403) | – | Nei |
| **criterion.com, Diabolik DVD** | Cloudflare-utfordring (403) | – | Nei (som før) |
| **Kino Lorber** | Ikke testet (vertsnavnet ikke åpnet her) | – | – |
| MyMovies.dk, DVD Profiler | Ingen åpen API (bare for installatører / lokal app) | – | Nei |

**Bygget (punkt 450, eieren 2026-12-28: «Jeg vil ikke at rarewaves skal sjekkes før bluray.com, men være et supplement»):**
etter labelens side og blu-ray.com ser nattjobben etter utgaver med strekkode (minst 8 siffer) som er prøvd (`description` ikke
tom) og fortsatt mangler omtale («–»), ekstramateriale eller forside. Strekkoden søkes i `/search/suggest.json`, og bare et
produkt der lenken begynner med strekkoden godtas (`rarewavesLenke` i `src/felles/butikk.ts`). Bare tomme felt og bildetyper
som mangler fylles inn. Høyst 20 per natt i tillegg til de 80, og merket `utfylt-rarewaves` i R2 gjør at hver utgave prøves én
gang (også når ingenting ble funnet). Tittelsøk brukes ikke. BFI Shop er ikke tatt med (eieren har ikke svart). Labelen fra en
Rarewaves-lenke i «Fra butikklenke» leses fra tittel og tagger (`rarewavesLabel`), aldri «rarewaves.com».
Test med The Thing (2026-12-28): Arrow-utgaven ble funnet på strekkode, Shout Factory (USA) og Universal 4K ikke.

Bildene er butikkenes produktbilder. Som for Radiance og blu-ray.com brukes de i en privat familieapp med lenke til
butikken; ingen av butikkene gir lisens til gjenbruk.
