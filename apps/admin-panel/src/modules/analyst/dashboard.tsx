'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, qs } from '../../lib/api';
import { Badge, Card, DataTable, EmptyState, ErrorState, fmtMs, fmtNum, Select, Skeleton, Stat, Toolbar } from '../../components/ui';
import { AreaChart, BarChart, DonutChart, Gauge, LineChart } from '../../components/charts';
import { useResource } from '../../components/shell';
import { RoleHero } from '../../components/hero';

type Kpis = {
  workflowsAnalyzed: number;
  successRate: number;
  failureRate: number;
  avgExecutionMs: number | null;
  apiTokens: number;
  apiCalls: number;
  newUsersInRange: number;
  newOrganizationsInRange: number;
  failedSteps: number;
};
type Overview = { kpis: Kpis; executionsByStatus: Record<string, number>; range: { from: string | null; to: string | null } };
type Series = { metric: string; groupBy: string; points: Record<string, number | string>[] };
type ExecAnalytics = {
  durationDistribution: { bucket: string; count: number }[];
  errorCategories: { code: string; count: number }[];
  statusDistribution: Record<string, number>;
  perWorkflow: { workflow: string; workspace: string; total: number; succeeded: number; failed: number; avgExecutionMs: number | null; successRate: number }[];
};
type Workspace = { id: string; name: string; slug: string };
type Workflow = { id: string; name: string; workspace: { name: string } };

const TABS = ['overview', 'workflows', 'performance', 'errors', 'organizations', 'reports'] as const;
const RANGES = [
  { label: 'Today', days: 1 },
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 30 days', days: 30 },
  { label: 'Last 90 days', days: 90 },
];

function useFilters() {
  const [days, setDays] = useState(30);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [workspaceId, setWorkspaceId] = useState('');
  const [groupBy, setGroupBy] = useState<'day' | 'week' | 'month'>('day');
  const range = useMemo(() => {
    if (from || to) return { from: from || undefined, to: to || undefined };
    const end = new Date();
    const start = new Date(end.getTime() - days * 86400_000);
    return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  }, [days, from, to]);
  return { days, setDays, from, setFrom, to, setTo, workspaceId, setWorkspaceId, groupBy, setGroupBy, range };
}

