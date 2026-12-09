'use client';

import { useEffect, useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import L from 'leaflet';
import type { Ticket } from '@/types';
import { StatusBadge, PriorityBadge } from '@/components/ui/badge';
import { formatRelativeTime } from '@/lib/utils';

const markerIcon = L.divIcon({
  className: 'custom-marker',
  html: '<div class="w-8 h-8 rounded-full bg-primary-600 border-2 border-white shadow-lg"></div>',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

interface TicketMapProps {
  tickets: Ticket[];
  center: { latitude: number; longitude: number };
  zoom?: number;
  onSelect?: (ticket: Ticket) => void;
}

export default function TicketMap({ tickets, center, zoom = 13, onSelect }: TicketMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = L.map(container, { scrollWheelZoom: true }).setView(
      [center.latitude, center.longitude],
      zoom
    );

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    return () => {
      markersLayer.clearLayers();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    mapRef.current?.setView([center.latitude, center.longitude], zoom);
  }, [center.latitude, center.longitude, zoom]);

  useEffect(() => {
    const markersLayer = markersLayerRef.current;
    if (!markersLayer) return;

    markersLayer.clearLayers();

    tickets.forEach((t) => {
      const [lng, lat] = t.location?.coordinates || [0, 0];
      if (!lat || !lng) return;

      const popupHtml = renderToStaticMarkup(
        <div className="min-w-[180px]">
          <p className="text-xs text-secondary-400">#{t.ticketNumber}</p>
          <p className="text-sm font-semibold text-secondary-900 mt-0.5">{t.title}</p>
          <div className="flex items-center gap-2 mt-2">
            <StatusBadge status={t.status} />
            <PriorityBadge priority={t.priority} />
          </div>
          <p className="text-xs text-secondary-400 mt-2">{formatRelativeTime(t.createdAt)}</p>
        </div>
      );

      const marker = L.marker([lat, lng], { icon: markerIcon })
        .bindPopup(popupHtml)
        .on('click', () => onSelect?.(t));

      markersLayer.addLayer(marker);
    });
  }, [tickets, onSelect]);

  return <div ref={containerRef} style={{ height: '100%', width: '100%' }} />;
}
