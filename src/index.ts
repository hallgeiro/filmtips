// Filmtips: Cloudflare Worker (Hono) med D1. Denne filen setter bare sammen appen; selve koden ligger i
// src/felles/ (hjelpere som brukes av flere deler) og src/ruter/ (API-rutene, én fil per tema). Se «Hvor ligger
// koden» i ARBEIDSLOGG.md. Oppdelt fra én stor fil i punkt 207, uten å endre oppførsel.
//
// REKKEFØLGEN UNDER BETYR NOE. Hono kjører mellomvare og ruter i den rekkefølgen de legges inn, og en mellomvare
// gjelder bare rutene som kommer etter den. Derfor:
// - ruter/apne (innlogging, versjon) kommer før kravet om innlogging (kreverInnlogging)
// - chat, innlogging og statistikk kommer før engelske titler (engelskeTitler), som før oppdelingen
// - resten kommer i samme rekkefølge som i den gamle filen
import { kopiVakt } from './felles/kopivakt'
import { Hono } from 'hono'
import { ChatRoom } from './chat'
import { kreverInnlogging, lastBrukere } from './felles/tilgang'
import { omradeSperre, utenBibliotek } from './felles/omrader'
import { engelskeTitler } from './felles/titler'
import type { Bindings } from './felles/typer'
import { skjemaKlart } from './felles/skjema'
import apne from './ruter/apne'
import chat from './ruter/chat'
import innlogging from './ruter/innlogging'
import statistikk from './ruter/statistikk'
import sok from './ruter/sok'
import strom from './ruter/strom'
import anbefalinger from './ruter/anbefalinger'
import sett from './ruter/sett'
import kommentarer from './ruter/kommentarer'
import lister from './ruter/lister'
import importRuter from './ruter/import'
import vilse from './ruter/vilse'
import filmkveld from './ruter/filmkveld'
import bibliotek from './ruter/bibliotek'
import boxsetForslag from './ruter/boxset-forslag'
import adminBibliotek from './ruter/admin-bibliotek'
import leggTil from './ruter/legg-til'
import sikkerhetskopi, { nightlyBackup } from './ruter/sikkerhetskopi'
import sjangre from './ruter/sjangre'
import tagger from './ruter/tagger'
import imdb from './ruter/imdb'
import utgaver, { nattButikk } from './ruter/utgaver'
import { nattOpprydding } from './felles/opprydding'
import { fyllOriginaltitler } from './felles/originaltitler'
import kjopeonsker from './ruter/kjopeonsker'
import utlan from './ruter/utlan'
import feil from './ruter/feil'
import tingAProve from './ruter/ting-a-prove'
import varsler from './ruter/varsler'
import push from './ruter/push'
import { IMDB_CRON, nightlyImdb } from './felles/imdb'
import { NIGHT_PAGES_PER_RUN, nightlyStream, STREAM_CRON } from './felles/strom-henting'
import { nattligeVarsler, VARSEL_CRON } from './felles/varsler'

export { ChatRoom }

const app = new Hono<{ Bindings: Bindings }>()

// Sikkerhetshoder på alle API-svar (punkt 161). Sidene og filene i public/ får sine fra public/_headers.
app.use('/api/*', async (c, next) => {
	await next()
	c.res.headers.set('X-Content-Type-Options', 'nosniff')
	c.res.headers.set('X-Frame-Options', 'DENY')
	c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
	c.res.headers.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; frame-ancestors 'none'")
})

// Databasen oppgraderes før første forespørsel leser den (punkt 403)
app.use('/api/*', async (c, next) => {
	await skjemaKlart(c.env.DB)
	await next()
})

// Brukere lagt til i appen (punkt 268) leses før alle ruter, også innloggingen
app.use('/api/*', lastBrukere)

// Åpne ruter: logg ut, innlogging med PIN, navn med PIN og versjon
app.route('/', apne)

