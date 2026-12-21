import type { Slide, SlideLayout } from '../../types';
import { stripMarkdown } from '../markdown';

export const SLIDE_LAYOUTS: { value: SlideLayout; label: string; description: string }[] = [
  {
    value: 'title',
    label: 'Title',
    description: 'Large centred title with optional kicker and subtitle.',
  },
  {
    value: 'content',
    label: 'Content',
    description: 'Heading and body text with markdown and scripture highlighting.',
  },
  {
    value: 'scripture',
    label: 'Scripture',
    description: 'Bible reference in its own colour above the scripture text.',
  },
  {
    value: 'hymn',
    label: 'Hymn',
    description: 'Lyrics slide with hymn title kicker and verse label.',
  },
  {
    value: 'announcement',
    label: 'Announcement',
    description: 'Announcement title, description and optional image.',
  },
  {
    value: 'prayer',
    label: 'Prayer',
    description: 'Prayer category, point title and description.',
  },
  {
    value: 'media',
    label: 'Media',
    description: 'Full-screen image or video with optional caption.',
  },
  { value: 'blank', label: 'Blank', description: 'Deliberately black slide.' },
];

export function layoutLabel(layout: SlideLayout): string {
  return SLIDE_LAYOUTS.find((l) => l.value === layout)?.label ?? layout;
}

export function slideSummary(slide: Slide): string {
  if (slide.layout === 'blank') return 'Blank slide';
  if (slide.mediaId && slide.layout === 'media') return 'Media slide';
  const raw = slide.title || slide.reference || slide.body || slide.kicker || '';
  return stripMarkdown(raw).replace(/\s+/g, ' ').trim().slice(0, 90) || 'Empty slide';
}
