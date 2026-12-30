import type { IncomingMessage, ServerResponse } from 'http';

export const DEFAULT_ALLOWED_ORIGINS: string[];

export function isLoopbackAddress(address: string | null | undefined): boolean;

export function isAllowedRelayConnection(input: {
  origin?: string | null;
  remoteAddress?: string | null;
  allowedOrigins: Set<string>;
}): boolean;

export interface LiveRelay {
  mediaMiddleware: (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
  mediaCount: () => number;
  allowedOrigins: () => string[];
  close: () => void;
}

export function attachLiveRelay(
  httpServer: import('node:events').EventEmitter,
  options?: {
    maxMediaBytes?: number;
    maxFileBytes?: number;
    allowedOrigins?: string[] | string;
  },
): LiveRelay;