// Alt under her krever innlogging (se kreverInnlogging i felles/tilgang.ts)
app.use('/api/*', kreverInnlogging)

// Tilgang per bruker (punkt 263): deler admin har slått av for brukeren gir 403, og uten Bibliotek fjernes bibliotekmerkene
// fra svarene. Se felles/omrader.ts.
app.use('/api/*', omradeSperre)
app.use('/api/*', utenBibliotek)

app.route('/', chat)
app.route('/', innlogging)
app.route('/', statistikk)

// Alle lagrede filmtitler vises med engelsk tittel (se engelskeTitler i felles/titler.ts). Gjelder rutene under.
app.use('/api/*', engelskeTitler)

app.route('/', sok)
app.route('/', strom)
app.route('/', anbefalinger)
app.route('/', sett)
app.route('/', kommentarer)
app.route('/', lister)
app.route('/', importRuter)
app.route('/', vilse)
app.route('/', filmkveld)
app.route('/', boxsetForslag) // før bibliotek, så «boxset-forslag» ikke tas for en id
app.route('/', bibliotek)
app.route('/', adminBibliotek)
app.route('/', leggTil)
app.route('/', sikkerhetskopi)
app.route('/', sjangre)
app.route('/', tagger)
app.route('/', imdb)
app.route('/', utgaver)
app.route('/', kjopeonsker)
app.route('/', varsler)
app.route('/', push)
app.route('/', utlan)
app.route('/', feil)
app.route('/', tingAProve)

app.notFound((c) => (c.req.path.startsWith('/api/') ? c.json({ error: 'Ikke funnet' }, 404) : c.env.ASSETS.fetch(c.req.raw)))

export default {
	fetch: app.fetch,
	// Fire nattjobber (wrangler.jsonc): sikkerhetskopi 17 2 * * *, IMDb-karakterer 41 4 * * * (punkt 295),
	// strømmekatalogene hver time 53 0-5 * * * (punkt 393) og varsler om nytt 29 6 * * * (punkt 421). Etter sikkerhetskopien
	// hentes opplysninger fra butikkene for nye utgaver (punkt 433).
	scheduled: (event: ScheduledEvent, env: Bindings, ctx: ExecutionContext) =>
		ctx.waitUntil(
			skjemaKlart(env.DB).then(() =>
				event.cron === IMDB_CRON
					? nightlyImdb(env)
					: event.cron === STREAM_CRON
						? nightlyStream(env)
								.then(
									(r) => (console.log('Stream-natt', r), r.pages),
									(e) => (console.error('Stream-natt', e), NIGHT_PAGES_PER_RUN),
								)
								// Originaltitler fra TMDB (2026-12-28): opptil 400 per timekjøring, innenfor 1000 deloppslag sammen med strømmesidene
								.then((pages) => fyllOriginaltitler(env, Math.min(400, Math.max(0, 900 - pages))))
								.then((r) => console.log('Originaltitler', r), (e) => console.error('Originaltitler', e))
						: event.cron === VARSEL_CRON
							? nattligeVarsler(env)
									.catch((e) => console.error('Varsler', e))
									// Vakt for sikkerhetskopiene (2026-12-28): varsel til eieren når en kopi mangler eller har feilet
									.then(() => kopiVakt(env))
									.then((r) => console.log('Kopivakt', JSON.stringify(r)), (e) => console.error('Kopivakt', e))
							: nightlyBackup(env).finally(() =>
									// Tekst og bilder fra butikkene for nye utgaver med butikklenke (punkt 433)
									nattButikk(env)
										.then((r) => console.log('Butikk-natt', r), (e) => console.error('Butikk-natt', e))
										// Opprydding i utgavene (punkt 434): tomme rader og fire gamle CLZ-box set
										.then(() => nattOpprydding(env))
										.then((r) => console.log('Opprydding', r), (e) => console.error('Opprydding', e)),
								),
			),
		),
}
