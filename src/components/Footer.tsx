import React from 'react';
import type { WeatherBundle } from '../types/weather';

interface FooterProps {
  weather: WeatherBundle;
}

export const Footer: React.FC<FooterProps> = ({ weather }) => {
  return (
    <footer className="bg-[#060A14] text-slate-300">
      <div className="tv-container py-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="font-display text-base font-semibold text-white">
              Avidan Support Limited
            </p>
            <p className="mt-1 text-sm text-cyan-300">
              Precision forecasts for informed decisions.
            </p>
          </div>

          <div className="text-xs text-slate-400 space-y-1.5 max-w-xl">
            <p>
              <strong className="font-semibold text-slate-200">Data Attribution:</strong>{' '}
              Meteorological observations via {weather.sourceAttribution} (OpenWeatherMap One Call 3.0 commercial proxy architecture, 15-minute server &amp; offline cache). Dynamic mapping &amp; geocoding powered by Google Maps Platform. Precipitation overlay tiles cached for up to 1 hour.
            </p>
            <p>
              Google Maps Platform{' '}
              <a
                href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-cyan-300 hover:text-cyan-200"
              >
                Terms of Service
              </a>{' '}
              and{' '}
              <a
                href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-cyan-300 hover:text-cyan-200"
              >
                End User Terms
              </a>
              .
            </p>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-cyan-500/20 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-400">
          <p className="font-medium text-slate-200">
            Forecasts are for informational purposes only. Avidan Support Limited assumes no liability for decisions made based on this data.
          </p>
          <p className="shrink-0 text-slate-400">
            © {new Date().getFullYear()} Avidan Support Limited
          </p>
        </div>
      </div>
    </footer>
  );
};
