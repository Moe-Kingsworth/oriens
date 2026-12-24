import { useMemo, useState } from 'react';
import { BIBLE_BOOKS, BOOKS_BY_ID } from '../../lib/bible/books';
import {
  getAvailableChapters,
  getAvailableVerseNumbers,
  getTranslationBooks,
} from '../../lib/bible/translations';
import { normalizeSearch } from '../../lib/bible/books';
import type { BibleTranslation } from '../../types';
import { Button, Field, Input, Segmented } from '../ui';

export interface VisualBiblePickerProps {
  translation: BibleTranslation | null;
  bookId: string;
  chapter: number;
  verseStart: number | null;
  onSelectVerse: (bookId: string, chapter: number, verse: number) => void;
  onSelectChapter: (bookId: string, chapter: number) => void;
  onClose?: () => void;
}

type Step = 'books' | 'chapters' | 'verses';

/**
 * Visual Bible picker: Books → Chapters → Verses, reflecting the books,
 * chapters and verses actually available in the selected translation.
 */
export function VisualBiblePicker({
  translation,
  bookId,
  chapter,
  verseStart,
  onSelectVerse,
  onSelectChapter,
  onClose,
}: VisualBiblePickerProps) {
  const [step, setStep] = useState<Step>('books');
  const [testament, setTestament] = useState<'all' | 'old' | 'new'>('all');
  const [filter, setFilter] = useState('');
  const [selectedBookId, setSelectedBookId] = useState(bookId);
  const [selectedChapter, setSelectedChapter] = useState(chapter);

  const availableBooks = useMemo(() => {
    const present = getTranslationBooks(translation);
    const ids = new Set(present.map((b) => b.id));
    // When the translation has not loaded yet, fall back to the full canon so
    // the picker is still usable; once loaded, it reflects actual contents.
    return translation ? BIBLE_BOOKS.filter((b) => ids.has(b.id)) : BIBLE_BOOKS;
  }, [translation]);

  const filteredBooks = useMemo(() => {
    const needle = normalizeSearch(filter);
    return availableBooks.filter((book) => {
      if (testament !== 'all' && book.testament !== testament) return false;
      if (!needle) return true;
      return (
        normalizeSearch(book.name).includes(needle) ||
        book.aliases.some((alias) => normalizeSearch(alias).includes(needle))
      );
    });
  }, [availableBooks, testament, filter]);

  const selectedBook = BOOKS_BY_ID[selectedBookId] ?? availableBooks[0] ?? null;
  const chapters = useMemo(() => {
    if (!selectedBook) return [];
    const available = getAvailableChapters(translation, selectedBook.id);
    if (available.length > 0) return available;
    return Array.from({ length: selectedBook.chapters }, (_, i) => i + 1);
  }, [translation, selectedBook]);

  const verses = useMemo(() => {
    if (!selectedBook) return [];
    const available = getAvailableVerseNumbers(translation, selectedBook.id, selectedChapter);
    return available;
  }, [translation, selectedBook, selectedChapter]);

  const resetToBooks = () => {
    setStep('books');
    setSelectedBookId(bookId);
    setSelectedChapter(chapter);
  };

  const chooseBook = (id: string) => {
    setSelectedBookId(id);
    setSelectedChapter(1);
    setStep('chapters');
  };

  const chooseChapter = (n: number) => {
    setSelectedChapter(n);
    onSelectChapter(selectedBookId, n);
    setStep('verses');
  };

  const chooseVerse = (n: number) => {
    onSelectVerse(selectedBookId, selectedChapter, n);
  };

  return (
    <div className="bible-picker" role="group" aria-label="Visual Bible picker">
      <div className="bible-picker-head">
        <div className="bible-picker-crumbs">
          <button
            type="button"
            className={`bible-picker-crumb${step === 'books' ? ' active' : ''}`}
            onClick={resetToBooks}
          >
            Books
          </button>
          {selectedBook && step !== 'books' && (
            <>
              <span className="bible-picker-sep">›</span>
              <button
                type="button"
                className={`bible-picker-crumb${step === 'chapters' ? ' active' : ''}`}
                onClick={() => setStep('chapters')}
              >
                {selectedBook.name}
              </button>
            </>
          )}
          {selectedBook && step === 'verses' && (
            <>
              <span className="bible-picker-sep">›</span>
              <span className="bible-picker-crumb active">Chapter {selectedChapter}</span>
            </>
          )}
        </div>
        {onClose && (
          <Button size="sm" icon="x" onClick={onClose}>
            Close
          </Button>
        )}
      </div>

      {step === 'books' && (
        <div className="col col-gap-sm">
          <div className="row-wrap" style={{ alignItems: 'flex-end' }}>
            <Field label="Search books" className="grow" style={{ minWidth: 180 }}>
              <Input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter books…"
                aria-label="Filter Bible books"
              />
            </Field>
            <Segmented
              value={testament}
              onChange={setTestament}
              ariaLabel="Testament filter"
              options={[
                { value: 'all', label: 'All Books' },
                { value: 'old', label: 'Old Testament' },
                { value: 'new', label: 'New Testament' },
              ]}
            />
          </div>
          <div className="bible-picker-grid" role="listbox" aria-label="Bible books">
            {filteredBooks.map((book) => (
              <button
                key={book.id}
                type="button"
                role="option"
                aria-selected={book.id === selectedBookId}
                className={`bible-picker-book${book.id === bookId ? ' current' : ''}${book.id === selectedBookId ? ' selected' : ''}`}
                title={`${book.name} (${book.chapters} chapters)`}
                onClick={() => chooseBook(book.id)}
              >
                <span className="bible-picker-book-name">{book.name}</span>
                <small>{book.aliases[0]?.toUpperCase() ?? ''}</small>
              </button>
            ))}
            {filteredBooks.length === 0 && (
              <p className="small muted" style={{ margin: 0 }}>
                No book matches “{filter}”.
              </p>
            )}
          </div>
        </div>
      )}

      {step === 'chapters' && selectedBook && (
        <div className="col col-gap-sm">
          <div className="row-wrap" style={{ alignItems: 'center' }}>
            <span className="section-label" style={{ margin: 0 }}>
              {selectedBook.name}
            </span>
            <span className="tiny dim">{chapters.length} chapters available</span>
          </div>
          <div
            className="bible-picker-nums"
            role="listbox"
            aria-label={`${selectedBook.name} chapters`}
          >
            {chapters.map((n) => (
              <button
                key={n}
                type="button"
                role="option"
                aria-selected={n === selectedChapter}
                className={`bible-picker-num${n === chapter && selectedBook.id === bookId ? ' current' : ''}${n === selectedChapter ? ' selected' : ''}`}
                onClick={() => chooseChapter(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 'verses' && selectedBook && (
        <div className="col col-gap-sm">
          <div className="row-wrap" style={{ alignItems: 'center' }}>
            <span className="section-label" style={{ margin: 0 }}>
              {selectedBook.name} {selectedChapter}
            </span>
            <span className="tiny dim">{verses.length} verses available</span>
          </div>
          {verses.length === 0 ? (
            <p className="small muted" style={{ margin: 0 }}>
              No verses are available in this chapter for the selected translation.
            </p>
          ) : (
            <div
              className="bible-picker-nums"
              role="listbox"
              aria-label={`${selectedBook.name} ${selectedChapter} verses`}
            >
              {verses.map((n) => (
                <button
                  key={n}
                  type="button"
                  role="option"
                  aria-selected={n === verseStart}
                  className={`bible-picker-num verse${n === verseStart ? ' selected' : ''}`}
                  title={`${selectedBook.name} ${selectedChapter}:${n}`}
                  onClick={() => chooseVerse(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
