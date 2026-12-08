import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import type {
  CountryCitiesResponse,
  CountryCitySummary,
  DailyForecastItem,
  HourlyForecastItem,
  ResearchCitation,
  ResearchStatusResponse,
  ResearchStepItem,
  WeatherBundle,
  WeatherConditionKind,
} from './src/types/weather';
import {
  PRESET_CITIES,
  createOfflineSeedBundle,
  deduplicateCountryCities,
  generateSummarySentence,
  identifySignificantWeatherChange,
  mapWmoCodeToCondition,
} from './src/utils/weatherLogic';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const TILE_CACHE_TTL_MS = 60 * 60 * 1000; // max 1 hour
const COUNTRY_PLACES_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

interface ResolvedLoc {
  name: string;
  region: string;
  countryName?: string;
  countryCode?: string;
}

interface CountryPlaceCandidate {
  name: string;
  region: string;
  countryName: string;
  countryCode: string;
  lat: number;
  lon: number;
}

const weatherCache = new Map<string, CacheEntry<WeatherBundle>>();
const tileCache = new Map<string, CacheEntry<Buffer>>();
const countryPlacesCache = new Map<string, CacheEntry<CountryPlaceCandidate[]>>();
const countryWeatherCache = new Map<string, CacheEntry<CountryCitiesResponse>>();
let placesSearchHaltedUntil = 0;
let rainviewerCache: CacheEntry<{ host: string; path: string }> | null = null;

