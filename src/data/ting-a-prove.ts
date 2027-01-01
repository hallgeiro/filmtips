// «Ting å prøve» (punkt 509): nyheter som ikke er bekreftet av eieren ennå. Vises i Admin med knappene «Virker» og «Feil»;
// svarene lagres i tabellen prove_svar (D1-endring 14). Ny ting: legg en linje øverst med en ny, fast id (punktnummeret).
// Endre ikke id-en på en ting som står her, ellers mister den svaret sitt. En ting som er bekreftet, kan bli stående
// (den legges under «Bekreftet») eller fjernes ved neste opprydding.
// Listen kan også brukes av «Nytt i Filmtip» senere (forslag 5), men feltene her er skrevet for eieren.

export type TingAProve = {
	id: string // fast, f.eks. 'p501'
	punkt: string // punktet i ARBEIDSLOGG.md, f.eks. '501' eller '474–479'
	dato: string // da det ble live, ÅÅÅÅ-MM-DD
	tittel: string
	prove: string // hva eieren gjør for å prøve det
}

export const TING_A_PROVE: TingAProve[] = [
	{ id: 'p590', punkt: '590', dato: '2027-01-01', tittel: 'DVDBeavers årslister under Nettsteder', prove: 'Åpne Lister → Referanselister → Nettsteder → DVDBeaver og et år (f.eks. 2026). Bokser, Blu-ray og 4K UHD skal stå i den rekkefølgen, uten «DVDBeaver 2026:» foran navnet. Trykk «Hent plakater» i admin-linjen hvis filmene mangler plakat.' },
	{ id: 'p586', punkt: '586', dato: '2026-12-29', tittel: 'Filmfestivalen under Filmfestivaler og Filmpriser', prove: 'Åpne Lister → Referanselister: Den Norske Filmfestivalen skal ligge under Filmfestivaler og Filmpriser, med årene og forsidene som før. Åpne en liste under et år og trykk Tilbake: året skal stå åpent.' },
	{ id: 'p583', punkt: '583', dato: '2026-12-29', tittel: 'Hent plakater og Last opp plakat', prove: 'Trykk «Hent plakater» i admin-linjen og vent til den er ferdig. Åpne Den Norske Filmfestivalen 2009: Looking for Eric skal ha plakat. Åpne Frygtelig lykkelig: har den fortsatt tegnet omslag, trykk «Last opp plakat» under omslaget og velg plakaten fra bildene på iPhone.' },
	{ id: 'p567', punkt: '567', dato: '2026-12-29', tittel: 'Svarte eierinitialer i filmradene', prove: 'Åpne en liste i listevisning på iPhone (f.eks. en Robert Mitchum-liste). Initialene (HO, OHS, RR …) skal være svarte med hvit tekst, også dine egne, i lyst og mørkt utseende, likt som i filmvinduet.' },
	{ id: 'p566', punkt: '566', dato: '2026-12-29', tittel: 'Lavere karaktermerker uten kant', prove: 'Åpne Bibliotek i listevisning og en film på iPhone. Filmtip- og IMDb-merket skal være like store, litt lavere enn før, og Filmtip-merket skal ikke ha grå kant.' },
	{ id: 'p564', punkt: '564', dato: '2026-12-29', tittel: 'Rolig Bibliotek-liste på iPhone (forslag A)', prove: 'Åpne Bibliotek i listevisning på iPhone. Radene skal vise tittel, «år · regissør», karakterene til høyre og format og lengde nederst, uten sjanger, label og dato.' },
	{ id: 'p562', punkt: '562', dato: '2026-12-29', tittel: 'Like store Filmtip- og IMDb-merker', prove: 'Åpne Cape Fear på iPhone. Det svarte Filmtip-merket og det gule IMDb-merket skal være like brede og like høye, også i listene og på personsiden.' },
	{ id: 'p561', punkt: '512–552, 559b–561', dato: '2026-12-29', tittel: 'Festivallistene 1979–2026, alle listene i Statistikk og 12 px tekst', prove: 'Åpne Lister → Referanselister → Den Norske Filmfestivalen på iPhone, velg et år (f.eks. 1991) og se at forsiden, «Merknader for 1991» og listene vises. Åpne Statistikk → Lister: alle lister med minst 10 filmer skal kunne velges (117 nå, før høyst 100). Merkene «Sett» og «Vil se» i Stream og etikettene i filmvinduet er litt større (12 px).' },
	{ id: 'p559', punkt: '559', dato: '2026-12-29', tittel: '«Rett match» i filmvinduet', prove: 'I Bibliotek skal ingen «Rett» ligge oppå plakatene. Åpne en film: «Rett match» står blant knappene. Trykk på en film merket «ikke funnet i TMDB»: Rett match åpnes direkte.' },
	{ id: 'p558', punkt: '558', dato: '2026-12-29', tittel: 'Personsiden uten «som …» på iPhone', prove: 'Åpne Robert Mitchum i listevisning på iPhone. Rollen («som Lieutenant Elgart» o.l.) skal ikke stå i radene, men Regi og Manus står. På PC står rollen som før.' },
	{ id: 'p557', punkt: '556–557', dato: '2026-12-29', tittel: 'Svart Filmtip-merke og hele plakater overalt', prove: 'Åpne Robert Mitchum i listevisning på iPhone. Plakatene skal være hele, og Filmtip-merket svart med hvit tekst, likt som i filmvinduet til Cape Fear. IMDb er fortsatt gult.' },
	{ id: 'p553', punkt: '553b–555b', dato: '2026-12-29', tittel: 'Like høye rader i Bibliotek-listen på iPhone', prove: 'Åpne Bibliotek → Alle i listevisning på iPhone og bla forbi Buster Keaton-samlingen og Female Prisoner Scorpion. Alle radene skal være like høye, lange titler kortes til to linjer med «…», plakatene vises hele (ikke beskåret), og «Rett» står øverst på plakaten og forsvinner under topplinjen når du ruller.' },
	{ id: 'p510', punkt: '510', dato: '2026-12-28', tittel: '«Nytt i Filmtip» etter en ny versjon', prove: 'Etter neste oppdatering skal meldingen «Nytt siden sist» komme én gang på iPhone (trykk «Fint»), og ikke igjen etter omlasting. Profilmenyen → «Nytt i Filmtip» viser alt. Spør gjerne Odd Harald om han så den.' },
	{ id: 'p508', punkt: '508', dato: '2026-12-28', tittel: 'Nattrapport i Admin', prove: 'Trykk «Nattrapport» i admin-linjen i morgen tidlig. Nattjobbene fra i natt skal stå der, og det som feilet, i rødt.' },
	{ id: 'p504', punkt: '504', dato: '2026-12-28', tittel: 'Varsel når sikkerhetskopien svikter', prove: 'Se i bjella etter kl. 07.29. Ingen varsel betyr at kopiene er i orden. Kommer det et varsel, sier teksten hva som mangler.' },
	{ id: 'p502', punkt: '502–503', dato: '2026-12-28', tittel: 'Filmer uten TMDB i lister', prove: 'Åpne Aurum-westernlisten og finn en av de 10 filmene uten TMDB. Prøv «＋ Uten TMDB» under søkefeltet i en egen liste, og åpne filmvinduet.' },
	{ id: 'p501', punkt: '501', dato: '2026-12-28', tittel: 'Semi-offisiell utgave og «Har alle»', prove: 'Åpne Fargo i ditt bibliotek: utgavene skal ha merket «Semi-offisiell» og sesongraden «semi». Trykk «Har alle» på en serie uten registrerte sesonger.' },
	{ id: 'p500', punkt: '499–500', dato: '2026-12-28', tittel: 'TV-serier i årslisten på personsiden', prove: 'Åpne Ken Stott. «Messiah» skal stå under 2001 sammen med filmene, og knappene Filmer / TV-serier skal filtrere. Med bare TV-serier valgt i Søk skal personsiden bare vise seriene.' },
	{ id: 'p498', punkt: '495, 498', dato: '2026-12-28', tittel: 'Serier fra bibliotekene på personsiden', prove: 'Åpne Ken Stott og se at «Messiah» kommer med. Mangler den, har TMDB trolig ikke ham i rollelisten.' },
	{ id: 'p492', punkt: '492', dato: '2026-12-28', tittel: '«Sett»-linjen filtrerer', prove: 'Åpne Robert Mitchum og trykk på et navn på «Sett»-linjen. Bare filmene den personen har sett, skal vises.' },
	{ id: 'p491', punkt: '491', dato: '2026-12-28', tittel: '«Ikke utgitt på disk»', prove: 'Åpne Dag, trykk på sesong 4 i sesongraden og velg «Ikke utgitt på disk». Sesongen skal ikke lenger telles som manglende.' },
	{ id: 'p490', punkt: '490', dato: '2026-12-28', tittel: 'Varsel om ny sesong', prove: 'Ingenting å gjøre nå. Når en serie du har, får en ny sesong på TV, skal det komme et varsel i bjella (første natt huskes bare sesongene).' },
	{ id: 'p489', punkt: '489', dato: '2026-12-28', tittel: 'Alle filmene på personsiden', prove: 'Åpne Steven Spielberg og se at «Duel» (1971) står med.' },
	{ id: 'p487', punkt: '487', dato: '2026-12-28', tittel: 'Sesongraden for TV-serier', prove: 'Åpne en TV-serie i biblioteket på iPhone: ✓ for sesongene du har, neste sesong stiplet med dato. Trykk to ganger på en som mangler for å legge den inn.' },
	{ id: 'p494', punkt: '494, 497', dato: '2026-12-28', tittel: 'Omslag i 40-tallsstil på iPhone', prove: 'Finn en film uten plakat på iPhone, i listen og i filmvinduet. Omslaget skal ha sjangerfarge, tittel og år.' },
	{ id: 'p488', punkt: '488', dato: '2026-12-28', tittel: 'Samme utgave vises én gang', prove: 'Åpne en film der du og Odd Harald har samme utgave. Den skal stå én gang, med «Odd Harald har også denne».' },
	{ id: 'p486', punkt: '486, 493', dato: '2026-12-28', tittel: '«Om listen» i referanselistene', prove: 'Åpne Sight & Sound under Referanselister og åpne nedtrekket «Om listen». Forklaringen og kilden skal stå der.' },
	{ id: 'p483', punkt: '481, 483', dato: '2026-12-28', tittel: 'Strekkodetreff med rensede titler og regissør', prove: 'Skann «De grønne slagtere» (tittelen «Gr°nne» skal bli riktig) og «X» av Oddvar Einarson (hans film skal komme øverst).' },
	{ id: 'p480', punkt: '480', dato: '2026-12-28', tittel: 'Norske filmer på disk', prove: 'Skann en norsk DVD med kameraet på telefonen. Filmen skal komme fra listen «Norske filmer på disk».' },
	{ id: 'p470', punkt: '465, 470', dato: '2026-12-28', tittel: 'Biblioteksentralen og Norske Filmklassikere', prove: 'Skann en plate fra Norske Filmklassikere. Den skal få labelen, nummeret i serien og utgivelsesdatoen.' },
	{ id: 'p467', punkt: '466–467', dato: '2026-12-28', tittel: 'Strekkoder fra labelkatalogen og Rarewaves', prove: 'Skann en Radiance- eller 88 Films-plate (labelkatalogen), og en britisk labelutgave som ikke finnes der (Rarewaves).' },
	{ id: 'p474', punkt: '473–479', dato: '2026-12-28', tittel: 'Labelkatalogen fra Letterboxd-listene', prove: 'Admin → Hent labelkatalogen: Criterion, Eureka, Arrow, Indicator, BFI, Kino Lorber og Warner Archive skal ha mange flere rader enn før.' },
	{ id: 'p472', punkt: '472', dato: '2026-12-28', tittel: 'Omtale fra Wikipedia', prove: 'Åpne «Ti kniver i hjertet» og nedtrekket med omtalen under medvirkende. Teksten skal komme fra svensk Wikipedia, og du skal kunne bytte språk.' },
	{ id: 'p462', punkt: '462', dato: '2026-12-28', tittel: '«Legg i mitt bibliotek» fra andres box set', prove: 'Åpne et box set hos Odd Harald og trykk «Legg i mitt bibliotek». Filmene du mangler, skal legges inn med formatet til settet.' },
	{ id: 'p457', punkt: '457', dato: '2026-12-28', tittel: '«Hent nå» speiles til andre bibliotek', prove: 'Trykk «Hent nå» på en utgave som også Odd Harald har (samme butikklenke). Teksten skal komme hos begge med en gang.' },
	{ id: 'p456', punkt: '456', dato: '2026-12-28', tittel: 'Box set-forsiden etter henting på iPhone', prove: 'Etter «Hent nå» på et box set skal Bibliotek på iPhone vise settets forside, ikke plakaten til den første filmen.' },
	{ id: 'p459', punkt: '453, 459', dato: '2026-12-28', tittel: 'Ikke blank side etter «Ny versjon»', prove: 'Når «Ny versjon» lastes inn på iPhone eller iPad, skal Bibliotek vise filmene med en gang, uten blank side.' },
	{ id: 'p452', punkt: '452', dato: '2026-12-28', tittel: 'Personer i søket i Bibliotek', prove: 'Søk «Carpenter» i Bibliotek. John Carpenter skal komme først.' },
	{ id: 'p458', punkt: '448–449, 458, 471', dato: '2026-12-28', tittel: 'Sortering etter tittel', prove: 'Velg Tittel A–Å og Å–A i Bibliotek. Bokstavene skal kunne foldes, «The», «A» og «An» hoppes over, og «& Sons» og «The \'Burbs» står under S og B.' },
	{ id: 'p441', punkt: '441', dato: '2026-12-27', tittel: 'Labels er også tagger', prove: 'Åpne taggmenyen i Bibliotek. «Radiance Films» og de andre labelene skal stå der, og filtrere filmene.' },
	{ id: 'p435', punkt: '435, 439', dato: '2026-12-27', tittel: 'CLZ-import på nytt og box set-forslag', prove: 'Importer CLZ-filen på nytt (Importer ▾ → CLZ-CSV…). Box set-forslagene skal komme øverst i biblioteket, og ingen dubletter skal oppstå.' },
]
