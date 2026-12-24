import { WorkspaceProvider } from '../../lib/workspace-context';
import { AppShell } from '../../components/app-shell';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceProvider>
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
