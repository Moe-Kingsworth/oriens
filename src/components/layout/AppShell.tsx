import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, navigate } from '../../lib/router';
import { openOutputWindow } from '../../lib/output';
import { useAppStore } from '../../store/appStore';
import { useLiveStore } from '../../store/liveStore';
import { useObsStore } from '../../store/obsStore';
import { hasPreviewContent, usePreviewStore } from '../../store/previewStore';
import {
  initPreviewChannelBridge,
  navigatePrepared,
  publishPreviewToObs,
} from '../../lib/live/previewBridge';
import { initPresentationRecovery } from '../../lib/live/presentationRouting';
import { usePreviewChannelStore } from '../../store/previewChannelStore';
import { Icon } from '../ui/Icon';
import { IconButton, ToastHost } from '../ui';
import { modeLabel } from '../../lib/live/labels';
import {
  NAV_GROUPS,
  featureForPath,
  isActivePath,
  pageTitleForPath,
  quickActionsWorkspaceForPath,
} from '../../lib/navigation';
import { QuickActionsContext } from './QuickActionsContext';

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
          // Navigation updates Live when this presentation is on air,
          // otherwise it updates Preview only.
          navigatePrepared(1);
          break;
        case 'ArrowLeft':
        case 'PageUp':
          if (!hasPreview) break;
          event.preventDefault();
          navigatePrepared(-1);
          break;
        case ' ':
          if (hasPreview && !interactive) {
            event.preventDefault();
            navigatePrepared(1);
          }
          break;
        case 'Enter':
          // Enter sends the selected content to OBS Studio Preview only (or
          // updates the already-on-air presentation). It never triggers an
          // OBS transition.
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
  const mode = useLiveStore((s) => s.mode);
  const sourceTitle = useLiveStore((s) => s.sourceTitle);
  const queueLength = useLiveStore((s) => s.queue.length);
  const index = useLiveStore((s) => s.index);
  const obsStatus = useObsStore((s) => s.status);
  const relayConnected = useLiveStore((s) => s.relayConnected);
  const storageError = useAppStore((s) => s.storageError);
  const uiTheme = useAppStore((s) => s.data.settings.uiTheme);
  const initialQuickActions = useAppStore((s) => s.data.settings.quickActionsOpen);

  const [quickActionsOpen, setQuickActionsOpen] = useState(initialQuickActions);
  const [quickActionsContent, setQuickActionsContent] = useState<ReactNode | null>(null);
  const previewError = usePreviewChannelStore((s) => s.error);

  useLiveShortcuts(true);

  // Keep the shared Preview channel in sync with the internal Preview during
  // this operator session (the output page is a pure renderer and needs none).
  useEffect(() => initPreviewChannelBridge(), []);

  // Restore the latest published presentation identity/content after operator
  // reload or relay reconnection, then reconcile with OBS Program (fail closed).
  useEffect(() => {
    const cleanup = initPresentationRecovery(useAppStore.getState().data.settings.relayUrl || null);
    return cleanup;
  }, []);

  // Apply the operator interface theme (independent from OBS presentation output).
  useEffect(() => {
    document.documentElement.dataset.uiTheme = uiTheme;
    document.documentElement.style.colorScheme = uiTheme;
  }, [uiTheme]);

  // Choosing a production workspace updates the Preview feature scope; Live
  // output is never cleared or switched here.
  useEffect(() => {
    const feature = featureForPath(currentPath);
    if (!feature) return;
    const preview = usePreviewStore.getState();
    if (preview.slides.length > 0 && preview.feature && preview.feature !== feature) {
      preview.clearPreview();
    }
  }, [currentPath]);

  const pageTitle = pageTitleForPath(currentPath);
  const hasQuickActions = quickActionsWorkspaceForPath(currentPath) !== null;

  const quickActionsApi = useMemo(
    () => ({
      setQuickActions: (node: ReactNode | null) => {
        setQuickActionsContent(node);
      },
    }),
    [],
  );

  const toggleQuickActions = () => {
    setQuickActionsOpen((open) => {
      const next = !open;
      useAppStore.getState().updateSettings({ quickActionsOpen: next });
      return next;
    });
  };

  const liveBadge =
    mode === 'live' && queueLength > 0
      ? { label: `PROGRAM · ${index + 1}/${queueLength}`, tone: 'live' as const }
      : mode === 'blank'
        ? { label: 'PROGRAM · BLANK', tone: 'warn' as const }
        : { label: 'PROGRAM · OFF', tone: 'idle' as const };

  const showQuickActionsColumn = hasQuickActions && quickActionsOpen;

  return (
    <QuickActionsContext.Provider value={quickActionsApi}>
      <div
        className={`app-shell workspace-shell${showQuickActionsColumn ? ' qa-open' : ''}${
          hasQuickActions ? ' has-qa' : ''
        }`}
      >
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

        <aside className="workspace-nav" aria-label="Workspace navigation">
          <Link to="/" className="workspace-brand" aria-label="ORIENS home">
            <span className="brand-mark" aria-hidden="true">
              O
            </span>
            <span className="dock-brand-text">
              <b className="brand-name">ORIENS</b>
              <small>{currentPath === '/' ? 'Home' : 'OBS Control'}</small>
            </span>
          </Link>
          <nav className="workspace-nav-groups dock-pills" aria-label="Workspaces">
            {NAV_GROUPS.map((group) => (
              <div
                className="workspace-nav-group"
                key={group.label}
                role="group"
                aria-label={group.label}
              >
                <span className="workspace-nav-label">{group.label}</span>
                {group.items.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`workspace-nav-item${isActivePath(currentPath, item.to) ? ' active' : ''}`}
                    aria-current={isActivePath(currentPath, item.to) ? 'page' : undefined}
                    title={item.label}
                  >
                    <Icon name={item.icon} size={17} />
                    <span>{item.short}</span>
                  </Link>
                ))}
              </div>
            ))}
          </nav>
          <div className="workspace-nav-foot">
            <Link
              to="/"
              className={`workspace-nav-item home-link${currentPath === '/' ? ' active' : ''}`}
              aria-current={currentPath === '/' ? 'page' : undefined}
            >
              <Icon name="dashboard" size={17} />
              <span>Home</span>
            </Link>
          </div>
        </aside>

        <header className="workspace-header">
          <div className="workspace-heading">
            <span className="workspace-title">{pageTitle}</span>
            <span className="dock-subbar-now">
              <span className="status-dot" data-tone={liveBadge.tone} />
              {mode === 'live' && queueLength > 0 ? (
                <strong title={sourceTitle}>{sourceTitle || 'Presentation'}</strong>
              ) : (
                <span>{modeLabel(mode)}</span>
              )}
            </span>
          </div>
          <div className="workspace-header-actions">
            {hasQuickActions && (
              <button
                type="button"
                className={`dock-chip${quickActionsOpen ? ' ok' : ''}`}
                aria-expanded={quickActionsOpen}
                aria-controls="workspace-quick-actions"
                onClick={toggleQuickActions}
                title="Show or hide Quick Actions for this workspace"
              >
                <Icon name="sliders" size={13} />
                Quick Actions
              </button>
            )}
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
          <span className="dock-subbar-hint">
            ← → navigate · Enter send to OBS Preview · F output
          </span>
        </header>

        <div className="workspace-body">
          {(storageError || previewError) && (
            <div className="workspace-error">
              {storageError && (
                <div className="notice notice-error" role="alert">
                  <Icon name="alert" size={15} />
                  <div>{storageError}</div>
                </div>
              )}
              {previewError && (
                <div className="notice notice-error" role="alert">
                  <Icon name="alert" size={15} />
                  <div>
                    <strong>Preview preparation unavailable:</strong> {previewError}
                  </div>
                </div>
              )}
            </div>
          )}
          <main className="content workspace-main" id="main-content" tabIndex={-1}>
            {children}
          </main>
          <aside
            id="workspace-quick-actions"
            className={`workspace-quick-actions${showQuickActionsColumn ? ' open' : ''}`}
            aria-label="Quick Actions"
            aria-hidden={!showQuickActionsColumn}
          >
            <div className="workspace-quick-actions-head">
              <span>Quick Actions</span>
              <IconButton
                icon="x"
                label="Hide Quick Actions"
                variant="ghost"
                size={15}
                onClick={toggleQuickActions}
              />
            </div>
            <div className="workspace-quick-actions-body">
              {quickActionsContent ?? (
                <p className="tiny dim">
                  {hasQuickActions
                    ? 'No quick actions for the current selection.'
                    : 'No contextual quick actions on this page.'}
                </p>
              )}
            </div>
          </aside>
        </div>

        <ToastHost />
      </div>
    </QuickActionsContext.Provider>
  );
}
