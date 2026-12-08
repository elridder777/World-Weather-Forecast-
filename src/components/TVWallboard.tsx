import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  ChevronLeft,
  ChevronRight,
  Droplets,
  Lock,
  LogOut,
  MapPin,
  Orbit,
  Pause,
  Play,
  Search,
  Wind,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  CountryCitiesResponse,
  PresetCity,
  TempUnit,
  WeatherBundle,
} from '../types/weather';
import {
  PRESET_CITIES,
  degreesToCompass,
  formatTemp,
  formatWindSpeed,
  identifySignificantWeatherChange,
  isWithinUsEuPrecipitationCoverage,
} from '../utils/weatherLogic';
import {
  TV_SCALE_SPECS,
  computeShortestCompassRotation,
  computeThermalBarBounds,
  getAtmosphereMotionProfile,
  type TVDisplayScale,
} from '../utils/tvDisplay';
import {
  EXO_WORLDS,
  computeSectorGridHash,
  computeStardate,
  formatBriefForCipher,
  runCypherTransform,
  simulateExoWorldWeather,
  type CypherAlgorithm,
  type ExoWorldId,
} from '../utils/scifiTelemetry';
import { AnimatedNumber } from './AnimatedNumber';
import { ScrambleText } from './ScrambleText';
import { WeatherAtmosphere } from './WeatherAtmosphere';
import { WeatherIcon } from './WeatherIcon';

interface TVWallboardProps {
  weather: WeatherBundle;
  unit: TempUnit;
  reducedMotion: boolean;
  tvScale: TVDisplayScale;
  tvKioskActive: boolean;
  isLoading: boolean;
  isOnline: boolean;
  activeCountryName: string;
  countryCities: CountryCitiesResponse | null;
  countryCitiesLoading: boolean;
  onToggleUnit: (unit: TempUnit) => void;
  onToggleReducedMotion: () => void;
  onSelectTvScale: (scale: TVDisplayScale) => void;
  onToggleTvKiosk: () => void;
  onExitTvMode: () => void;
  onSelectLocation: (lat: number, lon: number, name?: string, region?: string) => void;
  onStepHub: (direction: 1 | -1) => void;
  onCountryCitiesResolved: (resolved: CountryCitiesResponse) => void;
}

const TV_SCALES: TVDisplayScale[] = ['auto', 'tv55', 'tv75', 'tv100'];
const CYPHER_ALGORITHMS: Array<{ id: CypherAlgorithm; shortLabel: string }> = [
  { id: 'caesar', shortLabel: 'Caesar' },
  { id: 'vigenere', shortLabel: 'Vigenère' },
  { id: 'atbash', shortLabel: 'Atbash' },
  { id: 'hex-frame', shortLabel: 'Hex' },
];

const WallboardMapSync: React.FC<{ lat: number; lon: number }> = ({ lat, lon }) => {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    map.panTo({ lat, lng: lon });
  }, [map, lat, lon]);

  return null;
};

const WallboardPrecipController: React.FC<{
  enabled: boolean;
  inUsEuCoverage: boolean;
}> = ({ enabled, inUsEuCoverage }) => {
  const map = useMap();
  const overlayRef = useRef<google.maps.ImageMapType | null>(null);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    const removeExisting = () => {
      if (!overlayRef.current) return;
      const arr = map.overlayMapTypes;
      for (let i = arr.getLength() - 1; i >= 0; i--) {
        if (arr.getAt(i) === overlayRef.current) {
          arr.removeAt(i);
        }
      }
      overlayRef.current = null;
    };

    removeExisting();
    if (enabled && inUsEuCoverage) {
      const layer = new google.maps.ImageMapType({
        getTileUrl: (coord, zoom) => {
          if (!coord || zoom < 0 || zoom > 16) return '';
          const tiles = 1 << zoom;
          const x = ((coord.x % tiles) + tiles) % tiles;
          if (coord.y < 0 || coord.y >= tiles) return '';
          return `/api/tiles/precipitation/${zoom}/${x}/${coord.y}.png`;
        },
        tileSize: new google.maps.Size(256, 256),
        opacity: 0.68,
        name: 'US/EU Precipitation Radar',
      });
      overlayRef.current = layer;
      map.overlayMapTypes.push(layer);
    }

    return () => {
      removeExisting();
    };
  }, [map, enabled, inUsEuCoverage]);

  return null;
};

