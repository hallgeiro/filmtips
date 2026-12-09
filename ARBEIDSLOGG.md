# Filmtips – struktur og arbeidslogg

Sammendrag av oppsett, arkitektur og utviklingsarbeid. Filmtips er en ikke-kommersiell filmanbefalingsapp for familie og venner. Prosjektet er helt adskilt fra Karmøy-fiskeapp. Bare GitHub/Cloudflare-oppsettet er gjenbrukt som tilnærming.

## Hosting og drift

- **Kode:** GitHub `hallgeiro/filmtips` (public), branch `main`.
- **Deploy:** Cloudflare Workers Builds bygger og deployer automatisk ved push til `main`.
- **Domene:** `filmtips.hallgeirolsen.com` (custom domain via `routes` i `wrangler.jsonc`).
- **Database:** Cloudflare D1 `filmtips` (binding `DB`).
- **Stack:** Cloudflare Workers + statiske assets, Hono (TypeScript), D1 (SQLite), vanilla JS + Tailwind CDN.
- **Secrets** (Settings → *Runtime* variables and secrets, ikke Build-seksjonen): `APP_PASSWORD` (bare signeringsnøkkel for cookies, ikke et innloggingspassord), `TMDB_API_KEY`, `ADMIN_PASSWORD`, og valgfritt `OMDB_API_KEY` (gratis, 1000 oppslag/dag). Secrets skal aldri inn i koden, siden repoet er public.
- **Variabel:** `USERS` i `wrangler.jsonc` (`Hallgeir,Eirik,Daniel`). Nye brukere legges til der og pushes.
- **Free plan:** maks 50 subrequests per request. Derfor små TMDB-batcher (8 titler) og `db.batch` mot D1.

## Filstruktur

| Fil | Innhold |
| --- | --- |
| `wrangler.jsonc` | Worker-konfig, D1-binding, assets (`run_worker_first: ["/api/*"]`), custom domain, `USERS` |
| `schema.sql` | Tabellene `recommendations`, `ratings`, `seen_films`, `rec_comments`, `film_lists`, `film_list_items`, `user_pins`, `library` (inkl. `media_type`, `collection`), `movie_nights`, `wishes`, `wish_votes`, `night_rsvps` + indekser |
| `ARBEIDSLOGG.md` | Denne filen: struktur, arbeidsmåte og status |
| `src/index.ts` | Hele backend (Hono): auth, TMDB-søk, anbefalinger, bibliotek, admin |
| `public/index.html` | UI: login, faner (Søk / Anbefalinger / Bibliotek), modaler |
| `public/app.js` | Frontend-logikk |
| `README.md` | Oppsett og API-oversikt |
| `.dev.vars.example` | Mal for lokale secrets |

## Autentisering

- Ingen felles passord. Innlogging er navn + 6-sifret PIN (`POST /api/pin-login`). Første som velger et navn uten PIN lager den (`create: true`, skrives to ganger). Admin kan nullstille.
- PIN lagres som PBKDF2-SHA256 (100k iterasjoner + salt). Etter 5 feil er brukeren låst i 15 minutter. Feil PIN gir 403. Eldre PIN-er på 4–5 siffer virker bare via `/api/identity` og bør nullstilles.
- Identitetscookie `filmtips_user` (365 dager) er HMAC-signert med `APP_PASSWORD` og knyttet til PIN-hashen, så nullstilt PIN ugyldiggjør den. Alle `/api/*`-ruter krever gyldig identitet eller admin-cookie.
- Innloggingsskjermen velger navn først (`GET /api/login-info`), viser PIN-felt for navn med PIN og «Lag PIN» (to felt) for navn uten.
- Admin (Hallgeir) logger inn via «Admin» i appen med `ADMIN_PASSWORD` (cookie `filmtips_admin`). Admin kan slette alles anbefalinger og velge hvilket navn som helst (og blir tilbudt å lage PIN for navn uten). Andre kan bare legge inn og slette egne.

## Funksjoner

- **Søk (TMDB):** norske titler, strømmetjenester i Norge (JustWatch via TMDB), også IMDb-kode eller -lenke.
- **Anbefalinger:** karakter 1–10 (vises som ⭐ 8/10), kommentar, én anbefaling per bruker per film. Gjelder kun filmer.
- **Bibliotek:** importert fra CLZ Movies (CSV), adskilt fra anbefalinger. Formater (Blu-ray, 4K UHD, DVD, Digital) vises. Anbefalte filmer som finnes i biblioteket merkes med format.
- **Fysisk bibliotek og filsamling:** bytte øverst i Bibliotek-fanen. Filsamling = filmer med format `Digital` (vises som «Fil»). Samme film kan være i begge. Neste steg ved behov: egne felt for filer (kvalitet, lagringssted).
- **Sortering og filter:** tittel, år (nyest/eldst), regissør, tiår (nedtrekksliste), format og regissør.
- **Rett match (admin):** korriger feil TMDB-treff, også med IMDb-kode eller TMDB-lenke.
- **Legg til enkeltfilm (admin):** strekkodeskanning (html5-qrcode + UPCitemdb) eller tittelsøk.
- **TV-serier:** `media_type` `movie`/`tv` i biblioteket, egen providers-rute, «TV»-merking.
- **Bedre titteloppslag:** fjerner «: Season N», «Complete Series», «Extended», «Director's Cut» osv. før søk. Prøver film først, så TV.
- **Kryssjekk treff (admin):** går gjennom titler uten treff og usikre treff, 3 om gangen (knappen i admin-linjen). Rekkefølge per tittel:
  1. TMDB-søk begrenset til årstallet, pluss varianter (tall → romertall, uten punktum, del før « / ») og TMDB sine alternative titler.
  2. Treffet godtas som sikkert bare hvis utgivelsesår (±2) og regissør fra CLZ stemmer. Mangler regissør, kreves lik tittel og nøyaktig samme år (usikkert treff).
  3. Vanlig tittelmatching (film, så TV), deretter OMDb (IMDb-kode → TMDB), deretter Wikidata (titler på mange språk → IMDb-kode → TMDB). Treff fra disse er alltid «usikre».
  4. Bokssett og samlinger («Collection», «Trilogy», «3 Films» osv.) merkes `collection = 1` og vises som «Samling», ikke som feil.
