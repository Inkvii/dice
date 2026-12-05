import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react()],
  build: {
    // @dimforge/rapier3d-compat inlines its WASM as base64 (~4 MB), so the
    // bundle is legitimately large.
    chunkSizeWarningLimit: 6000,
  },
})
