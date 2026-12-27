// Labels som tagger (punkt 441, eieren 2026-12-27: «Alle Labels må legges inn under tags også»).
// Labelen på en film (library.distributor), på utgavene (library_editions.label) og på box set filmen er med i
// (edition_films) regnes som tagger. De lagres ikke i film_tags, men leses fra labelfeltene hver gang, så taggen
// følger labelen når den endres eller fjernes. Flere utgivere («A / B») blir to tagger. Som andre tagger gjelder de for
// filmen (TMDB-id) i alle bibliotekene. Filmer uten TMDB-treff kan ikke ha tagger.

const del1 = (col: string) => `trim(CASE WHEN instr(${col}, ' / ') > 0 THEN substr(${col}, 1, instr(${col}, ' / ') - 1) ELSE ${col} END)`
const del2 = (col: string) => `trim(substr(${col}, instr(${col}, ' / ') + 3))`
const harLabel = (col: string) => `trim(coalesce(${col}, '')) <> ''`
const harTo = (col: string) => `instr(${col}, ' / ') > 0`

/**
 * Labeltaggene som rader (media_type, tmdb_id, tag). `hvor(l)` er et ekstra vilkår på bibliotekraden med alias tl
 * (f.eks. én film), så hver del kan bruke indeksene. D1 godtar høyst fem ledd i en UNION, så labelene hentes i tre ledd
 * (filmen, utgavene, box set) og deles i «A / B» med json_each('[1,2]') i stedet for et ledd per del.
 */
export function labelTagger(hvor: (l: string) => string = () => '1', kolonner = 'k.media_type, k.tmdb_id, '): string {
	const kilder = [
		`SELECT tl.media_type, tl.tmdb_id, tl.distributor AS lab FROM library tl WHERE tl.tmdb_id > 0 AND ${harLabel('tl.distributor')} AND ${hvor('tl')}`,
		`SELECT tl.media_type, tl.tmdb_id, te.label FROM library_editions te JOIN library tl ON tl.id = te.library_id WHERE tl.tmdb_id > 0 AND ${harLabel('te.label')} AND ${hvor('tl')}`,
		`SELECT tl.media_type, tl.tmdb_id, te.label FROM edition_films tf JOIN library_editions te ON te.id = tf.edition_id JOIN library tl ON tl.id = tf.library_id
		 WHERE tl.tmdb_id > 0 AND ${harLabel('te.label')} AND ${hvor('tl')}`,
	].join('\n		 UNION ')
	return `SELECT DISTINCT ${kolonner}CASE WHEN d.value = 1 THEN ${del1('k.lab')} ELSE ${del2('k.lab')} END AS tag
		 FROM (${kilder}) k JOIN json_each('[1,2]') d ON d.value = 1 OR ${harTo('k.lab')}`
}

/** Alle taggene i appen som en tabell (media_type, tmdb_id, tag): film_tags og labelene. Til `FROM ${ALLE_TAGGER} t`. */
export const ALLE_TAGGER = `(SELECT media_type, tmdb_id, tag FROM film_tags UNION ${labelTagger()})`

/**
 * Taggene til én film som en spørring med én kolonne `tag`. mt og id er SQL-uttrykk (kolonner fra den ytre spørringen
 * eller tall og tekst som er sjekket; ikke ?, siden de brukes flere ganger). Vilkåret står i hver del, så SQLite slår opp på indeksene i stedet for å lese alle labelene.
 */
export const taggerFor = (mt: string, id: string) =>
	`SELECT tag FROM film_tags WHERE media_type = ${mt} AND tmdb_id = ${id}
		 UNION ${labelTagger((l) => `${l}.media_type = ${mt} AND ${l}.tmdb_id = ${id}`, '')}`

/** «A|B» med alle taggene til filmen (kolonneuttrykk). */
export const taggerKolonne = (mt: string, id: string) => `(SELECT group_concat(tag, '|') FROM (${taggerFor(mt, id)}))`

/** Vilkår: filmen har taggen i ? (én parameter). */
export const harTagg = (mt: string, id: string) => `EXISTS (SELECT 1 FROM (${taggerFor(mt, id)}) WHERE tag = ?)`
