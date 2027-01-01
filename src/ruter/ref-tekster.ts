// Tekster om stedene i Referanselister (punkt 598, eieren 2027-01-01: «mulighet til å legge en liten tekst om hvert
// Nettsted, Magasin og lignende inn for å gi kontekst til listene»). Nøkkelen er kategorien eller nivået slik Lister viser
// det (f.eks. «Nettsteder» eller «DVDBeaver»). Alle kan lese, bare admin kan skrive (tabellen ref_tekster, D1-endring 16).
import { Hono } from 'hono'
import { getIdentity, isAdmin } from '../felles/tilgang'
import type { Bindings } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

app.get('/api/ref-tekster', async (c) => {
	const { results } = await c.env.DB.prepare('SELECT kategori, tekst FROM ref_tekster').all<{ kategori: string; tekst: string }>()
	return c.json({ tekster: Object.fromEntries(results.map((r) => [r.kategori, r.tekst])) })
})

// Lagre eller fjerne (tom tekst) teksten for én kategori
app.put('/api/ref-tekster', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	const body = await c.req.json<{ kategori?: unknown; tekst?: unknown }>().catch(() => ({}) as { kategori?: unknown; tekst?: unknown })
	const kategori = String(body.kategori ?? '').trim().slice(0, 200)
	if (!kategori) return c.json({ error: 'Mangler kategori' }, 400)
	const tekst = String(body.tekst ?? '').trim().slice(0, 3000)
	if (!tekst) {
		await c.env.DB.prepare('DELETE FROM ref_tekster WHERE kategori = ?').bind(kategori).run()
		return c.json({ ok: true })
	}
	await c.env.DB.prepare(
		`INSERT INTO ref_tekster (kategori, tekst, endret_av, endret_at) VALUES (?, ?, ?, datetime('now'))
		 ON CONFLICT (kategori) DO UPDATE SET tekst = excluded.tekst, endret_av = excluded.endret_av, endret_at = excluded.endret_at`,
	)
		.bind(kategori, tekst, await getIdentity(c))
		.run()
	return c.json({ ok: true })
})

export default app
