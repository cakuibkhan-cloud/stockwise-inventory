import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Makes sw.js from src/serviceWorker.js, with the names of all built files
function offlineApp() {
  return {
    name: 'stockwise-offline-app',
    apply: 'build',
    generateBundle(_, bundle) {
      const code = readFileSync('src/serviceWorker.js', 'utf8')
      const publicFiles = readdirSync('public')
      const files = ['/', ...[
        ...publicFiles, ...Object.keys(bundle).filter(file => !file.endsWith('.html'))
      ].map(file => '/' + file)]

      // Another version whenever anything is different. The names of the built
      // files change with what is in them; the other files are read.
      const hash = createHash('sha256').update(files.join() + code)
      ;['index.html', ...publicFiles.map(file => 'public/' + file)]
        .forEach(file => hash.update(readFileSync(file)))
      const version = hash.digest('hex').slice(0, 10)

      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: code
          .replace(/\/\* global .*?\*\/\r?\n/, '')
          .replace('__VERSION__', JSON.stringify(version))
          .replace('__FILES__', JSON.stringify(files))
      })
    }
  }
}

// The app of a customer is built with "--mode name" and .env.name.local. Without
// that file Vite would quietly use .env.local, the database of another shop.
function checkCustomer(mode) {
  if (mode === 'development' || mode === 'production') return

  const file = `.env.${mode}.local`
  const text = existsSync(file) ? readFileSync(file, 'utf8') : ''

  for (const name of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']) {
    if (!new RegExp(`^${name}=\\S`, 'm').test(text)) {
      throw new Error(`Nothing was built: ${name} is missing in ${file}. Is "${mode}" spelled right?`)
    }
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  checkCustomer(mode)

  return {
    devtools: {
      // Remove this `apply` property to enable devtools for build as well
      apply: 'serve',
    },
    plugins: [react(), offlineApp()],
  }
})