- **Filmkveld:** admin oppretter en kveld (tittel, dato, notat). Alle brukere legger inn ønsker via TMDB-søk (maks 3 per person per kveld, filmer fra biblioteket merkes med format) og kan gi 👍 til andres ønsker. Ønsket får forslagsstillerens stemme automatisk. Admin velger vinner, som avslutter kvelden (kan åpnes igjen). Uten admin kan man bare ønske og stemme som seg selv, og slette egne ønsker. Tabeller: `movie_nights`, `wishes`, `wish_votes`. **Påmelding:** hver bruker svarer ✅ Kommer / 🤔 Kanskje / ❌ Kan ikke på kvelden (trykk på valgt knapp igjen for å ta svaret tilbake). Visningen lister hvem som kommer, kanskje, ikke kommer og hvem som ikke har svart. Påmelding virker også etter at vinneren er valgt. Kvelden viser «i dag / i morgen / om N dager», vinnerfilmen vises med stor plakat øverst, og kortene i oversikten viser vinnerplakat og antall som kommer. Tabell: `night_rsvps`. **Steg og sortering (64):** øverst vises Svar → Foreslå → Stem → Vinner, og ønskene vises med flest 👍 først med «Leder: …». **Alle kan foreslå en kveld (65)**, og oppsummeringen av en kveld kan kopieres som tekst til gruppechat. **Etter kvelden (65):** «Jeg har sett den», «Gi karakter» og «Ta med» de andre ønskene til en annen åpen kveld. **Varsel i appen:**  når en filmkveld ikke er over og du ikke har svart på om du kommer (eller, mens kvelden er åpen, ikke har foreslått eller stemt på noen film), vises et banner øverst med «Åpne» og «Skjul» og en rød prikk på Filmkveld-fanen. Det forsvinner av seg selv når du har gjort det. «Skjul» huskes per kveld i `localStorage` (`filmtips_skjulte_kvelder`), prikken blir stående. Sjekken kjøres når appen starter, når navn byttes, etter handlinger i en kveld og når appen kommer tilbake i fokus (høyst én gang i minuttet). Ingen e-post eller push, og ingen ny tabell.
- **Søketreff i biblioteket:** treff som finnes i biblioteket (fysisk eller fil) får grønn merkelapp («I biblioteket: …», «I filsamlingen»); en ramme ble prøvd, men grønn tekst er nok i Søk (galleri og liste), i søk etter film til filmkveld og i TMDB-delen av «Legg til i liste». Søk-fanen har en forklaring («Grønn tekst = finnes i biblioteket») som vises når et treff er i biblioteket. Admin-søkene for rett match og ny film merkes ikke.
- **Filmvinduet på mobil:** lukkeknappen (×) ligger utenfor det rullbare området og er alltid synlig. Vinduet starter alltid øverst og bruker `dvh`.

## Viktige API-ruter

- `GET /api/search?q=&type=multi` – TMDB-søk, støtter IMDb-kode. Hvert treff har `library_formats` (f.eks. `Blu-ray|Digital`, ellers `null`) når filmen finnes i biblioteket (samme TMDB-id og type)
- `POST /api/admin/library/remove` – admin: fjern en film (eller bare ett format) fra biblioteket; body `{ id }` eller `{ tmdb_id, media_type }`, valgfritt `format`
- `GET /api/search/people?q=` – regissører som matcher navnet (TMDB, maks 3, med kjente filmer)
- `GET /api/director?id=&name=` – én regissør og filmene hans/hennes (TMDB `movie_credits`, jobb «Director»), nyeste først, med `library_formats` og `avg_rating`. Uten `id` søkes det på navn (helst yrke «Directing», eksakt navn)
- `GET /api/movie/:id/credits`, `GET /api/tv/:id/credits` – regissør, foto (Director of Photography), manus (Screenplay/Writer/Story/Novel; for TV også Creator) og de ti første skuespillerne med rolle (TMDB, hurtigbufret 24 t)
- `GET /api/movie/:id/providers`, `GET /api/tv/:id/providers`
- `GET/POST/DELETE /api/recommendations`, `/api/lists` (+ `/api/lists/:id/items`)
- `POST /api/nights` (alle med bekreftet navn foreslår en kveld), `POST /api/nights/:id/carry` (`to`: kopier ikke-vinnende ønsker til en annen åpen kveld), `GET /api/nights`, `GET /api/nights/:id` (inkl. `rsvps` og `users`), `POST /api/nights/:id/wishes`, `POST /api/nights/:id/rsvp` (`status`: `yes`/`maybe`/`no`/`null`), `POST /api/wishes/:id/vote`
- `GET /api/library`, `GET /api/library/facets`
- `POST /api/admin/library/import`, `.../rematch` (kryssjekk), `.../add`
- `PATCH /api/admin/library/:id`
- `GET /api/admin/barcode/:code`
- `POST /api/pin-login`, `GET /api/login-info`, `/api/identity`, `/api/admin/login`, `/api/admin/reset-pin`

## Kronologi

