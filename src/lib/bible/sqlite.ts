/**
 * Pure-JS reader for the small subset of the SQLite file format needed to
 * import Bible databases (e.g. OpenLP). It reads the header, table b-trees and
 * record encoding; it is a reader, not a general database engine.
 */
interface SqliteContext {
  view: DataView;
  bytes: Uint8Array;
  pageSize: number;
  usableSize: number;
  encoding: number;
  pageCount: number;
}

export interface SqliteTable {
  name: string;
  columns: string[];
  rows: Record<string, unknown>[];
}

function readUint16(view: DataView, at: number): number {
  return (view.getUint8(at) << 8) | view.getUint8(at + 1);
}

function readUint32(view: DataView, at: number): number {
  return (
    ((view.getUint8(at) << 24) |
      (view.getUint8(at + 1) << 16) |
      (view.getUint8(at + 2) << 8) |
      view.getUint8(at + 3)) >>>
    0
  );
}

function readVarint(view: DataView, at: number): { value: number; bytes: number } {
  let value = 0;
  for (let i = 0; i < 9; i += 1) {
    const byte = view.getUint8(at + i);
    if (i === 8) return { value: value * 256 + byte, bytes: 9 };
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) return { value, bytes: i + 1 };
  }
  return { value, bytes: 9 };
}

function decodeText(bytes: Uint8Array, encoding: number): string {
  if (encoding === 2) return new TextDecoder('utf-16le').decode(bytes);
  if (encoding === 3) return new TextDecoder('utf-16be').decode(bytes);
  return new TextDecoder('utf-8').decode(bytes);
}

function openDatabase(bytes: Uint8Array): SqliteContext {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = new TextDecoder('latin1').decode(bytes.subarray(0, 16));
  if (magic !== 'SQLite format 3\u0000') throw new Error('not a SQLite database');
  const rawPageSize = readUint16(view, 16);
  const pageSize = rawPageSize === 1 ? 65536 : rawPageSize;
  if (!pageSize || pageSize < 512 || (pageSize & (pageSize - 1)) !== 0) {
    throw new Error(`unusable page size ${rawPageSize}`);
  }
  const reserved = view.getUint8(20);
  const encoding = readUint32(view, 56) || 1;
  return {
    view,
    bytes,
    pageSize,
    usableSize: pageSize - reserved,
    encoding,
    pageCount: Math.floor(bytes.byteLength / pageSize),
  };
}

function readRecord(bytes: Uint8Array, encoding: number): unknown[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = readVarint(view, 0);
  const headerEnd = headerSize.value;
  const types: number[] = [];
  let at = headerSize.bytes;
  while (at < headerEnd && at < bytes.length) {
    const type = readVarint(view, at);
    types.push(type.value);
    at += type.bytes;
  }
  const values: unknown[] = [];
  let body = headerEnd;
  for (const type of types) {
    if (type === 0) {
      values.push(null);
    } else if (type >= 1 && type <= 6) {
      const size = [0, 1, 2, 3, 4, 6, 8][type];
      let value = 0;
      for (let i = 0; i < size; i += 1) value = value * 256 + view.getUint8(body + i);
      const limit = 2 ** (size * 8);
      if (value >= limit / 2) value -= limit;
      values.push(value);
      body += size;
    } else if (type === 7) {
      values.push(view.getFloat64(body));
      body += 8;
    } else if (type === 8) {
      values.push(0);
    } else if (type === 9) {
      values.push(1);
    } else if (type >= 12) {
      const size = type % 2 === 0 ? (type - 12) / 2 : (type - 13) / 2;
      const slice = bytes.subarray(body, body + size);
      values.push(type % 2 === 0 ? slice.slice() : decodeText(slice, encoding));
      body += size;
    } else {
      values.push(null);
    }
  }
  return values;
}

function maxLocalFor(ctx: SqliteContext, leafTable: boolean): number {
  return leafTable ? ctx.usableSize - 35 : Math.floor(((ctx.usableSize - 12) * 64) / 255) - 23;
}

function readPayload(
  ctx: SqliteContext,
  start: number,
  size: number,
  maxLocal: number,
): Uint8Array {
  const { view, usableSize, pageSize } = ctx;
  if (size <= maxLocal) {
    return new Uint8Array(ctx.bytes.buffer, ctx.bytes.byteOffset + start, size).slice();
  }
  const minLocal = Math.floor(((usableSize - 12) * 32) / 255) - 23;
  let local = minLocal + ((size - minLocal) % (usableSize - 4));
  if (local > maxLocal) local = minLocal;
  const out = new Uint8Array(size);
  out.set(new Uint8Array(ctx.bytes.buffer, ctx.bytes.byteOffset + start, local), 0);
  let written = local;
  let page = readUint32(view, start + local);
  let guard = 0;
  while (page > 0 && written < size && guard < 100000) {
    guard += 1;
    const pageStart = (page - 1) * pageSize;
    const take = Math.min(usableSize - 4, size - written);
    out.set(new Uint8Array(ctx.bytes.buffer, ctx.bytes.byteOffset + pageStart + 4, take), written);
    written += take;
    page = readUint32(view, pageStart);
  }
  return out;
}

