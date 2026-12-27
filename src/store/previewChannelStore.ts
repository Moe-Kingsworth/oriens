import { create } from 'zustand';
import type { LiveState, OutputMode } from '../types';
import { buildLiveState } from '../lib/live/buildLiveState';
import { defaultData } from '../lib/defaults';
import { publishPreviewState } from '../lib/live/previewChannel';
import { getLatestPublishedState, isPreviewChannel, type SyncChannel } from '../lib/live/sync';
import { previewChannelForSlot } from '../lib/live/programChannels';
import { useAppStore } from './appStore';

export interface PreviewChannelState {
  mode: OutputMode;
  state: LiveState;
  /** True when the channel holds any prepared content (even hidden). */
  active: boolean;
  /** Slot (1-based) of the active OBS Preview channel. */
  previewSlot: number;
  /** State per Preview channel (`preview`, `preview:2` …). */
  channels: Record<string, LiveState>;
  /** Publish a snapshot to the current Preview channel (never touches Live). */
  publish: (state: LiveState) => void;
  /** Clear the current Preview channel independently. */
  clear: () => void;
  /** Re-publish the current preview snapshot (e.g. settings change while editing). */
  refresh: () => void;
  /** Switch which Preview slot receives updates (after a Studio Mode transition). */
  setPreviewSlot: (slot: number, relayUrl?: string | null) => void;
  /** Publish a snapshot to a specific channel key. */
  publishToChannel: (channel: SyncChannel, state: LiveState) => void;
}

let revision = 0;

function emptyState(revisionValue: number): LiveState {
  const settings = useAppStore.getState().data.settings;
  return buildLiveState({
    revision: revisionValue,
    mode: 'hidden',
    presentationMode: 'fullscreen',
    slide: null,
    index: 0,
    total: 0,
    sourceTitle: '',
    contentKey: '',
    lowerThird: { visible: false, name: '', title: '', description: '' },
    settings,
    announcements: [],
    media: [],
  });
}

const emptyPreviewState = buildLiveState({
  revision: 0,
  mode: 'hidden',
  presentationMode: 'fullscreen',
  slide: null,
  index: 0,
  total: 0,
  sourceTitle: '',
  contentKey: '',
  lowerThird: { visible: false, name: '', title: '', description: '' },
  settings: defaultData().settings,
  announcements: [],
  media: [],
  now: 0,
});

function activeFor(state: LiveState): boolean {
  return state.mode !== 'hidden' && Boolean(state.slide || state.lowerThird.visible);
}

function channelKey(slot: number): SyncChannel {
  return previewChannelForSlot(slot);
}

/**
 * OBS Preview channel. Holds the content sent to the audience-facing output's
 * Preview (OBS Browser Source `#/output?view=preview`). Completely independent
 * of the Live channel and of other Preview slots: publishing or clearing one
 * Preview slot never changes Live or the content of another slot.
 */
export const usePreviewChannelStore = create<PreviewChannelState>((set, get) => ({
  mode: 'hidden',
  state: emptyPreviewState,
  active: false,
  previewSlot: 1,
  channels: {},

  publish: (state) => {
    revision += 1;
    const next: LiveState = { ...state, revision };
    const key = channelKey(get().previewSlot);
    set((current) => ({
      mode: next.mode,
      state: next,
      active: activeFor(next),
      channels: { ...current.channels, [key]: next },
    }));
    publishPreviewState(next, useAppStore.getState().data.settings.relayUrl || null, key);
  },

  publishToChannel: (channel, state) => {
    revision += 1;
    const next: LiveState = { ...state, revision };
    set((current) => ({
      channels: { ...current.channels, [channel]: next },
    }));
    publishPreviewState(next, useAppStore.getState().data.settings.relayUrl || null, channel);
  },

  clear: () => {
    revision += 1;
    const next = emptyState(revision);
    const key = channelKey(get().previewSlot);
    set((current) => {
      const channels = { ...current.channels };
      delete channels[key];
      return { mode: 'hidden', state: next, active: false, channels };
    });
    publishPreviewState(next, useAppStore.getState().data.settings.relayUrl || null, key);
  },

  refresh: () => {
    const current = get();
    if (!current.active) return;
    revision += 1;
    const next: LiveState = { ...current.state, revision };
    const key = channelKey(current.previewSlot);
    set({ state: next, channels: { ...current.channels, [key]: next } });
    publishPreviewState(next, useAppStore.getState().data.settings.relayUrl || null, key);
  },

  setPreviewSlot: (slot, relayUrl) => {
    const nextSlot = Math.max(1, Math.min(10, Math.floor(slot)));
    const existing = getLatestPublishedState(channelKey(nextSlot));
    const state = existing ?? emptyState(++revision);
    set({ previewSlot: nextSlot, state, mode: state.mode, active: activeFor(state) });
    // Re-send the latest prepared snapshot for that slot so a newly displayed
    // Preview source renders the prepared content immediately (read-only
    // content update; never changes scenes or triggers a transition).
    if (existing) {
      publishPreviewState(
        existing,
        relayUrl ?? (useAppStore.getState().data.settings.relayUrl || null),
        channelKey(nextSlot),
      );
    }
  },
}));

/** True for supported Preview channel keys. */
export function isPreviewSyncChannel(channel: string): boolean {
  return isPreviewChannel(channel as SyncChannel);
}
