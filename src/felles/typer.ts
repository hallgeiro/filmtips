import { type Context } from 'hono'

export type Bindings = {
	DB: D1Database
	ASSETS: Fetcher
	APP_PASSWORD: string
	ADMIN_PASSWORD?: string
	TMDB_API_KEY: string
	OMDB_API_KEY?: string
	USERS: string
	INITIALS?: string
	BACKUP?: R2Bucket // R2-bøtta filmtips-backup: nattlige sikkerhetskopier
	IMAGES?: R2Bucket // R2-bøtta filmtips-bilder: bilder av utgaver og box set (punkt 358)
	CHAT: DurableObjectNamespace // chatten (punkt 187), se src/chat.ts
	CF_VERSION_METADATA?: { id: string; tag?: string; timestamp?: string } // versjonen som kjører (punkt 160)
}
export type Ctx = Context<{ Bindings: Bindings }>