1. Scaffold av prosjektet etter spesifikasjon, med klar separasjon fra fiskeapp-prosjektet.
2. GitHub-repo og Cloudflare-tilkobling, D1 opprettet, secrets satt (feilsøkt: de lå først i Build-seksjonen).
3. Flyttet fra `*.karmoy-fiskeapp.workers.dev` til eget domene.
4. Brukerstyring: admin-sletting, kun egne anbefalinger, PIN per bruker.
5. CLZ-import av ca. 2800 titler, med formatvisning på anbefalinger.
6. Rett match, strekkodeskanning, sortering på år/tiår/regissør.
7. TV-serier, bedre titteloppslag, IMDb-kodesøk og «Match på nytt» (commit `bd14fd8`).
8. Arbeidslogg (denne filen) og OMDb som reserve (`OMDB_API_KEY` satt som secret).
9. Kryssjekk: regissør- og årskontroll, alternative titler, Wikidata og «Samling»-merking. Status etter første kjøring: ca. 30 titler gjenstår å rette manuelt.
10. Mobil-rettelser i filmvinduet (lukkeknapp, scrollposisjon). En feil underveis fjernet midlertidig alle dialoger fra `index.html`. Den ble rettet umiddelbart (commit `88a6ee6`).

11. Filmkveld: ønsker og avstemning (tabeller opprettet i remote D1 før koden ble pushet).

12. Bibliotek delt i fysisk bibliotek og filsamling.

13. Innlogging: gyldig PIN-identitet (`filmtips_user`) gir nå også tilgang, og passord-økten fornyes ved bruk (`/api/config`). Logg ut fjerner begge cookiene. Passord kreves bare på ny enhet, ved slettede cookies eller etter passordbytte.

14. PIN som passord: på innloggingsskjermen kan navn med PIN logge inn med navn + 6-sifret PIN (`POST /api/pin-login`, `GET /api/login-info`), uten felles passord. Sperre: 5 feil forsøk gir 15 min lås. Nye PIN-er må være 6 siffer (første PIN for et navn krever fortsatt felles passord). Eldre 4–5-sifrede PIN-er virker bare etter passordinnlogging; admin kan nullstille dem for å få 6 siffer.

15. Admin kan lage PIN: velger admin et navn uten PIN, tilbys det å lage PIN (tidligere ble admin aldri spurt). «Nullstill PIN» tømmer valgt navn, så navnet må velges på nytt for å lage ny PIN.

16. Innloggingsskjermen: navn velges først. Navn med PIN får PIN-felt (med lenke til passord), navn uten PIN får passordfelt og blir spurt om å lage 6-sifret PIN rett etter innlogging. `GET /api/login-info` returnerer `users` og `pinUsers`. Sist valgte navn huskes i localStorage.

17. Felles passord fjernet: kun navn + 6-sifret PIN. `POST /api/pin-login` logger inn, eller lager PIN (`create: true`) for navn uten PIN. `/api/*` krever gyldig PIN-identitet eller admin-cookie. `/api/login` og passord-cookien `filmtips_session` er borte. `APP_PASSWORD` er nå bare signeringsnøkkel for cookies (ikke fjern den). Risiko: første som velger et ledig navn får det; admin kan nullstille.

18. Biblioteket: tiårsfilteret er en nedtrekksliste (`#lib-decades`) i stedet for knapper, for å spare plass på mobil.

19. Biblioteket: valg mellom bildegalleri og liste (knapp ▦/☰ ved søkefeltet, valget huskes i localStorage). Listevisning har liten plakat, tittel, år/format og regissør på én rad.

20. Liste/galleri-valget gjelder nå også Søk-fanen (egen knapp ved søkefeltet). Valget er felles for Søk og Bibliotek og huskes i localStorage.

21. Kommentarer på anbefalinger: tabell `rec_comments` (opprettet i remote D1 før push). «💬 Kommenter» under hver anbefaling i Feed og i filmvinduet åpner en tråd. Alle innloggede kan kommentere alles anbefalinger (maks 500 tegn), slette egne (admin alle). Slettes en anbefaling, slettes kommentarene også. `schema.sql` er oppdatert.

22. Filmlister: ny fane «Lister». Tabeller `film_lists` og `film_list_items` (opprettet i remote D1 før push). Brukerne lager lister (rangert eller ikke, med beskrivelse), alle ser alle, eieren/admin endrer. Filmer legges til via søk som slår opp i både biblioteket (`/api/library`) og TMDB (`/api/search`). Biblioteksfilmer uten TMDB-treff kan ikke legges i lister. Rangerte lister har ▲/▼ (`POST .../move`). Fanelinjen kan rulles sideveis.

23. Filmvinduet har «Mine lister»: nedtrekksliste med egne lister (lister som allerede har filmen er avmerket) og «Ny liste…» som lager listen og legger filmen inn i ett steg. Gjelder både film og TV, fra Søk, Bibliotek, Feed og lister. `GET /api/lists?tmdb_id=&media_type=` gir `has_item` per liste.

24. Karakter 1–10 i stedet for terningkast 1–6. Gamle karakterer er omregnet (1→2, 2→3, 3→5, 4→7, 5→8, 6→10). Tabellen `recommendations` ble bygget om i remote D1 (CHECK-sperren kan ikke endres med ALTER): ny tabell med CHECK 1–10, kopiert data, droppet gammel, rename, indekser på nytt.

