import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';
import './styles/stage.css';
import { App } from './App';
import { getCurrentPath } from './lib/router';
import { flushPersist, initApp, useAppStore } from './store/appStore';
import { initBibleStore } from './store/bibleStore';
import { initLive } from './store/liveStore';
import { initAudienceOutput } from './store/audienceOutputStore';
import { registerServiceWorker } from './lib/offline/swRegistration';

const container = document.getElementById('root');
if (!container) throw new Error('ORIENS root element was not found.');
const root = createRoot(container);

const isOutput = getCurrentPath().split('?')[0] === '/output';

// Offline support: register the app-shell/static asset service worker in
// production for both the control panel and the audience output page.
registerServiceWorker();

if (isOutput) {
  // Audience output: a pure renderer that does not touch operator data.
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
} else {
  root.render(
    <div className="app-loading">
      <span className="brand-mark" aria-hidden="true">
        O
      </span>
      <span>Loading ORIENS…</span>
    </div>,
  );

  window.addEventListener('pagehide', () => {
    void flushPersist();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushPersist();
  });

  initApp()
    .then(() => {
      initAudienceOutput();
      initLive();
      initBibleStore();
      const uiTheme = useAppStore.getState().data.settings.uiTheme;
      document.documentElement.dataset.uiTheme = uiTheme;
      document.documentElement.style.colorScheme = uiTheme;
      root.render(
        <StrictMode>
          <App />
        </StrictMode>,
      );
    })
    .catch((err: unknown) => {
      root.render(
        <div className="app-loading" role="alert">
          <span className="brand-mark" aria-hidden="true">
            !
          </span>
          <span>
            ORIENS could not start: {err instanceof Error ? err.message : 'unknown error'}
          </span>
        </div>,
      );
    });
}
