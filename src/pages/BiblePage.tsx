import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { BibleTranslation, TranslationMeta } from '../types';
import {
  BIBLE_BOOKS,
  BOOKS_BY_ID,
  formatReference,
  getChapterCount,
  getVerseCount,
  parseReference,
  searchBooks,
  type BibleBook,
  type ParsedReference,
} from '../lib/bible/books';
import {
  formatTranslationLabel,
  getAvailableVerseNumbers,
  getPassage,
  parseTranslationFile,
  serializeTranslation,
  TranslationImportError,
} from '../lib/bible/translations';
import { isBundledTranslationId } from '../lib/bible/bundled';
import { searchTranslation, type BibleSearchResult } from '../lib/bible/search';
import { biblePassageToFeatureSlides } from '../lib/slides/features';
import { downloadTextFile, readFileAsText } from '../lib/importExport';
import { useAppStore } from '../store/appStore';
import { clearTranslationCache, useBibleStore } from '../store/bibleStore';
import { usePreviewStore } from '../store/previewStore';
import { toast } from '../store/uiStore';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Field,
  IconButton,
  Input,
  Modal,
  Notice,
  PageHeader,
  Select,
  Textarea,
} from '../components/ui';
import { PreviewPanel } from '../components/presentation/PreviewPanel';

function translationOptionLabel(meta: TranslationMeta): string {
  return `${meta.abbreviation} — ${meta.name}${meta.isDefault ? ' (Default)' : ''}`;
}

function fallbackVerseNumbers(bookId: string, chapter: number): number[] {
  const count = Math.max(getVerseCount(bookId, chapter), 1);
  return Array.from({ length: count }, (_, i) => i + 1);
}

type RefStage = 'book' | 'chapter' | 'verse' | 'end';

const REF_STAGES: { key: RefStage; label: string }[] = [
  { key: 'book', label: 'Book' },
  { key: 'chapter', label: 'Chapter' },
  { key: 'verse', label: 'Verse' },
  { key: 'end', label: 'End verse' },
];

/**
 * True when the text explicitly names a chapter (e.g. "John 3" or "John 3:16")
 * rather than merely being a numbered book prefix such as "1 Samuel".
 */
function parseFullReference(value: string): ParsedReference | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^[1-3]\s*$/.test(trimmed)) return null;
  if (!trimmed.includes(':') && !/\d+\s*$/.test(trimmed)) return null;
  return parseReference(trimmed);
}

