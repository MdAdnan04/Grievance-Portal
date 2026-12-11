'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useNotifications, useMarkNotificationRead, useMarkAllNotificationsRead } from '@/hooks/use-api';
import { formatRelativeTime, cn } from '@/lib/utils';

export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { data } = useNotifications(1, 10, false, { refetchInterval: 20000 });
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const notifications = data?.notifications ?? [];
  const unreadCount = data?.unreadCount ?? notifications.filter((n) => !n.readAt).length;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleItemClick = (id: string, ticketId?: string, readAt?: string) => {
    if (!readAt) {
      markRead.mutate(id);
    }
    setOpen(false);
    if (ticketId) {
      router.push(`/tickets/${ticketId}`);
    } else {
      router.push('/notifications');
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative p-1.5 rounded-lg text-secondary-500 hover:text-secondary-700 hover:bg-secondary-100"
        aria-label="Notifications"
      >
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-secondary-200 bg-white shadow-xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-secondary-200 bg-secondary-50">
            <span className="text-sm font-semibold text-secondary-900">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllRead.mutate()}
                className="text-xs font-medium text-primary-600 hover:text-primary-700"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-secondary-100">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-secondary-400">
                No notifications yet.
              </p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleItemClick(n.id, n.ticketId, n.readAt)}
                  className={cn(
                    'w-full text-left px-4 py-3 hover:bg-secondary-50 transition-colors flex gap-3',
                    !n.readAt && 'bg-primary-50/40'
                  )}
                >
                  <span
                    className={cn(
                      'mt-1.5 h-2 w-2 rounded-full flex-shrink-0',
                      !n.readAt ? 'bg-primary-600' : 'bg-transparent'
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-secondary-900 truncate">{n.title}</p>
                    {n.body && (
                      <p className="text-xs text-secondary-600 mt-0.5 line-clamp-2">{n.body}</p>
                    )}
                    <p className="text-[11px] text-secondary-400 mt-1">
                      {formatRelativeTime(n.createdAt)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>

          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="block text-center py-2.5 text-xs font-medium text-primary-600 hover:bg-secondary-50 border-t border-secondary-200"
          >
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
