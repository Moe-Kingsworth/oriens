import { useEffect, useState, type ReactNode } from 'react';
import { Link, navigate } from '../../lib/router';
import { openOutputWindow } from '../../lib/output';
import { useAppStore } from '../../store/appStore';
import { useLiveStore } from '../../store/liveStore';
import { useObsStore } from '../../store/obsStore';
import { hasPreviewContent, usePreviewStore } from '../../store/previewStore';
import {
  initPreviewChannelBridge,
  publishPreviewToObs,
  syncPreviewToChannel,
} from '../../lib/live/previewBridge';
import { Icon, type IconName } from '../ui/Icon';
import { IconButton, ToastHost } from '../ui';
import { modeLabel } from '../../lib/live/labels';

import type { FeatureKey } from '../../types';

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
      { to: '/hymns', label: 'Hymns & Songs', short: 'Hymns', icon: 'music' },
      { to: '/choir-lyrics', label: 'Choir Lyrics', short: 'Choir', icon: 'mic' },
      { to: '/prayer', label: 'Prayer & Intercession', short: 'Prayer', icon: 'pray' },
      {
        to: '/announcements',
        label: 'Announcements & Ticker',
        short: 'Announce',
        icon: 'megaphone',
      },
      { to: '/notes', label: 'Notes', short: 'Notes', icon: 'notes' },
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

const QUICK_FEATURES: NavEntry[] = [
  { to: '/bible', label: 'Bible', short: 'Bible', icon: 'book' },
  { to: '/prayer', label: 'Prayers', short: 'Prayers', icon: 'pray' },
  { to: '/announcements', label: 'Announcements', short: 'Announcements', icon: 'megaphone' },
  { to: '/hymns', label: 'Hymns', short: 'Hymns', icon: 'music' },
  { to: '/choir-lyrics', label: 'Choir Lyrics', short: 'Choir', icon: 'mic' },
  { to: '/notes', label: 'Notes', short: 'Notes', icon: 'notes' },
  { to: '/testimonies', label: 'Testimony', short: 'Testimony', icon: 'heart' },
];

const QUICK_OTHER: NavEntry[] = [
  { to: '/', label: 'Dock', short: 'Dock', icon: 'dashboard' },
  { to: '/programme', label: 'Programme', short: 'Programme', icon: 'calendar' },
  { to: '/presentations', label: 'Presentations', short: 'Presentations', icon: 'slides' },
  { to: '/speakers', label: 'Speakers & Lower Thirds', short: 'Lower 3rd', icon: 'user' },
  { to: '/sermon-notes', label: 'Sermon Notes', short: 'Sermons', icon: 'notes' },
  { to: '/media', label: 'Media Library', short: 'Media', icon: 'folder' },
  { to: '/settings', label: 'Settings', short: 'Settings', icon: 'settings' },
];

