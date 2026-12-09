'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';

const pickerIcon = L.divIcon({
  className: 'custom-marker',
  html: '<div class="w-8 h-8 rounded-full bg-primary-600 border-2 border-white shadow-lg"></div>',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

interface LocationPickerMapProps {
  value?: { latitude: number; longitude: number } | null;
  onChange: (coords: { latitude: number; longitude: number }) => void;
}

const DEFAULT_CENTER: [number, number] = [40.7128, -74.006];

export default function LocationPickerMap({ value, onChange }: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialCenter: [number, number] = value
      ? [value.latitude, value.longitude]
      : DEFAULT_CENTER;

    const map = L.map(container, { scrollWheelZoom: true }).setView(initialCenter, 13);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    if (value) {
      markerRef.current = L.marker([value.latitude, value.longitude], { icon: pickerIcon }).addTo(map);
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        markerRef.current = L.marker([lat, lng], { icon: pickerIcon }).addTo(map);
      }
      onChangeRef.current({ latitude: lat, longitude: lng });
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !value) return;

    if (markerRef.current) {
      markerRef.current.setLatLng([value.latitude, value.longitude]);
    } else {
      markerRef.current = L.marker([value.latitude, value.longitude], { icon: pickerIcon }).addTo(map);
    }
    map.panTo([value.latitude, value.longitude]);
  }, [value?.latitude, value?.longitude]);

  return <div ref={containerRef} style={{ height: '100%', width: '100%' }} />;
}
