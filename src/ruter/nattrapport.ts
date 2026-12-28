// Nattrapporten i Admin (punkt 508): hva nattjobbene gjorde de siste 14 dagene, se src/felles/nattrapport.ts
import { Hono } from 'hono'
import { lesRapport, RAPPORT_DAGER } from '../felles/nattrapport'
import { isAdmin } from '../felles/tilgang'
import type { Bindings } from '../felles/typer'

const app = new Hono<{ Bindings: Bindings }>()

app.get('/api/admin/nattrapport', async (c) => {
	if (!(await isAdmin(c))) return c.json({ error: 'Krever admin' }, 403)
	if (!c.env.BACKUP) return c.json({ dager: RAPPORT_DAGER, linjer: [], error: 'R2 er ikke koblet til' })
	return c.json({ dager: RAPPORT_DAGER, linjer: await lesRapport(c.env) })
})

export default app
