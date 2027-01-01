import { Fragment } from 'react';
import type { PresentationTheme, Slide } from '../../types';
import { parseBlocks, parseInline, type InlineToken } from '../../lib/markdown';
import { cx } from '../../lib/cx';
import { MediaVisual } from './MediaVisual';
import { FeatureSlide } from './FeatureSlide';

function renderTokens(tokens: InlineToken[], referenceColor: string) {
  return tokens.map((token, index) => {
    if (token.type === 'bold') return <strong key={index}>{token.text}</strong>;
    if (token.type === 'italic') return <em key={index}>{token.text}</em>;
    if (token.type === 'reference') {
      return (
        <span key={index} className="scripture-ref" style={{ color: referenceColor }}>
          {token.text}
        </span>
      );
    }
    return <Fragment key={index}>{token.text}</Fragment>;
  });
}

/** Renders ORIENS's lightweight markdown with auto-coloured scripture references. */
export function SlideBody({ body, referenceColor }: { body: string; referenceColor: string }) {
  const blocks = parseBlocks(body);
  if (blocks.length === 0) return null;
  return (
    <>
      {blocks.map((block, index) => {
        if (block.type === 'spacer')
          return <div key={index} className="md-spacer" aria-hidden="true" />;
        if (block.type === 'heading') {
          return (
            <div key={index} className="md-heading" data-level={block.level}>
              {renderTokens(block.tokens, referenceColor)}
            </div>
          );
        }
        if (block.type === 'bullet') {
          return (
            <div key={index} className="md-bullet">
              <span className="md-bullet-mark" aria-hidden="true">
                •
              </span>
              <span>{renderTokens(block.tokens, referenceColor)}</span>
            </div>
          );
        }
        return (
          <div key={index} className="md-line">
            {renderTokens(block.tokens, referenceColor)}
          </div>
        );
      })}
    </>
  );
}

/** Plain inline preview helper (used by library lists). */
export function InlineText({ text, referenceColor }: { text: string; referenceColor: string }) {
  return <>{renderTokens(parseInline(text), referenceColor)}</>;
}

/**
 * Background variant from the supplied broadcast reference. Variants map to
 * the `.slide-bg-b1`..`.slide-bg-b5` gradient graphics in stage.css.
 * Title slides use the bright hero panel; hymns, prayers and scripture use
 * their reference dark panels; announcements and teaching content cycle
 * through the dark red, red and plum panels.
 */
function broadcastBackgroundFor(slide: Slide): number {
  const sourceKind = slide.source?.kind;
  if (sourceKind === 'hymn' || sourceKind === 'sermon' || sourceKind === 'prayer') {
    if (slide.layout === 'title') return sourceKind === 'prayer' ? 3 : 2;
  }
  if (sourceKind === 'announcement') {
    if (slide.layout === 'title') return 1;
    return [2, 3, 4][Math.abs(seedForSlide(slide)) % 3];
  }
  switch (slide.layout) {
    case 'title':
      return 1;
    case 'hymn':
      return 2;
    case 'prayer':
      return 3;
    case 'scripture':
      return 4;
    case 'announcement':
      return [2, 3, 4][Math.abs(seedForSlide(slide)) % 3];
    case 'content':
      // Sermon and teaching content cycles through the dark red, red and plum panels.
      return [2, 3, 4][Math.abs(seedForSlide(slide)) % 3];
    case 'media':
      return 2;
    default:
      return 2;
  }
}

function seedForSlide(slide: Slide): number {
  // Deterministic per-slide seed so the same slide keeps its panel across
  // previews and output without storing extra state.
  let hash = 0;
  for (let i = 0; i < slide.id.length; i++) hash = (hash * 31 + slide.id.charCodeAt(i)) | 0;
  return hash;
}

interface SlideRendererProps {
  slide: Slide;
  theme: PresentationTheme;
  mediaTypes?: Record<string, string>;
  /** Disable entry animation (e.g. content-change mode on slide navigation). */
  disableAnimation?: boolean;
  /** Total slides in the active deck (used by the reference template counters). */
  deckTotal?: number;
}

/**
 * Pure, audience-facing slide renderer. It renders a single slide at the
 * design resolution (e.g. 1920×1080); the parent Stage scales it to fit.
 */
