import type { LiveState } from '../../types';

/**
 * ORIENS audience-output protocol.
 *
 * There is one persistent audience output channel. The control panel publishes
 * ordinary content to it without any OBS WebSocket involvement. Every message
 * carries the control session identity, a monotonic sequence number and a
 * timestamp so duplicate or stale replays can never overwrite newer content.
 *
 * Collaborative operations:
 *  - PREVIEW_UPDATE / PREVIEW_CLEAR : internal control-panel preview only.
 *  - PROJECT / UPDATE / CLEAR       : publish/update/clear the audience output.
 *  - DISPLAY_HELLO                  : audience display announces itself; triggers
 *                                     state recovery (STATE_SYNC).
 *  - STATE_SYNC                     : replays the latest valid audience state
 *                                     while preserving the original envelope
 *                                     identity for ordering.
 *  - DELIVERY_ACK                   : audience display confirms receipt of a
 *                                     specific output message and session.
 */
export type SyncOperation =
  | 'PREVIEW_UPDATE'
  | 'PREVIEW_CLEAR'
  | 'PROJECT'
  | 'UPDATE'
  | 'CLEAR'
  | 'DISPLAY_HELLO'
  | 'STATE_SYNC'
  | 'DELIVERY_ACK';

export type SyncRoleTag = 'operator' | 'output' | 'relay';

export interface SyncEnvelope {
  op: SyncOperation;
  session: string;
  seq: number;
  ts: number;
  messageId?: string;
  /** Output content; null is valid for CLEAR and cleared STATE_SYNC. */
  state?: LiveState | null;
  /** For DELIVERY_ACK: the message id being acknowledged (same as messageId). */
  replyTo?: string;
  displayId?: string;
  role?: SyncRoleTag;
}

export const ALL_OPERATIONS: readonly SyncOperation[] = [
  'PREVIEW_UPDATE',
  'PREVIEW_CLEAR',
  'PROJECT',
  'UPDATE',
  'CLEAR',
  'DISPLAY_HELLO',
  'STATE_SYNC',
  'DELIVERY_ACK',
];

export const OUTPUT_PUBLISH_OPERATIONS: readonly SyncOperation[] = ['PROJECT', 'UPDATE', 'CLEAR'];
export const PREVIEW_OPERATIONS: readonly SyncOperation[] = ['PREVIEW_UPDATE', 'PREVIEW_CLEAR'];

export function isOutputPublishOperation(op: SyncOperation): boolean {
  return OUTPUT_PUBLISH_OPERATIONS.includes(op);
}

export function isPreviewOperation(op: SyncOperation): boolean {
  return PREVIEW_OPERATIONS.includes(op);
}

/** Operations an audience output display is allowed to apply. */
export function isDisplayStateOperation(op: SyncOperation): boolean {
  return op === 'PROJECT' || op === 'UPDATE' || op === 'CLEAR' || op === 'STATE_SYNC';
}

export function messageIdFor(session: string, seq: number): string {
  return `${session}:${seq}`;
}

/** Generate a unique control/display session identity for this page load. */
export function createSessionId(prefix: 'control' | 'display' = 'control'): string {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  let random = Math.random().toString(36).slice(2, 10);
  try {
    if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
      random = cryptoObj.randomUUID().replace(/-/g, '').slice(0, 12);
    }
  } catch {
    /* fall back to Math.random */
  }
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validate an untrusted wire frame; malformed frames are ignored safely. */
export function parseEnvelope(raw: unknown): SyncEnvelope | null {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isRecord(value)) return null;
  const op = value.op;
  if (typeof op !== 'string' || !(ALL_OPERATIONS as readonly string[]).includes(op)) return null;
  const session = value.session;
  const seq = value.seq;
  const ts = value.ts;
  if (typeof session !== 'string' || session.length === 0) return null;
  if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 0) return null;
  if (typeof ts !== 'number' || !Number.isFinite(ts)) return null;
  const envelope: SyncEnvelope = { op: op as SyncOperation, session, seq, ts };
  if (typeof value.messageId === 'string') envelope.messageId = value.messageId;
  if (typeof value.replyTo === 'string') envelope.replyTo = value.replyTo;
  if (typeof value.displayId === 'string') envelope.displayId = value.displayId;
  if (value.role === 'operator' || value.role === 'output' || value.role === 'relay') {
    envelope.role = value.role;
  }
  if (value.state === null) {
    envelope.state = null;
  } else if (isRecord(value.state)) {
    envelope.state = value.state as unknown as LiveState;
  }
  // Operation-specific validation.
  if (op === 'PROJECT' || op === 'UPDATE') {
    if (!envelope.state || !isRecord(envelope.state)) return null;
  }
  if (op === 'CLEAR') {
    // Envelope may omit state or set it to null; both mean clear explicitly.
    envelope.state = null;
  }
  if (op === 'STATE_SYNC') {
    if (envelope.state === undefined) envelope.state = null;
  }
  if (op === 'DELIVERY_ACK') {
    if (!envelope.replyTo && envelope.messageId) envelope.replyTo = envelope.messageId;
    if (!envelope.replyTo) return null;
    if (!envelope.messageId) envelope.messageId = envelope.replyTo;
  }
  if (!isOutputPublishOperation(op as SyncOperation) && op !== 'STATE_SYNC') {
    // Preview/hello/ack envelopes do not carry output state.
    if (op !== 'DELIVERY_ACK') delete envelope.state;
  }
  return envelope;
}

export interface EnvelopeOrder {
  session: string;
  seq: number;
  ts: number;
  messageId?: string | null;
}

export type EnvelopeDisposition = 'apply' | 'duplicate' | 'stale';

/**
 * Authoritative session-aware ordering rule for audience-state envelopes.
 *
 *  - Identical message id -> duplicate.
 *  - Same session: sequence must strictly increase and timestamps must not
 *    move backwards; equal sequence = duplicate, lower = stale.
 *  - Different session: sequence numbers are NOT comparable across sessions.
 *    A different session takes authority only when its timestamp is strictly
 *    newer than the accepted state; equal or older timestamps are stale. This
 *    prevents an old session from overwriting a newer accepted state and makes
 *    recovery deterministic after control-panel reload.
 */
export function classifyAudienceEnvelope(
  incoming: EnvelopeOrder,
  current: EnvelopeOrder | null | undefined,
): EnvelopeDisposition {
  if (!current) return 'apply';
  if (incoming.messageId && current.messageId && incoming.messageId === current.messageId) {
    return 'duplicate';
  }
  if (incoming.session === current.session) {
    if (incoming.seq < current.seq || incoming.ts < current.ts) return 'stale';
    if (incoming.seq === current.seq) return 'duplicate';
    return 'apply';
  }
  if (incoming.ts <= current.ts) return 'stale';
  return 'apply';
}

/** Build an envelope while retaining an existing message identity (STATE_SYNC). */
export function envelopeFromOrder(
  order: EnvelopeOrder,
  extra: Pick<SyncEnvelope, 'op' | 'state' | 'role'>,
): SyncEnvelope {
  return {
    op: extra.op,
    session: order.session,
    seq: order.seq,
    ts: order.ts,
    messageId: order.messageId ?? messageIdFor(order.session, order.seq),
    ...(extra.state !== undefined ? { state: extra.state } : {}),
    ...(extra.role ? { role: extra.role } : {}),
  };
}
