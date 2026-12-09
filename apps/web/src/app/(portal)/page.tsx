'use client';

import Link from 'next/link';
import { useTickets, useTicketStats } from '@/hooks/use-api';
import { useAuthStore } from '@/lib/stores';
import { useRole } from '@/hooks/use-role';
import { TicketCard } from '@/components/ticket/ticket-card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageLoader } from '@/components/ui/spinner';
import { Button } from '@/components/ui/button';

export default function HomePage() {
  const user = useAuthStore((s) => s.user);
  const { isCitizen, isStaff } = useRole();
  const { data, isLoading } = useTickets({ page: 1, limit: 5 });
  const { data: stats } = useTicketStats({ enabled: isStaff });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-secondary-900">
            Welcome back, {user?.name}
          </h1>
          <p className="text-sm text-secondary-500 mt-1">
            {isCitizen
              ? 'Report a civic issue or track your existing tickets.'
              : 'Here is what is happening across your department.'}
          </p>
        </div>
        {isCitizen && (
          <Link href="/tickets/new">
            <Button>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              Report an issue
            </Button>
          </Link>
        )}
      </div>

      {isStaff && stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Open tickets" value={stats.openTickets} />
          <StatCard label="Triage queue" value={stats.triageQueue} />
          <StatCard label="Awaiting verification" value={stats.pendingVerification} />
          <StatCard label="SLA breaches" value={stats.slaBreaches} danger />
        </div>
      )}

      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-secondary-900">Recent tickets</h2>
          <Link href="/tickets" className="text-sm text-primary-600 hover:text-primary-700">
            View all
          </Link>
        </div>
        {isLoading ? (
          <PageLoader />
        ) : data?.tickets?.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {data.tickets.map((t) => (
              <TicketCard key={t.id} ticket={t} />
            ))}
          </div>
        ) : (
          <div className="card">
            <EmptyState
              title="No tickets yet"
              description="Tickets you report or are assigned to will appear here."
              icon="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
              action={
                isCitizen ? (
                  <Link href="/tickets/new">
                    <Button size="sm">Report your first issue</Button>
                  </Link>
                ) : undefined
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return (
    <div className="card card-body">
      <p className="text-sm text-secondary-500">{label}</p>
      <p className={`text-2xl font-bold mt-1 ${danger ? 'text-danger-600' : 'text-secondary-900'}`}>
        {value ?? 0}
      </p>
    </div>
  );
}