import * as Location from 'expo-location';
import { Platform } from 'react-native';

export type LocationErrorCode = 'denied' | 'services_off' | 'unavailable';

export class LocationError extends Error {
  constructor(public code: LocationErrorCode) {
    super(code);
    this.name = 'LocationError';
  }
}

export interface CurrentLocation {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  timestamp: number;
  /** Human-readable address lines (native only; reverse geocoding isn't available on web). */
  address: string[];
}

/** Address lines from a reverse-geocode result, most specific first, without duplicates. */
export function formatAddress(a: Partial<Location.LocationGeocodedAddress> | undefined): string[] {
  if (!a) return [];
  const street = [a.streetNumber, a.street].filter(Boolean).join(' ') || a.name || '';
  const area = [a.district, a.city].filter(Boolean).join(', ');
  const region = [a.region, a.postalCode].filter(Boolean).join(' ');
  const lines = [street, area, region, a.country ?? ''].map((s) => s.trim()).filter(Boolean);
  return lines.filter((l, i) => lines.indexOf(l) === i);
}

/**
 * Asks for foreground ("while using the app") permission and reads the current position.
 * This function only reads the position; callers send it to ERPNext only for an explicit user
 * action (punch-in/out, customer check-in).
 */
export async function getCurrentLocation(): Promise<CurrentLocation> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== Location.PermissionStatus.GRANTED) throw new LocationError('denied');
  if (Platform.OS !== 'web' && !(await Location.hasServicesEnabledAsync())) {
    throw new LocationError('services_off');
  }

  let pos: Location.LocationObject;
  try {
    pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  } catch {
    const last = await Location.getLastKnownPositionAsync().catch(() => null);
    if (!last) throw new LocationError('unavailable');
    pos = last;
  }

  let address: string[] = [];
  if (Platform.OS !== 'web') {
    try {
      const [first] = await Location.reverseGeocodeAsync(pos.coords);
      address = formatAddress(first);
    } catch {
      // Geocoder unavailable or offline: coordinates are still shown.
    }
  }

  return {
    latitude: pos.coords.latitude,
    longitude: pos.coords.longitude,
    accuracy: pos.coords.accuracy ?? null,
    altitude: pos.coords.altitude ?? null,
    timestamp: pos.timestamp,
    address,
  };
}
