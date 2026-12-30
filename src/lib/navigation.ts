import type { FeatureKey } from '../types';
import type { IconName } from '../components/ui/Icon';

export interface NavEntry {
  to: string;
  label: string;
  short: string;
  icon: IconName;
}

export interface NavGroup {
  label: string;
  items: NavEntry[];
}

/**
 * Single source of truth for application navigation.
 *
 * Primary production workspaces are listed first, followed by supporting
 * workspaces. The root route (`/`) is the operator home; it is reached from
 * the brand/Home control and is not duplicated as a navigation entry.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Production',
    items: [
      { to: '/bible', label: 'Bible', short: 'Bible', icon: 'book' },
      { to: '/hymns', label: 'Hymns & Songs', short: 'Hymns & Songs', icon: 'music' },
      { to: '/choir-lyrics', label: 'Choir Lyrics', short: 'Choir Lyrics', icon: 'mic' },
      { to: '/prayer', label: 'Prayers', short: 'Prayers', icon: 'pray' },
      { to: '/announcements', label: 'Announcements', short: 'Announcements', icon: 'megaphone' },
      { to: '/notes', label: 'Notes', short: 'Notes', icon: 'notes' },
      { to: '/testimonies', label: 'Testimonies', short: 'Testimonies', icon: 'heart' },
    ],
  },
  {
    label: 'Supporting',
    items: [
      { to: '/programme', label: 'Programme', short: 'Programme', icon: 'calendar' },
      {
        to: '/presentations',
        label: 'Custom Presentations',
        short: 'Presentations',
        icon: 'slides',
      },
      { to: '/speakers', label: 'Speakers', short: 'Speakers', icon: 'user' },
      { to: '/media', label: 'Media Library', short: 'Media Library', icon: 'folder' },
      { to: '/settings', label: 'Settings', short: 'Settings', icon: 'settings' },
    ],
  },
];

export const NAV_ITEMS: NavEntry[] = NAV_GROUPS.flatMap((group) => group.items);

/** Routes that drive a production Preview feature (used to keep Preview scoped). */
export const ROUTE_FEATURE: Record<string, FeatureKey> = {
  '/bible': 'bible',
  '/prayer': 'prayers',
  '/announcements': 'announcements',
  '/hymns': 'hymns',
  '/choir-lyrics': 'choir',
  '/notes': 'notes',
  '/sermon-notes': 'notes',
  '/testimonies': 'testimony',
};

/** Route aliases that render an existing workspace instead of a separate page. */
export const ROUTE_TITLES: Record<string, string> = {
  '/': 'Home',
  '/programme': 'Programme',
  '/presentations': 'Custom Presentations',
  '/bible': 'Bible',
  '/hymns': 'Hymns & Songs',
  '/choir-lyrics': 'Choir Lyrics',
  '/prayer': 'Prayers',
  '/announcements': 'Announcements',
  '/notes': 'Notes',
  '/sermon-notes': 'Sermon Notes',
  '/testimonies': 'Testimonies',
  '/speakers': 'Speakers',
  '/media': 'Media Library',
  '/settings': 'Settings',
};

/** Routes that receive a contextual Quick Actions column. */
export const QUICK_ACTIONS_ROUTES: Record<
  string,
  | 'bible'
  | 'hymns'
  | 'choir'
  | 'prayers'
  | 'announcements'
  | 'notes'
  | 'testimony'
  | 'speakers'
  | 'programme'
  | 'presentations'
> = {
  '/bible': 'bible',
  '/hymns': 'hymns',
  '/choir-lyrics': 'choir',
  '/prayer': 'prayers',
  '/announcements': 'announcements',
  '/notes': 'notes',
  '/testimonies': 'testimony',
  '/speakers': 'speakers',
  '/programme': 'programme',
  '/presentations': 'presentations',
};

export function quickActionsWorkspaceForPath(path: string): string | null {
  if (path.startsWith('/presentations/')) return 'presentations';
  return QUICK_ACTIONS_ROUTES[path] ?? null;
}

export function featureForPath(path: string): FeatureKey | null {
  return ROUTE_FEATURE[path] ?? null;
}

export function pageTitleForPath(path: string): string {
  if (path.startsWith('/presentations/')) return 'Presentation Editor';
  return ROUTE_TITLES[path] ?? 'ORIENS';
}

export function isActivePath(currentPath: string, to: string): boolean {
  // The legacy standalone Sermon Notes route is part of the Notes workspace.
  if (to === '/notes' && currentPath === '/sermon-notes') return true;
  return currentPath === to || currentPath.startsWith(`${to}/`);
}