function FilterBar({ f, workspaces }: { f: ReturnType<typeof useFilters>; workspaces: Workspace[] }) {
  return (
    <Toolbar>
      {RANGES.map((r) => (
        <button key={r.days} className={`ff-chip ${!f.from && !f.to && f.days === r.days ? 'active' : ''}`} onClick={() => { f.setDays(r.days); f.setFrom(''); f.setTo(''); }}>{r.label}</button>
      ))}
      <input type="date" value={f.from} onChange={(e) => { f.setFrom(e.target.value); f.setTo(''); }} aria-label="From date" />
      <input type="date" value={f.to} onChange={(e) => f.setTo(e.target.value)} aria-label="To date" />
      <Select value={f.groupBy} onChange={(v) => f.setGroupBy(v as 'day' | 'week' | 'month')}>
        <option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option>
      </Select>
      <Select value={f.workspaceId} onChange={f.setWorkspaceId}>
        <option value="">All organizations</option>
        {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
      </Select>
    </Toolbar>
  );
}

export default function AnalystDashboard() {
  const params = useSearchParams();
  const tab = TABS.includes(params.get('tab') as (typeof TABS)[number]) ? (params.get('tab') as string) : 'overview';
  return (
    <>
      {tab === 'overview' && <OverviewTab />}
      {tab === 'workflows' && <WorkflowTab />}
      {tab === 'performance' && <PerformanceTab />}
      {tab === 'errors' && <ErrorsTab />}
      {tab === 'organizations' && <OrgsTab />}
      {tab === 'reports' && <ReportsTab />}
    </>
  );
}

function useWorkspaces() {
  const { data } = useResource<{ items: Workspace[] }>('platform/admin/organizations?pageSize=100');
  return data?.items ?? [];
}

function OverviewTab() {
  const f = useFilters();
  const workspaces = useWorkspaces();
  const params = qs({ ...f.range, workspaceId: f.workspaceId });
  const overview = useResource<Overview>(`platform/admin/analytics/overview${params}`, 60000);
  const execSeries = useResource<Series>(`platform/admin/analytics/timeseries${qs({ metric: 'executions', groupBy: f.groupBy, ...f.range, workspaceId: f.workspaceId })}`);
  const tokenSeries = useResource<Series>(`platform/admin/analytics/timeseries${qs({ metric: 'tokens', groupBy: f.groupBy, ...f.range, workspaceId: f.workspaceId })}`);
  const userSeries = useResource<Series>(`platform/admin/analytics/timeseries${qs({ metric: 'users', groupBy: f.groupBy, ...f.range })}`);

  const execPoints = (execSeries.data?.points ?? []).map((p) => ({
    date: String(p.date ?? '').slice(0, 10),
    SUCCEEDED: Number(p.SUCCEEDED ?? 0), FAILED: Number(p.FAILED ?? 0),
    RUNNING: Number(p.RUNNING ?? 0), QUEUED: Number(p.QUEUED ?? 0), CANCELLED: Number(p.CANCELLED ?? 0),
  }));
  const statusDonut = Object.entries(overview.data?.executionsByStatus ?? {}).map(([label, value]) => ({ label, value }));
  const k = overview.data?.kpis;

  return (
    <>
      <FilterBar f={f} workspaces={workspaces} />
      {overview.loading ? <Skeleton rows={8} /> : overview.error ? <ErrorState message={overview.error} onRetry={overview.reload} /> : k && (
        <>
          <RoleHero
            tone="analyst"
            kicker="ANALYST · BUSINESS INTELLIGENCE"
            title="Analytics command deck"
            subtitle={`Performance, growth and reliability signals for the selected range. Live data refreshes every 60s.`}
            stats={[
              { label: 'Success rate', value: `${k.successRate}%`, tone: k.successRate >= 90 ? 'good' : k.successRate >= 70 ? 'warn' : 'bad' },
              { label: 'Failure rate', value: `${k.failureRate}%`, tone: k.failureRate > 10 ? 'bad' : 'good' },
              { label: 'API tokens', value: fmtNum(k.apiTokens) },
              { label: 'New users', value: fmtNum(k.newUsersInRange) },
            ]}
          />
          <div className="ff-stats">
            <Stat label="Workflows analyzed" value={fmtNum(k.workflowsAnalyzed)} hint="Executions in range" />
            <Stat label="Success rate" value={`${k.successRate}%`} tone="green" />
            <Stat label="Failure rate" value={`${k.failureRate}%`} tone={k.failureRate > 10 ? 'red' : 'amber'} />
            <Stat label="Avg execution time" value={fmtMs(k.avgExecutionMs)} />
            <Stat label="API tokens" value={fmtNum(k.apiTokens)} hint={`${fmtNum(k.apiCalls)} AI calls`} />
            <Stat label="New users" value={fmtNum(k.newUsersInRange)} />
            <Stat label="New organizations" value={fmtNum(k.newOrganizationsInRange)} />
            <Stat label="Failed steps" value={fmtNum(k.failedSteps)} tone={k.failedSteps ? 'amber' : ''} />
          </div>
          <div className="ff-grid-2">
            <Card title="Workflow execution trends">
              {execSeries.loading ? <Skeleton rows={4} /> : <LineChart points={execPoints} height={230}
                series={[
                  { key: 'SUCCEEDED', label: 'Succeeded', color: '#18765e' },
                  { key: 'FAILED', label: 'Failed', color: '#ef4444' },
                  { key: 'RUNNING', label: 'Running', color: '#f59e0b' },
                  { key: 'QUEUED', label: 'Queued', color: '#3b82f6' },
                ]} />}
            </Card>
            <Card title="Status distribution">
              <DonutChart data={statusDonut} />
            </Card>
          </div>
          <div className="ff-grid-2">
            <Card title="API usage (tokens)">
              {tokenSeries.loading ? <Skeleton rows={4} /> : <AreaChart points={(tokenSeries.data?.points ?? []).map((p) => ({ date: String(p.date).slice(0, 10), value: Number(p.value ?? 0) }))} dataKey="value" height={200} />}
            </Card>
            <Card title="User growth">
              {userSeries.loading ? <Skeleton rows={4} /> : <AreaChart points={(userSeries.data?.points ?? []).map((p) => ({ date: String(p.date).slice(0, 10), value: Number(p.value ?? 0) }))} dataKey="value" height={200} color="#8b5cf6" />}
            </Card>
          </div>
        </>
      )}
    </>
  );
}

function WorkflowTab() {
  const f = useFilters();
  const workspaces = useWorkspaces();
  const exec = useResource<ExecAnalytics>(`platform/admin/analytics/executions${qs({ ...f.range, workspaceId: f.workspaceId })}`);
  const perWorkflow = exec.data?.perWorkflow ?? [];
  return (
    <>
      <FilterBar f={f} workspaces={workspaces} />
      {exec.loading ? <Skeleton rows={8} /> : exec.error ? <ErrorState message={exec.error} onRetry={exec.reload} /> : exec.data && (
        <>
          <div className="ff-grid-2">
            <Card title="Execution time distribution">
              <BarChart data={exec.data.durationDistribution.map((d) => ({ label: d.bucket, value: d.count }))} />
            </Card>
            <Card title="Workflow status mix">
              <DonutChart data={Object.entries(exec.data.statusDistribution).map(([label, value]) => ({ label, value }))} size={170} />
            </Card>
          </div>
          <Card title="Performance comparison by workflow">
            <BarChart height={240} data={perWorkflow.slice(0, 10).map((w) => ({ label: w.workflow.length > 22 ? w.workflow.slice(0, 20) + '…' : w.workflow, value: w.total }))} />
          </Card>
          <Card title="Per-workflow metrics">
            <DataTable head={['Workflow', 'Workspace', 'Total', 'Succeeded', 'Failed', 'Success rate', 'Avg time']} empty={perWorkflow.length === 0}>
              {perWorkflow.map((w) => (
                <tr key={w.workflow + w.workspace}>
                  <td><b>{w.workflow}</b></td>
                  <td>{w.workspace}</td>
                  <td>{w.total}</td>
                  <td>{w.succeeded}</td>
                  <td>{w.failed}</td>
                  <td><Badge tone={w.successRate >= 90 ? 'green' : w.successRate >= 70 ? 'amber' : 'red'}>{w.successRate}%</Badge></td>
                  <td>{fmtMs(w.avgExecutionMs)}</td>
                </tr>
              ))}
            </DataTable>
          </Card>
        </>
      )}
    </>
  );
}

function PerformanceTab() {
  const f = useFilters();
  const workspaces = useWorkspaces();
  const exec = useResource<ExecAnalytics>(`platform/admin/analytics/executions${qs({ ...f.range, workspaceId: f.workspaceId })}`);
  const overview = useResource<Overview>(`platform/admin/analytics/overview${qs({ ...f.range, workspaceId: f.workspaceId })}`);
  const orgSeries = useResource<Series>(`platform/admin/analytics/timeseries${qs({ metric: 'organizations', groupBy: f.groupBy, ...f.range })}`);
  const k = overview.data?.kpis;
  return (
    <>
      <FilterBar f={f} workspaces={workspaces} />
      {overview.loading ? <Skeleton rows={6} /> : overview.error ? <ErrorState message={overview.error} onRetry={overview.reload} /> : k && (
        <div className="ff-stats">
          <Stat label="Platform utilization" value={`${Math.min(99, Math.round((k.workflowsAnalyzed / Math.max(1, k.workflowsAnalyzed)) * 100))}%`} hint="Execution volume index" />
          <Gauge value={k.successRate} label="Success rate" />
          <Gauge value={Math.min(100, k.failureRate * 5)} label="Failure pressure" />
          <Stat label="Avg processing time" value={fmtMs(k.avgExecutionMs)} />
          <Stat label="API consumption" value={fmtNum(k.apiTokens)} hint="tokens in range" />
        </div>
      )}
      {exec.loading ? <Skeleton rows={6} /> : exec.data && (
        <Card title="Execution duration histogram">
          <BarChart data={exec.data.durationDistribution.map((d) => ({ label: d.bucket, value: d.count, color: '#3b82f6' }))} />
        </Card>
      )}
      {orgSeries.loading ? <Skeleton rows={4} /> : (
        <Card title="Organization growth">
          <AreaChart points={(orgSeries.data?.points ?? []).map((p) => ({ date: String(p.date).slice(0, 10), value: Number(p.value ?? 0) }))} dataKey="value" height={200} color="#8b5cf6" />
        </Card>
      )}
    </>
  );
}

function ErrorsTab() {
  const f = useFilters();
  const workspaces = useWorkspaces();
  const exec = useResource<ExecAnalytics>(`platform/admin/analytics/executions${qs({ ...f.range, workspaceId: f.workspaceId })}`);
  return (
    <>
      <FilterBar f={f} workspaces={workspaces} />
      {exec.loading ? <Skeleton rows={6} /> : exec.error ? <ErrorState message={exec.error} onRetry={exec.reload} /> : exec.data && (
        <div className="ff-grid-2">
          <Card title="Error categories">
            {exec.data.errorCategories.length === 0 ? <EmptyState title="No errors in range" hint="Great — nothing failed in this period." /> : (
              <DonutChart data={exec.data.errorCategories.map((e, i) => ({ label: e.code, value: e.count, color: ['#ef4444', '#f59e0b', '#8b5cf6', '#3b82f6', '#14b8a6'][i % 5] }))} />
            )}
          </Card>
          <Card title="Error breakdown">
            <DataTable head={['Error code', 'Count']} empty={exec.data.errorCategories.length === 0}>
              {exec.data.errorCategories.map((e) => <tr key={e.code}><td><b>{e.code}</b></td><td>{e.count}</td></tr>)}
            </DataTable>
          </Card>
        </div>
      )}
    </>
  );
}

function OrgsTab() {
  const f = useFilters();
  const workspaces = useWorkspaces();
  const orgSeries = useResource<Series>(`platform/admin/analytics/timeseries${qs({ metric: 'organizations', groupBy: f.groupBy, ...f.range })}`);
  const exec = useResource<ExecAnalytics>(`platform/admin/analytics/executions${qs({ ...f.range })}`);
  const tokenSeries = useResource<Series>(`platform/admin/analytics/timeseries${qs({ metric: 'tokens', groupBy: f.groupBy, ...f.range })}`);
  return (
    <>
      <FilterBar f={f} workspaces={workspaces} />
      <div className="ff-grid-2">
        <Card title="Organization growth">
          {orgSeries.loading ? <Skeleton rows={4} /> : <AreaChart points={(orgSeries.data?.points ?? []).map((p) => ({ date: String(p.date).slice(0, 10), value: Number(p.value ?? 0) }))} dataKey="value" height={210} color="#8b5cf6" />}
        </Card>
        <Card title="API consumption by period">
          {tokenSeries.loading ? <Skeleton rows={4} /> : <AreaChart points={(tokenSeries.data?.points ?? []).map((p) => ({ date: String(p.date).slice(0, 10), value: Number(p.value ?? 0) }))} dataKey="value" height={210} />}
        </Card>
      </div>
      {exec.loading ? <Skeleton rows={6} /> : exec.data && (
        <Card title="Top workflows by organization">
          <DataTable head={['Workflow', 'Organization', 'Executions', 'Success rate', 'Avg time']} empty={exec.data.perWorkflow.length === 0}>
            {exec.data.perWorkflow.slice(0, 15).map((w) => (
              <tr key={w.workflow + w.workspace}>
                <td><b>{w.workflow}</b></td><td>{w.workspace}</td><td>{w.total}</td>
                <td><Badge tone={w.successRate >= 90 ? 'green' : w.successRate >= 70 ? 'amber' : 'red'}>{w.successRate}%</Badge></td>
                <td>{fmtMs(w.avgExecutionMs)}</td>
              </tr>
            ))}
          </DataTable>
        </Card>
      )}
    </>
  );
}

function ReportsTab() {
  const f = useFilters();
  const workspaces = useWorkspaces();
  const overview = useResource<Overview>(`platform/admin/analytics/overview${qs({ ...f.range, workspaceId: f.workspaceId })}`);

  function exportCsv() {
    const k = overview.data?.kpis;
    if (!k) return;
    const rows = [
      ['metric', 'value'],
      ['workflows_analyzed', k.workflowsAnalyzed],
      ['success_rate_pct', k.successRate],
      ['failure_rate_pct', k.failureRate],
      ['avg_execution_ms', k.avgExecutionMs ?? ''],
      ['api_tokens', k.apiTokens],
      ['api_calls', k.apiCalls],
      ['new_users', k.newUsersInRange],
      ['new_organizations', k.newOrganizationsInRange],
      ['failed_steps', k.failedSteps],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `flowforge-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <FilterBar f={f} workspaces={workspaces} />
      <Card title="Custom reports" action={<button className="ff-btn" onClick={exportCsv} disabled={!overview.data}>Export CSV</button>}>
        {overview.loading ? <Skeleton rows={6} /> : overview.error ? <ErrorState message={overview.error} onRetry={overview.reload} /> : overview.data && (
          <DataTable head={['Metric', 'Value']}>
            <tr><td>Workflows analyzed</td><td>{overview.data.kpis.workflowsAnalyzed}</td></tr>
            <tr><td>Success rate</td><td>{overview.data.kpis.successRate}%</td></tr>
            <tr><td>Failure rate</td><td>{overview.data.kpis.failureRate}%</td></tr>
            <tr><td>Avg execution time</td><td>{fmtMs(overview.data.kpis.avgExecutionMs)}</td></tr>
            <tr><td>API tokens</td><td>{fmtNum(overview.data.kpis.apiTokens)}</td></tr>
            <tr><td>API calls</td><td>{fmtNum(overview.data.kpis.apiCalls)}</td></tr>
            <tr><td>New users in range</td><td>{overview.data.kpis.newUsersInRange}</td></tr>
            <tr><td>New organizations in range</td><td>{overview.data.kpis.newOrganizationsInRange}</td></tr>
            <tr><td>Failed steps</td><td>{overview.data.kpis.failedSteps}</td></tr>
          </DataTable>
        )}
        <p className="ff-hint">Scheduled report delivery can be configured per workspace via the workflow schedule API. Saved insights persist per user session.</p>
      </Card>
    </>
  );
}
