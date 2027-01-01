import type { FeatureStyleSettings, Slide } from '../types';
import { LFC_ANNOUNCEMENT_CSS } from '../templates/lfcAnnouncementCss';
import { LFC_PRAYER_CSS } from '../templates/lfcPrayerCss';
import { LFC_HYMN_CSS } from '../templates/lfcHymnCss';

export type LfcTemplateKind = 'announcements' | 'prayers' | 'hymns';

export interface LfcTemplateContext {
  deckTotal?: number;
  transparentBackground: boolean;
  light?: boolean;
  /** Optional announcement image / background media URL (reference UI.bg). */
  mediaUrl?: string | null;
  /** Whether the ORIENS outlined slide number should be shown. */
  showNumber?: boolean;
}

export interface LfcTemplateRender {
  kind: LfcTemplateKind;
  originalCss: string;
  extraCss: string;
  stageClass: string;
  stageStyle: string;
  sdHtml: string;
  counter: string;
  index: number;
  total: number;
  /** Reference stage data-n (outlined slide number); null when not specified. */
  number?: string | null;
}

function escapeHtml(value: string): string {
  return String(value ?? '').replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return char;
    }
  });
}

function lineBreaks(value: string): string {
  return escapeHtml(value).replace(/\n/g, '<br>');
}

