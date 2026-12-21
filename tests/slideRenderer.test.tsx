import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SlideRenderer } from '../src/components/presentation/SlideRenderer';
import { defaultSettings } from '../src/lib/defaults';
import { createSlide, ordinaryTestimonyToSlides } from '../src/lib/slides/generate';

describe('SlideRenderer', () => {
  const theme = defaultSettings().theme;

  it('renders a scripture slide with the reference in the configured colour', () => {
    const slide = createSlide('scripture', {
      kicker: 'SUNDAY SERVICE',
      reference: 'John 3:16',
      body: 'For God so loved the world (John 3:16) and **believed**.',
      footer: 'Sample',
    });
    const { container } = render(<SlideRenderer slide={slide} theme={theme} />);
    const reference = screen.getByText('John 3:16', { selector: '.slide-reference' });
    expect(reference).toBeInTheDocument();
    expect(reference.style.color).toBeTruthy();
    const inlineRef = container.querySelector('.scripture-ref');
    expect(inlineRef?.textContent).toBe('John 3:16');
    expect(container.querySelector('strong')?.textContent).toBe('believed');
    expect(screen.getByText('SUNDAY SERVICE')).toBeInTheDocument();
  });

  it('applies per-slide style overrides', () => {
    const slide = createSlide('content', {
      title: 'Overridden',
      style: { fontSize: 88, fontColor: '#ff0000', backgroundColor: '#0000ff' },
    });
    const { container } = render(<SlideRenderer slide={slide} theme={theme} />);
    const slideEl = container.querySelector('.slide') as HTMLElement;
    expect(slideEl.style.fontSize).toBe('88px');
    expect(slideEl.style.backgroundColor).toBe('rgb(0, 0, 255)');
  });

  it('renders markdown headings and bullets', () => {
    const slide = createSlide('content', {
      body: '# Point one\n- First bullet\n- Second bullet',
    });
    const { container } = render(<SlideRenderer slide={slide} theme={theme} />);
    expect(container.querySelector('.md-heading')?.textContent).toBe('Point one');
    expect(container.querySelectorAll('.md-bullet')).toHaveLength(2);
  });

  it('renders ordinary testimony slides with only TESTIMONY and the name', () => {
    const [slide] = ordinaryTestimonyToSlides({
      id: 't1',
      testifierName: 'Sister Grace',
    });
    const { container } = render(<SlideRenderer slide={slide} theme={theme} />);
    expect(container.textContent).toContain('TESTIMONY');
    expect(container.textContent).toContain('Sister Grace');
    expect(container.querySelector('.slide-body')).toBeNull();
  });

  it('renders blank slides as a blank stage', () => {
    const { container } = render(<SlideRenderer slide={createSlide('blank')} theme={theme} />);
    expect(container.querySelector('.slide-blank')).toBeInTheDocument();
  });
});
