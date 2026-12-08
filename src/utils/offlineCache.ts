import type { CountryCitiesResponse, TempUnit, WeatherBundle } from '../types/weather';
import type { TVDisplayScale } from './tvDisplay';
import { PRESET_CITIES, createOfflineSeedBundle } from './weatherLogic';

const WEATHER_CACHE_KEY = 'avidan_wx_cache_v1';
const COUNTRY_CITIES_CACHE_KEY = 'avidan_country_cities_v1';
const LAST_LOCATION_KEY = 'avidan_last_location_v1';
const PREFS_KEY = 'avidan_wx_prefs_v1';
const CLIENT_FRESH_TTL_MS = 15 * 60 * 1000; // 15 minutes
const CLIENT_STALE_MAX_MS = 7 * 24 * 60 * 60 * 1000; // 7 days offline retention

interface StoredEntry {
  savedAt: number;
  bundle: WeatherBundle;
}

function coordKey(lat: number, lon: number): string {
  return `${lat.toFixed(3)},${lon.toFixed(3)}`;
}

function readCacheMap(): Record<string, StoredEntry> {
  try {
    const raw = window.localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoredEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCacheMap(map: Record<string, StoredEntry>): void {
  try {
    const entries = Object.entries(map)
      .sort((a, b) => b[1].savedAt - a[1].savedAt)
      .slice(0, 25);
    window.localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getCachedWeather(lat: number, lon: number): { bundle: WeatherBundle; isFresh: boolean } | null {
  if (typeof window === 'undefined') return null;
  const map = readCacheMap();
  const entry = map[coordKey(lat, lon)];
  if (!entry) return null;

  const age = Date.now() - entry.savedAt;
  if (age > CLIENT_STALE_MAX_MS) return null;

  return {
    bundle: entry.bundle,
    isFresh: age <= CLIENT_FRESH_TTL_MS,
  };
}

export function saveCachedWeather(bundle: WeatherBundle): void {
  if (typeof window === 'undefined') return;
  const map = readCacheMap();
  map[coordKey(bundle.lat, bundle.lon)] = {
    savedAt: Date.now(),
    bundle,
  };
  writeCacheMap(map);
}

export function seedInitialOfflineCache(): void {
  if (typeof window === 'undefined') return;
  const map = readCacheMap();
  let updated = false;
  for (const city of PRESET_CITIES) {
    const key = coordKey(city.lat, city.lon);
    if (!map[key]) {
      map[key] = {
        savedAt: Date.now() - CLIENT_FRESH_TTL_MS - 1000, // stale baseline so live fetch runs when online
        bundle: createOfflineSeedBundle(city.lat, city.lon, city.name, city.region),
      };
      updated = true;
    }
  }
  if (updated) {
    writeCacheMap(map);
  }
}

export function getAllCachedLocations(): Array<{ name: string; region: string; lat: number; lon: number; savedAt: number }> {
  if (typeof window === 'undefined') return [];
  const map = readCacheMap();
  return Object.values(map)
    .map((entry) => ({
      name: entry.bundle.locationName,
      region: entry.bundle.regionLabel,
      lat: entry.bundle.lat,
      lon: entry.bundle.lon,
      savedAt: entry.savedAt,
    }))
    .sort((a, b) => b.savedAt - a.savedAt);
}

export function saveLastLocation(lat: number, lon: number, name: string, region: string): void {
  try {
    window.localStorage.setItem(LAST_LOCATION_KEY, JSON.stringify({ lat, lon, name, region }));
  } catch {
    // ignore
  }
}

export function loadLastLocation(): { lat: number; lon: number; name: string; region: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lat: number; lon: number; name: string; region: string };
    if (typeof parsed.lat === 'number' && typeof parsed.lon === 'number') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export interface UserPrefs {
  unit: TempUnit;
  reducedMotion: boolean;
  tvMode: boolean;
  tvScale: TVDisplayScale;
}

const VALID_SCALES: TVDisplayScale[] = ['auto', 'tv55', 'tv75', 'tv100'];

export function loadUserPrefs(): UserPrefs {
  const systemReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) {
      return {
        unit: 'C',
        reducedMotion: Boolean(systemReduced),
        tvMode: false,
        tvScale: 'auto',
      };
    }
    const parsed = JSON.parse(raw) as Partial<UserPrefs>;
    return {
      unit: parsed.unit === 'F' ? 'F' : 'C',
      reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : Boolean(systemReduced),
      tvMode: typeof parsed.tvMode === 'boolean' ? parsed.tvMode : false,
      tvScale: parsed.tvScale && VALID_SCALES.includes(parsed.tvScale) ? parsed.tvScale : 'auto',
    };
  } catch {
    return {
      unit: 'C',
      reducedMotion: Boolean(systemReduced),
      tvMode: false,
      tvScale: 'auto',
    };
  }
}

export function saveUserPrefs(prefs: UserPrefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

interface StoredCountryEntry {
  savedAt: number;
  data: CountryCitiesResponse;
}

export function getCachedCountryCities(countryKey: string): { data: CountryCitiesResponse; isFresh: boolean } | null {
  if (typeof window === 'undefined' || !countryKey.trim()) return null;
  try {
    const raw = window.localStorage.getItem(COUNTRY_CITIES_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, StoredCountryEntry>;
    const entry = map?.[countryKey.trim().toLowerCase()];
    if (!entry) return null;
    const age = Date.now() - entry.savedAt;
    if (age > CLIENT_STALE_MAX_MS) return null;
    return { data: entry.data, isFresh: age <= CLIENT_FRESH_TTL_MS };
  } catch {
    return null;
  }
}

export function saveCachedCountryCities(countryKey: string, data: CountryCitiesResponse): void {
  if (typeof window === 'undefined' || !countryKey.trim()) return;
  try {
    const raw = window.localStorage.getItem(COUNTRY_CITIES_CACHE_KEY);
    const map: Record<string, StoredCountryEntry> = raw ? JSON.parse(raw) : {};
    map[countryKey.trim().toLowerCase()] = { savedAt: Date.now(), data };
    const entries = Object.entries(map)
      .sort((a, b) => b[1].savedAt - a[1].savedAt)
      .slice(0, 15);
    window.localStorage.setItem(COUNTRY_CITIES_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore storage quota errors
  }
}
