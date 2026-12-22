import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      // Prevent VitePWA's dev virtual module from calling import.meta.hot.send() when HMR is disabled
      {
        name: 'omniflow-safe-dev-pwa-entry',
        apply: 'serve',
        enforce: 'pre',
        configureServer(server) {
          const mtimeCache = new Map<string, number>();
          server.middlewares.use((req, res, next) => {
            const cleanPath = req.url ? req.url.split('?')[0] : '';
            if (cleanPath === '/@vite-plugin-pwa/pwa-entry-point-loaded') {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              res.end('export default function registerDevSW() {}\n');
              return;
            }

            if (cleanPath === '/' || cleanPath === '/index.html' || cleanPath.startsWith('/src/')) {
              // Prevent 304 Not Modified & stale HTTP cache on dev modules
              delete req.headers['if-none-match'];
              delete req.headers['if-modified-since'];

              // When DISABLE_HMR disables file watching, invalidate Vite's moduleGraph if mtime changed
              if (cleanPath.startsWith('/src/')) {
                try {
                  const absPath = path.resolve(__dirname, cleanPath.slice(1));
                  if (fs.existsSync(absPath)) {
                    const mtime = fs.statSync(absPath).mtimeMs;
                    const prev = mtimeCache.get(absPath);
                    if (prev !== undefined && prev !== mtime) {
                      const mods = server.moduleGraph.getModulesByFile(absPath);
                      if (mods) {
                        mods.forEach((m) => server.moduleGraph.invalidateModule(m));
                      }
                    }
                    mtimeCache.set(absPath, mtime);
                  }
                } catch {
                  // ignore stat errors
                }
              }

              // Ensure Vite's internal send() cannot downgrade Cache-Control back to no-cache + ETag
              const origSetHeader = res.setHeader.bind(res);
              res.setHeader = ((name: string, value: number | string | readonly string[]) => {
                const lower = name.toLowerCase();
                if (lower === 'etag') return res;
                if (lower === 'cache-control') {
                  return origSetHeader(name, 'no-store, no-cache, must-revalidate, max-age=0');
                }
                return origSetHeader(name, value);
              }) as typeof res.setHeader;
              origSetHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
            }
            next();
          });
        },
        resolveId(id) {
          if (id === '/@vite-plugin-pwa/pwa-entry-point-loaded' || id === '@vite-plugin-pwa/pwa-entry-point-loaded') {
            return '\0omniflow-safe-dev-pwa-entry';
          }
          return null;
        },
        load(id) {
          if (id === '\0omniflow-safe-dev-pwa-entry') {
            return 'export default function registerDevSW() {}';
          }
          return null;
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        filename: 'sw.js',
        manifestFilename: 'manifest.webmanifest',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: './',
          name: 'OmniFlow Studio',
          short_name: 'OmniFlow',
          description:
            '100% self-contained browser-native Desktop OS, AI coding studio, and media workspace.',
          theme_color: '#090d16',
          background_color: '#090d16',
          display: 'standalone',
          orientation: 'any',
          start_url: './',
          scope: './',
          icons: [
            {
              src: './pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//],
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 12,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 12,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/(?:copy\.sh\/v86|cdn\.jsdelivr\.net\/pyodide)\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'wasm-runtime-cache',
                expiration: {
                  maxEntries: 32,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