function createTransparentTilePng(): Buffer {
  const size = 256;
  const raw = Buffer.alloc((size * 4 + 1) * size, 0);
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c;
  }
  const crc32 = (buf: Buffer) => {
    let c = -1;
    for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ crcTable[(c ^ buf[i]) & 0xff];
    return (c ^ -1) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const TRANSPARENT_TILE_PNG = createTransparentTilePng();

function mapOwmIconToCondition(id: number): WeatherConditionKind {
  if (id >= 200 && id < 300) return 'thunderstorm';
  if (id >= 300 && id < 400) return 'drizzle';
  if (id >= 500 && id <= 504) return id >= 502 ? 'heavy-rain' : 'rain';
  if (id >= 511 && id < 600) return 'rain';
  if (id >= 600 && id < 700) return 'snow';
  if (id >= 700 && id < 800) return 'fog';
  if (id === 800) return 'clear';
  if (id === 801 || id === 802) return 'partly-cloudy';
  return 'cloudy';
}

function mapGoogleWeatherTypeToCondition(type: string | undefined): WeatherConditionKind {
  const t = (type || '').toUpperCase();
  if (t.includes('THUNDER')) return 'thunderstorm';
  if (t.includes('HEAVY_RAIN') || t.includes('DOWNPOUR')) return 'heavy-rain';
  if (t.includes('RAIN') || t.includes('SHOWERS')) return 'rain';
  if (t.includes('DRIZZLE')) return 'drizzle';
  if (t.includes('SNOW') || t.includes('SLEET') || t.includes('ICE')) return 'snow';
  if (t.includes('FOG') || t.includes('MIST') || t.includes('HAZE')) return 'fog';
  if (t.includes('PARTLY') || t.includes('MOSTLY_CLEAR') || t.includes('SCATTERED')) return 'partly-cloudy';
  if (t.includes('CLOUD') || t.includes('OVERCAST')) return 'cloudy';
  if (t.includes('WIND')) return 'wind';
  return 'clear';
}

async function resolveLocationLabel(
  lat: number,
  lon: number,
  providedName?: string,
  providedRegion?: string
): Promise<ResolvedLoc> {
  const matchedPreset = PRESET_CITIES.find(
    (c) => Math.abs(c.lat - lat) < 0.08 && Math.abs(c.lon - lon) < 0.08
  );
  if (matchedPreset) {
    return {
      name: providedName?.trim() || matchedPreset.name,
      region: providedRegion?.trim() || matchedPreset.region,
      countryName: matchedPreset.region,
      countryCode: matchedPreset.countryCode,
    };
  }

  const mapsKey = process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY;
  if (mapsKey && !mapsKey.startsWith('MY_')) {
    try {
      const geoUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      geoUrl.searchParams.set('latlng', `${lat},${lon}`);
      geoUrl.searchParams.set('key', mapsKey);
      const res = await fetch(geoUrl.toString(), { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const json = (await res.json()) as {
          status?: string;
          results?: Array<{
            formatted_address?: string;
            address_components?: Array<{ long_name: string; short_name?: string; types: string[] }>;
          }>;
        };
        const first = json.results?.[0];
        if (json.status === 'OK' && first) {
          const comps = first.address_components || [];
          const locality =
            comps.find((c) => c.types.includes('locality'))?.long_name ||
            comps.find((c) => c.types.includes('postal_town'))?.long_name ||
            comps.find((c) => c.types.includes('administrative_area_level_2'))?.long_name ||
            comps.find((c) => c.types.includes('administrative_area_level_1'))?.long_name;
          const countryComp = comps.find((c) => c.types.includes('country'));
          const country = countryComp?.long_name;
          const countryCode = countryComp?.short_name;
          const admin1 = comps.find((c) => c.types.includes('administrative_area_level_1'))?.long_name;
          if (providedName?.trim()) {
            return {
              name: providedName.trim(),
              region: providedRegion?.trim() || country || 'Selected Sector',
              countryName: country,
              countryCode,
            };
          }
          if (locality) {
            return {
              name: locality,
              region: [admin1 && admin1 !== locality ? admin1 : null, country].filter(Boolean).join(', ') || 'Selected Sector',
              countryName: country,
              countryCode,
            };
          }
          if (first.formatted_address) {
            return {
              name: first.formatted_address.split(',')[0],
              region: country || 'Selected Sector',
              countryName: country,
              countryCode,
            };
          }
        }
      }
    } catch {
      // Fall through to Nominatim
    }
  }

  if (providedName && providedName.trim()) {
    const inferredCountry = providedRegion?.includes(',')
      ? providedRegion.split(',').pop()?.trim()
      : providedRegion?.trim();
    return {
      name: providedName.trim(),
      region: providedRegion?.trim() || 'Selected Location',
      countryName: inferredCountry,
    };
  }

  try {
    const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10`;
    const nomRes = await fetch(nomUrl, {
      headers: { 'User-Agent': 'AvidanSupportWeather/1.0 (weather-exhibition)' },
      signal: AbortSignal.timeout(4000),
    });
    if (nomRes.ok) {
      const data = (await nomRes.json()) as {
        name?: string;
        address?: {
          city?: string;
          town?: string;
          village?: string;
          county?: string;
          state?: string;
          country?: string;
          country_code?: string;
        };
      };
      const addr = data.address;
      const city = addr?.city || addr?.town || addr?.village || addr?.county || data.name;
      if (city) {
        return {
          name: city,
          region: [addr?.state, addr?.country].filter(Boolean).join(', ') || 'Global Sector',
          countryName: addr?.country,
          countryCode: addr?.country_code?.toUpperCase(),
        };
      }
    }
  } catch {
    // Fall through to coordinate label
  }

  return {
    name: `${lat.toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`,
    region: 'Offshore / Remote Coordinate',
  };
}

function formatHourInTimezone(unixSec: number, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone,
    }).format(new Date(unixSec * 1000));
  } catch {
    const d = new Date(unixSec * 1000);
    return `${String(d.getUTCHours()).padStart(2, '0')}:00`;
  }
}

function formatDayInTimezone(unixSec: number, timezone: string, idx: number): { dayLabel: string; dateLabel: string } {
  if (idx === 0) {
    try {
      const dateLabel = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'short',
        timeZone: timezone,
      }).format(new Date(unixSec * 1000));
      return { dayLabel: 'Today', dateLabel };
    } catch {
      return { dayLabel: 'Today', dateLabel: '' };
    }
  }
  try {
    const d = new Date(unixSec * 1000);
    const dayLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: timezone }).format(d);
    const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: timezone }).format(d);
    return { dayLabel, dateLabel };
  } catch {
    return { dayLabel: `Day ${idx + 1}`, dateLabel: '' };
  }
}

async function fetchFromOpenWeatherOneCall(
  lat: number,
  lon: number,
  loc: ResolvedLoc
): Promise<WeatherBundle | null> {
  const owmKey = process.env.OPENWEATHER_API_KEY;
  if (!owmKey || owmKey === 'MY_OPENWEATHER_API_KEY') return null;

  const url = new URL('https://api.openweathermap.org/data/3.0/onecall');
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lon));
  url.searchParams.set('units', 'metric');
  url.searchParams.set('exclude', 'minutely');
  url.searchParams.set('appid', owmKey);

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(7000) });
  if (!res.ok) return null;

  const data = (await res.json()) as {
    timezone: string;
    current: {
      dt: number;
      temp: number;
      feels_like: number;
      pressure: number;
      humidity: number;
      uvi?: number;
      wind_speed: number;
      wind_gust?: number;
      wind_deg: number;
      sunrise?: number;
      sunset?: number;
      weather: Array<{ id: number; description: string }>;
    };
    hourly: Array<{
      dt: number;
      temp: number;
      feels_like: number;
      humidity: number;
      wind_speed: number;
      wind_deg: number;
      pop: number;
      rain?: { '1h'?: number };
      snow?: { '1h'?: number };
      weather: Array<{ id: number; description: string }>;
    }>;
    daily: Array<{
      dt: number;
      summary?: string;
      temp: { min: number; max: number };
      humidity: number;
      wind_speed: number;
      pop: number;
      rain?: number;
      snow?: number;
      weather: Array<{ id: number; description: string }>;
    }>;
  };

  const tz = data.timezone || 'UTC';
  const hourly: HourlyForecastItem[] = (data.hourly || []).slice(0, 12).map((h) => {
    const w = h.weather?.[0];
    const cond = mapOwmIconToCondition(w?.id ?? 800);
    return {
      timestamp: h.dt * 1000,
      label: formatHourInTimezone(h.dt, tz),
      tempC: h.temp,
      feelsLikeC: h.feels_like,
      pop: h.pop ?? 0,
      precipMm: (h.rain?.['1h'] ?? 0) + (h.snow?.['1h'] ?? 0),
      windKmh: h.wind_speed * 3.6,
      windDeg: h.wind_deg ?? 0,
      humidity: h.humidity,
      condition: cond,
      description: w?.description ? w.description.charAt(0).toUpperCase() + w.description.slice(1) : 'Clear',
    };
  });

  const daily: DailyForecastItem[] = (data.daily || []).slice(0, 5).map((d, idx) => {
    const w = d.weather?.[0];
    const cond = mapOwmIconToCondition(w?.id ?? 800);
    const { dayLabel, dateLabel } = formatDayInTimezone(d.dt, tz, idx);
    return {
      timestamp: d.dt * 1000,
      dayLabel,
      dateLabel,
      tempMinC: d.temp.min,
      tempMaxC: d.temp.max,
      pop: d.pop ?? 0,
      precipMm: (d.rain ?? 0) + (d.snow ?? 0),
      windMaxKmh: d.wind_speed * 3.6,
      humidity: d.humidity,
      condition: cond,
      description: w?.description ? w.description.charAt(0).toUpperCase() + w.description.slice(1) : 'Clear',
    };
  });

  const sig = identifySignificantWeatherChange(hourly, daily);
  const currW = data.current.weather?.[0];
  const currDesc = currW?.description ? currW.description.charAt(0).toUpperCase() + currW.description.slice(1) : 'Clear sky';
  const summarySentence = data.daily?.[0]?.summary || generateSummarySentence(hourly, currDesc, sig.hourIndex);

  return {
    locationName: loc.name,
    regionLabel: loc.region,
    countryName: loc.countryName,
    countryCode: loc.countryCode,
    lat,
    lon,
    timezone: tz,
    observedAt: data.current.dt * 1000,
    fetchedAt: Date.now(),
    source: 'openweathermap',
    sourceAttribution: 'OpenWeatherMap One Call 3.0',
    summarySentence,
    current: {
      tempC: data.current.temp,
      feelsLikeC: data.current.feels_like,
      windKmh: data.current.wind_speed * 3.6,
      windGustKmh: data.current.wind_gust ? data.current.wind_gust * 3.6 : undefined,
      windDeg: data.current.wind_deg ?? 0,
      humidity: data.current.humidity,
      pressureHpa: data.current.pressure,
      uvIndex: data.current.uvi,
      condition: mapOwmIconToCondition(currW?.id ?? 800),
      description: currDesc,
      isDay: data.current.sunrise && data.current.sunset
        ? data.current.dt >= data.current.sunrise && data.current.dt <= data.current.sunset
        : true,
    },
    hourly,
    daily,
  };
}

async function fetchFromGoogleWeatherApi(
  lat: number,
  lon: number,
  loc: ResolvedLoc
): Promise<WeatherBundle | null> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey || apiKey.startsWith('MY_')) return null;

  const headers = { 'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio' };
  try {
    const curUrl = `https://weather.googleapis.com/v1/currentConditions:lookup?key=${encodeURIComponent(apiKey)}&location.latitude=${lat}&location.longitude=${lon}`;
    const hrUrl = `https://weather.googleapis.com/v1/forecast/hours:lookup?key=${encodeURIComponent(apiKey)}&location.latitude=${lat}&location.longitude=${lon}&hours=12`;
    const dayUrl = `https://weather.googleapis.com/v1/forecast/days:lookup?key=${encodeURIComponent(apiKey)}&location.latitude=${lat}&location.longitude=${lon}&days=5`;

    const [curRes, hrRes, dayRes] = await Promise.all([
      fetch(curUrl, { headers, signal: AbortSignal.timeout(5000) }),
      fetch(hrUrl, { headers, signal: AbortSignal.timeout(5000) }),
      fetch(dayUrl, { headers, signal: AbortSignal.timeout(5000) }),
    ]);

    if (!curRes.ok || !hrRes.ok || !dayRes.ok) return null;

    const curJson = (await curRes.json()) as any;
    const hrJson = (await hrRes.json()) as any;
    const dayJson = (await dayRes.json()) as any;

    const tz = curJson.timeZone?.id || hrJson.timeZone?.id || 'UTC';
    const hourly: HourlyForecastItem[] = (hrJson.forecastHours || []).slice(0, 12).map((h: any) => {
      const startMs = h.interval?.startTime ? Date.parse(h.interval.startTime) : Date.now();
      const hrs = h.displayDateTime?.hours;
      const label = typeof hrs === 'number' ? `${String(hrs).padStart(2, '0')}:00` : formatHourInTimezone(startMs / 1000, tz);
      return {
        timestamp: startMs,
        label,
        tempC: h.temperature?.degrees ?? 0,
        feelsLikeC: h.feelsLikeTemperature?.degrees ?? h.temperature?.degrees ?? 0,
        pop: (h.precipitation?.probability?.percent ?? 0) / 100,
        precipMm: h.precipitation?.qpf?.quantity ?? 0,
        windKmh: h.wind?.speed?.value ?? 0,
        windDeg: h.wind?.direction?.degrees ?? 0,
        humidity: h.relativeHumidity ?? 0,
        condition: mapGoogleWeatherTypeToCondition(h.weatherCondition?.type),
        description: h.weatherCondition?.description?.text || 'Variable',
      };
    });

    const daily: DailyForecastItem[] = (dayJson.forecastDays || []).slice(0, 5).map((d: any, idx: number) => {
      const startMs = d.interval?.startTime ? Date.parse(d.interval.startTime) : Date.now() + idx * 86400000;
      const { dayLabel, dateLabel } = formatDayInTimezone(startMs / 1000, tz, idx);
      const daySub = d.daytimeForecast || {};
      const nightSub = d.nighttimeForecast || {};
      const condObj = daySub.weatherCondition || nightSub.weatherCondition;
      const precipObj = daySub.precipitation || nightSub.precipitation;
      const windObj = daySub.wind || nightSub.wind;
      const humVal = daySub.relativeHumidity ?? nightSub.relativeHumidity ?? 0;

      return {
        timestamp: startMs,
        dayLabel,
        dateLabel,
        tempMinC: d.minTemperature?.degrees ?? 0,
        tempMaxC: d.maxTemperature?.degrees ?? 0,
        pop: (precipObj?.probability?.percent ?? 0) / 100,
        precipMm: precipObj?.qpf?.quantity ?? 0,
        windMaxKmh: windObj?.speed?.value ?? 0,
        humidity: humVal,
        condition: condObj ? mapGoogleWeatherTypeToCondition(condObj.type) : 'partly-cloudy',
        description: condObj?.description?.text || '',
      };
    });

    // Some regions (e.g. Japan) return temperatures in forecastDays without daytimeForecast condition/wind metadata.
    // Enrich any missing daily condition/precip/wind fields from Open-Meteo daily forecast.
    const needsDailyEnrichment = daily.some((d) => !d.description);
    if (needsDailyEnrichment) {
      try {
        const omUrl = new URL('https://api.open-meteo.com/v1/forecast');
        omUrl.searchParams.set('latitude', String(lat));
        omUrl.searchParams.set('longitude', String(lon));
        omUrl.searchParams.set('daily', 'weather_code,precipitation_sum,precipitation_probability_max,wind_speed_10m_max');
        omUrl.searchParams.set('timezone', 'auto');
        omUrl.searchParams.set('forecast_days', '5');
        const omRes = await fetch(omUrl.toString(), { signal: AbortSignal.timeout(4000) });
        if (omRes.ok) {
          const omJson = (await omRes.json()) as any;
          daily.forEach((d, idx) => {
            if (!d.description) {
              const code = Number(omJson.daily?.weather_code?.[idx] ?? 2);
              const mapped = mapWmoCodeToCondition(code);
              d.condition = mapped.condition;
              d.description = mapped.description;
              d.pop = Number(omJson.daily?.precipitation_probability_max?.[idx] ?? 0) / 100;
              d.precipMm = Number(omJson.daily?.precipitation_sum?.[idx] ?? 0);
              d.windMaxKmh = Number(omJson.daily?.wind_speed_10m_max?.[idx] ?? 0);
            }
          });
        }
      } catch {
        // Fallback label if offline
      }
      daily.forEach((d) => {
        if (!d.description) d.description = 'Partly cloudy';
      });
    }

    const sig = identifySignificantWeatherChange(hourly, daily);
    const currDesc = curJson.weatherCondition?.description?.text || 'Clear';

    return {
      locationName: loc.name,
      regionLabel: loc.region,
      countryName: loc.countryName,
      countryCode: loc.countryCode,
      lat,
      lon,
      timezone: tz,
      observedAt: curJson.currentTime ? Date.parse(curJson.currentTime) : Date.now(),
      fetchedAt: Date.now(),
      source: 'google-weather',
      sourceAttribution: 'Google Maps Platform Weather API',
      summarySentence: generateSummarySentence(hourly, currDesc, sig.hourIndex),
      current: {
        tempC: curJson.temperature?.degrees ?? 0,
        feelsLikeC: curJson.feelsLikeTemperature?.degrees ?? curJson.temperature?.degrees ?? 0,
        windKmh: curJson.wind?.speed?.value ?? 0,
        windGustKmh: curJson.wind?.gust?.value,
        windDeg: curJson.wind?.direction?.degrees ?? 0,
        humidity: curJson.relativeHumidity ?? 0,
        pressureHpa: curJson.airPressure?.meanSeaLevelMillibars ?? 1013,
        uvIndex: curJson.uvIndex,
        condition: mapGoogleWeatherTypeToCondition(curJson.weatherCondition?.type),
        description: currDesc,
        isDay: Boolean(curJson.isDaytime ?? true),
      },
      hourly,
      daily,
    };
  } catch {
    return null;
  }
}

async function fetchFromOpenMeteo(
  lat: number,
  lon: number,
  loc: ResolvedLoc
): Promise<WeatherBundle | null> {
  try {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(lat));
    url.searchParams.set('longitude', String(lon));
    url.searchParams.set(
      'current',
      'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m'
    );
    url.searchParams.set(
      'hourly',
      'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_direction_10m,relative_humidity_2m'
    );
    url.searchParams.set(
      'daily',
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max'
    );
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('forecast_hours', '12');
    url.searchParams.set('forecast_days', '5');
    url.searchParams.set('timeformat', 'unixtime');

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const tz = data.timezone || 'UTC';

    const hourly: HourlyForecastItem[] = (data.hourly?.time || []).slice(0, 12).map((t: number, idx: number) => {
      const code = Number(data.hourly.weather_code?.[idx] ?? 2);
      const mapped = mapWmoCodeToCondition(code);
      return {
        timestamp: t * 1000,
        label: formatHourInTimezone(t, tz),
        tempC: Number(data.hourly.temperature_2m?.[idx] ?? 0),
        feelsLikeC: Number(data.hourly.apparent_temperature?.[idx] ?? 0),
        pop: Number(data.hourly.precipitation_probability?.[idx] ?? 0) / 100,
        precipMm: Number(data.hourly.precipitation?.[idx] ?? 0),
        windKmh: Number(data.hourly.wind_speed_10m?.[idx] ?? 0),
        windDeg: Number(data.hourly.wind_direction_10m?.[idx] ?? 0),
        humidity: Number(data.hourly.relative_humidity_2m?.[idx] ?? 0),
        condition: mapped.condition,
        description: mapped.description,
      };
    });

    const daily: DailyForecastItem[] = (data.daily?.time || []).slice(0, 5).map((t: number, idx: number) => {
      const code = Number(data.daily.weather_code?.[idx] ?? 2);
      const mapped = mapWmoCodeToCondition(code);
      const { dayLabel, dateLabel } = formatDayInTimezone(t, tz, idx);
      return {
        timestamp: t * 1000,
        dayLabel,
        dateLabel,
        tempMinC: Number(data.daily.temperature_2m_min?.[idx] ?? 0),
        tempMaxC: Number(data.daily.temperature_2m_max?.[idx] ?? 0),
        pop: Number(data.daily.precipitation_probability_max?.[idx] ?? 0) / 100,
        precipMm: Number(data.daily.precipitation_sum?.[idx] ?? 0),
        windMaxKmh: Number(data.daily.wind_speed_10m_max?.[idx] ?? 0),
        humidity: Math.round(
          hourly.length > 0 ? hourly.reduce((s, h) => s + h.humidity, 0) / hourly.length : 65
        ),
        condition: mapped.condition,
        description: mapped.description,
      };
    });

    const currCode = Number(data.current?.weather_code ?? 2);
    const currMapped = mapWmoCodeToCondition(currCode);
    const sig = identifySignificantWeatherChange(hourly, daily);

    return {
      locationName: loc.name,
      regionLabel: loc.region,
      countryName: loc.countryName,
      countryCode: loc.countryCode,
      lat,
      lon,
      timezone: tz,
      observedAt: (data.current?.time ?? Math.floor(Date.now() / 1000)) * 1000,
      fetchedAt: Date.now(),
      source: 'open-meteo',
      sourceAttribution: 'Open-Meteo Meteorological Service (OWM One Call 3.0 Fallback)',
      summarySentence: generateSummarySentence(hourly, currMapped.description, sig.hourIndex),
      current: {
        tempC: Number(data.current?.temperature_2m ?? 0),
        feelsLikeC: Number(data.current?.apparent_temperature ?? 0),
        windKmh: Number(data.current?.wind_speed_10m ?? 0),
        windGustKmh: data.current?.wind_gusts_10m ? Number(data.current.wind_gusts_10m) : undefined,
        windDeg: Number(data.current?.wind_direction_10m ?? 0),
        humidity: Number(data.current?.relative_humidity_2m ?? 0),
        pressureHpa: Number(data.current?.surface_pressure ?? 1013),
        condition: currMapped.condition,
        description: currMapped.description,
        isDay: Number(data.current?.is_day ?? 1) === 1,
      },
      hourly,
      daily,
    };
  } catch {
    return null;
  }
}

function extractCitationsFromSteps(steps: any[]): ResearchCitation[] {
  const seen = new Set<string>();
  const citations: ResearchCitation[] = [];

  for (const step of steps || []) {
    if (step.type === 'google_search_result' && Array.isArray(step.results)) {
      for (const r of step.results) {
        if (r?.url && !seen.has(r.url)) {
          seen.add(r.url);
          citations.push({ title: r.title || r.url, url: r.url });
        }
      }
    }
    if (step.type === 'url_context_result' && Array.isArray(step.results)) {
      for (const r of step.results) {
        if (r?.url && !seen.has(r.url)) {
          seen.add(r.url);
          citations.push({ title: r.title || r.url, url: r.url });
        }
      }
    }
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const item of step.content) {
        if (item.type === 'text' && typeof item.text === 'string') {
          const linkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
          let match: RegExpExecArray | null;
          while ((match = linkRegex.exec(item.text)) !== null) {
            if (!seen.has(match[2])) {
              seen.add(match[2]);
              citations.push({ title: match[1], url: match[2] });
            }
          }
        }
      }
    }
  }
  return citations.slice(0, 12);
}

