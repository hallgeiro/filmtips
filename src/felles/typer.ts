import { type Context } from 'hono'

export type Bindings = {
	DB: D1Database
	ASSETS: Fetcher
	APP_PASSWORD: string
	ADMIN_PASSWORD?: string
	TMDB_API_KEY: string
	OMDB_API_KEY?: string
	UPC_PROXY_URL?: string // Droplet-proxyen til Samler, for UPCitemdb (punkt 464)
	KOPI_VARSEL_TIL?: string // hvem som får varsel når sikkerhetskopien svikter (kopivakt.ts); standard Hallgeir
	UPC_PROXY_KEY?: string // hemmelighet: samme som PROXY_KEY på Droplet-en
	USERS: string
	INITIALS?: string
	BACKUP?: R2Bucket // R2-bøtta filmtips-backup: nattlige sikkerhetskopier
	IMAGES?: R2Bucket // R2-bøtta filmtips-bilder: bilder av utgaver og box set (punkt 358)
	CHAT: DurableObjectNamespace // chatten (punkt 187), se src/chat.ts
	CF_VERSION_METADATA?: { id: string; tag?: string; timestamp?: string } // versjonen som kjører (punkt 160)
}
export type Ctx = Context<{ Bindings: Bindings }>
