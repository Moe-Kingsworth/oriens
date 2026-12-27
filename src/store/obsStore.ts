import { create } from 'zustand';
import type { ObsSettings } from '../types';
import { ObsController, type ObsSnapshot } from '../lib/obs/controller';
import { createObsSocket } from '../lib/obs/obsSocket';
import { getOutputUrl, getPreviewOutputUrl, getPreviewOutputUrlForSlot } from '../lib/output';
import { useAppStore } from './appStore';
import { reconcileProgramPresentation } from '../lib/live/presentationRouting';
import { updatePreviewSafety, noteObsConnectionStatus } from '../lib/live/programChannels';
import {
  ensureSafePreviewSlot,
  isActivePreviewSlotSafe,
  syncPreviewChannel,
  syncPreviewSafetyFromObs,
} from '../lib/live/presentationRouting';
import { usePreviewChannelStore } from './previewChannelStore';
import { hasPreviewContent, usePreviewStore } from './previewStore';

export { getOutputUrl, getPreviewOutputUrl, getPreviewOutputUrlForSlot };

interface ObsStore extends ObsSnapshot {
  connect: (settings?: ObsSettings) => Promise<void>;
  disconnect: () => Promise<void>;
  /** Create/update the Preview browser source in a verified Preview-only scene. */
  ensurePreviewSource: () => Promise<boolean>;
  /** Reload the Preview browser source contents (never touches Program). */
  refreshPreviewSource: () => Promise<boolean>;
  /** Refresh read-only Program/Preview identity information from OBS. */
  refreshProgramState: () => Promise<string | null>;
  clearMessage: () => void;
}

let controller: ObsController | null = null;

function getController(): ObsController {
  if (!controller) {
    controller = new ObsController({
      createSocket: createObsSocket,
      onChange: (snapshot) => {
        useObsStore.setState(snapshot);
        noteObsConnectionStatus(snapshot.status);
        // Keep the shared routing safety state in sync with OBS status and
        // the read-only Program channel inspection. When OBS is connected but
        // the Program channel is unverified, routing fails closed.
        updatePreviewSafety({
          obsStatus: snapshot.status,
          programChannel: snapshot.programOutputChannel,
          programChannelVerified: snapshot.programChannelVerified,
          previewTargetSlot: snapshot.previewTargetSlot,
          previewUnavailableSlots: snapshot.previewUnavailableSlots,
        });
        // Adopt the OBS Program presentation identity after external scene
        // changes/transitions (read-only; never triggers a transition).
        reconcileProgramPresentation();
        // Agreement between routing and OBS controller on the active Preview slot.
        if (
          snapshot.status === 'connected' &&
          snapshot.programChannelVerified &&
          snapshot.previewTargetSlot > 0
        ) {
          const changed = ensureSafePreviewSlot();
          if (isActivePreviewSlotSafe()) {
            usePreviewChannelStore.getState().setError(null);
            // A prepared presentation must reach the Browser Source actually
            // configured in OBS Preview, including after slot moves or OBS
            // recovery. Deduplication prevents redundant updates.
            if (changed || hasPreviewContent(usePreviewStore.getState())) {
              syncPreviewChannel();
            }
          }
        } else if (snapshot.status === 'connected' && !snapshot.programChannelVerified) {
          ensureSafePreviewSlot();
        }
      },
    });
  }
  return controller;
}

function applyOutputInfo(): void {
  const { data } = useAppStore.getState();
  getController().setOutputInfo({
    outputUrl: getOutputUrl(data.settings.relayUrl),
    previewUrl: getPreviewOutputUrl(data.settings.relayUrl),
    width: data.settings.display.width,
    height: data.settings.display.height,
  });
}

export const useObsStore = create<ObsStore>((set) => ({
  status: 'disconnected',
  error: null,
  sceneName: null,
  obsVersion: null,
  studioModeEnabled: null,
  previewSceneName: null,
  previewSourceReady: false,
  programOutputChannel: null,
  programChannelVerified: false,
  previewChannels: [],
  previewTargetSlot: 0,
  previewUnavailableSlots: [],
  lastMessage: null,

  connect: async (settings) => {
    const { data } = useAppStore.getState();
    const obs = settings ?? data.settings.obs;
    const { display } = data.settings;
    await getController().connect({
      ...obs,
      outputUrl: getOutputUrl(data.settings.relayUrl),
      previewUrl: getPreviewOutputUrl(data.settings.relayUrl),
      width: display.width,
      height: display.height,
    });
    syncPreviewSafetyFromObs();
  },

  disconnect: async () => {
    await getController().disconnect();
    syncPreviewSafetyFromObs();
  },

  ensurePreviewSource: async () => {
    applyOutputInfo();
    return getController().ensurePreviewSource();
  },

  refreshPreviewSource: async () => {
    applyOutputInfo();
    return getController().refreshPreviewSource();
  },

  refreshProgramState: async () => {
    return getController().refreshProgramState();
  },

  clearMessage: () => set({ error: null, lastMessage: null }),
}));

/** Used by tests to inject a controller. */
export function setObsControllerForTests(next: ObsController | null): void {
  controller = next;
}

// Keep routing safety synced even when the OBS store is updated directly
// (tests, persisted store hydration or future non-controller updates).
useObsStore.subscribe((state, prev) => {
  if (
    state.status === prev.status &&
    state.programOutputChannel === prev.programOutputChannel &&
    state.programChannelVerified === prev.programChannelVerified &&
    state.previewTargetSlot === prev.previewTargetSlot &&
    state.previewUnavailableSlots === prev.previewUnavailableSlots
  ) {
    return;
  }
  noteObsConnectionStatus(state.status);
  updatePreviewSafety({
    obsStatus: state.status,
    programChannel: state.programOutputChannel,
    programChannelVerified: state.programChannelVerified,
    previewTargetSlot: state.previewTargetSlot,
    previewUnavailableSlots: state.previewUnavailableSlots ?? [],
  });
  reconcileProgramPresentation();
  if (state.status === 'connected' && state.programChannelVerified && state.previewTargetSlot > 0) {
    const changed = ensureSafePreviewSlot();
    if (isActivePreviewSlotSafe()) {
      usePreviewChannelStore.getState().setError(null);
      if (changed || hasPreviewContent(usePreviewStore.getState())) {
        syncPreviewChannel();
      }
    }
  } else if (state.status === 'connected' && !state.programChannelVerified) {
    ensureSafePreviewSlot();
  }
});