export function SlideRenderer({
  slide,
  theme,
  mediaTypes = {},
  disableAnimation = false,
  deckTotal,
}: SlideRendererProps) {
  if (slide.feature && slide.featureStyle) {
    return (
      <FeatureSlide
        slide={slide}
        feature={slide.feature}
        style={slide.featureStyle}
        mediaTypes={mediaTypes}
        disableAnimation={disableAnimation}
        deckTotal={deckTotal}
      />
    );
  }
  const override = slide.style ?? {};
  const fontSize = override.fontSize ?? theme.fontSize;
  const fontColor = override.fontColor ?? theme.fontColor;
  const referenceColor = override.referenceColor ?? theme.scriptureRefColor;
  const fontFamily = override.fontFamily ?? theme.fontFamily;
  const lineSpacing = override.lineSpacing ?? theme.lineSpacing;
  const padding = override.padding ?? theme.padding;
  const backgroundColor = override.backgroundColor ?? theme.backgroundColor;
  const textAlign = slide.textAlign ?? theme.textAlign;
  const verticalPosition = slide.verticalPosition ?? theme.verticalPosition;
  const backgroundMediaId = slide.backgroundMediaId ?? theme.backgroundImageId;

  if (slide.layout === 'blank') {
    return <div className="slide slide-blank" aria-hidden="true" />;
  }

  const useBroadcast =
    (theme.backgroundStyle ?? 'broadcast') === 'broadcast' &&
    !backgroundMediaId &&
    !slide.style?.backgroundColor;
  const bgVariant = broadcastBackgroundFor(slide);
  const broadcastClass = useBroadcast ? ` slide-bg-b${bgVariant}` : '';

  const isMediaLayout = slide.layout === 'media' && Boolean(slide.mediaId);

  if (isMediaLayout) {
    const mediaMime = slide.mediaId ? (mediaTypes[slide.mediaId] ?? '') : '';
    const caption = slide.kicker || slide.title;
    return (
      <div
        className="slide slide-media-layout"
        style={{ backgroundColor: '#05070c', fontFamily, color: fontColor }}
      >
        <div className="slide-media-stage">
          <MediaVisual
            mediaId={slide.mediaId}
            mime={mediaMime}
            className="slide-media-full"
            alt={slide.title ?? slide.kicker ?? ''}
          />
        </div>
        {caption && (
          <div className="slide-media-caption" style={{ fontSize: Math.max(24, fontSize * 0.55) }}>
            {slide.kicker && (
              <span className="slide-media-kicker" style={{ color: theme.accentColor }}>
                {slide.kicker}
              </span>
            )}
            {slide.title && <span>{slide.title}</span>}
          </div>
        )}
      </div>
    );
  }

  const hasText = Boolean(
    slide.title || slide.body || slide.reference || slide.kicker || slide.footer,
  );
  const hasInlineMedia = Boolean(slide.mediaId) && slide.layout !== 'media';
  const justify =
    verticalPosition === 'top'
      ? 'flex-start'
      : verticalPosition === 'bottom'
        ? 'flex-end'
        : 'center';
  const bgMime = backgroundMediaId ? (mediaTypes[backgroundMediaId] ?? '') : '';

  return (
    <div
      className={cx('slide', `slide-layout-${slide.layout}`, broadcastClass)}
      style={{
        ...(useBroadcast ? {} : { backgroundColor }),
        fontFamily,
        color: useBroadcast && bgVariant === 1 ? '#2a0c0a' : fontColor,
        fontSize: `${fontSize}px`,
        lineHeight: lineSpacing,
        textAlign,
        justifyContent: justify,
        padding: `${padding}px`,
      }}
    >
      {backgroundMediaId && (
        <div className="slide-background" aria-hidden="true">
          <MediaVisual
            mediaId={backgroundMediaId}
            mime={bgMime}
            className="slide-background-media"
          />
          {hasText && <div className="slide-background-scrim" />}
        </div>
      )}
      <div className={cx('slide-content', hasInlineMedia && 'has-inline-media')}>
        <div className="slide-text">
          {slide.kicker && (
            <div className="slide-kicker" style={{ color: theme.accentColor }}>
              {slide.kicker}
            </div>
          )}
          {slide.title && <div className="slide-title">{slide.title}</div>}
          {slide.reference && (
            <div className="slide-reference" style={{ color: referenceColor }}>
              {slide.reference}
            </div>
          )}
          {slide.body && (
            <div className="slide-body">
              <SlideBody body={slide.body} referenceColor={referenceColor} />
            </div>
          )}
          {slide.footer && <div className="slide-footer">{slide.footer}</div>}
        </div>
        {hasInlineMedia && (
          <div className="slide-inline-media">
            <MediaVisual
              mediaId={slide.mediaId}
              mime={slide.mediaId ? (mediaTypes[slide.mediaId] ?? '') : ''}
              allowVideo={false}
              alt={slide.title ?? ''}
            />
          </div>
        )}
      </div>
    </div>
  );
}
