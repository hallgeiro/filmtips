// Chatten (punkt 187): WebSocket til Durable Object-et, historikk, pålogget, «skriver …», deling av film og sletting
import { SELF } from 'cloudflare:test'
import { beforeAll, describe, expect, it } from 'vitest'
import { api, lagSkjema, loggInn, loggInnAdmin } from './hjelp'

let daniel = ''
let eirik = ''
beforeAll(async () => {
	await lagSkjema()
	daniel = await loggInn('Daniel')
	eirik = await loggInn('Eirik')
})

// Kobler til chatten og samler meldingene i en kø, så testen kan vente på neste melding av en type
async function koble(cookie: string) {
	const res = await SELF.fetch('https://filmtips.test/api/chat', { headers: { upgrade: 'websocket', cookie } })
	expect(res.status).toBe(101)
	const ws = res.webSocket!
	ws.accept()
	const ko: any[] = []
	const ventere: { type: string; ok: (m: any) => void }[] = []
	ws.addEventListener('message', (e) => {
		const m = JSON.parse(e.data as string)
		const i = ventere.findIndex((v) => v.type === m.type)
		if (i >= 0) ventere.splice(i, 1)[0].ok(m)
		else ko.push(m)
	})
	const neste = (type: string) =>
		new Promise<any>((ok, feil) => {
			const i = ko.findIndex((m) => m.type === type)
			if (i >= 0) return ok(ko.splice(i, 1)[0])
			ventere.push({ type, ok })
			setTimeout(() => feil(new Error(`Fikk ikke «${type}»`)), 3000)
		})
	const send = (m: unknown) => ws.send(JSON.stringify(m))
	return { ws, neste, send }
}

describe('Chat', () => {
	it('krever innlogging og et navn', async () => {
		expect((await api('/api/chat')).status).toBe(401)
		const r = await SELF.fetch('https://filmtips.test/api/chat', { headers: { upgrade: 'websocket', cookie: 'filmtips_user=Daniel.feil' } })
		expect(r.status).toBe(401)
	})

	it('sender meldinger, viser pålogget, «skriver …» og historikk', async () => {
		const d = await koble(daniel)
		const hei = await d.neste('hello')
		expect(hei.me).toBe('Daniel')
		expect(hei.online).toEqual(['Daniel'])

		const e = await koble(eirik)
		expect((await e.neste('hello')).online).toEqual(['Daniel', 'Eirik'])
		expect((await d.neste('online')).users).toEqual(['Daniel', 'Eirik'])

		e.send({ type: 'typing' })
		expect((await d.neste('typing')).user).toBe('Eirik')

		e.send({ type: 'msg', text: '  Hei, filmkveld på lørdag?  ', tmp: 'a1' })
		const m = (await d.neste('msg')).m
		expect(m).toMatchObject({ user: 'Eirik', text: 'Hei, filmkveld på lørdag?', film: null })
		expect((await e.neste('msg')).tmp).toBe('a1')

		// Deling av film: bare de nødvendige feltene lagres, og en rar plakatsti forkastes
		d.send({ type: 'msg', text: '', film: { id: 603, media_type: 'movie', title: 'The Matrix', year: '1999', poster_path: '/abc.jpg', annet: 'x' } })
		const f = (await e.neste('msg')).m
		expect(f.film).toEqual({ id: 603, media_type: 'movie', title: 'The Matrix', year: '1999', poster_path: '/abc.jpg' })
		d.send({ type: 'msg', film: { id: 1, title: 'X', poster_path: 'javascript:alert(1)' } })
		expect((await e.neste('msg')).m.film.poster_path).toBeNull()

		// Tomme meldinger ignoreres; historikken kommer ved ny tilkobling
		d.send({ type: 'msg', text: '   ' })
		e.ws.close()
		expect((await d.neste('online')).users).toEqual(['Daniel'])
		const e2 = await koble(eirik)
		const h = await e2.neste('hello')
		expect(h.history.map((x: any) => x.text)).toEqual(['Hei, filmkveld på lørdag?', '', ''])
		expect(h.more).toBe(false)
		e2.ws.close()
		d.ws.close()

		// Meldingene er med i sikkerhetskopien (punkt 371)
		const kopi = await api('/api/admin/backup', { cookie: await loggInnAdmin() })
		expect(kopi.data.chat.map((x: any) => x.text)).toEqual(['Hei, filmkveld på lørdag?', '', ''])
		expect(kopi.data.chat[0]).toMatchObject({ user: 'Eirik' })
	})

	it('bare den som skrev (eller admin) kan slette', async () => {
		const d = await koble(daniel)
		await d.neste('hello')
		const e = await koble(eirik)
		await e.neste('hello')
		d.send({ type: 'msg', text: 'Slett meg' })
		const id = (await e.neste('msg')).m.id
		e.send({ type: 'del', id })
		expect((await e.neste('error')).error).toMatch(/egne/)
		d.send({ type: 'del', id })
		expect((await e.neste('deleted')).id).toBe(id)
		d.ws.close()
		e.ws.close()
	})
})
