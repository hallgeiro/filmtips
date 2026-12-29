// Plakater for filmer uten plakat (punkt 583, eieren 2026-12-29: «Hvordan kan jeg legge inn plakaten på denne filmen fra
// filfestivalliste manuelt?», og «Ja, og opplasting i appen» på kortet).
//
// 1. «Hent manglende plakater» (admin, i Lister): slår opp filmer i listene som har TMDB-id men ingen plakat, og fyller
//    inn plakaten fra TMDB. Rører bare tomme felt (poster_path IS NULL). Tar en bunke per kall; klienten kaller igjen
//    med `etter` til `igjen` er 0.
// 2. «Last opp plakat» (admin, i filmvinduet): bildet lagres i R2 (bøtta IMAGES, «plakater/<type>/<id>/<tid>.<ext>»),
//    og poster_path settes til «/api/plakat/<type>/<id>/<tid>.<ext>» der filmen står uten plakat (lister, karakterer,
//    sett, vil se, kjøpeønsker). En plakat fra TMDB overskrives aldri. Ingen ny tabell i D1.
import { Hono } from 'hono'
import { tmdbDetails } from '../felles/bibliotek'
import { isAdmin } from '../felles/tilgang'
import type { Bindings, Ctx } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

// Tabellene med tmdb_id, media_type og poster_path som en opplastet plakat fylles inn i
export const PLAKAT_TABELLER = ['film_list_items', 'ratings', 'seen_films', 'watchlist', 'buy_wishes'] as const
const BUNKE = 25
const SAMTIDIG = 5 // TMDB tåler ikke 25 oppslag samtidig (punkt 585: 902 av 1 158 feilet første gang)
const TYPER: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const MAKS = 3_000_000
const NAVN = /^\d{10,16}\.(jpg|png|webp)$/
const prefiks = (mt: string, id: number) => `plakater/${mt}/${id}/`
export const plakatSti = (mt: string, id: number, navn: string) => `/api/plakat/${mt}/${id}/${navn}`

function film(c: Ctx): { mt: 'movie' | 'tv'; id: number } | null {
	const mt = c.req.param('mt')
	const id = Number(c.req.param('id'))
	if ((mt !== 'movie' && mt !== 'tv') || !Number.isInteger(id) || id === 0) return null
	return { mt, id }
}

// Fyll inn en plakatsti der filmen mangler plakat, eller har en eldre opplastet plakat
const fyllInn = (c: Ctx, mt: string, id: number, sti: string | null) =>
	c.env.DB.batch(
		PLAKAT_TABELLER.map((t) =>
			c.env.DB.prepare(`UPDATE ${t} SET poster_path = ? WHERE tmdb_id = ? AND media_type = ? AND (poster_path IS NULL OR poster_path LIKE '/api/plakat/%')`).bind(sti, id, mt),
		),
	)

// 1. Hent manglende plakater fra TMDB. Body: { etter?: tmdb_id } (filmene gås gjennom i stigende tmdb_id).
app.post('/api/admin/plakater/hent', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const b = await c.req.json<{ etter?: unknown }>().catch(() => ({} as { etter?: unknown }))
	const etter = Number.isInteger(Number(b.etter)) ? Number(b.etter) : 0
	const { results } = await c.env.DB.prepare(
		`SELECT DISTINCT tmdb_id, media_type FROM film_list_items WHERE poster_path IS NULL AND tmdb_id > ? ORDER BY tmdb_id LIMIT ?`,
	)
		.bind(etter, BUNKE)
		.all<{ tmdb_id: number; media_type: string }>()
	let fylt = 0
	const uten: string[] = [] // TMDB svarte, men har ingen plakat
	const feilet: string[] = [] // TMDB svarte ikke (feil eller for mange forespørsler), også etter nytt forsøk
	const slåOpp = async (mt: 'movie' | 'tv', id: number) => {
		try {
			return await tmdbDetails(c, mt, id)
		} catch {
			await new Promise((r) => setTimeout(r, 1000))
			return tmdbDetails(c, mt, id)
		}
	}
	for (let i = 0; i < results.length; i += SAMTIDIG) {
		await Promise.all(
			results.slice(i, i + SAMTIDIG).map(async (r) => {
				const mt = r.media_type === 'tv' ? 'tv' : 'movie'
				const d = await slåOpp(mt, r.tmdb_id).catch(() => undefined)
				if (d === undefined) return void feilet.push(`${mt}/${r.tmdb_id}`)
				if (!d.poster_path) return void uten.push(`${mt}/${r.tmdb_id}`)
				await c.env.DB.prepare(`UPDATE film_list_items SET poster_path = ? WHERE tmdb_id = ? AND media_type = ? AND poster_path IS NULL`)
					.bind(d.poster_path, r.tmdb_id, r.media_type)
					.run()
				fylt++
			}),
		)
	}
	const siste = results.length ? Math.max(...results.map((r) => r.tmdb_id)) : etter
	const igjen = await c.env.DB.prepare(`SELECT COUNT(DISTINCT tmdb_id) n FROM film_list_items WHERE poster_path IS NULL AND tmdb_id > ?`)
		.bind(siste)
		.first<{ n: number }>()
	return c.json({ sjekket: results.length, fylt, uten, feilet, etter: siste, igjen: igjen?.n ?? 0 })
})

