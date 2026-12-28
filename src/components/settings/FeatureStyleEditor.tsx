import { useRef, useState } from 'react';
import type { FeatureKey, NoteSectionName, NoteSectionStyle } from '../../types';
import {
  FEATURE_LABELS,
  NOTE_SECTION_LABELS,
  NOTE_SECTION_NAMES,
  REFERENCE_HIGHLIGHT_OPTIONS,
  defaultNoteSectionStyles,
  makeFeatureStyle,
} from '../../lib/features';
import { FONT_FAMILIES } from '../../lib/defaults';
import { formatBytes, importMediaFile } from '../../lib/mediaLibrary';
import { useAppStore } from '../../store/appStore';
import { useBibleStore } from '../../store/bibleStore';
import { usePreviewStore } from '../../store/previewStore';
import { toast } from '../../store/uiStore';
import {
  Badge,
  Button,
  Card,
  ColorField,
  Field,
  Notice,
  RangeField,
  Segmented,
  Select,
  Toggle,
} from '../ui';
import { MediaVisual } from '../presentation/MediaVisual';

const GRADIENT_PRESETS: { label: string; from: string; to: string; angle: number }[] = [
  { label: 'Oriens Ember', from: '#ff7a2f', to: '#d41f2b', angle: 135 },
  { label: 'Warm Gold', from: '#ffdc7a', to: '#ff7d1a', angle: 150 },
  { label: 'Deep Burgundy', from: '#2a0608', to: '#4d0a10', angle: 135 },
  { label: 'Royal Plum', from: '#2c1030', to: '#12080e', angle: 135 },
  { label: 'Midnight Blue', from: '#0f2a4a', to: '#1e3a5f', angle: 135 },
  { label: 'Sanctuary Red', from: '#c2121f', to: '#5a0a12', angle: 160 },
];

