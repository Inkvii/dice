import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon-48.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Dice Roller',
        short_name: 'Dice',
        description: '3D physics dice roller',
        theme_color: '#161a22',
        background_color: '#161a22',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        screenshots: [
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', form_factor: 'wide', label: 'Dice Roller' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', form_factor: 'narrow', label: 'Dice Roller' },
        ],
      },
      workbox: {
        // The bundle inlines ~4 MB of WASM, above Workbox's 2 MiB default.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  build: {
    // @dimforge/rapier3d-compat inlines its WASM as base64 (~4 MB), so the
    // bundle is legitimately large.
    chunkSizeWarningLimit: 6000,
  },
})
