import { existsSync } from 'node:fs'

// Vite loads mode-specific env files, but prebuild and postbuild are plain Node
// scripts. Load them here in Vite's precedence order so sitemap and prerender
// use the same local API/site configuration as the bundle.
for (const file of ['.env.production.local', '.env.production', '.env.local', '.env']) {
  if (existsSync(file)) process.loadEnvFile(file)
}