export function FeatureStyleEditor({ feature }: { feature: FeatureKey }) {
  const style = useAppStore((s) => s.data.settings.featureStyles[feature]);
  const media = useAppStore((s) => s.data.media);
  const update = (patch: Partial<typeof style>) =>
    useAppStore.getState().updateFeatureStyle(feature, patch);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const audioVisualMedia = media.filter(
    (m) => m.mime.startsWith('image/') || m.mime.startsWith('video/'),
  );
  const wantedMime = style.backgroundType === 'video' ? 'video/' : 'image/';
  const selectableMedia = audioVisualMedia.filter((m) => m.mime.startsWith(wantedMime));
  const currentMedia = style.backgroundMediaId
    ? media.find((m) => m.id === style.backgroundMediaId)
    : undefined;
  const isMediaBackground = style.backgroundType === 'image' || style.backgroundType === 'video';

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const result = await importMediaFile(file, 'background');
      if (result.error) {
        toast(result.error, 'error');
        return;
      }
      if (result.asset) {
        update({ backgroundMediaId: result.asset.id });
        toast(
          result.duplicate
            ? 'Background already in the media library — linked it.'
            : 'Background uploaded and applied.',
          'success',
        );
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const showReference = feature === 'bible' || feature === 'prayers';
  const showNumbering =
    feature === 'announcements' ||
    feature === 'hymns' ||
    feature === 'notes' ||
    feature === 'testimony';
  const transparentNumber = style.slideNumberTextColor === 'transparent';
  const featureLabel = FEATURE_LABELS[feature];

  return (
    <div className="col col-gap-lg">
      <Card
        title={`${featureLabel} presentation appearance`}
        description="Changes apply to the internal preview immediately. Press Project to publish to the audience output; editing never changes an output already published unless projection mode is active."
        actions={
          <Button
            size="sm"
            icon="refresh"
            onClick={() => {
              useAppStore.getState().updateFeatureStyle(feature, makeFeatureStyle(feature));
              toast('Feature appearance reset to reference defaults.');
            }}
          >
            Reset to reference
          </Button>
        }
      >
        <Notice tone="info">
          These settings are independent for each feature. Typography, background, layout and
          animation for {feature} only affect {feature} slides.
        </Notice>
      </Card>

      <Card title="Typography">
        <div className="form-grid">
          <Field label="Font family (body)">
            <Select
              value={style.fontFamily}
              onChange={(e) => update({ fontFamily: e.target.value })}
            >
              {!FONT_FAMILIES.some((f) => f.stack === style.fontFamily) && (
                <option value={style.fontFamily}>Custom font</option>
              )}
              {FONT_FAMILIES.map((f) => (
                <option key={f.id} value={f.stack}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Heading font family">
            <Select
              value={style.headingFontFamily}
              onChange={(e) => update({ headingFontFamily: e.target.value })}
            >
              {!FONT_FAMILIES.some((f) => f.stack === style.headingFontFamily) && (
                <option value={style.headingFontFamily}>Custom font</option>
              )}
              {FONT_FAMILIES.map((f) => (
                <option key={f.id} value={f.stack}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
          <RangeField
            label="Font size"
            value={style.fontSize}
            min={24}
            max={120}
            unit="px"
            onChange={(fontSize) => update({ fontSize })}
          />
          <Field label="Font weight">
            <Select
              value={style.fontWeight}
              onChange={(e) => update({ fontWeight: Number(e.target.value) })}
            >
              <option value={400}>400 · Regular</option>
              <option value={500}>500 · Medium</option>
              <option value={600}>600 · Semibold</option>
              <option value={700}>700 · Bold</option>
              <option value={800}>800 · Extra bold</option>
              <option value={900}>900 · Black</option>
            </Select>
          </Field>
          <RangeField
            label="Line height"
            value={style.lineHeight}
            min={0.9}
            max={2.4}
            step={0.05}
            onChange={(lineHeight) => update({ lineHeight })}
          />
          <RangeField
            label="Letter spacing"
            value={style.letterSpacing}
            min={-0.05}
            max={0.3}
            step={0.01}
            unit="em"
            onChange={(letterSpacing) => update({ letterSpacing })}
          />
          <Field label="Text alignment">
            <Segmented
              value={style.textAlign}
              onChange={(textAlign) => update({ textAlign })}
              ariaLabel="Text alignment"
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Centre' },
                { value: 'right', label: 'Right' },
              ]}
            />
          </Field>
          <Field label="Text transformation">
            <Select
              value={style.textTransform}
              onChange={(e) =>
                update({ textTransform: e.target.value as typeof style.textTransform })
              }
            >
              <option value="none">None</option>
              <option value="uppercase">UPPERCASE</option>
              <option value="lowercase">lowercase</option>
              <option value="capitalize">Title Case</option>
            </Select>
          </Field>
          <ColorField
            label="Text colour"
            value={style.textColor}
            onChange={(textColor) => update({ textColor })}
          />
        </div>
      </Card>

      <Card title="Background">
        <div className="form-grid">
          <Field label="Background type" className="span-2">
            <Segmented
              value={style.backgroundType}
              onChange={(backgroundType) => update({ backgroundType })}
              ariaLabel="Background type"
              options={[
                { value: 'broadcast', label: 'Broadcast graphic' },
                { value: 'solid', label: 'Solid colour' },
                { value: 'gradient', label: 'Gradient' },
                { value: 'image', label: 'Uploaded image' },
                { value: 'video', label: 'Uploaded video' },
              ]}
            />
          </Field>

          {style.backgroundType === 'broadcast' && (
            <div className="span-2">
              <Notice tone="info">
                Uses the reference church broadcast gradients: announcement slides use their
                selected variant (light ember, deep burgundy, red, plum, gold); hymns use deep
                burgundy; prayers use red; Bible uses plum. Change background below for a custom
                look.
              </Notice>
            </div>
          )}

          {(style.backgroundType === 'solid' || style.backgroundType === 'broadcast') && (
            <ColorField
              label="Background colour"
              value={style.backgroundColor}
              onChange={(backgroundColor) => update({ backgroundColor })}
            />
          )}

          {style.backgroundType === 'gradient' && (
            <>
              <ColorField
                label="Gradient start colour"
                value={style.gradientFrom}
                onChange={(gradientFrom) => update({ gradientFrom })}
              />
              <ColorField
                label="Gradient end colour"
                value={style.gradientTo}
                onChange={(gradientTo) => update({ gradientTo })}
              />
              <RangeField
                label="Gradient direction (angle)"
                value={style.gradientAngle}
                min={0}
                max={360}
                step={5}
                unit="°"
                onChange={(gradientAngle) => update({ gradientAngle })}
              />
              <div className="span-2">
                <span className="section-label">Warm gradient presets</span>
                <div className="gradient-swatches">
                  {GRADIENT_PRESETS.map((g) => (
                    <button
                      key={g.label}
                      type="button"
                      className="gradient-swatch"
                      title={`${g.label} (${g.angle}°)`}
                      style={{
                        background: `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})`,
                      }}
                      onClick={() =>
                        update({ gradientFrom: g.from, gradientTo: g.to, gradientAngle: g.angle })
                      }
                    >
                      <span>{g.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {isMediaBackground && (
            <>
              <Field
                label={
                  style.backgroundType === 'video'
                    ? 'Uploaded background video'
                    : 'Uploaded background image'
                }
                className="span-2"
              >
                <Select
                  value={style.backgroundMediaId ?? ''}
                  onChange={(e) => update({ backgroundMediaId: e.target.value || null })}
                >
                  <option value="">— None selected —</option>
                  {selectableMedia.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({formatBytes(m.size)})
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="span-2 row-wrap" style={{ alignItems: 'flex-start' }}>
                <Button
                  icon="upload"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploading ? 'Uploading…' : `Upload background ${style.backgroundType}`}
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={style.backgroundType === 'video' ? 'video/*' : 'image/*'}
                  style={{ display: 'none' }}
                  aria-label="Upload custom background"
                  onChange={(e) => void handleUpload(e.target.files?.[0])}
                />
                {style.backgroundMediaId && (
                  <Button icon="x" onClick={() => update({ backgroundMediaId: null })}>
                    Remove background
                  </Button>
                )}
                {currentMedia && (
                  <div className="bg-media-card">
                    <div className="bg-media-thumb">
                      <MediaVisual
                        mediaId={currentMedia.id}
                        mime={currentMedia.mime}
                        allowVideo={currentMedia.mime.startsWith('video/')}
                        playbackRate={style.videoPlaybackRate}
                        loop={style.videoLoop}
                        alt=""
                      />
                    </div>
                    <div className="tiny dim">
                      {currentMedia.name} · {formatBytes(currentMedia.size)}
                    </div>
                  </div>
                )}
              </div>
              <Field label="Image / video fit">
                <Select
                  value={style.backgroundFit}
                  onChange={(e) =>
                    update({ backgroundFit: e.target.value as typeof style.backgroundFit })
                  }
                >
                  <option value="cover">Cover (fill frame)</option>
                  <option value="contain">Contain (show whole image)</option>
                  <option value="fill">Stretch to fill</option>
                </Select>
              </Field>
              <RangeField
                label="Image / video scale"
                value={style.backgroundScale}
                min={0.5}
                max={2.5}
                step={0.05}
                unit="×"
                onChange={(backgroundScale) => update({ backgroundScale })}
              />
              <RangeField
                label="Horizontal position"
                value={style.backgroundPositionX}
                min={0}
                max={100}
                unit="%"
                onChange={(backgroundPositionX) => update({ backgroundPositionX })}
              />
              <RangeField
                label="Vertical position"
                value={style.backgroundPositionY}
                min={0}
                max={100}
                unit="%"
                onChange={(backgroundPositionY) => update({ backgroundPositionY })}
              />
              {style.backgroundType === 'video' && (
                <>
                  <RangeField
                    label="Video playback speed"
                    value={style.videoPlaybackRate}
                    min={0.25}
                    max={2}
                    step={0.05}
                    unit="×"
                    onChange={(videoPlaybackRate) => update({ videoPlaybackRate })}
                  />
                  <Toggle
                    checked={style.videoLoop}
                    onChange={(videoLoop) => update({ videoLoop })}
                    label="Loop background video"
                  />
                </>
              )}
            </>
          )}

          <RangeField
            label="Background opacity"
            value={Math.round(style.backgroundOpacity * 100)}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => update({ backgroundOpacity: v / 100 })}
          />
          <RangeField
            label="Background blur"
            value={style.backgroundBlur}
            min={0}
            max={40}
            unit="px"
            onChange={(backgroundBlur) => update({ backgroundBlur })}
          />
          <ColorField
            label="Overlay colour"
            value={style.overlayColor}
            onChange={(overlayColor) => update({ overlayColor })}
          />
          <RangeField
            label="Overlay intensity"
            value={Math.round(style.overlayOpacity * 100)}
            min={0}
            max={100}
            unit="%"
            onChange={(v) => update({ overlayOpacity: v / 100 })}
          />
        </div>
      </Card>

      <Card title="Layout & positioning">
        <div className="form-grid">
          <Field label="Horizontal alignment">
            <Segmented
              value={style.contentHorizontal}
              onChange={(contentHorizontal) =>
                update({ contentHorizontal, textAlign: contentHorizontal })
              }
              ariaLabel="Content horizontal alignment"
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Centre' },
                { value: 'right', label: 'Right' },
              ]}
            />
          </Field>
          <Field label="Vertical alignment">
            <Segmented
              value={style.contentVertical}
              onChange={(contentVertical) => update({ contentVertical })}
              ariaLabel="Content vertical alignment"
              options={[
                { value: 'top', label: 'Top' },
                { value: 'center', label: 'Middle' },
                { value: 'bottom', label: 'Bottom' },
              ]}
            />
          </Field>
          <RangeField
            label="Content width"
            value={style.contentWidth}
            min={30}
            max={100}
            unit="%"
            onChange={(contentWidth) => update({ contentWidth })}
          />
          <RangeField
            label="Content padding"
            value={style.contentPadding}
            min={0}
            max={200}
            unit="px"
            onChange={(contentPadding) => update({ contentPadding })}
          />
          <RangeField
            label="Horizontal offset"
            value={style.contentOffsetX}
            min={-30}
            max={30}
            unit="%"
            onChange={(contentOffsetX) => update({ contentOffsetX })}
          />
          <RangeField
            label="Vertical offset"
            value={style.contentOffsetY}
            min={-30}
            max={30}
            unit="%"
            onChange={(contentOffsetY) => update({ contentOffsetY })}
          />
        </div>
      </Card>

      {feature === 'bible' && <BibleSettingsEditor />}

      {showReference && (
        <Card
          title="Scripture reference appearance"
          description="The reference is always bold (700). Choose its position, size, colour and highlight box style."
        >
          <div className="col col-gap-lg">
            <div className="form-grid">
              <div className="span-2">
                <Toggle
                  checked={style.referenceHighlightEnabled}
                  onChange={(referenceHighlightEnabled) => update({ referenceHighlightEnabled })}
                  label="Enable reference highlight"
                  description="When off, the reference is shown as plain bold coloured text."
                />
              </div>
              <Field label="Reference position">
                <Segmented
                  value={style.referencePosition}
                  onChange={(referencePosition) => update({ referencePosition })}
                  ariaLabel="Reference position"
                  options={[
                    { value: 'top', label: 'Top' },
                    { value: 'bottom', label: 'Bottom' },
                  ]}
                />
              </Field>
              <RangeField
                label="Reference font size"
                value={style.referenceFontSize}
                min={18}
                max={100}
                unit="px"
                onChange={(referenceFontSize) => update({ referenceFontSize })}
              />
              <Field
                label="Reference font weight"
                hint="Always bold so the scripture reference is never de-emphasised."
              >
                <div className="static-field">
                  <Badge tone="gold">Bold · 700</Badge>
                  <span className="tiny dim">Fixed</span>
                </div>
              </Field>
              <ColorField
                label="Reference text colour"
                value={style.referenceTextColor}
                onChange={(referenceTextColor) => update({ referenceTextColor })}
              />
            </div>
            <div>
              <span className="section-label">Reference highlight box style</span>
              <div
                className="ref-style-grid"
                role="radiogroup"
                aria-label="Reference highlight style"
              >
                {REFERENCE_HIGHLIGHT_OPTIONS.map((option) => {
                  const active = style.referenceHighlightEnabled
                    ? style.referenceHighlightStyle === option.value
                    : option.value === 'none';
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`ref-style-option${active ? ' active' : ''}`}
                      onClick={() =>
                        update({
                          referenceHighlightEnabled: option.value !== 'none',
                          referenceHighlightStyle: option.value,
                        })
                      }
                    >
                      <span className="ref-style-preview">
                        <span
                          className={`feature-reference ref-hl-${option.value}`}
                          style={{
                            color: style.referenceTextColor,
                            fontWeight: 700,
                            fontSize: 17,
                          }}
                        >
                          John 3:16
                        </span>
                      </span>
                      <span className="ref-style-label">{option.label}</span>
                      <span className="ref-style-desc">{option.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>
      )}

      {showNumbering && (
        <Card
          title="Outlined slide number"
          description="Reference church presentation design: bottom-right Anton number with transparent fill and outline. Defaults match the reference exactly."
        >
          <div className="col col-gap-lg">
            <Toggle
              checked={style.slideNumberEnabled}
              onChange={(slideNumberEnabled) => update({ slideNumberEnabled })}
              label="Show outlined slide number"
            />
            <div className="form-grid">
              <div className="span-2">
                <Toggle
                  checked={transparentNumber}
                  onChange={(checked) =>
                    update({ slideNumberTextColor: checked ? 'transparent' : '#ffffff' })
                  }
                  label="Transparent fill (outline only — reference default)"
                />
              </div>
              <ColorField
                label="Number text fill colour"
                value={transparentNumber ? '#ffffff' : style.slideNumberTextColor}
                onChange={(slideNumberTextColor) => update({ slideNumberTextColor })}
              />
              <ColorField
                label="Outline colour (dark slides)"
                value={style.slideNumberOutlineColor}
                onChange={(slideNumberOutlineColor) => update({ slideNumberOutlineColor })}
              />
              <RangeField
                label="Outline opacity (dark slides)"
                value={Math.round(style.slideNumberOutlineOpacity * 100)}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => update({ slideNumberOutlineOpacity: v / 100 })}
              />
              <ColorField
                label="Outline colour (light slides)"
                value={style.slideNumberLightOutlineColor}
                onChange={(slideNumberLightOutlineColor) =>
                  update({ slideNumberLightOutlineColor })
                }
              />
              <RangeField
                label="Outline opacity (light slides)"
                value={Math.round(style.slideNumberLightOutlineOpacity * 100)}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => update({ slideNumberLightOutlineOpacity: v / 100 })}
              />
              <RangeField
                label="Outline thickness"
                value={style.slideNumberOutlineWidth}
                min={0}
                max={10}
                step={0.5}
                unit="px"
                onChange={(slideNumberOutlineWidth) => update({ slideNumberOutlineWidth })}
              />
              <RangeField
                label="Number size (% of slide width)"
                value={style.slideNumberSize}
                min={6}
                max={40}
                step={0.5}
                unit="cw%"
                onChange={(slideNumberSize) => update({ slideNumberSize })}
              />
              <RangeField
                label="Horizontal position (right %)"
                value={style.slideNumberRight}
                min={-20}
                max={30}
                unit="%"
                onChange={(slideNumberRight) => update({ slideNumberRight })}
              />
              <RangeField
                label="Vertical position (bottom %)"
                value={style.slideNumberBottom}
                min={-30}
                max={30}
                unit="%"
                onChange={(slideNumberBottom) => update({ slideNumberBottom })}
              />
            </div>
          </div>
        </Card>
      )}

      {feature === 'notes' && <NoteSectionStylesEditor />}

      {feature === 'notes' && (
        <Card
          title="Notes lower-third layout"
          description="Notes are presented as lower thirds by default. These controls set the panel layout, size and position."
        >
          <div className="form-grid">
            <Field label="Lower-third layout">
              <Segmented
                value={style.lowerThirdLayout}
                onChange={(lowerThirdLayout) => update({ lowerThirdLayout })}
                ariaLabel="Notes lower-third layout"
                options={[
                  { value: 'bar', label: 'Bar' },
                  { value: 'card', label: 'Card' },
                  { value: 'minimal', label: 'Minimal' },
                ]}
              />
            </Field>
            <Field label="Horizontal position">
              <Segmented
                value={style.lowerThirdHorizontal}
                onChange={(lowerThirdHorizontal) => update({ lowerThirdHorizontal })}
                ariaLabel="Notes lower-third horizontal position"
                options={[
                  { value: 'left', label: 'Left' },
                  { value: 'center', label: 'Centre' },
                  { value: 'right', label: 'Right' },
                ]}
              />
            </Field>
            <RangeField
              label="Panel width"
              value={style.lowerThirdWidth}
              min={30}
              max={100}
              unit="%"
              onChange={(lowerThirdWidth) => update({ lowerThirdWidth })}
            />
            <RangeField
              label="Bottom position"
              value={style.lowerThirdBottom}
              min={0}
              max={30}
              unit="%"
              onChange={(lowerThirdBottom) => update({ lowerThirdBottom })}
            />
            <RangeField
              label="Panel padding"
              value={style.lowerThirdPadding}
              min={8}
              max={80}
              unit="px"
              onChange={(lowerThirdPadding) => update({ lowerThirdPadding })}
            />
            <RangeField
              label="Corner radius"
              value={style.lowerThirdRadius}
              min={0}
              max={48}
              unit="px"
              onChange={(lowerThirdRadius) => update({ lowerThirdRadius })}
            />
          </div>
        </Card>
      )}
    </div>
  );
}

/**
 * Bible workspace presentation settings: audience mode (Fullscreen or Lower
 * Third), scripture lines per page (1–2), optional side-by-side secondary
 * translation, reference display toggles and the Bible lower-third layout.
 */
function BibleSettingsEditor() {
  const bible = useAppStore((s) => s.data.settings.bible);
  const translations = useAppStore((s) => s.data.translations);
  const translationId = useBibleStore((s) => s.translationId);
  const update = (patch: Partial<typeof bible>) =>
    useAppStore.getState().updateBibleSettings(patch);
  const updateLower = (patch: Partial<typeof bible.lowerThird>) =>
    useAppStore.getState().updateBibleLowerThird(patch);
  const style = useAppStore((s) => s.data.settings.featureStyles.bible);
  const updateStyle = (patch: Partial<typeof style>) =>
    useAppStore.getState().updateFeatureStyle('bible', patch);
  const secondaryOptions = translations.filter((m) => m.id !== translationId);

  return (
    <>
      <Card
        title="Bible presentation"
        description="Choose how Bible passages are presented to the audience. Exactly two OBS presentation modes are supported: Fullscreen and Lower Third."
      >
        <div className="form-grid">
          <Field label="Presentation mode" className="span-2">
            <Segmented
              value={bible.mode}
              onChange={(mode) => {
                update({ mode });
                if (usePreviewStore.getState().feature === 'bible') {
                  usePreviewStore.getState().setFormat(mode);
                }
              }}
              ariaLabel="Bible presentation mode"
              options={[
                { value: 'fullscreen', label: 'Fullscreen' },
                { value: 'lower-third', label: 'Lower Third' },
              ]}
            />
          </Field>
          <Field
            label="Scripture lines per page"
            hint="Each page shows one or two verses; a maximum of two lines per page matches the ORIENS presentation model."
          >
            <Segmented
              value={String(bible.linesPerPage)}
              onChange={(value) => update({ linesPerPage: Number(value) as 1 | 2 })}
              ariaLabel="Scripture lines per page"
              options={[
                { value: '1', label: '1 verse' },
                { value: '2', label: '2 verses' },
              ]}
            />
          </Field>
          <Field label="Dual translation">
            <Toggle
              checked={bible.secondaryEnabled}
              onChange={(secondaryEnabled) => {
                update({
                  secondaryEnabled,
                  secondaryTranslationId:
                    bible.secondaryTranslationId ?? secondaryOptions[0]?.id ?? null,
                });
                if (secondaryEnabled && !useBibleStore.getState().secondaryTranslationId) {
                  const target = bible.secondaryTranslationId ?? secondaryOptions[0]?.id ?? null;
                  if (target) void useBibleStore.getState().setSecondaryTranslationId(target);
                }
              }}
              label="Show side-by-side comparison"
              description="Verses are matched by their actual reference, never by page position."
            />
          </Field>
          {bible.secondaryEnabled && (
            <Field label="Secondary translation">
              <Select
                aria-label="Secondary Bible translation"
                value={bible.secondaryTranslationId ?? ''}
                onChange={(e) => {
                  update({ secondaryTranslationId: e.target.value || null });
                  void useBibleStore.getState().setSecondaryTranslationId(e.target.value || null);
                }}
              >
                <option value="">— Choose secondary —</option>
                {secondaryOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.abbreviation} — {m.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        <div className="col col-gap-sm" style={{ marginTop: 12 }}>
          <span className="section-label" style={{ marginBottom: 0 }}>
            Reference display
          </span>
          <div className="row-wrap">
            <Toggle
              checked={style.bibleShowBookName}
              onChange={(bibleShowBookName) => updateStyle({ bibleShowBookName })}
              label="Book name"
            />
            <Toggle
              checked={style.bibleShowReference}
              onChange={(bibleShowReference) => updateStyle({ bibleShowReference })}
              label="Chapter &amp; verse"
            />
            <Toggle
              checked={style.bibleShowTranslation}
              onChange={(bibleShowTranslation) => updateStyle({ bibleShowTranslation })}
              label="Translation name"
            />
          </div>
        </div>
      </Card>

      <Card
        title="Bible lower third"
        description="Lower Third mode prioritises scripture readability: the panel wraps text and grows automatically instead of shrinking the scripture. Width, vertical positioning, alignment, corner radius, typography and background are configurable."
      >
        <div className="form-grid">
          <RangeField
            label="Width"
            value={bible.lowerThird.width}
            min={30}
            max={100}
            unit="%"
            onChange={(width) => updateLower({ width })}
          />
          <Field label="Vertical anchoring">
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
          <RangeField
            label="Distance from edge"
            value={bible.lowerThird.edgeOffset}
            min={0}
            max={30}
            unit="%"
            onChange={(edgeOffset) => updateLower({ edgeOffset })}
          />
          <Field label="Alignment">
            <Segmented
              value={bible.lowerThird.align}
              onChange={(align) => updateLower({ align })}
              ariaLabel="Lower third alignment"
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Centre' },
                { value: 'right', label: 'Right' },
              ]}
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
          <RangeField
            label="Panel padding"
            value={bible.lowerThird.padding}
            min={8}
            max={100}
            unit="px"
            onChange={(padding) => updateLower({ padding })}
          />
          <RangeField
            label="Scripture font size"
            value={bible.lowerThird.scriptureFontSize}
            min={20}
            max={120}
            unit="px"
            onChange={(scriptureFontSize) => updateLower({ scriptureFontSize })}
          />
          <RangeField
            label="Reference font size"
            value={bible.lowerThird.referenceFontSize}
            min={12}
            max={80}
            unit="px"
            onChange={(referenceFontSize) => updateLower({ referenceFontSize })}
          />
          <RangeField
            label="Line height"
            value={bible.lowerThird.lineHeight}
            min={0.9}
            max={2.4}
            step={0.05}
            onChange={(lineHeight) => updateLower({ lineHeight })}
          />
          <Field label="Reference position">
            <Segmented
              value={bible.lowerThird.referencePosition}
              onChange={(referencePosition) => updateLower({ referencePosition })}
              ariaLabel="Lower third reference position"
              options={[
                { value: 'top', label: 'Above scripture' },
                { value: 'bottom', label: 'Below scripture' },
              ]}
            />
          </Field>
          <Field label="Scripture font family">
            <Select
              value={bible.lowerThird.fontFamily}
              onChange={(e) => updateLower({ fontFamily: e.target.value })}
            >
              {!FONT_FAMILIES.some((f) => f.stack === bible.lowerThird.fontFamily) && (
                <option value={bible.lowerThird.fontFamily}>Custom font</option>
              )}
              {FONT_FAMILIES.map((f) => (
                <option key={f.id} value={f.stack}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Reference font family">
            <Select
              value={bible.lowerThird.referenceFontFamily}
              onChange={(e) => updateLower({ referenceFontFamily: e.target.value })}
            >
              {!FONT_FAMILIES.some((f) => f.stack === bible.lowerThird.referenceFontFamily) && (
                <option value={bible.lowerThird.referenceFontFamily}>Custom font</option>
              )}
              {FONT_FAMILIES.map((f) => (
                <option key={f.id} value={f.stack}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
          <ColorField
            label="Scripture text colour"
            value={bible.lowerThird.textColor}
            onChange={(textColor) => updateLower({ textColor })}
          />
          <ColorField
            label="Reference text colour"
            value={bible.lowerThird.referenceTextColor}
            onChange={(referenceTextColor) => updateLower({ referenceTextColor })}
          />
        </div>

        <div className="col col-gap-sm" style={{ marginTop: 14 }}>
          <span className="section-label" style={{ marginBottom: 0 }}>
            Background
          </span>
          <div className="form-grid">
            <Field label="Background type" className="span-2">
              <Segmented
                value={bible.lowerThird.backgroundType}
                onChange={(backgroundType) => updateLower({ backgroundType })}
                ariaLabel="Lower third background type"
                options={[
                  { value: 'broadcast', label: 'Broadcast graphic' },
                  { value: 'solid', label: 'Solid colour' },
                  { value: 'gradient', label: 'Gradient' },
                  { value: 'image', label: 'Uploaded image' },
                  { value: 'video', label: 'Uploaded video' },
                ]}
              />
            </Field>
            {(bible.lowerThird.backgroundType === 'solid' ||
              bible.lowerThird.backgroundType === 'broadcast') && (
              <ColorField
                label="Background colour"
                value={bible.lowerThird.backgroundColor}
                onChange={(backgroundColor) => updateLower({ backgroundColor })}
              />
            )}
            {bible.lowerThird.backgroundType === 'gradient' && (
              <>
                <ColorField
                  label="Gradient start colour"
                  value={bible.lowerThird.gradientFrom}
                  onChange={(gradientFrom) => updateLower({ gradientFrom })}
                />
                <ColorField
                  label="Gradient end colour"
                  value={bible.lowerThird.gradientTo}
                  onChange={(gradientTo) => updateLower({ gradientTo })}
                />
                <RangeField
                  label="Gradient angle"
                  value={bible.lowerThird.gradientAngle}
                  min={0}
                  max={360}
                  step={5}
                  unit="°"
                  onChange={(gradientAngle) => updateLower({ gradientAngle })}
                />
              </>
            )}
            {(bible.lowerThird.backgroundType === 'image' ||
              bible.lowerThird.backgroundType === 'video') && (
              <div className="span-2">
                <Notice tone="info">
                  Choose an uploaded background from the Media Library via the Bible Quick Actions
                  or manage media in Settings → Media. The uploaded image or video is drawn behind
                  the scripture panel with the opacity, blur, scale and overlay below.
                </Notice>
              </div>
            )}
            <RangeField
              label="Background opacity"
              value={Math.round(bible.lowerThird.backgroundOpacity * 100)}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => updateLower({ backgroundOpacity: v / 100 })}
            />
            <RangeField
              label="Background blur"
              value={bible.lowerThird.backgroundBlur}
              min={0}
              max={40}
              unit="px"
              onChange={(backgroundBlur) => updateLower({ backgroundBlur })}
            />
            <ColorField
              label="Overlay colour"
              value={bible.lowerThird.overlayColor}
              onChange={(overlayColor) => updateLower({ overlayColor })}
            />
            <RangeField
              label="Overlay intensity"
              value={Math.round(bible.lowerThird.overlayOpacity * 100)}
              min={0}
              max={100}
              unit="%"
              onChange={(v) => updateLower({ overlayOpacity: v / 100 })}
            />
          </div>
        </div>
      </Card>
    </>
  );
}

/**
 * Independent styling for the four Notes output sections. Heading, Notes and
 * Scriptural References each keep their own typography, colour and alignment;
 * changing one section never alters another.
 */
function NoteSectionStylesEditor() {
  const style = useAppStore((s) => s.data.settings.featureStyles.notes);
  const sections = style.noteSections ?? defaultNoteSectionStyles();
  const [active, setActive] = useState<NoteSectionName>('heading');
  const current = sections[active];
  const updateSection = (patch: Partial<NoteSectionStyle>) =>
    useAppStore.getState().updateFeatureStyle('notes', {
      noteSections: { ...sections, [active]: { ...current, ...patch } },
    });

  return (
    <Card
      title="Notes section styles"
      description="Independent styling for Heading, Notes and Scriptural References. Each section is controlled separately."
    >
      <div className="col col-gap-lg">
        <Segmented<NoteSectionName>
          value={active}
          onChange={setActive}
          ariaLabel="Notes output section"
          options={NOTE_SECTION_NAMES.map((name) => ({
            value: name,
            label: NOTE_SECTION_LABELS[name],
          }))}
        />
        <Notice tone="info">
          Editing <strong>{NOTE_SECTION_LABELS[active]}</strong> only affects that section. The
          other two sections keep their own styles.
        </Notice>
        <div className="form-grid">
          <Field label={`${NOTE_SECTION_LABELS[active]} font family`}>
            <Select
              value={current.fontFamily}
              onChange={(e) => updateSection({ fontFamily: e.target.value })}
            >
              {!FONT_FAMILIES.some((f) => f.stack === current.fontFamily) && (
                <option value={current.fontFamily}>Custom font</option>
              )}
              {FONT_FAMILIES.map((f) => (
                <option key={f.id} value={f.stack}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
          <RangeField
            label={`${NOTE_SECTION_LABELS[active]} font size`}
            value={current.fontSize}
            min={14}
            max={120}
            unit="px"
            onChange={(fontSize) => updateSection({ fontSize })}
          />
          <Field label="Font weight">
            <Select
              value={String(current.fontWeight)}
              onChange={(e) => updateSection({ fontWeight: Number(e.target.value) })}
            >
              <option value="400">400 · Regular</option>
              <option value="500">500 · Medium</option>
              <option value="600">600 · Semibold</option>
              <option value="700">700 · Bold</option>
              <option value="800">800 · Extra bold</option>
              <option value="900">900 · Black</option>
            </Select>
          </Field>
          <RangeField
            label="Line height"
            value={current.lineHeight}
            min={0.9}
            max={2.4}
            step={0.05}
            onChange={(lineHeight) => updateSection({ lineHeight })}
          />
          <RangeField
            label="Letter spacing"
            value={current.letterSpacing}
            min={-0.05}
            max={0.3}
            step={0.01}
            unit="em"
            onChange={(letterSpacing) => updateSection({ letterSpacing })}
          />
          <Field label="Text alignment">
            <Segmented
              value={current.textAlign}
              onChange={(textAlign) => updateSection({ textAlign })}
              ariaLabel={`${NOTE_SECTION_LABELS[active]} text alignment`}
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Centre' },
                { value: 'right', label: 'Right' },
              ]}
            />
          </Field>
          <Field label="Text transformation">
            <Select
              value={current.textTransform}
              onChange={(e) =>
                updateSection({
                  textTransform: e.target.value as NoteSectionStyle['textTransform'],
                })
              }
            >
              <option value="none">None</option>
              <option value="uppercase">UPPERCASE</option>
              <option value="lowercase">lowercase</option>
              <option value="capitalize">Title Case</option>
            </Select>
          </Field>
          <ColorField
            label="Text colour"
            value={current.textColor}
            onChange={(textColor) => updateSection({ textColor })}
          />
        </div>
        <div className="toolbar">
          <Button
            size="sm"
            icon="refresh"
            onClick={() =>
              useAppStore
                .getState()
                .updateFeatureStyle('notes', { noteSections: defaultNoteSectionStyles() })
            }
          >
            Reset section styles
          </Button>
        </div>
      </div>
    </Card>
  );
}
