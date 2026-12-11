'use client';

import { useState } from 'react';
import {
  useDashboardOverview,
  useDepartmentScorecard,
  useRepeatFailures,
  useAuditLogs,
  usePriorityKeywords,
  useCreatePriorityKeyword,
  useDeletePriorityKeyword,
} from '@/hooks/use-api';
import { useRole } from '@/hooks/use-role';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/utils';
import { toast } from '@/lib/toast';
import { useConfirmRepeatFailure } from '@/hooks/use-api';

export default function DashboardPage() {
  const { isAuditor, isAdmin, isDeptHead, canManage } = useRole();
  const { data, isLoading } = useDashboardOverview();
  const [tab, setTab] = useState<'overview' | 'scorecard' | 'repeat' | 'audit' | 'keywords'>('overview');

  const showScorecard = isDeptHead || isAuditor || isAdmin;
  const showRepeat = isAuditor || isAdmin;
  const showAudit = isAuditor || isAdmin;
  const showKeywords = isDeptHead || isAuditor || isAdmin;

  if (!canManage && !isAuditor) {
    return (
      <div className="card">
        <EmptyState title="Access restricted" description="Analytics are available to staff and auditors." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-secondary-900">Analytics</h1>

      <div className="flex flex-wrap gap-2">
        <TabButton active={tab === 'overview'} onClick={() => setTab('overview')}>Overview</TabButton>
        {showScorecard && <TabButton active={tab === 'scorecard'} onClick={() => setTab('scorecard')}>Scorecard</TabButton>}
        {showRepeat && <TabButton active={tab === 'repeat'} onClick={() => setTab('repeat')}>Repeat failures</TabButton>}
        {showAudit && <TabButton active={tab === 'audit'} onClick={() => setTab('audit')}>Audit logs</TabButton>}
        {showKeywords && <TabButton active={tab === 'keywords'} onClick={() => setTab('keywords')}>Priority Keywords</TabButton>}
      </div>

      {tab === 'overview' && (
        isLoading ? <PageLoader /> : data ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Stat label="Total tickets" value={data.stats.totalTickets} />
              <Stat label="Open" value={data.stats.openTickets} />
              <Stat label="Triage queue" value={data.stats.triageQueue} />
              <Stat label="SLA breaches" value={data.stats.slaBreaches} danger />
              <Stat label="Pending verification" value={data.stats.pendingVerification} />
              <Stat label="Closed today" value={data.stats.closedToday} />
              <Stat label="Avg resolution (h)" value={data.stats.avgResolutionHours} />
              <Stat label="Assigned to me" value={data.stats.assignedToMe} />
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <BreakdownCard title="By status" data={data.byStatus} />
              <BreakdownCard title="By priority" data={data.byPriority} />
            </div>

            {data.byCategory?.length > 0 && (
              <div className="card card-body">
                <h2 className="text-sm font-semibold text-secondary-900 mb-3">Top categories</h2>
                <div className="space-y-2">
                  {data.byCategory.slice(0, 8).map((c: any) => (
                    <div key={c.categoryId} className="flex items-center justify-between text-sm">
                      <span className="text-secondary-600">{c.name}</span>
                      <span className="font-medium text-secondary-900">{c.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null
      )}

      {tab === 'scorecard' && <ScorecardTab />}
      {tab === 'repeat' && <RepeatFailuresTab />}
      {tab === 'audit' && <AuditLogsTab />}
      {tab === 'keywords' && <PriorityKeywordsTab />}
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
        active ? 'bg-primary-600 text-white' : 'bg-white text-secondary-600 border border-secondary-200 hover:bg-secondary-50'
      }`}
    >
      {children}
    </button>
  );
}

function Stat({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return (
    <div className="card card-body">
      <p className="text-sm text-secondary-500">{label}</p>
      <p className={`text-2xl font-bold mt-1 ${danger ? 'text-danger-600' : 'text-secondary-900'}`}>{value ?? 0}</p>
    </div>
  );
}

function BreakdownCard({ title, data }: { title: string; data: Record<string, number> }) {
  const entries = Object.entries(data || {});
  return (
    <div className="card card-body">
      <h2 className="text-sm font-semibold text-secondary-900 mb-3">{title}</h2>
      {entries.length ? (
        <div className="space-y-2">
          {entries.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between text-sm">
              <span className="text-secondary-600">{k.replace(/_/g, ' ')}</span>
              <span className="font-medium text-secondary-900">{v}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-secondary-400">No data</p>
      )}
    </div>
  );
}

function ScorecardTab() {
  const { data, isLoading } = useDepartmentScorecard();
  if (isLoading) return <PageLoader />;
  return (
    <div className="space-y-3">
      {data?.scorecards?.length ? data.scorecards.map((s: any) => (
        <div key={s.department.id} className="card card-body">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-secondary-900">{s.department.name}</h3>
            <span className="badge badge-primary">Score {s.score?.overallScore?.toFixed(1) ?? '—'}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 text-sm">
            <MiniStat label="Tickets" value={s.score?.totalTickets} />
            <MiniStat label="SLA compliance" value={`${((s.score?.slaComplianceRate || 0) * 100).toFixed(0)}%`} />
            <MiniStat label="Repeat failures" value={s.score?.repeatFailureCount} />
            <MiniStat label="Penalty" value={s.score?.repeatFailurePenalty} />
          </div>
        </div>
      )) : (
        <div className="card"><EmptyState title="No scorecards" description="No department data for this period." /></div>
      )}
    </div>
  );
}

function RepeatFailuresTab() {
  const { data, isLoading } = useRepeatFailures(1, 20);
  const confirm = useConfirmRepeatFailure();
  if (isLoading) return <PageLoader />;
  return (
    <div className="space-y-3">
      {data?.repeatFailures?.length ? data.repeatFailures.map((rf: any) => (
        <div key={rf.id} className="card card-body">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-secondary-900">
                {rf.originalTicket?.title} → {rf.newTicket?.title}
              </p>
              <p className="text-xs text-secondary-400 mt-1">
                {rf.distanceMeters}m apart · {rf.daysBetween} days · similarity {(rf.semanticSimilarity * 100).toFixed(0)}%
              </p>
            </div>
            {rf.isConfirmed ? (
              <span className="badge badge-danger">Confirmed +{rf.penaltyPoints}</span>
            ) : (
              <Button
                size="sm"
                variant="danger"
                loading={confirm.isPending}
                onClick={() =>
                  confirm.mutate(
                    { id: rf.id, penaltyPoints: 10 },
                    {
                      onSuccess: () => toast.success('Repeat failure confirmed'),
                      onError: () => toast.error('Failed to confirm'),
                    }
                  )
                }
              >
                Confirm
              </Button>
            )}
          </div>
        </div>
      )) : (
        <div className="card"><EmptyState title="No repeat failures" description="No repeat failure incidents detected." /></div>
      )}
    </div>
  );
}

function AuditLogsTab() {
  const { data, isLoading } = useAuditLogs(1, 50);
  if (isLoading) return <PageLoader />;
  return (
    <div className="card overflow-x-auto">
      {data?.logs?.length ? (
        <table className="w-full text-sm">
          <thead className="bg-secondary-50 text-secondary-500 text-left">
            <tr>
              <th className="px-4 py-3 font-medium">User</th>
              <th className="px-4 py-3 font-medium">Action</th>
              <th className="px-4 py-3 font-medium">Resource</th>
              <th className="px-4 py-3 font-medium">When</th>
            </tr>
          </thead>
          <tbody>
            {data.logs.map((l: any) => (
              <tr key={l.id} className="border-t border-secondary-100">
                <td className="px-4 py-3 text-secondary-700">{l.user?.name || 'System'}</td>
                <td className="px-4 py-3 text-secondary-700">{l.action}</td>
                <td className="px-4 py-3 text-secondary-500">{l.resourceType}</td>
                <td className="px-4 py-3 text-secondary-400">{formatDateTime(l.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <EmptyState title="No audit logs" description="No activity recorded yet." />
      )}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: any }) {
  return (
    <div>
      <p className="text-xs text-secondary-400">{label}</p>
      <p className="text-sm font-medium text-secondary-800 mt-0.5">{value ?? '—'}</p>
    </div>
  );
}

function PriorityKeywordsTab() {
  const { data, isLoading } = usePriorityKeywords();
  const createKw = useCreatePriorityKeyword();
  const deleteKw = useDeletePriorityKeyword();
  const [keyword, setKeyword] = useState('');
  const [priority, setPriority] = useState<'CRITICAL' | 'HIGH' | 'STANDARD' | 'LOW'>('CRITICAL');

  if (isLoading) return <PageLoader />;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyword.trim()) return;
    createKw.mutate(
      { keyword: keyword.trim(), priority },
      {
        onSuccess: () => {
          toast.success('Keyword added');
          setKeyword('');
        },
        onError: (err: any) => toast.error('Failed', err?.response?.data?.error || err.message),
      }
    );
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAdd} className="card card-body flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <label className="label">Hazard Keyword / Phrase</label>
          <input
            className="input"
            placeholder="e.g. broken live electrical wire"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="label">Priority</label>
          <select
            className="input"
            value={priority}
            onChange={(e) => setPriority(e.target.value as any)}
          >
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="STANDARD">STANDARD</option>
            <option value="LOW">LOW</option>
          </select>
        </div>
        <Button type="submit" loading={createKw.isPending}>
          Add Keyword
        </Button>
      </form>

      <div className="card divide-y divide-secondary-100">
        {data?.keywords?.length ? (
          data.keywords.map((kw) => (
            <div key={kw.id} className="flex items-center justify-between px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="font-medium text-sm text-secondary-900">{kw.keyword}</span>
                <span className="badge badge-primary">{kw.priority}</span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  deleteKw.mutate(kw.id, {
                    onSuccess: () => toast.success('Keyword removed'),
                  })
                }
              >
                Remove
              </Button>
            </div>
          ))
        ) : (
          <EmptyState title="No keywords" description="Add hazard keywords to auto-prioritize urgent tickets." />
        )}
      </div>
    </div>
  );
}