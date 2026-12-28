// Titler sorteres på ordet etter en ledende «The», «A» eller «An» (eieren 2026-12-28: «Sortering av filmer i alle type
// lister/visninger bør sorteres på ordet som kommer etter The», og ja til «A» og «An» samme dag), så «The Godfather» står
// under G og «A Clockwork Orange» under C. Tittelen vises fortsatt som den er. Samme regel i klienten: public/js/felles.js.
// Bokstavoverskriftene (titleLetterSql her og titleLetter i public/js/bibliotek.js) må gi samme bokstav.
// Tegn først i tittelen hoppes også over (eieren 2026-12-28: The 'Burbs, "G" Men, 'Round Midnight og & Sons sto først), så de
// havner under B, G, R og S. Tall hoppes ikke over: 2001 og '71 står under «#» som før.

// Tegnene som hoppes over først i tittelen (før og etter «The»/«A»/«An»). Samme liste som PUNKT i public/js/felles.js.
export const PUNKT = ` \t'"&‘’“”«»„()[]{}.,-–—!?¡¿*@…/\\:;~_+=\`^|<>%$#`
const punktSql = (x: string) => `ltrim(${x}, '${PUNKT.replaceAll("'", "''")}')`
const artikkelSql = (x: string) => `substr(${x}, CASE WHEN ${x} LIKE 'the %' THEN 5 WHEN ${x} LIKE 'an %' THEN 4 WHEN ${x} LIKE 'a %' THEN 3 ELSE 1 END)`

// SQL-uttrykket å sortere på for en tittelkolonne eller et uttrykk (bruk med COLLATE NOCASE)
export const sortTitleSql = (expr: string) => punktSql(artikkelSql(punktSql(expr)))

// Samme for titler som sorteres i Workeren
const utenPunkt = (s: string) => {
	let i = 0
	while (i < s.length && PUNKT.includes(s[i])) i++
	return s.slice(i)
}
export const sortTitle = (t: unknown) => utenPunkt(utenPunkt(String(t ?? '')).replace(/^(the|an|a) /i, ''))
export const byTitle = (a: unknown, b: unknown) => sortTitle(a).localeCompare(sortTitle(b), 'nb')

// Bokstavoverskriften for en tittel: A–Z med store bokstaver, Æ, Ø, Å og andre bokstaver utenfor ASCII som de er (de vanligste
// med stor bokstav, SQLite gjør bare A–Z store), og «#» for tall og tegn
const STORE: [string, string][] = [['æ', 'Æ'], ['ø', 'Ø'], ['å', 'Å'], ['é', 'É'], ['è', 'È'], ['ä', 'Ä'], ['ö', 'Ö'], ['ü', 'Ü'], ['ç', 'Ç'], ['ñ', 'Ñ']]
// Anførselstegn, tankestreker o.l. utenfor ASCII hører til «#» («“Bad Taste”»). Samme liste i public/js/bibliotek.js.
export const TEGN = '“”‘’«»„¡¿…–—'
export const titleLetterSql = (expr: string) => {
	const c = `substr(${sortTitleSql(expr)}, 1, 1)`
	return `CASE WHEN lower(${c}) BETWEEN 'a' AND 'z' THEN upper(${c}) WHEN unicode(${c}) > 127 AND instr('${TEGN}', ${c}) = 0 THEN CASE ${c} ${STORE.map(([l, u]) => `WHEN '${l}' THEN '${u}'`).join(' ')} ELSE ${c} END ELSE '#' END`
}
