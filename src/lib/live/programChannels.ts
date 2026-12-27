import type { LiveState } from '../../types';
import { getLiveSync, type SyncChannel } from './sync';

/**
 * Channel assignment for OBS presentation sources.
 *
 * The Program Browser Source uses `#/output` (the canonical `live` channel).
 * The first OBS Preview source uses `#/output?view=preview` (`preview`).
 * After OBS Studio's native Preview-to-Program transition swaps the scenes,
 * that preview source becomes OBS Program; the operator promotes its channel
 * to Program updates and allocates the next preview slot for future preview.
 */
export function previewChannelForSlot(slot: number): SyncChannel {
  return slot <= 1 ? 'preview' : (`preview:${slot}` as SyncChannel);
}

let promotedChannel: SyncChannel | null = null;

/** Full slide decks by presentation identity (single-slide snapshots omit the deck). */
const presentationDecks = new Map<string, import('../../types').Slide[]>();

export function registerPresentationDeck(
  key: string | null | undefined,
  slides: import('../../types').Slide[] | null | undefined,
): void {
  if (!key || !slides || slides.length === 0) return;
  presentationDecks.set(key, slides);
}

export function getPresentationDeck(key: string | null | undefined) {
  if (!key) return null;
  return presentationDecks.get(key) ?? null;
}

export function clearProgramChannels(): void {
  promotedChannel = null;
  presentationDecks.clear();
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
