import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { SlideRenderer } from '../src/components/presentation/SlideRenderer';
import { LowerThird } from '../src/components/presentation/LowerThird';
import { defaultData, defaultSettings, makeTheme } from '../src/lib/defaults';
import { normalizeAppData } from '../src/lib/storage/normalize';
import { createSlide } from '../src/lib/slides/generate';
import { BUNDLED_TRANSLATIONS, parseBundledTranslationFile } from '../src/lib/bible/bundled';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { importBackup } from '../src/lib/importExport';
import { MemoryRepository } from '../src/lib/storage/repository';

describe('Oriens design restoration', () => {
  it('uses the reference palette, Anton/Plus Jakarta Sans/Space Mono and the ORIENS OBS source name', () => {
    const settings = defaultSettings();
    expect(settings.obs.sourceName).toBe('ORIENS Presentation');
    expect(settings.theme.backgroundColor).toBe('#15100f');
    expect(settings.theme.backgroundStyle).toBe('broadcast');
    expect(settings.theme.fontFamily).toContain('Plus Jakarta Sans');
    expect(settings.theme.lowerThird.accentColor).toBe('#ff7a2f');
    expect(settings.theme.lowerThird.titleColor).toBe('#ffb347');
    expect(settings.theme.scriptureRefColor).toBe('#ffd24a');
  });

  it('applies the broadcast background graphics per slide layout and respects solid colour', () => {
    const theme = makeTheme();
    const scripture = createSlide('scripture', {
      reference: 'John 3:16',
      body: 'For God so loved',
    });
    const { container, unmount } = render(<SlideRenderer slide={scripture} theme={theme} />);
    expect(container.querySelector('.slide-layout-scripture')).toBeInTheDocument();
    expect(container.querySelector('.slide-bg-b4')).toBeInTheDocument();
    unmount();

    const hymn = createSlide('hymn', { kicker: 'Amazing Grace', body: 'Sing', footer: 'Verse 1' });
    const hymnRender = render(<SlideRenderer slide={hymn} theme={theme} />);
    expect(hymnRender.container.querySelector('.slide-bg-b2')).toBeInTheDocument();
    hymnRender.unmount();

    const prayer = createSlide('prayer', { kicker: 'Intercession 1', body: 'Father, thank You' });
    const prayerRender = render(<SlideRenderer slide={prayer} theme={theme} />);
    expect(prayerRender.container.querySelector('.slide-bg-b3')).toBeInTheDocument();
    prayerRender.unmount();

    const title = createSlide('title', { kicker: 'SUNDAY SERVICE', title: 'Welcome Home' });
    const titleRender = render(<SlideRenderer slide={title} theme={theme} />);
    expect(titleRender.container.querySelector('.slide-bg-b1')).toBeInTheDocument();
    titleRender.unmount();

    // Solid theme keeps the configured background colour and no broadcast class.
    const solid = makeTheme({ backgroundStyle: 'solid', backgroundColor: '#123456' });
    const solidRender = render(<SlideRenderer slide={scripture} theme={solid} />);
    const el = solidRender.container.querySelector('.slide') as HTMLElement;
    expect(el.className).not.toContain('slide-bg-');
    expect(el.style.backgroundColor).toBe('rgb(18, 52, 86)');
  });

  it('renders the reference pastor-card lower third with initials when no photo exists', () => {
    const { container } = render(
      <LowerThird
        lowerThird={{
          visible: true,
          name: 'Pastor John Doe',
          title: 'Resident Pastor',
          description: 'Message title',
          options: {
            showPhoto: true,
            showName: true,
            showTitle: true,
            showDescription: true,
            layout: 'bar',
          },
          appearance: defaultSettings().theme.lowerThird,
        }}
      />,
    );
    expect(container.querySelector('.lower-third.lt-bar')).toBeInTheDocument();
    expect(container.querySelector('.lt-photo')?.textContent).toBe('PJ');
    expect(container.querySelector('.lt-name')?.textContent).toBe('Pastor John Doe');
    expect(container.querySelector('.lt-title')?.textContent).toBe('Resident Pastor');
    expect(container.querySelector('.lt-desc')?.textContent).toBe('Message title');
  });

  it('migrates legacy SHILOH default background and source name without discarding user data', () => {
    const legacy = defaultData();
    legacy.hymns = [];
    legacy.announcements.push({
      id: 'a1',
      title: 'Keep me',
      description: '',
      date: '',
      expiryDate: '',
      urgent: false,
      createdAt: '',
      updatedAt: '',
    });
    legacy.settings = {
      ...legacy.settings,
      theme: { ...legacy.settings.theme, backgroundColor: '#0b1220' },
      obs: { ...legacy.settings.obs, sourceName: 'SHILOH Presentation', port: 4456 },
    };
    const migrated = normalizeAppData(legacy);
    expect(migrated.announcements[0].title).toBe('Keep me');
    expect(migrated.settings.theme.backgroundColor).toBe('#15100f');
    expect(migrated.settings.obs.sourceName).toBe('ORIENS Presentation');
    // Unrelated custom setting kept.
    expect(migrated.settings.obs.port).toBe(4456);

    // Custom background colours are not overwritten.
    const custom = normalizeAppData({
      settings: { theme: { backgroundColor: '#004400' } },
    });
    expect(custom.settings.theme.backgroundColor).toBe('#004400');
  });

  it('keeps accepting backups and bundled translation files exported under the SHILOH name', async () => {
    const repo = new MemoryRepository();
    const legacyBackup = JSON.stringify({
      app: 'shiloh',
      kind: 'backup',
      version: 1,
      data: { announcements: [], hymns: [] },
    });
    const result = await importBackup(legacyBackup, repo);
    expect(result.data.hymns).toEqual([]);
    // Bundled translations are always merged back in.
    expect(result.data.translations.length).toBe(13);

    // Bundled translation files written with the legacy SHILOH format id still parse.
    const file = path.resolve(process.cwd(), 'public/translations', BUNDLED_TRANSLATIONS[0].file);
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    raw.format = 'shiloh-bundled-translation';
    const legacyTranslation = parseBundledTranslationFile(raw, BUNDLED_TRANSLATIONS[0]);
    expect(legacyTranslation.meta.id).toBe(BUNDLED_TRANSLATIONS[0].id);
    expect(Object.keys(legacyTranslation.books)).toHaveLength(66);
  });
});
