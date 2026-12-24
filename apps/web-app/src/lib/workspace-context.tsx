'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Workspace = { id: string; name: string; role: string };
export type User = { id: string; email: string; name?: string | null; platformRole?: string };

const STORAGE_KEY = 'ff-workspace-id';

type WorkspaceContextValue = {
  user: User | null;
  workspaces: Workspace[];
  workspace: Workspace | null;
  workspaceId: string;
  loading: boolean;
  error: string;
  selectWorkspace: (id: string) => void;
  reload: () => void;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const [meRes, wsRes] = await Promise.all([
          fetch('/api/proxy/auth/me', { cache: 'no-store' }),
          fetch('/api/proxy/workspaces', { cache: 'no-store' }),
        ]);
        if (meRes.status === 401 || wsRes.status === 401) { window.location.replace('/login'); return; }
        const meData = await meRes.json().catch(() => null);
        const wsData: Workspace[] = await wsRes.json().catch(() => []);
        if (!alive) return;
        if (!meRes.ok) throw new Error(meData?.message ?? 'Unable to load your account.');
        if (!wsRes.ok) throw new Error((wsData as { message?: string })?.message ?? 'Unable to load workspaces.');
        setUser(meData);
        setWorkspaces(Array.isArray(wsData) ? wsData : []);
        const stored = typeof window !== 'undefined' ? window.sessionStorage.getItem(STORAGE_KEY) : null;
        const valid = Array.isArray(wsData) ? wsData.find((w) => w.id === stored) : undefined;
        const selected = valid ?? (Array.isArray(wsData) ? wsData[0] : undefined);
        setWorkspaceId(selected?.id ?? '');
        if (selected) window.sessionStorage.setItem(STORAGE_KEY, selected.id);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Unable to load your workspace.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [reloadKey]);

  const selectWorkspace = useCallback((id: string) => {
    setWorkspaceId(id);
    if (typeof window !== 'undefined') window.sessionStorage.setItem(STORAGE_KEY, id);
  }, []);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const workspace = useMemo(() => workspaces.find((w) => w.id === workspaceId) ?? null, [workspaces, workspaceId]);

  const value = useMemo<WorkspaceContextValue>(() => ({
    user, workspaces, workspace, workspaceId, loading, error, selectWorkspace, reload,
  }), [user, workspaces, workspace, workspaceId, loading, error, selectWorkspace, reload]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside <WorkspaceProvider>');
  return ctx;
}
