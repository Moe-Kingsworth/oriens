import type { IncomingMessage, ServerResponse } from 'http';

export interface LiveRelay {
  mediaMiddleware: (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
  mediaCount: () => number;
  close: () => void;
}

export function attachLiveRelay(
  httpServer: import('node:events').EventEmitter,
  options?: { maxMediaBytes?: number; maxFileBytes?: number },
): LiveRelay;
