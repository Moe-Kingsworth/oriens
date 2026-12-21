/**
 * Split long text into slide-sized chunks while preserving line breaks and
 * preferring natural boundaries: blank lines, new lines, sentences, words.
 */
export function chunkText(text: string, maxChars = 420): string[] {
  const trimmed = text.replace(/\r\n/g, '\n').trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const chunks: string[] = [];
  let current = '';

  const flush = () => {
    const value = current.trim();
    if (value) chunks.push(value);
    current = '';
  };

  const pushPiece = (piece: string) => {
    const p = piece.trim();
    if (!p) return;
    if (!current) {
      current = p;
      return;
    }
    const candidate = `${current}\n${p}`;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      flush();
      current = p;
    }
  };

  const paragraphs = trimmed.split(/\n\s*\n/);
  for (const paragraph of paragraphs) {
    const p = paragraph.trim();
    if (!p) continue;
    if (p.length <= maxChars) {
      pushPiece(p);
      continue;
    }
    // Paragraph too long: split on single lines first (preserves poetry/lyrics).
    const lines = p.split('\n');
    if (lines.length > 1) {
      for (const line of lines) {
        if (line.trim().length <= maxChars) {
          pushPiece(line);
        } else {
          flush();
          for (const sentenceChunk of splitLongLine(line.trim(), maxChars)) {
            chunks.push(sentenceChunk);
          }
        }
      }
      continue;
    }
    // Single long line: split into sentences/words.
    flush();
    for (const piece of splitLongLine(p, maxChars)) {
      if (!current) current = piece;
      else if (`${current} ${piece}`.length <= maxChars) current = `${current} ${piece}`;
      else {
        flush();
        current = piece;
      }
    }
    flush();
  }
  flush();
  return chunks.length > 0 ? chunks : [trimmed];
}

/** Hard-wrap a single long line, preferring sentence and word boundaries. */
export function splitLongLine(line: string, maxChars: number): string[] {
  if (line.length <= maxChars) return [line];
  // Split into sentences keeping punctuation.
  const sentences = line.match(/[^.!?]+[.!?]+["'”’)\]]*\s*|[^.!?]+$/g) ?? [line];
  const pieces: string[] = [];
  let current = '';
  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if (sentence.length > maxChars) {
      if (current) {
        pieces.push(current.trim());
        current = '';
      }
      // Wrap at words.
      const words = sentence.split(/\s+/);
      let lineBuf = '';
      for (const word of words) {
        if (word.length > maxChars) {
          if (lineBuf) {
            pieces.push(lineBuf.trim());
            lineBuf = '';
          }
          // Very long token: hard split.
          for (let i = 0; i < word.length; i += maxChars) {
            pieces.push(word.slice(i, i + maxChars));
          }
          continue;
        }
        if (!lineBuf) lineBuf = word;
        else if (`${lineBuf} ${word}`.length <= maxChars) lineBuf = `${lineBuf} ${word}`;
        else {
          pieces.push(lineBuf);
          lineBuf = word;
        }
      }
      if (lineBuf) pieces.push(lineBuf);
      continue;
    }
    if (!current) current = sentence;
    else if (`${current} ${sentence}`.length <= maxChars) current = `${current} ${sentence}`;
    else {
      pieces.push(current.trim());
      current = sentence;
    }
  }
  if (current.trim()) pieces.push(current.trim());
  return pieces.length > 0 ? pieces : [line];
}

/** Split text into line groups that each fit within maxChars / maxLines. */
export function chunkLines(text: string, maxChars: number, maxLines: number): string[] {
  const trimmed = text.replace(/\r\n/g, '\n').trim();
  if (!trimmed) return [];
  const lines = trimmed.split('\n').map((l) => l.trimEnd());
  const fits = (ls: string[]) =>
    ls.length <= maxLines &&
    ls.join('\n').length <= maxChars &&
    ls.every((l) => l.length <= maxChars);
  if (fits(lines)) return [trimmed];

  const chunks: string[] = [];
  let group: string[] = [];
  const flush = () => {
    if (group.length > 0) {
      chunks.push(group.join('\n').trim());
      group = [];
    }
  };
  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!trimmedLine) {
      // blank line: keep stanza separation if it fits
      if (group.length > 0 && group[group.length - 1] !== '') group.push('');
      continue;
    }
    if (trimmedLine.length > maxChars) {
      flush();
      for (const part of splitLongLine(trimmedLine, maxChars)) chunks.push(part);
      continue;
    }
    if (fits([...group.filter((g) => g !== ''), trimmedLine]) && group.length < maxLines * 2) {
      group.push(trimmedLine);
    } else {
      flush();
      group.push(trimmedLine);
    }
  }
  flush();
  return chunks.length > 0 ? chunks : [trimmed];
}
