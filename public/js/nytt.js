/* ---------- Nytt i Filmtip (punkt 510) ---------- */
// Ønsket av eieren 2026-12-28 (forslag 5 i kveldsoppsummeringen): når en ny versjon er lastet, vises en kort melding med
// nyhetene siden sist, så Odd Harald og de andre ser dem uten å lese Hjelp. Det som er sett, huskes på enheten
// (localStorage), ikke i D1. Listen står her i koden, nyeste øverst: legg til et punkt når noe synlig for brukerne er nytt.
//   punkt  – nummeret i ARBEIDSLOGG.md; må være høyere enn alle under (det er det som huskes som «sett»)
//   admin  – true: vises bare for admin
//   omrade – vises bare for dem som har den delen av appen ('library', 'lists', 'stream', 'nights', 'stats', 'chat')
// Nye brukere (ingen Filmtip-nøkler i nettleseren fra før) får ingen melding første gang, bare «Ny her?»-tipset.
const NYTT = [
	{ punkt: 589, dato: '2026-12-31', tittel: 'Spilletid i filmvinduet', tekst: 'Filmvinduet viser spilletiden ved året. Har vi filmen i ulike lengder, står alle med skråstrek, som «103 / 107 min».' },
	{ punkt: 583, dato: '2026-12-29', admin: true, tittel: 'Plakater på filmer uten plakat', tekst: '«Hent plakater» i admin-linjen henter plakatene som mangler i listene fra TMDB. Står en film fortsatt uten plakat, trykk «Last opp plakat» under omslaget i filmvinduet.' },
	{ punkt: 578, dato: '2026-12-29', tittel: 'Andres lister som nedtrekk', tekst: 'I filmvinduet er «På andres lister og referanselister» et nedtrekk som viser hvor mange lister filmen står på. Trykk for å se dem.' },
	{ punkt: 574, dato: '2026-12-29', tittel: 'Anbefalinger og kommentarer som faner', tekst: 'Nederst i filmvinduet velger du Anbefalinger eller Kommentarer. Anbefal-knappen viser karakteren din, og er grå til du har gitt karakter.' },
	{ punkt: 573, dato: '2026-12-29', tittel: 'Ryddigere Karakter-del i filmvinduet', tekst: '«Sett» og «Vil se» er to like knapper, visningene har like høye felt, og de andres karakterer står kompakt som små brikker under snittet.' },
	{ punkt: 561, dato: '2026-12-29', omrade: 'lists', tittel: 'Den Norske Filmfestivalen 1979–2026', tekst: 'Under Lister → Referanselister → Den Norske Filmfestivalen ligger nå 36 år fra festivalen i Haugesund, hvert år med forsiden av katalogen og listene fra programmet. Usikre punkter står under «Merknader» for hvert år.' },
	{ punkt: 513, dato: '2026-12-28', omrade: 'lists', tittel: 'Den Norske Filmfestivalen 1996', tekst: 'Under Lister → Referanselister ligger 13 lister fra festivalen i Haugesund i 1996, med forsiden av katalogen: hovedprogrammet, Barnefilmfest, Amanda-nominasjonene og mer.' },
	{ punkt: 509, dato: '2026-12-28', admin: true, tittel: 'Ting å prøve', tekst: 'Knappen «Ting å prøve» i admin-linjen viser nyhetene som ikke er bekreftet. Trykk «Virker» eller «Feil».' },
	{ punkt: 508, dato: '2026-12-28', admin: true, tittel: 'Nattrapport', tekst: 'Knappen «Nattrapport» i admin-linjen viser hva nattjobbene gjorde de siste 14 nettene, og hva som feilet.' },
	{ punkt: 504, dato: '2026-12-28', admin: true, tittel: 'Varsel når sikkerhetskopien svikter', tekst: 'Hver morgen kl. 07.29 sjekkes nattkopiene. Er noe galt, kommer et varsel i bjella og på telefonen.' },
	{ punkt: 502, dato: '2026-12-28', omrade: 'lists', tittel: 'Lister: filmer uten TMDB og «Om listen»', tekst: 'Filmer som ikke finnes på TMDB, kan nå stå i lister (bruk «＋ Uten TMDB» under søkefeltet i listen). Referanselistene har et nedtrekk «Om listen» med forklaring og kilde.' },
	{ punkt: 501, dato: '2026-12-28', omrade: 'library', tittel: 'TV-serier: sesonger, semi-offisielle utgaver og varsel', tekst: 'Sesongene står som utgaver med en egen rad «Sesonger» i filmvinduet. Du får varsel når en ny sesong av en serie du har, er sendt på TV. En utgave kan merkes «Semi-offisiell».' },
	{ punkt: 499, dato: '2026-12-28', tittel: 'Personsiden', tekst: 'Trykk på en regissør eller skuespiller: alle filmene kommer med, også TV-seriene, og linjen «Sett» viser hvor mange av filmene hver av oss har sett.' },
	{ punkt: 497, dato: '2026-12-28', tittel: 'Omslag for filmer uten plakat', tekst: 'Filmer uten plakat får et omslag i stil med filmplakater fra 1940-tallet, etter sjanger.' },
	{ punkt: 472, dato: '2026-12-28', tittel: 'Omtale fra Wikipedia', tekst: 'Filmvinduet har et nedtrekk med omtale fra Wikipedia (norsk, svensk, dansk eller engelsk).' },
	{ punkt: 469, dato: '2026-12-28', omrade: 'library', tittel: 'Bedre søk og sortering i Bibliotek', tekst: 'Nordiske filmer står med originaltittelen, du kan søke på originaltitler, og søk med flere ord gir færre feiltreff. Sorteringen du velger, huskes til neste gang.' },
	{ punkt: 465, dato: '2026-12-28', omrade: 'library', tittel: 'Flere treff når du skanner strekkoder', tekst: 'Skanneren finner nå også norske filmer (Biblioteksentralen og «Norske filmer på disk») og mange flere label-utgaver.' },
	{ punkt: 462, dato: '2026-12-28', omrade: 'library', tittel: '«Knytt til min film» og «Legg i mitt bibliotek»', tekst: 'Har en annen den samme utgaven med alle opplysningene, kan du knytte den til din film. I et box set hos en annen kan du legge filmene i ditt bibliotek.' },
];
const NYTT_NOKKEL = 'filmtip_nytt_sett';
// Hentes før appen starter, så nøklene appen selv lager ved første start ikke teller
const NYTT_BRUKT_FOR = (() => {
	try {
		return Object.keys(localStorage).some((k) => /^filmtips?_/.test(k) && k !== NYTT_NOKKEL);
	} catch {
		return false;
	}
})();
const NYTT_FORSTE_DAGER = 14; // første gang (ingen nøkkel): bare det som er nyere enn dette
const NYTT_MAKS = 8; // høyst så mange i meldingen etter en ny versjon; profilmenyen viser alle

