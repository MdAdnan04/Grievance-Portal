'use client';

import { cn, getStatusColor, getPriorityColor } from '@/lib/utils';
import type { TicketStatus, TicketPriority } from '@/types';

export function StatusBadge({ status, className }: { status: TicketStatus; className?: string }) {
  return (
    <span className={cn('status-badge', getStatusColor(status), className)}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function PriorityBadge({ priority, className }: { priority: TicketPriority; className?: string }) {
  return (
    <span className={cn('priority-badge', getPriorityColor(priority), className)}>
      {priority}
    </span>
  );
}