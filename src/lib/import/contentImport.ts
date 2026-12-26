import type { Announcement, ChoirLyrics, Hymn, Note, Prayer } from '../../types';
import { BOOKS_BY_ID, findScriptureReferences } from '../bible/books';
import { newId } from '../id';

/** Workspaces that support document/text import in Phase 2. */
export type ImportKind = 'notes' | 'prayers' | 'announcements' | 'hymns' | 'choir';

export interface ImportFileContent {
  name: string;
  /** Plain text lines extracted from the file (line breaks preserved). */
  lines: string[];
}

export interface NotesImportDraft {
  heading: string;
  text: string;
  references: string[];
}

export interface PrayerImportDraft {
  title: string;
  text: string;
  parts: string[];
  reference: string;
  scriptureText: string;
}

export interface AnnouncementImportDraft {
  title: string;
  description: string;
  label: string;
  parts: string[];
  items: { label: string; description: string }[];
  scrollText: string;
  /** Explicit urgent marker (never inferred from ordinary sentence text). */
  urgent: boolean;
}

export interface HymnImportDraft {
  title: string;
  author: string;
  sections: { label: string; text: string }[];
  refrain: string;
}

export interface ChoirImportDraft {
  title: string;
  lines: string[];
}

export interface ImportDraftMap {
  notes: NotesImportDraft;
  prayers: PrayerImportDraft;
  announcements: AnnouncementImportDraft;
  hymns: HymnImportDraft;
  choir: ChoirImportDraft;
}

/** Result of parsing an uploaded file before saving. */
export interface ParsedImport<K extends ImportKind = ImportKind> {
  fileName: string;
  drafts: ImportDraftMap[K][];
  warnings: string[];
  /** Existing records with the same natural identity (never overwritten silently). */
  conflicts: string[];
}

/* ----------------------------- DOCX extraction ---------------------------- */

/**
 * Read the `word/document.xml` entry from a DOCX (ZIP) archive. Browser and
 * Node 22 both provide DecompressionStream('deflate-raw'); the ZIP central
 * directory is parsed directly so no dependency is required.
 */
async function extractDocxXml(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  // Locate the End Of Central Directory record (signature 0x06054b50).
  let eocd = bytes.length - 22;
  while (eocd >= 0 && view.getUint32(eocd, true) !== 0x06054b50) eocd -= 1;
  if (eocd < 0) throw new Error('This Word file is not a valid .docx document.');
  const entryCount = view.getUint16(eocd + 10, true);
  let pointer = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  for (let i = 0; i < entryCount; i += 1) {
    if (view.getUint32(pointer, true) !== 0x02014b50) {
      throw new Error('This Word file has a damaged archive directory.');
    }
    const method = view.getUint16(pointer + 10, true);
    const compressedSize = view.getUint32(pointer + 20, true);
    const nameLength = view.getUint16(pointer + 28, true);
    const extraLength = view.getUint16(pointer + 30, true);
    const commentLength = view.getUint16(pointer + 32, true);
    const localOffset = view.getUint32(pointer + 42, true);
    const name = decoder.decode(bytes.subarray(pointer + 46, pointer + 46 + nameLength));
    if (name === 'word/document.xml') {
      const dataStart =
        localOffset +
        30 +
        view.getUint16(localOffset + 26, true) +
        view.getUint16(localOffset + 28, true);
      const data = bytes.subarray(dataStart, dataStart + compressedSize);
      if (method === 0) return decoder.decode(data);
      if (method !== 8) throw new Error('This Word file uses an unsupported compression method.');
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('This browser cannot decompress .docx files. Save the file as .txt.');
      }
      const stream = new DecompressionStream('deflate-raw');
      const writer = stream.writable.getWriter();
      await writer.write(data);
      await writer.close();
      return new Response(stream.readable).text();
    }
    pointer += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error('This .docx file does not contain a readable Word document.');
}

