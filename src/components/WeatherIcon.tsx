import React from 'react';
import type { WeatherConditionKind } from '../types/weather';

interface WeatherIconProps {
  condition: WeatherConditionKind;
  size?: number;
  reducedMotion?: boolean;
  inverted?: boolean;
  className?: string;
}

export const WeatherIcon: React.FC<WeatherIconProps> = ({
  condition,
  size = 32,
  reducedMotion = false,
  inverted = false,
  className = '',
}) => {
  const anim = (cls: string) => (reducedMotion ? '' : `wx-animated ${cls}`);

  const cloudPrimary = inverted ? '#F8FAFC' : '#CBD5E1';
  const cloudBack = inverted ? '#94A3B8' : '#64748B';
  const cloudDark = inverted ? '#E2E8F0' : '#94A3B8';
  const cloudMid = inverted ? '#F1F5F9' : '#CBD5E1';
  const dropColor = inverted ? '#67E8F9' : '#22D3EE';
  const sunRays = inverted ? '#FDE047' : '#FBBF24';
  const sunCore = inverted ? '#FACC15' : '#F59E0B';
  const sunHalo = inverted ? '#FEF08A' : '#FDE047';
  const fogLine = inverted ? '#A5F3FC' : '#67E8F9';
  const windStroke = inverted ? '#67E8F9' : '#22D3EE';

  if (condition === 'clear') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <circle cx="18" cy="18" r="11.5" fill={sunHalo} opacity="0.2" className={anim('wx-halo')} />
        <circle cx="18" cy="18" r="9.2" stroke={sunRays} strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 4" className={anim('wx-spin')} />
        <g className={anim('wx-spin')}>
          <path
            d="M18 2.5v3.4M18 30.1v3.4M2.5 18h3.4M30.1 18h3.4M7.1 7.1l2.4 2.4M26.5 26.5l2.4 2.4M28.9 7.1l-2.4 2.4M9.5 26.5l-2.4 2.4"
            stroke={sunRays}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </g>
        <circle cx="18" cy="18" r="6.3" fill={sunCore} className={anim('wx-sun-pulse')} />
      </svg>
    );
  }

  if (condition === 'partly-cloudy') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <g className={anim('wx-sun-pulse')}>
          <circle cx="13.5" cy="13" r="6.8" fill={sunHalo} opacity="0.2" className={anim('wx-halo')} />
          <circle cx="13.5" cy="13" r="4.8" fill={sunCore} />
          <g className={anim('wx-spin')}>
            <path
              d="M13.5 4.6v2M6.8 8.2l1.4 1.4M5.2 13h2M20.2 8.2l-1.4 1.4M13.5 19.4V21.2M20.2 17.8l-1.4-1.4"
              stroke={sunRays}
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </g>
        </g>
        <g className={anim('wx-float')}>
          <path
            d="M11 26h14.5a4.5 4.5 0 0 0 .5-8.97A6.5 6.5 0 0 0 13.5 15a5 5 0 0 0-2.5 11Z"
            fill={cloudMid}
          />
        </g>
      </svg>
    );
  }

  if (condition === 'cloudy') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <g className={anim('wx-float-alt')} opacity="0.65">
          <path
            d="M14.5 19h11.5a3.5 3.5 0 0 0 .4-6.98A4.8 4.8 0 0 0 17 10.5a4 4 0 0 0-2.5 8.5Z"
            fill={cloudBack}
          />
        </g>
        <g className={anim('wx-float')}>
          <path
            d="M9.5 26.5h16a5 5 0 0 0 .6-9.96A7 7 0 0 0 12.7 14.5a5.5 5.5 0 0 0-3.2 12Z"
            fill={cloudPrimary}
          />
        </g>
      </svg>
    );
  }

  if (condition === 'fog') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <g className={anim('wx-float')}>
          <path
            d="M10.5 19.5h15a4 4 0 0 0 .4-7.98A5.8 5.8 0 0 0 14.5 9.5a4.6 4.6 0 0 0-4 10Z"
            fill={cloudMid}
          />
        </g>
        <path
          d="M7 23.5h22"
          stroke={fogLine}
          strokeWidth="2.2"
          strokeLinecap="round"
          className={anim('wx-mist-a')}
        />
        <path
          d="M9 27.5h18"
          stroke={fogLine}
          strokeWidth="2.2"
          strokeLinecap="round"
          className={anim('wx-mist-b')}
        />
      </svg>
    );
  }

  if (condition === 'drizzle' || condition === 'rain' || condition === 'heavy-rain') {
    const isHeavy = condition === 'heavy-rain';
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <g className={anim('wx-float')}>
          <path
            d="M9.5 20.5h17a4.5 4.5 0 0 0 .5-8.97A6.5 6.5 0 0 0 14.5 9.5a5 5 0 0 0-5 11Z"
            fill={cloudDark}
          />
        </g>
        <path
          d="M12.5 23l-1.8 5.2"
          stroke={dropColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          className={anim('wx-rain-1')}
        />
        <path
          d="M18.2 22.8l-1.8 5.4"
          stroke={dropColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          className={anim('wx-rain-2')}
        />
        <path
          d="M23.8 23.2l-1.8 5.2"
          stroke={dropColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          className={anim('wx-rain-3')}
        />
        {isHeavy && (
          <path
            d="M15.4 25.5l-1.4 4.2M21.2 25.5l-1.4 4.2"
            stroke={dropColor}
            strokeOpacity="0.85"
            strokeWidth="1.9"
            strokeLinecap="round"
            className={anim('wx-rain-1')}
          />
        )}
      </svg>
    );
  }

  if (condition === 'thunderstorm') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <g className={anim('wx-float')}>
          <path
            d="M9.5 20.5h17a4.5 4.5 0 0 0 .5-8.97A6.5 6.5 0 0 0 14.5 9.5a5 5 0 0 0-5 11Z"
            fill={cloudDark}
          />
        </g>
        <path
          d="M12.5 23.5l-1.2 3.5"
          stroke={dropColor}
          strokeWidth="2"
          strokeLinecap="round"
          className={anim('wx-rain-1')}
        />
        <path
          d="M24.5 23.5l-1.2 3.5"
          stroke={dropColor}
          strokeWidth="2"
          strokeLinecap="round"
          className={anim('wx-rain-2')}
        />
        <path
          d="M18.5 20L15 25.5h3.5l-1.5 5 5.5-6.5H19l1.5-4z"
          fill={sunCore}
          className={anim('wx-lightning')}
        />
      </svg>
    );
  }

  if (condition === 'snow') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <g className={anim('wx-float')}>
          <path
            d="M9.5 20.5h17a4.5 4.5 0 0 0 .5-8.97A6.5 6.5 0 0 0 14.5 9.5a5 5 0 0 0-5 11Z"
            fill={cloudPrimary}
          />
        </g>
        <circle cx="13" cy="25.5" r="1.7" fill={dropColor} className={anim('wx-snow-1')} />
        <circle cx="18.5" cy="26.5" r="1.7" fill={dropColor} className={anim('wx-snow-2')} />
        <circle cx="24" cy="25.5" r="1.7" fill={dropColor} className={anim('wx-snow-3')} />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M5 13.5h18a3 3 0 1 0-3-3"
        stroke={windStroke}
        strokeWidth="2.2"
        strokeLinecap="round"
        className={anim('wx-wind-1')}
      />
      <path
        d="M5 19.5h23a3 3 0 1 1-3 3"
        stroke={windStroke}
        strokeWidth="2.2"
        strokeLinecap="round"
        className={anim('wx-wind-2')}
      />
      <path
        d="M5 25.5h13"
        stroke={windStroke}
        strokeWidth="2.2"
        strokeLinecap="round"
        className={anim('wx-wind-3')}
      />
    </svg>
  );
};
