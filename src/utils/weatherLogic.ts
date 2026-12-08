import type {
  DailyForecastItem,
  HourlyForecastItem,
  PresetCity,
  TempUnit,
  WeatherBundle,
  WeatherConditionKind,
} from '../types/weather';

export const PRESET_CITIES: PresetCity[] = [
  { id: 'london', name: 'London', region: 'United Kingdom', countryCode: 'GB', lat: 51.5074, lon: -0.1278, timezone: 'Europe/London' },
  { id: 'lagos', name: 'Lagos', region: 'Nigeria', countryCode: 'NG', lat: 6.5244, lon: 3.3792, timezone: 'Africa/Lagos' },
  { id: 'new-york', name: 'New York', region: 'United States', countryCode: 'US', lat: 40.7128, lon: -74.006, timezone: 'America/New_York' },
  { id: 'frankfurt', name: 'Frankfurt', region: 'Germany', countryCode: 'DE', lat: 50.1109, lon: 8.6821, timezone: 'Europe/Berlin' },
  { id: 'zurich', name: 'Zurich', region: 'Switzerland', countryCode: 'CH', lat: 47.3769, lon: 8.5417, timezone: 'Europe/Zurich' },
  { id: 'tokyo', name: 'Tokyo', region: 'Japan', countryCode: 'JP', lat: 35.6762, lon: 139.6503, timezone: 'Asia/Tokyo' },
  { id: 'singapore', name: 'Singapore', region: 'Singapore', countryCode: 'SG', lat: 1.3521, lon: 103.8198, timezone: 'Asia/Singapore' },
  { id: 'sydney', name: 'Sydney', region: 'Australia', countryCode: 'AU', lat: -33.8688, lon: 151.2093, timezone: 'Australia/Sydney' },
  { id: 'nairobi', name: 'Nairobi', region: 'Kenya', countryCode: 'KE', lat: -1.2921, lon: 36.8219, timezone: 'Africa/Nairobi' },
];

export const DEFAULT_CITY = PRESET_CITIES[0];

/**
 * Determines whether a coordinate falls within US or European Union / EEA / UK
 * weather precipitation radar overlay coverage.
 */
export function isWithinUsEuPrecipitationCoverage(lat: number, lon: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;

  // Contiguous United States
  const inContiguousUS = lat >= 24.4 && lat <= 49.4 && lon >= -125.0 && lon <= -66.9;
  // Alaska
  const inAlaska = lat >= 51.2 && lat <= 71.5 && lon >= -170.0 && lon <= -129.9;
  // Hawaii
  const inHawaii = lat >= 18.8 && lat <= 22.3 && lon >= -160.3 && lon <= -154.7;
  // Europe (EU, UK, EEA, Switzerland)
  const inEurope = lat >= 34.5 && lat <= 71.2 && lon >= -11.0 && lon <= 32.0;

  return inContiguousUS || inAlaska || inHawaii || inEurope;
}

export interface SignificantChangeResult {
  hourIndex: number;
  hourReason: string;
  dayIndex: number;
  dayReason: string;
}

function isWetCondition(c: WeatherConditionKind): boolean {
  return c === 'rain' || c === 'heavy-rain' || c === 'thunderstorm' || c === 'drizzle' || c === 'snow';
}

/**
 * Identifies the single hour (in the 12h strip) and single day (in the 5d row)
 * exhibiting the most significant weather change (e.g., rain onset, storm onset,
 * sharp precipitation surge, or sharpest temperature shift).
 */
