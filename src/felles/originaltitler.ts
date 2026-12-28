import { NORDIC, tmdb } from './tmdb'
import type { Bindings, Ctx } from './typer'

// Originaltittel fra TMDB på filmene i biblioteket (eieren 2026-12-28: «Ja» til å fylle inn originaltittel på alle filmene,
// så «La elva» finner «Let the River Flow»). Søket i Bibliotek ser i original_title og søkenøkkelen (triggeren i D1 nullstiller
// search_key når original_title endres, og fillSearchKeys lager den på nytt). Nordiske filmer (punkt 163) får også
// originaltittelen som vist tittel (tmdb_title), men ikke rader eieren har rettet for hånd (manual = 1). Andre filmer
// beholder tittelen de har. Kjøres i nattjobbene, `max` titler om gangen; '' betyr at TMDB ikke har filmen (ikke prøv igjen).
// Rader uten TMDB-id og rader som har originaltittel fra CLZ, røres ikke.
export async function fyllOriginaltitler(env: Bindings, max = 400): Promise<{ titles: number; failed: number }> {
	if (max <= 0) return { titles: 0, failed: 0 }
	const c = { env } as unknown as Ctx
	const { results } = await env.DB.prepare(
		`SELECT DISTINCT media_type, tmdb_id FROM library WHERE original_title IS NULL AND tmdb_id > 0 AND media_type IN ('movie', 'tv') LIMIT ?`,
	)
		.bind(max)
		.all<{ media_type: 'movie' | 'tv'; tmdb_id: number }>()
	let failed = 0
	const stmts: D1PreparedStatement[] = []
	for (let i = 0; i < results.length; i += 20) {
		await Promise.all(
			results.slice(i, i + 20).map(async (r) => {
				let orig = ''
				let nordic = false
				try {
					const d = await tmdb(c, `/${r.media_type}/${r.tmdb_id}`, { language: 'en-US' }, 86400)
					orig = String((r.media_type === 'tv' ? d.original_name : d.original_title) ?? '').trim().slice(0, 200)
					nordic = NORDIC.has(String(d.original_language ?? ''))
				} catch (e) {
					if (!String(e).includes('TMDB 404')) return void failed++ // prøves igjen neste natt
				}
				stmts.push(
					env.DB.prepare(
						`UPDATE library SET original_title = ?, tmdb_title = CASE WHEN ? = 1 AND ? <> '' AND manual = 0 THEN ? ELSE tmdb_title END
						 WHERE media_type = ? AND tmdb_id = ? AND original_title IS NULL`,
					).bind(orig, nordic ? 1 : 0, orig, orig, r.media_type, r.tmdb_id),
				)
			}),
		)
	}
	for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100))
	return { titles: stmts.length, failed }
}
