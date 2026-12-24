import type { LiveState, Slide } from '../../types';
import { useAppStore } from '../../store/appStore';
import { PresentationStage } from './PresentationStage';

/**
 * Renders a single slide with the current global appearance for editor and
 * library previews. The parent controls the frame size (see `.stage-frame`).
 */
export function SlidePreview({ slide }: { slide: Slide | null }) {
  const settings = useAppStore((s) => s.data.settings);
  const media = useAppStore((s) => s.data.media);
  const styledSlide: Slide | null =
    slide && slide.feature
      ? {
          ...slide,
          featureStyle: slide.featureStyle ?? settings.featureStyles[slide.feature],
        }
      : slide;
  const mediaTypes: Record<string, string> = {};
  const wanted = new Set<string>();
  if (settings.theme.backgroundImageId) wanted.add(settings.theme.backgroundImageId);
  if (styledSlide?.mediaId) wanted.add(styledSlide.mediaId);
  if (styledSlide?.backgroundMediaId) wanted.add(styledSlide.backgroundMediaId);
  if (styledSlide?.featureStyle?.backgroundMediaId)
    wanted.add(styledSlide.featureStyle.backgroundMediaId);
  for (const asset of media) {
    if (wanted.has(asset.id)) mediaTypes[asset.id] = asset.mime;
  }
  const state: LiveState = {
    revision: 0,
    updatedAt: 0,
    mode: styledSlide ? 'live' : 'hidden',
    presentationMode: 'fullscreen',
    slide: styledSlide,
    index: 0,
    total: 0,
    sourceTitle: '',
    theme: settings.theme,
    display: settings.display,
    mediaTypes,
    ticker: { enabled: false, text: '', appearance: settings.theme.ticker },
    lowerThird: {
      visible: false,
      name: '',
      title: '',
      description: '',
      options: settings.lowerThird,
      appearance: settings.theme.lowerThird,
    },
  };
  return <PresentationStage state={state} variant="preview" />;
}

export function SlideFrame({ slide }: { slide: Slide | null }) {
  return (
    <div className="stage-frame">
      <SlidePreview slide={slide} />
    </div>
  );
}