/** Reference em() plus ORIENS <em>…</em> compatibility for imported titles. */
function emphasis(value: string): string {
  const normalized = String(value ?? '').replace(/<em>([\s\S]*?)<\/em>/gi, '*$1*');
  return escapeHtml(normalized).replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

/** Reference hl(): highlights scripture references inside announcement text. */
function highlightScripture(escaped: string): string {
  return escaped.replace(
    /((?:[1-3]\s)?[A-Z][a-z]+\.?(?:\s+of\s+[A-Z][a-z]+)?\s\d{1,3}:\d{1,3}(?:[-–,]\d{1,3})*)/g,
    '<span class="hl">$1</span>',
  );
}

function counterParts(slide: Slide, deckTotal?: number): { index: number; total: number } {
  const slideIndex = Number(slide.slideNumber) || 1;
  const index = slide.part?.index ?? slideIndex;
  const total =
    slide.part?.total ?? (deckTotal && deckTotal > 0 ? deckTotal : Math.max(slideIndex, 1));
  return { index: Math.max(1, index), total: Math.max(1, total) };
}

function counterFor(slide: Slide, deckTotal?: number): string {
  const { index, total } = counterParts(slide, deckTotal);
  return `${index} / ${total}`;
}

function slideOrderIndex(slide: Slide): number {
  const index = slide.part?.index ?? (Number(slide.slideNumber) || 1);
  return Math.max(0, index - 1);
}

function safeColor(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^[#(),.%\sa-zA-Z0-9-]+$/.test(trimmed)) return null;
  if (['#fff', '#ffffff', 'white'].includes(trimmed.toLowerCase())) return null;
  return trimmed;
}

function clampScale(value: number, fallbackBase: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  return Math.min(1.5, Math.max(0.6, value / fallbackBase));
}

function sdShell(
  classes: string,
  inner: string,
  options: { style?: string; number?: string | null } = {},
): string {
  const styleAttr = options.style ? ` style="${escapeHtml(options.style)}"` : '';
  const numberAttr = options.number ? ` data-n="${escapeHtml(options.number)}"` : '';
  return `<div class="sd ${classes} on"${numberAttr}${styleAttr}>${inner}</div>`;
}

/* ----------------------------- Announcements ----------------------------- */

export interface AnnouncementTemplateData {
  label: string;
  heading: string;
  bodyLines: string[];
}

/**
 * Map an ORIENS announcement slide onto the reference announcement model
 * ({lab, h, body}). Description lines, two-column detail rows (`label |
 * description`) and the supporting line are rendered by the reference
 * bodyHTML() routine.
 */
export function announcementTemplateData(slide: Slide): AnnouncementTemplateData {
  const bodyLines: string[] = [];
  const pushText = (text: string | undefined) => {
    String(text ?? '')
      .split('\n')
      .forEach((line) => {
        const trimmed = line.trim();
        if (trimmed) bodyLines.push(trimmed);
      });
  };
  pushText(slide.body);
  for (const item of slide.items ?? []) {
    const label = (item.label ?? '').trim();
    const description = (item.description ?? '').trim();
    if (label || description) bodyLines.push(`${label} | ${description}`);
  }
  pushText(slide.subtitle);
  return {
    label: slide.kicker?.trim() || 'Announcement',
    heading: slide.title ?? '',
    bodyLines,
  };
}

function announcementBodyHtml(lines: string[]): string {
  let out = '';
  let open = false;
  for (const line of lines) {
    const pipe = line.indexOf('|');
    if (pipe > 0 && line.trim()) {
      if (!open) {
        out += '<div class="its2">';
        open = true;
      }
      const label = line.slice(0, pipe).trim();
      const description = line.slice(pipe + 1).trim();
      out += `<div class="it2"><b>${escapeHtml(label)}</b><span>${highlightScripture(
        escapeHtml(description),
      )}</span></div>`;
    } else {
      if (open) {
        out += '</div>';
        open = false;
      }
      if (line.trim()) out += `<p class="bd">${highlightScripture(escapeHtml(line))}</p>`;
    }
  }
  if (open) out += '</div>';
  return out;
}

export function buildAnnouncementTemplate(
  slide: Slide,
  style: FeatureStyleSettings,
  context: LfcTemplateContext,
): LfcTemplateRender {
  const data = announcementTemplateData(slide);
  const alternate = slideOrderIndex(slide) % 2 === 1;
  const mediaUrl = !context.transparentBackground && context.mediaUrl ? context.mediaUrl : null;
  const inner = `${data.label ? `<span class="lbl">${escapeHtml(data.label)}</span>` : ''}${
    data.heading ? `<h2>${emphasis(data.heading)}</h2>` : ''
  }${announcementBodyHtml(data.bodyLines)}`;
  const scale = clampScale(style.fontSize, 62);
  const textColor = safeColor(style.textColor);
  const extraCss = textColor ? `.sd .bd,.sd .it2 span{color:${textColor}}` : '';
  return {
    kind: 'announcements',
    originalCss: LFC_ANNOUNCEMENT_CSS,
    extraCss,
    stageClass: [
      context.transparentBackground ? 'lfc-transparent' : '',
      style.textTransform === 'uppercase' ? 'caps' : '',
      context.light ? 'lfc-light' : '',
    ]
      .filter(Boolean)
      .join(' '),
    stageStyle: `--fh:${(6.6 * scale).toFixed(2)};--fb:${(2.8 * scale).toFixed(2)}`,
    sdHtml: sdShell(`ct${alternate ? ' b3' : ''}${mediaUrl ? ' bg' : ''}`, inner, {
      style: mediaUrl ? `--bgimg:url("${mediaUrl.replace(/"/g, '%22')}");--dim:0.4` : undefined,
      number: context.showNumber ? (slide.slideNumber ?? null) : null,
    }),
    counter: counterFor(slide, context.deckTotal),
    ...counterParts(slide, context.deckTotal),
    number: context.showNumber ? (slide.slideNumber ?? null) : null,
  };
}

/* -------------------------------- Prayers -------------------------------- */

export function buildPrayerTemplate(
  slide: Slide,
  style: FeatureStyleSettings,
  context: LfcTemplateContext,
): LfcTemplateRender {
  const title = (slide.title ?? '').trim();
  const titleMatch = title.match(/^intercession\s*(\d+)/i);
  const intercessionNumber =
    titleMatch?.[1] ?? String(slide.part?.index ?? (Number(slide.slideNumber) || 1));
  const heading = title && !titleMatch ? `<span class="svl">${escapeHtml(title)}</span>` : '';
  const prayerText = slide.body ? `<p class="sp">${lineBreaks(slide.body)}</p>` : '';
  const hasScripture = Boolean(slide.reference || slide.scripture);
  const scripture = hasScripture
    ? `<div class="sc3">${
        slide.reference ? `<span class="rf">${escapeHtml(slide.reference)}</span>` : ''
      }${slide.scripture ? `<q>${lineBreaks(slide.scripture)}</q>` : ''}</div>`
    : '';
  const alternate = slideOrderIndex(slide) % 2 === 1;
  const inner = `${heading}<span class="tg">Intercession ${escapeHtml(intercessionNumber)}</span>${prayerText}${scripture}`;
  const scale = clampScale(style.fontSize, 58);
  const textColor = safeColor(style.textColor);
  const extraCss = textColor ? `.sd .sp,.sd .sc3 q{color:${textColor}}` : '';
  return {
    kind: 'prayers',
    originalCss: LFC_PRAYER_CSS,
    extraCss,
    stageClass: [
      context.transparentBackground ? 'lfc-transparent' : '',
      style.textTransform === 'uppercase' ? 'caps' : '',
      context.light ? 'lfc-light' : '',
    ]
      .filter(Boolean)
      .join(' '),
    stageStyle: `--fs:${(4.6 * scale).toFixed(2)};--fv:${(2.6 * scale).toFixed(2)}`,
    sdHtml: sdShell(alternate ? 'b3' : '', inner),
    counter: counterFor(slide, context.deckTotal),
    ...counterParts(slide, context.deckTotal),
    number: null,
  };
}

/* --------------------------------- Hymns --------------------------------- */

export function buildHymnTemplate(
  slide: Slide,
  style: FeatureStyleSettings,
  context: LfcTemplateContext,
): LfcTemplateRender {
  const frame =
    slide.hymn?.frame ??
    (slide.layout === 'title'
      ? 'title'
      : slide.footer?.toLowerCase().startsWith('refrain')
        ? 'refrain'
        : 'verse');
  const label =
    slide.footer?.trim() ||
    (frame === 'refrain' ? 'Refrain' : frame === 'title' ? 'Title' : 'Verse');
  const isRefrain = frame === 'refrain' || /^(refrain|chorus)/i.test(label);
  let inner: string;
  if (frame === 'title') {
    const kicker =
      slide.kicker?.trim() || (slide.hymn?.hymnNumber ? `Hymn ${slide.hymn.hymnNumber}` : 'Hymn');
    // The reference template displays the author credit directly; ORIENS
    // stores credits as "Words: …" / "Music: …" lines in the slide body.
    const credits = (slide.body ?? '')
      .split('\n')
      .map((line) => line.replace(/^(Words|Music):\s*/i, '').trim())
      .filter(Boolean)
      .join('\n');
    inner = `<span class="lbl">${escapeHtml(kicker)}</span><h2 class="ttl">${escapeHtml(
      slide.title ?? '',
    )}</h2>${credits ? `<p class="auth">${lineBreaks(credits)}</p>` : ''}`;
  } else {
    const showRefrainNote =
      !isRefrain && Boolean(slide.hymn?.hasRefrain) && (slide.hymn?.verseNumber ?? 1) > 1;
    inner = `<span class="tg2${isRefrain ? ' rt' : ''}">${escapeHtml(label)}</span><div class="ly${
      isRefrain ? ' rfr' : ''
    }">${lineBreaks(slide.body ?? '')}</div>${
      showRefrainNote ? '<span class="ft">↻ Then sing the refrain</span>' : ''
    }`;
  }
  const scale = clampScale(style.fontSize, 62);
  const textColor = safeColor(style.textColor);
  const extraCss = textColor ? `.sd .ly:not(.rfr){color:${textColor}}` : '';
  return {
    kind: 'hymns',
    originalCss: LFC_HYMN_CSS,
    extraCss,
    stageClass: [
      context.transparentBackground ? 'lfc-transparent' : '',
      style.textTransform === 'uppercase' ? 'caps' : '',
      context.light ? 'lfc-light' : '',
    ]
      .filter(Boolean)
      .join(' '),
    stageStyle: `--fs:${(4.4 * scale).toFixed(2)}`,
    sdHtml: sdShell('lyr', inner, {
      number: context.showNumber ? (slide.slideNumber ?? null) : null,
    }),
    counter: counterFor(slide, context.deckTotal),
    ...counterParts(slide, context.deckTotal),
    number: context.showNumber ? (slide.slideNumber ?? null) : null,
  };
}

export function buildLfcTemplate(
  feature: LfcTemplateKind,
  slide: Slide,
  style: FeatureStyleSettings,
  context: LfcTemplateContext,
): LfcTemplateRender {
  if (feature === 'announcements') return buildAnnouncementTemplate(slide, style, context);
  if (feature === 'prayers') return buildPrayerTemplate(slide, style, context);
  return buildHymnTemplate(slide, style, context);
}
