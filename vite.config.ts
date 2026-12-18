import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Enforce the script/connection policy even on a plain static server.
// The extra framing protections in public/_headers are HTTP-only directives.
const productionCsp = "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; worker-src 'self' blob:; connect-src 'none'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'pixelpress-production-privacy',
    apply: 'build',
    transformIndexHtml() {
      return [{tag: 'meta', attrs: {'http-equiv': 'Content-Security-Policy', content: productionCsp}, injectTo: 'head-prepend'}]
    },
  }],
  build: { target: 'es2022', sourcemap: false },
  worker: { format: 'es' },
})
