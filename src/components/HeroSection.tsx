import React, { useEffect, useRef } from 'react';
import { Loader2, Pause, Play, Tv } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { TempUnit, WeatherBundle } from '../types/weather';
import {
  computeThermalBarBounds,
  computeShortestCompassRotation,
  TV_SCALE_SPECS,
  type TVDisplayScale,
} from '../utils/tvDisplay';
import {
  buildHeroHeadline,
  degreesToCompass,
  formatTemp,
} from '../utils/weatherLogic';
import { computeSectorGridHash, computeStardate } from '../utils/scifiTelemetry';
import { AnimatedNumber } from './AnimatedNumber';
import { ScrambleText } from './ScrambleText';
import { WeatherAtmosphere } from './WeatherAtmosphere';
import { WeatherIcon } from './WeatherIcon';
import { PWAInstallButton } from './PWAInstallButton';

interface HeroSectionProps {
  weather: WeatherBundle;
  unit: TempUnit;
  onToggleUnit: (unit: TempUnit) => void;
  reducedMotion: boolean;
  onToggleReducedMotion: () => void;
  tvMode: boolean;
  tvScale: TVDisplayScale;
  tvKioskActive: boolean;
  onToggleTvMode: () => void;
  onSelectTvScale: (scale: TVDisplayScale) => void;
  onToggleTvKiosk: () => void;
  isLoading: boolean;
  isOnline: boolean;
}

const TV_SCALES: TVDisplayScale[] = ['auto', 'tv55', 'tv75', 'tv100'];

