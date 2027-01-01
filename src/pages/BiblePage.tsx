import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { BibleTranslation, Slide, TranslationMeta } from '../types';
import {
  BIBLE_BOOKS,
  BOOKS_BY_ID,
  formatReference,
  getChapterCount,
  getVerseCount,
  searchBooks,
  type BibleBook,
} from '../lib/bible/books';
import {
  formatTranslationLabel,
  getAvailableChapters,
  getAvailableVerseNumbers,
  getChapterVerses,
  getVerse,
} from '../lib/bible/translations';
import {
  parseBibleReference,
  resolveReferenceInTranslation,
  type ParsedBibleReference,
  type ResolvedReference,
} from '../lib/bible/reference';
import { searchTranslationAsync, type BibleSearchResult } from '../lib/bible/search';
import { biblePassageToFeatureSlides } from '../lib/slides/features';
import { useAppStore } from '../store/appStore';
import { useBibleStore } from '../store/bibleStore';
import { usePreviewStore } from '../store/previewStore';
import { preparePreview, syncPreviewOutput } from '../lib/live/previewBridge';
import {
  initialBibleWorkspaceState,
  useBibleWorkspaceStore,
  type BibleRefStage,
} from '../store/bibleWorkspaceStore';
import { toast } from '../store/uiStore';
import {
  Badge,
  Button,
  Card,
  Field,
  IconButton,
  Input,
  Notice,
  PageHeader,
  Select,
  Textarea,
} from '../components/ui';
import { useWorkspaceQuickActions } from '../components/layout/QuickActionsContext';
import { VisualBiblePicker } from '../components/bible/VisualBiblePicker';
import { BibleQuickActionsPanel } from '../components/bible/BibleQuickActions';
import { TranslationManager } from '../components/bible/TranslationManager';

const REF_STAGES: { key: BibleRefStage; label: string }[] = [
  { key: 'book', label: 'Book' },
  { key: 'chapter', label: 'Chapter' },
  { key: 'verse', label: 'Verse' },
  { key: 'end', label: 'End verse' },
];

function fallbackVerseNumbers(bookId: string, chapter: number): number[] {
  const count = Math.max(getVerseCount(bookId, chapter), 1);
  return Array.from({ length: count }, (_, i) => i + 1);
}

interface BibleSlidesBuildInput {
  translation: BibleTranslation | null;
  secondaryTranslation: BibleTranslation | null;
  bookId: string;
  chapter: number;
  verseStart: number;
  verseEnd: number;
  activeReference: ParsedBibleReference | null;
  linesPerPage: 1 | 2;
  dualEnabled: boolean;
}

function buildSlidesForSelection(input: BibleSlidesBuildInput): {
  slides: Slide[];
  referenceLabel: string;
  presentationKey: string | null;
  error: string | null;
} {
  const {
    translation,
    secondaryTranslation,
    bookId,
    chapter,
    verseStart,
    verseEnd,
    activeReference,
    linesPerPage,
    dualEnabled,
  } = input;
  if (!translation) return { slides: [], referenceLabel: '', presentationKey: null, error: null };

  // Use the structured parsed reference when available (lists, cross-chapter,
  // chapter ranges); otherwise build one from the selected book/chapter/verses.
  let parsed: ParsedBibleReference | null = activeReference;
  if (!parsed) {
    const refText = formatReference(bookId, chapter, verseStart, verseEnd);
    const parsedCandidate =
      parseBibleReference(refText) ?? parseBibleReference(refText, { skipCanonVerseCheck: true });
    if (parsedCandidate) parsed = parsedCandidate;
  }
  if (!parsed) {
    return {
      slides: [],
      referenceLabel: formatReference(bookId, chapter, verseStart, verseEnd),
      presentationKey: null,
      error: null,
    };
  }
  const resolved: ResolvedReference = resolveReferenceInTranslation(parsed, translation);
  if (resolved.error || resolved.verses.length === 0) {
    return {
      slides: [],
      referenceLabel: parsed.display,
      presentationKey: null,
      error: resolved.error?.message ?? null,
    };
  }

  let dual;
  if (dualEnabled && secondaryTranslation) {
    const secondaryResolved = resolveReferenceInTranslation(parsed, secondaryTranslation);
    const secondaryByRef = new Map<string, string>();
    const missing: { chapter: number; verse: number }[] = [];
    for (const verse of resolved.verses) {
      const key = `${verse.chapter}:${verse.number}`;
      const text = getVerse(secondaryTranslation, parsed.bookId, verse.chapter, verse.number);
      if (text) secondaryByRef.set(key, text);
      else missing.push({ chapter: verse.chapter, verse: verse.number });
    }
    dual = {
      translationId: secondaryTranslation.meta.id,
      translationAbbreviation: secondaryTranslation.meta.abbreviation,
      translationName: secondaryTranslation.meta.name,
      translationLabel: formatTranslationLabel(secondaryTranslation.meta),
      verses: resolved.verses
        .filter((verse) => secondaryByRef.has(`${verse.chapter}:${verse.number}`))
        .map((verse) => ({
          chapter: verse.chapter,
          number: verse.number,
          text: secondaryByRef.get(`${verse.chapter}:${verse.number}`) ?? '',
        })),
      missing,
      notice:
        missing.length > 0
          ? secondaryResolved.error?.code === 'book-unavailable'
            ? `${secondaryTranslation.meta.abbreviation} does not include ${parsed.bookName}.`
            : `This verse is not available in ${secondaryTranslation.meta.abbreviation}.`
          : null,
    };
  }

  const slides = biblePassageToFeatureSlides({
    bookId: parsed.bookId,
    chapter: resolved.verses[0]?.chapter ?? chapter,
    chapterEnd: resolved.verses[resolved.verses.length - 1]?.chapter ?? chapter,
    reference: parsed.display,
    verses: resolved.verses.map((v) => ({ number: v.number, text: v.text })),
    verseChapters: resolved.verses.map((v) => v.chapter),
    translationLabel: formatTranslationLabel(translation.meta),
    translationId: translation.meta.id,
    translationAbbreviation: translation.meta.abbreviation,
    translationName: translation.meta.name,
    dual,
    linesPerPage,
  });

  const firstVerse = resolved.verses[0];
  const lastVerse = resolved.verses[resolved.verses.length - 1];
  const presentationKey = firstVerse
    ? `bible:${parsed.bookId}:${firstVerse.chapter}-${lastVerse?.chapter ?? firstVerse.chapter}`
    : null;
  return {
    slides,
    referenceLabel: slides[0]?.reference ?? parsed.display,
    presentationKey,
    error: null,
  };
}