export function BiblePage() {
  const translation = useBibleStore((s) => s.translation);
  const translationId = useBibleStore((s) => s.translationId);
  const loadingTranslation = useBibleStore((s) => s.loading);
  const translationError = useBibleStore((s) => s.error);
  const translations = useAppStore((s) => s.data.translations);
  const manualPassages = useAppStore((s) => s.data.manualPassages);

  const [refInput, setRefInput] = useState('John 3:16');
  const [stage, setStage] = useState<RefStage>('book');
  const [bookQuery, setBookQuery] = useState('');
  const [stagedBookId, setStagedBookId] = useState<string | null>(null);
  const [chapterDigits, setChapterDigits] = useState('');
  const [verseDigits, setVerseDigits] = useState('');
  const [endDigits, setEndDigits] = useState('');
  const [stageError, setStageError] = useState<string | null>(null);
  const [bookId, setBookId] = useState('john');
  const [chapter, setChapter] = useState(3);
  const [verseStart, setVerseStart] = useState(16);
  const [verseEnd, setVerseEnd] = useState(16);
  const [focused, setFocused] = useState(false);
  const [suppressSuggestions, setSuppressSuggestions] = useState(false);
  const [suggestionIndex, setSuggestionIndex] = useState(-1);

  const [translationModalOpen, setTranslationModalOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleteTranslationId, setDeleteTranslationId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const refInputRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [manualReference, setManualReference] = useState('');
  const [manualText, setManualText] = useState('');
  const [manualLabel, setManualLabel] = useState('');

  const book = BOOKS_BY_ID[bookId] ?? BIBLE_BOOKS[0];
  const chapterCount = getChapterCount(bookId);

  const availableVerses = useMemo(() => {
    if (translation) {
      const list = getAvailableVerseNumbers(translation, bookId, chapter);
      if (list.length > 0) return list;
    }
    return fallbackVerseNumbers(bookId, chapter);
  }, [translation, bookId, chapter]);

  const safeStart = availableVerses.includes(verseStart)
    ? verseStart
    : (availableVerses.find((v) => v >= verseStart) ?? availableVerses[0] ?? 1);
  const endCandidates = availableVerses.filter((v) => v >= safeStart);
  const safeEnd =
    verseEnd >= safeStart && availableVerses.includes(verseEnd)
      ? verseEnd
      : (endCandidates.filter((v) => v <= verseEnd).pop() ?? endCandidates[0] ?? safeStart);

  const reference = formatReference(bookId, chapter, safeStart, safeEnd);
  const passage = getPassage(translation, bookId, chapter, safeStart, safeEnd);
  const translationLabel = translation ? formatTranslationLabel(translation.meta) : undefined;

  useEffect(() => {
    if (chapter > chapterCount) setChapter(1);
  }, [chapter, chapterCount]);

  /* -------------------------- Reference autocomplete ------------------------ */

  const bookSuggestions = useMemo(
    () => (bookQuery.trim() ? searchBooks(bookQuery).slice(0, 12) : []),
    [bookQuery],
  );

  const suggestionsVisible =
    focused &&
    !suppressSuggestions &&
    stage === 'book' &&
    bookQuery.trim().length > 0 &&
    bookSuggestions.length > 0;

  const stagedBook = stagedBookId ? (BOOKS_BY_ID[stagedBookId] ?? null) : null;

  const commitSelection = (
    nextBookId: string,
    nextChapter: number,
    nextStart: number,
    nextEnd: number,
    input?: string,
  ) => {
    setBookId(nextBookId);
    setChapter(nextChapter);
    setVerseStart(nextStart);
    setVerseEnd(nextEnd);
    setRefInput(input ?? formatReference(nextBookId, nextChapter, nextStart, nextEnd));
  };

  const resetWorkflow = () => {
    setStage('book');
    setBookQuery('');
    setStagedBookId(null);
    setChapterDigits('');
    setVerseDigits('');
    setEndDigits('');
    setStageError(null);
    setSuggestionIndex(-1);
    setSuppressSuggestions(true);
  };

  const finishReference = (
    nextBookId: string,
    nextChapter: number,
    nextStart: number,
    nextEnd: number,
  ) => {
    const formatted = formatReference(nextBookId, nextChapter, nextStart, nextEnd);
    commitSelection(nextBookId, nextChapter, nextStart, nextEnd, formatted);
    resetWorkflow();
    setFocused(false);
    toast(`Selected ${formatted}`);
    refInputRef.current?.blur();
  };

  const selectBookForEntry = (suggestion: BibleBook) => {
    // Move to chapter entry. Space advances to verse without inserting a space.
    setBookId(suggestion.id);
    setChapter(1);
    setVerseStart(1);
    setVerseEnd(1);
    setStagedBookId(suggestion.id);
    setStage('chapter');
    setChapterDigits('');
    setVerseDigits('');
    setEndDigits('');
    setStageError(null);
    setBookQuery('');
    setRefInput(`${suggestion.name} `);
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

  const applyLegacyReference = (value: string): boolean => {
    const parsed = parseFullReference(value);
    if (!parsed || !value.includes(':')) return false;
    const start = parsed.verseStart ?? 1;
    const end = parsed.verseEnd ?? start;
    setBookId(parsed.bookId);
    setChapter(parsed.chapter);
    setVerseStart(start);
    setVerseEnd(end);
    resetWorkflow();
    return true;
  };

  const handleRefChange = (value: string) => {
    setStageError(null);
    setSuggestionIndex(-1);

    // Pasting or typing a complete reference (e.g. "John 3:16-17") still works.
    // During chapter entry a colon can only come from a full reference; during
    // verse/end entry only treat a value that does not match the guided prefix
    // as a pasted/typed full reference so guided typing (and Space) is never reset.
    if (stage === 'book') {
      if (applyLegacyReference(value)) {
        setRefInput(value);
        return;
      }
    } else if (stage === 'chapter') {
      if (value.includes(':') && applyLegacyReference(value)) {
        setRefInput(value);
        return;
      }
    } else if (stagedBook) {
      const guidedPrefix =
        stage === 'verse'
          ? `${stagedBook.name} ${chapterDigits}:`
          : `${stagedBook.name} ${chapterDigits}:${verseDigits}`;
      const rest = value.startsWith(guidedPrefix) ? value.slice(guidedPrefix.length) : value;
      const pastedOutsideGuide =
        !value.startsWith(guidedPrefix) || (stage === 'verse' && /[-–—]/.test(rest));
      if (pastedOutsideGuide && value.includes(':') && applyLegacyReference(value)) {
        setRefInput(value);
        return;
      }
    }

    if (stage === 'book') {
      setSuppressSuggestions(false);
      setRefInput(value);
      setBookQuery(value);
      return;
    }

    if (!stagedBook) {
      setStage('book');
      setBookQuery(value);
      setRefInput(value);
      return;
    }

    if (stage === 'chapter') {
      const rest = value.startsWith(stagedBook.name) ? value.slice(stagedBook.name.length) : value;
      const digits = rest.replace(/\D/g, '').slice(0, 3);
      setChapterDigits(digits);
      setRefInput(digits ? `${stagedBook.name} ${digits}` : `${stagedBook.name} `);
      return;
    }

    if (stage === 'verse') {
      const finalChapter = chapterDigits || '1';
      const rest = value.includes(':') ? value.slice(value.indexOf(':') + 1) : value;
      const digits = rest.replace(/\D/g, '').slice(0, 3);
      setVerseDigits(digits);
      setRefInput(`${stagedBook.name} ${finalChapter}:${digits}`);
      return;
    }

    // Ending verse stage (range entry).
    const finalChapter = chapterDigits || '1';
    const base = `${stagedBook.name} ${finalChapter}:${verseDigits}`;
    const rest = value.includes(':') ? value.slice(value.indexOf(':') + 1) : value;
    const afterVerse = rest.trim().startsWith(verseDigits)
      ? rest.trim().slice(verseDigits.length)
      : rest;
    const digits = afterVerse.replace(/\D/g, '').slice(0, 3);
    setEndDigits(digits);
    setRefInput(digits ? `${base}-${digits}` : `${base}-`);
  };

  const advanceFromChapter = () => {
    if (!stagedBook) return;
    const chapterNum = Number(chapterDigits);
    if (
      !chapterDigits ||
      !Number.isInteger(chapterNum) ||
      chapterNum < 1 ||
      chapterNum > stagedBook.chapters
    ) {
      setStageError(`Enter a chapter between 1 and ${stagedBook.chapters} for ${stagedBook.name}.`);
      return;
    }
    setStage('verse');
    setVerseDigits('');
    setEndDigits('');
    setStageError(null);
    setRefInput(`${stagedBook.name} ${chapterNum}:`);
  };

  const advanceFromVerse = () => {
    if (!stagedBook) return;
    const chapterNum = Number(chapterDigits);
    const verseNum = Number(verseDigits);
    const maxVerse = Math.max(getVerseCount(stagedBook.id, chapterNum), 1);
    if (!verseDigits || !Number.isInteger(verseNum) || verseNum < 1 || verseNum > maxVerse) {
      setStageError(
        `Enter a verse between 1 and ${maxVerse} for ${stagedBook.name} ${chapterNum}.`,
      );
      return;
    }
    setStage('end');
    setEndDigits('');
    setStageError(null);
    setRefInput(`${stagedBook.name} ${chapterNum}:${verseNum}-`);
  };

  const confirmChapter = () => {
    if (!stagedBook) return;
    const chapterNum = Number(chapterDigits);
    if (
      !chapterDigits ||
      !Number.isInteger(chapterNum) ||
      chapterNum < 1 ||
      chapterNum > stagedBook.chapters
    ) {
      setStageError(`Enter a chapter between 1 and ${stagedBook.chapters} for ${stagedBook.name}.`);
      return;
    }
    const lastVerse = Math.max(getVerseCount(stagedBook.id, chapterNum), 1);
    finishReference(stagedBook.id, chapterNum, 1, lastVerse);
  };

  const confirmVerse = () => {
    if (!stagedBook) return;
    const chapterNum = Number(chapterDigits);
    const verseNum = Number(verseDigits);
    const maxVerse = Math.max(getVerseCount(stagedBook.id, chapterNum), 1);
    if (!verseDigits || !Number.isInteger(verseNum) || verseNum < 1 || verseNum > maxVerse) {
      setStageError(
        `Enter a verse between 1 and ${maxVerse} for ${stagedBook.name} ${chapterNum}.`,
      );
      return;
    }
    finishReference(stagedBook.id, chapterNum, verseNum, verseNum);
  };

  const confirmEnd = () => {
    if (!stagedBook) return;
    const chapterNum = Number(chapterDigits);
    const verseNum = Number(verseDigits);
    const maxVerse = Math.max(getVerseCount(stagedBook.id, chapterNum), 1);
    if (!verseDigits || !Number.isInteger(verseNum) || verseNum < 1 || verseNum > maxVerse) {
      setStageError(
        `Enter a verse between 1 and ${maxVerse} for ${stagedBook.name} ${chapterNum}.`,
      );
      return;
    }
    if (!endDigits) {
      finishReference(stagedBook.id, chapterNum, verseNum, verseNum);
      return;
    }
    const endNum = Number(endDigits);
    if (!Number.isInteger(endNum) || endNum < verseNum || endNum > maxVerse) {
      setStageError(
        `Ending verse must be between ${verseNum} and ${maxVerse}, or press Enter for a single verse.`,
      );
      return;
    }
    finishReference(stagedBook.id, chapterNum, verseNum, endNum);
  };

  const confirmFullReference = () => {
    const parsed = parseReference(refInput);
    if (!parsed) {
      toast('Could not read that reference. Try "John 3:16-17" or "Psalm 23".', 'error');
      return;
    }
    const start = parsed.verseStart ?? 1;
    const end = parsed.verseEnd ?? start;
    finishReference(parsed.bookId, parsed.chapter, start, end);
  };

  const handleRefKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (stage === 'book' && suggestionsVisible) {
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
      // Space advances the guided reference workflow and never inserts a space mid-reference.
      if (stage === 'chapter') {
        event.preventDefault();
        event.stopPropagation();
        advanceFromChapter();
        return;
      }
      if (stage === 'verse') {
        event.preventDefault();
        event.stopPropagation();
        advanceFromVerse();
        return;
      }
      if (stage === 'end') {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      // In the book stage a space is legitimate for names such as "1 Samuel" or
      // "Song of Solomon"; block stray spaces once a full reference is present.
      if (refInput.includes(':')) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (stage === 'book') confirmFullReference();
      else if (stage === 'chapter') confirmChapter();
      else if (stage === 'verse') confirmVerse();
      else confirmEnd();
      return;
    }

    if (event.key === 'Escape' && stage !== 'book') {
      event.preventDefault();
      resetWorkflow();
      setRefInput('');
      setFocused(true);
    }
  };

  /* ----------------------------- Passage slides ----------------------------- */

  const generatedSlides = useMemo(() => {
    if (passage && passage.verses.length > 0) {
      return biblePassageToFeatureSlides({
        bookId,
        chapter,
        reference: passage.reference,
        verses: passage.verses,
        translationLabel,
      });
    }
    return biblePassageToFeatureSlides({ reference, verses: [] });
  }, [passage, bookId, chapter, reference, translationLabel]);

  // Selecting a valid reference renders it in Preview automatically.
  useEffect(() => {
    if (generatedSlides.length === 0) return;
    usePreviewStore.getState().setPreview({
      slides: generatedSlides,
      title: reference,
      feature: 'bible',
      index: 0,
    });
  }, [generatedSlides, reference]);

  const sendCurrentToPreview = () => {
    if (generatedSlides.length === 0) {
      toast('Nothing to preview yet.', 'error');
      return;
    }
    usePreviewStore.getState().setPreview({
      slides: generatedSlides,
      title: reference,
      feature: 'bible',
      index: 0,
    });
    toast(`Loaded ${reference} in Preview.`);
  };

  /* -------------------------- Translation management ------------------------ */

  const activeMeta = translation?.meta ?? translations.find((m) => m.id === translationId) ?? null;
  const activeSelectionId = translationId ?? translation?.meta.id ?? '';
  const activeIsBundled = activeMeta ? activeMeta.availability === 'bundled' : false;

  const translationSwitch = (id: string) => {
    void useBibleStore.getState().setTranslationId(id);
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setImportError(null);
    setImporting(true);
    try {
      const text = await readFileAsText(file);
      const imported = parseTranslationFile(text, file.name);
      await useAppStore.getState().addTranslation(imported);
      await useBibleStore.getState().setTranslationId(imported.meta.id);
      toast(
        `Imported ${imported.meta.name} (${imported.meta.abbreviation}) — ${imported.meta.verseCount.toLocaleString()} verses.`,
        'success',
      );
    } catch (err) {
      const message =
        err instanceof TranslationImportError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Could not import the translation.';
      setImportError(message);
      toast(message, 'error');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExportTranslation = (t: BibleTranslation | null) => {
    if (!t) return;
    downloadTextFile(
      `${t.meta.abbreviation.replace(/\s+/g, '-').toLowerCase()}-translation.json`,
      serializeTranslation(t),
    );
  };

  /* -------------------------------- Search --------------------------------- */

  const searchResponse = useMemo(() => {
    if (searchQuery.trim().length < 2) {
      return {
        results: [] as BibleSearchResult[],
        total: 0,
        limit: 100,
        truncated: false,
        query: '',
      };
    }
    return searchTranslation(translation, searchQuery, { limit: 100 });
  }, [translation, searchQuery]);

  const previewSearchResult = (result: BibleSearchResult) => {
    if (!translation) return;
    const verseRef = formatReference(result.bookId, result.chapter, result.verse, result.verse);
    const slides = biblePassageToFeatureSlides({
      bookId: result.bookId,
      chapter: result.chapter,
      reference: verseRef,
      verses: [{ number: result.verse, text: result.text }],
      translationLabel,
    });
    usePreviewStore.getState().setPreview({
      slides,
      title: verseRef,
      feature: 'bible',
      index: 0,
    });
    commitSelection(result.bookId, result.chapter, result.verse, result.verse, verseRef);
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
    });
    usePreviewStore.getState().setPreview({
      slides,
      title: referenceText.trim() || 'Scripture',
      feature: 'bible',
      index: 0,
    });
    toast('Manual passage loaded in Preview.');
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

  const allChapters = Array.from({ length: chapterCount }, (_, i) => i + 1);

  return (
    <div className="page">
      <PageHeader
        title="Bible"
        subtitle="Type a reference, choose from matching books, and preview the passage before sending it to Live."
        actions={
          <Button icon="settings" onClick={() => setTranslationModalOpen(true)}>
            Manage translations
          </Button>
        }
      />

      {importError && <Notice tone="error">{importError}</Notice>}
      {translationError && (
        <Notice tone="error">
          {translationError} Check that the translation files are being served with the app, then
          retry in Manage translations.
        </Notice>
      )}

      <div className="production-grid">
        <div className="col col-gap-lg">
          <Card
            title="Scripture reference"
            description="Type the first three letters of a book, choose the matching suggestion, enter the chapter and press Space for the verse, press Space again for an optional ending verse, then press Enter to load the passage."
          >
            <div className="col col-gap-lg">
              <div className="col col-gap-sm">
                <div
                  className="ref-stage-bar"
                  role="group"
                  aria-label="Bible reference entry stages"
                >
                  {REF_STAGES.map((item, index) => {
                    const activeIndex = REF_STAGES.findIndex((s) => s.key === stage);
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
                  {stage === 'book' &&
                    'Stage 1 · Type the first letters of a Bible book (e.g. Joh) and choose a suggestion with ↑ ↓ and Enter.'}
                  {stage === 'chapter' &&
                    `Stage 2 · ${stagedBook?.name ?? 'Book'} — type the chapter number, then press Space to enter the verse. Enter loads the whole chapter.`}
                  {stage === 'verse' &&
                    `Stage 3 · ${stagedBook?.name ?? 'Book'} ${chapterDigits} — type the verse number, then press Space to enter an ending verse. Enter loads that single verse.`}
                  {stage === 'end' &&
                    `Stage 4 · ${stagedBook?.name ?? 'Book'} ${chapterDigits}:${verseDigits} — type the ending verse (or leave empty for a single verse), then press Enter to load the passage.`}
                </span>
              </div>
              {stageError && (
                <span className="small ref-stage-error" role="alert">
                  {stageError}
                </span>
              )}
              <div className="row-wrap" style={{ alignItems: 'flex-end' }}>
                <Field label="Reference" className="grow" style={{ minWidth: 220 }}>
                  <div className="ref-input-wrap">
                    <Input
                      ref={refInputRef}
                      value={refInput}
                      onChange={(e) => handleRefChange(e.target.value)}
                      onKeyDown={handleRefKeyDown}
                      onFocus={() => {
                        setFocused(true);
                        if (refInput.includes(':') || stage !== 'book')
                          setSuppressSuggestions(true);
                      }}
                      onBlur={() => {
                        // Delay so a suggestion click can register.
                        window.setTimeout(() => setFocused(false), 120);
                      }}
                      placeholder="e.g. John 3:16-17"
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
                <Button size="sm" variant="primary" icon="play" onClick={sendCurrentToPreview}>
                  Send to Preview
                </Button>
              </div>

              <div>
                <span className="section-label" style={{ marginBottom: 6 }}>
                  Quick book selection
                </span>
                <div className="book-strip" role="listbox" aria-label="Bible books quick selection">
                  {BIBLE_BOOKS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      role="option"
                      aria-selected={b.id === bookId}
                      className={`book-strip-item${b.id === bookId ? ' active' : ''}`}
                      title={`${b.name} — ${b.chapters} chapters`}
                      onClick={() => {
                        commitSelection(b.id, 1, 1, 1, `${b.name} 1:1`);
                        resetWorkflow();
                        refInputRef.current?.focus();
                      }}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="passage-controls">
                <Field label={`Book (${book.name})`}>
                  <Select
                    aria-label="Bible book"
                    value={bookId}
                    onChange={(e) => {
                      const nextBook = BOOKS_BY_ID[e.target.value];
                      if (nextBook) {
                        commitSelection(nextBook.id, 1, 1, 1, `${nextBook.name} 1:1`);
                        resetWorkflow();
                      }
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
                    value={chapter}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      commitSelection(bookId, n, 1, 1);
                      resetWorkflow();
                    }}
                  >
                    {allChapters.map((n) => (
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
                      commitSelection(bookId, chapter, n, Math.max(n, safeEnd));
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
                      commitSelection(bookId, chapter, Math.min(safeStart, n), n);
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
                  {reference} · {translationLabel} · {generatedSlides.length} slide
                  {generatedSlides.length === 1 ? '' : 's'} ready for Preview
                </p>
              )}
            </div>
          </Card>

          <details className="production-more card-like">
            <summary>Search Bible text</summary>
            <div className="col" style={{ marginTop: 10 }}>
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search the active translation…"
                aria-label="Search Bible text"
              />
              {searchQuery.trim().length >= 2 && (
                <div className="col col-gap-sm">
                  <span className="tiny dim">
                    {searchResponse.total} match{searchResponse.total === 1 ? '' : 'es'}
                    {searchResponse.truncated ? ' (showing first 100)' : ''}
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
                            onClick={() => previewSearchResult(result)}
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
                            onClick={() => previewSearchResult(result)}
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

        <div className="col col-gap-lg">
          <PreviewPanel feature="bible" title="Bible Preview" />
          <Card title="Preview tips">
            <ul className="hint-list">
              <li>
                Type the first three letters of a book (e.g. <code>Joh</code>), use ↑ ↓ then Enter
                or Tab to choose it.
              </li>
              <li>
                Type the chapter and press <code>Space</code> to move to the verse, type the verse
                and press <code>Space</code> for an optional ending verse, then <code>Enter</code>{' '}
                to load the passage (e.g. <code>John 3:16</code> or <code>John 3:16-17</code>).
              </li>
              <li>
                You can also type the full reference directly (<code>John 3:16-17</code>) or use the
                chapter and verse selectors.
              </li>
              <li>
                Use ← → in Preview to move through the passage slide by slide; <code>Enter</code>{' '}
                sends Preview to Live.
              </li>
              <li>
                Reference highlighting, backgrounds, typography and animation are configured in
                Settings → Bible.
              </li>
            </ul>
          </Card>
        </div>
      </div>

      <Modal
        open={translationModalOpen}
        title="Bible translations"
        onClose={() => setTranslationModalOpen(false)}
        size="xl"
        footer={
          <Button variant="primary" onClick={() => setTranslationModalOpen(false)}>
            Done
          </Button>
        }
      >
        <div className="col col-gap-lg">
          <div className="row-wrap">
            <Field label="Active translation" style={{ minWidth: 280 }}>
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
            <div className="row-wrap" style={{ alignSelf: 'flex-end' }}>
              <Button
                icon="upload"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
              >
                {importing ? 'Importing…' : 'Import translation'}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.txt,application/json,text/plain"
                style={{ display: 'none' }}
                aria-label="Import Bible translation file"
                onChange={(e) => void handleImportFile(e.target.files?.[0])}
              />
              {translation && (
                <Button icon="download" onClick={() => handleExportTranslation(translation)}>
                  Export
                </Button>
              )}
              {activeMeta && !activeIsBundled && (
                <Button
                  variant="danger"
                  icon="trash"
                  onClick={() => setDeleteTranslationId(activeMeta.id)}
                >
                  Remove
                </Button>
              )}
            </div>
          </div>

          <div className="row-wrap" role="group" aria-label="Quick translation switch">
            {translations.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`chip${m.id === activeSelectionId ? ' active' : ''}`}
                title={`${m.name} — ${m.licence}`}
                aria-pressed={m.id === activeSelectionId}
                onClick={() => translationSwitch(m.id)}
              >
                {m.abbreviation}
                {m.isDefault ? ' ★' : ''}
              </button>
            ))}
          </div>

          {activeMeta && translation && (
            <div className="col col-gap-sm">
              <div className="row-wrap">
                <Badge tone="gold">{activeMeta.abbreviation}</Badge>
                <strong>{activeMeta.name}</strong>
                <Badge tone="blue">{activeMeta.language}</Badge>
                <Badge tone={activeIsBundled ? 'green' : 'purple'}>
                  {activeIsBundled ? 'Bundled · offline' : 'Imported'}
                </Badge>
                <span className="small muted">
                  {activeMeta.verseCount.toLocaleString()} verses · Licence: {activeMeta.licence}
                </span>
              </div>
              {activeMeta.copyrightNotice && (
                <p className="small muted" style={{ margin: 0 }}>
                  {activeMeta.copyrightNotice}
                </p>
              )}
              {activeMeta.territorialRestrictions && (
                <Notice tone="warning">
                  <strong>Territorial restriction:</strong> {activeMeta.territorialRestrictions}
                </Notice>
              )}
              {activeMeta.trademarkNotice && (
                <Notice tone="info" icon="alert">
                  <strong>Trademark notice:</strong> {activeMeta.trademarkNotice}
                </Notice>
              )}
              {activeMeta.notes && <p className="tiny dim">{activeMeta.notes}</p>}
              <div className="row-wrap tiny">
                {activeMeta.sourceUrl && (
                  <a href={activeMeta.sourceUrl} target="_blank" rel="noreferrer noopener">
                    Source{activeMeta.sourceName ? `: ${activeMeta.sourceName}` : ''}
                  </a>
                )}
                {activeMeta.licenceUrl && (
                  <a href={activeMeta.licenceUrl} target="_blank" rel="noreferrer noopener">
                    Licence statement
                  </a>
                )}
                {activeMeta.sourceRetrieved && (
                  <span className="dim">Retrieved {activeMeta.sourceRetrieved}</span>
                )}
              </div>
            </div>
          )}

          <details>
            <summary className="strong small" style={{ cursor: 'pointer' }}>
              Import file format (for licensed or public-domain translations)
            </summary>
            <div className="col" style={{ marginTop: 10 }}>
              <p className="small muted">
                JSON:{' '}
                <code className="mono">
                  {
                    '{ "name", "abbreviation", "language", "licence", "sourceUrl", "books": { "John": { "3": ["verse 1", "verse 2"] } } }'
                  }
                </code>
              </p>
              <p className="small muted">
                Text: header lines <code className="mono"># Name: …</code>,{' '}
                <code className="mono"># Abbreviation: …</code>,{' '}
                <code className="mono"># Licence: …</code> followed by one verse per line, e.g.{' '}
                <code className="mono">John 3:16 For God so loved…</code>.
              </p>
              <p className="small muted">
                See docs/BIBLE_IMPORT.md for the full specification and legal guidance. Never import
                text you are not licensed to use.
              </p>
            </div>
          </details>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTranslationId !== null}
        title="Remove translation?"
        message="The imported translation will be deleted from this device. Bundled translations cannot be removed. You can import the file again later."
        confirmLabel="Remove translation"
        onCancel={() => setDeleteTranslationId(null)}
        onConfirm={() => {
          const id = deleteTranslationId;
          setDeleteTranslationId(null);
          if (!id) return;
          if (isBundledTranslationId(id)) {
            toast('Bundled translations cannot be removed.', 'error');
            return;
          }
          clearTranslationCache(id);
          void useAppStore
            .getState()
            .removeTranslation(id)
            .then(() => toast('Translation removed.'))
            .catch(() => toast('Could not remove the translation.', 'error'));
        }}
      />
    </div>
  );
}
