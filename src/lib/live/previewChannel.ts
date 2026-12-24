import type { LiveState } from '../../types';
import { getLiveSync } from './sync';

/**
 * Publish a Preview snapshot to the independent Preview channel that the
 * audience-facing output (`#/output?view=preview`) renders as OBS Preview.
 * Preview changes never modify the Live channel. OBS Studio controls the
 * transition from Preview to Program.
 */
export function publishPreviewState(state: LiveState, relayUrl?: string | null): void {
  if (relayUrl !== undefined) {
    getLiveSync('operator', relayUrl, 'preview').publish(state);
  } else {
    // Reuse whatever relay client the operator is already connected to.
    const existing = getLiveSync('operator', undefined, 'preview');
    existing.publish(state);
  }
}

/** Ask outputs to re-send the latest preview snapshot (e.g. late-opened OBS preview). */
export function requestPreviewState(relayUrl?: string | null): void {
  getLiveSync('operator', relayUrl ?? null, 'preview').requestState();
}
