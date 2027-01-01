import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LiveState } from '../types';
import { getLiveSync } from '../lib/live/sync';
import { getRouteQuery } from '../lib/router';
import { PresentationStage } from '../components/presentation/PresentationStage';
import {
  loadPersistedAudienceOutput,
  loadPersistedAudienceOutputSync,
} from '../lib/live/outputState';

/**
 * Audience-facing output (single persistent audience output).
 *
 * This page is a pure renderer for the audience output and has no operator
 * controls. It can be opened as a normal browser window/tab or as the single
 * OBS Studio Browser Source (custom size = display resolution).
 *
 * Stable URL: #/output (optionally with ?relay=ws://127.0.0.1:4173 on static
 * hosting such as Vercel). There is no preview view, channel parameter or
 * per-slot URL: the internal control-panel preview never appears here unless
 * published with Project or an automatic update while projection mode is
 * active.
 *
 * Conflict-free reconnection/reload:
 *  - Loads the latest persisted audience output immediately from IndexedDB /
 *    localStorage mirror.
 *  - Announces DISPLAY_HELLO so the control panel / relay replays STATE_SYNC.
 *  - Rejects duplicate and stale envelopes by session/sequence/timestamp so a
 *    delayed or replayed message can never overwrite newer content.
 *  - Sends DELIVERY_ACK for the applied output message (session + message id).
 *
 * Keys: F toggles fullscreen; double-click toggles fullscreen.
 */
export function OutputPage() {
  const [relayParam] = useState<string | null>(() => {
    const raw = getRouteQuery().get('relay');
    const trimmed = raw ? raw.trim() : '';
    return trimmed || null;
  });
  const client = useMemo(() => getLiveSync('output', relayParam), [relayParam]);
  const [state, setState] = useState<LiveState | null>(() => {
    const persisted = loadPersistedAudienceOutputSync();
    return persisted?.cleared ? null : (persisted?.state ?? client.getCachedState());
  });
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
    document.title = 'ORIENS Output';
    // The audience output page is a transparent OBS browser source: keep the
    // document itself transparent so hidden / lower-third / choir liner output
    // composites over cameras and scenes instead of showing the operator theme.
    const previousHtmlBg = document.documentElement.style.background;
    const previousBodyBg = document.body.style.background;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    const unsubscribe = client.subscribe((next) => setState(next));
    const unsubscribeOutput = client.onOutput((next) => setState(next));
    client.requestState();
    // Apply any latest persisted IndexedDB state before the first relay reply.
    void loadPersistedAudienceOutput().then((persisted) => {
      if (!persisted) return;
      if (!persisted.state && persisted.cleared) {
        setState((current) => current);
        return;
      }
      if (!persisted.state) return;
      // Only adopt persisted state when nothing newer has been applied from
      // the relay/broadcast by the time IndexedDB resolves. The envelope's
      // sequence/session consistency is preserved by the sync client; here we
      // simply avoid replacing a newer in-memory state with an older record.
      const latest = client.getCachedState();
      if (!latest) setState(persisted.state);
    });
    // Fallback polling of IndexedDB/local storage in case BroadcastChannel and
    // the relay are temporarily unavailable.
    const poll = window.setInterval(() => {
      const cached = client.getCachedState();
      if (cached) setState((current) => current ?? cached);
    }, 2000);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'f' || event.key === 'F') void toggleFullscreen();
    };
    const onMessage = (event: MessageEvent) => {
      if (
        event.data &&
        (event.data.type === 'oriens:request-output-state' ||
          event.data.type === 'shiloh:request-output-state')
      ) {
        client.requestState();
      }
    };
    // Same-tab same-page storage events are not fired; listen to the legacy
    // custom event used by older windows to request the latest output state.
    window.addEventListener('keydown', onKey);
    window.addEventListener('message', onMessage);
    const hintTimer = isObsBrowser ? null : window.setTimeout(() => setShowHint(false), 3500);
    return () => {
      unsubscribe();
      unsubscribeOutput();
      window.clearInterval(poll);
      if (hintTimer !== null) window.clearTimeout(hintTimer);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('message', onMessage);
      document.title = previousTitle;
      document.documentElement.style.background = previousHtmlBg;
      document.body.style.background = previousBodyBg;
    };
  }, [client, toggleFullscreen, isObsBrowser]);

  if (!state) {
    // No content: the audience output stays fully transparent so an OBS
    // Browser Source composites cleanly over cameras and other scenes.
    return (
      <div className="output-root" data-mode="hidden" data-output="audience" aria-hidden="true" />
    );
  }

  return (
    <div
      className="output-root"
      data-mode={state.mode}
      data-output="audience"
      data-presentation={state.presentationMode ?? 'fullscreen'}
      data-feature={state.slide?.feature ?? state.slide?.source?.kind ?? undefined}
      onDoubleClick={() => void toggleFullscreen()}
    >
      <PresentationStage state={state} variant="output" />
      {showHint && <div className="output-hint">Double-click or press F for full screen</div>}
    </div>
  );
}
