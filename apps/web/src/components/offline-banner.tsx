'use client';

import { useEffect, useState } from 'react';
import { useOfflineStore } from '@/lib/stores';

export function OfflineBanner() {
  const [mounted, setMounted] = useState(false);
  const isOnline = useOfflineStore((s) => s.isOnline);
  const setOnline = useOfflineStore((s) => s.setOnline);

  useEffect(() => {
    setMounted(true);
    setOnline(navigator.onLine);

    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setOnline]);

  if (!mounted || isOnline) return null;

  return (
    <div className="offline-banner">
      <span className="text-sm font-medium">
        You are offline. Changes will sync when you reconnect.
      </span>
    </div>
  );
}