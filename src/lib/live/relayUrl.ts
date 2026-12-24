export interface RelayEndpoint {
  /** The trimmed URL entered by the operator. */
  input: string;
  /** Full WebSocket URL, e.g. ws://127.0.0.1:4173/live */
  wsUrl: string;
  /** HTTP base URL used for the media cache, e.g. http://127.0.0.1:4173 */
  httpBase: string;
  /** Optional path prefix before /live (e.g. "/oriens"). */
  pathname?: string;
}

/**
 * Normalise an operator-supplied live relay address.
 *
 * Accepts ws://, wss://, http://, https:// or a bare host:port. A trailing
 * "/live" is optional. Returns null for empty or unsupported input.
 */
export function normalizeRelayUrl(input: string | null | undefined): RelayEndpoint | null {
  if (!input) return null;
  let raw = input.trim();
  if (!raw) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `ws://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  let protocol = parsed.protocol.toLowerCase();
  if (protocol === 'http:') protocol = 'ws:';
  if (protocol === 'https:') protocol = 'wss:';
  if (protocol !== 'ws:' && protocol !== 'wss:') return null;
  if (!parsed.hostname) return null;
  let pathname = parsed.pathname.replace(/\/+$/, '');
  if (/\/live$/i.test(pathname)) pathname = pathname.slice(0, -5);
  const httpProtocol = protocol === 'wss:' ? 'https:' : 'http:';
  return {
    input: input.trim(),
    wsUrl: `${protocol}//${parsed.host}${pathname}/live`,
    httpBase: `${httpProtocol}//${parsed.host}${pathname}`,
    pathname: pathname || '',
  };
}

export function isValidRelayUrl(input: string | null | undefined): boolean {
  if (!input || !input.trim()) return true;
  return normalizeRelayUrl(input) !== null;
}

export function relayMediaUrl(endpoint: RelayEndpoint, id: string): string {
  return `${endpoint.httpBase}/live/media/${encodeURIComponent(id)}`;
}
