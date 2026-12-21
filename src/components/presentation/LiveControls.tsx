import { useAppStore } from '../../store/appStore';
import { useLiveStore } from '../../store/liveStore';
import { useObsStore, getOutputUrl } from '../../store/obsStore';
import { openOutputWindow } from '../../lib/output';
import { modeLabel } from '../../lib/live/labels';
import { toast } from '../../store/uiStore';
import { Badge, Button, IconButton } from '../ui';

/**
 * Primary live presentation controls: previous / next slide, blank screen,
 * hide/show, full-screen output and stop. Shared by Dashboard and headers.
 */
export function LiveControls({ showOutputButtons = true }: { showOutputButtons?: boolean }) {
  const mode = useLiveStore((s) => s.mode);
  const queueLength = useLiveStore((s) => s.queue.length);
  const index = useLiveStore((s) => s.index);
  const hasSlides = queueLength > 0;
  const obsStatus = useObsStore((s) => s.status);
  const obsSourceVisible = useObsStore((s) => s.sourceVisible);
  const relayUrl = useAppStore((s) => s.data.settings.relayUrl);

  const handleOpenOutput = () => {
    const win = openOutputWindow(false, useAppStore.getState().data.settings.relayUrl);
    if (!win) toast('The browser blocked the output window. Allow pop-ups for this page.', 'error');
  };
  const handleFullscreen = () => {
    const win = openOutputWindow(true, useAppStore.getState().data.settings.relayUrl);
    if (!win) toast('The browser blocked the output window. Allow pop-ups for this page.', 'error');
  };

  return (
    <div className="control-bar" role="group" aria-label="Live presentation controls">
      <IconButton
        icon="chevronLeft"
        label="Previous slide (Left arrow)"
        variant="secondary"
        disabled={!hasSlides || index <= 0}
        onClick={() => useLiveStore.getState().prev()}
      />
      <Button
        variant="primary"
        icon="chevronRight"
        disabled={!hasSlides || index >= queueLength - 1}
        title="Next slide (Right arrow)"
        onClick={() => useLiveStore.getState().next()}
      >
        Next
      </Button>
      <span className="small muted" style={{ minWidth: 58, textAlign: 'center' }}>
        {hasSlides ? `${index + 1} / ${queueLength}` : '0 / 0'}
      </span>
      <Button
        icon="stop"
        variant={mode === 'blank' ? 'primary' : 'secondary'}
        aria-pressed={mode === 'blank'}
        title="Blank screen (B)"
        onClick={() => useLiveStore.getState().toggleBlank()}
      >
        Blank
      </Button>
      {mode === 'hidden' ? (
        <Button
          icon="eye"
          title="Show presentation (H)"
          onClick={() => useLiveStore.getState().show()}
        >
          Show
        </Button>
      ) : (
        <Button
          icon="eyeOff"
          title="Hide presentation (H)"
          onClick={() => useLiveStore.getState().hide()}
        >
          Hide
        </Button>
      )}
      {showOutputButtons && (
        <>
          <Button
            icon="external"
            title="Open the audience output in a new window"
            onClick={handleOpenOutput}
          >
            Output
          </Button>
          <Button
            icon="maximize"
            title="Open full-screen audience output (F)"
            onClick={handleFullscreen}
          >
            Full screen
          </Button>
        </>
      )}
      <Button
        icon="stop"
        variant="ghost"
        title="Clear the live queue"
        disabled={!hasSlides}
        onClick={() => {
          useLiveStore.getState().stop();
          toast('Presentation cleared.');
        }}
      >
        Clear
      </Button>
      {obsStatus === 'connected' && showOutputButtons && (
        <IconButton
          icon={obsSourceVisible ? 'eyeOff' : 'radio'}
          variant="secondary"
          label={obsSourceVisible ? 'Hide browser source in OBS' : 'Show presentation in OBS'}
          onClick={() => {
            void useObsStore
              .getState()
              .setSourceVisible(!obsSourceVisible)
              .then((ok) => {
                if (!ok) toast('OBS action failed. Check the connection in Settings.', 'error');
              });
          }}
        />
      )}
      <span className="tiny dim" title={`Output URL: ${getOutputUrl(relayUrl)}`}>
        <Badge tone={mode === 'live' ? 'green' : mode === 'blank' ? 'gold' : 'neutral'}>
          {modeLabel(mode)}
        </Badge>
      </span>
    </div>
  );
}
