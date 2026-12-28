// Titler sorteres på ordet etter en ledende «The» (eieren 2026-12-28: «Sortering av filmer i alle type lister/visninger bør
// sorteres på ordet som kommer etter The»), så «The Godfather» står under G. Tittelen vises fortsatt med «The».
// Samme regel i klienten: sortTitle i public/js/felles.js.

// SQL-uttrykket å sortere på for en tittelkolonne eller et uttrykk (bruk med COLLATE NOCASE)
export const sortTitleSql = (expr: string) => `substr(${expr}, CASE WHEN ${expr} LIKE 'the %' THEN 5 ELSE 1 END)`

// Samme for titler som sorteres i Workeren
export const sortTitle = (t: unknown) => String(t ?? '').trim().replace(/^the\s+/i, '')
export const byTitle = (a: unknown, b: unknown) => sortTitle(a).localeCompare(sortTitle(b), 'nb')
