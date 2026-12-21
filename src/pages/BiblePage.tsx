import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BibleTranslation,
  Slide,
  SlideLayout,
  SlideTextAlign,
  SlideVerticalPosition,
  TranslationMeta,
} from '../types';
import {
  BIBLE_BOOKS,
  BOOKS_BY_ID,
  booksByTestament,
  formatReference,
  getChapterCount,
  getVerseCount,
  parseReference,
  searchBooks,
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
import { FONT_FAMILIES } from '../lib/defaults';
import { biblePassageToSlides } from '../lib/slides/generate';
import { downloadTextFile, readFileAsText } from '../lib/importExport';
import { useAppStore } from '../store/appStore';
import { clearTranslationCache, useBibleStore } from '../store/bibleStore';
import { useLiveStore } from '../store/liveStore';
import { toast } from '../store/uiStore';
import {
  Badge,
  Button,
  Card,
  ColorField,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Notice,
  PageHeader,
  RangeField,
  Segmented,
  Select,
  Textarea,
} from '../components/ui';
import { SlidePreview } from '../components/presentation/SlidePreview';

type PassageView = 'browse' | 'search';

function translationOptionLabel(meta: TranslationMeta): string {
  return `${meta.abbreviation} — ${meta.name}${meta.isDefault ? ' (Default)' : ''}`;
}

function fallbackVerseNumbers(bookId: string, chapter: number): number[] {
  const count = Math.max(getVerseCount(bookId, chapter), 1);
  return Array.from({ length: count }, (_, i) => i + 1);
}

export function BiblePage() {
  const translation = useBibleStore((s) => s.translation);
  const translationId = useBibleStore((s) => s.translationId);
  const loadingTranslation = useBibleStore((s) => s.loading);
  const translationError = useBibleStore((s) => s.error);
  const translations = useAppStore((s) => s.data.translations);
  const settings = useAppStore((s) => s.data.settings);
  const manualPassages = useAppStore((s) => s.data.manualPassages);

  const [view, setView] = useState<PassageView>('browse');
  const [testament, setTestament] = useState<'old' | 'new'>('new');
  const [bookQuery, setBookQuery] = useState('');
  const [bookId, setBookId] = useState('john');
  const [chapter, setChapter] = useState(3);
  const [verseStart, setVerseStart] = useState(16);
  const [verseEnd, setVerseEnd] = useState(16);
  const [jumpRef, setJumpRef] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleteTranslationId, setDeleteTranslationId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Scripture display options (applied as per-slide overrides)
  const [fontSize, setFontSize] = useState(settings.theme.fontSize);
  const [fontColor, setFontColor] = useState(settings.theme.fontColor);
  const [referenceColor, setReferenceColor] = useState(settings.theme.scriptureRefColor);
  const [fontFamily, setFontFamily] = useState(settings.theme.fontFamily);
  const [textAlign, setTextAlign] = useState<SlideTextAlign>(settings.theme.textAlign);
  const [verticalPosition, setVerticalPosition] = useState<SlideVerticalPosition>(
    settings.theme.verticalPosition,
  );
  const [layoutMode, setLayoutMode] =
    useState<Extract<SlideLayout, 'scripture' | 'content'>>('scripture');

  // Manual passage form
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

  const filteredBooks = useMemo(() => {
    if (!bookQuery.trim()) return booksByTestament(testament);
    // When searching, show matches across both testaments.
    return searchBooks(bookQuery);
  }, [bookQuery, testament]);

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

  useEffect(() => {
    if (chapter > chapterCount) setChapter(1);
  }, [chapter, chapterCount]);

  const selectBook = (id: string) => {
    setBookId(id);
    setChapter(1);
    setVerseStart(1);
    setVerseEnd(1);
    const found = BOOKS_BY_ID[id];
    if (found) setTestament(found.testament);
  };

  const selectChapter = (n: number) => {
    setChapter(n);
    setVerseStart(1);
    setVerseEnd(1);
  };

  const applyOverrides = (slides: Slide[]): Slide[] =>
    slides.map((slide) => ({
      ...slide,
      layout: layoutMode,
      textAlign,
      verticalPosition,
      style: {
        ...(slide.style ?? {}),
        fontSize,
        fontColor,
        referenceColor,
        fontFamily,
      },
    }));

  const buildPassageSlides = (): Slide[] => {
    const referenceOnly = formatReference(bookId, chapter, safeStart, safeEnd);
    const base = passage
      ? biblePassageToSlides({
          bookId,
          chapter,
          reference: passage.reference,
          verses: passage.verses,
          translationLabel,
        })
      : biblePassageToSlides({ reference: referenceOnly, verses: [] });
    return applyOverrides(base);
  };

  const generatedSlides = buildPassageSlides();
  const previewSlide = generatedSlides[0] ?? null;

  const projectSlides = (slides: Slide[], title: string) => {
    if (slides.length === 0) {
      toast('Nothing to project.', 'error');
      return;
    }
    useLiveStore.getState().presentSlides(slides, title);
    toast(`Presenting: ${title}${translation ? ` (${translation.meta.abbreviation})` : ''}`);
  };

  const jumpToPosition = (
    targetBookId: string,
    targetChapter: number,
    start?: number | null,
    end?: number | null,
  ) => {
    setBookId(targetBookId);
    const found = BOOKS_BY_ID[targetBookId];
    if (found) setTestament(found.testament);
    setChapter(targetChapter);
    const list = translation
      ? getAvailableVerseNumbers(translation, targetBookId, targetChapter)
      : [];
    const verses = list.length > 0 ? list : fallbackVerseNumbers(targetBookId, targetChapter);
    const first = verses[0] ?? 1;
    const last = verses[verses.length - 1] ?? first;
    const wantedStart = start ?? first;
    const resolvedStart = verses.includes(wantedStart)
      ? wantedStart
      : (verses.find((v) => v >= wantedStart) ?? first);
    const wantedEnd = end ?? start ?? last;
    const resolvedEnd =
      wantedEnd >= resolvedStart && verses.includes(wantedEnd)
        ? wantedEnd
        : (verses.filter((v) => v <= wantedEnd && v >= resolvedStart).pop() ??
          verses.filter((v) => v >= resolvedStart)[0] ??
          resolvedStart);
    setVerseStart(resolvedStart);
    setVerseEnd(resolvedEnd);
    setView('browse');
  };

  const handleJumpReference = () => {
    const parsed = parseReference(jumpRef);
    if (!parsed) {
      toast('Could not read that reference. Try "John 3:16-18" or "Psalm 23".', 'error');
      return;
    }
    jumpToPosition(parsed.bookId, parsed.chapter, parsed.verseStart, parsed.verseEnd);
    toast(
      `Selected ${formatReference(parsed.bookId, parsed.chapter, parsed.verseStart, parsed.verseEnd)}`,
    );
  };

  const projectSearchResult = (result: BibleSearchResult) => {
    if (!translation) return;
    const verseRef = formatReference(result.bookId, result.chapter, result.verse, result.verse);
    const slides = applyOverrides(
      biblePassageToSlides({
        bookId: result.bookId,
        chapter: result.chapter,
        reference: verseRef,
        verses: [{ number: result.verse, text: result.text }],
        translationLabel,
      }),
    );
    projectSlides(slides, verseRef);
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

  const handleProjectManual = () => {
    if (!manualText.trim() && !manualReference.trim()) {
      toast('Enter a reference and the passage text.', 'error');
      return;
    }
    const base = biblePassageToSlides({
      reference: manualReference.trim() || 'Scripture',
      verses: manualText.trim() ? [{ number: 1, text: manualText.trim() }] : [],
      translationLabel: manualLabel.trim() || 'Manual entry',
    });
    projectSlides(applyOverrides(base), manualReference.trim() || 'Scripture');
  };

  const activeMeta = translation?.meta ?? translations.find((m) => m.id === translationId) ?? null;
  const activeSelectionId = translationId ?? translation?.meta.id ?? '';
  const activeIsBundled = activeMeta ? activeMeta.availability === 'bundled' : false;
  const translationSwitch = (id: string) => {
    void useBibleStore.getState().setTranslationId(id);
  };

  return (
    <div className="page">
      <PageHeader
        title="Bible & Scripture"
        subtitle="Read, search and project scripture from bundled public-domain translations (King James Version by default) or import translations you are licensed to use."
        actions={
          <>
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
          </>
        }
      />

      {importError && <Notice tone="error">{importError}</Notice>}

      <Card
        title="Bible translations"
        description="Bundled public-domain translations work offline. Imported translations stay on this device. Source and licence details are always shown."
        actions={
          activeMeta && (
            <>
              <Button
                size="sm"
                icon="download"
                disabled={!translation}
                onClick={() => handleExportTranslation(translation)}
              >
                Export
              </Button>
              {!activeIsBundled && (
                <Button
                  size="sm"
                  variant="danger"
                  icon="trash"
                  onClick={() => setDeleteTranslationId(activeMeta.id)}
                >
                  Remove
                </Button>
              )}
            </>
          )
        }
      >
        <div className="col col-gap-lg">
          <div className="form-grid">
            <Field label="Active translation">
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
            <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <Button
                icon="upload"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
              >
                Import another
              </Button>
              {activeSelectionId && translationError && (
                <Button icon="refresh" onClick={() => translationSwitch(activeSelectionId)}>
                  Retry loading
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

          {loadingTranslation && (
            <p className="small muted">Loading {activeMeta?.abbreviation ?? 'translation'}…</p>
          )}
          {!loadingTranslation && translationError && (
            <Notice tone="error">
              {translationError} Check that the translation files are being served with the app,
              then retry.
            </Notice>
          )}

          {activeMeta && translation && (
            <div className="col col-gap-sm">
              <div className="row-wrap">
                <Badge tone="gold">{activeMeta.abbreviation}</Badge>
                <strong>{activeMeta.name}</strong>
                <Badge tone="blue">{activeMeta.language}</Badge>
                <Badge tone={activeIsBundled ? 'green' : 'purple'}>
                  {activeIsBundled ? 'Bundled · offline' : 'Imported'}
                </Badge>
                {activeMeta.isDefault && <Badge tone="gold">Default</Badge>}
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
              {activeMeta.notes && (
                <p className="tiny dim" style={{ margin: 0 }}>
                  {activeMeta.notes}
                </p>
              )}
              <div className="row-wrap tiny">
                {activeMeta.sourceUrl && (
                  <a
                    href={activeMeta.sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    style={{ color: 'var(--gold)' }}
                  >
                    Source{activeMeta.sourceName ? `: ${activeMeta.sourceName}` : ''}
                  </a>
                )}
                {activeMeta.licenceUrl && (
                  <a
                    href={activeMeta.licenceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    style={{ color: 'var(--gold)' }}
                  >
                    Licence statement
                  </a>
                )}
                {activeMeta.sourceArchiveUrl && (
                  <a
                    href={activeMeta.sourceArchiveUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    style={{ color: 'var(--gold)' }}
                  >
                    Source archive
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
                <code className="mono">John 3:16 For God so loved…</code>. Book names, slugs and
                common abbreviations are accepted.
              </p>
              <p className="small muted">
                See docs/BIBLE_IMPORT.md for the full specification and legal guidance. Never import
                text you are not licensed to use.
              </p>
            </div>
          </details>
        </div>
      </Card>

      <div className="bible-layout">
        <Card
          title="Read & find passages"
          description="Browse books, chapters and verses or search the full text of the active translation."
        >
          <div className="col col-gap-lg">
            <Segmented
              value={view}
              onChange={setView}
              ariaLabel="Bible view"
              options={[
                { value: 'browse', label: 'Browse', icon: 'book' },
                { value: 'search', label: 'Search text', icon: 'search' },
              ]}
            />

            {view === 'browse' ? (
              <>
                <div className="row-wrap">
                  <div className="search-box grow" style={{ minWidth: 180 }}>
                    <input
                      type="search"
                      className="search-input"
                      value={bookQuery}
                      aria-label="Quick book search"
                      placeholder="Type book name or first 3 letters (e.g. Joh)"
                      onChange={(e) => setBookQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && filteredBooks.length > 0) {
                          e.preventDefault();
                          selectBook(filteredBooks[0].id);
                          setBookQuery('');
                        }
                      }}
                    />
                  </div>
                  <Field label="Reference jump" style={{ minWidth: 170 }}>
                    <Input
                      value={jumpRef}
                      onChange={(e) => setJumpRef(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleJumpReference();
                      }}
                      placeholder="John 3:16-18"
                      aria-label="Jump to Bible reference"
                    />
                  </Field>
                  <Button size="sm" onClick={handleJumpReference} style={{ alignSelf: 'flex-end' }}>
                    Go
                  </Button>
                </div>

                <div>
                  <div className="row-between" style={{ marginBottom: 8 }}>
                    <span className="section-label" style={{ marginBottom: 0 }}>
                      {bookQuery.trim()
                        ? `Search results (${filteredBooks.length})`
                        : testament === 'old'
                          ? 'Old Testament'
                          : 'New Testament'}
                    </span>
                    {!bookQuery.trim() && (
                      <Segmented
                        value={testament}
                        onChange={setTestament}
                        ariaLabel="Testament"
                        options={[
                          { value: 'old', label: 'Old Testament' },
                          { value: 'new', label: 'New Testament' },
                        ]}
                      />
                    )}
                  </div>
                  {filteredBooks.length === 0 ? (
                    <p className="small muted">No book matches “{bookQuery}”.</p>
                  ) : (
                    <div className="book-grid" role="listbox" aria-label="Bible books">
                      {filteredBooks.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          role="option"
                          aria-selected={b.id === bookId}
                          className={`book-btn${b.id === bookId ? ' active' : ''}`}
                          title={`${b.name} — ${b.chapters} chapters`}
                          onClick={() => {
                            selectBook(b.id);
                            setBookQuery('');
                          }}
                        >
                          {b.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="row-wrap" style={{ alignItems: 'flex-end', gap: 12 }}>
                  <Field label={`Chapter (${book.name})`} style={{ minWidth: 150 }}>
                    <Select value={chapter} onChange={(e) => selectChapter(Number(e.target.value))}>
                      {Array.from({ length: chapterCount }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          Chapter {n}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="From verse" style={{ minWidth: 100 }}>
                    <Select
                      value={safeStart}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        setVerseStart(n);
                        if (safeEnd < n) setVerseEnd(n);
                      }}
                    >
                      {availableVerses.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="To verse" style={{ minWidth: 100 }}>
                    <Select value={safeEnd} onChange={(e) => setVerseEnd(Number(e.target.value))}>
                      {availableVerses
                        .filter((n) => n >= safeStart)
                        .map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                    </Select>
                  </Field>
                  <Button
                    variant="primary"
                    icon="play"
                    onClick={() => projectSlides(generatedSlides, reference)}
                  >
                    {passage ? 'Project passage' : 'Project reference'}
                  </Button>
                </div>

                <div>
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <span className="section-label" style={{ marginBottom: 0 }}>
                      {book.name} {chapter}:{safeStart}
                      {safeEnd !== safeStart ? `-${safeEnd}` : ''}
                    </span>
                    <span className="tiny dim">
                      {translation
                        ? `${translation.meta.abbreviation} · ${availableVerses.length} available verse${availableVerses.length === 1 ? '' : 's'} in this chapter`
                        : loadingTranslation
                          ? 'Loading…'
                          : 'No translation loaded'}
                    </span>
                  </div>
                  {passage ? (
                    <div className="verse-preview">
                      {passage.verses.map((v) => (
                        <div className="verse-row" key={v.number}>
                          <span className="verse-num">{v.number}</span>
                          <span className="verse-text">{v.text}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Notice tone={translation ? 'warning' : 'info'}>
                      {translation
                        ? `No text for ${book.name} ${chapter}:${safeStart} in ${translation.meta.abbreviation}.`
                        : loadingTranslation
                          ? 'Loading the active translation…'
                          : 'Select a bundled translation or import one to read verses here. You can still project references or enter a manual passage below.'}
                    </Notice>
                  )}
                </div>
              </>
            ) : (
              <div className="col">
                {!translation ? (
                  <Notice tone="info">
                    {loadingTranslation
                      ? 'Loading the active translation…'
                      : 'A translation must be loaded before searching.'}
                  </Notice>
                ) : (
                  <>
                    <Field
                      label={`Search the full text of ${translation.meta.name} (${translation.meta.abbreviation})`}
                      hint="All words must match (case-insensitive). Wrap a phrase in double quotes for exact wording."
                    >
                      <Input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="e.g. shepherd, “God so loved”, resurrection"
                        aria-label="Search Bible text"
                      />
                    </Field>
                    {searchQuery.trim().length > 0 && searchQuery.trim().length < 2 && (
                      <p className="small muted">Type at least 2 characters to search.</p>
                    )}
                    {searchQuery.trim().length >= 2 && (
                      <>
                        <div className="row-between">
                          <span className="small muted">
                            {searchResponse.total === 0
                              ? 'No matching verses.'
                              : `${searchResponse.total.toLocaleString()} matching verse${searchResponse.total === 1 ? '' : 's'}${searchResponse.truncated ? ` · showing first ${searchResponse.results.length}` : ''}`}
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="x"
                            onClick={() => setSearchQuery('')}
                          >
                            Clear
                          </Button>
                        </div>
                        {searchResponse.results.length === 0 ? (
                          <EmptyState
                            compact
                            icon="search"
                            title="No verses found"
                            message={`No verses in ${translation.meta.abbreviation} match “${searchQuery.trim()}”. Try fewer or different words.`}
                          />
                        ) : (
                          <div className="verse-preview" style={{ maxHeight: 420 }}>
                            {searchResponse.results.map((result) => (
                              <div
                                key={`${result.bookId}-${result.chapter}-${result.verse}`}
                                className="search-result"
                              >
                                <div className="search-result-head">
                                  <strong style={{ color: 'var(--gold)' }}>
                                    {result.reference}
                                  </strong>
                                  <div className="row">
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() =>
                                        jumpToPosition(
                                          result.bookId,
                                          result.chapter,
                                          result.verse,
                                          result.verse,
                                        )
                                      }
                                    >
                                      Open
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="primary"
                                      icon="play"
                                      onClick={() => projectSearchResult(result)}
                                    >
                                      Present
                                    </Button>
                                  </div>
                                </div>
                                <p className="verse-text" style={{ margin: 0 }}>
                                  {result.text}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </Card>

        <div className="col col-gap-lg">
          <Card
            title="Scripture display"
            description="Changes apply to the slides you project from this page."
          >
            <div className="col col-gap-lg">
              <div className="form-grid">
                <Field label="Presentation layout">
                  <Select
                    value={layoutMode}
                    onChange={(e) =>
                      setLayoutMode(e.target.value as Extract<SlideLayout, 'scripture' | 'content'>)
                    }
                  >
                    <option value="scripture">Scripture (reference above text)</option>
                    <option value="content">Simple content</option>
                  </Select>
                </Field>
                <Field label="Font family">
                  <Select value={fontFamily} onChange={(e) => setFontFamily(e.target.value)}>
                    {!FONT_FAMILIES.some((f) => f.stack === fontFamily) && (
                      <option value={fontFamily}>Theme font</option>
                    )}
                    {FONT_FAMILIES.map((f) => (
                      <option key={f.id} value={f.stack}>
                        {f.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Alignment">
                  <Select
                    value={textAlign}
                    onChange={(e) => setTextAlign(e.target.value as SlideTextAlign)}
                  >
                    <option value="left">Left</option>
                    <option value="center">Centre</option>
                    <option value="right">Right</option>
                  </Select>
                </Field>
                <Field label="Vertical position">
                  <Select
                    value={verticalPosition}
                    onChange={(e) => setVerticalPosition(e.target.value as SlideVerticalPosition)}
                  >
                    <option value="top">Top</option>
                    <option value="center">Middle</option>
                    <option value="bottom">Bottom</option>
                  </Select>
                </Field>
                <RangeField
                  label="Font size"
                  value={fontSize}
                  min={28}
                  max={100}
                  unit="px"
                  onChange={setFontSize}
                />
                <div className="col">
                  <ColorField
                    label="Scripture text colour"
                    value={fontColor}
                    onChange={setFontColor}
                  />
                </div>
                <ColorField
                  label="Scripture reference colour"
                  value={referenceColor}
                  onChange={setReferenceColor}
                />
                <div className="row" style={{ alignItems: 'flex-end' }}>
                  <Button
                    size="sm"
                    icon="refresh"
                    onClick={() => {
                      const t = useAppStore.getState().data.settings.theme;
                      setFontSize(t.fontSize);
                      setFontColor(t.fontColor);
                      setReferenceColor(t.scriptureRefColor);
                      setFontFamily(t.fontFamily);
                      setTextAlign(t.textAlign);
                      setVerticalPosition(t.verticalPosition);
                    }}
                  >
                    Reset to theme
                  </Button>
                </div>
              </div>

              <div>
                <div className="row-between" style={{ marginBottom: 6 }}>
                  <span className="section-label" style={{ marginBottom: 0 }}>
                    Slide preview ({generatedSlides.length} slide
                    {generatedSlides.length === 1 ? '' : 's'})
                  </span>
                  <Button
                    size="sm"
                    variant="primary"
                    icon="play"
                    onClick={() => projectSlides(generatedSlides, reference)}
                  >
                    Present
                  </Button>
                </div>
                {previewSlide ? (
                  <div className="stage-frame">
                    <SlidePreview slide={previewSlide} />
                  </div>
                ) : (
                  <EmptyState compact icon="book" title="No preview available" />
                )}
                <p className="tiny dim" style={{ marginTop: 6 }}>
                  Slides show the Bible reference and the translation name (
                  {translationLabel ?? 'translation'}) so the audience and operators always know
                  which text is being read.
                </p>
              </div>
            </div>
          </Card>

          <Card
            title="Manual passage"
            description="Type or paste any passage to project it immediately — no translation file required."
          >
            <div className="col col-gap-lg">
              <div className="form-grid">
                <Field label="Reference" hint="Formatted in the reference colour">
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
                    rows={4}
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    placeholder="Type or paste the scripture text…"
                  />
                </Field>
              </div>
              <div className="toolbar">
                <Button variant="primary" icon="play" onClick={handleProjectManual}>
                  Project passage
                </Button>
                <Button icon="plus" onClick={handleSaveManualPassage}>
                  Save passage
                </Button>
              </div>

              {manualPassages.length > 0 && (
                <div className="col col-gap-sm">
                  <span className="section-label" style={{ marginBottom: 2 }}>
                    Saved passages ({manualPassages.length})
                  </span>
                  {manualPassages.map((p) => (
                    <div className="programme-item" key={p.id}>
                      <div className="grow">
                        <div className="list-item-title truncate">{p.reference}</div>
                        <div className="list-item-sub clamp-2">{p.text || 'No text'}</div>
                        <div className="tiny dim">{p.translationLabel}</div>
                      </div>
                      <Button
                        size="sm"
                        variant="primary"
                        icon="play"
                        onClick={() => {
                          const slides = applyOverrides(
                            biblePassageToSlides({
                              reference: p.reference,
                              verses: p.text ? [{ number: 1, text: p.text }] : [],
                              translationLabel: p.translationLabel,
                            }),
                          );
                          projectSlides(slides, p.reference);
                        }}
                      >
                        Present
                      </Button>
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
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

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
