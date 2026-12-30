import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';

interface QuickActionsContextValue {
  setQuickActions: (node: ReactNode | null) => void;
}

export const QuickActionsContext = createContext<QuickActionsContextValue>({
  setQuickActions: () => undefined,
});

export function useQuickActionsContext(): QuickActionsContextValue {
  return useContext(QuickActionsContext);
}

/**
 * Register the active workspace's contextual Quick Actions. The page keeps
 * its own state; opening/closing the Quick Actions column only toggles the
 * layout column and never unmounts the workspace.
 */
export function useWorkspaceQuickActions(node: ReactNode | null): void {
  const { setQuickActions } = useQuickActionsContext();
  const nodeRef = useRef(node);
  nodeRef.current = node;
  useEffect(() => {
    setQuickActions(nodeRef.current);
    return () => setQuickActions(null);
  }, [setQuickActions, node]);
}
