import type { Bindings } from '../felles/typer'
import { Hono } from 'hono'
import { getIdentity, isAdmin } from '../felles/tilgang'

const app = new Hono<{ Bindings: Bindings }>()

// Chat mellom brukerne (punkt 187): WebSocket til det felles chatrommet (Durable Object `ChatRoom` i src/chat.ts).
// Krever et navn bekreftet med PIN; admin uten navn kan ikke skrive (meldingene må ha en avsender).
app.get('/api/chat', async (c) => {
	const user = await getIdentity(c)
	if (!user) return c.json({ error: 'Velg navnet ditt øverst for å bruke chatten' }, 403)
	if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') return c.json({ error: 'Forventer WebSocket' }, 426)
	const headers = new Headers(c.req.raw.headers)
	headers.set('x-chat-user', user)
	headers.set('x-chat-admin', (await isAdmin(c)) ? '1' : '0')
	const stub = c.env.CHAT.get(c.env.CHAT.idFromName('felles'))
	const res = await stub.fetch(new Request(c.req.raw.url, { headers }))
	// Nytt svar, så sikkerhetshodene over kan settes (svar fra stub.fetch har låste headere)
	return new Response(res.body, { status: res.status, webSocket: res.webSocket })
})


export default app