// 2. Last opp plakat: rå bildedata i kroppen (JPEG, PNG eller WebP). Erstatter en tidligere opplastet plakat.
app.post('/api/admin/plakat/:mt/:id', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	if (!c.env.IMAGES) return c.json({ error: 'Bildelagring er ikke satt opp' }, 500)
	const f = film(c)
	if (!f) return c.json({ error: 'Ugyldig film' }, 400)
	const type = (c.req.header('content-type') ?? '').split(';')[0].trim()
	const ext = TYPER[type]
	if (!ext) return c.json({ error: 'Bruk JPEG, PNG eller WebP' }, 400)
	const buf = await c.req.arrayBuffer()
	if (!buf.byteLength) return c.json({ error: 'Tomt bilde' }, 400)
	if (buf.byteLength > MAKS) return c.json({ error: 'Bildet er for stort (maks 3 MB)' }, 400)
	const gamle = (await c.env.IMAGES.list({ prefix: prefiks(f.mt, f.id) })).objects.map((o) => o.key)
	const navn = `${Date.now()}.${ext}`
	await c.env.IMAGES.put(prefiks(f.mt, f.id) + navn, buf, { httpMetadata: { contentType: type } })
	const sti = plakatSti(f.mt, f.id, navn)
	await fyllInn(c, f.mt, f.id, sti)
	if (gamle.length) await c.env.IMAGES.delete(gamle).catch(() => {})
	return c.json({ ok: true, poster_path: sti })
})

// Fjern opplastet plakat: feltene blir tomme igjen (eller får plakaten fra TMDB hvis den har kommet dit)
app.delete('/api/admin/plakat/:mt/:id', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const f = film(c)
	if (!f) return c.json({ error: 'Ugyldig film' }, 400)
	const tmdb = f.id > 0 ? ((await tmdbDetails(c, f.mt, f.id).catch(() => null))?.poster_path ?? null) : null
	await fyllInn(c, f.mt, f.id, tmdb)
	if (c.env.IMAGES) {
		const gamle = (await c.env.IMAGES.list({ prefix: prefiks(f.mt, f.id) })).objects.map((o) => o.key)
		if (gamle.length) await c.env.IMAGES.delete(gamle).catch(() => {})
	}
	return c.json({ ok: true, poster_path: tmdb })
})

// Vis en opplastet plakat (alle innloggede). Navnet har tiden i seg og endres aldri, så bildet kan hurtigbufres lenge.
app.get('/api/plakat/:mt/:id/:navn', async (c) => {
	const f = film(c)
	const navn = c.req.param('navn')
	if (!f || !NAVN.test(navn) || !c.env.IMAGES) return c.json({ error: 'Ikke funnet' }, 404)
	const obj = await c.env.IMAGES.get(prefiks(f.mt, f.id) + navn)
	if (!obj) return c.json({ error: 'Ikke funnet' }, 404)
	return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType ?? 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' } })
})

export default app
