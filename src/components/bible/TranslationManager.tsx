import { useRef, useState } from 'react';
import type { TranslationMeta } from '../../types';
import {
  BIBLE_IMPORT_FORMATS,
  findDuplicateTranslation,
  importFormatLabel,
  parseTranslationImport,
} from '../../lib/bible/importer';
import { readBlobArrayBuffer } from '../../lib/bytes';
import { downloadTextFile } from '../../lib/importExport';
import { serializeTranslation, pluralizeVerses } from '../../lib/bible/translations';
import { isBundledTranslationId } from '../../lib/bible/bundled';
import { useAppStore } from '../../store/appStore';
import { useBibleStore, clearTranslationCache } from '../../store/bibleStore';
import { toast } from '../../store/uiStore';
import { Badge, Button, ConfirmDialog, Field, Modal, Notice, Select } from '../ui';

function translationOptionLabel(meta: TranslationMeta): string {
  return `${meta.abbreviation} — ${meta.name}${meta.isDefault ? ' (Default)' : ''}`;
}

export interface TranslationManagerProps {
  open: boolean;
  onClose: () => void;
}

interface ImportFeedback {
  tone: 'success' | 'error' | 'warning';
  lines: string[];
}

/**
 * Translation management: switch the active translation, inspect identity and
 * licence, import supported Bible files with validation and duplicate
 * detection, export JSON, and remove imported translations. Existing
 * translations are never silently replaced.
 */