export const TVWallboard: React.FC<TVWallboardProps> = ({
  weather,
  unit,
  reducedMotion,
  tvScale,
  tvKioskActive,
  isLoading,
  isOnline,
  activeCountryName,
  countryCities,
  countryCitiesLoading,
  onToggleUnit,
  onToggleReducedMotion,
  onSelectTvScale,
  onToggleTvKiosk,
  onExitTvMode,
  onSelectLocation,
  onStepHub,
  onCountryCitiesResolved,
}) => {
  const apiStatus = useApiLoadingStatus();
  const [showPrecipOverlay, setShowPrecipOverlay] = useState(true);
  const [selectedWorld, setSelectedWorld] = useState<ExoWorldId>('mars');
  const [cypherAlg, setCypherAlg] = useState<CypherAlgorithm>('caesar');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchBusy, setSearchBusy] = useState(false);

  const inUsEuCoverage = isWithinUsEuPrecipitationCoverage(weather.lat, weather.lon);
  const sig = useMemo(
    () => identifySignificantWeatherChange(weather.hourly, weather.daily),
    [weather.hourly, weather.daily]
  );

  const atmosphereProfile = useMemo(
    () => getAtmosphereMotionProfile(weather.current.condition),
    [weather.current.condition]
  );

  const sectorGrid = useMemo(
    () => computeSectorGridHash(weather.lat, weather.lon),
    [weather.lat, weather.lon]
  );
  const stardate = useMemo(() => computeStardate(weather.observedAt), [weather.observedAt]);

  const currentTemp = formatTemp(weather.current.tempC, unit);
  const feelsLike = formatTemp(weather.current.feelsLikeC, unit);
  const windValue = unit === 'F' ? weather.current.windKmh * 0.621371 : weather.current.windKmh;
  const windUnitLabel = unit === 'F' ? 'mph' : 'km/h';
  const windDir = degreesToCompass(weather.current.windDeg);
  const humidityPct = Math.max(0, Math.min(100, Math.round(weather.current.humidity)));

  const compassAngleRef = useRef<number>(weather.current.windDeg);
  const compassAngle = computeShortestCompassRotation(
    compassAngleRef.current,
    weather.current.windDeg
  );
  useEffect(() => {
    compassAngleRef.current = compassAngle;
  }, [compassAngle]);

  const today = weather.daily[0];
  const tempBounds = computeThermalBarBounds(
    today ? Math.min(today.tempMinC, weather.current.tempC) - 2 : weather.current.tempC - 6,
    today ? Math.max(today.tempMaxC, weather.current.tempC) + 2 : weather.current.tempC + 6,
    today ? today.tempMinC : weather.current.tempC - 3,
    weather.current.tempC
  );

  const { envelopeMinC, envelopeMaxC } = useMemo(() => {
    const mins = weather.daily.map((d) => d.tempMinC);
    const maxs = weather.daily.map((d) => d.tempMaxC);
    return {
      envelopeMinC: mins.length ? Math.min(...mins) : 0,
      envelopeMaxC: maxs.length ? Math.max(...maxs) : 25,
    };
  }, [weather.daily]);

  const briefPlaintext = useMemo(() => formatBriefForCipher(weather, unit), [weather, unit]);
  const cypherResult = useMemo(
    () =>
      runCypherTransform({
        algorithm: cypherAlg,
        text: briefPlaintext,
        mode: 'encrypt',
        shift: 7,
        key: 'AVIDAN',
      }),
    [cypherAlg, briefPlaintext]
  );

  const exoSim = useMemo(
    () => simulateExoWorldWeather(weather, selectedWorld),
    [weather, selectedWorld]
  );

  // Compact 6-axis radar geometry
  const rCx = 110;
  const rCy = 84;
  const rMax = 52;
  const getRadarVertex = (idx: number, ratio: number) => {
    const angle = (Math.PI * 2 * idx) / 6 - Math.PI / 2;
    return {
      x: rCx + Math.cos(angle) * rMax * ratio,
      y: rCy + Math.sin(angle) * rMax * ratio,
      lx: rCx + Math.cos(angle) * (rMax + 15),
      ly: rCy + Math.sin(angle) * (rMax + 15),
    };
  };
  const earthPoly = exoSim.radarAxes
    .map((a, i) => {
      const p = getRadarVertex(i, a.earthValue / 100);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');
  const worldPoly = exoSim.radarAxes
    .map((a, i) => {
      const p = getRadarVertex(i, a.worldValue / 100);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  const visibleCountryCities = countryCities?.cities || [];
  const displayedCountryTitle = countryCities?.countryName || activeCountryName;
  const secondaryPresetPins = useMemo(
    () =>
      PRESET_CITIES.filter(
        (preset) =>
          !visibleCountryCities.some(
            (cc) =>
              Math.abs(cc.lat - preset.lat) < 0.15 && Math.abs(cc.lon - preset.lon) < 0.15
          )
      ),
    [visibleCountryCities]
  );

  const mapUnavailable =
    !isOnline ||
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE;

  const handleQuickSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    setSearchBusy(true);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        results?: Array<{
          name: string;
          region: string;
          countryName?: string;
          countryCode?: string;
          isCountryQuery?: boolean;
          lat: number;
          lon: number;
        }>;
      };
      const first = data.results?.[0];
      if (!first) return;
      setSearchQuery('');

      if (first.isCountryQuery) {
        const cName = first.countryName || first.name;
        const cCode = first.countryCode || '';
        const params = new URLSearchParams({ country: cName });
        if (cCode) params.set('countryCode', cCode);
        const cRes = await fetch(`/api/country-cities?${params.toString()}`);
        if (cRes.ok) {
          const resolved = (await cRes.json()) as CountryCitiesResponse;
          if (resolved.cities.length > 0) {
            onCountryCitiesResolved(resolved);
            onSelectLocation(
              resolved.cities[0].lat,
              resolved.cities[0].lon,
              resolved.cities[0].name,
              resolved.cities[0].region
            );
            return;
          }
        }
      }
      onSelectLocation(first.lat, first.lon, first.name, first.region);
    } finally {
      setSearchBusy(false);
    }
  };

  return (
    <div
      data-testid="tv-wallboard"
      className="min-h-screen lg:h-dvh w-full lg:overflow-hidden flex flex-col bg-[#060A14] text-slate-100 select-none"
    >
      {/* Top Broadcast Wallboard Header (1-Row Zero-Scroll Strip) */}
      <header className="shrink-0 bg-[#080D1A] border-b border-cyan-500/25 px-3 sm:px-5 py-2 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
        {/* Brand + Station Telemetry */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <svg width="26" height="26" viewBox="0 0 36 36" fill="none" aria-hidden="true">
              <rect width="36" height="36" rx="7" fill="#0B1325" stroke="#22D3EE" strokeOpacity="0.65" strokeWidth="1" />
              <circle
                cx="18"
                cy="18"
                r="10.5"
                stroke="#22D3EE"
                strokeWidth="1.2"
                strokeDasharray="10 6"
                opacity="0.7"
                className={reducedMotion ? '' : 'wx-animated wx-spin'}
              />
              <path d="M18 6.5L20.4 15.6L29.5 18L20.4 20.4L18 29.5L15.6 20.4L6.5 18L15.6 15.6L18 6.5Z" fill="#F8FAFC" />
              <circle cx="18" cy="18" r="2.4" fill="#22D3EE" className={reducedMotion ? '' : 'wx-animated wx-sun-pulse'} />
            </svg>
            <span className="font-display text-sm sm:text-base font-bold tracking-tight text-white">
              Avidan Support Limited
            </span>
          </div>

          <span className="hidden xl:inline text-slate-600" aria-hidden="true">·</span>
          <p className="hidden xl:block text-xs text-cyan-300 font-medium truncate">
            Precision forecasts for informed decisions.
          </p>
          <span className="hidden sm:inline text-slate-600" aria-hidden="true">·</span>
          <p className="hidden sm:block font-mono text-[11px] text-slate-300 tabular-nums truncate">
            <span className="text-cyan-300 font-semibold">{sectorGrid}</span> · SD {stardate}
          </p>
        </div>

        {/* TV Calibration & Broadcast Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isOnline && (
            <span className="text-[11px] font-semibold text-amber-300 mr-1">Offline Cache</span>
          )}
          {isLoading && (
            <span className="text-[11px] font-semibold text-cyan-300 mr-1">Syncing…</span>
          )}

          <div
            role="group"
            aria-label="Temperature and wind units"
            className="inline-flex items-center rounded border border-slate-700 bg-[#0F172A] p-0.5"
          >
            <button
              type="button"
              onClick={() => onToggleUnit('C')}
              aria-pressed={unit === 'C'}
              className={`rounded px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                unit === 'C' ? 'bg-cyan-400 text-[#060A14]' : 'text-slate-300 hover:text-white'
              }`}
            >
              °C
            </button>
            <button
              type="button"
              onClick={() => onToggleUnit('F')}
              aria-pressed={unit === 'F'}
              className={`rounded px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                unit === 'F' ? 'bg-cyan-400 text-[#060A14]' : 'text-slate-300 hover:text-white'
              }`}
            >
              °F
            </button>
          </div>

          <div
            role="group"
            aria-label="TV screen calibration"
            className="hidden sm:inline-flex items-center rounded border border-slate-700 bg-[#0F172A] p-0.5"
          >
            {TV_SCALES.map((scaleKey) => {
              const spec = TV_SCALE_SPECS[scaleKey];
              const active = tvScale === scaleKey;
              return (
                <button
                  key={scaleKey}
                  type="button"
                  onClick={() => onSelectTvScale(scaleKey)}
                  aria-pressed={active}
                  title={spec.rangeDescription}
                  className={`rounded px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'bg-cyan-400 text-[#060A14]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {spec.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleTvKiosk}
            aria-pressed={tvKioskActive}
            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              tvKioskActive
                ? 'border-emerald-400 bg-emerald-400 text-[#060A14]'
                : 'border-cyan-500/40 bg-[#101930] text-cyan-200 hover:bg-cyan-500/15'
            }`}
          >
            {tvKioskActive ? (
              <>
                <Pause className="h-3 w-3" aria-hidden="true" />
                Cycle On
              </>
            ) : (
              <>
                <Play className="h-3 w-3 text-cyan-300" aria-hidden="true" />
                Auto-Cycle
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleReducedMotion}
            aria-pressed={reducedMotion}
            className={`rounded border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              reducedMotion
                ? 'border-violet-400 bg-violet-400 text-[#060A14]'
                : 'border-slate-700 bg-[#101930] text-slate-200 hover:border-cyan-500/50'
            }`}
          >
            {reducedMotion ? 'Motion: Reduced' : 'Reduce Motion'}
          </button>

          <button
            type="button"
            onClick={onExitTvMode}
            className="inline-flex items-center gap-1 rounded bg-cyan-400 px-2.5 py-1 text-[11px] font-bold text-[#060A14] hover:bg-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="h-3 w-3" aria-hidden="true" />
            Exit TV Display
          </button>
        </div>
      </header>

      {/* Main Zero-Scroll Single-Screen 12-Column Broadcast Matrix */}
      <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 p-2.5 sm:p-3 overflow-y-auto lg:overflow-hidden">
        {/* LEFT COLUMN (4 cols): Atmospheric Stage + 4 Primary KPIs + Country Top 5 Cities */}
        <div className="lg:col-span-4 flex flex-col gap-2.5 min-h-0">
          {/* Atmospheric Condition Stage */}
          <section
            aria-label="Current Location Weather Stage"
            className="relative overflow-hidden shrink-0 rounded-lg border border-cyan-500/30 bg-[#0E172E] p-3.5 shadow-[0_0_24px_rgba(34,211,238,0.08)]"
          >
            <WeatherAtmosphere
              condition={weather.current.condition}
              reducedMotion={reducedMotion}
              variant="wallboard"
            />
            <div className="relative z-10 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-mono text-cyan-300 truncate">
                  {weather.regionLabel} · {atmosphereProfile.label}
                </p>
                <h1 className="mt-0.5 font-display text-lg xl:text-2xl font-bold text-white leading-tight truncate">
                  <ScrambleText text={weather.locationName} reducedMotion={reducedMotion} />
                </h1>
                <p className="mt-0.5 text-xs text-slate-200 line-clamp-2 leading-snug">
                  {weather.summarySentence}
                </p>
                <p className="mt-1.5 font-mono text-[11px] text-slate-300 tabular-nums">
                  {weather.current.description} ·{' '}
                  <AnimatedNumber value={weather.current.pressureHpa} reducedMotion={reducedMotion} suffix=" hPa" />
                </p>
              </div>

              <div className="relative flex flex-col items-center justify-center shrink-0 rounded-lg border border-cyan-500/30 bg-[#080D1A]/75 p-2.5">
                <WeatherIcon
                  condition={weather.current.condition}
                  size={44}
                  reducedMotion={reducedMotion}
                />
              </div>
            </div>
          </section>

          {/* 4 Primary KPI Cards (2x2) */}
          <div className="grid grid-cols-2 gap-2 shrink-0">
            {/* Temp */}
            <div className="rounded-lg border border-cyan-500/25 bg-[#101930] p-2.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Temperature</span>
                {today && (
                  <span className="font-mono text-cyan-300 tabular-nums">
                    {formatTemp(today.tempMinC, unit)}°/{formatTemp(today.tempMaxC, unit)}°
                  </span>
                )}
              </div>
              <p className="mt-0.5 font-mono text-2xl xl:text-3xl font-bold text-white tabular-nums">
                <AnimatedNumber value={currentTemp} reducedMotion={reducedMotion} suffix={`°${unit}`} />
              </p>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                <motion.div
                  className="h-full origin-left rounded-full bg-gradient-to-r from-cyan-400 to-sky-300"
                  initial={false}
                  animate={{ scaleX: Math.max(0.14, Math.min(1, tempBounds.widthPct / 100)) }}
                  transition={{ duration: reducedMotion ? 0 : 0.4 }}
                />
              </div>
            </div>

            {/* Feels Like */}
            <div className="rounded-lg border border-violet-500/25 bg-[#101930] p-2.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Feels Like</span>
                <span className="font-mono text-violet-300 tabular-nums">
                  Δ {Math.round(weather.current.feelsLikeC - weather.current.tempC)}°
                </span>
              </div>
              <p className="mt-0.5 font-mono text-2xl xl:text-3xl font-bold text-white tabular-nums">
                <AnimatedNumber value={feelsLike} reducedMotion={reducedMotion} suffix={`°${unit}`} />
              </p>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                <motion.div
                  className="h-full origin-left rounded-full bg-gradient-to-r from-violet-400 to-cyan-400"
                  initial={false}
                  animate={{ scaleX: Math.max(0.12, Math.min(1, (50 + (weather.current.feelsLikeC - weather.current.tempC) * 5) / 100)) }}
                  transition={{ duration: reducedMotion ? 0 : 0.4 }}
                />
              </div>
            </div>

            {/* Wind + Compass */}
            <div className="rounded-lg border border-emerald-500/25 bg-[#101930] p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-400">Wind</p>
                <p className="mt-0.5 font-mono text-xl xl:text-2xl font-bold text-white tabular-nums truncate">
                  <AnimatedNumber value={Math.round(windValue)} reducedMotion={reducedMotion} suffix={` ${windUnitLabel}`} />
                </p>
                <p className="text-[11px] font-mono text-emerald-300">
                  {windDir} · {Math.round(weather.current.windDeg)}°
                </p>
              </div>
              <svg width="34" height="34" viewBox="0 0 44 44" fill="none" aria-hidden="true" className="shrink-0">
                <circle cx="22" cy="22" r="19" stroke="#334155" strokeWidth="1.2" />
                <motion.g
                  initial={false}
                  animate={{ rotate: compassAngle }}
                  transition={{ duration: reducedMotion ? 0 : 0.5 }}
                  className="wx-animated"
                >
                  <circle cx="22" cy="22" r="14" fill="none" stroke="none" />
                  <path d="M22 8L25.2 22H18.8L22 8Z" fill="#34D399" />
                  <path d="M22 36L24.5 22H19.5L22 36Z" fill="#475569" />
                </motion.g>
                <circle cx="22" cy="22" r="2.2" fill="#22D3EE" />
              </svg>
            </div>

            {/* Humidity + Moisture Gauge */}
            <div className="rounded-lg border border-sky-500/25 bg-[#101930] p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-400">Humidity</p>
                <p className="mt-0.5 font-mono text-xl xl:text-2xl font-bold text-white tabular-nums">
                  <AnimatedNumber value={humidityPct} reducedMotion={reducedMotion} suffix="%" />
                </p>
                <p className="text-[11px] text-slate-400 truncate">Moisture</p>
              </div>
              <svg width="34" height="34" viewBox="0 0 44 44" fill="none" aria-hidden="true" className="shrink-0">
                <defs>
                  <clipPath id="tv-humidity-clip">
                    <circle cx="22" cy="22" r="17.5" />
                  </clipPath>
                </defs>
                <circle cx="22" cy="22" r="18.5" stroke="#334155" strokeWidth="1.4" fill="#080D1A" />
                <g clipPath="url(#tv-humidity-clip)">
                  <motion.g
                    initial={false}
                    animate={{ y: 36 - (humidityPct / 100) * 32 }}
                    transition={{ duration: reducedMotion ? 0 : 0.45 }}
                  >
                    <path
                      d="M0 4 Q 11 0 22 4 T 44 4 T 66 4 L 66 44 L 0 44 Z"
                      fill="#22D3EE"
                      fillOpacity="0.45"
                      className={reducedMotion ? '' : 'wx-wave-glide'}
                    />
                  </motion.g>
                </g>
                <circle cx="22" cy="22" r="18.5" stroke="#22D3EE" strokeOpacity="0.5" strokeWidth="1" fill="none" />
              </svg>
            </div>
          </div>

          {/* Country Top 5 Major Cities */}
          <section
            aria-label={`Major Cities in ${displayedCountryTitle}`}
            className="flex-1 min-h-0 flex flex-col rounded-lg border border-cyan-500/25 bg-[#0C1324] p-2.5 overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 shrink-0">
              <h2 className="font-display text-xs font-bold text-white truncate">
                Major Cities in {displayedCountryTitle}
              </h2>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onStepHub(-1)}
                  aria-label="Previous city hub"
                  className="rounded border border-slate-700 bg-[#080D1A] p-1 text-slate-300 hover:border-cyan-400 hover:text-cyan-300 cursor-pointer"
                >
                  <ChevronLeft className="h-3 w-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onStepHub(1)}
                  aria-label="Next city hub"
                  className="rounded border border-slate-700 bg-[#080D1A] p-1 text-slate-300 hover:border-cyan-400 hover:text-cyan-300 cursor-pointer"
                >
                  <ChevronRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5">
              {countryCitiesLoading && visibleCountryCities.length === 0 ? (
                <div className="text-xs text-slate-400 py-4 text-center">Loading regional hubs…</div>
              ) : (
                visibleCountryCities.slice(0, 5).map((city) => {
                  const isActive =
                    Math.abs(city.lat - weather.lat) < 0.08 &&
                    Math.abs(city.lon - weather.lon) < 0.08;
                  return (
                    <button
                      key={`${city.name}-${city.lat.toFixed(2)}`}
                      type="button"
                      onClick={() => onSelectLocation(city.lat, city.lon, city.name, city.region)}
                      className={`relative overflow-hidden flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'border-cyan-400 bg-[#0F2544] text-white shadow-[0_0_16px_rgba(34,211,238,0.16)]'
                          : 'border-slate-800 bg-[#101930] text-slate-200 hover:border-cyan-500/45'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <WeatherIcon
                          condition={city.condition}
                          size={22}
                          reducedMotion={reducedMotion}
                          inverted={isActive}
                          className="shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{city.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">{city.description}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-cyan-300">
                          <Droplets className="h-2.5 w-2.5" aria-hidden="true" />
                          {Math.round(city.pop * 100)}%
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-300">
                          <Wind className="h-2.5 w-2.5" aria-hidden="true" />
                          {formatWindSpeed(city.windKmh, unit)}
                        </span>
                        <span className={`text-sm font-bold ${isActive ? 'text-cyan-300' : 'text-white'}`}>
                          {formatTemp(city.tempC, unit)}°
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* CENTER COLUMN (5 cols): Interactive Dark Radar Map + 12-Hour Zero-Scroll Grid */}
        <div className="lg:col-span-5 flex flex-col gap-2.5 min-h-0">
          {/* Interactive Dark Google Map */}
          <section
            aria-label="Live Interactive Radar Map"
            className="flex-1 min-h-[260px] lg:min-h-0 flex flex-col rounded-lg border border-cyan-500/25 bg-[#0C1324] overflow-hidden"
          >
            {/* Map Quick Bar */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#101930] px-2.5 py-2">
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Quick global hubs">
                {PRESET_CITIES.slice(0, 6).map((city: PresetCity) => {
                  const active =
                    Math.abs(city.lat - weather.lat) < 0.08 &&
                    Math.abs(city.lon - weather.lon) < 0.08;
                  return (
                    <button
                      key={city.id}
                      type="button"
                      onClick={() => onSelectLocation(city.lat, city.lon, city.name, city.region)}
                      className={`rounded px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-cyan-400 text-[#060A14] font-semibold'
                          : 'bg-[#080D1A] text-slate-300 border border-slate-800 hover:border-cyan-500/50'
                      }`}
                    >
                      {city.name}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <form onSubmit={handleQuickSearch} className="flex items-center gap-1">
                  <label htmlFor="tv-map-search" className="sr-only">
                    Search city or country
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-cyan-400" aria-hidden="true" />
                    <input
                      id="tv-map-search"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="City or country…"
                      className="w-32 sm:w-36 rounded border border-slate-700 bg-[#070B14] py-1 pl-6 pr-2 text-[11px] text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searchBusy || !searchQuery.trim()}
                    className="rounded bg-cyan-400 px-2 py-1 text-[11px] font-bold text-[#060A14] hover:bg-cyan-300 disabled:opacity-40 cursor-pointer"
                  >
                    Go
                  </button>
                </form>

                {inUsEuCoverage && (
                  <button
                    type="button"
                    onClick={() => setShowPrecipOverlay((prev) => !prev)}
                    aria-pressed={showPrecipOverlay}
                    className={`rounded border px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      showPrecipOverlay
                        ? 'border-cyan-400 bg-cyan-400 text-[#060A14]'
                        : 'border-slate-700 bg-[#080D1A] text-slate-300'
                    }`}
                  >
                    {showPrecipOverlay ? 'Radar: On' : 'Radar: Off'}
                  </button>
                )}
              </div>
            </div>

            <div className="relative flex-1 min-h-0 bg-[#070B14]">
              {showPrecipOverlay && inUsEuCoverage && !reducedMotion && !mapUnavailable && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 z-10 h-14 bg-gradient-to-b from-cyan-400/20 via-cyan-500/5 to-transparent wx-radar-scan"
                />
              )}

              {mapUnavailable ? (
                <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                  <MapPin className="h-6 w-6 text-cyan-400" aria-hidden="true" />
                  <p className="mt-2 font-display text-sm font-semibold text-white">
                    {weather.locationName} ({weather.lat.toFixed(2)}°, {weather.lon.toFixed(2)}°)
                  </p>
                </div>
              ) : (
                <GoogleMap
                  defaultCenter={{ lat: weather.lat, lng: weather.lon }}
                  defaultZoom={inUsEuCoverage ? 6 : 5}
                  mapId="DEMO_MAP_ID"
                  colorScheme="DARK"
                  gestureHandling="cooperative"
                  streetViewControl={false}
                  mapTypeControl={false}
                  fullscreenControl={false}
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  onClick={(ev) => {
                    const ll = ev.detail?.latLng;
                    if (ll) onSelectLocation(ll.lat, ll.lng);
                  }}
                  style={{ width: '100%', height: '100%' }}
                >
                  <WallboardMapSync lat={weather.lat} lon={weather.lon} />
                  <WallboardPrecipController enabled={showPrecipOverlay} inUsEuCoverage={inUsEuCoverage} />

                  {visibleCountryCities.map((city) => {
                    const isSel =
                      Math.abs(city.lat - weather.lat) < 0.08 &&
                      Math.abs(city.lon - weather.lon) < 0.08;
                    return (
                      <AdvancedMarker
                        key={`tv-city-${city.name}`}
                        position={{ lat: city.lat, lng: city.lon }}
                        title={city.name}
                        onClick={() => onSelectLocation(city.lat, city.lon, city.name, city.region)}
                      >
                        <Pin
                          background={isSel ? '#22D3EE' : '#0F172A'}
                          borderColor="#22D3EE"
                          glyphColor={isSel ? '#060A14' : '#22D3EE'}
                          scale={isSel ? 1.15 : 0.9}
                        />
                      </AdvancedMarker>
                    );
                  })}

                  {secondaryPresetPins.map((city) => {
                    const isSel =
                      Math.abs(city.lat - weather.lat) < 0.08 &&
                      Math.abs(city.lon - weather.lon) < 0.08;
                    return (
                      <AdvancedMarker
                        key={`tv-preset-${city.id}`}
                        position={{ lat: city.lat, lng: city.lon }}
                        title={city.name}
                        onClick={() => onSelectLocation(city.lat, city.lon, city.name, city.region)}
                      >
                        <Pin
                          background={isSel ? '#22D3EE' : '#1E293B'}
                          borderColor={isSel ? '#FFFFFF' : '#94A3B8'}
                          glyphColor={isSel ? '#060A14' : '#E2E8F0'}
                          scale={isSel ? 1.1 : 0.8}
                        />
                      </AdvancedMarker>
                    );
                  })}
                </GoogleMap>
              )}
            </div>
          </section>

          {/* 12-Hour Zero-Scroll 6x2 Grid */}
          <section
            aria-label="Next 12 Hours Zero-Scroll Grid"
            className="shrink-0 rounded-lg border border-cyan-500/25 bg-[#0C1324] p-2.5"
          >
            <div className="flex items-baseline justify-between gap-2 mb-2">
              <h2 className="font-display text-xs font-bold text-white">Next 12 Hours</h2>
              <span className="text-[11px] font-medium text-cyan-300 truncate">
                Highlighted: {weather.hourly[sig.hourIndex]?.label} ({sig.hourReason})
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {weather.hourly.slice(0, 12).map((hour, idx) => {
                const isHl = idx === sig.hourIndex;
                return (
                  <div
                    key={`${hour.timestamp}-${idx}`}
                    data-significant={isHl ? 'true' : 'false'}
                    className={`relative overflow-hidden rounded border px-2 py-1.5 flex flex-col justify-between ${
                      isHl
                        ? 'border-cyan-400 bg-[#0F2544] text-white shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                        : 'border-slate-800 bg-[#101930] text-slate-200'
                    }`}
                  >
                    <WeatherAtmosphere
                      condition={hour.condition}
                      reducedMotion={reducedMotion}
                      variant="card"
                    />
                    <div className="relative z-10 flex items-center justify-between text-[10px] font-mono">
                      <span className={isHl ? 'text-cyan-200 font-bold' : 'text-slate-400'}>{hour.label}</span>
                      <span className={isHl ? 'text-cyan-300 font-bold' : 'text-white font-semibold'}>
                        {formatTemp(hour.tempC, unit)}°
                      </span>
                    </div>
                    <div className="relative z-10 my-1 flex items-center justify-between">
                      <WeatherIcon
                        condition={hour.condition}
                        size={20}
                        reducedMotion={reducedMotion}
                        inverted={isHl}
                      />
                      <span className="font-mono text-[10px] text-cyan-300 tabular-nums">
                        {Math.round(hour.pop * 100)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN (3 cols): 5-Day Outlook + Cypher & Exo-World Wallboard Telemetry */}
        <div className="lg:col-span-3 flex flex-col gap-2.5 min-h-0">
          {/* 5-Day Operational Outlook */}
          <section
            aria-label="5-Day Operational Outlook"
            className="flex-1 min-h-0 flex flex-col justify-between rounded-lg border border-cyan-500/25 bg-[#0C1324] p-2.5"
          >
            <div className="flex items-baseline justify-between gap-2 pb-1.5 shrink-0">
              <h2 className="font-display text-xs font-bold text-white">5-Day Outlook</h2>
              <span className="text-[11px] font-medium text-cyan-300 truncate">
                {weather.daily[sig.dayIndex]?.dayLabel} · {sig.dayReason}
              </span>
            </div>

            <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5">
              {weather.daily.slice(0, 5).map((day, idx) => {
                const isHl = idx === sig.dayIndex;
                const thermalBar = computeThermalBarBounds(
                  envelopeMinC,
                  envelopeMaxC,
                  day.tempMinC,
                  day.tempMaxC
                );
                return (
                  <div
                    key={`${day.timestamp}-${idx}`}
                    data-significant={isHl ? 'true' : 'false'}
                    className={`relative overflow-hidden rounded-md border px-2.5 py-1.5 flex items-center justify-between gap-2 ${
                      isHl
                        ? 'border-cyan-400 bg-[#0F2544] text-white shadow-[0_0_16px_rgba(34,211,238,0.16)]'
                        : 'border-slate-800 bg-[#101930] text-slate-100'
                    }`}
                  >
                    <WeatherAtmosphere
                      condition={day.condition}
                      reducedMotion={reducedMotion}
                      variant="card"
                    />
                    <div className="relative z-10 flex items-center gap-2 min-w-0">
                      <WeatherIcon
                        condition={day.condition}
                        size={24}
                        reducedMotion={reducedMotion}
                        inverted={isHl}
                        className="shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">
                          {day.dayLabel} <span className="font-normal text-[10px] text-slate-400">{day.dateLabel}</span>
                        </div>
                        <div className={`text-[10px] truncate ${isHl ? 'text-cyan-300 font-semibold' : 'text-slate-400'}`}>
                          {isHl ? sig.dayReason : day.description}
                        </div>
                      </div>
                    </div>

                    <div className="relative z-10 flex flex-col items-end shrink-0 w-24">
                      <div className="font-mono text-xs font-bold tabular-nums">
                        <span className={isHl ? 'text-cyan-300' : 'text-white'}>
                          {formatTemp(day.tempMaxC, unit)}°
                        </span>
                        <span className="text-slate-400 font-normal"> / {formatTemp(day.tempMinC, unit)}°</span>
                      </div>
                      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                        <motion.div
                          className="h-full origin-left rounded-full bg-gradient-to-r from-violet-400 via-cyan-400 to-emerald-300"
                          initial={false}
                          animate={{ x: `${thermalBar.leftPct}%`, scaleX: thermalBar.widthPct / 100 }}
                          transition={{ duration: reducedMotion ? 0 : 0.4 }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Compact Sci-Fi Exo-World & Cypher Telemetry Panel */}
          <section
            aria-label="Cypher Dispatch and Exo-Atmospheric Panel"
            className="shrink-0 rounded-lg border border-cyan-500/25 bg-[#0C1324] p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Orbit className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                <h2 className="font-display text-xs font-bold text-white">Exo-World &amp; Cypher</h2>
              </div>
              <span className="font-mono text-[10px] text-violet-300">{exoSim.world.designation}</span>
            </div>

            <div className="flex flex-wrap gap-1" role="group" aria-label="TV Exo-World selector">
              {EXO_WORLDS.map((w) => {
                const active = selectedWorld === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setSelectedWorld(w.id)}
                    aria-pressed={active}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-cyan-400 text-[#060A14]'
                        : 'bg-[#101930] text-slate-300 border border-slate-800 hover:border-cyan-500/50'
                    }`}
                  >
                    {w.name.split(' ')[0]}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-12 gap-2 items-center rounded border border-slate-800 bg-[#070B14] p-2">
              <svg viewBox="0 0 220 168" className="col-span-6 w-full h-auto max-h-28" aria-hidden="true">
                {[0.35, 0.7, 1].map((r) => (
                  <polygon
                    key={r}
                    points={Array.from({ length: 6 }, (_, i) => {
                      const p = getRadarVertex(i, r);
                      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                    }).join(' ')}
                    fill="none"
                    stroke="#1E293B"
                    strokeWidth="1"
                  />
                ))}
                <motion.polygon
                  initial={false}
                  animate={{ points: earthPoly }}
                  transition={{ duration: reducedMotion ? 0 : 0.4 }}
                  fill="#A78BFA"
                  fillOpacity="0.16"
                  stroke="#A78BFA"
                  strokeWidth="1.2"
                  strokeDasharray="3 2"
                />
                <motion.polygon
                  initial={false}
                  animate={{ points: worldPoly }}
                  transition={{ duration: reducedMotion ? 0 : 0.4 }}
                  fill="#22D3EE"
                  fillOpacity="0.26"
                  stroke="#22D3EE"
                  strokeWidth="1.8"
                />
              </svg>
              <div className="col-span-6 space-y-1 font-mono tabular-nums text-[10px]">
                <div>
                  <span className="text-slate-400">Temp </span>
                  <span className="text-cyan-300 font-bold">{formatTemp(exoSim.tempC, unit)}°{unit}</span>
                </div>
                <div>
                  <span className="text-slate-400">Pres </span>
                  <span className="text-violet-300 font-bold">{exoSim.pressureHpa < 50 ? exoSim.pressureHpa.toFixed(1) : Math.round(exoSim.pressureHpa)} hPa</span>
                </div>
                <div>
                  <span className="text-slate-400">Wind </span>
                  <span className="text-emerald-300 font-bold">{formatWindSpeed(exoSim.windKmh, unit)}</span>
                </div>
                <div>
                  <span className="text-slate-400">Grav </span>
                  <span className="text-white font-bold">{exoSim.world.gravityG.toFixed(2)} g</span>
                </div>
              </div>
            </div>

            {/* Live Compact Cypher Readout */}
            <div className="rounded border border-cyan-500/30 bg-[#050811] p-2 overflow-hidden">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-300 whitespace-nowrap shrink-0">
                  <Lock className="h-2.5 w-2.5 text-cyan-400" aria-hidden="true" />
                  Cypher Dispatch
                </span>
                <div className="grid grid-cols-4 gap-1 shrink-0">
                  {CYPHER_ALGORITHMS.map((alg) => (
                    <button
                      key={alg.id}
                      type="button"
                      onClick={() => setCypherAlg(alg.id)}
                      className={`rounded px-1.5 py-0.5 text-[9px] font-mono text-center whitespace-nowrap shrink-0 cursor-pointer ${
                        cypherAlg === alg.id
                          ? 'bg-cyan-400 text-[#060A14] font-bold'
                          : 'bg-[#101930] text-slate-400 hover:text-cyan-300'
                      }`}
                    >
                      {alg.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
              <p className="font-mono text-[10px] text-cyan-300 truncate tabular-nums">
                {cypherResult.output}
              </p>
            </div>
          </section>
        </div>
      </main>

      {/* Quiet Zero-Scroll Broadcast Legal Footer */}
      <footer className="shrink-0 bg-[#050811] border-t border-cyan-500/20 px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
        <p className="truncate">
          Source: {weather.sourceAttribution} · Dynamic Mapping: Google Maps Platform · Forecasts are for informational purposes only. Avidan Support Limited assumes no liability for decisions made based on this data.
        </p>
        <p className="font-mono text-cyan-300 whitespace-nowrap shrink-0">
          Remote: ←/→ Switch Hub · T/Esc Exit TV
        </p>
      </footer>
    </div>
  );
};