/** Convert DOCX `word/document.xml` into text lines, preserving paragraphs, tabs and breaks. */
function docxXmlToLines(xml: string): string[] {
  if (typeof DOMParser === 'undefined') {
    // Minimal fallback parser for environments without DOMParser.
    const paragraphs = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [];
    return paragraphs.flatMap((paragraph) => {
      let text = '';
      const tokenPattern = /<w:t[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g;
      let match: RegExpExecArray | null;
      while ((match = tokenPattern.exec(paragraph)) !== null) {
        if (match[0].startsWith('<w:tab')) text += '\t';
        else if (match[0].startsWith('<w:br')) text += '\n';
        else text += decodeXmlEntities(match[1] ?? '');
      }
      return text.split('\n');
    });
  }
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.getElementsByTagName('parsererror').length > 0) {
    throw new Error('This Word file could not be parsed.');
  }
  const paragraphs = Array.from(document.getElementsByTagName('w:p'));
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    let text = '';
    const nodes = Array.from(paragraph.getElementsByTagName('*'));
    for (const node of nodes) {
      const name = node.nodeName;
      if (name === 'w:t') text += node.textContent ?? '';
      else if (name === 'w:tab') text += '\t';
      else if (name === 'w:br') text += '\n';
    }
    lines.push(...text.split('\n'));
  }
  return lines;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function readBlobBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'));
    reader.readAsArrayBuffer(blob);
  });
}

function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'));
    reader.readAsText(blob);
  });
}

/** Extract text lines from a supported upload (.docx or .txt/.md/.text). */
export async function readImportFile(file: {
  name: string;
  type?: string;
  arrayBuffer?: () => Promise<ArrayBuffer>;
  text?: () => Promise<string>;
}): Promise<ImportFileContent> {
  const name = file.name;
  if (/\.docx$/i.test(name)) {
    const buffer = file.arrayBuffer
      ? await file.arrayBuffer()
      : await readBlobBuffer(file as unknown as Blob);
    const xml = await extractDocxXml(buffer);
    return { name, lines: docxXmlToLines(xml) };
  }
  if (/\.(txt|md|text)$/i.test(name) || file.type === 'text/plain') {
    const text = file.text ? await file.text() : await readBlobText(file as unknown as Blob);
    return { name, lines: text.replace(/\r\n?/g, '\n').split('\n') };
  }
  throw new Error(
    `${name}: unsupported file type. Select a Word document (.docx) or a plain text file (.txt).`,
  );
}

/* ------------------------------ Shared helpers ---------------------------- */

function cleanLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim();
}

function normalise(lines: string[]): string[] {
  return lines.map((line) => line.replace(/\r\n?/g, '\n').replace(/\s+$/, ''));
}

function splitBlocks(lines: string[]): string[][] {
  const blocks: string[][] = [];
  let current: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (current.length > 0) {
        blocks.push(current);
        current = [];
      }
      continue;
    }
    current.push(line);
  }
  if (current.length > 0) blocks.push(current);
  return blocks;
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(
      /(^|\s)([a-z])/g,
      (_m, prefix: string, char: string) => `${prefix}${char.toUpperCase()}`,
    );
}

function baseName(fileName: string): string {
  return (
    titleCase(
      fileName
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim(),
    ) || 'Imported'
  );
}

export function extractReferences(text: string): string[] {
  const found = findScriptureReferences(text).map((match) => match.text.trim());
  const unique: string[] = [];
  for (const reference of found) {
    if (!unique.some((existing) => existing.toLowerCase() === reference.toLowerCase())) {
      unique.push(reference);
    }
  }
  return unique;
}

/* ------------------------------- Notes parser ----------------------------- */

const NOTES_LABELS =
  /^(heading|title|notes?|scriptural references?|references?|scripture references?)\s*[:.-]\s*(.*)$/i;