function formatInteractionResponse(interaction: any): ResearchStatusResponse {
  const rawSteps = Array.isArray(interaction.steps) ? interaction.steps : [];
  const steps: ResearchStepItem[] = [];
  let outputText = '';

  rawSteps.forEach((step: any, index: number) => {
    if (step.type === 'thought') {
      const text = Array.isArray(step.summary)
        ? step.summary.map((c: any) => c.text || '').join('')
        : '';
      if (text) {
        steps.push({
          id: `thought-${index}`,
          type: 'thought',
          title: 'Analytical Reasoning',
          detail: text,
        });
      }
    } else if (step.type === 'google_search_call') {
      const queries = Array.isArray(step.arguments?.queries)
        ? step.arguments.queries.join(' · ')
        : step.arguments?.query || 'Web meteorological search';
      steps.push({
        id: `search-${index}`,
        type: 'search',
        title: 'Web Search Executed',
        detail: String(queries),
      });
    } else if (step.type === 'url_context_call') {
      const urls = Array.isArray(step.arguments?.urls)
        ? step.arguments.urls.join(', ')
        : step.arguments?.url || 'Inspecting source document';
      steps.push({
        id: `url-${index}`,
        type: 'url',
        title: 'Source Inspection',
        detail: String(urls),
      });
    } else if (step.type === 'model_output') {
      const textParts = (step.content || [])
        .filter((c: any) => c.type === 'text' && c.text)
        .map((c: any) => c.text);
      if (textParts.length > 0) {
        outputText += textParts.join('\n');
      }
    }
  });

  return {
    id: interaction.id,
    status: interaction.status || 'in_progress',
    steps,
    outputText: outputText.trim(),
    citations: extractCitationsFromSteps(rawSteps),
    error: interaction.error ? String(interaction.error) : undefined,
  };
}

