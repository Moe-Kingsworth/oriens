import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { useAppStore } from '../src/store/appStore';
import { usePreviewStore } from '../src/store/previewStore';
import {
  initAudienceOutput,
  resetAudienceOutputStore,
  useAudienceOutputStore,
} from '../src/store/audienceOutputStore';
import { initLive } from '../src/store/liveStore';
import {
  initPreviewChannelBridge,
  navigatePrepared,
  prepareContent,
  preparePreview,
  prepareSpeakerPreview,
  projectSelected,
  stopProjection,
} from '../src/lib/live/previewBridge';
import { restoreControlPanelState } from '../src/lib/live/presentationRouting';
import { createSlide } from '../src/lib/slides/generate';
import {
  resetOutputDbHandleForTests,
  resetPersistedAudienceOutput,
} from '../src/lib/live/outputState';
import {
  getDisplayLatestState,
  getLatestPublishedEnvelope,
  getLiveSync,
  resetLiveSyncClients,
} from '../src/lib/live/sync';
import { resetAppStore, resetLiveStore } from './helpers';

let bridgeCleanup: (() => void) | null = null;
let ackCleanup: (() => void) | null = null;

const flush = () => new Promise((resolve) => setTimeout(resolve, 30));

beforeEach(async () => {
  resetAudienceOutputStore();
  resetLiveSyncClients();
  await resetPersistedAudienceOutput();
  resetOutputDbHandleForTests();
  await resetAppStore();
  resetLiveStore();
  // Reproduce production initialization path.
  initAudienceOutput();
  initLive();
  bridgeCleanup = initPreviewChannelBridge();
  getLiveSync('output');
  await restoreControlPanelState();
  await flush();
});

afterEach(() => {
  ackCleanup?.();
  ackCleanup = null;
  bridgeCleanup?.();
  bridgeCleanup = null;
  resetAudienceOutputStore();
  resetLiveSyncClients();
});

function sequence(): number {
  return getLatestPublishedEnvelope()?.envelope.seq ?? 0;
}

async function waitForDelivery() {
  await flush();
  expect(useAudienceOutputStore.getState().delivered).toBe(true);
}

