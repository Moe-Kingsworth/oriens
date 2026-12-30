import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, navigate } from '../../lib/router';
import { openOutputWindow } from '../../lib/output';
import { useAppStore } from '../../store/appStore';
import { useObsStore } from '../../store/obsStore';
import { hasPreviewContent, usePreviewStore } from '../../store/previewStore';
import { useAudienceOutputStore } from '../../store/audienceOutputStore';
import {
  initPreviewChannelBridge,
  navigatePrepared,
  projectSelected,
  stopProjection,
} from '../../lib/live/previewBridge';
import { initAudienceOutput } from '../../store/audienceOutputStore';
import { restoreControlPanelState } from '../../lib/live/presentationRouting';
import { Icon } from '../ui/Icon';
import { IconButton, ToastHost } from '../ui';
import { InternalPreview } from '../presentation/InternalPreview';
import {
  NAV_GROUPS,
  featureForPath,
  isActivePath,
  pageTitleForPath,
  quickActionsWorkspaceForPath,
} from '../../lib/navigation';
import { QuickActionsContext } from './QuickActionsContext';
import {
  applyServiceWorkerUpdate,
  getServiceWorkerUpdateState,
  subscribeServiceWorkerUpdate,
} from '../../lib/offline/swRegistration';
import { toast } from '../../store/uiStore';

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
          // Navigation updates internal preview; while projection is active the
          // same change updates the persistent audience output.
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
          // Enter projects the selected content (or updates the active
          // projection). It is not an OBS scene transition.
          if (hasPreview && !interactive) {
            event.preventDefault();
            projectSelected();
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
  const obsStatus = useObsStore((s) => s.status);
  const storageError = useAppStore((s) => s.storageError);
  const uiTheme = useAppStore((s) => s.data.settings.uiTheme);
  const initialQuickActions = useAppStore((s) => s.data.settings.quickActionsOpen);
  const projectionActive = useAudienceOutputStore((s) => s.projectionActive);
  const publishedState = useAudienceOutputStore((s) => s.publishedState);
  const delivered = useAudienceOutputStore((s) => s.delivered);
  const outputCleared = useAudienceOutputStore((s) => s.outputCleared);
  const relayConnected = useAudienceOutputStore((s) => s.relayConnected);
  const outputError = useAudienceOutputStore((s) => s.error);
  const swUpdate = useSyncExternalStore(
    subscribeServiceWorkerUpdate,
    getServiceWorkerUpdateState,
    getServiceWorkerUpdateState,
  );

  const [quickActionsOpen, setQuickActionsOpen] = useState(initialQuickActions);
  const [quickActionsContent, setQuickActionsContent] = useState<ReactNode | null>(null);

  useLiveShortcuts(true);

  // Initialise the single persistent audience-output channel and internal
  // preview bridge, then restore persisted output/projection state safely.
  useEffect(() => {
    initAudienceOutput();
    const cleanupBridge = initPreviewChannelBridge();
    void restoreControlPanelState();
    return cleanupBridge;
  }, []);

  // Apply the operator interface theme (independent from OBS presentation output).
  useEffect(() => {
    document.documentElement.dataset.uiTheme = uiTheme;
    document.documentElement.style.colorScheme = uiTheme;
  }, [uiTheme]);

  // Choosing a production workspace updates the internal preview feature
  // scope; audience output is never cleared or switched here.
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

  const projectionBadge = projectionActive
    ? { label: 'PROJECTION ON', tone: 'live' as const }
    : publishedState
      ? { label: 'PROJECTION OFF · OUTPUT PRESERVED', tone: 'warn' as const }
      : { label: 'PREVIEW ONLY', tone: 'idle' as const };

  const deliveryBadge =
    outputCleared && !projectionActive
      ? 'OUTPUT CLEARED'
      : projectionActive
        ? delivered
          ? 'DELIVERED'
          : 'PUBLISHED · WAITING FOR DISPLAY'
        : publishedState
          ? 'LAST OUTPUT PRESERVED'
          : 'NO OUTPUT';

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
              <span className={`status-dot${projectionActive ? ' ready' : ''}`} />
              <strong title={projectionActive ? 'Projection active' : 'Internal preview only'}>
                {projectionActive
                  ? publishedState?.sourceTitle || 'Projecting'
                  : 'Internal preview only'}
              </strong>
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
              className={`dock-chip${projectionActive ? ' live' : publishedState ? ' warn' : ''}`}
              onClick={() => navigate('/')}
              title="Projection mode status"
            >
              {projectionBadge.label}
            </button>
            <button
              type="button"
              className={`dock-chip${delivered && projectionActive ? ' ok' : ''}`}
              onClick={() => navigate('/')}
              title="Audience output delivery status"
            >
              {deliveryBadge}
            </button>
            <button
              type="button"
              className={`dock-chip${relayConnected ? ' ok' : ''}`}
              onClick={() => navigate('/settings')}
              title={
                relayConnected
                  ? 'Local relay connected — audience output display receives updates across browsers/OBS'
                  : 'No relay connection — same-browser output uses BroadcastChannel and IndexedDB'
              }
            >
              <span className={`status-dot${relayConnected ? ' ready' : ''}`} />
              Output
            </button>
            <button
              type="button"
              className={`dock-chip${obsStatus === 'connected' ? ' ok' : obsStatus === 'connecting' || obsStatus === 'reconnecting' ? ' warn' : ''}`}
              onClick={() => navigate('/settings')}
              title="OBS WebSocket optional diagnostics status (never required for publishing)"
            >
              <span
                className={`status-dot${obsStatus === 'connected' ? ' ready' : obsStatus === 'connecting' || obsStatus === 'reconnecting' ? ' warn' : ''}`}
              />
              OBS{' '}
              {obsStatus === 'connected'
                ? 'Diag On'
                : obsStatus === 'reconnecting'
                  ? 'Retry'
                  : obsStatus === 'connecting'
                    ? '…'
                    : 'Off'}
            </button>
            {projectionActive ? (
              <button
                type="button"
                className="dock-chip"
                onClick={() => stopProjection()}
                title="Stop automatic projection updates without clearing the audience output"
              >
                Stop projection
              </button>
            ) : (
              <button
                type="button"
                className="dock-chip"
                onClick={() => projectSelected()}
                title="Publish the selected content to the persistent audience output"
              >
                Project
              </button>
            )}
            {swUpdate.updateAvailable ? (
              <button
                type="button"
                className={`dock-chip${projectionActive ? ' warn' : ' ok'}`}
                disabled={projectionActive || swUpdate.applying}
                onClick={() => {
                  void applyServiceWorkerUpdate({
                    isProjectionActive: () => useAudienceOutputStore.getState().projectionActive,
                  }).then((result) => {
                    if (result.applied) return;
                    if (result.reason === 'projection-active') {
                      toast(
                        'Stop projection before applying the update. The audience output is preserved.',
                        'error',
                      );
                    } else if (result.reason === 'timeout' || result.reason === 'error') {
                      toast('The update could not be applied. Try again.', 'error');
                    }
                  });
                }}
                title={
                  projectionActive
                    ? 'Update ready — stop projection to apply the update safely'
                    : 'Apply the downloaded update and reload the control panel safely'
                }
              >
                {swUpdate.applying
                  ? 'Updating…'
                  : projectionActive
                    ? 'Update ready · stop projection'
                    : 'Apply update'}
              </button>
            ) : null}
            <IconButton
              icon="external"
              label="Open audience output window"
              variant="secondary"
              className="dock-output-btn"
              onClick={() => openOutputWindow(false, useAppStore.getState().data.settings.relayUrl)}
            />
          </div>
          <span className="dock-subbar-hint">
            ← → navigate · Enter project · F output · Preview only until Project
          </span>
        </header>

        <div className="workspace-body">
          {storageError || outputError ? (
            <div className="workspace-error">
              {storageError && (
                <div className="notice notice-error" role="alert">
                  <Icon name="alert" size={15} />
                  <div>{storageError}</div>
                </div>
              )}
              {outputError && (
                <div className="notice notice-error" role="alert">
                  <Icon name="alert" size={15} />
                  <div>
                    <strong>Audience output error:</strong> {outputError}
                  </div>
                </div>
              )}
            </div>
          ) : null}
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
              {hasQuickActions && <InternalPreview compact />}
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
