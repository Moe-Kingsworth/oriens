import type { LiveState } from '../../types';
import { getLiveSync, type SyncChannel } from './sync';
import { previewChannelForSlot } from './previewSlotSelection';

export { previewChannelForSlot };
export {
  MAX_PREVIEW_SLOTS,
  selectPreviewSlot,
  previewSlotForChannel,
  isSafePreviewChannel,
} from './previewSlotSelection';

/**
 * Channel assignment for OBS presentation sources.
 *
 * The Program Browser Source uses `#/output` (the canonical `live` channel).
 * The first OBS Preview source uses `#/output?view=preview` (`preview`).
 * After OBS Studio's native Preview-to-Program transition swaps the scenes,
 * that preview source becomes OBS Program; the operator promotes its channel
 * to Program updates and allocates the next preview slot for future preview.
 */
let promotedChannel: SyncChannel | null = null;
/** True once this operator session has observed a connected OBS WebSocket. */
let obsConnectionSeen = false;

const DECKS_STORAGE_KEY = 'oriens-presentation-decks';
const MAX_PERSISTED_DECKS = 25;

/** Full slide decks by presentation identity (single-slide snapshots omit the deck). */
const presentationDecks = new Map<string, import('../../types').Slide[]>();

function readStoredDecks(): Record<string, import('../../types').Slide[]> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(DECKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, import('../../types').Slide[]>;
  } catch {
    return {};
  }
}

function persistDecks(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const entries = [...presentationDecks.entries()].slice(-MAX_PERSISTED_DECKS);
    localStorage.setItem(DECKS_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    /* storage quota or unavailable: in-memory deck remains usable */
  }
}

export function registerPresentationDeck(
  key: string | null | undefined,
  slides: import('../../types').Slide[] | null | undefined,
): void {
  if (!key || !slides || slides.length === 0) return;
  presentationDecks.set(key, slides);
  persistDecks();
}

export function getPresentationDeck(key: string | null | undefined) {
  if (!key) return null;
  const inMemory = presentationDecks.get(key);
  if (inMemory && inMemory.length > 0) return inMemory;
  const stored = readStoredDecks()[key];
  if (Array.isArray(stored) && stored.length > 0) {
    presentationDecks.set(key, stored);
    return stored;
  }
  return null;
}

export function clearProgramChannels(): void {
  promotedChannel = null;
  obsConnectionSeen = false;
  presentationDecks.clear();
  resetPreviewSafety();
}

export function clearProgramChannelStorage(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(DECKS_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function noteObsConnectionStatus(status: string): void {
  if (status === 'connected') obsConnectionSeen = true;
}

export function getObsConnectionSeen(): boolean {
  return obsConnectionSeen;
}

export interface PreviewSafetySnapshot {
  obsStatus: string;
  programChannel: string | null;
  programChannelVerified: boolean;
  previewTargetSlot: number;
  previewUnavailableSlots: number[];
  relayConnected: boolean;
}

let safety: PreviewSafetySnapshot = {
  obsStatus: 'disconnected',
  programChannel: null,
  programChannelVerified: false,
  previewTargetSlot: 0,
  previewUnavailableSlots: [],
  relayConnected: false,
};

export function updatePreviewSafety(patch: Partial<PreviewSafetySnapshot>): void {
  safety = { ...safety, ...patch };
  if (safety.obsStatus === 'connected') obsConnectionSeen = true;
}

export function getPreviewSafety(): PreviewSafetySnapshot & { obsConnectionSeen: boolean } {
  return { ...safety, obsConnectionSeen };
}

export function resetPreviewSafety(): void {
  safety = {
    obsStatus: 'disconnected',
    programChannel: null,
    programChannelVerified: false,
    previewTargetSlot: 0,
    previewUnavailableSlots: [],
    relayConnected: false,
  };
}

/**
 * Returns an operator-facing reason when publishing new Preview content to a
 * channel is unsafe, or null when publication is allowed. Clearing a channel
 * is also guarded by callers when the channel may be displayed in Program.
 */
export function getPreviewPublicationBlockReason(channel?: string | null): string | null {
  const state = safety;
  if (state.obsStatus === 'connected') {
    if (!state.programChannelVerified) {
      return 'OBS Program channel cannot be verified. Preview preparation is unavailable until OBS reconnects and the Preview channel is verified again.';
    }
    if (channel && state.programChannel && channel === state.programChannel) {
      return 'Refusing to publish Preview to the channel currently displayed in OBS Program. Preview preparation is unavailable until the Preview channel is verified again.';
    }
    return null;
  }
  if (state.obsStatus === 'connecting' || state.obsStatus === 'reconnecting') {
    return 'OBS connection is not verified. Preview preparation is unavailable until OBS reconnects and the Preview channel is verified again.';
  }
  if (obsConnectionSeen) {
    return 'OBS WebSocket disconnected. Preview preparation is unavailable until OBS reconnects and the Preview channel is verified again.';
  }
  if (channel && state.programChannel && channel === state.programChannel) {
    return 'Refusing to publish Preview to the channel currently displayed in OBS Program.';
  }
  return null;
}

/**
 * Routing safety gate for all presentation content updates. When OBS has been
 * connected, content updates fail closed until the OBS connection and Program
 * channel are verified again; standalone browser sessions remain available.
 */
export function getPresentationRoutingBlockReason(): string | null {
  const state = safety;
  if (state.obsStatus === 'connected') {
    if (!state.programChannelVerified) {
      return 'OBS Program channel cannot be verified. Preview preparation is unavailable until OBS reconnects and the Preview channel is verified again.';
    }
    return null;
  }
  if (state.obsStatus === 'connecting' || state.obsStatus === 'reconnecting') {
    return 'OBS connection is not verified. Preview preparation is unavailable until OBS reconnects and the Preview channel is verified again.';
  }
  if (obsConnectionSeen) {
    return 'OBS WebSocket disconnected. Preview preparation is unavailable until OBS reconnects and the Preview channel is verified again.';
  }
  return null;
}

/** True when the given channel is known to be displayed in OBS Program. */
export function isProgramChannel(channel: string | null | undefined): boolean {
  return Boolean(channel && safety.programChannel && channel === safety.programChannel);
}

export function setPromotedProgramChannel(channel: SyncChannel | null): void {
  promotedChannel = channel && channel !== 'live' ? channel : null;
}

export function getPromotedProgramChannel(): SyncChannel | null {
  return promotedChannel;
}

/**
 * Publish a live/Program state to the canonical live channel and, when OBS
 * Program currently displays a promoted Preview source, to that channel too.
 * This updates content inside the source already shown in Program; it never
 * changes scenes or triggers an OBS transition.
 */
export function publishProgramLiveState(
  state: LiveState,
  relayUrl: string | null | undefined,
): void {
  const channels: SyncChannel[] = ['live'];
  if (promotedChannel && promotedChannel !== 'live') channels.push(promotedChannel);
  for (const channel of channels) {
    const client = getLiveSync('operator', relayUrl ?? null, channel);
    client.publish(state);
  }
}
