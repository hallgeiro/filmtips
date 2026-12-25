# Bruksanvisning for Filmtip

Bruksanvisningen ligger i appen som egen side: **[public/hjelp.html](../public/hjelp.html)**, live på
<https://filmtip.fun/hjelp.html> (punkt 273, valgt av eieren 2026-12-15). Den lenkes fra innloggingen
(«Hjelp: slik bruker du Filmtip»), fra «Hjelp» i profilmenyen, fra **?** ved den store sidetittelen på hver fane (åpner riktig del), og fra «Ny her?» som vises til den lukkes (punkt 425).

`public/hjelp.html` er hovedversjonen. Rett teksten der når funksjoner endres. Siden bruker fargevariablene i
`public/lys.css` og følger lyst/mørkt utseende.


**Oppbygging (punkt 425):** søkefelt, ruter med temaene, og ett kort per tema med ingress, nummererte steg og et skjermbilde med de samme tallene tegnet inn. Detaljene står under «Mer om …». Skjermbildene i `public/hjelp/` lages med `node scripts/hjelpebilder/bilder.mjs` (oppdiktede filmer og brukere, se ARBEIDSLOGG punkt 425). Endres noe som synes på et bilde, ta bildet på nytt.

Sist oppdatert 2026-12-25 (punkt 432): like labels står som én label i Bibliotek. Før det 2026-12-23 (punkt 427): «Skann strekkode» under Bibliotek (ny leser, treff i andres bibliotek, format fra produktnavnet). Før det 2026-12-23 (punkt 426): nytt kort «Utgaver fra labels» med skjermbilde. Før det 2026-12-23 (punkt 425): ny utgave med 14 skjermbilder. Før det 2026-12-23 (punkt 423): «Fra label» under Utgaver (utgivelser fra Criterion og de andre labelene). Før det 2026-12-23 (punkt 422): nytt underavsnitt «Varsler på telefonen» under «Varsler om nytt» (slå på, Hjem-skjerm på iPhone, valg per type, prøvevarsel). Før det 2026-12-23 (punkt 420 og 421): utlån («Lån ut» i filmvinduet, merket og listen «Utlånt» i Bibliotek, under «Bibliotek» i hjelp.html) og nytt avsnitt «Varsler om nytt» (bjellen, nye utgaver og «Følg» på personsidene). Før det 2026-12-22 (punkt 404–410): «Nattkopien mangler» i admin-linjen, og appen lagres på enheten (avsnittet «Dårlig dekning eller uten nett»). Før det 2026-12-17 (punkt 393–398): Stream fornyes om natten, filmvinduet med medvirkende under plakaten og like knapper, svarte formatmerker (IMDb gult) og lukket Utgaver-linje med forsider (hjelp.html i PR #368). Før det 2026-12-15 kveld (punkt 377–390): utgaver og box set, «Utgave fra butikklenke», «Hent fra lenke» (også blu-ray.com og Orbit DVD), «Hent fra butikkene», ekstramateriale med «mer», Kilde-nedtrekk og årsspenn for box set. Alt står i hjelp.html under «Utgaver».
