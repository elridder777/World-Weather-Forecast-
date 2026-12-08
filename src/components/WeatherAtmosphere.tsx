import React, { useMemo } from 'react';
import type { WeatherConditionKind } from '../types/weather';
import { getAtmosphereMotionProfile } from '../utils/tvDisplay';

interface WeatherAtmosphereProps {
  condition: WeatherConditionKind;
  reducedMotion?: boolean;
  variant?: 'hero' | 'card' | 'wallboard';
  className?: string;
}

export const WeatherAtmosphere: React.FC<WeatherAtmosphereProps> = ({
  condition,
  reducedMotion = false,
  variant = 'hero',
  className = '',
}) => {
  const profile = useMemo(() => getAtmosphereMotionProfile(condition), [condition]);

  const count = useMemo(() => {
    if (variant === 'card') {
      return Math.min(profile.particleCount, profile.effect === 'rain' || profile.effect === 'storm' ? 9 : profile.effect === 'snow' ? 8 : 4);
    }
    if (variant === 'wallboard') {
      return Math.round(profile.particleCount * 0.85);
    }
    return profile.particleCount;
  }, [profile.effect, profile.particleCount, variant]);

  const opacityClass =
    variant === 'card'
      ? 'opacity-45'
      : variant === 'wallboard'
      ? 'opacity-75'
      : 'opacity-80';

  if (reducedMotion) {
    return (
      <div
        aria-hidden="true"
        data-atmosphere={profile.effect}
        className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
        style={{
          background: `radial-gradient(circle at 84% 18%, ${profile.accentGlowCss}, transparent 62%)`,
        }}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      data-atmosphere={profile.effect}
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      {/* Subtle atmospheric illumination glow */}
      <div
        className="absolute inset-0"
        style={{
          background:
            profile.effect === 'sunshine' || profile.effect === 'sun-clouds'
              ? `radial-gradient(circle at 86% 14%, ${profile.accentGlowCss}, transparent 62%)`
              : `radial-gradient(circle at 78% 18%, ${profile.accentGlowCss}, transparent 65%)`,
        }}
      />

      {/* Sunshine & Solar Rays */}
      {(profile.effect === 'sunshine' || profile.effect === 'sun-clouds') && (
        <div className={`absolute -right-12 -top-12 ${variant === 'card' ? 'h-32 w-32' : 'h-64 w-64'} ${opacityClass}`}>
          <div className="wx-sunbeam-corona absolute inset-3 rounded-full bg-amber-400/20 blur-xl" />
          <svg viewBox="0 0 200 200" fill="none" className="h-full w-full wx-sunbeam-rotate">
            {Array.from({ length: 12 }).map((_, idx) => {
              const deg = idx * 30;
              return (
                <polygon
                  key={idx}
                  points="100,100 92,4 108,4"
                  fill="url(#wx-sunbeam-grad)"
                  transform={`rotate(${deg} 100 100)`}
                />
              );
            })}
            <defs>
              <linearGradient id="wx-sunbeam-grad" x1="100" y1="100" x2="100" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#FDE047" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      )}

      {/* Drifting Clouds (Overcast or Partly Cloudy) */}
      {(profile.effect === 'clouds' || profile.effect === 'sun-clouds') && (
        <div className={`absolute inset-0 ${opacityClass}`}>
          {Array.from({ length: Math.min(count, 4) }).map((_, i) => (
            <div
              key={i}
              className="wx-ambient-cloud absolute rounded-full bg-slate-300/15 blur-md"
              style={{
                top: `${12 + i * 22}%`,
                left: `${(i * 27) % 75}%`,
                width: variant === 'card' ? `${48 + (i % 2) * 20}px` : `${120 + (i % 3) * 45}px`,
                height: variant === 'card' ? '14px' : '28px',
                animationDuration: `${11 + i * 3}s`,
                animationDelay: `${-i * 2.5}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Rolling Mist / Fog Bands */}
      {profile.effect === 'fog' && (
        <div className={`absolute inset-0 ${opacityClass}`}>
          {Array.from({ length: count }).map((_, i) => (
            <div
              key={i}
              className="wx-ambient-fog absolute inset-x-[-20%] h-5 rounded-full bg-gradient-to-r from-transparent via-cyan-200/20 to-transparent blur-sm"
              style={{
                top: `${16 + i * 17}%`,
                animationDuration: `${8 + i * 2.1}s`,
                animationDelay: `${-i * 1.6}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Active Rainfall & Downpour + Splash Ripples */}
      {(profile.effect === 'rain' || profile.effect === 'storm') && (
        <div className={`absolute inset-0 ${opacityClass}`}>
          {Array.from({ length: count }).map((_, i) => {
            const leftPct = ((i * 37 + 11) % 96) + 2;
            const duration = (variant === 'card' ? 1.15 : 1.05) / profile.speedMultiplier + (i % 4) * 0.14;
            const delay = -((i * 0.29) % 1.4);
            const dropHeight = variant === 'card' ? 12 + (i % 3) * 3 : 18 + (i % 4) * 6;
            return (
              <span
                key={`drop-${i}`}
                className="wx-ambient-rain-drop absolute top-0 w-[1.5px] rounded-full bg-gradient-to-b from-transparent via-cyan-300 to-sky-200"
                style={{
                  left: `${leftPct}%`,
                  height: `${dropHeight}px`,
                  animationDuration: `${duration.toFixed(2)}s`,
                  animationDelay: `${delay.toFixed(2)}s`,
                }}
              />
            );
          })}

          {variant !== 'card' &&
            Array.from({ length: 5 }).map((_, rIdx) => (
              <span
                key={`ripple-${rIdx}`}
                className="wx-ambient-rain-ripple absolute bottom-2 h-1.5 w-6 rounded-full border border-cyan-300/60"
                style={{
                  left: `${12 + rIdx * 19}%`,
                  animationDuration: `${(1.3 / profile.speedMultiplier + rIdx * 0.18).toFixed(2)}s`,
                  animationDelay: `${-(rIdx * 0.31)}s`,
                }}
              />
            ))}
        </div>
      )}

      {/* Convective Thunderstorm Lightning Illumination Flash */}
      {profile.effect === 'storm' && (
        <div className="wx-ambient-lightning-sky absolute inset-0 bg-gradient-to-b from-amber-300/20 via-cyan-300/10 to-transparent" />
      )}

      {/* Snowfall Flakes */}
      {profile.effect === 'snow' && (
        <div className={`absolute inset-0 ${opacityClass}`}>
          {Array.from({ length: count }).map((_, i) => {
            const leftPct = ((i * 43 + 7) % 94) + 3;
            const sizePx = variant === 'card' ? 3 : 3.5 + (i % 3) * 1.5;
            const duration = 3.4 + (i % 4) * 0.65;
            const delay = -((i * 0.55) % 3.2);
            return (
              <span
                key={`flake-${i}`}
                className="wx-ambient-snow-flake absolute top-0 rounded-full bg-sky-100 shadow-[0_0_6px_rgba(186,230,253,0.85)]"
                style={{
                  left: `${leftPct}%`,
                  width: `${sizePx}px`,
                  height: `${sizePx}px`,
                  animationDuration: `${duration.toFixed(2)}s`,
                  animationDelay: `${delay.toFixed(2)}s`,
                }}
              />
            );
          })}
        </div>
      )}

      {/* High Wind Shear Streamlines */}
      {profile.effect === 'wind' && (
        <div className={`absolute inset-0 ${opacityClass}`}>
          {Array.from({ length: count }).map((_, i) => (
            <span
              key={`gust-${i}`}
              className="wx-ambient-wind-streak absolute left-0 h-[1.5px] rounded-full bg-gradient-to-r from-transparent via-emerald-300 to-cyan-300"
              style={{
                top: `${14 + i * 15}%`,
                width: variant === 'card' ? '38%' : `${28 + (i % 3) * 14}%`,
                animationDuration: `${1.5 + (i % 3) * 0.35}s`,
                animationDelay: `${-(i * 0.32)}s`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