const ROUTE_FEATURE: Record<string, FeatureKey> = {
  '/bible': 'bible',
  '/prayer': 'prayers',
  '/announcements': 'announcements',
  '/hymns': 'hymns',
  '/choir-lyrics': 'choir',
  '/notes': 'notes',
  '/testimonies': 'testimony',
};

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Oriens OBS Control',
  '/programme': 'Service Programme',
  '/presentations': 'Presentations',
  '/bible': 'Bible & Scripture',
  '/hymns': 'Hymns & Songs',
  '/choir-lyrics': 'Choir Lyrics',
  '/prayer': 'Prayer Points & Intercessions',
  '/announcements': 'Announcements & Ticker',
  '/notes': 'Notes',
  '/speakers': 'Speakers & Lower Thirds',
  '/sermon-notes': 'Sermon Notes',
  '/testimonies': 'Testimony',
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
        // A focused button/link handles its own Enter/Space activation.
        const role = target.getAttribute('role');
        if (role === 'combobox' || role === 'option') return;
      }
      if (document.querySelector('.modal-overlay')) return;
      if (target?.closest('.quick-actions-panel')) return;
      const preview = usePreviewStore.getState();
      const hasPreview = hasPreviewContent(preview);
      const tag = target?.tagName ?? '';
      const interactive = tag === 'BUTTON' || tag === 'A' || tag === 'SELECT';
      switch (event.key) {
        case 'ArrowRight':
        case 'PageDown':
          if (!hasPreview) break;
          event.preventDefault();
          // Navigation publishes the resulting Preview selection to OBS Preview.
          preview.next();
          syncPreviewToChannel();
          break;
        case 'ArrowLeft':
        case 'PageUp':
          if (!hasPreview) break;
          event.preventDefault();
          preview.prev();
          syncPreviewToChannel();
          break;
        case ' ':
          if (hasPreview && !interactive) {
            event.preventDefault();
            preview.next();
            syncPreviewToChannel();
          }
          break;
        case 'Enter':
          // Enter sends the selected content to OBS Studio Preview only.
          // It never targets Program (Live) and never triggers a transition.
          if (hasPreview && !interactive) {
            event.preventDefault();
            publishPreviewToObs();
          }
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
  const [quickNavOpen, setQuickNavOpen] = useState(false);
  const mode = useLiveStore((s) => s.mode);
  const sourceTitle = useLiveStore((s) => s.sourceTitle);
  const queueLength = useLiveStore((s) => s.queue.length);
  const index = useLiveStore((s) => s.index);
  const obsStatus = useObsStore((s) => s.status);
  const relayConnected = useLiveStore((s) => s.relayConnected);
  const storageError = useAppStore((s) => s.storageError);
  const uiTheme = useAppStore((s) => s.data.settings.uiTheme);

  useLiveShortcuts(true);

  // Keep the shared Preview channel in sync with the internal Preview during
  // this operator session (the output page is a pure renderer and needs none).
  useEffect(() => initPreviewChannelBridge(), []);

  // Apply the operator interface theme (independent from OBS presentation output).
  useEffect(() => {
    document.documentElement.dataset.uiTheme = uiTheme;
    document.documentElement.style.colorScheme = uiTheme;
  }, [uiTheme]);

  // Switching to another production feature updates Preview to that feature's
  // workspace; switching back to Bible restores its preserved workspace state
  // (which republishes the Bible preview). Live output is never cleared or
  // switched here. Non-feature routes (Settings, Media, Programme) keep Preview.
  useEffect(() => {
    const feature = ROUTE_FEATURE[currentPath];
    if (!feature) return;
    const preview = usePreviewStore.getState();
    if (preview.slides.length > 0 && preview.feature && preview.feature !== feature) {
      preview.clearPreview();
    }
  }, [currentPath]);

  const pageTitle =
    ROUTE_TITLES[currentPath] ??
    (currentPath.startsWith('/presentations/') ? 'Presentation Editor' : 'ORIENS');

  const liveBadge =
    mode === 'live' && queueLength > 0
      ? { label: `PROGRAM · ${index + 1}/${queueLength}`, tone: 'live' as const }
      : mode === 'blank'
        ? { label: 'PROGRAM · BLANK', tone: 'warn' as const }
        : { label: 'PROGRAM · OFF', tone: 'idle' as const };

  return (
    <div className={`app-shell${quickNavOpen ? ' quick-nav-open' : ''}`}>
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
        <IconButton
          icon={quickNavOpen ? 'x' : 'menu'}
          label="Toggle quick access navigation"
          variant="secondary"
          className="quick-nav-toggle"
          aria-expanded={quickNavOpen}
          aria-controls="quick-access-navigation"
          onClick={() => setQuickNavOpen((v) => !v)}
        />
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
        </div>
      </header>
      <aside
        id="quick-access-navigation"
        className={`quick-nav${quickNavOpen ? ' open' : ''}`}
        aria-label="Quick access navigation"
        aria-hidden={!quickNavOpen}
      >
        <div className="quick-nav-head">
          <span>Quick access</span>
          <IconButton
            icon="x"
            label="Close quick access navigation"
            variant="secondary"
            onClick={() => setQuickNavOpen(false)}
          />
        </div>
        <div className="quick-nav-scroll">
          <div className="quick-nav-section">
            <div className="quick-nav-label">Production features</div>
            {QUICK_FEATURES.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`quick-nav-item${isActive(currentPath, item.to) ? ' active' : ''}`}
                aria-current={isActive(currentPath, item.to) ? 'page' : undefined}
                onClick={() => {
                  const feature = ROUTE_FEATURE[item.to];
                  if (feature) {
                    const preview = usePreviewStore.getState();
                    if (
                      preview.slides.length > 0 &&
                      preview.feature &&
                      preview.feature !== feature
                    ) {
                      preview.clearPreview();
                    }
                  }
                }}
              >
                <Icon name={item.icon} size={15} />
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
          <div className="quick-nav-section">
            <div className="quick-nav-label">All modules</div>
            {QUICK_OTHER.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`quick-nav-item${isActive(currentPath, item.to) ? ' active' : ''}`}
                aria-current={isActive(currentPath, item.to) ? 'page' : undefined}
              >
                <Icon name={item.icon} size={15} />
                <span>{item.short}</span>
              </Link>
            ))}
          </div>
        </div>
      </aside>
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
        <span className="dock-subbar-hint">← → preview · Enter send to OBS Preview · F output</span>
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
