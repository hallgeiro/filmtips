// Nattjobbene (Cron Triggers i wrangler.jsonc), samlet her fra src/index.ts (punkt 508). Hver del skriver en linje i
// nattrapporten (src/felles/nattrapport.ts), som Admin viser under «Nattrapport».
//   17 2 * * *    sikkerhetskopi, så butikktekster (punkt 433) og opprydding i utgavene (punkt 434)
//   41 4 * * *    IMDb-id-er og -karakterer (punkt 295)
//   53 0-5 * * *  strømmekatalogene hver time (punkt 393), så originaltitler fra TMDB
//   29 6 * * *    varsler om nytt (punkt 421), så vakten for sikkerhetskopiene (punkt 504)
import { IMDB_CRON, nightlyImdb } from './imdb'
import { kopiVakt } from './kopivakt'
import { loggJobb, ryddRapport } from './nattrapport'
import { nattOpprydding } from './opprydding'
import { fyllOriginaltitler } from './originaltitler'
import { fyllFilmInfo } from './filminfo'
import { NIGHT_PAGES_PER_RUN, nightlyStream, STREAM_CRON } from './strom-henting'
import type { Bindings } from './typer'
import { KILDER, nattligeVarsler, sperrede, VARSEL_CRON } from './varsler'
import { KATALOGER } from './labelkatalog'
import { nightlyBackup } from '../ruter/sikkerhetskopi'
import { nattButikk } from '../ruter/utgaver'

const tall = (n: unknown) => (typeof n === 'number' ? n.toLocaleString('nb-NO') : '0')

export async function nattjobb(cron: string, env: Bindings) {
	if (cron === IMDB_CRON) {
		await loggJobb(env, 'imdb', () => nightlyImdb(env), (r) => `${tall(r.ider)} nye IMDb-id-er (${tall(r.igjen)} igjen), ${tall(r.strom)} for Stream, ${tall(r.karakterer)} karakterer lest`)
		return
	}
	if (cron === STREAM_CRON) {
		const s = await loggJobb(env, 'strom', () => nightlyStream(env), (r) => `${tall(r.pages)} sider hentet, ${tall(r.finished)} kataloger ferdige`)
		console.log('Stream-natt', s.verdi)
		// Originaltitler fra TMDB (2026-12-28): opptil 400 per timekjøring, innenfor 1000 deloppslag sammen med strømmesidene og filminfo (40)
		const sider = s.verdi?.pages ?? NIGHT_PAGES_PER_RUN
		await loggJobb(env, 'originaltitler', () => fyllOriginaltitler(env, Math.min(400, Math.max(0, 860 - sider))), (r) => ({
			tekst: `${tall(r.titles)} titler${r.failed ? `, ${tall(r.failed)} uten svar fra TMDB` : ''}`,
		}))
		// Språk, land og TMDB-snitt for filmer i biblioteket som mangler det (punkt 565), 40 per timekjøring
		await loggJobb(env, 'filminfo', () => fyllFilmInfo(env, 40), (r) => `${tall(r.filmer)} filmer${r.failed ? `, ${tall(r.failed)} uten svar fra TMDB` : ''}`)
		return
	}
	if (cron === VARSEL_CRON) {
		await loggJobb(env, 'varsler', () => nattligeVarsler(env), (r) =>
			[
				`Personer: ${tall(r.personer.personer)} sjekket, ${tall(r.personer.varsler)} varsler`,
				'serier' in r.sesonger ? `Serier: ${tall(r.sesonger.serier)} sjekket, ${tall(r.sesonger.varsler)} varsler` : '',
				`Push: ${tall(r.push)}`,
				// Butikker som sperrer automatiske oppslag (punkt 604): vises, men gir ikke rød linje
				(() => {
					const s = [...new Set([...sperrede(r.utgaver, KILDER), ...sperrede(r.katalog, KATALOGER)])]
					return s.length ? `Sperret oss: ${s.join(', ')}` : ''
				})(),
			].filter(Boolean).join(' · '),
		)
		// Vakt for sikkerhetskopiene (2026-12-28): varsel til eieren når en kopi mangler eller har feilet. Rød linje når noe er galt.
		await loggJobb(env, 'kopivakt', () => kopiVakt(env), (r) =>
			r.problemer.length ? { ok: false, tekst: r.problemer.join(' ') + (r.varslet ? ' (varsel sendt)' : '') } : 'Begge kopiene er i orden (skyen og Droplet-en)',
		)
		return
	}
	// 17 2 * * *
	await loggJobb(env, 'sikkerhetskopi', () => nightlyBackup(env), (r) =>
		r ? `${r.key.replace('natt/', '')}: ${tall(r.kb)} kB, ${tall(r.bilder)} nye bilder kopiert` : { ok: false, tekst: 'R2 er ikke koblet til' },
	)
	// Tekst og bilder fra butikkene for nye utgaver med butikklenke (punkt 433)
	await loggJobb(env, 'butikk', () => nattButikk(env), (r) => `${tall(r.editions)} utgaver hentet, ${tall(r.utfylt)} fylt ut, ${tall(r.speilet)} kopiert fra et annet bibliotek`)
	// Opprydding i utgavene (punkt 434): tomme rader og fire gamle CLZ-box set
	await loggJobb(env, 'opprydding', () => nattOpprydding(env), (r) => `${tall(r.boxset)} box set gjort om, ${tall(r.tomme)} tomme utgaver fjernet`)
	await ryddRapport(env).catch((e) => console.error('Nattrapport, rydding', e))
}