export function identifySignificantWeatherChange(
  hourly: HourlyForecastItem[],
  daily: DailyForecastItem[]
): SignificantChangeResult {
  let hourIndex = 0;
  let hourReason = 'Primary outlook';
  let bestHourScore = -1;

  for (let i = 0; i < hourly.length; i++) {
    const curr = hourly[i];
    const prev = i > 0 ? hourly[i - 1] : null;
    let score = 0;
    let reason = 'Conditions shift';

    if (prev) {
      const popJump = curr.pop - prev.pop;
      const becameWet = !isWetCondition(prev.condition) && isWetCondition(curr.condition);
      const tempSwing = Math.abs(curr.tempC - prev.tempC);
      const windJump = curr.windKmh - prev.windKmh;

      if (becameWet && curr.pop >= 0.3) {
        score = 100 + curr.pop * 50;
        reason = curr.condition === 'thunderstorm'
          ? 'Storm onset'
          : curr.condition === 'snow'
          ? 'Snow onset'
          : 'Rain onset';
      } else if (popJump >= 0.25) {
        score = 70 + popJump * 60;
        reason = curr.pop >= 0.6 ? 'Heavy rain risk' : 'Rain increase';
      } else if (curr.condition === 'thunderstorm' && prev.condition !== 'thunderstorm') {
        score = 95;
        reason = 'Storm onset';
      } else if (tempSwing >= 3) {
        score = 40 + tempSwing * 8;
        reason = curr.tempC > prev.tempC ? 'Sharp warming' : 'Temp drop';
      } else if (windJump >= 10) {
        score = 35 + windJump * 2;
        reason = 'Wind surge';
      } else {
        score = curr.pop * 30 + tempSwing * 4 + curr.windKmh * 0.2;
        reason = curr.pop >= 0.45 ? 'Peak rain chance' : 'Peak shift';
      }
    } else {
      score = curr.pop * 25 + (isWetCondition(curr.condition) ? 15 : 0);
      reason = isWetCondition(curr.condition) ? 'Active precip' : 'Current baseline';
    }

    if (score > bestHourScore) {
      bestHourScore = score;
      hourIndex = i;
      hourReason = reason;
    }
  }

  let dayIndex = 0;
  let dayReason = 'Key outlook';
  let bestDayScore = -1;

  for (let i = 0; i < daily.length; i++) {
    const curr = daily[i];
    const prev = i > 0 ? daily[i - 1] : null;
    let score = 0;
    let reason = 'Key shift';

    if (prev) {
      const popJump = curr.pop - prev.pop;
      const becameWet = !isWetCondition(prev.condition) && isWetCondition(curr.condition);
      const tempDelta = Math.abs(curr.tempMaxC - prev.tempMaxC);

      if (becameWet && curr.pop >= 0.35) {
        score = 100 + curr.pop * 40;
        reason = curr.condition === 'thunderstorm'
          ? 'Storm risk'
          : curr.condition === 'snow'
          ? 'Snow onset'
          : 'Rain onset';
      } else if (popJump >= 0.25) {
        score = 75 + popJump * 50;
        reason = 'Wetter shift';
      } else if (tempDelta >= 4) {
        score = 50 + tempDelta * 7;
        reason = curr.tempMaxC < prev.tempMaxC ? 'Cooling shift' : 'Warming shift';
      } else {
        score = curr.pop * 40 + tempDelta * 5 + curr.windMaxKmh * 0.3;
        reason = curr.pop >= 0.5 ? 'Wettest day' : 'Notable shift';
      }
    } else {
      score = curr.pop * 20;
      reason = isWetCondition(curr.condition) ? 'Active weather' : 'Today';
    }

    if (score > bestDayScore) {
      bestDayScore = score;
      dayIndex = i;
      dayReason = reason;
    }
  }

  return { hourIndex, hourReason, dayIndex, dayReason };
}

export function formatTemp(tempC: number, unit: TempUnit): number {
  if (unit === 'F') {
    return Math.round((tempC * 9) / 5 + 32);
  }
  return Math.round(tempC);
}

export function formatWindSpeed(kmh: number, unit: TempUnit): string {
  if (unit === 'F') {
    return `${Math.round(kmh * 0.621371)} mph`;
  }
  return `${Math.round(kmh)} km/h`;
}

