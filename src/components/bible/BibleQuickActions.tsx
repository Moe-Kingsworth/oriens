import { useMemo } from 'react';
import type { BibleLowerThirdSettings, BiblePresentationSettings } from '../../types';
import type { BibleSlideVerse } from '../../types';
import {
  ALIGN_OPTIONS,
  BIBLE_MAX_LINES_PER_PAGE,
  PRESENTATION_MODES,
} from '../../lib/bible/settings';
import { formatTranslationLabel } from '../../lib/bible/translations';
import { useAppStore } from '../../store/appStore';
import { useBibleStore } from '../../store/bibleStore';
import { usePreviewStore } from '../../store/previewStore';
import { Field, RangeField, Segmented, Select, Toggle } from '../ui';

interface BibleQuickActionsProps {
  translationList: { id: string; name: string; abbreviation: string }[];
  current: {
    bookId: string;
    chapter: number;
    verses: BibleSlideVerse[];
    slidesCount: number;
    referenceLabel: string;
  };
}

/**
 * Bible contextual Quick Actions panel. Rendered in the workspace's reserved
 * Quick Actions column (never an overlay), it updates the same settings
 * storage used by the full Settings page. Nothing here writes to Live.
 */
export function BibleQuickActionsPanel({ translationList, current }: BibleQuickActionsProps) {
  const settings = useAppStore((s) => s.data.settings);
  const bible = settings.bible;
  const bibleStyle = settings.featureStyles.bible;
  const activeTranslationId = useBibleStore((s) => s.translationId);
  const secondaryTranslationId = useBibleStore((s) => s.secondaryTranslationId);
  const updateBible = (patch: Partial<BiblePresentationSettings>) =>
    useAppStore.getState().updateBibleSettings(patch);
  const updateLower = (patch: Partial<BibleLowerThirdSettings>) =>
    useAppStore.getState().updateBibleLowerThird(patch);
  const updateStyle = (patch: Partial<typeof bibleStyle>) =>
    useAppStore.getState().updateFeatureStyle('bible', patch);
  const previewFormat = usePreviewStore((s) => s.format);
  const previewFeature = usePreviewStore((s) => s.feature);

  const isLowerThird = (previewFeature === 'bible' ? previewFormat : bible.mode) === 'lower-third';
  const mode = isLowerThird ? 'lower-third' : 'fullscreen';

  const setMode = (next: 'fullscreen' | 'lower-third') => {
    if (previewFeature === 'bible') {
      usePreviewStore.getState().setFormat(next);
      updateBible({ mode: next });
    } else {
      updateBible({ mode: next });
    }
  };

  const secondaryOptions = useMemo(
    () => translationList.filter((t) => t.id !== activeTranslationId),
    [translationList, activeTranslationId],
  );

  return (
    <div
      id="bible-quick-actions-panel"
      className="quick-actions-panel"
      role="region"
      aria-label="Bible quick actions"
    >
      <div className="quick-actions-group">
        <div className="quick-actions-title">Translation</div>
        <Field label="Primary">
          <Select
            aria-label="Quick primary translation"
            value={activeTranslationId ?? ''}
            onChange={(e) => void useBibleStore.getState().setTranslationId(e.target.value)}
          >
            {translationList.map((t) => (
              <option key={t.id} value={t.id}>
                {formatTranslationLabel(t)}
              </option>
            ))}
          </Select>
        </Field>
        <Toggle
          checked={bible.secondaryEnabled}
          onChange={(secondaryEnabled) => {
            updateBible({
              secondaryEnabled,
              secondaryTranslationId:
                bible.secondaryTranslationId ?? secondaryOptions[0]?.id ?? null,
            });
            if (secondaryEnabled && !secondaryTranslationId && secondaryOptions[0]?.id) {
              void useBibleStore.getState().setSecondaryTranslationId(secondaryOptions[0].id);
            }
          }}
          label="Secondary translation"
          description="Side-by-side comparison"
        />
        {bible.secondaryEnabled && (
          <Field label="Secondary">
            <Select
              aria-label="Quick secondary translation"
              value={secondaryTranslationId ?? bible.secondaryTranslationId ?? ''}
              onChange={(e) => {
                updateBible({ secondaryTranslationId: e.target.value || null });
                void useBibleStore.getState().setSecondaryTranslationId(e.target.value || null);
              }}
            >
              {secondaryOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {formatTranslationLabel(t)}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>

      <div className="quick-actions-group">
        <div className="quick-actions-title">Presentation</div>
        <Segmented
          value={mode}
          onChange={(next) => setMode(next as 'fullscreen' | 'lower-third')}
          ariaLabel="Bible presentation mode"
          options={PRESENTATION_MODES}
        />
        <Field label="Lines (verses) per slide">
          <Segmented
            value={String(bible.linesPerPage)}
            onChange={(value) => updateBible({ linesPerPage: Number(value) as 1 | 2 })}
            ariaLabel="Scripture lines per page"
            options={[
              { value: '1', label: '1 line' },
              { value: '2', label: `2 lines (max ${BIBLE_MAX_LINES_PER_PAGE})` },
            ]}
          />
        </Field>
        <RangeField
          label="Font size"
          value={bibleStyle.fontSize}
          min={24}
          max={120}
          unit="px"
          onChange={(fontSize) => updateStyle({ fontSize })}
        />
        <Field label="Background">
          <Select
            aria-label="Bible background type"
            value={bibleStyle.backgroundType}
            onChange={(e) =>
              updateStyle({
                backgroundType: e.target.value as typeof bibleStyle.backgroundType,
              })
            }
          >
            <option value="broadcast">Broadcast graphic</option>
            <option value="solid">Solid colour</option>
            <option value="gradient">Gradient</option>
            <option value="image">Uploaded image</option>
            <option value="video">Uploaded video</option>
          </Select>
        </Field>
      </div>

      <div className="quick-actions-group">
        <div className="quick-actions-title">Reference display</div>
        <Toggle
          checked={bibleStyle.bibleShowBookName}
          onChange={(bibleShowBookName) => updateStyle({ bibleShowBookName })}
          label="Book name"
        />
        <Toggle
          checked={bibleStyle.bibleShowReference}
          onChange={(bibleShowReference) => updateStyle({ bibleShowReference })}
          label="Reference"
        />
        <Toggle
          checked={bibleStyle.bibleShowTranslation}
          onChange={(bibleShowTranslation) => updateStyle({ bibleShowTranslation })}
          label="Translation name"
        />
      </div>

      {isLowerThird && (
        <div className="quick-actions-group">
          <div className="quick-actions-title">Lower Third</div>
          <RangeField
            label="Width"
            value={bible.lowerThird.width}
            min={30}
            max={100}
            unit="%"
            onChange={(width) => updateLower({ width })}
          />
          <Field label="Anchor">
            <Segmented
              value={bible.lowerThird.anchor}
              onChange={(anchor) => updateLower({ anchor })}
              ariaLabel="Lower third anchor"
              options={[
                { value: 'top', label: 'Top' },
                { value: 'bottom', label: 'Bottom' },
              ]}
            />
          </Field>
          <Field label="Alignment">
            <Segmented
              value={bible.lowerThird.align}
              onChange={(align) => updateLower({ align })}
              ariaLabel="Lower third alignment"
              options={ALIGN_OPTIONS}
            />
          </Field>
          <RangeField
            label="Corner radius"
            value={bible.lowerThird.radius}
            min={0}
            max={60}
            unit="px"
            onChange={(radius) => updateLower({ radius })}
          />
        </div>
      )}

      <div className="quick-actions-foot">
        <span className="tiny dim">
          {current.referenceLabel} · {current.slidesCount} slide
          {current.slidesCount === 1 ? '' : 's'}
        </span>
      </div>
    </div>
  );
}

/** Backwards-compatible inline panel name used where a popover was previously rendered. */
export const BibleQuickActions = BibleQuickActionsPanel;