export function parseNotesImport(content: ImportFileContent): ParsedImport<'notes'> {
  const lines = normalise(content.lines);
  const warnings: string[] = [];
  const drafts: NotesImportDraft[] = [];
  const blocks = splitBlocks(lines);
  const hasLabels = lines.some((line) => NOTES_LABELS.test(line.trim()));

  if (hasLabels) {
    let current: NotesImportDraft = { heading: '', text: '', references: [] };
    let section: 'heading' | 'notes' | 'references' = 'notes';
    let pending = false;
    const flush = () => {
      if (current.heading.trim() || current.text.trim() || current.references.length > 0) {
        drafts.push({
          heading: current.heading.trim() || 'Untitled Note',
          text: current.text.trim(),
          references: current.references,
        });
      }
      current = { heading: '', text: '', references: [] };
      section = 'notes';
      pending = false;
    };
    for (const raw of lines) {
      const line = raw.trim();
      const labelled = line.match(NOTES_LABELS);
      if (labelled) {
        const label = labelled[1].toLowerCase();
        const value = labelled[2].trim();
        if (label.startsWith('heading') || label.startsWith('title')) {
          if (pending) flush();
          current.heading = value;
          section = 'heading';
        } else if (label.startsWith('reference') || label.includes('scriptural')) {
          if (value)
            current.references.push(
              ...value
                .split(/[;,]/)
                .map((r) => r.trim())
                .filter(Boolean),
            );
          section = 'references';
        } else {
          if (value) current.text = current.text ? `${current.text}\n${value}` : value;
          section = 'notes';
        }
        pending = true;
        continue;
      }
      if (!line) {
        if (pending && current.heading) pending = false;
        continue;
      }
      if (section === 'references') {
        current.references.push(
          ...line
            .split(/[;,]/)
            .map((r) => r.trim())
            .filter(Boolean),
        );
      } else if (section === 'heading' && !current.heading) {
        current.heading = line;
      } else if (section === 'heading') {
        current.text = current.text ? `${current.text}\n${line}` : line;
        section = 'notes';
      } else {
        current.text = current.text ? `${current.text}\n${line}` : line;
      }
      pending = true;
    }
    flush();
  } else if (blocks.length > 0) {
    for (const [index, block] of blocks.entries()) {
      const heading = cleanLine(block[0]);
      const bodyLines = block.slice(1);
      const body = bodyLines.join('\n').trim();
      const references = extractReferences(body || heading);
      if (body || references.length > 0 || blocks.length === 1) {
        drafts.push({ heading: heading || `Note ${index + 1}`, text: body, references });
      }
    }
  }

  if (drafts.length === 0) warnings.push('No note content was found in the file.');
  return { fileName: content.name, drafts, warnings, conflicts: [] };
}

/* ------------------------------ Prayers parser ---------------------------- */

const PRAYER_HEADER =
  /^(intercession|prayer(?:\s+point)?|petition|supplication)\s*\d*\s*[:.\-–]?\s*(.*)$/i;
const REFERENCE_LINE = /^(?:[1-3]\s?)?[A-Za-z]{2,}\.?\s*\d+(?:\s*[:.]\s*\d+)?(?:\s*[-–,]\s*\d+)*$/;

export function parsePrayersImport(content: ImportFileContent): ParsedImport<'prayers'> {
  const lines = normalise(content.lines);
  const drafts: PrayerImportDraft[] = [];
  const warnings: string[] = [];
  const state: { current: PrayerImportDraft | null } = { current: null };
  const emptyDraft = (): PrayerImportDraft => ({
    title: '',
    text: '',
    parts: [],
    reference: '',
    scriptureText: '',
  });
  const flush = () => {
    const draft = state.current;
    if (!draft) return;
    const parts = draft.parts.map((part) => part.trim()).filter(Boolean);
    drafts.push({
      ...draft,
      title: draft.title.trim() || `Prayer ${drafts.length + 1}`,
      text: parts.join('\n\n'),
      parts,
      reference: draft.reference.trim(),
      scriptureText: draft.scriptureText.trim(),
    });
    state.current = null;
  };
  const ensure = (): PrayerImportDraft => {
    if (!state.current) state.current = emptyDraft();
    return state.current;
  };
  for (const raw of lines) {
    const line = cleanLine(raw);
    const current = state.current;
    if (!line) {
      if (current && current.parts.length > 0 && current.parts[current.parts.length - 1].trim()) {
        current.parts.push('');
      }
      continue;
    }
    const header = raw.match(PRAYER_HEADER);
    if (header) {
      const explicitNumber = /^\D*\d/.test(header[0]);
      const rest = header[2].trim().replace(/^[–—-]\s*/, '');
      if (current && (explicitNumber || (current.parts.some((part) => part.trim()) && !rest))) {
        flush();
      }
      const draft = ensure();
      if (rest) {
        const refMatch = rest.match(/^(.*?)\s*[–—-]\s*([^–—-]+)$/);
        if (refMatch && REFERENCE_LINE.test(refMatch[2].trim())) {
          draft.parts.push(refMatch[1].trim());
          draft.reference = refMatch[2].trim();
        } else {
          draft.parts.push(rest);
        }
      }
      continue;
    }
    const draft = ensure();
    if (!draft.title && /^(title|prayer)\s*[:.-]\s*/i.test(line)) {
      draft.title = line.replace(/^(title|prayer)\s*[:.-]\s*/i, '').trim();
      continue;
    }
    if (/^(scripture|reference|bible text)\s*[:.-]\s*/i.test(line)) {
      const value = line.replace(/^(scripture|reference|bible text)\s*[:.-]\s*/i, '').trim();
      if (/^(scripture|bible text)/i.test(line)) draft.scriptureText = value;
      else draft.reference = value;
      continue;
    }
    if (REFERENCE_LINE.test(line) && draft.reference === '' && draft.parts.length > 0) {
      draft.reference = line;
      continue;
    }
    const lastIndex = draft.parts.length - 1;
    if (lastIndex >= 0 && draft.parts[lastIndex] === '') {
      draft.parts[lastIndex] = line;
    } else if (lastIndex >= 0 && draft.parts[lastIndex].trim()) {
      draft.parts[lastIndex] = `${draft.parts[lastIndex]} ${line}`;
    } else {
      draft.parts.push(line);
    }
  }
  flush();
  for (const draft of drafts) {
    draft.parts = draft.parts
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => part.replace(/^\d{1,3}\s+(?=\S)/, '').trim());
    draft.text = draft.parts.join('\n\n');
  }
  if (drafts.length === 0) warnings.push('No prayer content was found in the file.');
  return { fileName: content.name, drafts, warnings, conflicts: [] };
}