describe('Single canonical automatic publication path', () => {
  it('publishes exactly once for a content selection with the production preview bridge active', async () => {
    preparePreview({
      slides: [createSlide('title', { title: 'Initial' })],
      title: 'Initial',
      feature: 'prayers',
      presentationKey: 'prayer:p1',
    });
    expect(sequence()).toBe(0);
    expect(projectSelected()).toBe(true);
    await waitForDelivery();
    const afterProject = sequence();

    const result = preparePreview({
      slides: [createSlide('title', { title: 'Second Item' })],
      title: 'Second Item',
      feature: 'prayers',
      presentationKey: 'prayer:p2',
    });
    const afterSelection = sequence();
    expect(afterSelection - afterProject).toBe(1);
    expect(result.published).toBe(true);
    expect(result.destination).toBe('audience');
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Second Item');
    await waitForDelivery();
    expect(getDisplayLatestState()?.sourceTitle).toBe('Second Item');
  });

  it('publishes exactly once for speaker preview changes', async () => {
    preparePreview({
      slides: [createSlide('title', { title: 'Base' })],
      title: 'Base',
      feature: 'prayers',
    });
    expect(projectSelected()).toBe(true);
    await waitForDelivery();
    const before = sequence();

    prepareSpeakerPreview(
      { name: 'Pastor Ada', title: 'Lead Pastor', description: 'Speaker' },
      'speaker-1',
    );
    expect(sequence() - before).toBe(1);
    expect(useAudienceOutputStore.getState().publishedState?.lowerThird.kind).toBe('speaker');
    expect(useAudienceOutputStore.getState().publishedState?.lowerThird.name).toBe('Pastor Ada');
    await waitForDelivery();

    const beforeEdit = sequence();
    prepareSpeakerPreview(
      { name: 'Pastor Grace', title: 'Lead Pastor', description: 'Speaker' },
      'speaker-1',
    );
    expect(sequence() - beforeEdit).toBe(1);
    expect(useAudienceOutputStore.getState().publishedState?.lowerThird.name).toBe('Pastor Grace');
    await waitForDelivery();
  });

  it('publishes exactly once for format changes including the Quick Actions flow', async () => {
    preparePreview({
      slides: [createSlide('content', { title: 'Prayer Line', body: 'Prayer body' })],
      title: 'Prayer',
      feature: 'prayers',
      format: 'fullscreen',
      presentationKey: 'prayer:p1',
    });
    expect(projectSelected()).toBe(true);
    await waitForDelivery();
    const before = sequence();

    // Mirror PreviewQuickActions: setFormat() followed by prepareContent().
    const current = usePreviewStore.getState();
    usePreviewStore.getState().setFormat('lower-third');
    const result = prepareContent({
      slides: current.slides,
      title: current.title,
      feature: current.feature,
      format: 'lower-third',
      index: current.index,
      sourceId: current.sourceId,
      presentationKey: current.presentationKey,
      deck: current.slides,
    });
    expect(sequence() - before).toBe(1);
    expect(result.published).toBe(true);
    expect(useAudienceOutputStore.getState().publishedState?.presentationMode).toBe('lower-third');
    await waitForDelivery();
  });

  it('publishes exactly once for slide navigation', async () => {
    preparePreview({
      slides: [
        createSlide('content', { title: 'One', body: 'First body' }),
        createSlide('content', { title: 'Two', body: 'Second body' }),
      ],
      title: 'Deck',
      feature: 'prayers',
      format: 'fullscreen',
      presentationKey: 'prayer:p1',
    });
    expect(projectSelected()).toBe(true);
    await waitForDelivery();
    const before = sequence();

    navigatePrepared(1);
    expect(sequence() - before).toBe(1);
    expect(useAudienceOutputStore.getState().publishedState?.slide?.title).toBe('Two');
    expect(useAudienceOutputStore.getState().publishedState?.index).toBe(1);
    await waitForDelivery();
  });

  it('publishes exactly once for inline slide editing', async () => {
    const original = createSlide('content', { title: 'Original', body: 'Original body' });
    preparePreview({
      slides: [original],
      title: 'Editable',
      feature: 'prayers',
      format: 'fullscreen',
      presentationKey: 'prayer:p1',
    });
    expect(projectSelected()).toBe(true);
    await waitForDelivery();
    const before = sequence();

    usePreviewStore
      .getState()
      .updateSlides([{ ...original, title: 'Edited', body: 'Edited body' }]);
    expect(sequence() - before).toBe(1);
    expect(useAudienceOutputStore.getState().publishedState?.slide?.title).toBe('Edited');
    // A subsequent preparePreview with the same edited content must dedupe.
    const result = preparePreview({
      slides: usePreviewStore.getState().slides,
      title: 'Editable',
      feature: 'prayers',
      format: 'fullscreen',
      presentationKey: 'prayer:p1',
    });
    expect(sequence() - before).toBe(1);
    expect(result.published).toBe(true);
    await waitForDelivery();
  });

  it('does not unnecessarily reset delivery acknowledgement via duplicate publications', async () => {
    const client = getLiveSync('operator');
    const acks: string[] = [];
    ackCleanup = client.onAck((ack) => acks.push(ack.messageId));
    preparePreview({
      slides: [createSlide('title', { title: 'Initial Ack' })],
      title: 'Initial Ack',
      feature: 'prayers',
    });
    expect(projectSelected()).toBe(true);
    await waitForDelivery();
    const firstMessage = client.getLastPublishedEnvelope()!;
    expect(acks).toContain(firstMessage.messageId);

    const before = sequence();
    preparePreview({
      slides: [createSlide('title', { title: 'Second Ack' })],
      title: 'Second Ack',
      feature: 'prayers',
    });
    expect(sequence() - before).toBe(1);
    await waitForDelivery();
    const secondMessage = client.getLastPublishedEnvelope()!;
    expect(secondMessage.seq).toBe(firstMessage.seq + 1);
    // Only the two real publications were acknowledged; no third message was
    // created by a duplicate publication, so the acknowledgement was not reset
    // to a spurious message.
    expect(new Set(acks)).toEqual(new Set([firstMessage.messageId, secondMessage.messageId]));
    expect(useAudienceOutputStore.getState().lastAck?.messageId).toBe(secondMessage.messageId);
    expect(acks.filter((id) => id === secondMessage.messageId).length).toBeGreaterThan(0);
  });

  it('does not publish before Project when the preview bridge is active', async () => {
    const result = preparePreview({
      slides: [createSlide('title', { title: 'Preview Only' })],
      title: 'Preview Only',
      feature: 'prayers',
    });
    expect(result.published).toBe(false);
    expect(result.destination).toBe('preview');
    expect(sequence()).toBe(0);
    expect(useAudienceOutputStore.getState().projectionActive).toBe(false);
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
  });
});

