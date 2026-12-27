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
 *   operator -> server : { type: 'state', channel?, state }  publish state (live or preview)
 *   server -> outputs  : { type: 'state', channel, state }
 *   output -> server   : { type: 'request-state', channel? }
 *   server -> client   : { type: 'state', channel, state }   on connect if available
 *
 * Channels:
 *   'live'    (default) — broadcast output, exactly one latest state.
 *   'preview' — independent OBS Preview channel; never affects live.
 */
export function attachLiveRelay(httpServer, options = {}) {
  const wss = new WebSocketServer({ noServer: true });
  const maxMediaBytes = options.maxMediaBytes ?? 512 * 1024 * 1024;
  const maxFileBytes = options.maxFileBytes ?? 150 * 1024 * 1024;
  /** Independent latest state per channel ('live' | 'preview'). */
  const latestStates = new Map();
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
    let channel = 'live';
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const requested = url.searchParams.get('channel') || 'live';
      channel = /^(live|preview(?::\d+)?)$/.test(requested) ? requested : 'live';
    } catch {
      /* default channel */
    }
    ws.channel = channel;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    const initial = latestStates.get(channel);
    if (initial) {
      ws.send(JSON.stringify({ type: 'state', channel, state: initial }));
    }
    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      const rawChannel = msg && typeof msg.channel === 'string' ? msg.channel : 'live';
      const msgChannel = /^(live|preview(?::\d+)?)$/.test(rawChannel) ? rawChannel : 'live';
      if (msg && msg.type === 'state' && msg.state && typeof msg.state === 'object') {
        latestStates.set(msgChannel, msg.state);
        const payload = JSON.stringify({ type: 'state', channel: msgChannel, state: msg.state });
        for (const client of wss.clients) {
          if (
            client !== ws &&
            client.readyState === 1 &&
            client.role === 'output' &&
            (client.channel || 'live') === msgChannel
          ) {
            client.send(payload);
          }
        }
        ws.role = 'operator';
        ws.channel = msgChannel;
      } else if (msg && msg.type === 'request-state') {
        const rawRequested = typeof msg.channel === 'string' ? msg.channel : 'live';
        const requested = /^(live|preview(?::\d+)?)$/.test(rawRequested) ? rawRequested : 'live';
        const state = latestStates.get(requested);
        if (state) ws.send(JSON.stringify({ type: 'state', channel: requested, state }));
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
