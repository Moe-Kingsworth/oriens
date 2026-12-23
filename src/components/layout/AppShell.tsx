import { useEffect, useState, type ReactNode } from 'react';
import { Link, navigate } from '../../lib/router';
import { openOutputWindow } from '../../lib/output';
import { useAppStore } from '../../store/appStore';
import { useLiveStore } from '../../store/liveStore';
import { useObsStore } from '../../store/obsStore';
import { Icon, type IconName } from '../ui/Icon';
import { IconButton, ToastHost } from '../ui';
import { modeLabel } from '../../lib/live/labels';

interface NavEntry {
  to: string;
  label: string;
  short: string;
  icon: IconName;
}

/**
 * Compact pill navigation modelled on the supplied reference dock. Every
 * existing Oriens module remains available; the original reference sidebar is
 * reduced to a short header row so the dock fits narrow OBS panels.
 */
const NAV_GROUPS: { label: string; items: NavEntry[] }[] = [
  {
    label: 'Control',
    items: [
      { to: '/', label: 'Dock', short: 'Dock', icon: 'dashboard' },
      { to: '/programme', label: 'Programme', short: 'Programme', icon: 'calendar' },
      { to: '/presentations', label: 'Presentations', short: 'Slides', icon: 'slides' },
    ],
  },
  {
    label: 'Libraries',
    items: [
      { to: '/bible', label: 'Bible', short: 'Bible', icon: 'book' },
      { to: '/hymns', label: 'Hymns & Choir', short: 'Hymns', icon: 'music' },
      { to: '/prayer', label: 'Prayer & Intercession', short: 'Prayer', icon: 'pray' },
      {
        to: '/announcements',
        label: 'Announcements & Ticker',
        short: 'Announce',
        icon: 'megaphone',
      },
      { to: '/speakers', label: 'Speakers & Lower Thirds', short: 'Lower 3rd', icon: 'user' },
      { to: '/sermon-notes', label: 'Sermon Notes', short: 'Sermon', icon: 'notes' },
      { to: '/testimonies', label: 'Testimonies', short: 'Testimony', icon: 'heart' },
      { to: '/media', label: 'Media Library', short: 'Media', icon: 'folder' },
    ],
  },
  {
    label: 'System',
    items: [{ to: '/settings', label: 'Settings', short: 'Setup', icon: 'settings' }],
  },
];

const NAV_ITEMS: NavEntry[] = NAV_GROUPS.flatMap((group) => group.items);

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Oriens OBS Control',
  '/programme': 'Service Programme',
  '/presentations': 'Presentations',
  '/bible': 'Bible & Scripture',
  '/hymns': 'Hymns & Choir Ministration',
  '/prayer': 'Prayer Points & Intercessions',
  '/announcements': 'Announcements & Ticker',
  '/speakers': 'Speakers & Lower Thirds',
  '/sermon-notes': 'Sermon Notes',
  '/testimonies': 'Testimonies',
  '/media': 'Media Library',
  '/settings': 'Settings',
};

function isActive(currentPath: string, to: string): boolean {
  if (to === '/') return currentPath === '/';
  return currentPath === to || currentPath.startsWith(`${to}/`);
}