describe('Announcement changes observed by the preview bridge', () => {
  it('updates the audience output ticker while projecting and preserves output after Stop', async () => {
    useAppStore.getState().updateTickerSettings({ enabled: true, includeUrgent: true, text: '' });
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
    await waitForDelivery();
    expect(useAudienceOutputStore.getState().publishedState?.ticker.enabled).toBe(true);
    const beforeAnnouncement = sequence();

    useAppStore.getState().addAnnouncement({
      title: 'Urgent Prayer',
      description: 'Prayer meeting tonight',
      urgent: true,
      scrollText: 'Urgent prayer tonight at 7 PM',
      date: '',
      expiryDate: '',
    });
    await flush();
    expect(sequence()).toBe(beforeAnnouncement + 1);
    expect(useAudienceOutputStore.getState().publishedState?.ticker.text).toContain(
      'Urgent prayer tonight at 7 PM',
    );
    expect(getDisplayLatestState()?.ticker.text).toContain('Urgent prayer tonight at 7 PM');
    await waitForDelivery();

    stopProjection();
    await flush();
    const stoppedSeq = sequence();
    const stoppedTicker = useAudienceOutputStore.getState().publishedState?.ticker.text;
    expect(stoppedTicker).toContain('Urgent prayer tonight at 7 PM');

    // Change announcements while projection is inactive: output unchanged.
    const latest = useAppStore
      .getState()
      .data.announcements.find((entry) => entry.title === 'Urgent Prayer')!;
    useAppStore.getState().updateAnnouncement(latest.id, {
      scrollText: 'Changed while projection is stopped',
    });
    await flush();
    expect(sequence()).toBe(stoppedSeq);
    expect(useAudienceOutputStore.getState().publishedState?.ticker.text).toBe(stoppedTicker);
    expect(getDisplayLatestState()?.ticker.text).toBe(stoppedTicker);
  });

  it('does not publish announcement changes when projection has never been active', async () => {
    useAppStore.getState().updateTickerSettings({ enabled: true, includeUrgent: true, text: '' });
    preparePreview({
      slides: [createSlide('title', { title: 'Preview Only' })],
      title: 'Preview Only',
      feature: 'prayers',
    });
    useAppStore.getState().addAnnouncement({
      title: 'Urgent',
      description: 'Notice',
      urgent: true,
      scrollText: 'Not projected yet',
      date: '',
      expiryDate: '',
    });
    await flush();
    expect(sequence()).toBe(0);
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
  });

  it('updates the projected ticker from the published output when the internal preview was cleared', async () => {
    useAppStore.getState().updateTickerSettings({ enabled: true, includeUrgent: true, text: '' });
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
    await waitForDelivery();

    // Simulates navigating to another workspace, which clears the internal
    // preview while projection remains active.
    usePreviewStore.getState().clearPreview();
    expect(useAudienceOutputStore.getState().publishedState?.slide?.reference).toBe('John 3:16');
    const before = sequence();

    useAppStore.getState().addAnnouncement({
      title: 'Cleared Preview Ticker',
      description: 'Notice',
      urgent: true,
      scrollText: 'Ticker updates with cleared preview',
      date: '',
      expiryDate: '',
    });
    await flush();
    expect(sequence()).toBe(before + 1);
    const published = useAudienceOutputStore.getState().publishedState;
    expect(published?.slide?.reference).toBe('John 3:16');
    expect(published?.ticker.text).toContain('Ticker updates with cleared preview');
    expect(getDisplayLatestState()?.ticker.text).toContain('Ticker updates with cleared preview');
    await waitForDelivery();

    stopProjection();
    await flush();
    const stoppedSeq = sequence();
    const stoppedTicker = useAudienceOutputStore.getState().publishedState?.ticker.text;
    const latest = useAppStore
      .getState()
      .data.announcements.find((entry) => entry.title === 'Cleared Preview Ticker')!;
    useAppStore.getState().updateAnnouncement(latest.id, {
      scrollText: 'Changed after stop with cleared preview',
    });
    await flush();
    expect(sequence()).toBe(stoppedSeq);
    expect(useAudienceOutputStore.getState().publishedState?.ticker.text).toBe(stoppedTicker);
  });
});