async function enrichCandidatesWithWeather(
  candidates: CountryPlaceCandidate[]
): Promise<CountryCitySummary[]> {
  const summaries: CountryCitySummary[] = [];
  if (candidates.length === 0) return summaries;

  try {
    const lats = candidates.map((c) => c.lat.toFixed(4)).join(',');
    const lons = candidates.map((c) => c.lon.toFixed(4)).join(',');
    const omUrl = new URL('https://api.open-meteo.com/v1/forecast');
    omUrl.searchParams.set('latitude', lats);
    omUrl.searchParams.set('longitude', lons);
    omUrl.searchParams.set('current', 'temperature_2m,weather_code,wind_speed_10m');
    omUrl.searchParams.set('hourly', 'precipitation_probability');
    omUrl.searchParams.set('forecast_hours', '1');
    const omRes = await fetch(omUrl.toString(), { signal: AbortSignal.timeout(5000) });
    if (omRes.ok) {
      const omJson = (await omRes.json()) as any;
      const list = Array.isArray(omJson) ? omJson : [omJson];
      candidates.forEach((city, idx) => {
        const item = list[idx];
        const code = Number(item?.current?.weather_code ?? 2);
        const mapped = mapWmoCodeToCondition(code);
        summaries.push({
          ...city,
          tempC: Number(item?.current?.temperature_2m ?? 18),
          windKmh: Number(item?.current?.wind_speed_10m ?? 14),
          pop: Number(item?.hourly?.precipitation_probability?.[0] ?? 15) / 100,
          condition: mapped.condition,
          description: mapped.description,
        });
      });
    }
  } catch {
    // Fallback to cached/baseline weather values for discovered places
  }

  if (summaries.length === 0) {
    candidates.forEach((city) => {
      const seed = createOfflineSeedBundle(city.lat, city.lon, city.name, city.region);
      summaries.push({
        ...city,
        tempC: seed.current.tempC,
        windKmh: seed.current.windKmh,
        pop: seed.hourly[0]?.pop ?? 0.15,
        condition: seed.current.condition,
        description: seed.current.description,
      });
    });
  }

  return summaries;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // 1. Proxied Weather Endpoint (OpenWeatherMap One Call 3.0 primary, 15-minute server cache)
  app.get('/api/weather', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const providedName = typeof req.query.name === 'string' ? req.query.name : undefined;
    const providedRegion = typeof req.query.region === 'string' ? req.query.region : undefined;

    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      res.status(400).json({ error: 'Valid lat (-90..90) and lon (-180..180) coordinates are required.' });
      return;
    }

    const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    const now = Date.now();
    const cached = weatherCache.get(cacheKey);

    if (cached && cached.expiresAt > now) {
      res.setHeader('Cache-Control', 'public, max-age=900');
      res.setHeader('X-Avidan-Cache', 'HIT');
      res.json(cached.data);
      return;
    }

    const loc = await resolveLocationLabel(lat, lon, providedName, providedRegion);

    let bundle = await fetchFromOpenWeatherOneCall(lat, lon, loc);
    if (!bundle) {
      bundle = await fetchFromGoogleWeatherApi(lat, lon, loc);
    }
    if (!bundle) {
      bundle = await fetchFromOpenMeteo(lat, lon, loc);
    }
    if (!bundle) {
      bundle = createOfflineSeedBundle(lat, lon, loc.name, loc.region);
      if (loc.countryName) bundle.countryName = loc.countryName;
      if (loc.countryCode) bundle.countryCode = loc.countryCode;
    }

    weatherCache.set(cacheKey, { data: bundle, expiresAt: now + WEATHER_CACHE_TTL_MS });
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.setHeader('X-Avidan-Cache', 'MISS');
    res.json(bundle);
  });

  // 2. Server-side Geocoding Proxy (prevents browser CORS issues for text searches)
  app.get('/api/geocode', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.status(400).json({ error: 'Query parameter q is required.' });
      return;
    }

    const mapsKey = process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY;
    if (mapsKey && !mapsKey.startsWith('MY_')) {
      try {
        const gUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
        gUrl.searchParams.set('address', q);
        gUrl.searchParams.set('key', mapsKey);
        const gRes = await fetch(gUrl.toString(), { signal: AbortSignal.timeout(5000) });
        if (gRes.ok) {
          const gJson = (await gRes.json()) as any;
          if (gJson.status === 'OK' && gJson.results?.length > 0) {
            const top = gJson.results[0];
            const comps = top.address_components || [];
            const isCountryQuery = Array.isArray(top.types) && top.types.includes('country');
            const countryComp = comps.find((c: any) => c.types.includes('country'));
            const countryName = countryComp?.long_name || 'Selected Location';
            const countryCode = countryComp?.short_name || undefined;
            const name =
              comps.find((c: any) => c.types.includes('locality'))?.long_name ||
              top.formatted_address?.split(',')[0] ||
              q;
            res.json({
              results: [
                {
                  name,
                  region: countryName,
                  countryName,
                  countryCode,
                  isCountryQuery,
                  lat: top.geometry.location.lat,
                  lon: top.geometry.location.lng,
                },
              ],
            });
            return;
          }
        }
      } catch {
        // Fallback to Open-Meteo Geocoding
      }
    }

    try {
      const omUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
      omUrl.searchParams.set('name', q);
      omUrl.searchParams.set('count', '5');
      omUrl.searchParams.set('language', 'en');
      omUrl.searchParams.set('format', 'json');
      const omRes = await fetch(omUrl.toString(), { signal: AbortSignal.timeout(5000) });
      if (omRes.ok) {
        const omJson = (await omRes.json()) as {
          results?: Array<{
            name: string;
            country?: string;
            country_code?: string;
            feature_code?: string;
            admin1?: string;
            latitude: number;
            longitude: number;
          }>;
        };
        const results = (omJson.results || []).map((r) => ({
          name: r.name,
          region: [r.admin1, r.country].filter(Boolean).join(', ') || 'Global',
          countryName: r.country,
          countryCode: r.country_code,
          isCountryQuery: r.feature_code === 'PCLI',
          lat: r.latitude,
          lon: r.longitude,
        }));
        res.json({ results });
        return;
      }
    } catch {
      // Fallback to preset city match
    }

    const qLower = q.toLowerCase();
    const matched = PRESET_CITIES.filter(
      (c) => c.name.toLowerCase().includes(qLower) || c.region.toLowerCase().includes(qLower)
    ).map((c) => ({
      name: c.name,
      region: c.region,
      countryName: c.region,
      countryCode: c.countryCode,
      isCountryQuery: c.region.toLowerCase() === qLower,
      lat: c.lat,
      lon: c.lon,
    }));
    res.json({ results: matched });
  });

  // 2b. Major 5 Cities for any Country (Google Places Text Search New + batched meteorological summaries)
  app.get('/api/country-cities', async (req: Request, res: Response) => {
    const countryParam = typeof req.query.country === 'string' ? req.query.country.trim() : '';
    const codeParam = typeof req.query.countryCode === 'string' ? req.query.countryCode.trim().toUpperCase() : '';

    if (!countryParam) {
      res.status(400).json({ error: 'country query parameter is required.' });
      return;
    }

    const cacheKey = `${countryParam.toLowerCase()}:${codeParam}`;
    const now = Date.now();
    const cachedWx = countryWeatherCache.get(cacheKey);
    if (cachedWx && cachedWx.expiresAt > now) {
      res.setHeader('Cache-Control', 'public, max-age=900');
      res.json(cachedWx.data);
      return;
    }

    let candidates: CountryPlaceCandidate[] = [];
    let resolvedSource: CountryCitiesResponse['source'] = 'offline-cache';
    const cachedPlaces = countryPlacesCache.get(cacheKey);
    if (cachedPlaces && cachedPlaces.expiresAt > now) {
      candidates = cachedPlaces.data;
      resolvedSource = 'geonames';
    } else {
      // 1. Population-ranked live gazetteer lookup (returns true major cities for any country globally)
      try {
        const sanitizedCountry = countryParam.replace(/["'\\]/g, '').trim();
        const whereClause = /^[A-Z]{2}$/.test(codeParam)
          ? `country_code='${codeParam}'`
          : `cou_name_en='${sanitizedCountry}'`;
        const geoUrl = new URL(
          'https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/geonames-all-cities-with-a-population-1000/records'
        );
        geoUrl.searchParams.set('select', 'name,cou_name_en,country_code,population,coordinates');
        geoUrl.searchParams.set('where', whereClause);
        geoUrl.searchParams.set('order_by', 'population DESC');
        geoUrl.searchParams.set('limit', '25');

        const geoRes = await fetch(geoUrl.toString(), { signal: AbortSignal.timeout(4500) });
        if (geoRes.ok) {
          const geoJson = (await geoRes.json()) as {
            results?: Array<{
              name?: string;
              cou_name_en?: string;
              country_code?: string;
              coordinates?: { lat?: number; lon?: number };
            }>;
          };
          const mapped: CountryPlaceCandidate[] = [];
          for (const item of geoJson.results || []) {
            const name = item.name?.trim();
            const lat = item.coordinates?.lat;
            const lon = item.coordinates?.lon;
            if (!name || typeof lat !== 'number' || typeof lon !== 'number') continue;
            const pCountry = item.cou_name_en || countryParam;
            const pCode = item.country_code?.toUpperCase() || codeParam;
            mapped.push({
              name,
              region: pCountry,
              countryName: pCountry,
              countryCode: pCode,
              lat,
              lon,
            });
          }
          candidates = deduplicateCountryCities(mapped, countryParam, 5);
          if (candidates.length > 0) {
            resolvedSource = 'geonames';
            countryPlacesCache.set(cacheKey, {
              data: candidates,
              expiresAt: now + COUNTRY_PLACES_CACHE_TTL_MS,
            });
          }
        }
      } catch {
        // Fall through to Google Places Text Search backup
      }

      // 2. Fallback: Google Places Text Search (New)
      const mapsKey = process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY;
      if (candidates.length === 0 && mapsKey && !mapsKey.startsWith('MY_') && now > placesSearchHaltedUntil) {
        try {
          const body: Record<string, unknown> = {
            textQuery: `major cities in ${countryParam}`,
            pageSize: 15,
            languageCode: 'en',
          };
          if (/^[A-Z]{2}$/.test(codeParam)) {
            body.regionCode = codeParam.toLowerCase();
          }

          const placesRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': mapsKey,
              'X-Goog-FieldMask': 'places.id,places.displayName,places.location,places.formattedAddress,places.addressComponents,places.types',
              'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(5500),
          });

          if (placesRes.status === 429 || placesRes.status === 403 || placesRes.status === 400) {
            // Halt on 429/403/400 without automatic retries per Places API safety guardrails
            placesSearchHaltedUntil = now + 5 * 60 * 1000;
          } else if (placesRes.ok) {
            const pJson = (await placesRes.json()) as {
              places?: Array<{
                displayName?: { text?: string };
                formattedAddress?: string;
                location?: { latitude?: number; longitude?: number };
                types?: string[];
                addressComponents?: Array<{
                  longText?: string;
                  shortText?: string;
                  types?: string[];
                }>;
              }>;
            };

            const rawPlaces = pJson.places || [];
            const mapped: Array<CountryPlaceCandidate & { isLocality: boolean }> = [];
            for (const p of rawPlaces) {
              const name = p.displayName?.text?.trim();
              const lat = p.location?.latitude;
              const lon = p.location?.longitude;
              if (!name || typeof lat !== 'number' || typeof lon !== 'number') continue;

              const pTypes = p.types || [];
              const isLocality = pTypes.includes('locality') || pTypes.includes('postal_town');
              const isNonCityRegion =
                pTypes.includes('country') ||
                pTypes.includes('continent') ||
                pTypes.includes('natural_feature') ||
                (pTypes.includes('administrative_area_level_1') && !isLocality);
              if (isNonCityRegion) continue;

              const comps = p.addressComponents || [];
              const cComp = comps.find((c) => c.types?.includes('country'));
              const pCode = cComp?.shortText?.toUpperCase() || codeParam;
              const pCountry = cComp?.longText || countryParam;
              if (codeParam && pCode && pCode !== codeParam) continue;

              const admin1 = comps.find((c) => c.types?.includes('administrative_area_level_1'))?.longText;
              mapped.push({
                name,
                region: [admin1 && admin1 !== name ? admin1 : null, pCountry].filter(Boolean).join(', ') || pCountry,
                countryName: pCountry,
                countryCode: pCode,
                lat,
                lon,
                isLocality,
              });
            }

            // Prefer explicit locality/postal_town entries first, then other non-region city matches
            mapped.sort((a, b) => Number(b.isLocality) - Number(a.isLocality));
            candidates = deduplicateCountryCities(
              mapped.map(({ isLocality: _drop, ...rest }) => rest),
              countryParam,
              5
            );
            if (candidates.length > 0) {
              resolvedSource = 'google-places';
              countryPlacesCache.set(cacheKey, {
                data: candidates,
                expiresAt: now + COUNTRY_PLACES_CACHE_TTL_MS,
              });
            }
          }
        } catch {
          // Graceful fallback below
        }
      }
    }

    const summaries = await enrichCandidatesWithWeather(candidates);

    const payload: CountryCitiesResponse = {
      countryName: candidates[0]?.countryName || countryParam,
      countryCode: candidates[0]?.countryCode || codeParam,
      cities: summaries,
      source: summaries.length > 0 ? resolvedSource : 'offline-cache',
    };

    if (summaries.length > 0) {
      countryWeatherCache.set(cacheKey, { data: payload, expiresAt: now + WEATHER_CACHE_TTL_MS });
    }
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.json(payload);
  });

  app.post('/api/country-cities-weather', async (req: Request, res: Response) => {
    const body = req.body as {
      countryName?: string;
      countryCode?: string;
      candidates?: CountryPlaceCandidate[];
    };
    const countryName = typeof body?.countryName === 'string' ? body.countryName.trim() : '';
    const countryCode = typeof body?.countryCode === 'string' ? body.countryCode.trim().toUpperCase() : '';
    const rawCandidates = Array.isArray(body?.candidates) ? body.candidates : [];

    if (!countryName || rawCandidates.length === 0) {
      res.status(400).json({ error: 'countryName and candidates array are required.' });
      return;
    }

    const candidates = deduplicateCountryCities(
      rawCandidates.filter(
        (c) =>
          c &&
          typeof c.name === 'string' &&
          Number.isFinite(c.lat) &&
          Number.isFinite(c.lon)
      ),
      countryName,
      5
    );

    const cacheKey = `${countryName.toLowerCase()}:${countryCode}`;
    const now = Date.now();
    if (candidates.length > 0) {
      countryPlacesCache.set(cacheKey, {
        data: candidates,
        expiresAt: now + COUNTRY_PLACES_CACHE_TTL_MS,
      });
    }

    const summaries = await enrichCandidatesWithWeather(candidates);
    const payload: CountryCitiesResponse = {
      countryName: candidates[0]?.countryName || countryName,
      countryCode: candidates[0]?.countryCode || countryCode,
      cities: summaries,
      source: summaries.length > 0 ? 'google-places' : 'offline-cache',
    };
    if (summaries.length > 0) {
      countryWeatherCache.set(cacheKey, { data: payload, expiresAt: now + WEATHER_CACHE_TTL_MS });
    }
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.json(payload);
  });

  // 3. Precipitation Radar Tile Proxy (max 1-hour cache)
  app.get('/api/tiles/precipitation/:z/:x/:y.png', async (req: Request, res: Response) => {
    const z = Number(req.params.z);
    const x = Number(req.params.x);
    const y = Number(req.params.y);

    if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) || z < 0 || z > 18) {
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(TRANSPARENT_TILE_PNG);
      return;
    }

    const tileKey = `${z}/${x}/${y}`;
    const now = Date.now();
    const cached = tileCache.get(tileKey);
    if (cached && cached.expiresAt > now) {
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(cached.data);
      return;
    }

    let tileBuffer: Buffer | null = null;

    const owmKey = process.env.OPENWEATHER_API_KEY;
    if (owmKey && owmKey !== 'MY_OPENWEATHER_API_KEY') {
      try {
        const owmTileUrl = `https://tile.openweathermap.org/map/precipitation_new/${z}/${x}/${y}.png?appid=${owmKey}`;
        const tRes = await fetch(owmTileUrl, { signal: AbortSignal.timeout(4000) });
        if (tRes.ok) {
          tileBuffer = Buffer.from(await tRes.arrayBuffer());
        }
      } catch {
        // Fallback below
      }
    }

    if (!tileBuffer && z <= 12) {
      try {
        if (!rainviewerCache || rainviewerCache.expiresAt <= now) {
          const rvRes = await fetch('https://api.rainviewer.com/public/weather-maps.json', {
            signal: AbortSignal.timeout(4000),
          });
          if (rvRes.ok) {
            const rvJson = (await rvRes.json()) as {
              host?: string;
              radar?: { past?: Array<{ path: string }> };
            };
            const past = rvJson.radar?.past;
            const latest = past && past.length > 0 ? past[past.length - 1] : null;
            if (rvJson.host && latest?.path) {
              rainviewerCache = {
                data: { host: rvJson.host, path: latest.path },
                expiresAt: now + 15 * 60 * 1000,
              };
            }
          }
        }
        if (rainviewerCache) {
          const tileUrl = `${rainviewerCache.data.host}${rainviewerCache.data.path}/256/${z}/${x}/${y}/2/1_1.png`;
          const tRes = await fetch(tileUrl, { signal: AbortSignal.timeout(4000) });
          if (tRes.ok) {
            tileBuffer = Buffer.from(await tRes.arrayBuffer());
          }
        }
      } catch {
        // Fallback to transparent tile
      }
    }

    const out = tileBuffer && tileBuffer.length > 0 ? tileBuffer : TRANSPARENT_TILE_PNG;
    tileCache.set(tileKey, { data: out, expiresAt: now + TILE_CACHE_TTL_MS });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(out);
  });

  // 4. Gemini Deep Research Agent Endpoints (Interactions API)
  app.post('/api/research', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(403).json({
        error: 'A billing-enabled GEMINI_API_KEY is required in Settings > Secrets to run Deep Research.',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    const { topic, locationName, lat, lon, forecastSummary } = req.body as {
      topic?: string;
      locationName?: string;
      lat?: number;
      lon?: number;
      forecastSummary?: string;
    };

    if (!topic || !topic.trim()) {
      res.status(400).json({ error: 'Research topic is required.' });
      return;
    }

    const prompt = [
      `Conduct an authoritative operational weather and regional impact briefing for ${locationName || 'the selected region'} (${typeof lat === 'number' ? lat.toFixed(3) : ''}, ${typeof lon === 'number' ? lon.toFixed(3) : ''}).`,
      forecastSummary ? `Current observed forecast context: ${forecastSummary}` : '',
      `Specific inquiry: ${topic.trim()}`,
      `Structure the final report with concise sections: 1. Meteorological & Advisory Overview, 2. Infrastructure, Travel & Operations Impact, 3. Cited Sources & Advisories.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const ai = new GoogleGenAI({ apiKey });
      const interaction = await ai.interactions.create({
        input: prompt,
        agent: 'deep-research-preview-04-2026',
        background: true,
        agent_config: {
          type: 'deep-research',
          thinking_summaries: 'auto',
        },
      });
      res.json({ id: interaction.id, status: interaction.status || 'in_progress' });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      const message = err?.message || 'Deep Research interaction failed to start.';
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: message,
        code: status === 403 ? 'PERMISSION_DENIED' : status === 429 ? 'RESOURCE_EXHAUSTED' : 'RESEARCH_ERROR',
      });
    }
  });

  app.get('/api/research/:id', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(403).json({
        error: 'A billing-enabled GEMINI_API_KEY is required in Settings > Secrets.',
        code: 'API_KEY_MISSING',
      });
      return;
    }

    const idParam = req.params.id;
    const interactionId = Array.isArray(idParam) ? idParam[0] : idParam;
    if (!interactionId) {
      res.status(400).json({ error: 'Interaction ID is required.' });
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const interaction = await ai.interactions.get(interactionId);
      res.json(formatInteractionResponse(interaction));
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: err?.message || 'Failed to poll Deep Research status.',
      });
    }
  });

  const httpServer = http.createServer(app);

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ...(hmrDisabled ? {} : { ws: { server: httpServer } }),
      },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (result?.code) {
            const patched = result.code.replace(
              /let wsTransport = createWebSocketModuleRunnerTransport\(\{[\s\S]*?\}\);/,
              'let wsTransport = { async connect() {}, async disconnect() {}, send() {} };'
            );
            res.setHeader('Content-Type', 'application/javascript');
            res.send(patched);
            return;
          }
        } catch {
          // Fall through to Vite middleware
        }
        next();
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Avidan Support Weather server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