function useLiveShortcuts(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable)
          return;
      }
      if (document.querySelector('.modal-overlay')) return;
      const live = useLiveStore.getState();
      switch (event.key) {
        case 'ArrowRight':
        case 'PageDown':
          event.preventDefault();
          live.next();
          break;
        case 'ArrowLeft':
        case 'PageUp':
          event.preventDefault();
          live.prev();
          break;
        case 'b':
        case 'B':
          live.toggleBlank();
          break;
        case 'h':
        case 'H':
          if (live.mode === 'hidden') live.show();
          else live.hide();
          break;
        case 'f':
        case 'F':
          openOutputWindow(true, useAppStore.getState().data.settings.relayUrl);
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

export function AppShell({ currentPath, children }: { currentPath: string; children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);
  const mode = useLiveStore((s) => s.mode);
  const sourceTitle = useLiveStore((s) => s.sourceTitle);
  const queueLength = useLiveStore((s) => s.queue.length);
  const index = useLiveStore((s) => s.index);
  const obsStatus = useObsStore((s) => s.status);
  const relayConnected = useLiveStore((s) => s.relayConnected);
  const storageError = useAppStore((s) => s.storageError);

  useLiveShortcuts(true);

  useEffect(() => {
    setNavOpen(false);
  }, [currentPath]);

  const pageTitle =
    ROUTE_TITLES[currentPath] ??
    (currentPath.startsWith('/presentations/') ? 'Presentation Editor' : 'ORIENS');

  const liveBadge =
    mode === 'live' && queueLength > 0
      ? { label: `LIVE · ${index + 1}/${queueLength}`, tone: 'live' as const }
      : mode === 'blank'
        ? { label: 'BLANK', tone: 'warn' as const }
        : { label: 'OFF AIR', tone: 'idle' as const };

  return (
    <div className={`app-shell${navOpen ? ' nav-open' : ''}`}>
      <a
        href="#main-content"
        className="skip-link"
        onClick={(event) => {
          // Hash routing owns the URL fragment, so focus the main region without changing it.
          event.preventDefault();
          const main = document.getElementById('main-content');
          main?.focus();
          main?.scrollIntoView({ block: 'start' });
        }}
      >
        Skip to main content
      </a>
      <header className="dock-header">
        <Link to="/" className="dock-brand" aria-label="ORIENS dock home">
          <span className="brand-mark" aria-hidden="true">
            O
          </span>
          <span className="dock-brand-text">
            <b className="brand-name">ORIENS</b>
            <small>OBS Control</small>
          </span>
        </Link>
        <nav className="dock-pills" aria-label="Sections">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`dock-pill${isActive(currentPath, item.to) ? ' active' : ''}`}
              aria-current={isActive(currentPath, item.to) ? 'page' : undefined}
              title={item.label}
            >
              <Icon name={item.icon} size={13} />
              <span>{item.short}</span>
            </Link>
          ))}
        </nav>
        <div className="dock-chips">
          <button
            type="button"
            className={`dock-chip${mode === 'live' && queueLength > 0 ? ' live' : mode === 'blank' ? ' warn' : ''}`}
            onClick={() => navigate('/')}
            title="Current broadcast status"
          >
            {liveBadge.label}
          </button>
          <button
            type="button"
            className={`dock-chip${relayConnected ? ' ok' : ''}`}
            onClick={() => navigate('/settings')}
            title={
              relayConnected
                ? 'Audience output / relay connected'
                : 'Audience output relay not connected (same-browser output uses BroadcastChannel)'
            }
          >
            <span className={`status-dot${relayConnected ? ' ready' : ''}`} />
            Output
          </button>
          <button
            type="button"
            className={`dock-chip${obsStatus === 'connected' ? ' ok' : obsStatus === 'connecting' || obsStatus === 'reconnecting' ? ' warn' : ''}`}
            onClick={() => navigate('/settings')}
            title="OBS WebSocket connection status"
          >
            <span
              className={`status-dot${obsStatus === 'connected' ? ' ready' : obsStatus === 'connecting' || obsStatus === 'reconnecting' ? ' warn' : ''}`}
            />
            OBS{' '}
            {obsStatus === 'connected'
              ? 'On'
              : obsStatus === 'reconnecting'
                ? 'Retry'
                : obsStatus === 'connecting'
                  ? '…'
                  : 'Off'}
          </button>
          <IconButton
            icon="external"
            label="Open audience output window"
            variant="secondary"
            className="dock-output-btn"
            onClick={() => openOutputWindow(false, useAppStore.getState().data.settings.relayUrl)}
          />
          <IconButton
            icon={navOpen ? 'x' : 'menu'}
            label="Toggle section labels"
            className="mobile-nav-toggle"
            onClick={() => setNavOpen((v) => !v)}
          />
        </div>
      </header>
      <div className="dock-subbar">
        <span className="dock-subbar-title">{pageTitle}</span>
        <span className="dock-subbar-now">
          <span className="status-dot" data-tone={liveBadge.tone} />
          {mode === 'live' && queueLength > 0 ? (
            <strong title={sourceTitle}>{sourceTitle || 'Presentation'}</strong>
          ) : (
            <span>{modeLabel(mode)}</span>
          )}
        </span>
        <span className="dock-subbar-hint">← → · B blank · H hide · F output</span>
      </div>
      {storageError && (
        <div style={{ padding: '8px 10px 0' }}>
          <div className="notice notice-error" role="alert">
            <Icon name="alert" size={15} />
            <div>{storageError}</div>
          </div>
        </div>
      )}
      <main className="content" id="main-content" tabIndex={-1}>
        {children}
      </main>
      <ToastHost />
    </div>
  );
}