function walkTable(
  ctx: SqliteContext,
  pageNumber: number,
  out: { rowid: number | null; payload: Uint8Array }[],
  seen: Set<number>,
): void {
  if (!pageNumber || pageNumber > ctx.pageCount || seen.has(pageNumber)) return;
  seen.add(pageNumber);
  const { view, pageSize } = ctx;
  const pageStart = (pageNumber - 1) * pageSize;
  const headerAt = pageNumber === 1 ? 100 : pageStart;
  const type = view.getUint8(headerAt);
  const cells = readUint16(view, headerAt + 3);
  if (type === 0x0d || type === 0x0a) {
    const pointerBase = headerAt + 8;
    const maxLocal = maxLocalFor(ctx, type === 0x0d);
    for (let i = 0; i < cells; i += 1) {
      const cellAt = pageStart + readUint16(view, pointerBase + i * 2);
      const payloadLength = readVarint(view, cellAt);
      let at = cellAt + payloadLength.bytes;
      let rowid: number | null = null;
      if (type === 0x0d) {
        const rowidValue = readVarint(view, at);
        rowid = rowidValue.value;
        at += rowidValue.bytes;
      }
      const payload = readPayload(ctx, at, payloadLength.value, maxLocal);
      out.push({ rowid, payload });
    }
    return;
  }
  if (type === 0x05 || type === 0x02) {
    const pointerBase = headerAt + 12;
    const children: number[] = [];
    for (let i = 0; i < cells; i += 1) {
      const cellAt = pageStart + readUint16(view, pointerBase + i * 2);
      children.push(readUint32(view, cellAt));
    }
    children.push(readUint32(view, headerAt + 8));
    for (const child of children) walkTable(ctx, child, out, seen);
  }
}

function tableShapeFromSql(sql: string): {
  columns: string[];
  integerPrimaryKey: string | null;
} {
  const text = String(sql || '');
  const open = text.indexOf('(');
  const close = text.lastIndexOf(')');
  if (open < 0 || close <= open) return { columns: [], integerPrimaryKey: null };
  const body = text.slice(open + 1, close);
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  let quoted: string | null = null;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quoted) {
      current += ch;
      if (ch === quoted) quoted = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quoted = ch;
      current += ch;
      continue;
    }
    if (ch === '[') {
      quoted = ']';
      current += ch;
      continue;
    }
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);

  const reserved = new Set(['constraint', 'primary', 'unique', 'check', 'foreign']);
  const columns: string[] = [];
  const declaredTypes = new Map<string, string>();
  let integerPrimaryKey: string | null = null;
  let tablePrimaryKey: string | null = null;

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const first = trimmed.match(/^("([^"]*)"|'([^']*)'|`([^`]*)`|\[([^\]]*)\]|(\S+))/);
    if (!first) continue;
    const name =
      first[2] !== undefined
        ? first[2]
        : first[3] !== undefined
          ? first[3]
          : first[4] !== undefined
            ? first[4]
            : first[5] !== undefined
              ? first[5]
              : first[6];
    if (!name) continue;
    const lower = name.toLowerCase();
    if (lower === 'primary') {
      const inside = trimmed.match(/\(([^)]*)\)/);
      if (inside) {
        const named = inside[1]
          .split(',')
          .map((entry) => entry.trim().replace(/^["'`[]|["'`\]]$/g, ''));
        if (named.length === 1) tablePrimaryKey = named[0];
      }
      continue;
    }
    if (reserved.has(lower)) continue;
    columns.push(name);
    const rest = trimmed.slice(first[0].length);
    const type = rest.trim().split(/\s+/)[0] || '';
    declaredTypes.set(name, type.toUpperCase());
    if (/^\s+INTEGER\s+PRIMARY\s+KEY\b/i.test(rest)) integerPrimaryKey = name;
  }
  if (!integerPrimaryKey && tablePrimaryKey && declaredTypes.get(tablePrimaryKey) === 'INTEGER') {
    integerPrimaryKey = tablePrimaryKey;
  }
  return { columns, integerPrimaryKey };
}

/** Read every table in a SQLite file into plain rows. */
export function readSqliteTables(bytes: Uint8Array): SqliteTable[] {
  const ctx = openDatabase(bytes);
  const masterCells: { rowid: number | null; payload: Uint8Array }[] = [];
  walkTable(ctx, 1, masterCells, new Set());
  const masterRows = masterCells.map((cell) => {
    const values = readRecord(cell.payload, ctx.encoding);
    return {
      type: values[0],
      name: String(values[1] ?? ''),
      rootpage: Number(values[3]),
      sql: String(values[4] ?? ''),
    };
  });
  const tables: SqliteTable[] = [];
  for (const entry of masterRows) {
    if (String(entry.type) !== 'table') continue;
    if (!entry.name || entry.name.toLowerCase().startsWith('sqlite_')) continue;
    if (!Number.isFinite(entry.rootpage) || entry.rootpage < 1) continue;
    const shape = tableShapeFromSql(entry.sql);
    const cells: { rowid: number | null; payload: Uint8Array }[] = [];
    try {
      walkTable(ctx, entry.rootpage, cells, new Set());
    } catch {
      continue;
    }
    const rows = cells.map((cell) => {
      const values = readRecord(cell.payload, ctx.encoding);
      const row: Record<string, unknown> = {};
      shape.columns.forEach((column, index) => {
        row[column] = values[index];
      });
      if (cell.rowid != null) row.rowid = cell.rowid;
      if (shape.integerPrimaryKey && row[shape.integerPrimaryKey] == null && cell.rowid != null) {
        row[shape.integerPrimaryKey] = cell.rowid;
      }
      return row;
    });
    tables.push({ name: entry.name, columns: shape.columns, rows });
  }
  return tables;
}

/** True when the bytes start with the SQLite file header. */
export function isSqliteBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 16) return false;
  const magic = new TextDecoder('latin1').decode(bytes.subarray(0, 16));
  return magic === 'SQLite format 3\u0000';
}
