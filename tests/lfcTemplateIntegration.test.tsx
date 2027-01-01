import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { SlideRenderer } from '../src/components/presentation/SlideRenderer';
import { defaultSettings, makeTheme } from '../src/lib/defaults';
import { makeFeatureStyle } from '../src/lib/features';
import {
  announcementToFeatureSlides,
  hymnToFeatureSlides,
  prayerToFeatureSlides,
  snapshotSlidesForLive,
} from '../src/lib/slides/features';
import { buildLfcTemplate } from '../src/lib/lfcTemplates';
import { LFC_ANNOUNCEMENT_CSS } from '../src/templates/lfcAnnouncementCss';
import { LFC_PRAYER_CSS } from '../src/templates/lfcPrayerCss';
import { LFC_HYMN_CSS } from '../src/templates/lfcHymnCss';
import { useAudienceOutputStore } from '../src/store/audienceOutputStore';
import { usePreviewStore } from '../src/store/previewStore';
import { lfcCounterText, lfcTemplateRoot } from './helpers';
import type { Announcement, Hymn, Prayer } from '../src/types';

function referenceCss(file: string): string {
  const html = readFileSync(path.resolve(process.cwd(), 'references', file), 'utf8');
  const match = html.match(/<style>([\s\S]*?)<\/style>/);
  return (match?.[1] ?? '').trim();
}

const announcement = (overrides: Partial<Announcement> = {}): Announcement => ({
  id: 'ann-1',
  title: 'Join us this *Sunday*',
  description: 'Home of Signs and Wonders\n7:00 AM | First Service\n9:00 AM | Second Service',
  label: 'Sunday services',
  subtitle: 'All are welcome',
  slideType: 'content',
  date: '',
  expiryDate: '',
  urgent: false,
  createdAt: '',
  updatedAt: '',
  ...overrides,
});

const prayer = (overrides: Partial<Prayer> = {}): Prayer => ({
  id: 'prayer-1',
  title: 'For the Church',
  text: 'Father, thank You for gathering us together.',
  reference: 'Psa. 118:23',
  scriptureText: 'This is the Lord’s doing; it is marvellous in our eyes.',
  createdAt: '',
  updatedAt: '',
  ...overrides,
});

const hymn = (): Hymn => ({
  id: 'hymn-1',
  title: 'I Am So Glad That Our Father in Heaven',
  author: 'Philip P. Bliss',
  composer: '',
  verses: [],
  refrain: '',
  sections: [
    { id: 's1', label: 'Verse 1', text: 'Line one\nLine two' },
    { id: 's2', label: 'Chorus', text: 'Chorus line one\nChorus line two' },
    { id: 's3', label: 'Verse 2', text: 'Second verse line' },
    { id: 's4', label: 'Bridge', text: 'Bridge line' },
  ],
  tags: [],
  collection: '',
  createdAt: '',
  updatedAt: '',
});

