import type { Slide } from '../../types';

/**
 * Presentation decks by presentation identity. Used to restore the internal
 * preview selection (and slide navigation) after a control-panel reload as
 * well as to resolve persisted audience output snapshots.
 *
 * Stored under the existing `oriens-presentation-decks` localStorage key so
 * existing saved decks remain compatible.
 */
const DECKS_STORAGE_KEY = 'oriens-presentation-decks';
const MAX_PERSISTED_DECKS = 25;

const presentationDecks = new Map<string, Slide[]>();

function readStoredDecks(): Record<string, Slide[]> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(DECKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, Slide[]>;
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
  slides: Slide[] | null | undefined,
): void {
  if (!key || !slides || slides.length === 0) return;
  presentationDecks.set(key, slides);
  persistDecks();
}

export function getPresentationDeck(key: string | null | undefined): Slide[] | null {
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

export function clearPresentationDecks(): void {
  presentationDecks.clear();
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(DECKS_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
