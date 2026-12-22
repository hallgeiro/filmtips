# Plex

Flyttet uendret fra `docs/sesjonsnotat.md` 2026-12-22.

## Slik henter du Plex-listen (for Plex-importen, punkt 72)

1. Åpne Plex i nettleseren (app.plex.tv eller `http://localhost:32400/web` på Macen). Serveren må være på.
2. Åpne en hvilken som helst film → ⋯ → «Get Info» → «View XML». Det åpnes en adresse som slutter med `…/library/metadata/<tall>?…X-Plex-Token=<nøkkel>`.
3. Finn `librarySectionID="<nr>"` i XML-en som vises (nummeret til filmbiblioteket).
4. I adressefeltet: bytt ut `/library/metadata/<tall>` med `/library/sections/<nr>/all`, og legg til `includeGuids=1&` rett etter `?`. Behold `X-Plex-Token=…` slik den er.
5. Lagre siden (Ctrl+S / Cmd+S) som `plex-filmer.xml`.
6. I Filmtips: Admin → «Importer Plex-XML…» → velg filen → les oversikten → OK.

Nøkkelen (`X-Plex-Token`) er et passord: aldri i chatten eller i repoet. Filen kan importeres på nytt senere; filmer som har Fil fra før, endres ikke.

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

