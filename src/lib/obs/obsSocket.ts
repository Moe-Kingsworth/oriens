import OBSWebSocket from 'obs-websocket-js';
import type { ObsSocketLike } from './controller';

/** Adapter wrapping obs-websocket-js (v5 protocol) behind ObsSocketLike. */
export function createObsSocket(): ObsSocketLike {
  const obs = new OBSWebSocket();
  return {
    connect: (url, password) => obs.connect(url, password || undefined, { rpcVersion: 5 }),
    disconnect: () => obs.disconnect(),
    call: (requestType, requestData) =>
      obs.call(requestType as never, requestData as never) as Promise<unknown>,
    on: (event, listener) => {
      obs.on(event as never, listener as never);
    },
  };
}