25. Karakter uten anbefaling: tabell `ratings` (tmdb_id, media_type, username, rating 1–10), for film og TV. Filmvinduet har «Karakter» med snitt, hvem som ga hva og et rutenett 1–10 som lagrer med ett trykk (trykk igjen for å fjerne). Karakter i en anbefaling lagres også i `ratings`, og endres karakteren her, følger en eksisterende anbefaling med. Har man en anbefaling, kan karakteren ikke fjernes uten å slette anbefalingen. `recommendations` er bygget om i remote D1 med CHECK 1–10 (gamle karakterer omregnet), og eksisterende karakterer er kopiert til `ratings`.

26. Filmvinduet har bare én karakterskala (under «Karakter»). Anbefalingsskjemaet viser valgt karakter som tekst og bruker den; uten karakter må man gi en først.

27. «Mine lister» i filmvinduet: egen synlig knapp «➕ Opprett ny liste med denne filmen» (navn, rangert, «Opprett og legg til») i stedet for et skjult valg nederst i nedtrekkslisten.

28. Anbefalingsskjemaet i filmvinduet heter «Anbefal denne filmen» (med forklaring) og knappen «⭐ Anbefal denne filmen». Har du anbefalt filmen fra før, står det «Din anbefaling ✓» og «Oppdater anbefalingen».

29. «Mine lister» i filmvinduet er en nedtrekksmeny med alle egne lister og avkryssing: kryss av for å legge filmen til, fjern krysset for å ta den bort (bruker `item_id` fra `GET /api/lists?tmdb_id=&media_type=` og `DELETE /api/lists/:id/items/:itemId`). Sammendraget viser hvilke lister filmen ligger i.

30. Hver liste i «Mine lister»-menyen har «Åpne →» som lukker filmvinduet og går rett til listen i Lister-fanen.

31. Filmvinduet viser «På andres lister»: andre brukeres lister som inneholder filmen (med eier og, i rangerte lister, plassen «nr. N»), med «Åpne →» rett til listen. `GET /api/lists?tmdb_id=&media_type=` gir `item_rank`.

32. Sett og karakterer per bruker: underfane «Sett» under Lister (velg bruker, filter Alle/Med/Uten karakter, sortering, søk, snitt). Tabell `seen_films` (opprettet i remote D1 før push, eksisterende karakterer kopiert inn). I filmvinduet: avkrysning «Jeg har sett denne» uten karakter og «Sett av …». Å gi karakter (også via anbefaling) markerer alltid som sett. Har du gitt karakter, kan «sett» ikke fjernes uten å fjerne karakteren først. `GET /api/ratings` gir `seen`.

33. Hvordan og når: `seen_films` har kolonnene `how` (kino, streaming, bluray, 4k, dvd, fil, tv, annet) og `seen_on` (dato), lagt til i remote D1 med ALTER før push. I filmvinduet vises «Hvordan så du den?» og dato (med «I dag») når filmen er sett eller har karakter, og lagres ved endring. «Sett av» viser hvordan, og «Sett»-fanen viser hvordan og dato, kan filtreres på hvordan og sorteres etter dato. En film har ett «sett»-innslag per bruker (ikke flere visninger).

34. Sett-ikonet er et enkelt strek-øye (inline SVG, `EYE` i app.js, arver tekstfargen) i stedet for emojien 👁 / 🎞, i fanen, i «Jeg har sett denne» og i «Sett»-merket.

35. Flere visninger per film: tabell `viewings` (id, tmdb_id, media_type, username, how, seen_on), opprettet i remote D1 før push. Filmvinduet har «Visninger» med én rad per visning (måte + dato, endres og lagres med en gang, ✕ fjerner) og «＋ Legg til visning» (starter på dagens dato). Å legge til en visning markerer filmen som sett. `seen_films.how`/`seen_on` er utgått (aldri brukt til data). «Sett»-fanen viser siste visning og «N visninger», filteret på måte treffer filmer med minst én slik visning, og «Nyeste» sorterer på siste visningsdato. `GET /api/ratings` gir `viewings`. Endringen i punkt 33 er erstattet av dette.

36. Visninger: måte og dato er alltid valgfrie. «＋ Legg til visning» lager en tom visning (ingen forhåndsutfylt dato), og hver rad har «I dag» / «Tøm dato». Etter at man gir en ny karakter og ikke har noen visninger, spørres man (valgfritt) «Hvordan så du den?» med valg (Kino, Streaming …) og «Hopp over». Å velge lager en visning uten dato.