function translationOptionLabel(meta: TranslationMeta): string {
  return `${meta.abbreviation} — ${meta.name}${meta.isDefault ? ' (Default)' : ''}`;
}

export function BiblePage() {
  const translation = useBibleStore((s) => s.translation);
  const translationId = useBibleStore((s) => s.translationId);
  const secondaryTranslation = useBibleStore((s) => s.secondaryTranslation);
  const secondaryTranslationId = useBibleStore((s) => s.secondaryTranslationId);
  const loadingTranslation = useBibleStore((s) => s.loading);
  const translationError = useBibleStore((s) => s.error);
  const translations = useAppStore((s) => s.data.translations);
  const manualPassages = useAppStore((s) => s.data.manualPassages);
  const bibleSettings = useAppStore((s) => s.data.settings.bible);
  const ws = useBibleWorkspaceStore();
  const patchWs = ws.patch;
  const workspace = { ...initialBibleWorkspaceState, ...ws };

  const [focused, setFocused] = useState(false);
  const [suppressSuggestions, setSuppressSuggestions] = useState(false);
  const [suggestionIndex, setSuggestionIndex] = useState(-1);
  const [stageError, setStageError] = useState<string | null>(null);

  const [translationModalOpen, setTranslationModalOpen] = useState(false);
  const refInputRef = useRef<HTMLInputElement>(null);
  const media = useAppStore((s) => s.data.media);
  void media;

  const [searchResponse, setSearchResponse] = useState<{
    results: BibleSearchResult[];
    total: number;
    truncated: boolean;
  }>({ results: [], total: 0, truncated: false });
  const [searching, setSearching] = useState(false);

  const [manualReference, setManualReference] = useState('');
  const [manualText, setManualText] = useState('');
  const [manualLabel, setManualLabel] = useState('');
  /** Starting verse for a range selection in the vertical verse list. */
  const [rangeAnchor, setRangeAnchor] = useState<number | null>(null);

  const book = BOOKS_BY_ID[workspace.bookId] ?? BIBLE_BOOKS[0];
  // Chapter count reflects the selected translation's actual chapters.
  const availableChapters = useMemo(() => {
    if (translation) {
      const list = getAvailableChapters(translation, workspace.bookId);
      if (list.length > 0) return list;
    }
    return Array.from({ length: getChapterCount(workspace.bookId) }, (_, i) => i + 1);
  }, [translation, workspace.bookId]);
  const chapterCount = availableChapters.length || getChapterCount(workspace.bookId);

  const availableVerses = useMemo(() => {
    if (translation) {
      const list = getAvailableVerseNumbers(translation, workspace.bookId, workspace.chapter);
      if (list.length > 0) return list;
    }
    return fallbackVerseNumbers(workspace.bookId, workspace.chapter);
  }, [translation, workspace.bookId, workspace.chapter]);

  const chapterVerses = useMemo(() => {
    if (!translation) return [] as { number: number; text: string }[];
    const texts = getChapterVerses(translation, workspace.bookId, workspace.chapter);
    const list: { number: number; text: string }[] = [];
    texts.forEach((text, index) => {
      const trimmed = (text ?? '').trim();
      if (trimmed) list.push({ number: index + 1, text: trimmed });
    });
    return list;
  }, [translation, workspace.bookId, workspace.chapter]);

  const safeStart = availableVerses.includes(workspace.verseStart)
    ? workspace.verseStart
    : (availableVerses.find((v) => v >= workspace.verseStart) ?? availableVerses[0] ?? 1);
  const endCandidates = availableVerses.filter((v) => v >= safeStart);
  const safeEnd =
    workspace.verseEnd >= safeStart && availableVerses.includes(workspace.verseEnd)
      ? workspace.verseEnd
      : (endCandidates.filter((v) => v <= workspace.verseEnd).pop() ??
        endCandidates[0] ??
        safeStart);

  const dualActive =
    bibleSettings.secondaryEnabled &&
    Boolean(bibleSettings.secondaryTranslationId) &&
    Boolean(secondaryTranslation) &&
    secondaryTranslation?.meta.id !== translation?.meta.id;

  const generated = useMemo(
    () =>
      buildSlidesForSelection({
        translation,
        secondaryTranslation: dualActive ? secondaryTranslation : null,
        bookId: workspace.bookId,
        chapter: workspace.chapter,
        verseStart: safeStart,
        verseEnd: safeEnd,
        activeReference: workspace.activeReference,
        linesPerPage: bibleSettings.linesPerPage,
        dualEnabled: dualActive,
      }),
    [
      translation,
      secondaryTranslation,
      dualActive,
      workspace.bookId,
      workspace.chapter,
      safeStart,
      safeEnd,
      workspace.activeReference,
      bibleSettings.linesPerPage,
    ],
  );

  const generatedSlides = generated.slides;
  const referenceLabel =
    generated.referenceLabel ||
    workspace.activeReference?.display ||
    formatReference(workspace.bookId, workspace.chapter, safeStart, safeEnd);
  const translationLabel = translation ? formatTranslationLabel(translation.meta) : undefined;

  /** Explicitly prepare a resolved passage and send it to internal preview only. */
  const publishResolvedSelection = useCallback(
    (
      nextBookId: string,
      nextChapter: number,
      nextStart: number,
      nextEnd: number,
      parsed: ParsedBibleReference | null,
      formatted?: string,
    ) => {
      const built = buildSlidesForSelection({
        translation,
        secondaryTranslation: dualActive ? secondaryTranslation : null,
        bookId: nextBookId,
        chapter: nextChapter,
        verseStart: nextStart,
        verseEnd: nextEnd,
        activeReference: parsed,
        linesPerPage: bibleSettings.linesPerPage,
        dualEnabled: dualActive,
      });
      if (built.slides.length === 0) return;
      const title =
        built.referenceLabel ||
        formatted ||
        formatReference(nextBookId, nextChapter, nextStart, nextEnd);
      preparePreview({
        slides: built.slides,
        title,
        feature: 'bible',
        format: bibleSettings.mode,
        index: 0,
        sourceId: built.presentationKey,
        presentationKey: built.presentationKey,
        deck: built.slides,
      });
    },
    [translation, secondaryTranslation, dualActive, bibleSettings.linesPerPage, bibleSettings.mode],
  );

  /* -------------------------- Reference autocomplete ------------------------ */

  const bookSuggestions = useMemo(
    () => (workspace.bookQuery.trim() ? searchBooks(workspace.bookQuery).slice(0, 12) : []),
    [workspace.bookQuery],
  );

  const suggestionsVisible =
    focused &&
    !suppressSuggestions &&
    workspace.stage === 'book' &&
    workspace.bookQuery.trim().length > 0 &&
    bookSuggestions.length > 0;

  const stagedBook = workspace.stagedBookId ? (BOOKS_BY_ID[workspace.stagedBookId] ?? null) : null;

  const resetWorkflow = useCallback(() => {
    patchWs({
      stage: 'book',
      bookQuery: '',
      stagedBookId: null,
      chapterDigits: '',
      verseDigits: '',
      endDigits: '',
    });
    setStageError(null);
    setSuggestionIndex(-1);
    setSuppressSuggestions(true);
  }, [patchWs]);

  const commitSelection = useCallback(
    (
      nextBookId: string,
      nextChapter: number,
      nextStart: number,
      nextEnd: number,
      input?: string,
      parsed: ParsedBibleReference | null = null,
    ) => {
      patchWs({
        bookId: nextBookId,
        chapter: nextChapter,
        verseStart: nextStart,
        verseEnd: nextEnd,
        refInput: input ?? formatReference(nextBookId, nextChapter, nextStart, nextEnd),
        activeReference: parsed,
        previewPageIndex: 0,
      });
    },
    [patchWs],
  );

  const finishReference = useCallback(
    (
      nextBookId: string,
      nextChapter: number,
      nextStart: number,
      nextEnd: number,
      parsed: ParsedBibleReference | null = null,
      formattedOverride?: string,
    ) => {
      const formatted =
        formattedOverride ?? formatReference(nextBookId, nextChapter, nextStart, nextEnd);
      commitSelection(nextBookId, nextChapter, nextStart, nextEnd, formatted, parsed);
      resetWorkflow();
      setFocused(false);
      publishResolvedSelection(nextBookId, nextChapter, nextStart, nextEnd, parsed, formatted);
      toast(`Selected ${formatted}`);
      refInputRef.current?.blur();
    },
    [commitSelection, resetWorkflow, publishResolvedSelection],
  );

  const selectBookForEntry = (suggestion: BibleBook) => {
    // Stage the book and wait for chapter entry. Do NOT assign chapter 1 /
    // verse 1 here: an incomplete reference must never generate or prepare a
    // passage (previously this silently selected John 1:1, Genesis 1:1, ...).
    patchWs({
      stagedBookId: suggestion.id,
      stage: 'chapter',
      chapterDigits: '',
      verseDigits: '',
      endDigits: '',
      bookQuery: '',
      refInput: `${suggestion.name} `,
    });
    setStageError(null);
    setSuggestionIndex(-1);
    setSuppressSuggestions(true);
    setFocused(true);
    requestAnimationFrame(() => {
      const input = refInputRef.current;
      if (input) {
        input.focus();
        const pos = input.value.length;
        input.setSelectionRange(pos, pos);
      }
    });
  };

  const applyFullReference = (parsed: ParsedBibleReference): boolean => {
    const firstSpan = parsed.spans[0];
    const resolved = resolveReferenceInTranslation(parsed, translation);
    if (resolved.error) {
      setStageError(resolved.error.message);
      return true;
    }
    const firstVerse = resolved.verses[0];
    patchWs({
      bookId: parsed.bookId,
      chapter: firstVerse?.chapter ?? firstSpan.chapterStart,
      verseStart: firstVerse?.number ?? firstSpan.verseStart ?? 1,
      verseEnd:
        resolved.verses.length > 0
          ? resolved.verses[resolved.verses.length - 1].number
          : (firstSpan.verseEnd ?? firstSpan.verseStart ?? 1),
      refInput: parsed.display,
      activeReference: parsed,
      previewPageIndex: 0,
    });
    resetWorkflow();
    publishResolvedSelection(
      parsed.bookId,
      firstVerse?.chapter ?? firstSpan.chapterStart,
      firstVerse?.number ?? firstSpan.verseStart ?? 1,
      resolved.verses.length > 0
        ? (resolved.verses[resolved.verses.length - 1].number ?? 1)
        : (firstSpan.verseEnd ?? firstSpan.verseStart ?? 1),
      parsed,
      parsed.display,
    );
    return true;
  };

  const handleRefChange = (value: string) => {
    setStageError(null);
    setSuggestionIndex(-1);
    const stage = workspace.stage;
    const stagedBookNow = stagedBook;

    // Pasting or typing a complete reference (e.g. "John 3:16-17", "John 3:16,18",
    // "John 3-4", "John 3 16", "John 3:16-4:2") is parsed as a full reference.
    if (stage === 'book') {
      const parsed = parseBibleReference(value);
      if (parsed) {
        // Keep the raw typed text so continued typing can edit it; the parsed
        // reference drives generation and the preview label.
        patchWs({
          refInput: value,
          activeReference: parsed,
          bookQuery: value,
          previewPageIndex: 0,
        });
        return;
      }
      setSuppressSuggestions(false);
      patchWs({ refInput: value, bookQuery: value, activeReference: null });
      return;
    }

    if (!stagedBookNow) {
      patchWs({ stage: 'book', bookQuery: value, refInput: value, activeReference: null });
      return;
    }

    if (stage === 'chapter') {
      const parsed =
        value.includes(':') || value.includes('-') || /,\d/.test(value)
          ? parseBibleReference(value)
          : null;
      if (parsed) {
        patchWs({ refInput: parsed.display, activeReference: parsed, previewPageIndex: 0 });
        resetWorkflow();
        return;
      }
      const rest = value.startsWith(stagedBookNow.name)
        ? value.slice(stagedBookNow.name.length)
        : value;
      const digits = rest.replace(/\D/g, '').slice(0, 3);
      patchWs({
        chapterDigits: digits,
        refInput: digits ? `${stagedBookNow.name} ${digits}` : `${stagedBookNow.name} `,
        activeReference: null,
      });
      return;
    }

    if (stage === 'verse') {
      const finalChapter = workspace.chapterDigits || '1';
      const rest = value.includes(':') ? value.slice(value.indexOf(':') + 1) : value;
      const digits = rest.replace(/\D/g, '').slice(0, 3);
      patchWs({
        verseDigits: digits,
        refInput: `${stagedBookNow.name} ${finalChapter}:${digits}`,
        activeReference: null,
      });
      return;
    }

    // Ending verse stage (range entry).
    const finalChapter = workspace.chapterDigits || '1';
    const base = `${stagedBookNow.name} ${finalChapter}:${workspace.verseDigits}`;
    const rest = value.includes(':') ? value.slice(value.indexOf(':') + 1) : value;
    const afterVerse = rest.trim().startsWith(workspace.verseDigits)
      ? rest.trim().slice(workspace.verseDigits.length)
      : rest;
    const digits = afterVerse.replace(/\D/g, '').slice(0, 3);
    patchWs({
      endDigits: digits,
      refInput: digits ? `${base}-${digits}` : `${base}-`,
      activeReference: null,
    });
  };

  const validateChapter = (bookNow: BibleBook, digits: string): number | null => {
    const n = Number(digits);
    if (!digits || !Number.isInteger(n) || n < 1 || n > bookNow.chapters) {
      setStageError(`Enter a chapter between 1 and ${bookNow.chapters} for ${bookNow.name}.`);
      return null;
    }
    const available = translation ? getAvailableChapters(translation, bookNow.id) : [];
    if (translation && available.length > 0 && !available.includes(n)) {
      setStageError(
        `Chapter ${n} is not available in ${translation.meta.abbreviation} for ${bookNow.name}.`,
      );
      return null;
    }
    return n;
  };

  const maxVerseIn = (bookNow: BibleBook, chapterNum: number): number => {
    if (translation) {
      const list = getAvailableVerseNumbers(translation, bookNow.id, chapterNum);
      if (list.length > 0) return list[list.length - 1];
      if (getChapterCount(bookNow.id) > 0 && !translation.books[bookNow.id]) {
        return Math.max(getVerseCount(bookNow.id, chapterNum), 1);
      }
    }
    return Math.max(getVerseCount(bookNow.id, chapterNum), 1);
  };

  const validateVerse = (bookNow: BibleBook, chapterNum: number, digits: string): number | null => {
    const verseNum = Number(digits);
    const maxVerse = maxVerseIn(bookNow, chapterNum);
    if (!digits || !Number.isInteger(verseNum) || verseNum < 1 || verseNum > maxVerse) {
      setStageError(`Enter a verse between 1 and ${maxVerse} for ${bookNow.name} ${chapterNum}.`);
      return null;
    }
    if (translation && !getVerse(translation, bookNow.id, chapterNum, verseNum)) {
      setStageError(
        `${bookNow.name} ${chapterNum}:${verseNum} is not available in ${translation.meta.abbreviation}.`,
      );
      return null;
    }
    return verseNum;
  };

  const advanceFromChapter = () => {
    if (!stagedBook) return;
    const n = validateChapter(stagedBook, workspace.chapterDigits);
    if (n === null) return;
    patchWs({
      stage: 'verse',
      verseDigits: '',
      endDigits: '',
      refInput: `${stagedBook.name} ${n}:`,
    });
    setStageError(null);
  };

  const advanceFromVerse = () => {
    if (!stagedBook) return;
    const chapterNum = Number(workspace.chapterDigits) || 1;
    const verseNum = validateVerse(stagedBook, chapterNum, workspace.verseDigits);
    if (verseNum === null) return;
    patchWs({
      stage: 'end',
      endDigits: '',
      refInput: `${stagedBook.name} ${chapterNum}:${verseNum}-`,
    });
    setStageError(null);
  };

  const confirmChapter = () => {
    if (!stagedBook) return;
    const chapterNum = validateChapter(stagedBook, workspace.chapterDigits);
    if (chapterNum === null) return;
    const lastVerse = maxVerseIn(stagedBook, chapterNum);
    finishReference(stagedBook.id, chapterNum, 1, lastVerse);
  };

  const confirmVerse = () => {
    if (!stagedBook) return;
    const chapterNum = Number(workspace.chapterDigits) || 1;
    const verseNum = validateVerse(stagedBook, chapterNum, workspace.verseDigits);
    if (verseNum === null) return;
    finishReference(stagedBook.id, chapterNum, verseNum, verseNum);
  };

  const confirmEnd = () => {
    if (!stagedBook) return;
    const chapterNum = Number(workspace.chapterDigits) || 1;
    const verseNum = validateVerse(stagedBook, chapterNum, workspace.verseDigits);
    if (verseNum === null) return;
    if (!workspace.endDigits) {
      finishReference(stagedBook.id, chapterNum, verseNum, verseNum);
      return;
    }
    const endNum = validateVerse(stagedBook, chapterNum, workspace.endDigits);
    if (endNum === null) return;
    if (endNum < verseNum) {
      setStageError(
        `Ending verse must be between ${verseNum} and ${maxVerseIn(stagedBook, chapterNum)}, or press Enter for a single verse.`,
      );
      return;
    }
    finishReference(stagedBook.id, chapterNum, verseNum, endNum);
  };

  const confirmFullReference = () => {
    const parsed = parseBibleReference(workspace.refInput);
    if (!parsed) {
      // Could be a valid translation-specific reference beyond the KJV canon.
      const loose = parseBibleReference(workspace.refInput, { skipCanonVerseCheck: true });
      if (loose) {
        applyFullReference(loose);
        return;
      }
      const message = `Could not read "${workspace.refInput.trim()}". Try "John 3:16-18", "John 3:16,18,20", "John 3-4" or "Psalm 23".`;
      setStageError(message);
      toast(message, 'error');
      return;
    }
    const resolved = resolveReferenceInTranslation(parsed, translation);
    if (resolved.error) {
      setStageError(resolved.error.message);
      return;
    }
    applyFullReference(parsed);
    setStageError(null);
    setFocused(false);
    refInputRef.current?.blur();
    toast(`Selected ${parsed.display}`);
  };

  const handleRefKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (workspace.stage === 'book' && suggestionsVisible) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSuggestionIndex((i) => Math.min(i + 1, bookSuggestions.length - 1));
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSuggestionIndex((i) => (i <= 0 ? -1 : i - 1));
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        event.stopPropagation();
        const pick = bookSuggestions[suggestionIndex] ?? bookSuggestions[0];
        if (pick) selectBookForEntry(pick);
        return;
      }
      if (event.key === 'Escape') {
        setFocused(false);
        setSuggestionIndex(-1);
        return;
      }
    }

    if (event.key === ' ') {
      // Space completes a unique book suggestion, advances the guided entry flow
      // and never inserts spaces into a reference or triggers global shortcuts.
      if (workspace.stage === 'book') {
        const typed = workspace.refInput;
        const trimmed = typed.trim();
        if (trimmed && !/\d/.test(trimmed)) {
          const matches = searchBooks(trimmed);
          const exact = matches.find((b) => b.name.toLowerCase() === trimmed.toLowerCase());
          if (exact) {
            event.preventDefault();
            event.stopPropagation();
            selectBookForEntry(exact);
            return;
          }
          if (matches.length === 1) {
            event.preventDefault();
            event.stopPropagation();
            selectBookForEntry(matches[0]);
            return;
          }
        }
        if (typed.includes(':')) {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }
      if (workspace.stage === 'chapter') {
        event.preventDefault();
        event.stopPropagation();
        advanceFromChapter();
        return;
      }
      if (workspace.stage === 'verse') {
        event.preventDefault();
        event.stopPropagation();
        advanceFromVerse();
        return;
      }
      if (workspace.stage === 'end') {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (workspace.stage === 'book') confirmFullReference();
      else if (workspace.stage === 'chapter') confirmChapter();
      else if (workspace.stage === 'verse') confirmVerse();
      else confirmEnd();
      return;
    }

    if (event.key === 'Tab') {
      if (workspace.stage !== 'book' && workspace.stage !== 'end') {
        event.preventDefault();
        if (workspace.stage === 'chapter') advanceFromChapter();
        else if (workspace.stage === 'verse') advanceFromVerse();
      }
      return;
    }

    if (event.key === 'Escape' && workspace.stage !== 'book') {
      event.preventDefault();
      resetWorkflow();
      patchWs({ refInput: '' });
      setFocused(true);
    }
  };

  /* ---------------------------- Preview syncing ---------------------------- */

  const buildPreviewInput = useCallback(
    (slides: Slide[], title: string, format?: 'fullscreen' | 'lower-third') => ({
      slides,
      title,
      feature: 'bible' as const,
      format: format ?? bibleSettings.mode,
    }),
    [bibleSettings.mode],
  );

  // Selecting a valid reference renders it in Preview automatically. Preview is
  // independent of Live: nothing is ever sent Live automatically.
  useEffect(() => {
    if (generatedSlides.length === 0) {
      // The selected reference is unavailable in the active translation: never
      // leave a stale passage from a previous translation/reference in Preview.
      if (generated.error) {
        const preview = usePreviewStore.getState();
        if (preview.feature === 'bible' && preview.slides.length > 0) {
          usePreviewStore.getState().clearPreview();
          syncPreviewOutput();
        }
      }
      return;
    }
    const preview = usePreviewStore.getState();
    const sameContent =
      preview.feature === 'bible' &&
      preview.presentationKey === generated.presentationKey &&
      preview.title === referenceLabel &&
      preview.slides.length === generatedSlides.length &&
      preview.slides[0]?.body === generatedSlides[0]?.body &&
      preview.format === bibleSettings.mode;
    const pageIndex = Math.min(workspace.previewPageIndex, generatedSlides.length - 1);
    if (sameContent) {
      if (preview.index !== pageIndex) {
        usePreviewStore.getState().goTo(pageIndex);
        syncPreviewOutput();
      }
      return;
    }
    preparePreview({
      ...buildPreviewInput(generatedSlides, referenceLabel, bibleSettings.mode),
      index: pageIndex,
      sourceId: generated.presentationKey,
      presentationKey: generated.presentationKey,
      deck: generatedSlides,
    });
  }, [
    generatedSlides,
    generated.error,
    referenceLabel,
    bibleSettings.mode,
    workspace.previewPageIndex,
    buildPreviewInput,
    generated.presentationKey,
  ]);

  // Keep the workspace page index in sync when the operator navigates Preview
  // (left/right arrows, preview dots) and reflect format switches in settings.
  useEffect(() => {
    const unsubscribe = usePreviewStore.subscribe((state, prev) => {
      if (state.feature !== 'bible') return;
      if (state.format !== prev.format) {
        useAppStore.getState().updateBibleSettings({ mode: state.format });
      }
      if (state.index !== prev.index) {
        useBibleWorkspaceStore.getState().patch({ previewPageIndex: state.index });
      }
    });
    return unsubscribe;
  }, []);

  /* -------------------------------- Search --------------------------------- */

  useEffect(() => {
    let cancelled = false;
    const query = workspace.searchQuery;
    if (query.trim().length < 2) {
      setSearchResponse({ results: [], total: 0, truncated: false });
      setSearching(false);
      return () => {
        cancelled = true;
      };
    }
    setSearching(true);
    void searchTranslationAsync(translation, query, {
      limit: 100,
      bookId: workspace.searchBookId ?? undefined,
      isCancelled: () => cancelled,
    }).then((response) => {
      if (cancelled) return;
      setSearchResponse({
        results: response.results,
        total: response.total,
        truncated: response.truncated,
      });
      setSearching(false);
    });
    return () => {
      cancelled = true;
    };
  }, [translation, workspace.searchQuery, workspace.searchBookId]);

  const selectSearchResult = (result: BibleSearchResult) => {
    const verseRef = formatReference(result.bookId, result.chapter, result.verse, result.verse);
    const parsed = parseBibleReference(verseRef);
    if (parsed) {
      patchWs({
        bookId: result.bookId,
        chapter: result.chapter,
        verseStart: result.verse,
        verseEnd: result.verse,
        refInput: parsed.display,
        activeReference: parsed,
        previewPageIndex: 0,
      });
      resetWorkflow();
    }
    toast(`Loaded ${verseRef} in Preview.`);
  };

  /* ----------------------------- Manual passage ---------------------------- */

  const previewManualPassage = (referenceText: string, text: string, label: string) => {
    if (!text.trim() && !referenceText.trim()) {
      toast('Enter a reference and the passage text.', 'error');
      return;
    }
    const slides = biblePassageToFeatureSlides({
      reference: referenceText.trim() || 'Scripture',
      verses: text.trim() ? [{ number: 1, text: text.trim() }] : [],
      translationLabel: label.trim() || 'Manual entry',
      translationName: label.trim() || 'Manual entry',
      linesPerPage: bibleSettings.linesPerPage,
    });
    const manualTitle = referenceText.trim() || 'Scripture';
    preparePreview({
      ...buildPreviewInput(slides, manualTitle, bibleSettings.mode),
      index: 0,
      sourceId: `bible:manual:${manualTitle.toLowerCase()}`,
      presentationKey: `bible:manual:${manualTitle.toLowerCase()}`,
      deck: slides,
    });
    toast('Manual passage prepared in the internal preview.');
  };

  const handleSaveManualPassage = () => {
    if (!manualReference.trim() && !manualText.trim()) {
      toast('Enter a reference and the passage text.', 'error');
      return;
    }
    useAppStore.getState().addManualPassage({
      reference: manualReference.trim() || 'Manual passage',
      text: manualText.trim(),
      translationLabel: manualLabel.trim() || 'Manual entry',
    });
    toast('Manual passage saved.');
  };

  /* -------------------------- Translation management ------------------------ */

  const activeMeta = translation?.meta ?? translations.find((m) => m.id === translationId) ?? null;
  const activeSelectionId = translationId ?? translation?.meta.id ?? '';

  const translationSwitch = (id: string) => {
    void useBibleStore.getState().setTranslationId(id);
  };

  const applyVisualSelection = (nextBookId: string, nextChapter: number, nextVerse?: number) => {
    if (nextVerse !== undefined) {
      const formatted = formatReference(nextBookId, nextChapter, nextVerse, nextVerse);
      const parsed = parseBibleReference(formatted);
      commitSelection(nextBookId, nextChapter, nextVerse, nextVerse, formatted, parsed);
      resetWorkflow();
      toast(`Selected ${formatted}`);
      return;
    }
    patchWs({
      bookId: nextBookId,
      chapter: nextChapter,
      verseStart: 1,
      verseEnd: 1,
      refInput: formatReference(nextBookId, nextChapter, 1, 1),
      activeReference: null,
      previewPageIndex: 0,
    });
  };

  const selectBookStrip = (nextBook: BibleBook) => {
    const parsed = parseBibleReference(`${nextBook.name} 1:1`);
    commitSelection(nextBook.id, 1, 1, 1, `${nextBook.name} 1:1`, parsed);
    resetWorkflow();
  };

  const stageHelp =
    workspace.stage === 'book'
      ? 'Stage 1 · Type the first letters of a Bible book (e.g. Joh), or the full reference (e.g. John 3:16-18). Use ↑ ↓ and Enter or Tab to choose a suggestion.'
      : workspace.stage === 'chapter'
        ? `Stage 2 · ${stagedBook?.name ?? 'Book'} — type the chapter number, then press Space to enter the verse. Enter loads the whole chapter.`
        : workspace.stage === 'verse'
          ? `Stage 3 · ${stagedBook?.name ?? 'Book'} ${workspace.chapterDigits} — type the verse number, then press Space to enter an ending verse. Enter loads that single verse.`
          : `Stage 4 · ${stagedBook?.name ?? 'Book'} ${workspace.chapterDigits}:${workspace.verseDigits} — type the ending verse (or leave empty for a single verse), then press Enter to load the passage.`;

  const translationList = useMemo(
    () =>
      translations.map((m) => ({
        id: m.id,
        name: m.name,
        abbreviation: m.abbreviation,
      })),
    [translations],
  );

  // Keep the saved secondary translation selector consistent with settings.
  useEffect(() => {
    if (
      bibleSettings.secondaryEnabled &&
      !secondaryTranslationId &&
      bibleSettings.secondaryTranslationId
    ) {
      void useBibleStore.getState().setSecondaryTranslationId(bibleSettings.secondaryTranslationId);
    }
  }, [
    bibleSettings.secondaryEnabled,
    bibleSettings.secondaryTranslationId,
    secondaryTranslationId,
  ]);

  const visibleChapters =
    availableChapters.length > 0
      ? availableChapters
      : Array.from({ length: chapterCount }, (_, i) => i + 1);

  const dualMeta = generatedSlides[0]?.bible?.dual ?? null;

  /** Select a verse (or range) from the vertical verse list. The preview
   * effect prepares it; on-air presentation identity routing is handled by
   * prepareContent (same presentation → Live, different → Preview). */
  const selectVerseFromList = (verseNumber: number, extendRange = false) => {
    let start = verseNumber;
    let end = verseNumber;
    if (extendRange && rangeAnchor !== null) {
      start = Math.min(rangeAnchor, verseNumber);
      end = Math.max(rangeAnchor, verseNumber);
    } else {
      setRangeAnchor(verseNumber);
    }
    const formatted = formatReference(workspace.bookId, workspace.chapter, start, end);
    const parsed = parseBibleReference(formatted, { skipCanonVerseCheck: true });
    commitSelection(workspace.bookId, workspace.chapter, start, end, formatted, parsed);
    resetWorkflow();
  };

  const selectedVerseRange = `${safeStart}${safeEnd !== safeStart ? `-${safeEnd}` : ''}`;

  useWorkspaceQuickActions(
    <BibleQuickActionsPanel
      translationList={translationList}
      current={{
        bookId: workspace.bookId,
        chapter: workspace.chapter,
        verses: generatedSlides.flatMap((s) => s.bible?.verses ?? []),
        slidesCount: generatedSlides.length,
        referenceLabel,
      }}
    />,
  );

  return (
    <div className="page">
      <PageHeader
        title="Bible"
        subtitle="Type a reference or use the visual picker. The passage is prepared in the internal preview automatically."
        actions={
          <Button icon="settings" onClick={() => setTranslationModalOpen(true)}>
            Translations
          </Button>
        }
      />

      {translationError && (
        <Notice tone="error">
          {translationError} Check that the translation files are being served with the app, then
          retry in Translations.
        </Notice>
      )}
      {dualActive && dualMeta && dualMeta.missing.length > 0 && (
        <Notice tone="warning">
          {dualMeta.notice ?? `This verse is not available in ${dualMeta.translationAbbreviation}.`}
        </Notice>
      )}

      <div className="bible-workspace">
        <div className="col col-gap-lg">
          <Card
            title="Scripture reference"
            className="bible-ref-card"
            description="Type a book, chapter and verse (Space advances, Enter loads), or paste a full reference such as John 3:16-18."
            actions={
              <Button size="sm" icon="settings" onClick={() => setTranslationModalOpen(true)}>
                Translations
              </Button>
            }
          >
            <div className="col col-gap-lg">
              <div className="col col-gap-sm">
                <div
                  className="ref-stage-bar"
                  role="group"
                  aria-label="Bible reference entry stages"
                >
                  {REF_STAGES.map((item, index) => {
                    const activeIndex = REF_STAGES.findIndex((s) => s.key === workspace.stage);
                    const state =
                      index < activeIndex ? 'done' : index === activeIndex ? 'active' : 'todo';
                    return (
                      <span
                        key={item.key}
                        className={`ref-stage-chip ${state}`}
                        aria-current={state === 'active' ? 'step' : undefined}
                        data-stage={item.key}
                      >
                        <b>{index + 1}</b>
                        {item.label}
                      </span>
                    );
                  })}
                </div>
                <span className="ref-stage-help" aria-live="polite">
                  {stageHelp}
                </span>
              </div>
              {(stageError || generated.error) && (
                <span className="small ref-stage-error" role="alert">
                  {stageError ?? generated.error}
                </span>
              )}
              <div className="row-wrap" style={{ alignItems: 'flex-end' }}>
                <Field label="Reference" className="grow" style={{ minWidth: 220 }}>
                  <div className="ref-input-wrap">
                    <Input
                      ref={refInputRef}
                      value={workspace.refInput}
                      onChange={(e) => handleRefChange(e.target.value)}
                      onKeyDown={handleRefKeyDown}
                      onFocus={() => {
                        setFocused(true);
                        if (workspace.refInput.includes(':') || workspace.stage !== 'book')
                          setSuppressSuggestions(true);
                      }}
                      onBlur={() => {
                        // Delay so a suggestion click can register.
                        window.setTimeout(() => setFocused(false), 120);
                      }}
                      placeholder="e.g. John 3:16-18 or John 3 16"
                      aria-label="Bible reference"
                      aria-autocomplete="list"
                      aria-expanded={suggestionsVisible}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    {suggestionsVisible && (
                      <div
                        className="ref-suggestions"
                        role="listbox"
                        aria-label="Matching Bible books"
                      >
                        {bookSuggestions.map((b, index) => (
                          <button
                            key={b.id}
                            type="button"
                            role="option"
                            aria-selected={index === suggestionIndex}
                            className={`ref-suggestion${index === suggestionIndex ? ' active' : ''}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => selectBookForEntry(b)}
                          >
                            <span>{b.name}</span>
                            <small>
                              {b.testament === 'old' ? 'Old Testament' : 'New Testament'}
                            </small>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </Field>
              </div>

              {workspace.pickerOpen && (
                <VisualBiblePicker
                  translation={translation}
                  bookId={workspace.bookId}
                  chapter={workspace.chapter}
                  verseStart={safeStart}
                  onSelectVerse={(nextBook, nextChapter, nextVerse) => {
                    applyVisualSelection(nextBook, nextChapter, nextVerse);
                    patchWs({
                      pickerOpen: false,
                      pickerBookId: nextBook,
                      pickerChapter: nextChapter,
                    });
                  }}
                  onSelectChapter={(nextBook, nextChapter) => {
                    applyVisualSelection(nextBook, nextChapter);
                    patchWs({ pickerBookId: nextBook, pickerChapter: nextChapter });
                  }}
                  onClose={() => patchWs({ pickerOpen: false })}
                />
              )}

              <div className="bible-verse-panel" aria-label="Bible verses">
                <div className="bible-verse-panel-head">
                  <div>
                    <strong className="bible-verse-chapter">
                      {book.name} {workspace.chapter}
                    </strong>
                    <span className="tiny muted">
                      {' '}
                      · {translationLabel ?? 'No translation'} · selected {selectedVerseRange}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    <Button
                      size="sm"
                      icon="search"
                      aria-expanded={workspace.pickerOpen}
                      onClick={() =>
                        patchWs({
                          pickerOpen: !workspace.pickerOpen,
                          pickerBookId: workspace.bookId,
                          pickerChapter: workspace.chapter,
                        })
                      }
                    >
                      Visual picker
                    </Button>
                    <Button
                      size="sm"
                      icon="eye"
                      title="Select the whole chapter"
                      onClick={() => {
                        const last = chapterVerses[chapterVerses.length - 1]?.number ?? 1;
                        const parsed = parseBibleReference(
                          formatReference(workspace.bookId, workspace.chapter, 1, last),
                          { skipCanonVerseCheck: true },
                        );
                        commitSelection(
                          workspace.bookId,
                          workspace.chapter,
                          1,
                          last,
                          undefined,
                          parsed,
                        );
                        resetWorkflow();
                        publishResolvedSelection(
                          workspace.bookId,
                          workspace.chapter,
                          1,
                          last,
                          parsed,
                          undefined,
                        );
                      }}
                    >
                      Whole chapter
                    </Button>
                  </div>
                </div>
                <div
                  className="bible-verse-list"
                  role="listbox"
                  aria-label={`${book.name} ${workspace.chapter} verses`}
                >
                  {chapterVerses.length === 0 ? (
                    <p className="small muted" style={{ padding: 10 }}>
                      {translation
                        ? 'This chapter is not available in the active translation.'
                        : 'Loading the Bible translation…'}
                    </p>
                  ) : (
                    chapterVerses.map((verse) => {
                      const inRange = verse.number >= safeStart && verse.number <= safeEnd;
                      return (
                        <button
                          key={verse.number}
                          type="button"
                          role="option"
                          aria-selected={inRange}
                          className={`bible-verse-row${inRange ? ' selected' : ''}`}
                          onClick={(event) => {
                            if (event.shiftKey) selectVerseFromList(verse.number, true);
                            else selectVerseFromList(verse.number, false);
                          }}
                          title="Click to select this verse. Shift+click to select a range."
                        >
                          <span className="bible-verse-number mono">{verse.number}</span>
                          <span className="bible-verse-text">{verse.text}</span>
                        </button>
                      );
                    })
                  )}
                </div>
                <div className="bible-verse-controls">
                  <Field label={`Book (${book.name})`}>
                    <Select
                      aria-label="Bible book"
                      value={workspace.bookId}
                      onChange={(e) => {
                        const nextBook = BOOKS_BY_ID[e.target.value];
                        if (nextBook) selectBookStrip(nextBook);
                      }}
                    >
                      {BIBLE_BOOKS.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Chapter">
                    <Select
                      aria-label="Chapter"
                      value={workspace.chapter}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        patchWs({
                          chapter: n,
                          verseStart: 1,
                          verseEnd: 1,
                          activeReference: null,
                          previewPageIndex: 0,
                          refInput: formatReference(workspace.bookId, n, 1, 1),
                        });
                        setRangeAnchor(null);
                        resetWorkflow();
                      }}
                    >
                      {visibleChapters.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="From verse">
                    <Select
                      aria-label="From verse"
                      value={safeStart}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        const formatted = formatReference(
                          workspace.bookId,
                          workspace.chapter,
                          n,
                          Math.max(n, safeEnd),
                        );
                        commitSelection(
                          workspace.bookId,
                          workspace.chapter,
                          n,
                          Math.max(n, safeEnd),
                          formatted,
                          null,
                        );
                        resetWorkflow();
                      }}
                    >
                      {availableVerses.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="To verse">
                    <Select
                      aria-label="To verse"
                      value={safeEnd}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        const formatted = formatReference(
                          workspace.bookId,
                          workspace.chapter,
                          Math.min(safeStart, n),
                          n,
                        );
                        commitSelection(
                          workspace.bookId,
                          workspace.chapter,
                          Math.min(safeStart, n),
                          n,
                          formatted,
                          null,
                        );
                        resetWorkflow();
                      }}
                    >
                      {availableVerses
                        .filter((v) => v >= safeStart)
                        .map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                    </Select>
                  </Field>
                </div>
              </div>
              <div className="row-wrap">
                <Field label="Active translation" style={{ minWidth: 240 }}>
                  <Select
                    aria-label="Active Bible translation"
                    value={activeSelectionId}
                    onChange={(e) => translationSwitch(e.target.value)}
                  >
                    <optgroup label="Bundled (offline)">
                      {translations
                        .filter((m) => m.availability === 'bundled')
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {translationOptionLabel(m)}
                          </option>
                        ))}
                    </optgroup>
                    {translations.some((m) => m.availability !== 'bundled') && (
                      <optgroup label="Imported on this device">
                        {translations
                          .filter((m) => m.availability !== 'bundled')
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {translationOptionLabel(m)}
                            </option>
                          ))}
                      </optgroup>
                    )}
                  </Select>
                </Field>
                {bibleSettings.secondaryEnabled && (
                  <Field label="Secondary translation" style={{ minWidth: 240 }}>
                    <Select
                      aria-label="Secondary Bible translation"
                      value={secondaryTranslationId ?? ''}
                      onChange={(e) => {
                        useAppStore
                          .getState()
                          .updateBibleSettings({ secondaryTranslationId: e.target.value || null });
                        void useBibleStore
                          .getState()
                          .setSecondaryTranslationId(e.target.value || null);
                      }}
                    >
                      <option value="">— Choose secondary —</option>
                      {translations
                        .filter((m) => m.id !== activeSelectionId)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {translationOptionLabel(m)}
                          </option>
                        ))}
                    </Select>
                  </Field>
                )}
                {loadingTranslation && (
                  <span className="small muted" style={{ alignSelf: 'flex-end', paddingBottom: 8 }}>
                    Loading {activeMeta?.abbreviation ?? 'translation'}…
                  </span>
                )}
                {activeMeta && translation && (
                  <div className="row-wrap" style={{ alignSelf: 'flex-end', paddingBottom: 4 }}>
                    <Badge tone="gold">{activeMeta.abbreviation}</Badge>
                    <span className="tiny muted">
                      {activeMeta.name} · {activeMeta.language} · {activeMeta.licence}
                    </span>
                  </div>
                )}
              </div>
              {activeMeta && translation && (
                <p className="tiny dim" style={{ margin: 0 }}>
                  {referenceLabel} · {translationLabel} · {generatedSlides.length} page
                  {generatedSlides.length === 1 ? '' : 's'} · {bibleSettings.linesPerPage} line
                  {bibleSettings.linesPerPage === 1 ? '' : 's'} per page ·{' '}
                  {bibleSettings.mode === 'lower-third' ? 'Lower Third' : 'Fullscreen'} ready for
                  Preview
                </p>
              )}
            </div>
          </Card>

          <details
            className="production-more card-like"
            open={workspace.searchQuery.trim().length > 0}
          >
            <summary>Search Bible text</summary>
            <div className="col" style={{ marginTop: 10 }}>
              <div className="row-wrap" style={{ alignItems: 'flex-end' }}>
                <Field label="Keyword" className="grow" style={{ minWidth: 180 }}>
                  <Input
                    type="search"
                    value={workspace.searchQuery}
                    onChange={(e) => patchWs({ searchQuery: e.target.value })}
                    placeholder="Search the active translation…"
                    aria-label="Search Bible text"
                  />
                </Field>
                <Field label="Restrict to book">
                  <Select
                    aria-label="Restrict search to book"
                    value={workspace.searchBookId ?? ''}
                    onChange={(e) => patchWs({ searchBookId: e.target.value || null })}
                  >
                    <option value="">All books</option>
                    {BIBLE_BOOKS.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              {workspace.searchQuery.trim().length >= 2 && (
                <div className="col col-gap-sm">
                  <span className="tiny dim">
                    {searching
                      ? 'Searching…'
                      : `${searchResponse.total} match${searchResponse.total === 1 ? '' : 'es'}${searchResponse.truncated ? ' (showing first 100)' : ''}`}
                  </span>
                  <div className="list list-scroll" style={{ maxHeight: 340 }}>
                    {searchResponse.results.map((result, index) => {
                      const verseRef = formatReference(
                        result.bookId,
                        result.chapter,
                        result.verse,
                        result.verse,
                      );
                      return (
                        <div
                          key={`${verseRef}-${index}`}
                          className="list-item production-list-item"
                        >
                          <button
                            type="button"
                            className="production-item-main"
                            onClick={() => selectSearchResult(result)}
                          >
                            <span className="grow">
                              <span className="list-item-title truncate">{verseRef}</span>
                              <span className="list-item-sub clamp-2">{result.text}</span>
                            </span>
                          </button>
                          <IconButton
                            icon="play"
                            label={`Preview ${verseRef}`}
                            variant="secondary"
                            onClick={() => selectSearchResult(result)}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </details>

          <details className="production-more card-like">
            <summary>Manual passage &amp; saved passages ({manualPassages.length})</summary>
            <div className="col col-gap-lg" style={{ marginTop: 10 }}>
              <div className="form-grid">
                <Field label="Reference">
                  <Input
                    value={manualReference}
                    onChange={(e) => setManualReference(e.target.value)}
                    placeholder="e.g. John 3:16"
                  />
                </Field>
                <Field label="Translation / source label">
                  <Input
                    value={manualLabel}
                    onChange={(e) => setManualLabel(e.target.value)}
                    placeholder="e.g. Church bulletin"
                  />
                </Field>
                <Field label="Passage text" className="span-2">
                  <Textarea
                    rows={3}
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    placeholder="Type or paste the scripture text…"
                  />
                </Field>
              </div>
              <div className="toolbar">
                <Button
                  variant="primary"
                  icon="play"
                  onClick={() => previewManualPassage(manualReference, manualText, manualLabel)}
                >
                  Send to Preview
                </Button>
                <Button icon="plus" onClick={handleSaveManualPassage}>
                  Save passage
                </Button>
              </div>
              {manualPassages.length > 0 && (
                <div className="col col-gap-sm">
                  {manualPassages.map((p) => (
                    <div className="list-item production-list-item" key={p.id}>
                      <button
                        type="button"
                        className="production-item-main"
                        onClick={() =>
                          previewManualPassage(p.reference, p.text, p.translationLabel)
                        }
                      >
                        <span className="grow">
                          <span className="list-item-title truncate">{p.reference}</span>
                          <span className="list-item-sub clamp-2">{p.text || 'No text'}</span>
                          <span className="tiny dim">{p.translationLabel}</span>
                        </span>
                      </button>
                      <div className="production-item-actions">
                        <IconButton
                          icon="play"
                          label={`Preview ${p.reference}`}
                          variant="secondary"
                          onClick={() =>
                            previewManualPassage(p.reference, p.text, p.translationLabel)
                          }
                        />
                        <IconButton
                          icon="trash"
                          label={`Delete saved passage ${p.reference}`}
                          variant="danger"
                          onClick={() => {
                            useAppStore.getState().deleteManualPassage(p.id);
                            toast('Passage deleted.');
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </details>
        </div>
      </div>

      <TranslationManager
        open={translationModalOpen}
        onClose={() => setTranslationModalOpen(false)}
      />
    </div>
  );
}
