import { useState } from 'react';
import type { FeatureKey } from '../../types';
import {
  ANIMATION_OPTIONS,
  EASING_OPTIONS,
  FEATURE_KEYS,
  FEATURE_LABELS,
} from '../../lib/features';
import { useAppStore } from '../../store/appStore';
import { Button, Card, Field, Notice, RangeField, Segmented, Select } from '../ui';

const SLIDE_DIRECTIONS = ['left', 'right', 'up', 'down'] as const;

export function AnimationEditor({
  feature,
  onFeatureChange,
}: {
  feature: FeatureKey;
  onFeatureChange: (feature: FeatureKey) => void;
}) {
  const animation = useAppStore((s) => s.data.settings.featureStyles[feature].animation);
  const [replayKey, setReplayKey] = useState(0);
  const update = (patch: Partial<typeof animation>) =>
    useAppStore.getState().updateFeatureAnimation(feature, patch);

  const direction = animation.type.startsWith('slide-')
    ? (animation.type.replace('slide-', '') as (typeof SLIDE_DIRECTIONS)[number])
    : null;

  return (
    <div className="col col-gap-lg">
      <Card
        title="Animations & transitions"
        description="Each feature has its own animation. Choose an effect, duration, direction, easing and when it applies. Preview uses the same renderer as OBS output."
      >
        <div className="col col-gap-lg">
          <Field label="Feature">
            <Segmented
              value={feature}
              onChange={onFeatureChange}
              ariaLabel="Feature animation to edit"
              options={FEATURE_KEYS.map((key) => ({ value: key, label: FEATURE_LABELS[key] }))}
            />
          </Field>
          <div className="form-grid">
            <Field label="Animation">
              <Select
                value={animation.type}
                onChange={(e) => update({ type: e.target.value as typeof animation.type })}
              >
                {ANIMATION_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Direction" hint="Direction applies to Slide animations.">
              <Segmented
                value={direction ?? 'left'}
                onChange={(dir) => update({ type: `slide-${dir}` })}
                ariaLabel="Animation direction"
                options={SLIDE_DIRECTIONS.map((dir) => ({
                  value: dir,
                  label: dir.charAt(0).toUpperCase() + dir.slice(1),
                }))}
              />
              {!direction && (
                <span className="tiny dim">Choose a Slide animation to adjust direction.</span>
              )}
            </Field>
            <RangeField
              label="Animation duration"
              value={animation.durationMs}
              min={0}
              max={2000}
              step={25}
              unit=" ms"
              onChange={(durationMs) => update({ durationMs })}
            />
            <Field label="Easing">
              <Select value={animation.easing} onChange={(e) => update({ easing: e.target.value })}>
                {!EASING_OPTIONS.some((o) => o.value === animation.easing) && (
                  <option value={animation.easing}>Custom easing</option>
                )}
                {EASING_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Transition behaviour" className="span-2">
              <Segmented
                value={animation.applyMode}
                onChange={(applyMode) => update({ applyMode })}
                ariaLabel="Animation transition behaviour"
                options={[
                  { value: 'every-slide', label: 'Animate every slide' },
                  { value: 'content-change', label: 'Only when presentation content changes' },
                ]}
              />
              <span className="tiny dim">
                “Every slide” animates next/previous and direct slide selection. “Only when
                presentation content changes” animates when a new deck/feature is sent or Preview is
                sent to Live, but not while stepping through slides in the same deck.
              </span>
            </Field>
          </div>
          <Notice tone="info">
            Animations apply consistently to Preview, Live, next/previous, direct slide selection,
            feature switches, Preview → Live and Clear Live. Only one slide layer is ever rendered —
            no stacked or overlapping transitions.
          </Notice>
          <div className="row-wrap" style={{ alignItems: 'flex-start' }}>
            <div className="anim-preview-box" aria-label="Animation preview">
              <div
                key={replayKey}
                className="slide feature-slide slide-bg-b2"
                data-animation={animation.type === 'none' ? 'none' : animation.type}
                style={{
                  ['--anim-duration' as string]: `${animation.durationMs}ms`,
                  ['--anim-easing' as string]: animation.easing,
                }}
              >
                <div
                  className="feature-content"
                  style={{ justifyContent: 'center', alignItems: 'center' }}
                >
                  <div className="anim-preview-text">
                    {FEATURE_LABELS[feature]} ·{' '}
                    {ANIMATION_OPTIONS.find((o) => o.value === animation.type)?.label}
                  </div>
                </div>
              </div>
            </div>
            <div className="col">
              <Button icon="refresh" onClick={() => setReplayKey((k) => k + 1)}>
                Replay animation
              </Button>
              <p className="tiny dim" style={{ maxWidth: 300 }}>
                Animation is saved independently for {FEATURE_LABELS[feature]}. Edit each feature
                here or save everything together as a preset.
              </p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