describe('Original LFC HTML template integration', () => {
  it('reuses the reference HTML CSS verbatim for announcements, prayers and hymns', () => {
    expect(LFC_ANNOUNCEMENT_CSS.trim()).toBe(referenceCss('lfc-announcement-display.html'));
    expect(LFC_PRAYER_CSS.trim()).toBe(referenceCss('lfc-prayer-display.html'));
    expect(LFC_HYMN_CSS.trim()).toBe(referenceCss('lfc-hymn-display.html'));
    for (const css of [LFC_ANNOUNCEMENT_CSS, LFC_PRAYER_CSS, LFC_HYMN_CSS]) {
      expect(css).not.toContain('fonts.googleapis.com');
      expect(css).not.toContain('https://');
    }
  });

  it('renders dynamic announcement title, body, two-column service rows and parts', () => {
    const settings = defaultSettings();
    const slides = snapshotSlidesForLive(
      announcementToFeatureSlides(announcement(), 0),
      settings.featureStyles,
    );
    const { container, rerender } = render(
      <SlideRenderer
        slide={slides[0]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    const template = lfcTemplateRoot(container)!;
    expect(template.querySelector('.lbl')?.textContent).toBe('Sunday services');
    expect(template.querySelector('h2 em')?.textContent).toBe('Sunday');
    expect(template.querySelectorAll('.it2')).toHaveLength(2);
    expect([...template.querySelectorAll('.it2 b')].map((el) => el.textContent)).toEqual([
      '7:00 AM',
      '9:00 AM',
    ]);
    expect([...template.querySelectorAll('.it2 span')].map((el) => el.textContent)).toEqual([
      'First Service',
      'Second Service',
    ]);
    expect(lfcCounterText(container)).toBe('1 / 1');

    // Dynamic updates propagate into the template without a reload.
    rerender(
      <SlideRenderer
        slide={{ ...slides[0], title: 'Updated *title*', body: 'Updated body line' }}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={1}
      />,
    );
    const updated = lfcTemplateRoot(container)!;
    expect(updated.querySelector('h2')?.textContent).toBe('Updated title');
    expect(updated.querySelector('h2 em')?.textContent).toBe('title');
    expect(updated.querySelector('.bd')?.textContent).toBe('Updated body line');
  });

  it('renders multi-part announcements in sequence with the reference counter', () => {
    const parts = ['First part text', 'Second part text', 'Third part text'];
    const slides = snapshotSlidesForLive(
      announcementToFeatureSlides(announcement({ parts }), 0),
      defaultSettings().featureStyles,
    );
    expect(slides).toHaveLength(3);
    const first = render(
      <SlideRenderer
        slide={slides[0]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    expect(lfcCounterText(first.container)).toBe('1 / 3');
    expect(lfcTemplateRoot(first.container)!.querySelector('.bd')?.textContent).toBe(
      'First part text',
    );
    first.unmount();
    const second = render(
      <SlideRenderer
        slide={slides[1]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    expect(lfcCounterText(second.container)).toBe('2 / 3');
    expect(lfcTemplateRoot(second.container)!.querySelector('.bd')?.textContent).toBe(
      'Second part text',
    );
    second.unmount();
  });

  it('renders full-slide prayer template with intercession numbering and scripture', () => {
    const slides = snapshotSlidesForLive(
      prayerToFeatureSlides(prayer()),
      defaultSettings().featureStyles,
    );
    expect(slides).toHaveLength(1);
    const { container } = render(
      <SlideRenderer slide={slides[0]} theme={makeTheme()} mediaTypes={{}} deckTotal={1} />,
    );
    const template = lfcTemplateRoot(container)!;
    expect(template.querySelector('.tg')?.textContent).toBe('Intercession 1');
    expect(template.querySelector('.svl')?.textContent).toBe('For the Church');
    expect(template.querySelector('.sp')?.textContent).toContain('Father, thank You for gathering');
    expect(template.querySelector('.sc3 .rf')?.textContent).toBe('Psa. 118:23');
    expect(template.querySelector('.sc3 q')?.textContent).toContain('marvellous in our eyes');
    expect(lfcCounterText(container)).toBe('1 / 1');
    expect(template.querySelector('style')?.textContent).toContain('.sd{');
    expect(template.querySelector('style')?.textContent).toContain('.tg{');
  });

  it('preserves multi-part prayer navigation with the correct part counter', () => {
    const slides = snapshotSlidesForLive(
      prayerToFeatureSlides(
        prayer({
          parts: [
            'Father, thank You for Your grace.',
            'Father, thank You for Your mercy.',
            'Father, thank You for Your Word.',
            'Father, thank You for Your church.',
          ],
        }),
      ),
      defaultSettings().featureStyles,
    );
    expect(slides).toHaveLength(4);
    const first = render(
      <SlideRenderer
        slide={slides[0]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    expect(lfcCounterText(first.container)).toBe('1 / 4');
    expect(lfcTemplateRoot(first.container)!.querySelector('.tg')?.textContent).toBe(
      'Intercession 1',
    );
    first.unmount();
    const second = render(
      <SlideRenderer
        slide={slides[1]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    expect(lfcCounterText(second.container)).toBe('2 / 4');
    expect(lfcTemplateRoot(second.container)!.querySelector('.tg')?.textContent).toBe(
      'Intercession 2',
    );
  });

  it('renders hymn title, verse, chorus, refrain and bridge sections with the original design', () => {
    const slides = snapshotSlidesForLive(
      hymnToFeatureSlides(hymn(), { hymnNumber: 1 }),
      defaultSettings().featureStyles,
    );
    expect(slides.map((s) => s.footer ?? s.layout)).toEqual([
      'title',
      'Verse 1',
      'Chorus',
      'Verse 2',
      'Bridge',
    ]);
    const title = render(
      <SlideRenderer
        slide={slides[0]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    const titleTemplate = lfcTemplateRoot(title.container)!;
    expect(titleTemplate.querySelector('.lbl')?.textContent).toBe('Hymn 1');
    expect(titleTemplate.querySelector('.ttl')?.textContent).toBe(
      'I Am So Glad That Our Father in Heaven',
    );
    expect(titleTemplate.querySelector('.auth')?.textContent).toContain('Philip P. Bliss');
    expect(lfcCounterText(title.container)).toBe('1 / 5');
    title.unmount();

    const chorus = render(
      <SlideRenderer
        slide={slides[2]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    const chorusTemplate = lfcTemplateRoot(chorus.container)!;
    expect(chorusTemplate.querySelector('.tg2.rt')?.textContent).toBe('Chorus');
    expect(chorusTemplate.querySelector('.ly.rfr')?.textContent).toContain('Chorus line one');
    chorus.unmount();

    const bridge = render(
      <SlideRenderer
        slide={slides[4]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    const bridgeTemplate = lfcTemplateRoot(bridge.container)!;
    expect(bridgeTemplate.querySelector('.tg2')?.textContent).toBe('Bridge');
    expect(bridgeTemplate.querySelector('.tg2.rt')).toBeNull();
    expect(bridgeTemplate.querySelector('.ly')?.textContent).toBe('Bridge line');
    expect(lfcCounterText(bridge.container)).toBe('5 / 5');
  });

  it('supports explicit Refrain sections in addition to Chorus', () => {
    const custom = hymn();
    custom.sections = [
      { id: 'v1', label: 'Verse 1', text: 'Verse line' },
      { id: 'r1', label: 'Refrain', text: 'Refrain line' },
    ];
    const slides = snapshotSlidesForLive(
      hymnToFeatureSlides(custom, { includeTitleSlide: false }),
      defaultSettings().featureStyles,
    );
    const rendered = render(
      <SlideRenderer
        slide={slides[1]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    const template = lfcTemplateRoot(rendered.container)!;
    expect(template.querySelector('.tg2.rt')?.textContent).toBe('Refrain');
    expect(template.querySelector('.ly.rfr')?.textContent).toBe('Refrain line');
  });

  it('maps feature text colour and font-size settings without altering reference defaults', () => {
    const slide = snapshotSlidesForLive(
      [prayerToFeatureSlides(prayer())[0]],
      defaultSettings().featureStyles,
    )[0];
    const defaultStyle = makeFeatureStyle('prayers');
    const defaultRender = buildLfcTemplate('prayers', slide, defaultStyle, {
      deckTotal: 1,
      transparentBackground: false,
    });
    expect(defaultRender.extraCss).toBe('');
    expect(defaultRender.stageStyle).toBe('--fs:4.60;--fv:2.60');

    const customStyle = makeFeatureStyle('prayers', {
      textColor: '#ffe4a0',
      fontSize: 116,
      textTransform: 'uppercase',
    });
    const customRender = buildLfcTemplate('prayers', slide, customStyle, {
      deckTotal: 1,
      transparentBackground: true,
    });
    expect(customRender.extraCss).toContain('#ffe4a0');
    expect(customRender.stageClass).toContain('lfc-transparent');
    expect(customRender.stageClass).toContain('caps');
    expect(customRender.stageStyle).toContain('--fs:6.90');
  });

  it('is purely presentational and never publishes audience output', () => {
    const settings = defaultSettings();
    const slides = snapshotSlidesForLive(
      announcementToFeatureSlides(announcement(), 0),
      settings.featureStyles,
    );
    const publishedBefore = useAudienceOutputStore.getState().lastMessage;
    const previewBefore = usePreviewStore.getState().slides;
    const rendered = render(
      <SlideRenderer slide={slides[0]} theme={makeTheme()} mediaTypes={{}} deckTotal={1} />,
    );
    expect(lfcTemplateRoot(rendered.container)).toBeTruthy();
    expect(useAudienceOutputStore.getState().lastMessage).toEqual(publishedBefore);
    expect(usePreviewStore.getState().slides).toEqual(previewBefore);
  });
});
