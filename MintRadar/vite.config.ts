import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { resolve } from 'path'
import { brandAssetsPlugin, withBrandHash } from './vite-brand-assets'
import { openApiAssetPlugin } from './vite-openapi'
import { precompressPlugin } from './vite-precompress'
import { inlineCssPlugin } from './vite-inline-css'
import { routePreloadPlugin } from './vite-route-preload'

// Manifest icons carry ?v=<content hash> in builds (see vite-brand-assets.ts); dev leaves them untouched.
const icon = (command: string, path: string) => (command === 'build' ? withBrandHash(path) : path)

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    brandAssetsPlugin(),
    routePreloadPlugin(),
    inlineCssPlugin(),
    openApiAssetPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      // `<script defer src="/registerSW.js">` instead of a parser-blocking `<script>` in <head> (Stage 2 perf):
      // registration only needs to happen after the document is parsed; the SW itself is unchanged.
      injectRegister: 'script-defer',
      manifest: {
        name: 'MintRadar',
        short_name: 'MintRadar',
        description: 'Privacy-first Cashu mint monitoring',
        theme_color: '#0b1512',
        background_color: '#0b1512',
        display: 'standalone',
        icons: [
          { src: icon(command, '/icons/icon-72x72.png'),  sizes: '72x72',   type: 'image/png' },
          { src: icon(command, '/icons/icon-96x96.png'),  sizes: '96x96',   type: 'image/png' },
          { src: icon(command, '/icons/icon-128x128.png'), sizes: '128x128', type: 'image/png' },
          { src: icon(command, '/icons/icon-152x152.png'), sizes: '152x152', type: 'image/png' },
          { src: icon(command, '/icons/icon-192x192.png'), sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: icon(command, '/icons/icon-384x384.png'), sizes: '384x384', type: 'image/png' },
          { src: icon(command, '/icons/icon-512x512.png'), sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        // Explicit on purpose: vite-plugin-pwa only adds skipWaiting + clientsClaim for registerType 'autoUpdate' when
        // injectRegister is 'auto'; with 'script-defer' (above) it silently does not, and the generated sw.js then
        // waited for a SKIP_WAITING message nobody sends, so open pages kept the old bundle.
        skipWaiting: true,
        clientsClaim: true,
        // Single source of the precache list: includeAssets is deliberately unused — the plugin adds it to
        // globPatterns, so the favicons (already matched by ico/png here) were precached twice.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // public/profile/ holds the Nostr profile pictures: only Nostr clients fetch them, so visitors do not precache them.
        globIgnores: ['profile/**'],
        // Workbox's default ignores only utm_*/fbclid; "v" is the brand-asset content hash (?v=…).
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^v$/],
        navigateFallbackDenylist: [/^\/api\//, /^\/\.well-known\//, /^\/docs\//, /^\/llms\.txt$/],
        // A RegExp urlPattern is matched against the FULL href (https://…), so /^\/api\// never matched (audit run-5
        // hardening, 2026-12-10). Callbacks on the same-origin pathname say what was meant: never cache these.
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/.well-known/'),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
    precompressPlugin(),
  ],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
      '@core': resolve(__dirname, './src/core'),
      '@features': resolve(__dirname, './src/features'),
      '@shared': resolve(__dirname, './src/shared'),
    },
  },
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        // Rolldown-native chunk grouping (Vite 8). The legacy manualChunks
        // compat layer silently ignored group changes. First matching group wins.
        codeSplitting: {
          groups: [
            // immer is shared by the watchlist store (eager) and recharts (lazy) —
            // without its own group it lands inside vendor-charts and forces the
            // whole 380 kB chart bundle to preload on every page.
            { name: 'vendor-immer', test: /\/immer\// },
            { name: 'vendor-react', test: /\/react\/|\/react-dom\/|\/react-router-dom\// },
            // The nip19 entry (bech32 npub/naddr/nevent encoding) is all the initial bundle uses of nostr-tools (mint
            // links, submit input, operator keys); before vendor-nostr and crypto so the eager code does not preload them.
            // The rest of nostr-tools (relays, signing, login) loads on demand (src/core/nostr/lazy.ts).
            { name: 'vendor-nip19', test: /\/nostr-tools\/lib\/esm\/nip19\.js|\/@scure\/base\/|\/@noble\/hashes\/(esm\/)?utils\.js/ },
            { name: 'vendor-nostr', test: /\/nostr-tools\// },
            { name: 'vendor-charts', test: /\/recharts\// },
            { name: 'vendor-db', test: /\/dexie\/|\/dexie-react-hooks\// },
            { name: 'crypto', test: /\/@noble\// },
          ],
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3002',
        changeOrigin: true,
      },
    },
    headers: {
      'Content-Security-Policy': [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self'",
        "img-src 'self' data: blob:",
        "connect-src 'self' wss: ws:",
        "worker-src 'self'",
      ].join('; '),
    },
  },
}))
