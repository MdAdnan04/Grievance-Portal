'use client';

import { useState } from 'react';
import { useNotifications, useMarkNotificationRead, useMarkAllNotificationsRead } from '@/hooks/use-api';
import { PageLoader } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { formatRelativeTime, cn } from '@/lib/utils';
import { toast } from '@/lib/toast';

export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { data, isLoading } = useNotifications(page, 20, unreadOnly);
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();

  const handleMarkAll = () => {
    markAll.mutate(undefined, {
      onSuccess: () => toast.success('All caught up'),
      onError: () => toast.error('Failed to mark all as read'),
    });
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-secondary-900">Notifications</h1>
        <Button variant="outline" size="sm" onClick={handleMarkAll} loading={markAll.isPending}>
          Mark all read
        </Button>
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => setUnreadOnly(false)}
          className={cn('btn text-sm', !unreadOnly ? 'btn-primary' : 'btn-outline')}
        >
          All
        </button>
        <button
          onClick={() => setUnreadOnly(true)}
          className={cn('btn text-sm', unreadOnly ? 'btn-primary' : 'btn-outline')}
        >
          Unread
        </button>
      </div>

      {isLoading ? (
        <PageLoader />
      ) : data?.notifications?.length ? (
        <div className="space-y-2">
          {data.notifications.map((n) => (
            <button
              key={n.id}
              onClick={() => {
                if (!n.readAt) markRead.mutate(n.id);
              }}
              className={cn(
                'w-full text-left card card-body flex gap-3 hover:shadow-soft transition-shadow',
                !n.readAt && 'bg-primary-50/40 border-primary-200'
              )}
            >
              <div className={cn('h-2.5 w-2.5 rounded-full mt-1.5 flex-shrink-0', n.readAt ? 'bg-transparent' : 'bg-primary-600')} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-secondary-900">{n.title}</p>
                {n.body && <p className="text-sm text-secondary-500 mt-0.5">{n.body}</p>}
                <p className="text-xs text-secondary-400 mt-1">{formatRelativeTime(n.createdAt)}</p>
              </div>
            </button>
          ))}
          {data.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <span className="text-sm text-secondary-500">Page {page} of {data.totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            title="No notifications"
            description="You're all caught up. Updates about your tickets will appear here."
            icon="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </div>
      )}
    </div>
  );
}