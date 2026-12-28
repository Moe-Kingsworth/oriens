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

const envelope = (op: string, state: unknown, overrides: Record<string, unknown> = {}) => ({
  op,
  session: 'control-1',
  seq: 1,
  ts: 1000,
  messageId: 'control-1:1',
  state,
  ...overrides,
});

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

  it('forwards PROJECT/UPDATE from the operator to the single audience output', async () => {
    const output = await connectWs('output');
    const operator = await connectWs('operator');
    operator.ws.send(JSON.stringify(envelope('PROJECT', sampleState, { seq: 1, ts: 1001 })));
    const msg = await output.next();
    expect(msg.op).toBe('PROJECT');
    expect((msg.state as typeof sampleState).slide.title).toBe('Hello');
    expect(msg.session).toBe('control-1');
    expect(msg.messageId).toBe('control-1:1');

    operator.ws.close();
    output.ws.close();
  });

  it('sends the latest state to late-connecting outputs and on DISPLAY_HELLO', async () => {
    const operator = await connectWs('operator');
    operator.ws.send(
      JSON.stringify({
        ...envelope(
          'PROJECT',
          { ...sampleState, revision: 2 },
          { seq: 2, ts: 1002, messageId: 'control-1:2' },
        ),
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 40));

    const lateOutput = await connectWs('output');
    const initial = await lateOutput.next();
    expect(initial.op).toBe('STATE_SYNC');
    expect((initial.state as typeof sampleState).revision).toBe(2);

    lateOutput.ws.send(
      JSON.stringify({
        op: 'DISPLAY_HELLO',
        session: 'display-1',
        seq: 0,
        ts: Date.now(),
        messageId: 'display-1:0',
        displayId: 'display-1',
      }),
    );
    const response = await lateOutput.next();
    expect(response.op).toBe('STATE_SYNC');
    expect((response.state as typeof sampleState).revision).toBe(2);

    operator.ws.close();
    lateOutput.ws.close();
  });

  it('ignores malformed and duplicate/stale frames without dropping the connection', async () => {
    const output = await connectWs('output');
    const operator = await connectWs('operator');
    await new Promise((resolve) => setTimeout(resolve, 20));
    operator.ws.send('not-json');
    operator.ws.send(JSON.stringify({ type: 'state', state: sampleState }));
    operator.ws.send(
      JSON.stringify(
        envelope(
          'PROJECT',
          { ...sampleState, revision: 3 },
          { seq: 10, ts: 2000, messageId: 'control-1:10' },
        ),
      ),
    );
    let msg = await output.next();
    while ((msg.state as { revision?: number } | undefined)?.revision !== 3) {
      msg = await output.next();
    }
    expect((msg.state as typeof sampleState).revision).toBe(3);
    // Duplicate and stale messages are rejected by the relay ordering guard.
    operator.ws.send(
      JSON.stringify(
        envelope(
          'PROJECT',
          { ...sampleState, revision: 4 },
          { seq: 10, ts: 2100, messageId: 'control-1:10' },
        ),
      ),
    );
    operator.ws.send(
      JSON.stringify(
        envelope(
          'PROJECT',
          { ...sampleState, revision: 5 },
          { seq: 9, ts: 2200, messageId: 'control-1:9' },
        ),
      ),
    );
    // Nova: a newer sequence is forwarded and proves the connection is still alive.
    operator.ws.send(
      JSON.stringify(
        envelope(
          'UPDATE',
          { ...sampleState, revision: 6 },
          { seq: 11, ts: 2300, messageId: 'control-1:11' },
        ),
      ),
    );
    let next = await output.next();
    while ((next.state as { revision?: number } | undefined)?.revision !== 6) {
      next = await output.next();
    }
    expect((next.state as typeof sampleState).revision).toBe(6);
    operator.ws.close();
    output.ws.close();
  });

  it('does not forward internal PREVIEW operations and never stores them as audience output', async () => {
    const output = await connectWs('output');
    const operator = await connectWs('operator');
    await new Promise((resolve) => setTimeout(resolve, 20));
    operator.ws.send(
      JSON.stringify({
        op: 'PREVIEW_UPDATE',
        session: 'control-1',
        seq: 99,
        ts: 9999,
        state: { ...sampleState, slide: { id: 'preview-only', title: 'Internal Preview' } },
      }),
    );
    operator.ws.send(
      JSON.stringify({
        op: 'UPDATE',
        session: 'control-1',
        seq: 20,
        ts: 3000,
        messageId: 'control-1:20',
        state: { ...sampleState, revision: 7, slide: { id: 'live', title: 'Published' } },
      }),
    );
    let msg = await output.next();
    while (
      (msg.state as { slide?: { title?: string } } | undefined)?.slide?.title !== 'Published'
    ) {
      msg = await output.next();
    }
    expect((msg.state as { slide: { title: string } }).slide.title).toBe('Published');

    const lateOutput = await connectWs('output');
    const initial = await lateOutput.next();
    expect((initial.state as { slide: { title: string } }).slide.title).toBe('Published');
    output.ws.close();
    lateOutput.ws.close();
    operator.ws.close();
  });

  it('forwards CLEAR explicitly and DELIVERY_ACK from displays to operators', async () => {
    const operator = await connectWs('operator');
    const output = await connectWs('output');
    await new Promise((resolve) => setTimeout(resolve, 20));
    operator.ws.send(
      JSON.stringify(envelope('CLEAR', null, { seq: 30, ts: 4000, messageId: 'control-1:30' })),
    );
    let clearMsg = await output.next();
    while (clearMsg.op !== 'CLEAR') clearMsg = await output.next();
    expect(clearMsg.state).toBeNull();

    output.ws.send(
      JSON.stringify({
        op: 'DELIVERY_ACK',
        session: 'control-1',
        seq: 30,
        ts: 4001,
        messageId: 'control-1:30',
        replyTo: 'control-1:30',
        displayId: 'display-1',
      }),
    );
    let ack = await operator.next();
    while (ack.op !== 'DELIVERY_ACK') ack = await operator.next();
    expect(ack.replyTo).toBe('control-1:30');
    expect(ack.displayId).toBe('display-1');
    operator.ws.close();
    output.ws.close();
  });

  it('forwards an identical STATE_SYNC replay for re-acknowledgement but rejects older replays', async () => {
    // Identity replay of the existing latest (e.g. control-panel reload).
    const replayOutput = await connectWs('output');
    const replayOperator = await connectWs('operator');
    await new Promise((resolve) => setTimeout(resolve, 20));
    replayOperator.ws.send(
      JSON.stringify({
        ...envelope(
          'PROJECT',
          { ...sampleState, revision: 12 },
          { seq: 50, ts: 6000, messageId: 'control-2:50', session: 'control-2' },
        ),
      }),
    );
    let replayMsg = await replayOutput.next();
    while ((replayMsg.state as { revision?: number } | undefined)?.revision !== 12) {
      replayMsg = await replayOutput.next();
    }
    replayOperator.ws.send(
      JSON.stringify({
        op: 'STATE_SYNC',
        session: 'control-2',
        seq: 50,
        ts: 6000,
        messageId: 'control-2:50',
        state: { ...sampleState, revision: 12 },
      }),
    );
    const echoed = await replayOutput.next();
    expect(echoed.op).toBe('STATE_SYNC');
    expect((echoed.state as typeof sampleState).revision).toBe(12);
    replayOperator.ws.close();
    replayOutput.ws.close();
  });

  it('accepts operator STATE_SYNC replays only when not older than the relay latest', async () => {
    const output = await connectWs('output');
    const operator = await connectWs('operator');
    await new Promise((resolve) => setTimeout(resolve, 20));
    operator.ws.send(
      JSON.stringify({
        ...envelope(
          'PROJECT',
          { ...sampleState, revision: 10 },
          { seq: 60, ts: 7000, messageId: 'control-2:60' },
        ),
      }),
    );
    let msg = await output.next();
    while ((msg.state as { revision?: number } | undefined)?.revision !== 10)
      msg = await output.next();

    // Older STATE_SYNC is ignored.
    operator.ws.send(
      JSON.stringify({
        op: 'STATE_SYNC',
        session: 'control-2',
        seq: 59,
        ts: 6999,
        messageId: 'control-1:39',
        state: { ...sampleState, revision: 9 },
      }),
    );
    // Newer replay (e.g. after relay restart) is forwarded.
    operator.ws.send(
      JSON.stringify({
        op: 'STATE_SYNC',
        session: 'control-2',
        seq: 61,
        ts: 7001,
        messageId: 'control-1:41',
        state: { ...sampleState, revision: 11 },
      }),
    );
    let replay = await output.next();
    while ((replay.state as { revision?: number } | undefined)?.revision !== 11) {
      replay = await output.next();
    }
    expect(replay.op).toBe('STATE_SYNC');
    operator.ws.close();
    output.ws.close();
  });

  it('uses session-aware ordering: different sessions need a strictly newer timestamp', async () => {
    const output = await connectWs('output');
    const operator = await connectWs('operator');
    await new Promise((resolve) => setTimeout(resolve, 20));
    operator.ws.send(
      JSON.stringify({
        ...envelope(
          'PROJECT',
          { ...sampleState, revision: 20 },
          { session: 'control-A', seq: 70, ts: 8000, messageId: 'control-A:70' },
        ),
      }),
    );
    let msg = await output.next();
    while ((msg.state as { revision?: number } | undefined)?.revision !== 20) {
      msg = await output.next();
    }
    // A different session with an equal timestamp is stale (no overwrite).
    operator.ws.send(
      JSON.stringify({
        ...envelope(
          'UPDATE',
          { ...sampleState, revision: 21 },
          { session: 'control-B', seq: 1, ts: 8000, messageId: 'control-B:1' },
        ),
      }),
    );
    // A different session with a lower sequence but strictly newer timestamp is accepted.
    operator.ws.send(
      JSON.stringify({
        ...envelope(
          'UPDATE',
          { ...sampleState, revision: 22 },
          { session: 'control-B', seq: 2, ts: 8001, messageId: 'control-B:2' },
        ),
      }),
    );
    let next = await output.next();
    while ((next.state as { revision?: number } | undefined)?.revision !== 22) {
      next = await output.next();
    }
    expect((next.state as typeof sampleState).revision).toBe(22);
    operator.ws.close();
    output.ws.close();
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
