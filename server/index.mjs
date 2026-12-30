#!/usr/bin/env node
/**
 * ORIENS production server.
 *
 * Serves the built static application from ./dist and attaches the live relay
 * (WebSocket at /live and media upload cache at /live/media/:id). This lets an
 * OBS Browser Source load the audience output from the same local origin as
 * the operator while keeping everything on the local machine.
 *
 * Usage: npm run build && npm start   (PORT defaults to 4173, HOST to 127.0.0.1)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachLiveRelay } from './relay.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4173);

// The local relay is loopback-only: it has no remote authentication, so never
// silently bind it to a non-loopback interface.
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
if (!LOOPBACK_HOSTS.has(host.trim().toLowerCase())) {
  console.error(
    `ORIENS: refusing to bind the local relay to non-loopback host "${host}". Use 127.0.0.1 or localhost.`,
  );
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('ORIENS: no production build found in dist/. Run "npm run build" first.');
  process.exit(1);
}

function serveStatic(req, res) {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end('Method not allowed');
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.statusCode = 400;
    res.end('Bad request');
    return;
  }
  if (pathname === '/') pathname = '/index.html';
  const resolved = path.resolve(distDir, `.${pathname}`);
  if (!resolved.startsWith(distDir + path.sep) && resolved !== path.join(distDir, 'index.html')) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }
  let filePath = resolved;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback for non-asset routes.
    if (path.extname(pathname)) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    filePath = path.join(distDir, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (
    ext === '.html' ||
    pathname === '/sw.js' ||
    pathname === '/sw-assets.json' ||
    pathname === '/offline.html'
  )
    res.setHeader('Cache-Control', 'no-cache');
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

/** @type {ReturnType<typeof attachLiveRelay> | null} */
let relay = null;
const server = http.createServer((req, res) => {
  if ((req.url ?? '').startsWith('/live/media/') && relay) {
    relay.mediaMiddleware(req, res, () => {
      res.statusCode = 404;
      res.end('Not found');
    });
    return;
  }
  serveStatic(req, res);
});
relay = attachLiveRelay(server);

server.listen(port, host, () => {
  console.log(`ORIENS is running at http://${host}:${port}/`);
  console.log(`OBS Browser Source URL: http://${host}:${port}/#/output`);
});

const shutdown = () => {
  relay.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