/* ---------------------------- Announcements parser ------------------------ */

const ANNOUNCEMENT_PART_MARKER =
  /^(?:part|slide)\s*(?:\d+\s*)?[:.\-–]\s*(.*)$|^(?:part|slide)\s+\d+\s*$/i;
const ANNOUNCEMENT_SEPARATOR = /^-{3,}$|^\*{3,}$|^={3,}$/;
const ANNOUNCEMENT_URGENT_MARKER = /^urgent(?:\s+announcement)?\s*[:.\-–]\s*(.*)$/i;
const ANNOUNCEMENT_SCROLL_MARKER = /^scroll(?:ing)?\s+text\s*[:.\-–]\s*(.*)$/i;
const ANNOUNCEMENT_META_LABEL = /^label\s*[:.\-–]\s*(.*)$/i;
const ANNOUNCEMENT_META_TITLE = /^(?:title|announcement)\s*[:.\-–]\s*(.*)$/i;

function isUrgentFlagValue(value: string): boolean | null {
  const normalised = value.trim().toLowerCase();
  if (['yes', 'true', 'on', 'urgent', '1'].includes(normalised)) return true;
  if (['no', 'false', 'off', '0'].includes(normalised)) return false;
  return null;
}

export function parseAnnouncementsImport(
  content: ImportFileContent,
): ParsedImport<'announcements'> {
  const lines = normalise(content.lines);
  const drafts: AnnouncementImportDraft[] = [];
  const warnings: string[] = [];
  const emptyDraft = (): AnnouncementImportDraft => ({
    title: '',
    description: '',
    label: 'Announcement',
    parts: [],
    items: [],
    scrollText: '',
    urgent: false,
  });
  const state: {
    draft: AnnouncementImportDraft;
    started: boolean;
    activePart: number;
    lastWasBlank: boolean;
  } = { draft: emptyDraft(), started: false, activePart: -1, lastWasBlank: false };
  const hasContent = (draft: AnnouncementImportDraft) =>
    Boolean(draft.title.trim()) ||
    Boolean(draft.description.trim()) ||
    draft.parts.some((part) => part.trim()) ||
    draft.items.length > 0 ||
    Boolean(draft.scrollText.trim()) ||
    draft.urgent;
  const flush = () => {
    const draft = state.draft;
    if (!hasContent(draft)) {
      state.draft = emptyDraft();
      state.started = false;
      state.activePart = -1;
      state.lastWasBlank = false;
      return;
    }
    drafts.push({
      ...draft,
      title: draft.title.trim() || `Announcement ${drafts.length + 1}`,
      label: draft.label.trim() || 'Announcement',
      description: draft.description.trim(),
      parts: draft.parts.map((part) => part.trim()).filter(Boolean),
      scrollText: draft.scrollText.trim(),
      items: draft.items.map((item) => ({ ...item })),
    });
    state.draft = emptyDraft();
    state.started = false;
    state.activePart = -1;
    state.lastWasBlank = false;
  };
  const ensure = () => state.draft;
  const appendParagraphBreak = () => {
    const draft = state.draft;
    if (!state.started || state.lastWasBlank) return;
    if (state.activePart >= 0 && state.activePart < draft.parts.length) {
      draft.parts[state.activePart] = `${draft.parts[state.activePart]}\n`;
    } else if (draft.description) {
      draft.description = `${draft.description}\n`;
    }
    state.lastWasBlank = true;
  };
  const appendBody = (line: string) => {
    const draft = ensure();
    if (state.activePart >= 0 && state.activePart < draft.parts.length) {
      const current = draft.parts[state.activePart];
      draft.parts[state.activePart] = current ? `${current}\n${line}` : line;
    } else {
      draft.description = draft.description ? `${draft.description}\n${line}` : line;
    }
    state.lastWasBlank = false;
  };
  const startPart = (firstLine: string) => {
    const draft = ensure();
    if (draft.parts.length === 0 && draft.description.trim()) {
      draft.parts.push(draft.description.trim());
      draft.description = '';
    }
    draft.parts.push(firstLine);
    state.activePart = draft.parts.length - 1;
    state.started = true;
    state.lastWasBlank = false;
  };
  const appendScroll = (value: string) => {
    const text = value.trim();
    if (!text) return;
    const draft = ensure();
    draft.scrollText = draft.scrollText ? `${draft.scrollText} ${text}` : text;
    state.started = true;
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      appendParagraphBreak();
      continue;
    }
    if (ANNOUNCEMENT_SEPARATOR.test(trimmed)) {
      if (state.started && hasContent(state.draft)) {
        startPart('');
      }
      continue;
    }
    const urgentMatch = trimmed.match(ANNOUNCEMENT_URGENT_MARKER);
    if (urgentMatch) {
      const value = urgentMatch[1].trim();
      const flag = isUrgentFlagValue(value);
      const draft = ensure();
      if (flag !== null) {
        draft.urgent = flag;
      } else {
        draft.urgent = true;
        if (value) appendScroll(value);
      }
      state.started = true;
      continue;
    }
    if (/^urgent$/i.test(trimmed)) {
      ensure().urgent = true;
      state.started = true;
      continue;
    }
    const scrollMatch = trimmed.match(ANNOUNCEMENT_SCROLL_MARKER);
    if (scrollMatch) {
      appendScroll(scrollMatch[1]);
      continue;
    }
    const labelMatch = trimmed.match(ANNOUNCEMENT_META_LABEL);
    if (labelMatch && !state.started) {
      ensure().label = labelMatch[1].trim() || 'Announcement';
      state.started = true;
      continue;
    }
    const titleMatch = trimmed.match(ANNOUNCEMENT_META_TITLE);
    if (titleMatch) {
      if (state.started && hasContent(state.draft)) flush();
      ensure().title = titleMatch[1].trim();
      state.started = true;
      continue;
    }
    const partMatch = trimmed.match(ANNOUNCEMENT_PART_MARKER);
    if (partMatch) {
      startPart((partMatch[1] ?? '').trim());
      continue;
    }
    if (!state.started) {
      if (trimmed.includes('|')) {
        const [left, ...rest] = trimmed.split('|');
        ensure().label = left.trim() || 'Announcement';
        ensure().title = rest.join('|').trim();
      } else {
        ensure().title = trimmed;
      }
      state.started = true;
      continue;
    }
    const cleaned = trimmed.replace(/^[-•*▪●]\s*/, '');
    if (!cleaned) continue;
    const pipe = cleaned.indexOf('|');
    if (pipe > 0) {
      const itemLabel = cleaned.slice(0, pipe).trim();
      const itemDescription = cleaned.slice(pipe + 1).trim();
      if (itemLabel && itemDescription) {
        ensure().items.push({ label: itemLabel, description: itemDescription });
        state.lastWasBlank = false;
        continue;
      }
    }
    appendBody(cleaned);
  }
  flush();

  // Normalise parts: multi-part announcements keep explicit parts; a single
  // explicit part is folded into ordinary body text (no part indicator).
  for (const draft of drafts) {
    const parts = draft.parts.map((part) => part.trim()).filter(Boolean);
    if (parts.length > 1) {
      draft.parts = parts;
      draft.description = parts.join('\n');
    } else if (parts.length === 1) {
      draft.parts = [];
      draft.description = draft.description.trim()
        ? `${parts[0]}\n${draft.description.trim()}`
        : parts[0];
    } else {
      draft.parts = [];
    }
  }
  if (drafts.length === 0) warnings.push('No announcement content was found in the file.');
  return { fileName: content.name, drafts, warnings, conflicts: [] };
}

