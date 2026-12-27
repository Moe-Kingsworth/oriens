import type { Announcement, Slide } from '../../types';
import { announcementToFeatureSlide } from '../slides/features';

/** Scroll text contributed by an urgent announcement to the ticker. */
export function urgentScrollText(ann: Announcement): string {
  return (ann.scrollText ?? '').trim() || ann.title.trim();
}

/**
 * Build the urgent announcements lower-third slide from every urgent
 * announcement's scrolling text. Returns null when none are urgent.
 */
export function buildUrgentAnnouncementSlide(announcements: Announcement[]): Slide | null {
  const urgent = announcements.filter((ann) => ann.urgent);
  if (urgent.length === 0) return null;
  const lines = urgent.map((ann) => urgentScrollText(ann)).filter(Boolean);
  if (lines.length === 0) return null;
  const slide = announcementToFeatureSlide(
    {
      id: 'urgent-scroll',
      title: 'Urgent Announcements',
      description: lines.join('\n'),
      label: 'Urgent',
      slideType: 'content',
      bgVariant: 3,
      date: '',
      expiryDate: '',
      urgent: true,
      createdAt: '',
      updatedAt: '',
    },
    0,
  );
  return {
    ...slide,
    urgent: true,
    source: { kind: 'announcement', refId: 'urgent-scroll', label: 'Urgent' },
  };
}
