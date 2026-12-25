// @vitest-environment node
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { attachLiveRelay } from '../server/relay.mjs';

let server: http.Server;
let port = 0;
let relay: ReturnType<typeof attachLiveRelay>;

interface WsClient {
  ws: WebSocket;
  next: (timeoutMs?: number) => Promise<Record<string, unknown>>;
}

function connectWsWithChannel(
  role: 'operator' | 'output',
  channel: 'live' | 'preview',
): Promise<WsClient> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/live?role=${role}&channel=${channel}`);
    const queue: Record<string, unknown>[] = [];
    const waiters: ((msg: Record<string, unknown>) => void)[] = [];
    ws.on('message', (data) => {
      const parsed = JSON.parse(String(data)) as Record<string, unknown>;
      const waiter = waiters.shift();
      if (waiter) waiter(parsed);
      else queue.push(parsed);
    });
    ws.once('open', () =>
      resolve({
        ws,
        next: (timeoutMs = 2000) => {
          const queued = queue.shift();
          if (queued) return Promise.resolve(queued);
          return new Promise((resolveNext, rejectNext) => {
            const timer = setTimeout(() => {
              const index = waiters.indexOf(onMessage);
              if (index >= 0) waiters.splice(index, 1);
              rejectNext(new Error('Timed out waiting for relay message'));
            }, timeoutMs);
            const onMessage = (msg: Record<string, unknown>) => {
              clearTimeout(timer);
              resolveNext(msg);
            };
            waiters.push(onMessage);
          });
        },
      }),
    );
    ws.once('error', reject);
  });
}

function connectWs(role: 'operator' | 'output'): Promise<WsClient> {
  return connectWsWithChannel(role, 'live');
}

const sampleState = {
  revision: 1,
  updatedAt: 1000,
  mode: 'live',
  slide: { id: 's1', layout: 'title', title: 'Hello' },
};

describe('live relay', () => {
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      relay.mediaMiddleware(req, res, () => {
        res.statusCode = 404;
        res.end('not found');
      });
    });
    relay = attachLiveRelay(server, { maxMediaBytes: 1024 * 1024, maxFileBytes: 1024 * 1024 });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    relay.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('forwards live state from the operator to outputs', async () => {
    const output = await connectWs('output');
    const operator = await connectWs('operator');
    operator.ws.send(JSON.stringify({ type: 'state', state: sampleState }));
    const msg = await output.next();
    expect(msg.type).toBe('state');
    expect((msg.state as typeof sampleState).slide.title).toBe('Hello');

    operator.ws.close();
    output.ws.close();
  });

  it('sends the latest state to late-connecting outputs and on request', async () => {
    const operator = await connectWs('operator');
    operator.ws.send(JSON.stringify({ type: 'state', state: { ...sampleState, revision: 2 } }));
    await new Promise((resolve) => setTimeout(resolve, 40));

    const lateOutput = await connectWs('output');
    const initial = await lateOutput.next();
    expect((initial.state as typeof sampleState).revision).toBe(2);

    lateOutput.ws.send(JSON.stringify({ type: 'request-state' }));
    const response = await lateOutput.next();
    expect((response.state as typeof sampleState).revision).toBe(2);

    operator.ws.close();
    lateOutput.ws.close();
  });

  it('ignores malformed frames without dropping the connection', async () => {
    const output = await connectWs('output');
    const operator = await connectWs('operator');
    // Drain any state sent to the newly connected output from previous tests.
    await new Promise((resolve) => setTimeout(resolve, 20));
    operator.ws.send('not-json');
    operator.ws.send(JSON.stringify({ type: 'state', state: { ...sampleState, revision: 3 } }));
    let msg = await output.next();
    while ((msg.state as { revision?: number } | undefined)?.revision !== 3) {
      msg = await output.next();
    }
    expect((msg.state as typeof sampleState).revision).toBe(3);
    operator.ws.close();
    output.ws.close();
  });

  it('keeps the preview channel independent from live', async () => {
    const liveOutput = await connectWs('output');
    const previewOutput = await connectWsWithChannel('output', 'preview');
    const operator = await connectWs('operator');
    await new Promise((resolve) => setTimeout(resolve, 20));
    operator.ws.send(
      JSON.stringify({
        type: 'state',
        channel: 'live',
        state: { ...sampleState, revision: 10, slide: { id: 'live', title: 'Live' } },
      }),
    );
    operator.ws.send(
      JSON.stringify({
        type: 'state',
        channel: 'preview',
        state: { ...sampleState, revision: 11, slide: { id: 'prev', title: 'Preview' } },
      }),
    );
    let liveMsg = await liveOutput.next();
    while ((liveMsg.state as { revision?: number } | undefined)?.revision !== 10) {
      liveMsg = await liveOutput.next();
    }
    expect((liveMsg.state as { slide: { title: string } }).slide.title).toBe('Live');
    const previewMsg = await previewOutput.next();
    expect((previewMsg.state as { slide: { title: string } }).slide.title).toBe('Preview');
    expect(previewMsg.channel).toBe('preview');
    // A late preview output receives the preview snapshot, not the live one.
    const latePreview = await connectWsWithChannel('output', 'preview');
    const initial = await latePreview.next();
    expect((initial.state as { slide: { title: string } }).slide.title).toBe('Preview');
    liveOutput.ws.close();
    previewOutput.ws.close();
    latePreview.ws.close();
    operator.ws.close();
  });

  it('caches media blobs for OBS browser sources', async () => {
    const base = `http://127.0.0.1:${port}`;
    const ping = await fetch(`${base}/live/media/_ping`, { method: 'HEAD' });
    expect(ping.status).toBe(204);

    const preflight = await fetch(`${base}/live/media/img1`, { method: 'OPTIONS' });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*');
    expect(preflight.headers.get('access-control-allow-methods')).toContain('PUT');

    const put = await fetch(`${base}/live/media/img1`, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: Buffer.from('fake-png-bytes'),
    });
    expect(put.status).toBe(204);

    const get = await fetch(`${base}/live/media/img1`);
    expect(get.status).toBe(200);
    expect(get.headers.get('content-type')).toBe('image/png');
    expect(get.headers.get('access-control-allow-origin')).toBe('*');
    expect(await get.text()).toBe('fake-png-bytes');

    const del = await fetch(`${base}/live/media/img1`, { method: 'DELETE' });
    expect(del.status).toBe(204);
    const missing = await fetch(`${base}/live/media/img1`);
    expect(missing.status).toBe(404);
  });
});
