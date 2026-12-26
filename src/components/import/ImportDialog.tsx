import { useId, useRef, useState } from 'react';
import type { Announcement, ChoirLyrics, Hymn, Note, Prayer } from '../../types';
import {
  describeImportDraft,
  describeExistingRecords,
  parseImport,
  readImportFile,
  validateImportDraft,
  type ChoirImportDraft,
  type HymnImportDraft,
  type ImportDraftMap,
  type ImportKind,
  type AnnouncementImportDraft,
  type NotesImportDraft,
  type PrayerImportDraft,
} from '../../lib/import/contentImport';
import { parseHymnText } from '../../lib/import/contentImport';
import { Button, Field, Input, Modal, Notice, Textarea, Toggle } from '../ui';

interface ImportDialogProps<K extends ImportKind> {
  open: boolean;
  kind: K;
  title: string;
  onClose: () => void;
  /** Import accepted drafts; returns the number saved. Existing records are never overwritten. */
  onImport: (drafts: ImportDraftMap[K][]) => number;
  existing: {
    notes?: Note[];
    prayers?: Prayer[];
    announcements?: Announcement[];
    hymns?: Hymn[];
    choirLyrics?: ChoirLyrics[];
  };
}

function splitParts(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function ImportDialog<K extends ImportKind>({
  open,
  kind,
  title,
  onClose,
  onImport,
  existing,
}: ImportDialogProps<K>) {
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<ImportDraftMap[K][]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  const reset = () => {
    setFileName(null);
    setDrafts([]);
    setWarnings([]);
    setConflicts([]);
    setError(null);
    setReading(false);
    setSavedCount(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    reset();
    setReading(true);
    try {
      const content = await readImportFile(file);
      const parsed = parseImport(kind, content, {
        notes: existing.notes,
        prayers: existing.prayers,
        announcements: existing.announcements,
        hymns: existing.hymns,
        choirLyrics: existing.choirLyrics,
      });
      setFileName(parsed.fileName);
      setDrafts(parsed.drafts as ImportDraftMap[K][]);
      setWarnings(parsed.warnings);
      setConflicts(parsed.conflicts);
      if (parsed.drafts.length === 0) {
        setError('No importable content was found in this file. Check the file and try again.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The file could not be read.');
      setDrafts([]);
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const updateDraft = (index: number, updater: (draft: ImportDraftMap[K]) => ImportDraftMap[K]) => {
    setDrafts((current) => current.map((draft, i) => (i === index ? updater(draft) : draft)));
  };

  const existingTitles = describeExistingRecords(kind as ImportKind, existing);

  const validationError = (() => {
    for (let i = 0; i < drafts.length; i += 1) {
      const issue = validateImportDraft(kind, drafts[i]);
      if (issue) return `Item ${i + 1}: ${issue}`;
    }
    return null;
  })();

  const handleSave = () => {
    if (drafts.length === 0) return;
    const issue = validationError;
    if (issue) {
      setError(issue);
      return;
    }
    const saved = onImport(drafts);
    setSavedCount(saved);
  };

  return (
    <Modal
      open={open}
      title={title}
      onClose={close}
      size="lg"
      footer={
        <>
          <Button onClick={close}>Close</Button>
          <Button
            variant="primary"
            icon="check"
            disabled={drafts.length === 0 || Boolean(validationError) || savedCount !== null}
            onClick={handleSave}
          >
            Import{' '}
            {drafts.length > 0 ? `${drafts.length} item${drafts.length === 1 ? '' : 's'}` : ''}
          </Button>
        </>
      }
    >
      <div className="col col-gap-lg">
        <Notice tone="info">
          Import a Word document (.docx) or plain text file (.txt). The extracted content is shown
          below for review and correction before anything is saved. Existing records are never
          overwritten — imported items are added as new records.
        </Notice>

        <div className="row-wrap" style={{ alignItems: 'flex-end' }}>
          <label className="btn btn-secondary" htmlFor={inputId}>
            Choose file (.docx or .txt)
            <input
              id={inputId}
              ref={fileRef}
              type="file"
              accept=".docx,.txt,.md,.text,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              style={{ display: 'none' }}
              aria-label="Choose import file"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
          </label>
          {fileName && <span className="small muted">{fileName}</span>}
          {reading && <span className="small muted">Reading file…</span>}
        </div>

        {error && <Notice tone="error">{error}</Notice>}
        {savedCount !== null && (
          <Notice tone="success">
            Imported {savedCount} item{savedCount === 1 ? '' : 's'} as new records. Existing content
            was preserved.
          </Notice>
        )}
        {warnings.length > 0 && (
          <Notice tone="warning">
            {warnings.map((warning, index) => (
              <div key={index}>{warning}</div>
            ))}
          </Notice>
        )}
        {conflicts.length > 0 && savedCount === null && (
          <Notice tone="warning">
            <strong>Existing records with the same title:</strong> {conflicts.join(', ')}. They will
            be kept unchanged; the imported items will be added as new records.
          </Notice>
        )}

        {drafts.length > 0 && (
          <div className="col col-gap-lg">
            {drafts.map((draft, index) => (
              <div className="verse-block" key={index} data-import-draft={index}>
                <div className="row-between">
                  <span className="field-label">Item {index + 1}</span>
                  <div className="row">
                    {(() => {
                      const titleText =
                        'title' in draft ? draft.title : (draft as NotesImportDraft).heading;
                      const duplicate = existingTitles.has(titleText.trim().toLowerCase());
                      return duplicate ? (
                        <span className="badge badge-gold">Same title exists — new record</span>
                      ) : null;
                    })()}
                    <span className="badge">{describeImportDraft(kind, draft)}</span>
                  </div>
                </div>

                {kind === 'notes' && (
                  <NotesDraftFields
                    draft={draft as NotesImportDraft}
                    onChange={(next) => updateDraft(index, () => next as ImportDraftMap[K])}
                  />
                )}
                {kind === 'prayers' && (
                  <PrayerDraftFields
                    draft={draft as PrayerImportDraft}
                    onChange={(next) => updateDraft(index, () => next as ImportDraftMap[K])}
                  />
                )}
                {kind === 'announcements' && (
                  <AnnouncementDraftFields
                    draft={draft as AnnouncementImportDraft}
                    onChange={(next) => updateDraft(index, () => next as ImportDraftMap[K])}
                  />
                )}
                {kind === 'hymns' && (
                  <HymnDraftFields
                    draft={draft as HymnImportDraft}
                    onChange={(next) => updateDraft(index, () => next as ImportDraftMap[K])}
                  />
                )}
                {kind === 'choir' && (
                  <ChoirDraftFields
                    draft={draft as ChoirImportDraft}
                    onChange={(next) => updateDraft(index, () => next as ImportDraftMap[K])}
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

function NotesDraftFields({
  draft,
  onChange,
}: {
  draft: NotesImportDraft;
  onChange: (next: NotesImportDraft) => void;
}) {
  return (
    <>
      <Field label="Heading">
        <Input
          value={draft.heading}
          aria-label="Imported note heading"
          onChange={(e) => onChange({ ...draft, heading: e.target.value })}
        />
      </Field>
      <Field label="Notes">
        <Textarea
          rows={4}
          value={draft.text}
          aria-label="Imported note text"
          onChange={(e) => onChange({ ...draft, text: e.target.value })}
        />
      </Field>
      <Field label="Scriptural references (comma separated)">
        <Input
          value={draft.references.join(', ')}
          aria-label="Imported note references"
          onChange={(e) =>
            onChange({
              ...draft,
              references: e.target.value
                .split(',')
                .map((ref) => ref.trim())
                .filter(Boolean),
            })
          }
        />
      </Field>
    </>
  );
}

function PrayerDraftFields({
  draft,
  onChange,
}: {
  draft: PrayerImportDraft;
  onChange: (next: PrayerImportDraft) => void;
}) {
  return (
    <>
      <Field label="Prayer title">
        <Input
          value={draft.title}
          aria-label="Imported prayer title"
          onChange={(e) => onChange({ ...draft, title: e.target.value })}
        />
      </Field>
      <Field label="Prayer parts (separate each part with a blank line)">
        <Textarea
          rows={5}
          value={draft.parts.length > 0 ? draft.parts.join('\n\n') : draft.text}
          aria-label="Imported prayer parts"
          onChange={(e) => {
            const parts = splitParts(e.target.value);
            onChange({ ...draft, parts, text: parts.join('\n\n') });
          }}
        />
      </Field>
      <div className="form-grid">
        <Field label="Scripture reference">
          <Input
            value={draft.reference}
            aria-label="Imported prayer reference"
            onChange={(e) => onChange({ ...draft, reference: e.target.value })}
          />
        </Field>
        <Field label="Bible text">
          <Textarea
            rows={2}
            value={draft.scriptureText}
            aria-label="Imported prayer scripture text"
            onChange={(e) => onChange({ ...draft, scriptureText: e.target.value })}
          />
        </Field>
      </div>
    </>
  );
}

function AnnouncementDraftFields({
  draft,
  onChange,
}: {
  draft: AnnouncementImportDraft;
  onChange: (next: AnnouncementImportDraft) => void;
}) {
  return (
    <>
      <div className="form-grid">
        <Field label="Eyebrow label">
          <Input
            value={draft.label}
            aria-label="Imported announcement label"
            onChange={(e) => onChange({ ...draft, label: e.target.value })}
          />
        </Field>
        <Field label="Title">
          <Input
            value={draft.title}
            aria-label="Imported announcement title"
            onChange={(e) => onChange({ ...draft, title: e.target.value })}
          />
        </Field>
      </div>
      <Field
        label="Announcement slides (ordinary lines stay in one slide; separate explicit parts with a blank line)"
        hint="Each paragraph separated by a blank line becomes a separate announcement slide. Ordinary line breaks stay within the same slide."
      >
        <Textarea
          rows={5}
          value={draft.parts.length > 0 ? draft.parts.join('\n\n') : draft.description}
          aria-label="Imported announcement text"
          onChange={(e) => {
            const parts = splitParts(e.target.value);
            onChange({
              ...draft,
              parts: parts.length > 1 ? parts : [],
              description: parts.join('\n'),
            });
          }}
        />
      </Field>
      <div className="row-wrap" style={{ alignItems: 'center' }}>
        <span className="badge">
          {Math.max(draft.parts.filter((part) => part.trim()).length, 1)} slide
          {Math.max(draft.parts.filter((part) => part.trim()).length, 1) === 1 ? '' : 's'}
        </span>
        {draft.items.length > 0 && (
          <span className="badge">
            {draft.items.length} detail row{draft.items.length === 1 ? '' : 's'}
          </span>
        )}
      </div>
      <Toggle
        checked={draft.urgent}
        onChange={(urgent) => onChange({ ...draft, urgent })}
        label="Urgent announcement"
        description="Urgent announcements are included in the scrolling ticker using their scrolling text. Turn this off to import as an ordinary announcement."
      />
      <Field label="Scrolling urgent text (optional)">
        <Input
          value={draft.scrollText}
          aria-label="Imported announcement scrolling text"
          onChange={(e) => onChange({ ...draft, scrollText: e.target.value })}
        />
      </Field>
    </>
  );
}

function HymnDraftFields({
  draft,
  onChange,
}: {
  draft: HymnImportDraft;
  onChange: (next: HymnImportDraft) => void;
}) {
  const text = draft.sections.map((section) => `${section.label}\n${section.text}`).join('\n\n');
  return (
    <>
      <div className="form-grid">
        <Field label="Title">
          <Input
            value={draft.title}
            aria-label="Imported hymn title"
            onChange={(e) => onChange({ ...draft, title: e.target.value })}
          />
        </Field>
        <Field label="Author / words">
          <Input
            value={draft.author}
            aria-label="Imported hymn author"
            onChange={(e) => onChange({ ...draft, author: e.target.value })}
          />
        </Field>
      </div>
      <Field label="Lyric sections (put “Verse 1”, “Refrain”, “Chorus” and so on on their own lines)">
        <Textarea
          rows={7}
          value={text}
          aria-label="Imported hymn sections"
          onChange={(e) => {
            const parsed = parseHymnText(e.target.value.split('\n'), draft.title);
            onChange({
              ...draft,
              sections: parsed.sections,
              refrain: parsed.refrain,
            });
          }}
        />
      </Field>
    </>
  );
}

function ChoirDraftFields({
  draft,
  onChange,
}: {
  draft: ChoirImportDraft;
  onChange: (next: ChoirImportDraft) => void;
}) {
  return (
    <>
      <Field label="Title">
        <Input
          value={draft.title}
          aria-label="Imported choir lyrics title"
          onChange={(e) => onChange({ ...draft, title: e.target.value })}
        />
      </Field>
      <Field label="Lyric lines (one line per presentation step)">
        <Textarea
          rows={6}
          value={draft.lines.join('\n')}
          aria-label="Imported choir lyric lines"
          onChange={(e) =>
            onChange({
              ...draft,
              lines: e.target.value.split(/\r?\n/),
            })
          }
        />
      </Field>
    </>
  );
}