export function degreesToCompass(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const normalized = ((deg % 360) + 360) % 360;
  return dirs[Math.round(normalized / 45) % 8];
}

export function buildHeroHeadline(locationName: string, summarySentence: string): string {
  const cleanLoc = locationName.trim() || 'Selected Coordinate';
  const cleanSummary = summarySentence.trim().replace(/\.$/, '');
  return `${cleanLoc}: ${cleanSummary}`;
}

export function mapWmoCodeToCondition(code: number): { condition: WeatherConditionKind; description: string } {
  if (code === 0) return { condition: 'clear', description: 'Clear sky' };
  if (code === 1 || code === 2) return { condition: 'partly-cloudy', description: 'Partly cloudy' };
  if (code === 3) return { condition: 'cloudy', description: 'Overcast' };
  if (code === 45 || code === 48) return { condition: 'fog', description: 'Fog and mist' };
  if (code >= 51 && code <= 57) return { condition: 'drizzle', description: 'Light drizzle' };
  if ((code >= 61 && code <= 63) || (code >= 80 && code <= 81)) return { condition: 'rain', description: 'Rain showers' };
  if (code === 65 || code === 66 || code === 67 || code === 82) return { condition: 'heavy-rain', description: 'Heavy rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { condition: 'snow', description: 'Snow showers' };
  if (code >= 95 && code <= 99) return { condition: 'thunderstorm', description: 'Thunderstorms' };
  return { condition: 'partly-cloudy', description: 'Variable cloud' };
}

export function generateSummarySentence(
  hourly: HourlyForecastItem[],
  currentDesc: string,
  significantHourIndex: number
): string {
  const sig = hourly[significantHourIndex];
  if (!sig) return `${currentDesc} across the area.`;

  if (sig.condition === 'thunderstorm' && sig.pop >= 0.35) {
    return `Thunderstorms likely around ${sig.label} with gusty conditions.`;
  }
  if ((sig.condition === 'rain' || sig.condition === 'heavy-rain' || sig.condition === 'drizzle') && sig.pop >= 0.35) {
    const hourNum = Number(sig.label.split(':')[0] || 12);
    const period = hourNum >= 17 || hourNum < 5 ? 'this evening' : hourNum >= 12 ? 'this afternoon' : 'later today';
    return `Showers expected ${period} (${Math.round(sig.pop * 100)}% probability near ${sig.label}).`;
  }
  if (sig.condition === 'snow' && sig.pop >= 0.3) {
    return `Snow showers possible near ${sig.label} with colder air moving in.`;
  }
  const maxWind = Math.max(...hourly.map((h) => h.windKmh));
  if (maxWind >= 35) {
    return `Breezy conditions persisting with gusts reaching ${Math.round(maxWind)} km/h.`;
  }
  return `${currentDesc} expected to hold steady over the next 12 hours.`;
}

/**
 * Creates a deterministic offline fallback bundle for a preset or coordinate
 * so core data stays usable even with zero network connectivity in remote areas.
 */
export function createOfflineSeedBundle(lat: number, lon: number, locationName?: string, regionLabel?: string): WeatherBundle {
  const matched = PRESET_CITIES.find(
    (c) => Math.abs(c.lat - lat) < 0.25 && Math.abs(c.lon - lon) < 0.25
  );
  const name = locationName || matched?.name || `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`;
  const region = regionLabel || matched?.region || (isWithinUsEuPrecipitationCoverage(lat, lon) ? 'US/EU Coverage Zone' : 'Global Sector');
  const timezone = matched?.timezone || 'UTC';

  const now = Date.now();
  const baseHour = Math.floor(now / 3600000) * 3600000;

  // Deterministic latitude-based baseline climate profile
  const absLat = Math.abs(lat);
  const baseTempC = Math.round(28 - absLat * 0.33);

  const hourly: HourlyForecastItem[] = Array.from({ length: 12 }, (_, idx) => {
    const ts = baseHour + idx * 3600000;
    const d = new Date(ts);
    const label = `${String(d.getUTCHours()).padStart(2, '0')}:00`;
    const isRainWindow = idx >= 4 && idx <= 7;
    return {
      timestamp: ts,
      label,
      tempC: baseTempC + Math.round(Math.sin((idx / 12) * Math.PI) * 2) - (isRainWindow ? 1 : 0),
      feelsLikeC: baseTempC - 1,
      pop: isRainWindow ? (idx === 5 ? 0.72 : 0.55) : 0.12,
      precipMm: isRainWindow ? 1.8 : 0,
      windKmh: isRainWindow ? 22 : 14,
      windDeg: 235,
      humidity: isRainWindow ? 82 : 66,
      condition: isRainWindow ? 'rain' : 'partly-cloudy',
      description: isRainWindow ? 'Rain showers' : 'Partly cloudy',
    };
  });

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const daily: DailyForecastItem[] = Array.from({ length: 5 }, (_, idx) => {
    const ts = baseHour + idx * 86400000;
    const d = new Date(ts);
    const isShiftDay = idx === 2;
    return {
      timestamp: ts,
      dayLabel: idx === 0 ? 'Today' : dayNames[d.getUTCDay()],
      dateLabel: `${d.getUTCDate()} ${monthNames[d.getUTCMonth()]}`,
      tempMinC: baseTempC - 4 - (isShiftDay ? 2 : 0),
      tempMaxC: baseTempC + 3 - (isShiftDay ? 2 : 0),
      pop: isShiftDay ? 0.8 : idx === 0 ? 0.6 : 0.2,
      precipMm: isShiftDay ? 6.4 : 0.4,
      windMaxKmh: isShiftDay ? 28 : 16,
      humidity: isShiftDay ? 84 : 64,
      condition: isShiftDay ? 'rain' : idx === 3 ? 'cloudy' : 'partly-cloudy',
      description: isShiftDay ? 'Passing rain front' : idx === 3 ? 'Overcast' : 'Partly cloudy',
    };
  });

  return {
    locationName: name,
    regionLabel: region,
    countryName: matched?.region || (regionLabel?.includes(',') ? regionLabel.split(',').pop()?.trim() : regionLabel),
    countryCode: matched?.countryCode,
    lat,
    lon,
    timezone,
    observedAt: now,
    fetchedAt: now,
    source: 'offline-cache',
    sourceAttribution: 'Offline Baseline Model (Avidan Support Local Cache)',
    summarySentence: 'Showers expected this evening with moderate southwest winds.',
    current: {
      tempC: baseTempC,
      feelsLikeC: baseTempC - 1,
      windKmh: 16,
      windGustKmh: 26,
      windDeg: 235,
      humidity: 68,
      pressureHpa: 1014,
      uvIndex: 2,
      condition: 'partly-cloudy',
      description: 'Partly cloudy',
      isDay: true,
    },
    hourly,
    daily,
  };
}

/**
 * Deduplicates candidate cities for a country by normalized name and spatial proximity,
 * excluding entries whose name merely repeats the country name itself.
 */
export function deduplicateCountryCities<
  T extends { name: string; lat: number; lon: number }
>(items: T[], countryName: string, limit = 5): T[] {
  const normCountry = countryName.trim().toLowerCase();
  const result: T[] = [];
  const seenNames = new Set<string>();

  for (const item of items) {
    const cleanName = item.name.trim();
    if (!cleanName) continue;
    const norm = cleanName.toLowerCase();
    if (norm === normCountry) continue;
    if (seenNames.has(norm)) continue;
    const tooClose = result.some(
      (existing) =>
        Math.abs(existing.lat - item.lat) < 0.25 &&
        Math.abs(existing.lon - item.lon) < 0.25
    );
    if (tooClose) continue;

    seenNames.add(norm);
    result.push(item);
    if (result.length >= limit) break;
  }

  return result;
}

