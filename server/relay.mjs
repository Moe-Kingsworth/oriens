import { WebSocketServer } from 'ws';

/**
 * ORIENS live relay.
 *
 * A tiny, dependency-light WebSocket relay that forwards the current live
 * presentation state from the operator to audience outputs (including an OBS
 * Browser Source). It also caches media blobs pushed by the operator for the
 * current session so that an OBS Browser Source (which has its own browser
 * storage) can display images, backgrounds and speaker photos.
 *
 * Protocol (JSON):
 *   operator -> server : { type: 'state', state }        publish live state
 *   server -> outputs  : { type: 'state', state }
 *   output -> server   : { type: 'request-state' }
 *   server -> client   : { type: 'state', state }        on connect if available
 */
export function attachLiveRelay(httpServer, options = {}) {
  const wss = new WebSocketServer({ noServer: true });
  const maxMediaBytes = options.maxMediaBytes ?? 512 * 1024 * 1024;
  const maxFileBytes = options.maxFileBytes ?? 150 * 1024 * 1024;
  let latestState = null;
  let mediaBytes = 0;
  /** @type {Map<string, { data: import('node:buffer').Buffer, contentType: string }>} */
  const media = new Map();

  const handleUpgrade = (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      return;
    }
    if (pathname !== '/live') return;
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  };
  httpServer.on('upgrade', handleUpgrade);

  wss.on('connection', (ws, req) => {
    let role = 'output';
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      role = url.searchParams.get('role') === 'operator' ? 'operator' : 'output';
    } catch {
      /* default role */
    }
    ws.isAlive = true;
    ws.role = role;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    if (latestState) {
      ws.send(JSON.stringify({ type: 'state', state: latestState }));
    }
    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (msg && msg.type === 'state' && msg.state && typeof msg.state === 'object') {
        latestState = msg.state;
        const payload = JSON.stringify({ type: 'state', state: latestState });
        for (const client of wss.clients) {
          if (client !== ws && client.readyState === 1 && client.role === 'output') {
            client.send(payload);
          }
        }
        ws.role = 'operator';
      } else if (msg && msg.type === 'request-state' && latestState) {
        ws.send(JSON.stringify({ type: 'state', state: latestState }));
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        /* ignore */
      }
    }
  }, 30000);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  const close = () => {
    clearInterval(heartbeat);
    httpServer.off('upgrade', handleUpgrade);
    for (const ws of wss.clients) ws.terminate();
    wss.close();
  };

  /** Connect/Express middleware handling /live/media/:id GET/PUT/DELETE. */
  const mediaMiddleware = (req, res, next) => {
    const rawUrl = req.url ?? '';
    const match = rawUrl.match(/^\/live\/media\/([^/?#]+)$/);
    if (!match) {
      next();
      return;
    }
    let id = '';
    try {
      id = decodeURIComponent(match[1]);
    } catch {
      res.statusCode = 400;
      res.end('Bad media id');
      return;
    }
    // Allow a deployed HTTPS operator/output page (e.g. Vercel) to use this
    // loopback-only relay for media when configured with its relay URL.
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (req.method === 'PUT') {
      const contentType = String(req.headers['content-type'] || 'application/octet-stream');
      const chunks = [];
      let size = 0;
      let aborted = false;
      req.on('data', (chunk) => {
        if (aborted) return;
        size += chunk.length;
        if (size > maxFileBytes) {
          aborted = true;
          res.statusCode = 413;
          res.end('File too large for live relay');
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (aborted) return;
        const data = Buffer.concat(chunks);
        const existing = media.get(id);
        const nextBytes = mediaBytes - (existing ? existing.data.length : 0) + data.length;
        if (nextBytes > maxMediaBytes) {
          res.statusCode = 507;
          res.end('Live relay media cache is full');
          return;
        }
        media.set(id, { data, contentType });
        mediaBytes = nextBytes;
        res.statusCode = 204;
        res.end();
      });
      req.on('error', () => {
        if (!aborted) {
          res.statusCode = 500;
          res.end('Upload failed');
        }
      });
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (id === '_ping') {
        res.statusCode = 204;
        res.end();
        return;
      }
      const entry = media.get(id);
      if (!entry) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', entry.contentType);
      res.setHeader('Content-Length', String(entry.data.length));
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'HEAD') res.end();
      else res.end(entry.data);
      return;
    }
    if (req.method === 'DELETE') {
      const existing = media.get(id);
      if (existing) {
        mediaBytes -= existing.data.length;
        media.delete(id);
      }
      res.statusCode = 204;
      res.end();
      return;
    }
    res.statusCode = 405;
    res.end('Method not allowed');
  };

  return {
    wss,
    mediaMiddleware,
    mediaCount: () => media.size,
    close,
  };
}
