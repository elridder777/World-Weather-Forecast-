export type TVDisplayScale = 'auto' | 'tv55' | 'tv75' | 'tv100';

export interface TVScaleSpec {
  id: TVDisplayScale;
  label: string;
  rangeDescription: string;
  rootFontPx: number;
  maxContainerPx: number;
}

export const TV_SCALE_SPECS: Record<TVDisplayScale, TVScaleSpec> = {
  auto: {
    id: 'auto',
    label: 'Auto TV',
    rangeDescription: 'Responsive 55″–100″ calibration',
    rootFontPx: 18,
    maxContainerPx: 1760,
  },
  tv55: {
    id: 'tv55',
    label: '55″–65″',
    rangeDescription: 'Living Room / Boardroom 55″–65″',
    rootFontPx: 17,
    maxContainerPx: 1640,
  },
  tv75: {
    id: 'tv75',
    label: '75″–85″',
    rangeDescription: 'Operations Lounge 75″–85″',
    rootFontPx: 19,
    maxContainerPx: 1960,
  },
  tv100: {
    id: 'tv100',
    label: '98″–100″',
    rangeDescription: 'Command Wallboard 98″–100″',
    rootFontPx: 21,
    maxContainerPx: 2280,
  },
};

export function resolveTVScaleSpec(
  scale: TVDisplayScale,
  viewportWidth: number,
  tvMode: boolean
): TVScaleSpec {
  if (scale !== 'auto') {
    return TV_SCALE_SPECS[scale];
  }
  if (viewportWidth >= 3200) {
    return TV_SCALE_SPECS.tv100;
  }
  if (viewportWidth >= 2400) {
    return TV_SCALE_SPECS.tv75;
  }
  if (viewportWidth >= 1840) {
    return TV_SCALE_SPECS.tv55;
  }
  return tvMode ? TV_SCALE_SPECS.tv55 : { ...TV_SCALE_SPECS.auto, rootFontPx: 16, maxContainerPx: 1152 };
}

export function getNextKioskCityIndex(currentIndex: number, totalCities: number): number {
  if (totalCities <= 0) return 0;
  if (currentIndex < 0 || currentIndex >= totalCities) return 0;
  return (currentIndex + 1) % totalCities;
}

export function computeThermalBarBounds(
  envelopeMinC: number,
  envelopeMaxC: number,
  dayMinC: number,
  dayMaxC: number
): { leftPct: number; widthPct: number } {
  const span = Math.max(1, envelopeMaxC - envelopeMinC);
  const clampedMin = Math.max(envelopeMinC, Math.min(envelopeMaxC, dayMinC));
  const clampedMax = Math.max(clampedMin, Math.min(envelopeMaxC, dayMaxC));
  const leftPct = ((clampedMin - envelopeMinC) / span) * 100;
  const rawWidth = ((clampedMax - clampedMin) / span) * 100;
  const widthPct = Math.max(10, Math.min(100 - leftPct, rawWidth));
  return {
    leftPct: Number(leftPct.toFixed(2)),
    widthPct: Number(widthPct.toFixed(2)),
  };
}

export function computeShortestCompassRotation(currentDeg: number, nextDeg: number): number {
  const normCurrent = ((currentDeg % 360) + 360) % 360;
  const normNext = ((nextDeg % 360) + 360) % 360;
  let delta = normNext - normCurrent;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return currentDeg + delta;
}

export function stepKioskCityIndex(
  currentIndex: number,
  totalCities: number,
  direction: 1 | -1
): number {
  if (totalCities <= 0) return 0;
  if (currentIndex < 0 || currentIndex >= totalCities) return 0;
  return (currentIndex + direction + totalCities) % totalCities;
}

export type AtmosphereEffectKind =
  | 'sunshine'
  | 'sun-clouds'
  | 'clouds'
  | 'fog'
  | 'rain'
  | 'storm'
  | 'snow'
  | 'wind';

export interface AtmosphereMotionProfile {
  effect: AtmosphereEffectKind;
  label: string;
  particleCount: number;
  speedMultiplier: number;
  accentGlowCss: string;
}

export function getAtmosphereMotionProfile(condition: string): AtmosphereMotionProfile {
  switch (condition) {
    case 'clear':
      return {
        effect: 'sunshine',
        label: 'Solar Irradiance',
        particleCount: 8,
        speedMultiplier: 1,
        accentGlowCss: 'rgba(251, 191, 36, 0.22)',
      };
    case 'partly-cloudy':
      return {
        effect: 'sun-clouds',
        label: 'Filtered Sunbeams',
        particleCount: 6,
        speedMultiplier: 1,
        accentGlowCss: 'rgba(251, 191, 36, 0.14)',
      };
    case 'cloudy':
      return {
        effect: 'clouds',
        label: 'Stratiform Drift',
        particleCount: 4,
        speedMultiplier: 1,
        accentGlowCss: 'rgba(148, 163, 184, 0.14)',
      };
    case 'fog':
      return {
        effect: 'fog',
        label: 'Advection Mist',
        particleCount: 5,
        speedMultiplier: 0.85,
        accentGlowCss: 'rgba(103, 232, 249, 0.15)',
      };
    case 'drizzle':
      return {
        effect: 'rain',
        label: 'Light Rainfall',
        particleCount: 14,
        speedMultiplier: 0.85,
        accentGlowCss: 'rgba(34, 211, 238, 0.18)',
      };
    case 'rain':
      return {
        effect: 'rain',
        label: 'Active Rainfall',
        particleCount: 22,
        speedMultiplier: 1.1,
        accentGlowCss: 'rgba(34, 211, 238, 0.22)',
      };
    case 'heavy-rain':
      return {
        effect: 'rain',
        label: 'Heavy Downpour',
        particleCount: 30,
        speedMultiplier: 1.45,
        accentGlowCss: 'rgba(34, 211, 238, 0.28)',
      };
    case 'thunderstorm':
      return {
        effect: 'storm',
        label: 'Convective Storm',
        particleCount: 26,
        speedMultiplier: 1.4,
        accentGlowCss: 'rgba(250, 204, 21, 0.22)',
      };
    case 'snow':
      return {
        effect: 'snow',
        label: 'Snowfall Drift',
        particleCount: 20,
        speedMultiplier: 1,
        accentGlowCss: 'rgba(186, 230, 253, 0.2)',
      };
    case 'wind':
    default:
      return {
        effect: 'wind',
        label: 'Wind Shear Stream',
        particleCount: 6,
        speedMultiplier: 1.25,
        accentGlowCss: 'rgba(52, 211, 153, 0.18)',
      };
  }
}

