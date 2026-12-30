import { beforeEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { classifyAudienceEnvelope, type EnvelopeOrder } from '../src/lib/live/protocol';
import { getDisplayLatestState, getLiveSync, resetLiveSyncClients } from '../src/lib/live/sync';
import {
  savePersistedAudienceOutput,
  resetOutputDbHandleForTests,
  resetPersistedAudienceOutput,
} from '../src/lib/live/outputState';
import { resetAudienceOutputStore, useAudienceOutputStore } from '../src/store/audienceOutputStore';
import { createSlide } from '../src/lib/slides/generate';
import { buildLiveState } from '../src/lib/live/buildLiveState';
import { defaultSettings } from '../src/lib/defaults';
import { resetAppStore, resetLiveStore } from './helpers';
import type { LiveState } from '../src/types';

const flush = () => new Promise((resolve) => setTimeout(resolve, 30));

function state(title: string, revision = 1): LiveState {
  return buildLiveState({
    revision,
    mode: 'live',
    slide: createSlide('content', { title, body: `${title} body` }),
    index: 0,
    total: 1,
    sourceTitle: title,
    lowerThird: { visible: false, name: '', title: '', description: '' },
    settings: defaultSettings(),
    announcements: [],
    now: 1000,
  });
}

const order = (session: string, seq: number, ts: number): EnvelopeOrder => ({
  session,
  seq,
  ts,
  messageId: `${session}:${seq}`,
});

async function persist(title: string, session: string, seq: number, ts: number) {
  await savePersistedAudienceOutput({
    state: state(title),
    order: { session, seq, ts, messageId: `${session}:${seq}` },
    cleared: false,
    updatedAt: ts,
    projectionActive: false,
  });
}

beforeEach(async () => {
  resetAudienceOutputStore();
  resetLiveSyncClients();
  await resetPersistedAudienceOutput();
  resetOutputDbHandleForTests();
  await resetAppStore();
  resetLiveStore();
});

describe('Session-aware message ordering', () => {
  it('A. accepts a higher sequence in the same session even when the timestamp moves backwards', () => {
    const current = order('control-A', 10, 5000);
    expect(classifyAudienceEnvelope(order('control-A', 11, 4999), current)).toBe('apply');
    expect(classifyAudienceEnvelope(order('control-A', 12, 1), current)).toBe('apply');
  });

  it('B. treats an equal sequence in the same session as a duplicate', () => {
    expect(
      classifyAudienceEnvelope(order('control-A', 10, 5000), order('control-A', 10, 5000)),
    ).toBe('duplicate');
    expect(
      classifyAudienceEnvelope(order('control-A', 10, 9000), order('control-A', 10, 5000)),
    ).toBe('duplicate');
  });

  it('C. treats a lower sequence in the same session as stale', () => {
    expect(
      classifyAudienceEnvelope(order('control-A', 9, 9999), order('control-A', 10, 5000)),
    ).toBe('stale');
  });

  it('D. treats an older timestamp from a different session as stale', () => {
    expect(
      classifyAudienceEnvelope(order('control-A', 999, 4999), order('control-B', 1, 5000)),
    ).toBe('stale');
  });

  it('E. treats an equal timestamp from a different session as stale', () => {
    expect(
      classifyAudienceEnvelope(order('control-A', 999, 5000), order('control-B', 1, 5000)),
    ).toBe('stale');
  });

  it('F. accepts a strictly newer timestamp from a different session regardless of sequence', () => {
    expect(
      classifyAudienceEnvelope(order('control-B', 1, 5001), order('control-A', 999, 5000)),
    ).toBe('apply');
  });

  it('accepts a newer session with a lower sequence number after a high-sequence older session', () => {
    const sessionA = order('control-A', 50, 1000);
    const sessionB = order('control-B', 1, 2000);
    expect(classifyAudienceEnvelope(sessionB, sessionA)).toBe('apply');
    expect(classifyAudienceEnvelope(sessionA, sessionB)).toBe('stale');
  });

  it('rejects an older session trying to overwrite a newer accepted session', () => {
    const currentB = order('control-B', 1, 2000);
    // Even with a much higher sequence number, the older session timestamp is stale.
    const oldA = order('control-A', 999, 1999);
    expect(classifyAudienceEnvelope(oldA, currentB)).toBe('stale');
    // Equal timestamp across sessions is not treated as newer (deterministic stale).
    expect(classifyAudienceEnvelope(order('control-A', 1000, 2000), currentB)).toBe('stale');
  });

  it('rejects duplicates and older messages within the same session', () => {
    const current = order('control-A', 10, 5000);
    expect(classifyAudienceEnvelope(order('control-A', 10, 5000), current)).toBe('duplicate');
    expect(classifyAudienceEnvelope(order('control-A', 9, 5000), current)).toBe('stale');
    expect(classifyAudienceEnvelope(order('control-A', 9, 6000), current)).toBe('stale');
    expect(classifyAudienceEnvelope(order('control-A', 11, 5000), current)).toBe('apply');
    expect(classifyAudienceEnvelope(order('control-A', 11, 5001), current)).toBe('apply');
    expect(classifyAudienceEnvelope(order('control-A', 11, 4999), current)).toBe('apply');
  });

  it('applies Session B after Session A on the audience display and rejects old Session A replays', () => {
    const display = getLiveSync('output');
    display.processIncoming({
      op: 'PROJECT',
      session: 'control-A',
      seq: 50,
      ts: 1000,
      messageId: 'control-A:50',
      state: state('Session A High Sequence', 1),
    });
    expect(getDisplayLatestState()?.sourceTitle).toBe('Session A High Sequence');

    display.processIncoming({
      op: 'UPDATE',
      session: 'control-B',
      seq: 1,
      ts: 2000,
      messageId: 'control-B:1',
      state: state('Session B Lower Sequence', 2),
    });
    expect(getDisplayLatestState()?.sourceTitle).toBe('Session B Lower Sequence');

    // Older Session A message (even with higher seq) cannot overwrite Session B.
    display.processIncoming({
      op: 'UPDATE',
      session: 'control-A',
      seq: 51,
      ts: 1500,
      messageId: 'control-A:51',
      state: state('Stale Session A', 3),
    });
    expect(getDisplayLatestState()?.sourceTitle).toBe('Session B Lower Sequence');

    // Duplicate Session B message is rejected (state unchanged).
    display.processIncoming({
      op: 'UPDATE',
      session: 'control-B',
      seq: 1,
      ts: 2000,
      messageId: 'control-B:1',
      state: state('Duplicate Should Not Apply', 4),
    });
    expect(getDisplayLatestState()?.sourceTitle).toBe('Session B Lower Sequence');
  });

  it('restores a newer persisted state from a different session with a lower sequence after reconnection', async () => {
    // Current accepted state is Session A seq 50; persisted latest is Session B seq 1.
    useAudienceOutputStore.setState({
      projectionActive: true,
      publishedState: state('Session A Current'),
      lastMessage: {
        session: 'control-A',
        seq: 50,
        ts: 1000,
        messageId: 'control-A:50',
      },
    });
    await persist('Session B Persisted Newer', 'control-B', 1, 2000);
    resetLiveSyncClients();
    useAudienceOutputStore.getState().setRelayConnected(true);
    await flush();
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe(
      'Session B Persisted Newer',
    );
    expect(useAudienceOutputStore.getState().lastMessage).toEqual({
      session: 'control-B',
      seq: 1,
      ts: 2000,
      messageId: 'control-B:1',
    });
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
  });

  it('does not let older persisted Session A state overwrite accepted Session B state', async () => {
    useAudienceOutputStore.setState({
      projectionActive: true,
      publishedState: state('Session B Current'),
      lastMessage: {
        session: 'control-B',
        seq: 1,
        ts: 2000,
        messageId: 'control-B:1',
      },
    });
    await persist('Session A Stale', 'control-A', 99, 1500);
    resetLiveSyncClients();
    useAudienceOutputStore.getState().setRelayConnected(true);
    await flush();
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Session B Current');
    expect(useAudienceOutputStore.getState().lastMessage?.session).toBe('control-B');
  });

  it('restores valid persisted state after reconnect and remains deterministic after reload', async () => {
    await persist('Restored After Reconnect', 'control-B', 4, 3000);
    resetLiveSyncClients();
    useAudienceOutputStore.setState({
      projectionActive: false,
      publishedState: null,
      lastMessage: null,
    });
    await useAudienceOutputStore.getState().restore();
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe(
      'Restored After Reconnect',
    );
    expect(useAudienceOutputStore.getState().lastMessage?.session).toBe('control-B');

    // Simulate control-panel reload: memory cleared, persisted state stays.
    resetAudienceOutputStore();
    resetLiveSyncClients();
    await useAudienceOutputStore.getState().restore();
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe(
      'Restored After Reconnect',
    );
    expect(useAudienceOutputStore.getState().lastMessage).toEqual({
      session: 'control-B',
      seq: 4,
      ts: 3000,
      messageId: 'control-B:4',
    });

    // A later session with a newer timestamp takes authority deterministically.
    await persist('Session C Newer', 'control-C', 1, 4000);
    resetAudienceOutputStore();
    resetLiveSyncClients();
    await useAudienceOutputStore.getState().restore();
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Session C Newer');
    expect(useAudienceOutputStore.getState().lastMessage?.session).toBe('control-C');
  });

  it('rejects duplicate persisted state during restore without changing accepted state', async () => {
    const accepted = state('Accepted State');
    useAudienceOutputStore.setState({
      publishedState: accepted,
      lastMessage: {
        session: 'control-B',
        seq: 7,
        ts: 5000,
        messageId: 'control-B:7',
      },
    });
    await persist('Duplicate Persisted', 'control-B', 7, 5000);
    resetLiveSyncClients();
    useAudienceOutputStore.getState().setRelayConnected(true);
    await flush();
    expect(useAudienceOutputStore.getState().publishedState).toBe(accepted);
    expect(useAudienceOutputStore.getState().lastMessage).toEqual({
      session: 'control-B',
      seq: 7,
      ts: 5000,
      messageId: 'control-B:7',
    });
  });
});