/* ------------------------------- Hymns parser ----------------------------- */

const HYMN_LABEL =
  /^(?:(verse|stanza|v)\s*(\d*)|(refrain|chorus|bridge|pre-?chorus|tag|outro|intro|interlude)\s*(\d*))\s*[:.]?$/i;

export function parseHymnText(lines: string[], fallbackTitle = 'Imported Hymn'): HymnImportDraft {
  const source = normalise(lines).map((line) => line.replace(/\s+$/, ''));
  let cursor = 0;
  let title = '';
  let author = '';
  while (cursor < source.length && !source[cursor].trim()) cursor += 1;
  const labelAt = (index: number) =>
    Boolean(source[index] && HYMN_LABEL.test(source[index].trim()));
  if (cursor < source.length && !labelAt(cursor)) {
    const candidate = source[cursor].trim();
    const next = source[cursor + 1];
    const titleLike = candidate.split(/\s+/).length <= 8 && !/[.,!?;:]/.test(candidate);
    if (
      next === undefined ||
      !next.trim() ||
      labelAt(cursor + 1) ||
      /^(words|author)\s*[:.-]\s*/i.test(next.trim()) ||
      titleLike
    ) {
      title = titleCase(candidate);
      cursor += 1;
    }
  }
  while (cursor < source.length && !source[cursor].trim()) cursor += 1;
  if (cursor < source.length && /^(words|author)\s*[:.-]\s*/i.test(source[cursor].trim())) {
    author = source[cursor]
      .trim()
      .replace(/^(words|author)\s*[:.-]\s*/i, '')
      .trim();
    cursor += 1;
  }
  const sections: { label: string; text: string }[] = [];
  let currentLabel = '';
  let buffer: string[] = [];
  let verseCounter = 0;
  const flush = () => {
    if (buffer.length === 0) return;
    let label = currentLabel;
    if (!label) {
      verseCounter += 1;
      label = `Verse ${verseCounter}`;
    }
    sections.push({ label, text: buffer.join('\n').trim() });
    buffer = [];
    currentLabel = '';
  };
  for (; cursor < source.length; cursor += 1) {
    const raw = source[cursor];
    const trimmed = raw.trim();
    const match = trimmed.match(HYMN_LABEL);
    if (match) {
      flush();
      if (match[1]) {
        const n = match[2] ? Number(match[2]) : verseCounter + 1;
        verseCounter = n;
        currentLabel = `Verse ${n}`;
      } else {
        const word = match[3].replace(/^./, (c) => c.toUpperCase());
        currentLabel = match[4] ? `${word} ${match[4]}` : word;
      }
      continue;
    }
    if (!trimmed) {
      if (buffer.length > 0) flush();
      continue;
    }
    buffer.push(raw.trimEnd());
  }
  flush();
  // A single refrain is stored in the refrain field as well for legacy consumers.
  const refrains = sections.filter((section) => /^(refrain|chorus)/i.test(section.label));
  const refrain = refrains.length === 1 ? refrains[0].text : '';
  return { title: title || fallbackTitle, author, sections, refrain };
}

