import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  Slide,
  SlideLayout,
  SlideTextAlign,
  SlideVerticalPosition,
  BibleTranslation,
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
  getChapterVerses,
  getPassage,
  parseTranslationFile,
  serializeTranslation,
  TranslationImportError,
} from '../lib/bible/translations';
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

export function BiblePage() {
  const translation = useBibleStore((s) => s.translation);
  const translationId = useBibleStore((s) => s.translationId);
  const loadingTranslation = useBibleStore((s) => s.loading);
  const translations = useAppStore((s) => s.data.translations);
  const settings = useAppStore((s) => s.data.settings);
  const manualPassages = useAppStore((s) => s.data.manualPassages);

  const [testament, setTestament] = useState<'old' | 'new'>('new');
  const [bookQuery, setBookQuery] = useState('');
  const [bookId, setBookId] = useState('john');
  const [chapter, setChapter] = useState(3);
  const [verseStart, setVerseStart] = useState(16);
  const [verseEnd, setVerseEnd] = useState(16);
  const [jumpRef, setJumpRef] = useState('');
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
  const chapterVerses = translation ? getChapterVerses(translation, bookId, chapter) : [];
  const maxVerse = translation
    ? Math.max(chapterVerses.length, 1)
    : Math.max(getVerseCount(bookId, chapter), 1);
  const safeStart = Math.min(verseStart, maxVerse);
  const safeEnd = Math.min(Math.max(verseEnd, safeStart), maxVerse);
  const reference = formatReference(bookId, chapter, safeStart, safeEnd);
  const passage = getPassage(translation, bookId, chapter, safeStart, safeEnd);

  const filteredBooks = useMemo(() => {
    const matches = searchBooks(bookQuery);
    if (!bookQuery.trim()) return booksByTestament(testament);
    // When searching, show matches across both testaments.
    return matches;
  }, [bookQuery, testament]);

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

  const generatedSlides = useMemo(() => {
    const referenceOnly = formatReference(bookId, chapter, safeStart, safeEnd);
    const base = passage
      ? biblePassageToSlides({
          bookId,
          chapter,
          reference: passage.reference,
          verses: passage.verses,
          translationLabel: translation?.meta.abbreviation,
        })
      : biblePassageToSlides({ reference: referenceOnly, verses: [] });
    return base.map((slide) => ({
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
  }, [
    passage,
    bookId,
    chapter,
    safeStart,
    safeEnd,
    translation,
    layoutMode,
    textAlign,
    verticalPosition,
    fontSize,
    fontColor,
    referenceColor,
    fontFamily,
  ]);

  const projectSlides = (slides: Slide[], title: string) => {
    if (slides.length === 0) {
      toast('Nothing to project.', 'error');
      return;
    }
    useLiveStore.getState().presentSlides(slides, title);
    toast(`Presenting: ${title}`);
  };

  const handleJumpReference = () => {
    const parsed = parseReference(jumpRef);
    if (!parsed) {
      toast('Could not read that reference. Try "John 3:16-18" or "Psalm 23".', 'error');
      return;
    }
    selectBook(parsed.bookId);
    setChapter(parsed.chapter);
    const maxForChapter = translation
      ? Math.max(getChapterVerses(translation, parsed.bookId, parsed.chapter).length, 1)
      : Math.max(getVerseCount(parsed.bookId, parsed.chapter), 1);
    const start = parsed.verseStart ?? 1;
    setVerseStart(start);
    setVerseEnd(parsed.verseEnd ?? parsed.verseStart ?? maxForChapter);
    toast(
      `Selected ${formatReference(parsed.bookId, parsed.chapter, parsed.verseStart, parsed.verseEnd)}`,
    );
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

  const previewSlide = generatedSlides[0] ?? null;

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

  return (
    <div className="page">
      <PageHeader
        title="Bible & Scripture"
        subtitle="Navigate all 66 books, select chapters and verses, and present clean scripture slides. Import translations you are licensed to use."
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
        description="SHILOH does not bundle Bible text. Import translations you are legally permitted to use — the source and licence are always shown."
        actions={
          translation && (
            <>
              <Button
                size="sm"
                icon="download"
                onClick={() => handleExportTranslation(translation)}
              >
                Export
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon="trash"
                onClick={() => setDeleteTranslationId(translation.meta.id)}
              >
                Remove
              </Button>
            </>
          )
        }
      >
        {translations.length === 0 ? (
          <div className="col">
            <Notice tone="info">
              No translation loaded yet. Use <strong>Import translation</strong> to load a JSON or
              text file you are licensed to use (for example a public-domain translation). You can
              still browse books, chapters and verses and project manually entered passages.
            </Notice>
            <details>
              <summary className="strong small" style={{ cursor: 'pointer' }}>
                Import file format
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
                  See docs/BIBLE_IMPORT.md in the repository for the full specification and a
                  minimal example.
                </p>
              </div>
            </details>
          </div>
        ) : (
          <div className="col">
            <div className="form-grid">
              <Field label="Active translation">
                <Select
                  value={translationId ?? ''}
                  onChange={(e) =>
                    void useBibleStore.getState().setTranslationId(e.target.value || null)
                  }
                >
                  {translations.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.abbreviation})
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <Button
                  icon="upload"
                  disabled={importing}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Import another
                </Button>
              </div>
            </div>
            {loadingTranslation && <p className="small muted">Loading translation…</p>}
            {translation && (
              <div className="row-wrap">
                <Badge tone="gold">{translation.meta.abbreviation}</Badge>
                <Badge tone="blue">{translation.meta.language}</Badge>
                <span className="small muted">
                  <strong>{translation.meta.name}</strong> ·{' '}
                  {translation.meta.verseCount.toLocaleString()} verses · Licence:{' '}
                  {translation.meta.licence}
                  {translation.meta.sourceUrl ? (
                    <>
                      {' · '}
                      <a
                        href={translation.meta.sourceUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        style={{ color: 'var(--gold)' }}
                      >
                        Source
                      </a>
                    </>
                  ) : null}
                </span>
              </div>
            )}
            {translations.length > 1 && (
              <div className="row-wrap">
                {translations.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`chip${m.id === translationId ? ' active' : ''}`}
                    onClick={() => void useBibleStore.getState().setTranslationId(m.id)}
                  >
                    {m.abbreviation}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      <div className="bible-layout">
        <Card
          title="Choose a passage"
          description="Pick a book, chapter and verse — or type a reference."
        >
          <div className="col col-gap-lg">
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
                  {Array.from({ length: maxVerse }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="To verse" style={{ minWidth: 100 }}>
                <Select value={safeEnd} onChange={(e) => setVerseEnd(Number(e.target.value))}>
                  {Array.from({ length: maxVerse }, (_, i) => i + 1)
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
                    ? `${chapterVerses.length} verses in ${translation.meta.abbreviation}`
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
                <Notice tone="warning">
                  {translation
                    ? `No text for ${book.name} ${chapter} in ${translation.meta.abbreviation}.`
                    : 'Import a licensed translation to read verses here, or use manual passage entry below.'}
                </Notice>
              )}
            </div>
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
                    placeholder="e.g. KJV, Church bulletin"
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
        message="The translation text will be deleted from this device. You can import it again later from your licensed source file."
        confirmLabel="Remove translation"
        onCancel={() => setDeleteTranslationId(null)}
        onConfirm={() => {
          const id = deleteTranslationId;
          setDeleteTranslationId(null);
          if (!id) return;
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
