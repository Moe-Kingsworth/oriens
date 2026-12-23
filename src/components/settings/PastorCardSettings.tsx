import type { LowerThirdAppearance } from '../../types';
import { DEFAULT_LOWER_THIRD } from '../../lib/defaults';
import {
  buildPastorCardPreviewState,
  lowerThirdCardMetrics,
  normalizeLowerThirdAppearance,
} from '../../lib/lowerThird';
import { useAppStore } from '../../store/appStore';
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
import { PresentationStage } from '../presentation/PresentationStage';

const WEIGHT_OPTIONS = [
  { value: 400, label: '400 · Regular' },
  { value: 500, label: '500 · Medium' },
  { value: 600, label: '600 · Semibold' },
  { value: 700, label: '700 · Bold' },
  { value: 800, label: '800 · Extra bold' },
  { value: 900, label: '900 · Black' },
];

/**
 * Dedicated Settings section for the Pastor Name, Title & Image composition
 * (the speaker lower third). Every control resizes the complete card — image,
 * name, title, container, spacing and position — consistently across Preview,
 * Live and OBS output. Changes never touch Bible, Prayers, Announcements,
 * Hymns, Notes or Testimony settings.
 */
export function PastorCardSettings() {
  const appearance = useAppStore((s) => s.data.settings.theme.lowerThird);
  const settings = useAppStore((s) => s.data.settings);
  const media = useAppStore((s) => s.data.media);
  const update = (patch: Partial<LowerThirdAppearance>) =>
    useAppStore.getState().updateLowerThirdAppearance(patch);

  const previewState = buildPastorCardPreviewState(settings, {
    media,
    speaker: {
      name: 'Pastor John Doe',
      title: 'Senior Pastor',
      description: 'Message title',
      photoMediaId: undefined,
    },
  });
  const metrics = lowerThirdCardMetrics(appearance, settings.display);
  const cardWidthPx = metrics.widthPx !== null ? Math.round(metrics.widthPx) : 'Auto (content)';
  const cardHeightPx = metrics.heightPx !== null ? Math.round(metrics.heightPx) : 'Auto (content)';

  return (
    <div className="col col-gap-lg">
      <Card
        title="Pastor Name, Title & Image"
        description="Scale, size and position the complete pastor card composition. The same settings apply to Preview, Live and the OBS browser-source output at every supported resolution."
        actions={
          <Button
            size="sm"
            icon="refresh"
            onClick={() => {
              update(normalizeLowerThirdAppearance(DEFAULT_LOWER_THIRD));
              toast('Pastor card display reset to defaults.');
            }}
          >
            Reset to defaults
          </Button>
        }
      >
        <Notice tone="info">
          These settings only affect the speaker lower third (Pastor Name, Title &amp; Image). They
          are independent of Bible, Prayers, Announcements, Hymns, Notes and Testimony settings.
        </Notice>
      </Card>

      <Card title="Live visual preview" description="Updates immediately as you adjust the card.">
        <div className="pastor-preview-frame live-frame">
          <PresentationStage state={previewState} variant="preview" />
        </div>
        <div className="row-wrap" style={{ marginTop: 10 }}>
          <Badge tone="gold">
            {settings.display.width} × {settings.display.height} canvas
          </Badge>
          <Badge>
            Card width: {cardWidthPx === 'Auto (content)' ? cardWidthPx : `${cardWidthPx} px`}
          </Badge>
          <Badge>
            Card height: {cardHeightPx === 'Auto (content)' ? cardHeightPx : `${cardHeightPx} px`}
          </Badge>
          <Badge>Scale ×{appearance.cardScale}</Badge>
        </div>
        <p className="tiny dim" style={{ marginTop: 8 }}>
          The preview uses the same renderer and canvas scaling as the Live presentation and OBS
          output, so the card size shown here matches what appears on air.
        </p>
      </Card>

      <Card
        title="Overall card composition"
        description="Resize the entire card — container, image and text together — and control its width, height, position and spacing."
      >
        <div className="form-grid">
          <RangeField
            label="Overall card scale"
            value={appearance.cardScale}
            min={0.3}
            max={3}
            step={0.05}
            unit="×"
            onChange={(cardScale) => update({ cardScale })}
          />
          <Field label="Lock aspect ratio" hint="Keeps width/height proportional when resizing.">
            <Toggle
              checked={appearance.lockAspectRatio}
              onChange={(lockAspectRatio) => update({ lockAspectRatio })}
              label="Lock card aspect ratio"
            />
          </Field>
          <RangeField
            label="Card width (% of canvas width)"
            value={appearance.cardWidth}
            min={0}
            max={100}
            unit="%"
            onChange={(cardWidth) => update({ cardWidth })}
          />
          <RangeField
            label="Card height (% of canvas height)"
            value={appearance.cardHeight}
            min={0}
            max={100}
            unit="%"
            onChange={(cardHeight) => update({ cardHeight })}
          />
          <RangeField
            label="Card maximum width (% of canvas width)"
            value={appearance.cardMaxWidth}
            min={10}
            max={100}
            unit="%"
            onChange={(cardMaxWidth) => update({ cardMaxWidth })}
          />
          <RangeField
            label="Card maximum height (% of canvas height)"
            value={appearance.cardMaxHeight}
            min={5}
            max={100}
            unit="%"
            onChange={(cardMaxHeight) => update({ cardMaxHeight })}
          />
          <RangeField
            label="Aspect ratio (width : height)"
            value={appearance.cardAspectRatio}
            min={0.5}
            max={10}
            step={0.1}
            onChange={(cardAspectRatio) => update({ cardAspectRatio })}
          />
          <Field label="Width / height note" hint="Set 0% for automatic content sizing.">
            <span className="static-field tiny muted">
              Width and height can be adjusted independently. With aspect ratio locked, changing one
              keeps the other proportional.
            </span>
          </Field>
          <Field label="Horizontal position">
            <Segmented
              value={appearance.position}
              onChange={(position) => update({ position })}
              ariaLabel="Pastor card horizontal position"
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Centre' },
                { value: 'right', label: 'Right' },
              ]}
            />
          </Field>
          <Field label="Vertical position">
            <Segmented
              value={appearance.verticalPosition}
              onChange={(verticalPosition) => update({ verticalPosition })}
              ariaLabel="Pastor card vertical position"
              options={[
                { value: 'top', label: 'Top' },
                { value: 'middle', label: 'Middle' },
                { value: 'bottom', label: 'Bottom' },
              ]}
            />
          </Field>
          <RangeField
            label="Horizontal offset (% of canvas width)"
            value={appearance.offsetX}
            min={-50}
            max={50}
            unit="%"
            onChange={(offsetX) => update({ offsetX })}
          />
          <RangeField
            label="Vertical offset (% of canvas height)"
            value={appearance.offsetY}
            min={-50}
            max={50}
            unit="%"
            onChange={(offsetY) => update({ offsetY })}
          />
          <RangeField
            label="Internal horizontal padding"
            value={appearance.paddingX}
            min={0}
            max={200}
            unit="px"
            onChange={(paddingX) => update({ paddingX })}
          />
          <RangeField
            label="Internal vertical padding"
            value={appearance.paddingY}
            min={0}
            max={200}
            unit="px"
            onChange={(paddingY) => update({ paddingY })}
          />
          <RangeField
            label="Space between image and text"
            value={appearance.contentGap}
            min={0}
            max={160}
            unit="px"
            onChange={(contentGap) => update({ contentGap })}
          />
          <RangeField
            label="Corner radius"
            value={appearance.radius}
            min={0}
            max={120}
            unit="px"
            onChange={(radius) => update({ radius })}
          />
        </div>
      </Card>

      <Card
        title="Image"
        description="Size, crop and shape the pastor's photograph without distorting it."
      >
        <div className="form-grid">
          <RangeField
            label="Image width"
            value={appearance.imageWidth}
            min={24}
            max={480}
            unit="px"
            onChange={(imageWidth) => update({ imageWidth })}
          />
          <RangeField
            label="Image height"
            value={appearance.imageHeight}
            min={24}
            max={480}
            unit="px"
            onChange={(imageHeight) => update({ imageHeight })}
          />
          <Field label="Image aspect ratio" hint="Keeps the photograph proportional.">
            <Toggle
              checked={appearance.imageAspectLock}
              onChange={(imageAspectLock) => update({ imageAspectLock })}
              label="Lock image aspect ratio"
            />
          </Field>
          <Field label="Image fit">
            <Segmented
              value={appearance.imageFit}
              onChange={(imageFit) => update({ imageFit })}
              ariaLabel="Pastor image fit"
              options={[
                { value: 'cover', label: 'Cover' },
                { value: 'contain', label: 'Contain' },
                { value: 'fill', label: 'Fill' },
              ]}
            />
          </Field>
          <RangeField
            label="Image position X"
            value={appearance.imagePositionX}
            min={0}
            max={100}
            unit="%"
            onChange={(imagePositionX) => update({ imagePositionX })}
          />
          <RangeField
            label="Image position Y"
            value={appearance.imagePositionY}
            min={0}
            max={100}
            unit="%"
            onChange={(imagePositionY) => update({ imagePositionY })}
          />
          <RangeField
            label="Image border radius"
            value={appearance.imageRadius}
            min={0}
            max={240}
            unit="px"
            onChange={(imageRadius) => update({ imageRadius })}
          />
          <Field label="Image shape">
            <Segmented
              value={appearance.imageShape}
              onChange={(imageShape) => update({ imageShape })}
              ariaLabel="Pastor image shape"
              options={[
                { value: 'circle', label: 'Circle' },
                { value: 'rounded', label: 'Rounded' },
                { value: 'square', label: 'Square' },
              ]}
            />
          </Field>
        </div>
      </Card>

      <Card title="Text" description="Pastor name and title typography and colours.">
        <div className="form-grid">
          <RangeField
            label="Pastor name font size"
            value={appearance.fontSize}
            min={16}
            max={180}
            unit="px"
            onChange={(fontSize) => update({ fontSize })}
          />
          <Field label="Pastor name font weight">
            <Select
              value={appearance.nameFontWeight}
              onChange={(e) =>
                update({
                  nameFontWeight: Number(e.target.value) as LowerThirdAppearance['nameFontWeight'],
                })
              }
            >
              {WEIGHT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <ColorField
            label="Pastor name colour"
            value={appearance.textColor}
            onChange={(textColor) => update({ textColor })}
          />
          <RangeField
            label="Pastor title font size"
            value={appearance.titleFontSize}
            min={8}
            max={120}
            unit="px"
            onChange={(titleFontSize) => update({ titleFontSize })}
          />
          <Field label="Pastor title font weight">
            <Select
              value={appearance.titleFontWeight}
              onChange={(e) =>
                update({
                  titleFontWeight: Number(
                    e.target.value,
                  ) as LowerThirdAppearance['titleFontWeight'],
                })
              }
            >
              {WEIGHT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <ColorField
            label="Pastor title colour"
            value={appearance.titleColor}
            onChange={(titleColor) => update({ titleColor })}
          />
          <Field label="Text alignment">
            <Segmented
              value={appearance.textAlign}
              onChange={(textAlign) => update({ textAlign })}
              ariaLabel="Pastor card text alignment"
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Centre' },
                { value: 'right', label: 'Right' },
              ]}
            />
          </Field>
          <RangeField
            label="Line spacing"
            value={appearance.lineHeight}
            min={0.8}
            max={2.4}
            step={0.05}
            onChange={(lineHeight) => update({ lineHeight })}
          />
        </div>
      </Card>

      <Card title="Panel & accent">
        <div className="form-grid">
          <ColorField
            label="Panel background"
            value={appearance.backgroundColor}
            onChange={(backgroundColor) => update({ backgroundColor })}
          />
          <ColorField
            label="Accent colour"
            value={appearance.accentColor}
            onChange={(accentColor) => update({ accentColor })}
          />
        </div>
      </Card>
    </div>
  );
}
