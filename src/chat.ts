// Chat mellom brukerne (punkt 187). Ett felles rom i et Durable Object (`ChatRoom`, navnet «felles»), med WebSocket.
// Meldingene lagres i objektets egen SQLite-lagring (ikke i D1), så historikken vises når man kommer inn igjen.
// Hibernation-API-et (`ctx.acceptWebSocket`) gjør at objektet sover mellom meldingene og ikke koster noe da.
// Workeren sjekker innloggingen og sender navnet i headeren `x-chat-user` (og `x-chat-admin: 1` for admin), så objektet
// stoler bare på det Workeren har bekreftet.
//
// Meldinger fra appen (JSON):  { type: 'msg', text, film? } · { type: 'typing' } · { type: 'older', before } · { type: 'del', id }
// Meldinger til appen (JSON):  { type: 'hello', me, history, more, online } · { type: 'msg', m } · { type: 'online', users }
//                              { type: 'typing', user } · { type: 'older', list, more } · { type: 'deleted', id } · { type: 'error', error }
import { DurableObject } from 'cloudflare:workers'

export type ChatFilm = { id: number; media_type: 'movie' | 'tv'; title: string; year: string | null; poster_path: string | null }
export type ChatMsg = { id: number; user: string; text: string; film: ChatFilm | null; at: string }
type Row = { id: number; user: string; text: string; film: string | null; at: string }
type Att = { user: string; admin: boolean }

export const CHAT_MAX_LEN = 2000
const PAGE = 60 // meldinger i historikken ved tilkobling og per «Vis eldre»

const toMsg = (r: Row): ChatMsg => ({ id: r.id, user: r.user, text: r.text, film: r.film ? (JSON.parse(r.film) as ChatFilm) : null, at: r.at })

// Bare feltene appen trenger for å vise og åpne filmen; alt annet forkastes
function cleanFilm(f: unknown): ChatFilm | null {
	if (!f || typeof f !== 'object') return null
	const o = f as Record<string, unknown>
	const id = Number(o.id)
	if (!Number.isInteger(id) || id <= 0) return null
	const title = String(o.title ?? '').slice(0, 300).trim()
	if (!title) return null
	const poster = typeof o.poster_path === 'string' && /^\/[\w.-]+$/.test(o.poster_path) ? o.poster_path : null
	const year = o.year == null || o.year === '' ? null : String(o.year).slice(0, 10)
	return { id, media_type: o.media_type === 'tv' ? 'tv' : 'movie', title, year, poster_path: poster }
}

export class ChatRoom extends DurableObject<object> {
	sql: SqlStorage

	constructor(ctx: DurableObjectState, env: object) {
		super(ctx, env)
		this.sql = ctx.storage.sql
		// Appen sender «ping» hvert 30. sekund så forbindelsen holdes åpen; svaret gis uten å vekke objektet
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'))
		this.sql.exec(`CREATE TABLE IF NOT EXISTS messages (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			user TEXT NOT NULL,
			text TEXT NOT NULL,
			film TEXT,
			at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
		)`)
	}

	async fetch(req: Request): Promise<Response> {
		// Alle meldingene til sikkerhetskopien (punkt 371). Objektet kan bare nås fra Workeren, så ingen innlogging trengs her.
		if (new URL(req.url).pathname === '/eksport') {
			const rows = this.sql.exec<Row>(`SELECT * FROM messages ORDER BY id`).toArray()
			return Response.json(rows)
		}
		const user = req.headers.get('x-chat-user')
		if (!user) return new Response('Mangler navn', { status: 403 })
		if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Forventer WebSocket', { status: 426 })
		const pair = new WebSocketPair()
		const [client, server] = [pair[0], pair[1]]
		this.ctx.acceptWebSocket(server, [user])
		server.serializeAttachment({ user, admin: req.headers.get('x-chat-admin') === '1' } satisfies Att)
		const history = this.page()
		server.send(JSON.stringify({ type: 'hello', me: user, history: history.list, more: history.more, online: this.online() }))
		this.broadcast({ type: 'online', users: this.online() }, server)
		return new Response(null, { status: 101, webSocket: client })
	}

	// Meldinger før `before` (eller de nyeste), eldst først
	page(before?: number): { list: ChatMsg[]; more: boolean } {
		const rows = (
			before
				? this.sql.exec<Row>(`SELECT * FROM messages WHERE id < ? ORDER BY id DESC LIMIT ?`, before, PAGE + 1)
				: this.sql.exec<Row>(`SELECT * FROM messages ORDER BY id DESC LIMIT ?`, PAGE + 1)
		).toArray()
		return { list: rows.slice(0, PAGE).reverse().map(toMsg), more: rows.length > PAGE }
	}

	online(): string[] {
		const names = new Set<string>()
		for (const ws of this.ctx.getWebSockets()) {
			const a = ws.deserializeAttachment() as Att | null
			if (a?.user && ws.readyState === WebSocket.OPEN) names.add(a.user)
		}
		return [...names].sort((a, b) => a.localeCompare(b, 'nb'))
	}

	broadcast(data: unknown, except?: WebSocket) {
		const s = JSON.stringify(data)
		for (const ws of this.ctx.getWebSockets()) {
			if (ws === except) continue
			try {
				ws.send(s)
			} catch {}
		}
	}

	async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
		const att = ws.deserializeAttachment() as Att
		let m: any
		try {
			m = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw))
		} catch {
			return
		}
		if (m?.type === 'msg') {
			const text = String(m.text ?? '').trim().slice(0, CHAT_MAX_LEN)
			const film = cleanFilm(m.film)
			if (!text && !film) return
			const row = this.sql
				.exec<Row>(`INSERT INTO messages (user, text, film) VALUES (?, ?, ?) RETURNING *`, att.user, text, film ? JSON.stringify(film) : null)
				.one()
			this.broadcast({ type: 'msg', m: toMsg(row), tmp: typeof m.tmp === 'string' ? m.tmp.slice(0, 40) : undefined })
		} else if (m?.type === 'typing') {
			this.broadcast({ type: 'typing', user: att.user }, ws)
		} else if (m?.type === 'older') {
			const before = Number(m.before)
			if (Number.isInteger(before) && before > 0) ws.send(JSON.stringify({ type: 'older', ...this.page(before) }))
		} else if (m?.type === 'del') {
			// Bare den som skrev meldingen, eller admin, kan slette den
			const id = Number(m.id)
			const row = this.sql.exec<Row>(`SELECT * FROM messages WHERE id = ?`, id).toArray()[0]
			if (!row) return
			if (row.user !== att.user && !att.admin) return ws.send(JSON.stringify({ type: 'error', error: 'Du kan bare slette dine egne meldinger' }))
			this.sql.exec(`DELETE FROM messages WHERE id = ?`, id)
			this.broadcast({ type: 'deleted', id })
		} else if (m?.type === 'ping') {
			ws.send('{"type":"pong"}')
		}
	}

	async webSocketClose(ws: WebSocket) {
		try {
			ws.close()
		} catch {}
		this.broadcast({ type: 'online', users: this.online() }, ws)
	}

	async webSocketError(ws: WebSocket) {
		this.broadcast({ type: 'online', users: this.online() }, ws)
	}
}
