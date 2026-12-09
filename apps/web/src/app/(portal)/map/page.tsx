'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useNearbyTickets } from '@/hooks/use-api';
import { useLocation } from '@/hooks/use-location';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/spinner';
import type { Ticket } from '@/types';

const TicketMap = dynamic(() => import('@/components/map/ticket-map'), {
  ssr: false,
  loading: () => <PageLoader />,
});

export default function MapPage() {
  const router = useRouter();
  const { requestLocation } = useLocation();
  const [center, setCenter] = useState({ latitude: 40.7128, longitude: -74.006 });
  const [radius, setRadius] = useState(2000);
  const { data, isLoading } = useNearbyTickets(center.latitude, center.longitude, radius);

  const handleLocate = async () => {
    try {
      const c = await requestLocation();
      setCenter({ latitude: c.latitude, longitude: c.longitude });
    } catch {
      // ignore
    }
  };

  const handleSelect = (ticket: Ticket) => {
    router.push(`/tickets/${ticket.id}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <h1 className="text-2xl font-bold text-secondary-900">Nearby issues</h1>
        <div className="flex items-center gap-2">
          <select
            className="input sm:max-w-[160px]"
            value={radius}
            onChange={(e) => setRadius(Number(e.target.value))}
          >
            <option value={500}>500 m</option>
            <option value={1000}>1 km</option>
            <option value={2000}>2 km</option>
            <option value={5000}>5 km</option>
          </select>
          <Button variant="outline" size="sm" onClick={handleLocate}>
            My location
          </Button>
        </div>
      </div>

      <div className="card overflow-hidden" style={{ height: '70vh' }}>
        {isLoading ? (
          <PageLoader />
        ) : (
          <TicketMap tickets={data || []} center={center} onSelect={handleSelect} />
        )}
      </div>
      <p className="text-xs text-secondary-400">
        {data?.length ?? 0} open issues within {radius >= 1000 ? `${radius / 1000} km` : `${radius} m`}.
      </p>
    </div>
  );
}