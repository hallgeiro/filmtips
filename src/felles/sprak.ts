// Originalspråk fra TMDB (ISO 639-1). TMDB bruker «cn» for kantonesisk og «zh» for mandarin, men blander dem,
// så Filmtip viser dem som ett språk, «Kantonesisk og Mandarin», under koden «zh».
export const sprakKode = (code: string) => (code === 'cn' ? 'zh' : code)
// SQL-uttrykk som gir samme kode som sprakKode for en kolonne
export const SPRAK_SQL = (col: string) => `(CASE WHEN ${col} = 'cn' THEN 'zh' ELSE ${col} END)`