37. «Sett» er en egen, festet liste nederst i Lister-fanen (kort med øye-ikon, antall filmer, med karakter og snitt for innlogget bruker). Trykk på kortet for å åpne Sett-visningen (velg bruker, filtre, sortering), med «← Alle lister» tilbake. Det er ingen egen fane i hovedmenyen. `#tab-seen` ligger inni `#tab-lists`, og `listsSub` styrer hva som vises.
38. Plakatene på listekortene overlappet teksten (4 plakater i en for smal kolonne). Nå maks 3 plakater i en bredere kolonne (`w-24`). «Sett»-kortet ligger nå nederst i Lister, etter de vanlige listene.
39. Feilretting: «Sett»-kortet ble utilsiktet borte da det ble flyttet nederst (variabelen `seenCard` ble ikke lagt til i `#lists-list`). Nå lagt til etter de vanlige listene igjen.
40. «Sett» vises nå som ett kort per bruker nederst i Lister (ditt eget først, så de andres) med plakater, antall, med karakter og snitt. Trykk på et kort åpner Sett-visningen direkte for den brukeren (`data-list-seen` bærer brukernavnet).
41. Filmkveld: påmelding (`night_rsvps`, `POST /api/nights/:id/rsvp`) og penere visning på mobil (vinnerplakat, større plakater, påmeldingsknapper på 44 px). **Tabellen ble opprettet i remote D1 før koden ble slått sammen.** Testet i Chromium (390 og 1100 px) med mock-API.
42. Filmkveld: varsel i appen (banner + prikk) om kvelder man ikke har svart på. `GET /api/nights` returnerer nå `rsvps` og `vote_users` per kveld, slik at klienten kan se hva *du* mangler. Ingen databaseendring. Push-varsel og e-post ble vurdert og valgt bort: appen kjenner bare navn, og push krever hjemmeskjerm-app og nøkler.
43. Søketreff som finnes i biblioteket merkes med grønn merkelapp. `/api/search` slår opp `library` for treffene (`withLibrary`, ett spørsmål per søk). Ingen databaseendring.
44. Admin kan legge en film eller serie i biblioteket direkte fra filmvinduet (åpnes fra søketreff): «＋ Legg til i biblioteket», velg format, lagre. Bruker `POST /api/admin/library/add` (bare admin; finnes filmen fra før, legges formatet til). Søketreffet og bibliotekslista oppdateres, så den grønne merkelappen vises med en gang. Ingen databaseendring.
45. Engelske titler: `searchTmdb` spør TMDB både på `en-US` og `nb-NO` og slår sammen. Treffene vises med engelsk tittel, men man finner dem også med norsk tittel eller originaltittel (TMDB søker i alle titler). Originaltittelen vises under når den er en annen. Treff som bare kom på norsk søk får engelsk tittel via ett ekstra oppslag (maks 5). Norsk oversikt beholdes når den finnes. Biblioteket viser `tmdb_title` (engelsk) når filmen er matchet, og bibliotekssøket treffer både `title` og `tmdb_title`. IMDb-oppslag bruker `en-US`. Ingen databaseendring. Titler som allerede er lagret i anbefalinger, lister, «sett» og ønsker beholder tittelen de ble lagret med.
46. Engelske titler automatisk (erstatter admin-knapp, som er fjernet): en middleware på `GET /api/*` bytter `title` til engelsk tittel i alle svar med `tmdb_id` + `title` (anbefalinger, karakterer, «sett», lister, ønsker; vinnertittel i filmkvelder via `winner_tmdb_id`). Biblioteksrader (har `tmdb_title`) og `/api/search` hoppes over. `englishTitle()` bruker TMDB `en-US`, og når den gir originaltittel med ikke-latinske tegn (f.eks. kinesisk) prøves `/translations` og `/alternative_titles`. Titlene mellomlagres i minnet (`titleCache`) og i Cloudflares hurtigbuffer (24 t), maks 20 nye oppslag per forespørsel, så store lister fylles over to–tre innlastinger. Søket retter også treff med ikke-latinske titler (maks 5). Ingen databaseendring; lagrede titler i tabellene endres ikke, de byttes ved visning.
47. Samarbeid om lister og felles lister. Tabell `film_list_members` (opprettet i remote D1 før push). Eieren (eller admin) legger til navn direkte under «Samarbeid» på listen (`POST /api/lists/:id/members`, `DELETE .../members/:username`). Medlemmer kan legge til, fjerne og flytte filmer (`canEditItems`), men ikke endre navn, slette eller styre medlemmer; de kan forlate listen selv. Listekort og listevisning viser «av A + B» / «delt med». «Mine lister» i filmvinduet inkluderer delte lister. `GET /api/lists/combined` slår sammen lister med samme navn (uten hensyn til store/små bokstaver) når minst to lister har filmer, og rangerer filmene som en levende, ikke-redigerbar visning (egne kort «🤝 … – felles» i Lister). Poeng per liste: plass 1 = 1, synker jevnt til 1/N for siste (uordnet liste gir 0,5), pluss 0,25 per liste filmen er med på (`COMBINED_VOTE_BONUS`). Plassering teller mest, men en film på flere lister slår en som bare er nr. 1 på én. Likt resultat: flest lister, så tittel. En delt liste teller som én liste.
48. Dokumentasjonsregler fra om-sorg innført: `docs/sesjonsnotat.md` (status, regler, lærdom og oppstartsprompt nederst), nye dokumentasjonsregler i `CLAUDE.md`, og lenke fra `README.md`. Ingen kodeendring.
49. Listevisningen: «Rediger», «Samarbeid» og «Slett liste» (og «Forlat listen» for medlemmer) er en knapperad i samme stil som fanene øverst (`bg-slate-800`, avrundet, like brede), i stedet for understrekede lenker. Ingen databaseendring.
50. Arbeidsmåte endret: Claude slår sammen pull requests (`gh api -X PUT repos/hallgeiro/filmtips/pulls/<n>/merge`), men bare etter at eieren har svart ja på «Skal jeg slå sammen?» i chatten, og aldri før en nødvendig D1-endring er kjørt. Oppdatert i `CLAUDE.md` og `docs/sesjonsnotat.md`. Ingen kodeendring.
51. Bekreftet av eieren 2026-12-09: knapperaden i listevisningen (punkt 49) virker live. Sammenslåing via `gh api` (punkt 50) er prøvd og virker. Samarbeid og felleslister (punkt 47) er ikke bekreftet i bruk ennå.
52. Listevisning i CLZ-stil (`filmRow()` i `app.js`): plakaten over hele radhøyden, stor fet tittel, år og snittkarakter (gult merke, snitt av brukernes karakterer 1–10) øverst til høyre, formater (4K / Blu-ray / DVD / Fil) og spilletid nederst til venstre, dato nederst til høyre, rader helt inntil hverandre med skillelinje. Brukes i Bibliotek og Søk (☰-visning), filmene i en liste (med rangnummer og ▲▼✕), Sett-visningen (der merket er brukerens egen karakter) og fellesliste-visningen. Dato: «Lagt til» fra CLZ i Bibliotek, tidspunktet filmen ble lagt i listen i lister, siste visning i Sett. API-endringer uten databaseendring: `GET /api/library` gir `runtime`, `added_date` og `avg_rating`; `GET /api/search` gir `avg_rating`; `GET /api/lists/:id` gir `avg_rating`, `runtime`, `added_day`; `GET /api/films/:user` gir `runtime` og `library_formats`. Galleri­visningen og «Legg til film»-søket i lister er uendret.
53. Regissør(er) rett under tittelen i alle listevisninger (`dirNames()` i `filmRow`): Bibliotek (navnene kan trykkes for å filtrere, som før), Søk, filmene i en liste, Sett og fellesliste. Backend: `fillDirectors()` setter `director` («A|B») fra biblioteket når filmen finnes der (`GET /api/lists/:id`, `GET /api/films/:user`, `GET /api/search`), ellers fra TMDB (`/movie/:id/credits`, jobb «Director»; for TV `created_by`). Mellomlagres i minnet (`directorCache`) og i Cloudflares hurtigbuffer (24 t), maks 15 nye oppslag per forespørsel, så store lister (f.eks. Sett) kan trenge to–tre innlastinger før alle har regissør. Ingen databaseendring.
54. Anbefalinger (feed) i samme stil som listevisningene (`filmRow()` med `flat`): plakat over hele høyden, engelsk tittel, regissør rett under, gult merke med anbefalerens karakter (1–10, tooltip «Karakter fra …»), format og spilletid nederst til venstre, «navn · dato» nederst til høyre, kommentaren under regissøren, og «Kommenter»-tråden under raden. `GET /api/recommendations` gir `runtime` og `director` (biblioteket, ellers TMDB via `fillDirectors`). Ingen databaseendring.
55. Filmvinduet viser medvirkende rett under plakat og beskrivelse (før «Hvor kan du se den i Norge?»): Regi, Foto, Manus og de ti første skuespillerne med rolle («som …»). Nye ruter `GET /api/movie/:id/credits` og `GET /api/tv/:id/credits`; for TV brukes `aggregate_credits`. Lastes i bakgrunnen («Henter medvirkende…») og skjules stille hvis oppslaget feiler. Ingen databaseendring.
56. Medvirkende i filmvinduet gjort mer kompakt etter test på mobil (punkt 55): etiketten (Regi, Foto, Manus, Skuespillere) står over navnene på smal skjerm og ved siden av fra `sm` (640 px) og opp, og bare de fem første skuespillerne vises, med «Mer ▾» / «Færre ▴» for de neste fem. Ruten gir fortsatt ti. Ingen backend- eller databaseendring.
57. Søkefeltene har en egen tøm-knapp (✕) som vises når feltet har tekst. Mobilnettlesere viser ikke den innebygde tøm-knappen i Tailwind-stilte `type="search"`-felt, så man ble stående og slette tegn for tegn. Koden ligger nederst i `app.js` og pakker alle `input[type=search]` inn i en `relative`-boks med en knapp som tømmer feltet, sender `input`-hendelsen (så søkeresultatene tømmes) og setter fokus. Nettleserens egen knapp skjules med CSS i `index.html`. Ingen backend- eller databaseendring.
58. Rettet punkt 57: ✕ i søkefeltet lå langt unna feltet på bredere skjerm (sett på nett av brukeren), fordi feltet beholdt `flex-1` inne i boksen og ble smalt mens boksen fylte raden. Feltet får nå `w-full` og mister `flex-1`. Bare frontend.
59. Regissør kan søkes på og trykkes. (a) Søk-fanen viser regissørtreff («🎬 Navn · regissør · Vis filmer →») over filmtreffene (`GET /api/search/people`, fra 3 tegn). Bibliotek-søket treffer regissør som før. (b) Alle regissørnavn (under tittelen i Bibliotek, Søk, lister, Sett, fellesliste og Anbefalinger, og «Regi» i filmvinduet) er klikkbare og åpner en regissørside i filmvinduet (`openDirector`): bilde, fødselsdata, «Nyeste først / Eldste først», årstall som overskrifter, filmene som rader (grønn/format der de finnes i biblioteket, snittkarakter), «📀 Vis i biblioteket» (setter regissørfilteret i Bibliotek) og «← Tilbake» til filmen man kom fra. Klikk fanges i capture-fasen på `document`, så raden under ikke åpner filmen. Regissørfilteret i biblioteket styres nå fra regissørsiden i stedet for direkte fra navnet. Bare filmer (ikke TV). Ingen databaseendring.
60. Feil rettet: «📀 Vis i biblioteket» på regissørsiden (punkt 59) viste hver film to ganger (3 filmer, 6 rader). `setTab('library')` laster biblioteket selv, og regissørsiden kalte `loadLibrary(true)` i tillegg, så to innlastinger la seg etter hverandre. Regissørsiden kaller nå bare `setTab`. I tillegg har `loadLibrary` en løpenummer-vakt (`libLoadSeq`): bare siste kall får skrive til listen, så to samtidige innlastinger aldri gir dobbel liste. Bare frontend.
61. Tilbake til regissørlisten: en film åpnet fra regissørsiden (punkt 59) har «← Regissørnavn» øverst, og × / Esc / trykk utenfor går tilbake til regissørlisten (samme sortering og rulleposisjon) i stedet for å lukke hele vinduet; × på regissørlisten lukker. Styres av `filmFromDirector` og `dirScroll`; `closeModal(true)` lukker uansett og brukes når man går til en annen fane (åpne liste, etter anbefaling, «Vis i biblioteket»). Legger admin filmen i biblioteket fra filmvinduet, oppdateres formatet i regissørlisten med en gang. Bare frontend.
62. Admin kan fjerne filmer fra biblioteket (det fantes bare «legg til» og «rett match»). I filmvinduet står «🗑 Fjern fra biblioteket» under formatmerket for filmer som er i biblioteket: velg ett format eller «Fjern hele filmen» (med bekreftelse). I «Rett match»-vinduet er det en ny knapp «🗑 Slett film» (for rader uten TMDB-treff). Ny rute `POST /api/admin/library/remove`. Fjernes siste format, slettes raden. Anbefalinger, karakterer og lister berøres ikke (de ligger i egne tabeller). Ingen databaseendring.
63. Feil rettet: regissørsiden ga «Kunne ikke hente regissøren» for regissører med mange filmer (Takashi Miike, over 100). Sannsynlig årsak: `withLibrary` ga alle TMDB-id-ene til én `IN (…)`-spørring, og D1 tillater høyst 100 bundne parametere per spørring. Id-ene deles nå i bolker på 90 og kjøres som ett `db.batch`-kall (to spørringer per bolk). Årsaken er ikke bekreftet mot ekte data (TMDB og D1 kan ikke kjøres fra skyøkta). Lærdom: aldri bind mer enn 100 verdier i én D1-spørring. Bekreftet av eieren 2026-12-09: regissørsiden for Miike virker live.
64. Filmkveld, mindre uklart (forslag A og B): (A) øverst på kvelden vises fire steg, Svar → Foreslå → Stem → Vinner, med fullførte steg grønne, ditt neste steg gult og en linje «Neste: …». «Stem» regnes som gjort når du har gitt 👍 til en annens ønske. Stegene vises ikke på en avsluttet kveld uten vinner. (B) Ønskene sorteres etter antall 👍 (like mange: rekkefølgen de ble foreslått i), og over listen står «Leder: …» eller «Likt mellom … og …». Bare klientkode i `public/app.js` (`nightStepsHtml`, `nightLeadHtml`), ingen databaseendring og ingen nye API-ruter. Prøvd i Chromium (390 px) med falsk API. Resten av forslagene (C–F) venter på eierens valg.
65. Filmkveld, forslag C–F: (C) alle med bekreftet navn kan foreslå en kveld (`POST /api/nights`, skjemaet vises for alle med navn; admin bruker fortsatt `/api/admin/nights`). Admin velger fortsatt vinner og kan slette kvelder. En åpen kveld med dato i fortiden viser «Kvelden er over, men fortsatt åpen». **Automatisk avslutning er ikke laget:** «Åpne igjen» og automatikk ville slåss uten en ny kolonne (f.eks. `auto_close`), og databaseendring gjøres bare når eieren ber om det. (D) På en kveld med vinner vises «Etter kvelden»: «✔ Jeg har sett den» (`POST /api/seen`), «⭐ Gi karakter» (åpner filmvinduet) og «Ta med» (`POST /api/nights/:id/carry`), som kopierer de andre ønskene til en valgt åpen kveld med forslagsstillerens stemme; filmer som allerede er der og ønsker over grensen på 3 per person hoppes over. (E) Varselbanneret er presist: «Du har ikke svart på om du kommer. 2 filmer er foreslått, og du har ikke stemt.» (F) «📋 Kopier oppsummering» lager tekst (kveld, vinner eller ønsker med stemmer, hvem som kommer) til gruppechat. Ingen databaseendring. Prøvd i Chromium (390 px) med falsk API; ikke mot ekte data.
66. Spilletid på alle filmer i alle listevisninger, ikke bare dem som finnes i biblioteket (ønsket av eieren 2026-12-09 etter skjermbilde av Anbefalinger). `fillDirectors()` slår nå opp regissør og spilletid i ett TMDB-kall (`/movie/:id?append_to_response=credits`; for TV `/tv/:id` med `created_by` og `episode_run_time`), mellomlagret i `infoCache` (erstatter `directorCache`) og i Cloudflares hurtigbuffer (24 t). Rader som har regissør fra biblioteket, men mangler spilletid, slås også opp. Fortsatt maks 15 nye oppslag per forespørsel, så store lister kan trenge to–tre innlastinger. `withLibrary` gir nå `runtime` fra biblioteket, og Søk (☰), fellesliste og regissørsiden viser spilletid (de viste den ikke før). Regissørsiden fyller også inn manglende spilletid fra TMDB. Medvirkende-ruten legger ikke lenger regissøren i mellomlageret. Ingen databaseendring. Bekreftet av eieren 2026-12-09: spilletid vises nå (virker live).
67. Fellesliste kan lagres som egen liste: «💾 Lagre som min liste» i fellesliste-visningen (for alle med navn). Man velger navn (forslag «Best 2026 – felles 9. des. 2026»), og listen lagres som en vanlig, rangert liste med felleslistens rekkefølge (maks 200 filmer) og en beskrivelse om hvor den kom fra. Det er et øyeblikksbilde som ikke endres når de andre listene endres. Navnet må være et annet enn fellesnavnet, ellers ville listen selv blitt slått sammen med de andre. Ny rute `POST /api/lists/combined/save`; beregningen er flyttet til `combinedLists()`, og `GET /api/lists/combined` gir fortsatt de 100 første. Ingen databaseendring. Bekreftet av eieren 2026-12-09: lagring av fellesliste virker live.
68. Varsel når man er lagt til i en liste: blått banner øverst («📋 Daniel har lagt deg til i listen «Best 2026»», med «Åpne» og «OK») og rød prikk på Lister-fanen. Sjekkes ved oppstart, når Lister åpnes og når appen kommer tilbake i fokus. Hvilke lister man har sett, huskes i nettleseren (`filmtips_kjente_lister_<navn>` i localStorage), så varselet kommer én gang per enhet, og første gang kommer det for alle lister man allerede er medlem av. Å åpne listen fjerner varselet. Ingen databaseendring.
69. Lyst utseende (variant A «Lys og luftig», valgt av eieren 2026-12-09 blant tre skisser): lys bakgrunn (#f7f7f5), hvite kort med myk skygge, faner som piller (valgt fane sort), sorte hovedknapper, oransje aksent (regissørnavn, rangnummer) og karaktermerket som oransje tall på lys oransje bunn. Det er **standard nå**. Det gamle mørke utseendet er beholdt uendret: alt det lyse ligger i `public/lys.css` og gjelder bare når `<html>` har klassen `lys`. Knappen «🌙 Mørkt utseende» / «☀️ Lyst utseende» nederst på siden bytter, og valget huskes i nettleseren (`filmtips_utseende` = `lys`/`mork`). Et lite skript i `<head>` setter klassen før siden tegnes. **Tilbake til det gamle for alle:** fjern `<link rel="stylesheet" href="/lys.css" />` og skriptet i `<head>` i `index.html` (eller bytt standard i skriptet til mørkt). Siste versjon før endringen er `main` på commit `ba95f19`. Nye klasser som bare brukes av det lyse: `rating-badge`, `fmt-chip`, `dir-names`. Ingen backend- eller databaseendring.
70. Lyst utseende: grønt var vanskelig å lese (grønn tekst på mørk grønn bunn i «I biblioteket»-merket på Filmkveld, sett av eieren 2026-12-09). Alle grønne felt har nå samme lyse stil som de fullførte stegene i Filmkveld: lys grønn bunn (#dcfce7), mørk grønn tekst (#166534) og tynn grønn kant. Gjelder merker («I biblioteket»), fullførte steg, og de grønne knappene («Ny liste», «Legg til film», «Legg til i biblioteket», valgt samling i Bibliotek). Grønn tekst ellers er litt mørkere (#15803d). Bare `public/lys.css`; det mørke utseendet er uendret. Bekreftet av eieren 2026-12-09: grønt er lett å lese nå, og det lyse utseendet virker live.
71. Feil rettet: regissørsiden viste ingen filmer for noen regissører (eieren 2026-12-09: «Tigers Are Not Afraid» og «The Visitor», fra Søk, lister og Bibliotek). Sannsynlig årsak: regissøren ble funnet med navnesøk hos TMDB, og når navnet i biblioteket skrives annerledes (f.eks. «Thomas McCarthy» mot TMDBs «Tom McCarthy») eller flere har samme navn, ble feil person valgt. Nå sender appen med filmen navnet ble trykket fra (`/api/director?film=<tmdb-id>&kind=movie&name=…`), og serveren finner regissøren i filmens medvirkende: likt navn (uten aksenter, store/små bokstaver og tegnsetting), ellers likt etternavn, ellers filmens eneste regissør. Navnesøket brukes bare når det ikke finnes noen film (og for TV), og sammenligner også navn uten aksenter. Ingen databaseendring. Bekreftet av eieren 2026-12-09: regissørsiden viser filmene nå (virker live).

## Kjente begrensninger og mulige neste steg

- **Neste økt:** test filmkveld-flyten med ekte data (sjekkliste i `docs/sesjonsnotat.md` under «Bestemt for neste økt»). Eieren har bedt om dette.
- **Neste økt:** importer filmsamlingen fra Plex (XML med TMDB-id-er) til biblioteket som filsamling; planen står i `docs/sesjonsnotat.md`.
- Rundt 30 titler må rettes manuelt med «Rett match» (IMDb-kode eller TMDB-lenke). Det koster ingen OMDb-oppslag.
- Letterboxd og IMDb har ikke åpent API og brukes ikke direkte. OMDb og Wikidata dekker mye av det samme.
- Free plan tillater maks 50 oppslag per request, så kryssjekken tar bare 3 titler om gangen og kan bruke noen minutter. Siden må stå åpen mens den kjører.
- UPCitemdb-strekkodeoppslag er begrenset til 100 per dag.
- Wrangler CLI kan ikke kjøres lokalt hos bruker (gruppepolicy). Alt gjøres via dashboard og GitHub.
- Ved databaseendringer må `ALTER TABLE` kjøres mot remote D1. `schema.sql` brukes bare for ny database.

## Arbeidsmåte

- **Utvikling:** kode redigeres i arbeidsmappen, sjekkes lokalt (`node --check`, `tsc`, SQLite-tester av spørringer), og publiseres via gren og pull request (se [CLAUDE.md](CLAUDE.md)). Workers Builds deployer automatisk.
- **Databaseendringer:** `ALTER TABLE` kjøres mot remote D1 (Cloudflare-connector eller dashboard) *før* koden som bruker kolonnen pushes. `schema.sql` oppdateres samtidig.
- **Secrets og variabler:** settes i Cloudflare-dashboardet under Runtime. `USERS` endres i `wrangler.jsonc`.
- **Etter deploy:** vent 1–2 minutter, last siden på nytt (lukk fanen på mobil ved cache-problemer).
- **Commits:** korte norske meldinger, én endring per commit. Pass på at store søk-og-erstatt-skript ikke treffer flere steder enn tiltenkt (se punkt 10 i kronologien).
- **Admin-rutiner:** importer CLZ-CSV (8 titler om gangen), kjør «Kryssjekk treff», se gjennom «⚠ Å sjekke», rett resten med «Rett match», legg til enkeltfilmer med strekkode eller tittelsøk.
