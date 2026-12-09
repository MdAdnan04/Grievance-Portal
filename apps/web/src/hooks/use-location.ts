import { useState, useCallback, useEffect } from 'react';
import type { Coordinates } from '@/types';

interface LocationState {
  coordinates: Coordinates | null;
  error: string | null;
  loading: boolean;
  permission: PermissionState | 'unsupported';
}

interface UseLocationOptions {
  enableHighAccuracy?: boolean;
  timeout?: number;
  maximumAge?: number;
  watch?: boolean;
}

export function useLocation(options: UseLocationOptions = {}) {
  const { enableHighAccuracy = true, timeout = 10000, maximumAge = 0, watch = false } = options;
  
  const [state, setState] = useState<LocationState>({
    coordinates: null,
    error: null,
    loading: false,
    permission: 'unsupported',
  });

  const checkPermission = useCallback(async () => {
    if (!('permissions' in navigator)) {
      setState(prev => ({ ...prev, permission: 'unsupported' }));
      return;
    }
    
    try {
      const permission = await navigator.permissions.query({ name: 'geolocation' });
      setState(prev => ({ ...prev, permission: permission.state }));
      
      permission.addEventListener('change', () => {
        setState(prev => ({ ...prev, permission: permission.state }));
      });
    } catch {
      setState(prev => ({ ...prev, permission: 'unsupported' }));
    }
  }, []);

  const getCurrentPosition = useCallback((): Promise<Coordinates> => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation is not supported'));
        return;
      }

      setState(prev => ({ ...prev, loading: true, error: null }));

      navigator.geolocation.getCurrentPosition(
        (position) => {
          const coords: Coordinates = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          };
          setState(prev => ({ ...prev, coordinates: coords, loading: false }));
          resolve(coords);
        },
        (error) => {
          let message = 'Failed to get location';
          switch (error.code) {
            case error.PERMISSION_DENIED:
              message = 'Location permission denied';
              break;
            case error.POSITION_UNAVAILABLE:
              message = 'Location unavailable';
              break;
            case error.TIMEOUT:
              message = 'Location request timed out';
              break;
          }
          setState(prev => ({ ...prev, error: message, loading: false }));
          reject(new Error(message));
        },
        { enableHighAccuracy, timeout, maximumAge }
      );
    });
  }, [enableHighAccuracy, timeout, maximumAge]);

  const watchPosition = useCallback(() => {
    if (!navigator.geolocation) {
      setState(prev => ({ ...prev, error: 'Geolocation is not supported' }));
      return 0;
    }

    setState(prev => ({ ...prev, loading: true, error: null }));

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const coords: Coordinates = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        };
        setState(prev => ({ ...prev, coordinates: coords, loading: false }));
      },
      (error) => {
        let message = 'Failed to watch location';
        switch (error.code) {
          case error.PERMISSION_DENIED:
            message = 'Location permission denied';
            break;
          case error.POSITION_UNAVAILABLE:
            message = 'Location unavailable';
            break;
          case error.TIMEOUT:
            message = 'Location request timed out';
            break;
        }
        setState(prev => ({ ...prev, error: message, loading: false }));
      },
      { enableHighAccuracy, timeout, maximumAge }
    );

    return watchId;
  }, [enableHighAccuracy, timeout, maximumAge]);

  const clearWatch = useCallback((watchId: number) => {
    navigator.geolocation.clearWatch(watchId);
  }, []);

  const requestLocation = useCallback(async () => {
    await checkPermission();
    return getCurrentPosition();
  }, [checkPermission, getCurrentPosition]);

  useEffect(() => {
    checkPermission();
    
    if (watch) {
      const watchId = watchPosition();
      return () => clearWatch(watchId);
    }
  }, [checkPermission, watch, watchPosition, clearWatch]);

  return {
    ...state,
    requestLocation,
    getCurrentPosition,
    watchPosition,
    clearWatch,
  };
}

export function useMapCenter(defaultCenter: Coordinates = { latitude: 40.7128, longitude: -74.0060 }) {
  const [center, setCenter] = useState<Coordinates>(defaultCenter);
  const [zoom, setZoom] = useState(13);

  const panTo = useCallback((coordinates: Coordinates, zoomLevel = 15) => {
    setCenter(coordinates);
    setZoom(zoomLevel);
  }, []);

  const fitBounds = useCallback((bounds: [[number, number], [number, number]]) => {
    // This would be used with Leaflet map reference
    console.log('Fit bounds:', bounds);
  }, []);

  return { center, zoom, setCenter, setZoom, panTo, fitBounds };
}