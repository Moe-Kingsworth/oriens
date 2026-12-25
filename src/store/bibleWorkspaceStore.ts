import { create } from 'zustand';
import type { ParsedBibleReference } from '../lib/bible/reference';

/**
 * Bible workspace state that survives navigation to other features. The
 * selected translation identity lives in BibleStore (and localStorage); this
 * store preserves the working reference, picker position, pagination, search
 * state and visual picker step for the current session.
 */
export type BibleRefStage = 'book' | 'chapter' | 'verse' | 'end';

export interface BibleWorkspaceState {
  refInput: string;
  stage: BibleRefStage;
  bookQuery: string;
  stagedBookId: string | null;
  chapterDigits: string;
  verseDigits: string;
  endDigits: string;
  bookId: string;
  chapter: number;
  verseStart: number;
  verseEnd: number;
  /** Parsed structured reference when it cannot be represented by book/chapter/verse range (lists, cross-chapter, chapter ranges). */
  activeReference: ParsedBibleReference | null;
  /** Selected page index in the generated preview deck. */
  previewPageIndex: number;
  searchQuery: string;
  searchBookId: string | null;
  /** Visual picker step and current selections. */
  pickerOpen: boolean;
  pickerStep: 'books' | 'chapters' | 'verses';
  pickerTestament: 'all' | 'old' | 'new';
  pickerFilter: string;
  pickerBookId: string;
  pickerChapter: number;

  patch: (patch: Partial<BibleWorkspaceState>) => void;
  reset: () => void;
}

export const initialBibleWorkspaceState = {
  refInput: 'John 3:16',
  stage: 'book' as BibleRefStage,
  bookQuery: '',
  stagedBookId: null,
  chapterDigits: '',
  verseDigits: '',
  endDigits: '',
  bookId: 'john',
  chapter: 3,
  verseStart: 16,
  verseEnd: 16,
  activeReference: null as ParsedBibleReference | null,
  previewPageIndex: 0,
  searchQuery: '',
  searchBookId: null,
  pickerOpen: false,
  pickerStep: 'books' as const,
  pickerTestament: 'all' as const,
  pickerFilter: '',
  pickerBookId: 'john',
  pickerChapter: 1,
};

export const useBibleWorkspaceStore = create<BibleWorkspaceState>((set) => ({
  ...initialBibleWorkspaceState,
  patch: (patch) => set(patch),
  reset: () => set({ ...initialBibleWorkspaceState }),
}));
