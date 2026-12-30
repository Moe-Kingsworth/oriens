import { WebSocketServer } from 'ws';

/** Default browser origins allowed to use the local relay. */
export const DEFAULT_ALLOWED_ORIGINS = [
  'https://shiloh-six.vercel.app',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://localhost:5173',
];

/** True for loopback IPv4/IPv6 socket addresses (including IPv4-mapped IPv6). */
export function isLoopbackAddress(address) {
  if (!address) return false;
  const value = String(address).trim().toLowerCase();
  if (!value) return false;
  if (value === '::1' || value === 'localhost') return true;
  if (value.startsWith('::ffff:')) return isLoopbackAddress(value.slice(7));
  return /^127(?:\.\d{1,3}){3}$/.test(value);
}

function normalizeOrigin(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === '*' || trimmed.toLowerCase() === 'null') return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

function parseAllowedOrigins(input) {
  const values = Array.isArray(input) ? input : String(input ?? '').split(',');
  const origins = [];
  for (const value of values) {
    const normalized = normalizeOrigin(value);
    if (normalized) origins.push(normalized);
  }
  return origins;
}

/**
 * Decide whether a WebSocket/media connection is allowed.
 * - Browser requests with Origin: exact allowlist match only (never wildcard).
 * - Requests without Origin: permitted only from loopback clients.
 * - Non-loopback remote addresses are rejected (the relay is loopback-only).
 */
export function isAllowedRelayConnection({ origin, remoteAddress, allowedOrigins }) {
  if (!isLoopbackAddress(remoteAddress)) return false;
  if (origin === undefined || origin === null) return true;
  const normalized = normalizeOrigin(origin);
  return Boolean(normalized && allowedOrigins.has(normalized));
}

/**
 * ORIENS audience-output relay.
 *
 * A tiny, dependency-light WebSocket relay that connects the ORIENS control
 * panel to its persistent audience output (including OBS Browser Sources)
 * and bridges contexts that cannot share BroadcastChannel. It also caches
 * media blobs pushed by the operator so an OBS Browser Source (separate
 * browser storage) can render images, backgrounds and speaker photos.
 *
 * Protocol (JSON envelopes):
 *   { op, session, seq, ts, messageId, state?, replyTo?, displayId?, role? }
 *
 * Operations:
 *   PROJECT / UPDATE  publish or update the single persistent audience output
 *   CLEAR             explicit audience output clear
 *   STATE_SYNC        latest valid audience state (preserves original identity)
 *   DISPLAY_HELLO     audience display announces itself -> relay replies STATE_SYNC
 *   DELIVERY_ACK      audience display acknowledges an output message; forwarded
 *                     to operators with the ack details
 *   PREVIEW_UPDATE / PREVIEW_CLEAR  internal control-panel preview only; never
 *                     stored or forwarded to other clients
 *
 * Ordering: the relay tracks the latest valid output envelope by session/seq/ts
 * and rejects duplicate or stale frames so a reconnecting or delayed message
 * can never overwrite newer content. It is purely in-memory; durable state is
 * persisted by the control panel in IndexedDB.
 */
