import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '../src/App';
import { parseChoirImport, parseAnnouncementsImport } from '../src/lib/import/contentImport';
import { useAppStore } from '../src/store/appStore';
import { resetAppStore, resetLiveStore } from './helpers';

/** Build a minimal .docx (ZIP with word/document.xml) for import tests. */
async function buildDocx(paragraphs: string[]): Promise<File> {
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs
    .map((p) => `<w:p><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`)
    .join('')}</w:body></w:document>`;
  const encoder = new TextEncoder();
  const raw = encoder.encode(xml);
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  await writer.write(raw);
  await writer.close();
  const payload = new Uint8Array(await new Response(cs.readable).arrayBuffer());
  const name = encoder.encode('word/document.xml');
  const localHeader = new Uint8Array(30 + name.length);
  const lv = new DataView(localHeader.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(4, 20, true);
  lv.setUint16(8, 8, true);
  lv.setUint32(18, payload.length, true);
  lv.setUint32(22, raw.length, true);
  lv.setUint16(26, name.length, true);
  localHeader.set(name, 30);
  const central = new Uint8Array(46 + name.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(10, 8, true);
  cv.setUint32(20, payload.length, true);
  cv.setUint32(24, raw.length, true);
  cv.setUint16(28, name.length, true);
  cv.setUint32(42, 0, true);
  central.set(name, 46);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, central.length, true);
  ev.setUint32(16, localHeader.length + payload.length, true);
  const all = new Uint8Array(localHeader.length + payload.length + central.length + eocd.length);
  all.set(localHeader, 0);
  all.set(payload, localHeader.length);
  all.set(central, localHeader.length + payload.length);
  all.set(eocd, localHeader.length + payload.length + central.length);
  return new File([all], 'choir-lyrics.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

beforeEach(async () => {
  window.location.hash = '#/';
  await resetAppStore();
  resetLiveStore();
  document.documentElement.dataset.uiTheme = 'dark';
});

describe('Choir lyrics import defect correction', () => {
  it('does not treat the first lyric line as a title in a DOCX without explicit title', async () => {
    const file = await buildDocx([
      'Great is Thy faithfulness',
      'O God my Father',
      'There is no shadow of turning with Thee',
      'Thou changest not, Thy compassions, they fail not',
    ]);
    window.location.hash = '#/choir-lyrics';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Import (.docx / .txt)' })[0]);
    const dialog = screen.getByRole('dialog');
    const input = within(dialog).getByLabelText('Choose import file');
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(
        (within(dialog).getByLabelText('Imported choir lyric lines') as HTMLTextAreaElement).value,
      ).toBe(
        'Great is Thy faithfulness\nO God my Father\nThere is no shadow of turning with Thee\nThou changest not, Thy compassions, they fail not',
      );
    });
    expect(
      (within(dialog).getByLabelText('Imported choir lyrics title') as HTMLInputElement).value,
    ).toBe('Choir Lyrics');
    fireEvent.click(within(dialog).getByRole('button', { name: /Import 1 item/ }));
    await waitFor(() => {
      expect(useAppStore.getState().data.choirLyrics).toHaveLength(1);
    });
    const saved = useAppStore.getState().data.choirLyrics[0];
    expect(saved.title).toBe('Choir Lyrics');
    expect(saved.lines).toEqual([
      'Great is Thy faithfulness',
      'O God my Father',
      'There is no shadow of turning with Thee',
      'Thou changest not, Thy compassions, they fail not',
    ]);
  });

  it('preserves the first line when the lyrics file has an explicit Title heading', () => {
    const parsed = parseChoirImport({
      name: 'lyrics.txt',
      lines: [
        'Title: Great Is Thy Faithfulness',
        'Great is Thy faithfulness',
        'O God my Father',
        'There is no shadow of turning with Thee',
      ],
    });
    expect(parsed.drafts[0].title).toBe('Great Is Thy Faithfulness');
    expect(parsed.drafts[0].lines).toEqual([
      'Great is Thy faithfulness',
      'O God my Father',
      'There is no shadow of turning with Thee',
    ]);
  });
});

describe('Announcement import urgent flag correction', () => {
  it('imports an explicit Urgent: marker with urgent=true and preserves scrolling text', async () => {
    const file = new File(
      [
        'Urgent Notice\nUrgent: Youth vigil Friday at 10 PM\nJoin us this Friday at 10 PM for our youth vigil.\nBring a friend.',
      ],
      'urgent-notice.txt',
      { type: 'text/plain' },
    );
    window.location.hash = '#/announcements';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Import (.docx / .txt)' })[0]);
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Choose import file'), {
      target: { files: [file] },
    });
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Imported announcement title')).toBeInTheDocument();
    });
    // Urgent status is displayed and editable in the preview.
    const urgentToggle = within(dialog).getByLabelText(/Urgent announcement/) as HTMLInputElement;
    expect(urgentToggle.checked).toBe(true);
    expect(
      (within(dialog).getByLabelText('Imported announcement scrolling text') as HTMLInputElement)
        .value,
    ).toBe('Youth vigil Friday at 10 PM');
    // Ordinary body lines remain in one slide.
    expect(
      (within(dialog).getByLabelText('Imported announcement text') as HTMLTextAreaElement).value,
    ).toBe('Join us this Friday at 10 PM for our youth vigil.\nBring a friend.');

    fireEvent.click(within(dialog).getByRole('button', { name: /Import 1 item/ }));
    await waitFor(() => {
      expect(useAppStore.getState().data.announcements).toHaveLength(1);
    });
    const saved = useAppStore.getState().data.announcements[0];
    expect(saved.urgent).toBe(true);
    expect(saved.scrollText).toBe('Youth vigil Friday at 10 PM');
    expect(saved.parts).toBeUndefined();
    expect(saved.description).toBe(
      'Join us this Friday at 10 PM for our youth vigil.\nBring a friend.',
    );
  });

  it('keeps an ordinary announcement urgent=false even when it contains the word urgent', () => {
    const parsed = parseAnnouncementsImport({
      name: 'notice.txt',
      lines: ['Notice', 'This is an urgent reminder to bring your Bible.', 'Thank you.'],
    });
    expect(parsed.drafts[0].urgent).toBe(false);
    expect(parsed.drafts[0].scrollText).toBe('');
  });

  it('allows the operator to disable urgent status in the preview before saving', async () => {
    const file = new File(
      ['Urgent Notice\nUrgent: Friday at 10 PM\nBody text here.'],
      'urgent.txt',
      { type: 'text/plain' },
    );
    window.location.hash = '#/announcements';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Import (.docx / .txt)' })[0]);
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Choose import file'), {
      target: { files: [file] },
    });
    await waitFor(() => {
      expect(within(dialog).getByLabelText(/Urgent announcement/)).toBeInTheDocument();
    });
    const toggle = within(dialog).getByLabelText(/Urgent announcement/) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: /Import 1 item/ }));
    await waitFor(() => {
      expect(useAppStore.getState().data.announcements).toHaveLength(1);
    });
    const saved = useAppStore.getState().data.announcements[0];
    expect(saved.urgent).toBe(false);
    // Scroll text is retained for reference but the announcement is not urgent.
    expect(saved.scrollText).toBe('Friday at 10 PM');
  });

  it('allows the operator to enable urgent status in the preview before saving', async () => {
    const file = new File(
      ['Sunday Notice\nJoin us Sunday at 9 AM.\nBring a friend.'],
      'notice.txt',
      { type: 'text/plain' },
    );
    window.location.hash = '#/announcements';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Import (.docx / .txt)' })[0]);
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Choose import file'), {
      target: { files: [file] },
    });
    await waitFor(() => {
      expect(within(dialog).getByLabelText(/Urgent announcement/)).toBeInTheDocument();
    });
    const toggle = within(dialog).getByLabelText(/Urgent announcement/) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Imported announcement scrolling text'), {
      target: { value: 'Sunday service 9 AM' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Import 1 item/ }));
    await waitFor(() => {
      expect(useAppStore.getState().data.announcements).toHaveLength(1);
    });
    const saved = useAppStore.getState().data.announcements[0];
    expect(saved.urgent).toBe(true);
    expect(saved.scrollText).toBe('Sunday service 9 AM');
  });
});

describe('Announcement import structure correction', () => {
  it('imports a normal multi-line announcement as one announcement and one slide', async () => {
    const file = new File(
      [
        'Sunday Service\nJoin us this Sunday for our worship service.\nThe service begins at 9:00 AM.\nInvite your family and friends.',
      ],
      'sunday-service.txt',
      { type: 'text/plain' },
    );
    window.location.hash = '#/announcements';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Import (.docx / .txt)' })[0]);
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Choose import file'), {
      target: { files: [file] },
    });
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Imported announcement title')).toBeInTheDocument();
    });
    expect(within(dialog).getAllByText('1 slide').length).toBeGreaterThan(0);
    expect(
      (within(dialog).getByLabelText('Imported announcement text') as HTMLTextAreaElement).value,
    ).toBe(
      'Join us this Sunday for our worship service.\nThe service begins at 9:00 AM.\nInvite your family and friends.',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: /Import 1 item/ }));
    await waitFor(() => {
      expect(useAppStore.getState().data.announcements).toHaveLength(1);
    });
    const saved = useAppStore.getState().data.announcements[0];
    expect(saved.parts).toBeUndefined();
    expect(saved.title).toBe('Sunday Service');
    expect(saved.description).toBe(
      'Join us this Sunday for our worship service.\nThe service begins at 9:00 AM.\nInvite your family and friends.',
    );
  });

  it('allows the operator to edit and confirm explicit parts before saving', async () => {
    const file = new File(['Notice\nFirst part text\n---\nSecond part text'], 'notice.txt', {
      type: 'text/plain',
    });
    window.location.hash = '#/announcements';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Import (.docx / .txt)' })[0]);
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Choose import file'), {
      target: { files: [file] },
    });
    await waitFor(() => {
      expect(within(dialog).getAllByText('2 slides').length).toBeGreaterThan(0);
    });
    const textarea = within(dialog).getByLabelText(
      'Imported announcement text',
    ) as HTMLTextAreaElement;
    expect(textarea.value).toBe('First part text\n\nSecond part text');
    // Operator deliberately separates a third part in the preview.
    fireEvent.change(textarea, {
      target: { value: 'First part text\n\nSecond part text\n\nThird part text' },
    });
    expect(within(dialog).getAllByText('3 slides').length).toBeGreaterThan(0);
    fireEvent.click(within(dialog).getByRole('button', { name: /Import 1 item/ }));
    await waitFor(() => {
      expect(useAppStore.getState().data.announcements).toHaveLength(1);
    });
    const saved = useAppStore.getState().data.announcements[0];
    expect(saved.parts).toEqual(['First part text', 'Second part text', 'Third part text']);
  });

  it('preserves announcement items with labels and descriptions', () => {
    const parsed = parseAnnouncementsImport({
      name: 'notice.txt',
      lines: [
        'This Week | Thanksgiving Service',
        'Join us Sunday at 9 AM.',
        'Sunday | 9:00 AM | First Service',
        'Venue | Main Auditorium',
      ],
    });
    expect(parsed.drafts[0].items).toEqual([
      { label: 'Sunday', description: '9:00 AM | First Service' },
      { label: 'Venue', description: 'Main Auditorium' },
    ]);
    expect(parsed.drafts[0].description).toBe('Join us Sunday at 9 AM.');
  });

  it('keeps urgent scrolling text separate from ordinary announcement body content', () => {
    const parsed = parseAnnouncementsImport({
      name: 'notice.txt',
      lines: ['Urgent Notice', 'Urgent: Friday at 10 PM', 'Body line one.', 'Body line two.'],
    });
    expect(parsed.drafts[0].urgent).toBe(true);
    expect(parsed.drafts[0].scrollText).toBe('Friday at 10 PM');
    expect(parsed.drafts[0].description).toBe('Body line one.\nBody line two.');
    expect(parsed.drafts[0].parts).toEqual([]);
  });
});
