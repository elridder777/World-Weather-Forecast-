export type TempUnit = 'C' | 'F';

export type WeatherConditionKind =
  | 'clear'
  | 'partly-cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'heavy-rain'
  | 'thunderstorm'
  | 'snow'
  | 'wind';

export interface HourlyForecastItem {
  timestamp: number; // unix ms
  label: string; // e.g. "14:00"
  tempC: number;
  feelsLikeC: number;
  pop: number; // 0..1 precipitation probability
  precipMm: number;
  windKmh: number;
  windDeg: number;
  humidity: number;
  condition: WeatherConditionKind;
  description: string;
}

export interface DailyForecastItem {
  timestamp: number; // unix ms
  dayLabel: string; // e.g. "Tue"
  dateLabel: string; // e.g. "8 Dec"
  tempMinC: number;
  tempMaxC: number;
  pop: number; // 0..1
  precipMm: number;
  windMaxKmh: number;
  humidity: number;
  condition: WeatherConditionKind;
  description: string;
}

export interface WeatherBundle {
  locationName: string;
  regionLabel: string;
  countryName?: string;
  countryCode?: string;
  lat: number;
  lon: number;
  timezone: string;
  observedAt: number; // unix ms
  fetchedAt: number; // unix ms
  source: 'openweathermap' | 'google-weather' | 'open-meteo' | 'offline-cache';
  sourceAttribution: string;
  summarySentence: string;
  current: {
    tempC: number;
    feelsLikeC: number;
    windKmh: number;
    windGustKmh?: number;
    windDeg: number;
    humidity: number;
    pressureHpa: number;
    uvIndex?: number;
    condition: WeatherConditionKind;
    description: string;
    isDay: boolean;
  };
  hourly: HourlyForecastItem[]; // next 12 hours
  daily: DailyForecastItem[]; // next 5 days
}

export interface PresetCity {
  id: string;
  name: string;
  region: string;
  countryCode?: string;
  lat: number;
  lon: number;
  timezone: string;
}

export interface CountryCitySummary {
  name: string;
  region: string;
  countryName: string;
  countryCode: string;
  lat: number;
  lon: number;
  tempC: number;
  windKmh: number;
  pop: number;
  condition: WeatherConditionKind;
  description: string;
}

export interface CountryCitiesResponse {
  countryName: string;
  countryCode: string;
  cities: CountryCitySummary[];
  source: 'geonames' | 'google-places' | 'offline-cache';
}

export interface ResearchStepItem {
  id: string;
  type: 'thought' | 'search' | 'url' | 'output' | 'info';
  title: string;
  detail: string;
}

export interface ResearchCitation {
  title: string;
  url: string;
}

export interface ResearchStatusResponse {
  id: string;
  status: 'in_progress' | 'completed' | 'failed' | 'requires_action' | 'cancelled' | string;
  steps: ResearchStepItem[];
  outputText: string;
  citations: ResearchCitation[];
  error?: string;
}
