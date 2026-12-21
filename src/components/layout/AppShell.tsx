import { useEffect, useState, type ReactNode } from 'react';
import { Link, navigate } from '../../lib/router';
import { openOutputWindow } from '../../lib/output';
import { useAppStore } from '../../store/appStore';
import { useLiveStore } from '../../store/liveStore';
import { useObsStore } from '../../store/obsStore';
import { Icon, type IconName } from '../ui/Icon';
import { Badge, IconButton, ToastHost } from '../ui';
import { modeLabel } from '../../lib/live/labels';

interface NavEntry {
  to: string;
  label: string;
  icon: IconName;
}

const NAV_GROUPS: { label: string; items: NavEntry[] }[] = [
  {
    label: 'Control',
    items: [
      { to: '/', label: 'Dashboard', icon: 'dashboard' },
      { to: '/programme', label: 'Service Programme', icon: 'calendar' },
      { to: '/presentations', label: 'Presentations', icon: 'slides' },
    ],
  },
  {
    label: 'Libraries',
    items: [
      { to: '/bible', label: 'Bible', icon: 'book' },
      { to: '/hymns', label: 'Hymns & Choir', icon: 'music' },
      { to: '/prayer', label: 'Prayer & Intercession', icon: 'pray' },
      { to: '/announcements', label: 'Announcements', icon: 'megaphone' },
      { to: '/speakers', label: 'Speakers & Lower Thirds', icon: 'user' },
      { to: '/sermon-notes', label: 'Sermon Notes', icon: 'notes' },
      { to: '/testimonies', label: 'Testimonies', icon: 'heart' },
      { to: '/media', label: 'Media Library', icon: 'folder' },
    ],
  },
  {
    label: 'System',
    items: [{ to: '/settings', label: 'Settings', icon: 'settings' }],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Control Dashboard',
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
  const storageError = useAppStore((s) => s.storageError);

  useLiveShortcuts(true);

  useEffect(() => {
    setNavOpen(false);
  }, [currentPath]);

  const pageTitle =
    ROUTE_TITLES[currentPath] ??
    (currentPath.startsWith('/presentations/') ? 'Presentation Editor' : 'SHILOH');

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
      {navOpen && (
        <div className="nav-scrim" onClick={() => setNavOpen(false)} aria-hidden="true" />
      )}
      <aside className="sidebar" aria-label="Main navigation">
        <Link to="/" className="brand" aria-label="SHILOH dashboard">
          <span className="brand-mark" aria-hidden="true">
            S
          </span>
          <span>
            <span className="brand-name">SHILOH</span>
            <span className="brand-tagline" style={{ display: 'block' }}>
              Proclaim His Word.
              <br />
              Lead His Worship.
            </span>
          </span>
        </Link>

        <nav aria-label="Sections">
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.label}>
              <div className="nav-label">{group.label}</div>
              {group.items.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`nav-item${isActive(currentPath, item.to) ? ' active' : ''}`}
                  aria-current={isActive(currentPath, item.to) ? 'page' : undefined}
                >
                  <Icon name={item.icon} size={18} />
                  <span className="truncate">{item.label}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <Link to="/" className="side-status" title="Live presentation status">
            <span
              className={`status-dot${
                mode === 'live' && queueLength > 0 ? ' live' : mode === 'hidden' ? '' : ' warn'
              }`}
            />
            <span className="truncate">
              {mode === 'live' && queueLength > 0
                ? `Live · ${index + 1}/${queueLength}`
                : mode === 'blank'
                  ? 'Screen blanked'
                  : 'Output hidden'}
            </span>
          </Link>
          <Link to="/settings" className="side-status" title="OBS connection status">
            <span
              className={`status-dot${obsStatus === 'connected' ? ' ready' : obsStatus === 'connecting' || obsStatus === 'reconnecting' ? ' warn' : ''}`}
            />
            <span className="truncate">
              OBS:{' '}
              {obsStatus === 'connected'
                ? 'Connected'
                : obsStatus === 'connecting'
                  ? 'Connecting…'
                  : obsStatus === 'reconnecting'
                    ? 'Reconnecting…'
                    : 'Not connected'}
            </span>
          </Link>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <IconButton
            icon="menu"
            label="Open navigation"
            className="mobile-nav-toggle"
            onClick={() => setNavOpen((v) => !v)}
          />
          <span className="topbar-title">{pageTitle}</span>
          <div className="topbar-spacer" />
          <div className="topbar-now">
            <span
              className={`status-dot${
                mode === 'live' && queueLength > 0 ? ' live' : mode === 'hidden' ? '' : ' warn'
              }`}
            />
            {mode === 'live' && queueLength > 0 ? (
              <>
                <Badge tone="green">LIVE</Badge>
                <strong title={sourceTitle}>{sourceTitle || 'Presentation'}</strong>
                <span className="tiny dim">
                  {index + 1}/{queueLength}
                </span>
              </>
            ) : (
              <Badge tone={mode === 'blank' ? 'gold' : 'neutral'}>{modeLabel(mode)}</Badge>
            )}
          </div>
          <button
            type="button"
            className="side-status"
            style={{ padding: '5px 10px', cursor: 'pointer' }}
            onClick={() => navigate('/settings')}
            title="Open OBS connection settings"
          >
            <span
              className={`status-dot${obsStatus === 'connected' ? ' ready' : obsStatus === 'connecting' || obsStatus === 'reconnecting' ? ' warn' : ''}`}
            />
            <span className="tiny">OBS</span>
          </button>
          <IconButton
            icon="external"
            label="Open audience output window"
            variant="secondary"
            onClick={() => openOutputWindow(false, useAppStore.getState().data.settings.relayUrl)}
          />
        </header>
        {storageError && (
          <div style={{ padding: '10px 28px 0' }}>
            <div className="notice notice-error" role="alert">
              <Icon name="alert" size={17} />
              <div>{storageError}</div>
            </div>
          </div>
        )}
        <main className="content" id="main-content" tabIndex={-1}>
          {children}
        </main>
      </div>
      <ToastHost />
    </div>
  );
}
