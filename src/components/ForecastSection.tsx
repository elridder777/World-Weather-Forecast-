import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import type { TempUnit, WeatherBundle } from '../types/weather';
import { computeThermalBarBounds } from '../utils/tvDisplay';
import {
  formatTemp,
  identifySignificantWeatherChange,
} from '../utils/weatherLogic';
import { AnimatedNumber } from './AnimatedNumber';
import { WeatherAtmosphere } from './WeatherAtmosphere';
import { WeatherIcon } from './WeatherIcon';

interface ForecastSectionProps {
  weather: WeatherBundle;
  unit: TempUnit;
  reducedMotion: boolean;
}

export const ForecastSection: React.FC<ForecastSectionProps> = ({
  weather,
  unit,
  reducedMotion,
}) => {
  const sig = identifySignificantWeatherChange(weather.hourly, weather.daily);
  const windUnitLabel = unit === 'F' ? 'mph' : 'km/h';

  const { envelopeMinC, envelopeMaxC } = useMemo(() => {
    const mins = weather.daily.map((d) => d.tempMinC);
    const maxs = weather.daily.map((d) => d.tempMaxC);
    return {
      envelopeMinC: mins.length ? Math.min(...mins) : 0,
      envelopeMaxC: maxs.length ? Math.max(...maxs) : 25,
    };
  }, [weather.daily]);

  return (
    <section
      id="outlook"
      aria-labelledby="outlook-heading"
      className="bg-[#080D1A] border-b border-cyan-500/20"
    >
      <div className="tv-container py-10">
        {/* 12-Hour Hourly Strip */}
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2
                id="outlook-heading"
                className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white"
              >
                Next 12 Hours
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                Hourly progression with the primary weather transition highlighted in luminous cyan.
              </p>
            </div>
            <p className="text-xs font-medium text-cyan-300">
              Highlighted hour: {weather.hourly[sig.hourIndex]?.label} ({sig.hourReason})
            </p>
          </div>

          <div
            data-testid="hourly-forecast-strip"
            className="mt-5 flex gap-3 overflow-x-auto pb-3 forecast-strip-scroll min-[1840px]:grid min-[1840px]:grid-cols-6 min-[2400px]:grid-cols-12 min-[1840px]:overflow-visible"
          >
            {weather.hourly.map((hour, idx) => {
              const isHighlighted = idx === sig.hourIndex;
              const temp = formatTemp(hour.tempC, unit);
              const popPct = Math.round(hour.pop * 100);
              const windVal = Math.round(unit === 'F' ? hour.windKmh * 0.621371 : hour.windKmh);

              return (
                <motion.article
                  key={`${weather.locationName}-${hour.timestamp}-${idx}`}
                  data-significant={isHighlighted ? 'true' : 'false'}
                  initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: reducedMotion ? 0 : 0.24,
                    delay: reducedMotion ? 0 : idx * 0.02,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  whileHover={reducedMotion ? undefined : { y: -2 }}
                  className={`relative overflow-hidden flex min-w-[132px] min-[1840px]:min-w-0 shrink-0 flex-col justify-between rounded-lg border p-3.5 transition-colors ${
                    isHighlighted
                      ? 'border-cyan-400 bg-[#0F2544] text-white shadow-[0_0_24px_rgba(34,211,238,0.18)]'
                      : 'border-slate-800 bg-[#101930] text-slate-100 hover:border-cyan-500/45'
                  }`}
                >
                  <WeatherAtmosphere
                    condition={hour.condition}
                    reducedMotion={reducedMotion}
                    variant="card"
                  />
                  <div className="relative z-10">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          isHighlighted ? 'text-cyan-200' : 'text-slate-300'
                        }`}
                      >
                        {hour.label}
                      </span>
                      {isHighlighted && (
                        <span className="text-[11px] font-semibold text-cyan-300 whitespace-nowrap">
                          {sig.hourReason}
                        </span>
                      )}
                    </div>

                    <div className="my-3 flex items-center justify-between">
                      <WeatherIcon
                        condition={hour.condition}
                        size={28}
                        reducedMotion={reducedMotion}
                        inverted={isHighlighted}
                      />
                      <span
                        className={`font-mono text-xl font-bold tabular-nums ${
                          isHighlighted ? 'text-cyan-300' : 'text-white'
                        }`}
                      >
                        <AnimatedNumber value={temp} reducedMotion={reducedMotion} suffix={`°${unit}`} />
                      </span>
                    </div>
                  </div>

                  <div
                    className={`relative z-10 space-y-1 text-xs tabular-nums ${
                      isHighlighted ? 'text-slate-200' : 'text-slate-300'
                    }`}
                  >
                    <p className="truncate font-medium text-slate-100">{hour.description}</p>
                    <p>
                      Precip <AnimatedNumber value={popPct} reducedMotion={reducedMotion} suffix="%" />
                    </p>
                    <div
                      className={`h-1 w-full overflow-hidden rounded-full ${
                        isHighlighted ? 'bg-slate-900/70' : 'bg-slate-800'
                      }`}
                    >
                      <motion.div
                        className={`h-full origin-left rounded-full ${
                          isHighlighted
                            ? 'bg-gradient-to-r from-cyan-300 to-emerald-300'
                            : 'bg-cyan-400'
                        }`}
                        initial={false}
                        animate={{ scaleX: Math.max(0.04, hour.pop) }}
                        transition={{ duration: reducedMotion ? 0 : 0.4, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </div>
                    <p className="text-slate-400">
                      Wind <AnimatedNumber value={windVal} reducedMotion={reducedMotion} suffix={` ${windUnitLabel}`} />
                    </p>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>

        {/* 5-Day Daily Forecast Card Row */}
        <div className="mt-10 pt-8 border-t border-slate-800/90">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
                5-Day Operational Outlook
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                Daily high/low temperature range, precipitation risk, and peak wind estimates.
              </p>
            </div>
            <p className="text-xs font-medium text-cyan-300">
              Primary shift: {weather.daily[sig.dayIndex]?.dayLabel} ({sig.dayReason})
            </p>
          </div>

          <div
            data-testid="daily-forecast-row"
            className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5"
          >
            {weather.daily.map((day, idx) => {
              const isHighlighted = idx === sig.dayIndex;
              const maxT = formatTemp(day.tempMaxC, unit);
              const minT = formatTemp(day.tempMinC, unit);
              const popPct = Math.round(day.pop * 100);
              const windMaxVal = Math.round(unit === 'F' ? day.windMaxKmh * 0.621371 : day.windMaxKmh);
              const thermalBar = computeThermalBarBounds(
                envelopeMinC,
                envelopeMaxC,
                day.tempMinC,
                day.tempMaxC
              );

              return (
                <motion.article
                  key={`${weather.locationName}-${day.timestamp}-${idx}`}
                  data-significant={isHighlighted ? 'true' : 'false'}
                  initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: reducedMotion ? 0 : 0.28,
                    delay: reducedMotion ? 0 : idx * 0.045,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  whileHover={reducedMotion ? undefined : { y: -2 }}
                  className={`relative overflow-hidden flex flex-col justify-between rounded-lg border p-4 transition-colors ${
                    isHighlighted
                      ? 'border-cyan-400 bg-[#0F2544] text-white shadow-[0_0_24px_rgba(34,211,238,0.18)]'
                      : 'border-slate-800 bg-[#101930] text-slate-100 hover:border-cyan-500/45'
                  }`}
                >
                  <WeatherAtmosphere
                    condition={day.condition}
                    reducedMotion={reducedMotion}
                    variant="card"
                  />
                  <div className="relative z-10">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-bold text-white">
                          {day.dayLabel}
                        </h3>
                        <p
                          className={`text-xs ${
                            isHighlighted ? 'text-cyan-200' : 'text-slate-400'
                          }`}
                        >
                          {day.dateLabel}
                        </p>
                      </div>
                      <WeatherIcon
                        condition={day.condition}
                        size={30}
                        reducedMotion={reducedMotion}
                        inverted={isHighlighted}
                      />
                    </div>

                    {isHighlighted && (
                      <p className="mt-2 text-xs font-semibold text-cyan-300">
                        Significant change · {sig.dayReason}
                      </p>
                    )}

                    <p
                      className={`mt-3 text-sm font-medium ${
                        isHighlighted ? 'text-slate-100' : 'text-slate-200'
                      }`}
                    >
                      {day.description}
                    </p>
                  </div>

                  <div className="relative z-10 mt-4 pt-3 border-t border-white/10">
                    <div className="flex items-baseline justify-between font-mono tabular-nums">
                      <span
                        className={`text-lg font-bold ${
                          isHighlighted ? 'text-cyan-300' : 'text-white'
                        }`}
                      >
                        <AnimatedNumber value={maxT} reducedMotion={reducedMotion} suffix={`°${unit}`} />
                      </span>
                      <span className="text-sm text-slate-400">
                        Low <AnimatedNumber value={minT} reducedMotion={reducedMotion} suffix={`°${unit}`} />
                      </span>
                    </div>

                    {/* Animated 5-Day Thermal Range Envelope Bar */}
                    <div
                      aria-hidden="true"
                      className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${
                        isHighlighted ? 'bg-slate-900/70' : 'bg-slate-800'
                      }`}
                    >
                      <motion.div
                        className="h-full rounded-full origin-left bg-gradient-to-r from-violet-400 via-cyan-400 to-emerald-300"
                        initial={false}
                        animate={{
                          x: `${thermalBar.leftPct}%`,
                          scaleX: thermalBar.widthPct / 100,
                        }}
                        transition={{ duration: reducedMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </div>

                    <div className="mt-2 flex items-center justify-between text-xs tabular-nums text-slate-300">
                      <span>
                        Precip <AnimatedNumber value={popPct} reducedMotion={reducedMotion} suffix="%" />
                      </span>
                      <span>
                        Wind <AnimatedNumber value={windMaxVal} reducedMotion={reducedMotion} suffix={` ${windUnitLabel}`} />
                      </span>
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
