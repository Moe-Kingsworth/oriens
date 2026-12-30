import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { attachLiveRelay } from './server/relay.mjs';

/**
 * Dev-only plugin that attaches the ORIENS live relay (WebSocket at /live)
 * to Vite's HTTP server, so the operator and the audience output can sync
 * during development exactly as they do in production (`npm start`).
 */
function liveRelayPlugin(): Plugin {
  const setup = (server: ViteDevServer | PreviewServer) => {
    if (!server.httpServer) return;
    const relay = attachLiveRelay(server.httpServer);
    server.middlewares.use(relay.mediaMiddleware);
  };
  return {
    name: 'oriens-live-relay',
    configureServer: setup,
    configurePreviewServer: setup,
  };
}

export default defineConfig({
  plugins: [react(), liveRelayPlugin()],
  server: { port: 5173, host: '127.0.0.1' },
  preview: { port: 4173, host: '127.0.0.1' },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1200 },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    css: false,
    include: ['tests/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['node_modules', 'dist', 'e2e'],
  },
});
