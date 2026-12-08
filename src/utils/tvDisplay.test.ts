import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeShortestCompassRotation,
  computeThermalBarBounds,
  getAtmosphereMotionProfile,
  getNextKioskCityIndex,
  resolveTVScaleSpec,
  stepKioskCityIndex,
} from './tvDisplay';

test('resolveTVScaleSpec calibrates cleanly across 55 to 100 inch TV presets and auto widths', () => {
  assert.equal(resolveTVScaleSpec('auto', 1440, false).rootFontPx, 16);
  assert.equal(resolveTVScaleSpec('auto', 1920, false).id, 'tv55');
  assert.equal(resolveTVScaleSpec('auto', 2560, false).id, 'tv75');
  assert.equal(resolveTVScaleSpec('auto', 3840, false).id, 'tv100');
  assert.equal(resolveTVScaleSpec('tv100', 1440, true).rootFontPx, 21);
});

test('getNextKioskCityIndex and stepKioskCityIndex wrap cleanly across city arrays', () => {
  assert.equal(getNextKioskCityIndex(0, 5), 1);
  assert.equal(getNextKioskCityIndex(4, 5), 0);
  assert.equal(getNextKioskCityIndex(-1, 5), 0);
  assert.equal(getNextKioskCityIndex(2, 0), 0);
  assert.equal(stepKioskCityIndex(0, 5, -1), 4);
  assert.equal(stepKioskCityIndex(4, 5, 1), 0);
});

test('computeThermalBarBounds normalizes daily min/max inside multi-day envelope', () => {
  const bounds = computeThermalBarBounds(5, 25, 10, 20);
  assert.equal(bounds.leftPct, 25);
  assert.equal(bounds.widthPct, 50);

  const narrow = computeThermalBarBounds(10, 20, 15, 15);
  assert.equal(narrow.leftPct, 50);
  assert.equal(narrow.widthPct, 10);
});

test('computeShortestCompassRotation chooses shortest path across 0/360 North boundary', () => {
  assert.equal(computeShortestCompassRotation(350, 10), 370);
  assert.equal(computeShortestCompassRotation(10, 350), -10);
  assert.equal(computeShortestCompassRotation(90, 180), 180);
});

test('getAtmosphereMotionProfile classifies rain, sunshine, storm, snow, clouds, fog, and wind accurately', () => {
  assert.equal(getAtmosphereMotionProfile('clear').effect, 'sunshine');
  assert.equal(getAtmosphereMotionProfile('partly-cloudy').effect, 'sun-clouds');
  assert.equal(getAtmosphereMotionProfile('rain').effect, 'rain');
  assert.equal(getAtmosphereMotionProfile('heavy-rain').speedMultiplier > getAtmosphereMotionProfile('drizzle').speedMultiplier, true);
  assert.equal(getAtmosphereMotionProfile('thunderstorm').effect, 'storm');
  assert.equal(getAtmosphereMotionProfile('snow').effect, 'snow');
  assert.equal(getAtmosphereMotionProfile('fog').effect, 'fog');
  assert.equal(getAtmosphereMotionProfile('wind').effect, 'wind');
});

