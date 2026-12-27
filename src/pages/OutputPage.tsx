import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LiveState } from '../types';
import { getLiveSync, parseChannel, type SyncChannel } from '../lib/live/sync';
import { getRouteQuery } from '../lib/router';
import { PresentationStage } from '../components/presentation/PresentationStage';

/**
 * Audience-facing output. This page is a pure renderer of LiveState: it has
 * no operator controls and can be opened as a normal browser window/tab or as
 * an OBS Studio Browser Source (custom size = display resolution).
 *
 * The same document renders either channel:
 *  - default (`#/output`) — the Live broadcast output.
 *  - preview (`#/output?view=preview`, optionally `&channel=preview:2`) — the
 *    independent ORIENS Preview channel(s), used by the OBS Preview Browser
 *    Source(s) so the operator can check the actual OBS Preview before OBS
 *    Studio takes it to Program. Each Preview slot has its own channel so a
 *    source promoted to Program by OBS Studio never receives Preview updates
 *    meant for a different presentation.
 *
 * On static deployments (e.g. Vercel) the output can be given a relay URL via
 * the hash query, e.g. #/output?relay=ws://127.0.0.1:4173, so it syncs through
 * an existing local relay server.
 *
 * Keys: F toggles fullscreen; double-click toggles fullscreen.
 */
export function OutputPage() {
  const [relayParam] = useState<string | null>(() => {
    const raw = getRouteQuery().get('relay');
    return raw && raw.trim() ? raw.trim() : null;
  });
  const [channel] = useState<SyncChannel>(() => {
    const query = getRouteQuery();
    const explicit = query.get('channel');
    if (explicit && /^(live|preview(?::\d+)?)$/.test(explicit)) return parseChannel(explicit);
    return query.get('view') === 'preview' ? 'preview' : 'live';
  });
  const client = useMemo(() => getLiveSync('output', relayParam, channel), [relayParam, channel]);
  const [state, setState] = useState<LiveState | null>(() => client.getCachedState());
  // OBS Browser Sources identify themselves in the user agent; never draw the
  // fullscreen hint over the audience feed inside OBS.
  const isObsBrowser = typeof navigator !== 'undefined' && /OBS\//i.test(navigator.userAgent ?? '');
  const [showHint, setShowHint] = useState(!isObsBrowser);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* fullscreen may be blocked by browser policy */
    }
  }, []);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = channel === 'live' ? 'ORIENS Output' : 'ORIENS Preview';
    const unsubscribe = client.subscribe((next) => setState(next));
    client.requestState();
    // Fallback polling of the stored snapshot in case BroadcastChannel is unavailable.
    const poll = window.setInterval(() => {
      const cached = client.getCachedState();
      if (cached)
        setState((current) => (current && current.revision >= cached.revision ? current : cached));
    }, 1500);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'f' || event.key === 'F') void toggleFullscreen();
    };
    const onMessage = (event: MessageEvent) => {
      if (
        event.data &&
        (event.data.type === 'oriens:request-output-state' ||
          event.data.type === 'shiloh:request-output-state')
      )
        client.requestState();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('message', onMessage);
    const hintTimer = isObsBrowser ? null : window.setTimeout(() => setShowHint(false), 3500);
    return () => {
      unsubscribe();
      window.clearInterval(poll);
      if (hintTimer !== null) window.clearTimeout(hintTimer);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('message', onMessage);
      document.title = previousTitle;
    };
  }, [client, channel, toggleFullscreen, isObsBrowser]);

  if (!state) {
    // No content: the audience output stays fully transparent so an OBS
    // Browser Source composites cleanly over cameras and other scenes.
    return (
      <div className="output-root" data-mode="hidden" data-channel={channel} aria-hidden="true" />
    );
  }

  return (
    <div
      className="output-root"
      data-mode={state.mode}
      data-channel={channel}
      data-presentation={state.presentationMode ?? 'fullscreen'}
      onDoubleClick={() => void toggleFullscreen()}
    >
      <PresentationStage state={state} variant="output" />
      {showHint && <div className="output-hint">Double-click or press F for full screen</div>}
    </div>
  );
}