export function parseHymnsImport(content: ImportFileContent): ParsedImport<'hymns'> {
  const lines = normalise(content.lines);
  const warnings: string[] = [];
  // One uploaded file represents one hymn: section labels ("Verse 1",
  // "Chorus", "Refrain", …) delimit its parts and blank lines are preserved
  // inside sections.
  const draft = parseHymnText(lines, baseName(content.name));
  const drafts = draft.sections.length > 0 || draft.title.trim().length > 0 ? [draft] : [];
  if (drafts.length === 0) warnings.push('No hymn lyrics were found in the file.');
  return { fileName: content.name, drafts, warnings, conflicts: [] };
}

/* ------------------------------ Choir parser ------------------------------ */

export function parseChoirImport(content: ImportFileContent): ParsedImport<'choir'> {
  const rawLines = normalise(content.lines);
  const warnings: string[] = [];
  // Preserve every non-empty line exactly as written (each line is a unit).
  // The first line is never guessed to be a title: only an explicit marker
  // (e.g. "Title: …" or "Choir: …") is treated as the title. Otherwise the
  // filename provides the title and every lyric line is kept.
  const nonEmpty = rawLines
    .map((line, index) => ({ line: line.trim(), index }))
    .filter((entry) => entry.line.length > 0);
  let title = baseName(content.name);
  let start = 0;
  if (nonEmpty.length > 0) {
    const first = nonEmpty[0];
    const labelled = first.line.match(/^(title|choir|song|hymn)\s*[:.-]\s*(.*)$/i);
    if (labelled) {
      title = labelled[2].trim() || title;
      start = first.index + 1;
    }
  }
  const lines = rawLines
    .slice(start)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) warnings.push('No lyric lines were found in the file.');
  return {
    fileName: content.name,
    drafts: [{ title, lines }],
    warnings,
    conflicts: [],
  };
}