export const HeroSection: React.FC<HeroSectionProps> = ({
  weather,
  unit,
  onToggleUnit,
  reducedMotion,
  onToggleReducedMotion,
  tvMode,
  tvScale,
  tvKioskActive,
  onToggleTvMode,
  onSelectTvScale,
  onToggleTvKiosk,
  isLoading,
  isOnline,
}) => {
  const headline = buildHeroHeadline(weather.locationName, weather.summarySentence);
  const currentTemp = formatTemp(weather.current.tempC, unit);
  const feelsLike = formatTemp(weather.current.feelsLikeC, unit);
  const windValue = unit === 'F' ? weather.current.windKmh * 0.621371 : weather.current.windKmh;
  const windUnitLabel = unit === 'F' ? 'mph' : 'km/h';
  const windDir = degreesToCompass(weather.current.windDeg);
  const gustValue = weather.current.windGustKmh
    ? unit === 'F'
      ? weather.current.windGustKmh * 0.621371
      : weather.current.windGustKmh
    : null;

  const compassAngleRef = useRef<number>(weather.current.windDeg);
  const compassAngle = computeShortestCompassRotation(
    compassAngleRef.current,
    weather.current.windDeg
  );
  useEffect(() => {
    compassAngleRef.current = compassAngle;
  }, [compassAngle]);

  const sectorGrid = computeSectorGridHash(weather.lat, weather.lon);
  const stardate = computeStardate(weather.observedAt);

  const today = weather.daily[0];
  const envelopeMin = today ? Math.min(today.tempMinC, weather.current.tempC) - 2 : weather.current.tempC - 6;
  const envelopeMax = today ? Math.max(today.tempMaxC, weather.current.tempC) + 2 : weather.current.tempC + 6;
  const tempBounds = computeThermalBarBounds(
    envelopeMin,
    envelopeMax,
    envelopeMin,
    weather.current.tempC
  );

  const feelsDiffC = weather.current.feelsLikeC - weather.current.tempC;
  const feelsNormalized = Math.max(8, Math.min(100, 50 + feelsDiffC * 5));
  const humidityPct = Math.max(0, Math.min(100, Math.round(weather.current.humidity)));

  const updatedTime = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    day: 'numeric',
    month: 'short',
  }).format(new Date(weather.fetchedAt));

  return (
    <section
      id="forecast"
      aria-labelledby="hero-headline"
      className="relative overflow-hidden bg-[#080D1A] border-b border-cyan-500/20"
    >
      <WeatherAtmosphere
        condition={weather.current.condition}
        reducedMotion={reducedMotion}
        variant="hero"
      />
      <div className="relative z-10 tv-container py-8 sm:py-10">
        {/* Tagline & Utility Row */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-800/90">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-3 gap-y-1">
            <p className="text-sm font-semibold text-cyan-300">
              Precision forecasts for informed decisions.
            </p>
            <span className="hidden sm:inline text-slate-600" aria-hidden="true">
              ·
            </span>
            <motion.p
              key={`${weather.locationName}-${weather.observedAt}`}
              initial={reducedMotion ? false : { opacity: 0.4, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="text-xs text-slate-400"
            >
              {weather.regionLabel} · {weather.lat.toFixed(2)}°, {weather.lon.toFixed(2)}° ·{' '}
              <span className="font-mono text-cyan-300 tabular-nums">{sectorGrid}</span> ·{' '}
              <span className="font-mono text-violet-300 tabular-nums">SD {stardate}</span> · Updated {updatedTime}
            </motion.p>
            {!isOnline && (
              <>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-medium text-amber-300">
                  Offline mode (cached forecast)
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isLoading && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 mr-1"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" aria-hidden="true" />
                Updating forecast…
              </span>
            )}

            {/* Unit Segmented Control */}
            <div
              role="group"
              aria-label="Temperature and wind units"
              className="inline-flex items-center rounded-md border border-slate-700 bg-[#0F172A] p-0.5"
            >
              <button
                type="button"
                onClick={() => onToggleUnit('C')}
                aria-pressed={unit === 'C'}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  unit === 'C'
                    ? 'bg-cyan-400 text-[#060A14]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                °C · km/h
              </button>
              <button
                type="button"
                onClick={() => onToggleUnit('F')}
                aria-pressed={unit === 'F'}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  unit === 'F'
                    ? 'bg-cyan-400 text-[#060A14]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                °F · mph
              </button>
            </div>

            {/* 55"–100" TV Display Mode Toggle */}
            <button
              type="button"
              onClick={onToggleTvMode}
              aria-pressed={tvMode}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                tvMode
                  ? 'border-cyan-400 bg-cyan-400 text-[#060A14] shadow-[0_0_14px_rgba(34,211,238,0.28)]'
                  : 'border-slate-700 bg-[#101930] text-slate-200 hover:border-cyan-500/60 hover:text-cyan-200'
              }`}
            >
              <Tv className="h-3.5 w-3.5" aria-hidden="true" />
              {tvMode ? 'TV Display: On' : 'TV Display (55″–100″)'}
            </button>

            {/* Reduce Motion Toggle */}
            <button
              type="button"
              onClick={onToggleReducedMotion}
              aria-pressed={reducedMotion}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                reducedMotion
                  ? 'border-violet-400 bg-violet-400 text-[#060A14]'
                  : 'border-slate-700 bg-[#101930] text-slate-200 hover:border-cyan-500/60 hover:text-cyan-200'
              }`}
            >
              {reducedMotion ? 'Motion: Reduced' : 'Reduce Motion'}
            </button>

            <PWAInstallButton />
          </div>
        </div>

        {/* TV Display 55"-100" Calibration & Kiosk Bar */}
        <AnimatePresence>
          {tvMode && (
            <motion.div
              data-testid="tv-calibration-bar"
              initial={reducedMotion ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-cyan-500/30 bg-[#101930] px-4 py-3 shadow-[0_0_24px_rgba(34,211,238,0.08)]"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-cyan-300">
                  TV Screen Calibration:
                </span>
                <div
                  role="group"
                  aria-label="TV display diagonal scale"
                  className="inline-flex flex-wrap items-center gap-1 rounded-md border border-slate-700 bg-[#080D1A] p-0.5"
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
                        className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-cyan-400 text-[#060A14]'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        {spec.label}
                      </button>
                    );
                  })}
                </div>
                <span className="text-xs text-slate-400 hidden sm:inline">
                  {TV_SCALE_SPECS[tvScale].rangeDescription}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onToggleTvKiosk}
                  aria-pressed={tvKioskActive}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tvKioskActive
                      ? 'border-emerald-400 bg-emerald-400 text-[#060A14]'
                      : 'border-cyan-500/40 bg-[#080D1A] text-cyan-200 hover:bg-cyan-500/15'
                  }`}
                >
                  {tvKioskActive ? (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      Auto-Cycle Hubs: Active
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                      Auto-Cycle Hubs
                    </>
                  )}
                </button>
                <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap">
                  Remote keys: ↑↓ Sections · T TV Mode
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Hero Headline */}
        <motion.div
          key={`${weather.locationName}-${weather.observedAt}`}
          initial={reducedMotion ? false : { opacity: 0.72, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="mt-7 flex flex-col gap-4 md:flex-row md:items-center md:justify-between"
        >
          <div className="max-w-4xl">
            <h1
              id="hero-headline"
              className="font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-tight text-white leading-[1.15] [text-wrap:balance]"
            >
              <ScrambleText text={headline} reducedMotion={reducedMotion} />
            </h1>
            <p className="mt-2.5 text-sm sm:text-base text-slate-300">
              Current condition:{' '}
              <span className="font-medium text-cyan-300">{weather.current.description}</span>
              {' · '}Barometric pressure{' '}
              <span className="font-mono tabular-nums text-white font-medium">
                <AnimatedNumber
                  value={weather.current.pressureHpa}
                  reducedMotion={reducedMotion}
                  suffix=" hPa"
                />
              </span>
              {' · '}Source: {weather.sourceAttribution}
            </p>
          </div>

          <motion.div
            whileHover={reducedMotion ? undefined : { scale: 1.02 }}
            transition={{ duration: 0.18 }}
            className="flex items-center gap-3.5 self-start md:self-center shrink-0 rounded-lg border border-cyan-500/30 bg-[#101930] px-4 py-3 shadow-[0_0_24px_rgba(34,211,238,0.1)]"
          >
            <div className="relative flex items-center justify-center w-14 h-14 shrink-0">
              {!reducedMotion && (
                <>
                  <svg
                    viewBox="0 0 56 56"
                    fill="none"
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-14 w-14 wx-animated wx-spin"
                  >
                    <circle
                      cx="28"
                      cy="28"
                      r="25"
                      stroke="#22D3EE"
                      strokeOpacity="0.48"
                      strokeWidth="1.2"
                      strokeDasharray="7 9"
                    />
                  </svg>
                  <svg
                    viewBox="0 0 56 56"
                    fill="none"
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-14 w-14 wx-beacon-ring"
                  >
                    <circle
                      cx="28"
                      cy="28"
                      r="21"
                      stroke="#A78BFA"
                      strokeOpacity="0.35"
                      strokeWidth="1"
                    />
                  </svg>
                </>
              )}
              <WeatherIcon
                condition={weather.current.condition}
                size={42}
                reducedMotion={reducedMotion}
              />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-400">Observed Condition</p>
              <p className="text-sm font-semibold text-white">{weather.current.description}</p>
            </div>
          </motion.div>
        </motion.div>

        {/* 4-Metric Primary Strip with Neon Telemetry Micro-Visualizations */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4 lg:grid-cols-4">
          {/* Card 1: Temperature + Neon Cyan Thermal Scale */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.02, ease: [0.22, 1, 0.36, 1] }}
            whileHover={reducedMotion ? undefined : { y: -2 }}
            className="rounded-lg border border-cyan-500/25 bg-[#101930] p-5 transition-colors hover:border-cyan-400/50"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-400">Temperature</p>
              {today && (
                <span className="font-mono text-[11px] text-cyan-300 tabular-nums">
                  {formatTemp(today.tempMinC, unit)}° / {formatTemp(today.tempMaxC, unit)}°
                </span>
              )}
            </div>
            <p
              data-testid="metric-temp"
              className="mt-2 font-mono text-4xl sm:text-5xl font-semibold tracking-tight text-white tabular-nums"
            >
              <AnimatedNumber value={currentTemp} reducedMotion={reducedMotion} suffix={`°${unit}`} />
            </p>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <motion.div
                className="h-full origin-left rounded-full bg-gradient-to-r from-cyan-400 to-sky-300 shadow-[0_0_10px_rgba(34,211,238,0.5)]"
                initial={false}
                animate={{ scaleX: Math.max(0.12, Math.min(1, tempBounds.widthPct / 100)) }}
                transition={{ duration: reducedMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Surface air observation
            </p>
          </motion.div>

          {/* Card 2: Feels Like + Violet/Cyan Delta Bar */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
            whileHover={reducedMotion ? undefined : { y: -2 }}
            className="rounded-lg border border-violet-500/25 bg-[#101930] p-5 transition-colors hover:border-violet-400/50"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-400">Feels Like</p>
              <span className="font-mono text-[11px] text-violet-300 tabular-nums">
                Δ {feelsDiffC >= 0 ? `+${Math.round(feelsDiffC)}` : Math.round(feelsDiffC)}°C
              </span>
            </div>
            <p
              data-testid="metric-feels-like"
              className="mt-2 font-mono text-4xl sm:text-5xl font-semibold tracking-tight text-white tabular-nums"
            >
              <AnimatedNumber value={feelsLike} reducedMotion={reducedMotion} suffix={`°${unit}`} />
            </p>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <motion.div
                className="h-full origin-left rounded-full bg-gradient-to-r from-violet-400 to-cyan-400 shadow-[0_0_10px_rgba(167,139,250,0.45)]"
                initial={false}
                animate={{ scaleX: feelsNormalized / 100 }}
                transition={{ duration: reducedMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Apparent thermal index
            </p>
          </motion.div>

          {/* Card 3: Wind + Luminous Neon Compass Rose */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            whileHover={reducedMotion ? undefined : { y: -2 }}
            className="rounded-lg border border-emerald-500/25 bg-[#101930] p-5 transition-colors hover:border-emerald-400/50"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-slate-400">Wind</p>
                <p
                  data-testid="metric-wind"
                  className="mt-2 font-mono text-3xl sm:text-4xl font-semibold tracking-tight text-white tabular-nums"
                >
                  <AnimatedNumber
                    value={Math.round(windValue)}
                    reducedMotion={reducedMotion}
                    suffix={` ${windUnitLabel}`}
                  />
                </p>
              </div>
              <svg
                width="44"
                height="44"
                viewBox="0 0 44 44"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <circle cx="22" cy="22" r="19" stroke="#334155" strokeWidth="1.2" />
                <text x="22" y="8" textAnchor="middle" className="fill-cyan-300 font-mono text-[7px] font-semibold">N</text>
                <motion.g
                  initial={false}
                  animate={{ rotate: compassAngle }}
                  transition={{ duration: reducedMotion ? 0 : 0.55, ease: [0.22, 1, 0.36, 1] }}
                  className="wx-animated"
                >
                  <circle cx="22" cy="22" r="14" fill="none" stroke="none" />
                  <path d="M22 8L25.2 22H18.8L22 8Z" fill="#34D399" />
                  <path d="M22 36L24.5 22H19.5L22 36Z" fill="#475569" />
                </motion.g>
                <circle cx="22" cy="22" r="2.2" fill="#22D3EE" />
              </svg>
            </div>
            <p className="mt-3 text-xs text-slate-300 tabular-nums">
              Direction <span className="text-emerald-300 font-medium">{windDir}</span> (
              <AnimatedNumber value={weather.current.windDeg} reducedMotion={reducedMotion} suffix="°" />
              )
              {gustValue !== null && (
                <>
                  {' · Gusts '}
                  <AnimatedNumber
                    value={Math.round(gustValue)}
                    reducedMotion={reducedMotion}
                    suffix={` ${windUnitLabel}`}
                  />
                </>
              )}
            </p>
          </motion.div>

          {/* Card 4: Humidity + Neon Cyan Moisture Gauge */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
            whileHover={reducedMotion ? undefined : { y: -2 }}
            className="rounded-lg border border-sky-500/25 bg-[#101930] p-5 transition-colors hover:border-sky-400/50"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-slate-400">Humidity</p>
                <p
                  data-testid="metric-humidity"
                  className="mt-2 font-mono text-4xl sm:text-5xl font-semibold tracking-tight text-white tabular-nums"
                >
                  <AnimatedNumber value={humidityPct} reducedMotion={reducedMotion} suffix="%" />
                </p>
              </div>
              <svg
                width="44"
                height="44"
                viewBox="0 0 44 44"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <defs>
                  <clipPath id="humidity-gauge-clip">
                    <circle cx="22" cy="22" r="17.5" />
                  </clipPath>
                </defs>
                <circle cx="22" cy="22" r="18.5" stroke="#334155" strokeWidth="1.4" fill="#080D1A" />
                <g clipPath="url(#humidity-gauge-clip)">
                  <motion.g
                    initial={false}
                    animate={{ y: 36 - (humidityPct / 100) * 32 }}
                    transition={{ duration: reducedMotion ? 0 : 0.5, ease: [0.22, 1, 0.36, 1] }}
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
            <p className="mt-3 text-xs text-slate-400">
              Relative atmospheric moisture
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  );
};
