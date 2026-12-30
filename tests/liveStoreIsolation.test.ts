import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { useAppStore } from '../src/store/appStore';
import {
  initAudienceOutput,
  resetAudienceOutputStore,
  useAudienceOutputStore,
} from '../src/store/audienceOutputStore';
import { initLive, useLiveStore } from '../src/store/liveStore';
import {
  initPreviewChannelBridge,
  preparePreview,
  projectSelected,
} from '../src/lib/live/previewBridge';
import { restoreControlPanelState } from '../src/lib/live/presentationRouting';
import { createSlide } from '../src/lib/slides/generate';
import {
  resetOutputDbHandleForTests,
  resetPersistedAudienceOutput,
} from '../src/lib/live/outputState';
import { getLiveSync, resetLiveSyncClients } from '../src/lib/live/sync';
import { resetAppStore, resetLiveStore } from './helpers';

let bridgeCleanup: (() => void) | null = null;

const flush = () => new Promise((resolve) => setTimeout(resolve, 30));

beforeEach(async () => {
  resetAudienceOutputStore();
  resetLiveSyncClients();
  await resetPersistedAudienceOutput();
  resetOutputDbHandleForTests();
  await resetAppStore();
  resetLiveStore();
  // Reproduce production operator initialization path.
  initAudienceOutput();
  initLive();
  bridgeCleanup = initPreviewChannelBridge();
  await restoreControlPanelState();
  await flush();
});

afterEach(() => {
  bridgeCleanup?.();
  bridgeCleanup = null;
  resetAudienceOutputStore();
  resetLiveSyncClients();
});

async function projectBiblePassage() {
  preparePreview({
    slides: [
      createSlide('scripture', {
        feature: 'bible',
        reference: 'John 3:16',
        body: 'For God so loved the world.',
      }),
    ],
    title: 'John 3:16',
    feature: 'bible',
    presentationKey: 'bible:john:3-16',
  });
  expect(projectSelected()).toBe(true);
  await flush();
  const output = useAudienceOutputStore.getState();
  expect(output.projectionActive).toBe(true);
  expect(output.publishedState?.slide?.reference).toBe('John 3:16');
  return output;
}

function expectOutputStillBible() {
  const output = useAudienceOutputStore.getState();
  expect(output.projectionActive).toBe(true);
  expect(output.outputCleared).toBe(false);
  expect(output.publishedState?.mode).toBe('live');
  expect(output.publishedState?.slide?.reference).toBe('John 3:16');
  expect(output.publishedState?.mode).not.toBe('hidden');
}

describe('Legacy LiveStore cannot publish or blank the audience output', () => {
  it('A. projects a Bible passage', async () => {
    const output = await projectBiblePassage();
    expect(output.publishedState?.mode).toBe('live');
    expect(useLiveStore.getState().mode).toBe('hidden');
  });

  it('B. changing the operator interface theme does not publish hidden legacy state or blank output', async () => {
    const before = await projectBiblePassage();
    const seqBefore = before.lastMessage?.seq;
    useAppStore.getState().setUiTheme('light');
    await flush();
    expectOutputStillBible();
    expect(useAudienceOutputStore.getState().lastMessage?.seq).toBe(seqBefore);
  });

  it('C. changing the Quick Actions preference does not publish or blank output', async () => {
    const before = await projectBiblePassage();
    const seqBefore = before.lastMessage?.seq;
    useAppStore.getState().updateSettings({ quickActionsOpen: false });
    await flush();
    expectOutputStillBible();
    expect(useAudienceOutputStore.getState().lastMessage?.seq).toBe(seqBefore);
  });

  it('D. changing a non-rendering setting does not publish or blank output', async () => {
    const before = await projectBiblePassage();
    const seqBefore = before.lastMessage?.seq;
    useAppStore.getState().updateObsSettings({ address: '127.0.0.2', port: 4456 });
    useAppStore.getState().updateSettings({ previewShowSample: false });
    await flush();
    expectOutputStillBible();
    expect(useAudienceOutputStore.getState().lastMessage?.seq).toBe(seqBefore);
  });

  it('E. changing announcements does not publish a hidden legacy state or blank output', async () => {
    await projectBiblePassage();
    useAppStore.getState().addAnnouncement({
      title: 'Urgent notice',
      description: 'Service update',
      urgent: true,
      scrollText: 'Urgent announcement',
      date: '',
      expiryDate: '',
    });
    await flush();
    expectOutputStillBible();
    expect(useAudienceOutputStore.getState().publishedState?.mode).toBe('live');
  });

  it('legitimate preview-rendering settings still update audience output while projection is active', async () => {
    const before = await projectBiblePassage();
    const seqBefore = before.lastMessage?.seq;
    useAppStore.getState().updateFeatureStyle('bible', { textColor: '#ff0000' });
    await flush();
    const after = useAudienceOutputStore.getState();
    expect(after.projectionActive).toBe(true);
    expect(after.publishedState?.slide?.featureStyle?.textColor).toBe('#ff0000');
    expect(after.lastMessage?.seq).toBeGreaterThan(seqBefore ?? 0);
  });

  it('legacy LiveStore mutations never reach the audience output', async () => {
    const before = await projectBiblePassage();
    const seqBefore = before.lastMessage?.seq;
    const publishedTitle = before.publishedState?.sourceTitle;
    useLiveStore
      .getState()
      .presentSlides([createSlide('title', { title: 'Legacy Hidden' })], 'Legacy Hidden');
    useLiveStore.getState().blank();
    useLiveStore.getState().refresh();
    await flush();
    const after = useAudienceOutputStore.getState();
    expect(after.projectionActive).toBe(true);
    expect(after.publishedState?.sourceTitle).toBe(publishedTitle);
    expect(after.publishedState?.mode).toBe('live');
    expect(after.lastMessage?.seq).toBe(seqBefore);
    // Legacy LiveStore local state still works for Settings/tests but is isolated.
    expect(useLiveStore.getState().sourceTitle).toBe('Legacy Hidden');
    expect(getLiveSync('operator').getLastPublishedEnvelope()?.state?.sourceTitle).toBe(
      publishedTitle,
    );
  });
});
