import type { LiveState } from '../../types';

const EMPTY_FINGERPRINT = 'preview:empty';

/**
 * Stable fingerprint of everything that affects rendered audience content.
 * Volatile transport fields (revision, updatedAt, contentKey) are excluded so
 * re-preparing identical content never causes a redundant publish, while edits
 * to text, headings, references, formatting, backgrounds, media, layout and
 * navigation always change the fingerprint — even when slide IDs stay the same.
 */
export function previewStateFingerprint(state: LiveState | null | undefined): string {
  if (!state) return EMPTY_FINGERPRINT;
  const hasVisibleContent =
    state.mode !== 'hidden' ||
    Boolean(state.slide) ||
    Boolean(state.lowerThird?.visible) ||
    Boolean(state.contentKey) ||
    Boolean(state.sourceTitle);
  if (!hasVisibleContent) return EMPTY_FINGERPRINT;
  const {
    revision: _revision,
    updatedAt: _updatedAt,
    contentKey: _contentKey,
    ...meaningful
  } = state;
  return JSON.stringify(meaningful);
}