export function TranslationManager({ open, onClose }: TranslationManagerProps) {
  const translations = useAppStore((s) => s.data.translations);
  const translationId = useBibleStore((s) => s.translationId);
  const translation = useBibleStore((s) => s.translation);
  const loadingTranslation = useBibleStore((s) => s.loading);
  const [feedback, setFeedback] = useState<ImportFeedback | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeMeta = translation?.meta ?? translations.find((m) => m.id === translationId) ?? null;
  const activeSelectionId = translationId ?? translation?.meta.id ?? '';
  const activeIsBundled = activeMeta ? activeMeta.availability === 'bundled' : false;

  const translationSwitch = (id: string) => {
    void useBibleStore.getState().setTranslationId(id);
  };

  const handleImportFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setFeedback(null);
    setImporting(true);
    const lines: string[] = [];
    const errors: string[] = [];
    let importedCount = 0;
    let lastImportedId: string | null = null;
    const list = Array.from(files);
    for (const file of list) {
      try {
        const buffer = await readBlobArrayBuffer(file);
        const bytes = new Uint8Array(buffer);
        const result = parseTranslationImport(bytes, file.name);
        const existing = useAppStore.getState().data.translations;
        const duplicate = findDuplicateTranslation(result.translation, existing);
        if (duplicate.duplicate) {
          errors.push(
            `${file.name}: ${duplicate.reason ?? 'This translation is already installed.'}`,
          );
          continue;
        }
        await useAppStore.getState().addTranslation(result.translation);
        importedCount += 1;
        lastImportedId = result.translation.meta.id;
        lines.push(
          `${file.name}: imported "${result.translation.meta.name}" (${result.translation.meta.abbreviation}) as ${importFormatLabel(result.format)} — ${pluralizeVerses(result.translation.meta.verseCount)}.`,
        );
        for (const warning of result.warnings) lines.push(`${file.name}: ${warning}`);
      } catch (err) {
        errors.push(
          `${file.name}: ${err instanceof Error ? err.message : 'Could not import the translation.'}`,
        );
      }
    }
    if (lastImportedId) {
      await useBibleStore.getState().setTranslationId(lastImportedId);
    }
    setImporting(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (errors.length > 0) {
      setFeedback({ tone: importedCount > 0 ? 'warning' : 'error', lines: [...lines, ...errors] });
      toast(
        importedCount > 0
          ? `${importedCount} translation(s) imported; ${errors.length} file(s) rejected.`
          : (errors[0] ?? 'Could not import the translation.'),
        importedCount > 0 ? 'info' : 'error',
      );
    } else {
      setFeedback({ tone: 'success', lines });
      toast(
        importedCount === 1 ? 'Translation imported.' : `${importedCount} translations imported.`,
        'success',
      );
    }
  };

  const handleExport = () => {
    if (!translation) return;
    downloadTextFile(
      `${translation.meta.abbreviation.replace(/\s+/g, '-').toLowerCase()}-translation.json`,
      serializeTranslation(translation),
    );
  };

  return (
    <>
      <Modal
        open={open}
        title="Bible translations"
        onClose={onClose}
        size="xl"
        footer={
          <Button variant="primary" onClick={onClose}>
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
                multiple
                accept=".json,.txt,.xml,.osis,.usfm,.usfx,.sfm,.csv,.sqlite,.db,.sqlite3,application/json,text/plain,text/xml,application/xml,text/csv"
                style={{ display: 'none' }}
                aria-label="Import Bible translation file"
                onChange={(e) => void handleImportFiles(e.target.files)}
              />
              {translation && (
                <Button icon="download" onClick={handleExport}>
                  Export
                </Button>
              )}
              {activeMeta && !activeIsBundled && (
                <Button
                  variant="danger"
                  icon="trash"
                  onClick={() => setDeleteTarget(activeMeta.id)}
                >
                  Remove
                </Button>
              )}
            </div>
          </div>

          {loadingTranslation && (
            <span className="tiny dim">Loading {activeMeta?.abbreviation ?? 'translation'}…</span>
          )}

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

          {feedback && (
            <Notice
              tone={
                feedback.tone === 'success'
                  ? 'success'
                  : feedback.tone === 'warning'
                    ? 'warning'
                    : 'error'
              }
            >
              <div className="col col-gap-sm">
                {feedback.lines.map((line, index) => (
                  <span key={index}>{line}</span>
                ))}
              </div>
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
                <span className="small muted">
                  {pluralizeVerses(activeMeta.verseCount)} · Licence: {activeMeta.licence}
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

          <div className="col col-gap-sm">
            <span className="section-label" style={{ marginBottom: 0 }}>
              Installed translations
            </span>
            <div className="list list-scroll" style={{ maxHeight: 260 }}>
              {translations.map((meta) => (
                <div key={meta.id} className="list-item">
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="list-item-title">
                      {meta.name} <span className="dim">({meta.abbreviation})</span>
                    </div>
                    <div className="list-item-sub">
                      {meta.language} · {pluralizeVerses(meta.verseCount)} ·{' '}
                      {meta.availability === 'bundled' ? 'Bundled · offline' : 'Imported'} ·{' '}
                      {meta.licence}
                    </div>
                  </div>
                  <div className="production-item-actions">
                    {meta.id !== activeSelectionId && (
                      <Button size="sm" onClick={() => translationSwitch(meta.id)}>
                        Use
                      </Button>
                    )}
                    {meta.availability !== 'bundled' && (
                      <Button
                        size="sm"
                        variant="danger"
                        icon="trash"
                        aria-label={`Remove ${meta.name}`}
                        onClick={() => setDeleteTarget(meta.id)}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <details>
            <summary className="strong small" style={{ cursor: 'pointer' }}>
              Supported import formats &amp; guidance
            </summary>
            <div className="col col-gap-sm" style={{ marginTop: 10 }}>
              <p className="small muted">
                <strong>Supported formats:</strong> {BIBLE_IMPORT_FORMATS.join(', ')}. The file's
                own contents decide the format; the extension is only a fallback. JSON and the
                documented line-based text format are always supported.
              </p>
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
                Imports never replace an installed translation: a translation with the same name or
                abbreviation is refused and reported. See docs/BIBLE_IMPORT.md for the full
                specification and legal guidance. Never import text you are not licensed to use.
              </p>
            </div>
          </details>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove translation?"
        message="The imported translation will be deleted from this device. Bundled translations cannot be removed. You can import the file again later."
        confirmLabel="Remove translation"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const id = deleteTarget;
          setDeleteTarget(null);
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
    </>
  );
}
