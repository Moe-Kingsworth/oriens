import type { LiveState } from '../../types';
import { getLiveSync, type SyncChannel } from './sync';

/**
 * Publish a Preview snapshot to an independent Preview channel that the
 * audience-facing output (`#/output?view=preview`) renders as OBS Preview.
 * Preview changes never modify the Live channel or another Preview slot.
 * OBS Studio controls the transition from Preview to Program.
 */
export function publishPreviewState(
  state: LiveState,
  relayUrl?: string | null,
  channel: SyncChannel = 'preview',
): void {
  if (relayUrl !== undefined) {
    getLiveSync('operator', relayUrl, channel).publish(state);
  } else {
    // Reuse whatever relay client the operator is already connected to.
    const existing = getLiveSync('operator', undefined, channel);
    existing.publish(state);
  }
}

/** Ask outputs to re-send the latest preview snapshot (e.g. late-opened OBS preview). */
export function requestPreviewState(
  relayUrl?: string | null,
  channel: SyncChannel = 'preview',
): void {
  getLiveSync('operator', relayUrl ?? null, channel).requestState();
}