/** Parse an imported file for the given workspace and detect existing conflicts. */
export function parseImport<K extends ImportKind>(
  kind: K,
  content: ImportFileContent,
  existing: {
    notes?: Note[];
    prayers?: Prayer[];
    announcements?: Announcement[];
    hymns?: Hymn[];
    choirLyrics?: ChoirLyrics[];
  } = {},
): ParsedImport<K> {
  let result: ParsedImport<ImportKind>;
  switch (kind) {
    case 'notes':
      result = parseNotesImport(content);
      break;
    case 'prayers':
      result = parsePrayersImport(content);
      break;
    case 'announcements':
      result = parseAnnouncementsImport(content);
      break;
    case 'hymns':
      result = parseHymnsImport(content);
      break;
    case 'choir':
      result = parseChoirImport(content);
      break;
    default:
      throw new Error(`Import is not supported for ${String(kind)}.`);
  }
  const existingTitles = new Map<string, string>();
  const addTitles = (items: { title?: string; heading?: string }[] | undefined) => {
    for (const item of items ?? []) {
      const key = (item.title ?? item.heading ?? '').trim().toLowerCase();
      if (key) existingTitles.set(key, item.title ?? item.heading ?? '');
    }
  };
  if (kind === 'notes') addTitles(existing.notes);
  if (kind === 'prayers') addTitles(existing.prayers);
  if (kind === 'announcements') addTitles(existing.announcements);
  if (kind === 'hymns') addTitles(existing.hymns);
  if (kind === 'choir') addTitles(existing.choirLyrics);
  const conflicts: string[] = [];
  for (const draft of result.drafts) {
    const title = ('title' in draft ? draft.title : draft.heading).trim();
    const existingTitle = existingTitles.get(title.toLowerCase());
    if (existingTitle && !conflicts.includes(existingTitle)) conflicts.push(existingTitle);
  }
  return { ...result, conflicts } as ParsedImport<K>;
}

/* ------------------------------ Draft builders ---------------------------- */

/** Convert an accepted import draft into a new record (fresh IDs; existing records untouched). */
export function buildImportedRecord(kind: 'notes', draft: NotesImportDraft): Partial<Note>;
export function buildImportedRecord(kind: 'prayers', draft: PrayerImportDraft): Partial<Prayer>;
export function buildImportedRecord(
  kind: 'announcements',
  draft: AnnouncementImportDraft,
): Partial<Announcement>;
export function buildImportedRecord(kind: 'hymns', draft: HymnImportDraft): Partial<Hymn>;
export function buildImportedRecord(kind: 'choir', draft: ChoirImportDraft): Partial<ChoirLyrics>;
export function buildImportedRecord(
  kind: ImportKind,
  draft: ImportDraftMap[ImportKind],
): Partial<Note | Prayer | Announcement | Hymn | ChoirLyrics> {
  switch (kind) {
    case 'notes': {
      const d = draft as NotesImportDraft;
      return {
        heading: d.heading.trim() || 'Untitled Note',
        text: d.text.trim(),
        references: d.references.length > 0 ? [...d.references] : undefined,
      };
    }
    case 'prayers': {
      const d = draft as PrayerImportDraft;
      const parts = d.parts.map((part) => part.trim()).filter(Boolean);
      return {
        title: d.title.trim() || 'Prayer Point',
        text: parts.length > 0 ? parts.join('\n\n') : d.text.trim(),
        parts: parts.length > 1 ? parts : undefined,
        reference: d.reference.trim(),
        scriptureText: d.scriptureText.trim(),
      };
    }
    case 'announcements': {
      const d = draft as AnnouncementImportDraft;
      const parts = d.parts.map((part) => part.trim()).filter(Boolean);
      return {
        title: d.title.trim() || 'Untitled Announcement',
        description: parts.length > 0 ? parts.join('\n') : d.description.trim(),
        label: d.label.trim() || 'Announcement',
        parts: parts.length > 1 ? parts : undefined,
        items: d.items.length > 0 ? d.items : undefined,
        scrollText: d.scrollText.trim() || undefined,
        date: '',
        expiryDate: '',
        urgent: d.urgent,
      };
    }
    case 'hymns': {
      const d = draft as HymnImportDraft;
      const sections = d.sections
        .map((section) => ({
          id: newId('sec'),
          label: section.label.trim() || 'Verse',
          text: section.text.trim(),
        }))
        .filter((section) => section.text);
      return {
        title: d.title.trim() || 'Untitled Hymn',
        author: d.author.trim(),
        composer: '',
        verses: sections
          .filter((section) => !/^(refrain|chorus)/i.test(section.label))
          .map((section) => section.text),
        refrain: d.refrain.trim(),
        sections,
        tags: [],
        collection: 'Imported',
      };
    }
    case 'choir': {
      const d = draft as ChoirImportDraft;
      return {
        title: d.title.trim() || 'Untitled Lyrics',
        lines: d.lines.map((line) => line.trim()).filter(Boolean),
      };
    }
    default:
      throw new Error('Unsupported import type.');
  }
}

