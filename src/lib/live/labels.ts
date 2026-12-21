import type { OutputMode } from '../../types';

export function modeLabel(mode: OutputMode): string {
  if (mode === 'live') return 'LIVE';
  if (mode === 'blank') return 'BLANK';
  return 'HIDDEN';
}