const nyttForMeg = () => NYTT.filter((n) => (!n.admin || isAdmin) && (!n.omrade || kan(n.omrade)));
const nyttSiste = () => Math.max(0, ...NYTT.map((n) => n.punkt));

// Kalles etter innlogging (start() i innlogging.js). Viser meldingen bare hvis noe er nytt siden sist.
function visNytt() {
	let sett;
	try {
		sett = localStorage.getItem(NYTT_NOKKEL);
	} catch {
		return;
	}
	let nye;
	if (sett === null) {
		if (!NYTT_BRUKT_FOR) return huskNytt();
		const grense = new Date(Date.now() - NYTT_FORSTE_DAGER * 864e5).toISOString().slice(0, 10);
		nye = nyttForMeg().filter((n) => n.dato >= grense);
	} else nye = nyttForMeg().filter((n) => n.punkt > Number(sett));
	if (!nye.length) return huskNytt();
	apneNytt(nye, 'Nytt siden sist');
}

function huskNytt() {
	try {
		localStorage.setItem(NYTT_NOKKEL, String(nyttSiste()));
	} catch {}
}

function apneNytt(liste, overskrift, maks = NYTT_MAKS) {
	const vist = liste.slice(0, maks);
	$('#nytt-tittel').textContent = overskrift;
	$('#nytt-liste').innerHTML = vist.map((n) => `<li><b>${esc(n.tittel)}</b><p class="text-slate-400">${esc(n.tekst)}</p></li>`).join('');
	$('#nytt-flere').classList.toggle('hidden', liste.length <= vist.length);
	$('#nytt-modal').classList.remove('hidden');
	$('#nytt-ok').focus();
}

function lukkNytt() {
	$('#nytt-modal').classList.add('hidden');
	huskNytt();
}

$('#nytt-ok').addEventListener('click', lukkNytt);
$('#nytt-modal').addEventListener('click', (e) => e.target === e.currentTarget && lukkNytt());
document.addEventListener('keydown', (e) => e.key === 'Escape' && !$('#nytt-modal').classList.contains('hidden') && lukkNytt());
// Profilmenyen: se nyhetene igjen når som helst
$('#profile-nytt').addEventListener('click', () => {
	$('#profile-menu').open = false;
	apneNytt(nyttForMeg(), 'Nytt i Filmtip', Infinity);
});
