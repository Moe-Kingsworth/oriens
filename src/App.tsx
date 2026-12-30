import type { ReactNode } from 'react';
import { Link, useRoute } from './lib/router';
import { AppShell } from './components/layout/AppShell';
import { EmptyState, Card, Button } from './components/ui';
import { DashboardPage } from './pages/DashboardPage';
import { ProgrammePage } from './pages/ProgrammePage';
import { PresentationsPage } from './pages/PresentationsPage';
import { BiblePage } from './pages/BiblePage';
import { HymnsPage } from './pages/HymnsPage';
import { ChoirLyricsPage } from './pages/ChoirLyricsPage';
import { PrayerPage } from './pages/PrayerPage';
import { AnnouncementsPage } from './pages/AnnouncementsPage';
import { NotesPage } from './pages/NotesPage';
import { SpeakersPage } from './pages/SpeakersPage';
import { TestimoniesPage } from './pages/TestimoniesPage';
import { MediaPage } from './pages/MediaPage';
import { SettingsPage } from './pages/SettingsPage';
import { OutputPage } from './pages/OutputPage';

function resolvePage(path: string): ReactNode {
  if (path === '/') return <DashboardPage />;
  if (path === '/programme') return <ProgrammePage />;
  if (path === '/presentations' || path.startsWith('/presentations/')) return <PresentationsPage />;
  if (path === '/bible') return <BiblePage />;
  if (path === '/hymns') return <HymnsPage />;
  if (path === '/choir-lyrics') return <ChoirLyricsPage />;
  if (path === '/prayer') return <PrayerPage />;
  if (path === '/announcements') return <AnnouncementsPage />;
  if (path === '/notes') return <NotesPage />;
  if (path === '/speakers') return <SpeakersPage />;
  // Sermon notes are part of the Notes workspace; the standalone route opens
  // the Sermon notes tab so existing links and bookmarks keep working.
  if (path === '/sermon-notes') return <NotesPage initialTab="sermon" />;
  if (path === '/testimonies') return <TestimoniesPage />;
  if (path === '/media') return <MediaPage />;
  if (path === '/settings') return <SettingsPage />;
  return (
    <Card>
      <EmptyState
        icon="alert"
        title="Page not found"
        message={`No ORIENS page exists at "${path}".`}
        action={
          <Link to="/">
            <Button variant="primary" icon="dashboard">
              Back to dashboard
            </Button>
          </Link>
        }
      />
    </Card>
  );
}

export function App() {
  const route = useRoute();
  const path = route.split('?')[0] || '/';
  if (path === '/output') return <OutputPage />;
  return <AppShell currentPath={path}>{resolvePage(path)}</AppShell>;
}
