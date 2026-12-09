import { useEffect, useCallback } from 'react';
import { useOfflineStore } from '@/lib/stores';
import { openDB, DBSchema, IDBPDatabase } from 'idb';

interface CivicPortalDB extends DBSchema {
  offlineQueue: {
    key: string;
    value: {
      id: string;
      type: 'CREATE_TICKET' | 'FIELD_PROOF' | 'VERIFICATION' | 'MEDIA_UPLOAD';
      payload: any;
      timestamp: number;
      retries: number;
      synced: boolean;
    };
    indexes: { 'by-type': string; 'by-synced': string };
  };
  cachedTickets: {
    key: string;
    value: {
      id: string;
      data: any;
      timestamp: number;
    };
  };
  cachedMapData: {
    key: string;
    value: {
      id: string;
      bounds: string;
      data: any;
      timestamp: number;
    };
  };
}

let dbInstance: IDBPDatabase<CivicPortalDB> | null = null;

export async function getDB(): Promise<IDBPDatabase<CivicPortalDB>> {
  if (dbInstance) return dbInstance;
  
  dbInstance = await openDB<CivicPortalDB>('civic-portal', 1, {
    upgrade(db) {
      const queueStore = db.createObjectStore('offlineQueue', { keyPath: 'id' });
      queueStore.createIndex('by-type', 'type');
      queueStore.createIndex('by-synced', 'synced');
      
      db.createObjectStore('cachedTickets', { keyPath: 'id' });
      db.createObjectStore('cachedMapData', { keyPath: 'id' });
    },
  });
  
  return dbInstance;
}

export function useOfflineSync() {
  const { isOnline, pendingActions, setOnline, addPendingAction, clearPendingActions } = useOfflineStore();

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    
    setOnline(navigator.onLine);
    
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setOnline]);

  const queueAction = useCallback(async (type: 'CREATE_TICKET' | 'FIELD_PROOF' | 'VERIFICATION' | 'MEDIA_UPLOAD', payload: any) => {
    const action = {
      id: crypto.randomUUID(),
      type,
      payload,
      timestamp: Date.now(),
      retries: 0,
      synced: false,
    };
    
    addPendingAction(action);
    
    const db = await getDB();
    await db.add('offlineQueue', action);
    
    if (isOnline) {
      await processQueue();
    }
  }, [addPendingAction, isOnline]);

  const processQueue = useCallback(async () => {
    const db = await getDB();
    const pending = (await db.getAll('offlineQueue')).filter((a) => !a.synced);
    
    for (const action of pending) {
      try {
        // Process based on action type
        switch (action.type) {
          case 'CREATE_TICKET':
            // await api.post('/tickets', action.payload);
            break;
          case 'FIELD_PROOF':
            // await api.post('/tickets/field-proof', action.payload);
            break;
          case 'VERIFICATION':
            // await api.post(`/tickets/${action.payload.ticketId}/verify`, action.payload);
            break;
          case 'MEDIA_UPLOAD':
            // Handle media upload confirmation
            break;
        }
        
        await db.put('offlineQueue', { ...action, synced: true });
      } catch (error) {
        console.error('Failed to sync action:', action.id, error);
        if (action.retries >= 3) {
          await db.put('offlineQueue', { ...action, retries: action.retries + 1 });
        }
      }
    }
    
    const stillPending = (await db.getAll('offlineQueue')).filter((a) => !a.synced);
    if (stillPending.length === 0) {
      clearPendingActions();
    }
  }, [clearPendingActions]);

  const cacheTicket = useCallback(async (id: string, data: any) => {
    const db = await getDB();
    await db.put('cachedTickets', { id, data, timestamp: Date.now() });
  }, []);

  const getCachedTicket = useCallback(async (id: string) => {
    const db = await getDB();
    return db.get('cachedTickets', id);
  }, []);

  const cacheMapData = useCallback(async (bounds: string, data: any) => {
    const db = await getDB();
    await db.put('cachedMapData', { id: bounds, bounds, data, timestamp: Date.now() });
  }, []);

  const getCachedMapData = useCallback(async (bounds: string) => {
    const db = await getDB();
    return db.get('cachedMapData', bounds);
  }, []);

  useEffect(() => {
    if (isOnline && pendingActions.length > 0) {
      processQueue();
    }
  }, [isOnline, pendingActions.length, processQueue]);

  return {
    isOnline,
    queueAction,
    processQueue,
    cacheTicket,
    getCachedTicket,
    cacheMapData,
    getCachedMapData,
    pendingCount: pendingActions.length,
  };
}

export function useServiceWorker() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then((registration) => {
        console.log('SW registered:', registration.scope);
        
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (newWorker) {
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                // New version available
                if (confirm('New version available. Reload?')) {
                  window.location.reload();
                }
              }
            });
          }
        });
      }).catch((error) => {
        console.log('SW registration failed:', error);
      });
    }
  }, []);
}