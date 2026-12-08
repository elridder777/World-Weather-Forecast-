import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHeroHeadline,
  degreesToCompass,
  deduplicateCountryCities,
  formatTemp,
  formatWindSpeed,
  identifySignificantWeatherChange,
  isWithinUsEuPrecipitationCoverage,
  createOfflineSeedBundle,
} from './weatherLogic';
import type { DailyForecastItem, HourlyForecastItem } from '../types/weather';

test('isWithinUsEuPrecipitationCoverage accurately identifies US and EU regions vs outside', () => {
  // Inside US & EU
  assert.equal(isWithinUsEuPrecipitationCoverage(51.5074, -0.1278), true); // London
  assert.equal(isWithinUsEuPrecipitationCoverage(40.7128, -74.006), true); // New York
  assert.equal(isWithinUsEuPrecipitationCoverage(50.1109, 8.6821), true); // Frankfurt
  assert.equal(isWithinUsEuPrecipitationCoverage(21.3069, -157.8583), true); // Honolulu

  // Outside US & EU
  assert.equal(isWithinUsEuPrecipitationCoverage(35.6762, 139.6503), false); // Tokyo
  assert.equal(isWithinUsEuPrecipitationCoverage(1.3521, 103.8198), false); // Singapore
  assert.equal(isWithinUsEuPrecipitationCoverage(-33.8688, 151.2093), false); // Sydney
  assert.equal(isWithinUsEuPrecipitationCoverage(-1.2921, 36.8219), false); // Nairobi
});

test('identifySignificantWeatherChange highlights rain onset hour and day', () => {
  const baseTs = 1765152000000;
  const hourly: HourlyForecastItem[] = Array.from({ length: 12 }, (_, i) => ({
    timestamp: baseTs + i * 3600000,
    label: `${String(i + 8).padStart(2, '0')}:00`,
    tempC: 14,
    feelsLikeC: 13,
    pop: i === 4 ? 0.78 : 0.1,
    precipMm: i === 4 ? 2.5 : 0,
    windKmh: 15,
    windDeg: 220,
    humidity: 70,
    condition: i === 4 ? 'rain' : 'partly-cloudy',
    description: i === 4 ? 'Rain showers' : 'Partly cloudy',
  }));

  const daily: DailyForecastItem[] = Array.from({ length: 5 }, (_, i) => ({
    timestamp: baseTs + i * 86400000,
    dayLabel: `Day ${i + 1}`,
    dateLabel: `${8 + i} Dec`,
    tempMinC: 8,
    tempMaxC: 15,
    pop: i === 2 ? 0.85 : 0.15,
    precipMm: i === 2 ? 8 : 0,
    windMaxKmh: 20,
    humidity: 72,
    condition: i === 2 ? 'thunderstorm' : 'partly-cloudy',
    description: i === 2 ? 'Thunderstorms' : 'Partly cloudy',
  }));

  const result = identifySignificantWeatherChange(hourly, daily);
  assert.equal(result.hourIndex, 4);
  assert.equal(result.hourReason, 'Rain onset');
  assert.equal(result.dayIndex, 2);
  assert.equal(result.dayReason, 'Storm risk');
});

test('temperature and wind unit conversions are accurate', () => {
  assert.equal(formatTemp(0, 'C'), 0);
  assert.equal(formatTemp(0, 'F'), 32);
  assert.equal(formatTemp(20, 'F'), 68);
  assert.equal(formatWindSpeed(16, 'C'), '16 km/h');
  assert.equal(formatWindSpeed(16, 'F'), '10 mph');
});

test('degreesToCompass maps cardinal headings accurately', () => {
  assert.equal(degreesToCompass(0), 'N');
  assert.equal(degreesToCompass(90), 'E');
  assert.equal(degreesToCompass(225), 'SW');
  assert.equal(degreesToCompass(360), 'N');
});

test('buildHeroHeadline and createOfflineSeedBundle produce deterministic structure', () => {
  assert.equal(
    buildHeroHeadline('London', 'Showers expected this evening.'),
    'London: Showers expected this evening'
  );
  const seed = createOfflineSeedBundle(51.5074, -0.1278);
  assert.equal(seed.locationName, 'London');
  assert.equal(seed.countryName, 'United Kingdom');
  assert.equal(seed.countryCode, 'GB');
  assert.equal(seed.hourly.length, 12);
  assert.equal(seed.daily.length, 5);
});

test('deduplicateCountryCities filters country self-match, duplicates, and caps at 5', () => {
  const candidates = [
    { name: 'Nigeria', lat: 9.08, lon: 8.67 },
    { name: 'Lagos', lat: 6.52, lon: 3.37 },
    { name: 'lagos', lat: 6.53, lon: 3.38 },
    { name: 'Abuja', lat: 9.07, lon: 7.39 },
    { name: 'Port Harcourt', lat: 4.81, lon: 7.04 },
    { name: 'Kano', lat: 12.0, lon: 8.59 },
    { name: 'Enugu', lat: 6.44, lon: 7.49 },
    { name: 'Ibadan', lat: 7.37, lon: 3.94 },
  ];
  const deduped = deduplicateCountryCities(candidates, 'Nigeria', 5);
  assert.deepEqual(
    deduped.map((c) => c.name),
    ['Lagos', 'Abuja', 'Port Harcourt', 'Kano', 'Enugu']
  );
});
