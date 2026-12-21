/* eslint-disable react-refresh/only-export-components */
import { useEffect, useState, type AnchorHTMLAttributes } from 'react';

export function getCurrentPath(): string {
  if (typeof window === 'undefined') return '/';
  const raw = window.location.hash.replace(/^#/, '');
  return raw || '/';
}

/** Query parameters from the hash route, e.g. #/output?relay=ws://127.0.0.1:4173 */
export function getRouteQuery(): URLSearchParams {
  const raw = getCurrentPath();
  const queryIndex = raw.indexOf('?');
  return new URLSearchParams(queryIndex >= 0 ? raw.slice(queryIndex + 1) : '');
}

export function navigate(path: string): void {
  if (typeof window === 'undefined') return;
  if (getCurrentPath() !== path) window.location.hash = path;
}

export function useRoute(): string {
  const [path, setPath] = useState<string>(getCurrentPath);
  useEffect(() => {
    const onChange = () => setPath(getCurrentPath());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return path;
}

interface LinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string;
}

export function Link({ to, children, ...rest }: LinkProps) {
  return (
    <a href={`#${to}`} {...rest}>
      {children}
    </a>
  );
}
