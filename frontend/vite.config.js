import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const isCapacitor = process.env.VITE_CAPACITOR === 'true'
const basePath = isCapacitor ? './' : '/seam-analytics-logistics/'

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    !isCapacitor &&
      VitePWA({
        registerType: 'autoUpdate',
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        },
        manifest: {
          name: 'Seam Analytics',
          short_name: 'Seam AI',
          description: 'Predictive Logistics Operations & Executive AI Copilot',
          theme_color: '#06080F',
          background_color: '#06080F',
          display: 'standalone',
          orientation: 'portrait',
          scope: basePath,
          start_url: basePath,
          icons: [
            {
              src: `${basePath}seam-logo.svg`,
              sizes: '64x64 192x192 512x512',
              type: 'image/svg+xml',
              purpose: 'any',
            },
            {
              src: `${basePath}seam-logo.svg`,
              sizes: '512x512',
              type: 'image/svg+xml',
              purpose: 'maskable',
            },
          ],
        },
      }),
  ].filter(Boolean),
})
