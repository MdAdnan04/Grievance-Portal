'use client';

import Link from 'next/link';
import type { Ticket } from '@/types';
import { StatusBadge, PriorityBadge } from '@/components/ui/badge';
import { formatRelativeTime } from '@/lib/utils';
import { useAuthStore } from '@/lib/stores';
import { useRole } from '@/hooks/use-role';

export function TicketCard({ ticket }: { ticket: Ticket }) {
  const thumbnail = ticket.media?.[0];
  const user = useAuthStore((s) => s.user);
  const { isCitizen } = useRole();

  const closureLabel =
    ticket.status === 'CLOSED'
      ? ticket.closedByOverride
        ? 'Closed by Admin'
        : isCitizen || (user?.id && user.id === ticket.closedById)
          ? 'Closed by you'
          : 'Closed by user'
      : null;

  return (
    <Link
      href={`/tickets/${ticket.id}`}
      className="block bg-white rounded-xl border border-secondary-200 shadow-card hover:shadow-soft transition-shadow overflow-hidden"
    >
      <div className="flex gap-4 p-4">
        {thumbnail && (
          <div className="h-20 w-20 rounded-lg overflow-hidden bg-secondary-100 flex-shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`https://placehold.co/80x80/e2e8f0/64748b?text=IMG`}
              alt=""
              className="h-full w-full object-cover"
            />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold text-secondary-900 truncate">
              {ticket.title}
            </h3>
            <PriorityBadge priority={ticket.priority} />
          </div>
          <p className="text-xs text-secondary-400 mt-0.5">
            #{ticket.ticketNumber} · {ticket.department?.name || 'Unassigned'}
          </p>
          {ticket.description && (
            <p className="text-sm text-secondary-500 mt-1 line-clamp-2">{ticket.description}</p>
          )}
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <StatusBadge status={ticket.status} />
            {closureLabel && (
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  ticket.closedByOverride
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {closureLabel}
              </span>
            )}
            {ticket.isRepeated && (
              <span className="inline-flex items-center rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-medium text-purple-800">
                Repeated Issue
              </span>
            )}
            {ticket.matchedKeyword && (
              <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-800">
                Hazard: {ticket.matchedKeyword}
              </span>
            )}
            <span className="text-xs text-secondary-400">
              {formatRelativeTime(ticket.createdAt)}
            </span>
            {!!ticket._count?.reporters && ticket._count.reporters > 1 && (
              <span className="text-xs text-secondary-400">
                · {ticket._count.reporters} reports
              </span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}