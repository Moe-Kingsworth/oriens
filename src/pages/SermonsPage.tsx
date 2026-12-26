import { PageHeader } from '../components/ui';
import { PreviewPanel } from '../components/presentation/PreviewPanel';
import { SermonNotesPanel } from '../components/notes/SermonNotesPanel';
import { navigate } from '../lib/router';
import { Button } from '../components/ui';

/**
 * Standalone Sermon Notes workspace. Kept during Phase 2 (its eventual removal
 * belongs to Phase 3); it uses the same consolidated sermon-notes component as
 * the Notes workspace and preserves existing Sermon records.
 */
export function SermonsPage() {
  return (
    <div className="page">
      <PageHeader
        title="Sermon Notes"
        subtitle="Write formatted sermon notes with Bible references, split long notes across slides, and prepare individual sections. Also available inside the Notes workspace."
        actions={
          <Button icon="notes" onClick={() => navigate('/notes')}>
            Open Notes workspace
          </Button>
        }
      />

      <PreviewPanel title="Sermon Preview" />

      <SermonNotesPanel />
    </div>
  );
}