export function attachLiveRelay(httpServer, options = {}) {
  const wss = new WebSocketServer({ noServer: true });
  const maxMediaBytes = options.maxMediaBytes ?? 512 * 1024 * 1024;
  const maxFileBytes = options.maxFileBytes ?? 150 * 1024 * 1024;

  const allowedOrigins = new Set([
    ...DEFAULT_ALLOWED_ORIGINS.map((origin) => normalizeOrigin(origin)).filter(Boolean),
    ...parseAllowedOrigins(process.env.ORIENS_ALLOWED_ORIGINS),
    ...parseAllowedOrigins(options.allowedOrigins),
  ]);

  const OUTPUT_OPS = new Set(['PROJECT', 'UPDATE', 'CLEAR']);
  const ALL_OPS = new Set([
    'PREVIEW_UPDATE',
    'PREVIEW_CLEAR',
    'PROJECT',
    'UPDATE',
    'CLEAR',
    'DISPLAY_HELLO',
    'STATE_SYNC',
    'DELIVERY_ACK',
  ]);

  /** Latest valid audience output envelope: { session, seq, ts, messageId, state, cleared }. */
  const latestOutput = { current: null };
  let mediaBytes = 0;
  /** @type {Map<string, { data: import('node:buffer').Buffer, contentType: string }>} */
  const media = new Map();

  function normalizeEnvelope(raw) {
    let msg;
    try {
      const text =
        typeof raw === 'string'
          ? raw
          : raw && typeof raw.toString === 'function'
            ? raw.toString('utf8')
            : String(raw);
      msg = JSON.parse(text);
    } catch {
      return null;
    }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return null;
    if (typeof msg.op !== 'string' || !ALL_OPS.has(msg.op)) return null;
    if (typeof msg.session !== 'string' || msg.session.length === 0) return null;
    if (typeof msg.seq !== 'number' || !Number.isInteger(msg.seq) || msg.seq < 0) return null;
    if (typeof msg.ts !== 'number' || !Number.isFinite(msg.ts)) return null;
    const env = { op: msg.op, session: msg.session, seq: msg.seq, ts: msg.ts };
    if (typeof msg.messageId === 'string') env.messageId = msg.messageId;
    else env.messageId = `${env.session}:${env.seq}`;
    if (typeof msg.replyTo === 'string') env.replyTo = msg.replyTo;
    if (typeof msg.displayId === 'string') env.displayId = msg.displayId;
    if (msg.op === 'PROJECT' || msg.op === 'UPDATE') {
      if (!msg.state || typeof msg.state !== 'object') return null;
      env.state = msg.state;
    } else if (msg.op === 'CLEAR') {
      env.state = null;
    } else if (msg.op === 'STATE_SYNC') {
      env.state = msg.state && typeof msg.state === 'object' ? msg.state : null;
    } else if (msg.op === 'DELIVERY_ACK') {
      if (typeof msg.replyTo !== 'string' && typeof msg.messageId !== 'string') return null;
      env.replyTo = msg.replyTo || msg.messageId;
    } else if (msg.op === 'DISPLAY_HELLO') {
      env.state = undefined;
    } else if (msg.op === 'PREVIEW_UPDATE' || msg.op === 'PREVIEW_CLEAR') {
      env.state = undefined;
    }
    return env;
  }

  function isNewer(env, current) {
    if (!current) return true;
    if (env.session === current.session) {
      // Same-session ordering authority is the monotonic sequence number;
      // clock rollback (lower ts with higher seq) must not block updates.
      return env.seq > current.seq;
    }
    // Session-aware ordering: sequence numbers are only comparable within one
    // session. A different session takes authority only with a strictly newer
    // timestamp; equal/older timestamps are stale.
    return env.ts > current.ts;
  }

  function outputEnvelopeForForward(env) {
    if (env.op === 'STATE_SYNC') {
      return {
        op: 'STATE_SYNC',
        session: env.session,
        seq: env.seq,
        ts: env.ts,
        messageId: env.messageId,
        state: env.state ?? null,
        role: 'relay',
      };
    }
    return { ...env, role: 'relay' };
  }

  function broadcastToOutputs(env) {
    const payload = JSON.stringify(env);
    for (const client of wss.clients) {
      if (client !== null && client.readyState === 1 && client.role === 'output') {
        try {
          client.send(payload);
        } catch {
          /* ignore closed socket */
        }
      }
    }
  }

  function broadcastAck(env) {
    const payload = JSON.stringify(env);
    for (const client of wss.clients) {
      if (client !== null && client.readyState === 1 && client.role === 'operator') {
        try {
          client.send(payload);
        } catch {
          /* ignore closed socket */
        }
      }
    }
  }

  function sendStateSync(ws) {
    const current = latestOutput.current;
    if (!current) return;
    const envelope = {
      op: 'STATE_SYNC',
      session: current.session,
      seq: current.seq,
      ts: current.ts,
      messageId: current.messageId,
      state: current.cleared ? null : current.state,
      role: 'relay',
    };
    try {
      ws.send(JSON.stringify(envelope));
    } catch {
      /* ignore */
    }
  }

  const rejectUpgrade = (socket) => {
    try {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
    } catch {
      /* ignore */
    }
  };

  const handleUpgrade = (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      return;
    }
    if (pathname !== '/live') return;
    const originHeader = req.headers.origin;
    const origin = typeof originHeader === 'string' ? originHeader : null;
    if (
      !isAllowedRelayConnection({
        origin,
        remoteAddress: req.socket?.remoteAddress,
        allowedOrigins,
      })
    ) {
      rejectUpgrade(socket);
      return;
    }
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
    // Late-connecting audience displays immediately receive the latest valid
    // audience state (if one has been published). Control panels reconcile via
    // their own IndexedDB persisted state and DISPLAY_HELLO/STATE_SYNC exchange.
    if (role === 'output' && latestOutput.current) {
      sendStateSync(ws);
    }
    ws.on('message', (raw) => {
      const env = normalizeEnvelope(raw);
      if (!env) return;
      if (env.op === 'PREVIEW_UPDATE' || env.op === 'PREVIEW_CLEAR') {
        // Internal preview never leaves the control panel context.
        return;
      }
      if (env.op === 'DISPLAY_HELLO') {
        // An audience display announced itself; replay latest valid state and
        // let connected control panels respond with their persisted state
        // (covers a relay restart that lost its in-memory latest snapshot).
        if (ws.role === 'output') sendStateSync(ws);
        const hello = { ...env, role: 'relay' };
        const payload = JSON.stringify(hello);
        for (const client of wss.clients) {
          if (client !== ws && client.readyState === 1 && client.role === 'operator') {
            try {
              client.send(payload);
            } catch {
              /* ignore */
            }
          }
        }
        return;
      }
      if (env.op === 'STATE_SYNC') {
        // A control panel replaying its persisted latest audience state to a
        // display (e.g. after relay restart). Accept only when it is not older
        // than the relay's latest published envelope, then forward to outputs.
        if (ws.role !== 'operator' || !Object.prototype.hasOwnProperty.call(env, 'state')) {
          return;
        }
        const incoming = {
          session: env.session,
          seq: env.seq,
          ts: env.ts,
          messageId: env.messageId,
          state: env.state ?? null,
          cleared: env.state === null,
          op: 'STATE_SYNC',
        };
        const current = latestOutput.current;
        const sameMessage =
          current !== null &&
          current.session === incoming.session &&
          current.seq === incoming.seq &&
          current.ts === incoming.ts &&
          current.messageId === incoming.messageId;
        if (sameMessage) {
          // A control panel replaying its persisted latest state (e.g. after
          // reload) asks displays to re-confirm receipt. Forward as STATE_SYNC
          // so displays acknowledge; ordering on displays rejects duplicate
          // content, and this never replaces newer content.
          broadcastToOutputs(outputEnvelopeForForward(env));
          return;
        }
        if (!isNewer(incoming, current)) return;
        latestOutput.current = incoming;
        broadcastToOutputs(outputEnvelopeForForward(env));
        return;
      }
      if (env.op === 'DELIVERY_ACK') {
        // Forward acknowledgement only to operators (for delivery status).
        const ack = { ...env, role: 'relay' };
        if (ws.role === 'operator') {
          // Operator directly sent an ack (unusual): broadcast to other operators.
          broadcastAck(ack);
        } else {
          broadcastAck(ack);
        }
        return;
      }
      if (OUTPUT_OPS.has(env.op)) {
        // Only the control panel publishes audience output.
        if (ws.role !== 'operator') return;
        if (!isNewer(env, latestOutput.current)) return;
        latestOutput.current = {
          session: env.session,
          seq: env.seq,
          ts: env.ts,
          messageId: env.messageId,
          state: env.op === 'CLEAR' ? null : env.state,
          cleared: env.op === 'CLEAR',
          op: env.op,
        };
        ws.role = 'operator';
        broadcastToOutputs(outputEnvelopeForForward(env));
        return;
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
    const originHeader = req.headers.origin;
    const origin = typeof originHeader === 'string' ? originHeader : null;
    const allowed = isAllowedRelayConnection({
      origin,
      remoteAddress: req.socket?.remoteAddress,
      allowedOrigins,
    });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');
    if (!allowed) {
      res.statusCode = 403;
      res.end('Forbidden origin');
      return;
    }
    if (origin !== null) {
      // Exact allowed origin only; never a wildcard.
      const normalizedOrigin = normalizeOrigin(origin);
      res.setHeader('Access-Control-Allow-Origin', normalizedOrigin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      if (origin === null) {
        res.statusCode = 403;
        res.end('Forbidden preflight');
        return;
      }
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
    allowedOrigins: () => [...allowedOrigins],
    mediaCount: () => media.size,
    close,
  };
}
