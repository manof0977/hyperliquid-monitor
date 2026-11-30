import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteStaticCopy } from 'vite-plugin-static-copy';

/**
 * Vite's dev server treats a directory URL like "/terminal/" as an app route and
 * serves the React index.html instead of the static file inside public/. This
 * small middleware rewrites "/terminal" and "/terminal/" to
 * "/terminal/index.html" before Vite's history fallback sees them, so the
 * standalone terminal works in dev exactly as it does in production.
 */
function terminalDirIndex() {
  return {
    name: 'terminal-dir-index',
    apply: 'serve' as const,
    configureServer(server: any) {
      server.middlewares.use((req: any, _res: any, next: () => void) => {
        const url = (req.url || '').split('?')[0];
        if (url === '/terminal' || url === '/terminal/') req.url = '/terminal/index.html';
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [
    terminalDirIndex(),
    react(),
    // Ship the standalone OpenTerminal (public/terminal) as /terminal/ in the
    // production build. Vite does not copy a hand-written multi-page app inside
    // public/ into the bundle, so this copies it verbatim.
    viteStaticCopy({
      targets: [{ src: 'public/terminal', dest: '.' }],
    }),
  ],
  build: {
    outDir: '../backend/static',
    emptyOutDir: true,
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
});
