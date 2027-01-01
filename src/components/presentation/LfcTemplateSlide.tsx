import { useLayoutEffect, useRef } from 'react';
import type { FeatureStyleSettings, Slide } from '../../types';
import { buildLfcTemplate, type LfcTemplateKind } from '../../lib/lfcTemplates';
import { useMediaUrl } from '../../lib/media';
import { LFC_FONT_FACES_CSS, LFC_TEMPLATE_EMBED_CSS } from '../../templates/lfcTemplateEmbedCss';

interface LfcTemplateSlideProps {
  feature: LfcTemplateKind;
  slide: Slide;
  style: FeatureStyleSettings;
  deckTotal?: number;
  transparentBackground: boolean;
  light?: boolean;
  showNumber?: boolean;
}

function fitTemplateContent(root: ShadowRoot): void {
  const sd = root.querySelector<HTMLElement>('.sd');
  const stg = root.querySelector<HTMLElement>('.stg');
  if (!sd) return;
  // The outlined slide number is a decorative overlay and must never cause the
  // reference fitS() loop to shrink the actual content.
  stg?.classList.add('lfc-measuring');
  sd.style.setProperty('--k', '1');
  let k = 1;
  let attempts = 0;
  while (sd.scrollHeight > sd.clientHeight + 2 && k > 0.4 && attempts < 45) {
    k -= 0.03;
    sd.style.setProperty('--k', k.toFixed(2));
    attempts += 1;
  }
  stg?.classList.remove('lfc-measuring');
}

/**
 * Renders the original LFC announcement/prayer/hymn HTML and CSS verbatim
 * inside an isolated shadow-root presentation container. ORIENS supplies the
 * dynamic slide data; the template itself is purely presentational and has no
 * access to publication or operator state.
 */
export function LfcTemplateSlide({
  feature,
  slide,
  style,
  deckTotal,
  transparentBackground,
  light = false,
  showNumber = false,
}: LfcTemplateSlideProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mediaUrl = useMediaUrl(slide.mediaId ?? null);

  const renderTemplate = () => {
    const host = hostRef.current;
    if (!host) return null;
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    const render = buildLfcTemplate(feature, slide, style, {
      deckTotal,
      transparentBackground,
      light,
      mediaUrl,
      showNumber,
    });
    const prevDisabled = render.index <= 1 ? ' disabled' : '';
    const nextDisabled = render.index >= render.total ? ' disabled' : '';
    const dots =
      feature === 'announcements'
        ? `<div class="dts" id="dts">${Array.from({ length: render.total }, (_, i) => `<i class="${i === render.index - 1 ? 'on' : ''}"></i>`).join('')}</div>`
        : '';
    const progress =
      feature === 'announcements'
        ? `<div class="pr" id="pr" style="width:${(render.index / render.total) * 100}%"></div>`
        : '';
    root.innerHTML = `<style>${LFC_FONT_FACES_CSS}${render.originalCss}${LFC_TEMPLATE_EMBED_CSS}${render.extraCss}</style><div class="stg ${render.stageClass}" id="stg" style="${render.stageStyle}">${progress}<div id="sls">${render.sdHtml}</div><button class="sa l" type="button" aria-label="Previous"${prevDisabled}>‹</button><button class="sa r" type="button" aria-label="Next"${nextDisabled}>›</button>${dots}<span class="cnt" id="cnt">${render.counter}</span></div>`;
    return root;
  };

  useLayoutEffect(() => {
    const root = renderTemplate();
    if (!root) return;
    fitTemplateContent(root);
    const stg = root.querySelector<HTMLElement>('.stg');
    let observer: ResizeObserver | null = null;
    if (stg && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => fitTemplateContent(root));
      observer.observe(stg);
    }
    // The reference fitS() depends on loaded Anton / Plus Jakarta Sans metrics.
    // Refit once the bundled fonts are ready so fallback font metrics never
    // leave long passages permanently shrunk.
    let cancelled = false;
    const refit = () => {
      if (!cancelled) fitTemplateContent(root);
    };
    if (typeof document !== 'undefined' && document.fonts) {
      void document.fonts.ready.then(refit);
      document.fonts.addEventListener?.('loadingdone', refit);
    }
    return () => {
      cancelled = true;
      observer?.disconnect();
      document.fonts?.removeEventListener?.('loadingdone', refit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feature, slide, style, deckTotal, transparentBackground, light, mediaUrl, showNumber]);

  return (
    <div
      ref={hostRef}
      className="feature-template-host"
      data-template={feature}
      data-template-slide={slide.id}
    />
  );
}