/** Validate an edited import draft before saving. */
export function validateImportDraft<K extends ImportKind>(
  kind: K,
  draft: ImportDraftMap[K],
): string | null {
  if (kind === 'notes') {
    const d = draft as NotesImportDraft;
    if (!d.heading.trim() && !d.text.trim() && d.references.length === 0) {
      return 'A note needs a heading, text or scriptural reference.';
    }
  }
  if (kind === 'prayers') {
    const d = draft as PrayerImportDraft;
    if (!d.title.trim() && !d.text.trim() && d.parts.every((part) => !part.trim())) {
      return 'A prayer needs a title or prayer text.';
    }
  }
  if (kind === 'announcements') {
    const d = draft as AnnouncementImportDraft;
    if (!d.title.trim() && !d.description.trim() && d.parts.every((part) => !part.trim())) {
      return 'An announcement needs a title or text.';
    }
  }
  if (kind === 'hymns') {
    const d = draft as HymnImportDraft;
    if (!d.title.trim()) return 'A hymn needs a title.';
    if (d.sections.every((section) => !section.text.trim()))
      return 'A hymn needs at least one lyric section.';
  }
  if (kind === 'choir') {
    const d = draft as ChoirImportDraft;
    if (!d.title.trim()) return 'Choir lyrics need a title.';
    if (d.lines.every((line) => !line.trim())) return 'Add at least one lyric line.';
  }
  return null;
}

/** Human-readable description of the structured content preserved by an import. */
export function describeImportDraft(kind: ImportKind, draft: ImportDraftMap[ImportKind]): string {
  if (kind === 'notes') {
    const d = draft as NotesImportDraft;
    return `${d.references.length} reference${d.references.length === 1 ? '' : 's'}`;
  }
  if (kind === 'prayers') {
    const d = draft as PrayerImportDraft;
    return `${Math.max(d.parts.filter((p) => p.trim()).length, 1)} part${d.parts.length === 1 ? '' : 's'}`;
  }
  if (kind === 'announcements') {
    const d = draft as AnnouncementImportDraft;
    const count = Math.max(d.parts.filter((p) => p.trim()).length, 1);
    return `${count} slide${count === 1 ? '' : 's'}${d.urgent ? ' · Urgent' : ''}`;
  }
  if (kind === 'hymns') {
    const d = draft as HymnImportDraft;
    return `${d.sections.length} section${d.sections.length === 1 ? '' : 's'}`;
  }
  const d = draft as ChoirImportDraft;
  return `${d.lines.filter((line) => line.trim()).length} line${d.lines.length === 1 ? '' : 's'}`;
}

/** Ensure generated titles never collide silently; imports always create new records. */
export function describeExistingRecords(
  kind: ImportKind,
  existing: {
    notes?: Note[];
    prayers?: Prayer[];
    announcements?: Announcement[];
    hymns?: Hymn[];
    choirLyrics?: ChoirLyrics[];
  },
): Map<string, string> {
  const map = new Map<string, string>();
  const add = (title: string | undefined) => {
    if (!title) return;
    map.set(title.trim().toLowerCase(), title);
  };
  if (kind === 'notes') existing.notes?.forEach((n) => add(n.heading));
  if (kind === 'prayers') existing.prayers?.forEach((p) => add(p.title));
  if (kind === 'announcements') existing.announcements?.forEach((a) => add(a.title));
  if (kind === 'hymns') existing.hymns?.forEach((h) => add(h.title));
  if (kind === 'choir') existing.choirLyrics?.forEach((c) => add(c.title));
  return map;
}

/** True when a reference looks like a valid Bible book name (for import preview hints). */
export function isKnownBibleBook(name: string): boolean {
  return Object.values(BOOKS_BY_ID).some((book) => book.name.toLowerCase() === name.toLowerCase());
}
