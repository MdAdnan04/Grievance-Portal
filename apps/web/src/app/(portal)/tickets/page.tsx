'use client';

import { useState } from 'react';
import { useTickets } from '@/hooks/use-api';
import { useTicketStore } from '@/lib/stores';
import { TicketCard } from '@/components/ticket/ticket-card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageLoader } from '@/components/ui/spinner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const STATUSES = [
  'SUBMITTED', 'ROUTED', 'TRIAGE_QUEUE', 'ASSIGNED', 'IN_PROGRESS',
  'PENDING_FIELD_PROOF', 'PENDING_CITIZEN_VERIFICATION', 'DISPUTED', 'CLOSED', 'CANCELLED',
];

export default function TicketsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const setTickets = useTicketStore((s) => s.setTickets);

  const { data, isLoading } = useTickets({
    page,
    limit: 20,
    status: status || undefined,
  });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-secondary-900">Tickets</h1>

      <div className="flex flex-col sm:flex-row gap-3">
        <Input
          placeholder="Search tickets..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-xs"
        />
        <select
          className="input sm:max-w-[200px]"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <PageLoader />
      ) : data?.tickets?.length ? (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {data.tickets
              .filter((t) =>
                search
                  ? t.title.toLowerCase().includes(search.toLowerCase()) ||
                    t.ticketNumber.toLowerCase().includes(search.toLowerCase())
                  : true
              )
              .map((t) => (
                <TicketCard key={t.id} ticket={t} />
              ))}
          </div>
          {data.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <span className="text-sm text-secondary-500">
                Page {page} of {data.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="card">
          <EmptyState
            title="No tickets found"
            description="Try adjusting your filters, or report a new issue."
            icon="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
          />
        </div>
      )}
    </div>
  );
}