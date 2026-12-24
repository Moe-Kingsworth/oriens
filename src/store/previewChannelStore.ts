import { create } from 'zustand';
import type { LiveState, OutputMode } from '../types';
import { buildLiveState } from '../lib/live/buildLiveState';
import { defaultData } from '../lib/defaults';
import { publishPreviewState } from '../lib/live/previewChannel';
import { useAppStore } from './appStore';

export interface PreviewChannelState {
  mode: OutputMode;
  state: LiveState;
  /** True when the channel holds any prepared content (even hidden). */
  active: boolean;
  /** Publish a snapshot to the preview channel (never touches Live). */
  publish: (state: LiveState) => void;
  /** Clear the preview channel independently. */
  clear: () => void;
  /** Re-publish the current preview snapshot (e.g. settings change while editing). */
  refresh: () => void;
}

let revision = 0;

const emptyPreviewState: LiveState = buildLiveState({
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

/**
 * OBS Preview channel. Holds the content sent to the audience-facing output's
 * Preview (OBS Browser Source `#/output?view=preview`). Completely independent
 * of the Live channel: publishing or clearing Preview never changes Live, and
 * clearing Live never changes Preview.
 */
export const usePreviewChannelStore = create<PreviewChannelState>((set, get) => ({
  mode: 'hidden',
  state: emptyPreviewState,
  active: false,

  publish: (state) => {
    revision += 1;
    const next: LiveState = { ...state, revision };
    set({
      mode: next.mode,
      state: next,
      active: next.mode !== 'hidden' && Boolean(next.slide || next.lowerThird.visible),
    });
    publishPreviewState(next, useAppStore.getState().data.settings.relayUrl || null);
  },

  clear: () => {
    revision += 1;
    const settings = useAppStore.getState().data.settings;
    const next = buildLiveState({
      revision,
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
    set({ mode: 'hidden', state: next, active: false });
    publishPreviewState(next, useAppStore.getState().data.settings.relayUrl || null);
  },

  refresh: () => {
    const current = get();
    if (!current.active) return;
    revision += 1;
    const next: LiveState = { ...current.state, revision };
    set({ state: next });
    publishPreviewState(next, useAppStore.getState().data.settings.relayUrl || null);
  },
}));
