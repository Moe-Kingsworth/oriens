import type { SyncChannel } from './sync';

/** Maximum deterministic OBS Preview source slots supported by ORIENS. */
export const MAX_PREVIEW_SLOTS = 10;

/** Channel rendered by a 1-based OBS Preview slot (`preview`, `preview:2` …). */
export function previewChannelForSlot(slot: number): SyncChannel {
  return slot <= 1 ? 'preview' : (`preview:${slot}` as SyncChannel);
}

/** Parse a Preview channel into its 1-based slot, or null for non-preview channels. */
export function previewSlotForChannel(channel: string | null | undefined): number | null {
  if (!channel) return null;
  if (channel === 'preview') return 1;
  const match = /^preview:(\d+)$/.exec(channel);
  if (!match) return null;
  const slot = Number(match[1]);
  return Number.isInteger(slot) && slot >= 2 ? slot : null;
}

export interface PreviewSlotSelectionInput {
  /** Channel currently rendered by the OBS Program source (never selected). */
  programChannel?: string | null;
  /** Additional channels that belong to OBS Program and must not be selected. */
  programChannels?: Iterable<string>;
  /** Slots whose Preview scene/source cannot be safely used (e.g. Program scope or ownership conflict). */
  unavailableSlots?: Iterable<number>;
  /** Preferred maximum slot count (bounded to MAX_PREVIEW_SLOTS). */
  maxSlots?: number;
}

/**
 * Single authoritative Preview slot selector shared by the routing layer and
 * the OBS controller. It always picks the lowest safe slot whose channel is
 * not displayed in OBS Program, which allows previously promoted slots to be
 * reused once OBS Program no longer displays them.
 */
export function selectPreviewSlot(input: PreviewSlotSelectionInput = {}): number {
  const maxSlots = Math.max(
    1,
    Math.min(MAX_PREVIEW_SLOTS, Math.floor(input.maxSlots ?? MAX_PREVIEW_SLOTS)),
  );
  const blockedChannels = new Set<string>();
  if (input.programChannel) blockedChannels.add(input.programChannel);
  for (const channel of input.programChannels ?? []) {
    if (channel) blockedChannels.add(channel);
  }
  const unavailable = new Set<number>();
  for (const slot of input.unavailableSlots ?? []) {
    if (Number.isInteger(slot)) unavailable.add(slot);
  }
  for (let slot = 1; slot <= maxSlots; slot += 1) {
    if (unavailable.has(slot)) continue;
    if (blockedChannels.has(previewChannelForSlot(slot))) continue;
    return slot;
  }
  throw new Error('No safe OBS Preview slot is available outside the OBS Program channel.');
}

/** True when the given channel can safely receive preview content. */
export function isSafePreviewChannel(
  channel: string | null | undefined,
  programChannel: string | null | undefined,
): boolean {
  const slot = previewSlotForChannel(channel);
  return slot !== null && !(programChannel && channel === programChannel);
}
