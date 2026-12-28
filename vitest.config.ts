// Automatiske tester (punkt 155). Kjøres med `npm test`, og av GitHub Actions på hver pull request.
// Testene kjører Workeren i Cloudflares eget kjøremiljø lokalt (Miniflare) med en tom D1-database bygget fra schema.sql.
import { readFileSync } from 'node:fs'
import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// schema.sql delt i enkeltsetninger (en trigger med BEGIN … END; holdes samlet)
function schemaStatements(): string[] {
	const lines = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
		.split('\n')
		.map((l) => l.replace(/--.*$/, ''))
	const out: string[] = []
	let cur = ''
	let inBlock = false
	for (const line of lines) {
		if (!line.trim()) continue
		cur += line + '\n'
		if (/^\s*BEGIN\b/i.test(line)) inBlock = true
		if (inBlock ? /^\s*END\s*;\s*$/i.test(line) : /;\s*$/.test(line)) {
			out.push(cur.trim())
			cur = ''
			inBlock = false
		}
	}
	return out
}

export default defineConfig({
	plugins: [
		cloudflareTest({
			wrangler: { configPath: './wrangler.jsonc' },
			miniflare: {
				// Falske hemmeligheter, bare for testene
				bindings: { APP_PASSWORD: 'test-signeringsnokkel', ADMIN_PASSWORD: 'test-admin-passord', TMDB_API_KEY: 'test', UPC_PROXY_KEY: 'test-proxynokkel' },
			},
		}),
	],
	test: {
		include: ['test/**/*.test.ts'],
		provide: { schema: schemaStatements() },
	},
})
