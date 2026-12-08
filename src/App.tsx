import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { MotionConfig } from 'motion/react';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { WeatherMapSection } from './components/WeatherMapSection';
import { ForecastSection } from './components/ForecastSection';
import { SciFiCypherSection } from './components/SciFiCypherSection';
import { DeepResearchSection } from './components/DeepResearchSection';
import { Footer } from './components/Footer';
import { TVWallboard } from './components/TVWallboard';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type { CountryCitiesResponse, TempUnit, WeatherBundle } from './types/weather';
import {
  PRESET_CITIES,
  DEFAULT_CITY,
  createOfflineSeedBundle,
} from './utils/weatherLogic';
import {
  getNextKioskCityIndex,
  stepKioskCityIndex,
  type TVDisplayScale,
} from './utils/tvDisplay';
import {
  getAllCachedLocations,
  getCachedCountryCities,
  getCachedWeather,
  loadLastLocation,
  loadUserPrefs,
  saveCachedCountryCities,
  saveCachedWeather,
  saveLastLocation,
  saveUserPrefs,
  seedInitialOfflineCache,
} from './utils/offlineCache';

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

const NON_COUNTRY_REGION_LABELS = new Set([
  'Global Sector',
  'US/EU Coverage Zone',
  'Offshore / Remote Coordinate',
  'Selected Location',
  'Selected Sector',
  'Global',
]);

function deriveCountryMeta(weather: WeatherBundle): { countryName: string; countryCode: string } {
  if (weather.countryName && !NON_COUNTRY_REGION_LABELS.has(weather.countryName)) {
    return {
      countryName: weather.countryName,
      countryCode: weather.countryCode || '',
    };
  }
  const regionTail = weather.regionLabel?.includes(',')
    ? weather.regionLabel.split(',').pop()?.trim() || ''
    : weather.regionLabel?.trim() || '';
  if (regionTail && !NON_COUNTRY_REGION_LABELS.has(regionTail)) {
    return {
      countryName: regionTail,
      countryCode: weather.countryCode || '',
    };
  }
  return { countryName: 'United Kingdom', countryCode: 'GB' };
}

export default function App() {
  const isOnline = useOnlineStatus();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [prefs, setPrefs] = useState(() => loadUserPrefs());
  const [tvKioskActive, setTvKioskActive] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const [coords, setCoords] = useState<{ lat: number; lon: number; name?: string; region?: string }>(() => {
    const saved = loadLastLocation();
    return saved
      ? { lat: saved.lat, lon: saved.lon, name: saved.name, region: saved.region }
      : { lat: DEFAULT_CITY.lat, lon: DEFAULT_CITY.lon, name: DEFAULT_CITY.name, region: DEFAULT_CITY.region };
  });

  const [weather, setWeather] = useState<WeatherBundle>(() => {
    const cached = getCachedWeather(coords.lat, coords.lon);
    if (cached) return cached.bundle;
    return createOfflineSeedBundle(coords.lat, coords.lon, coords.name, coords.region);
  });

  const [isLoading, setIsLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [cachedLocations, setCachedLocations] = useState(() => getAllCachedLocations());

  const { countryName: activeCountryName, countryCode: activeCountryCode } = useMemo(
    () => deriveCountryMeta(weather),
    [weather]
  );

  const [countryCities, setCountryCities] = useState<CountryCitiesResponse | null>(() => {
    const cached = getCachedCountryCities(activeCountryName);
    return cached?.data || null;
  });
  const [countryCitiesLoading, setCountryCitiesLoading] = useState(false);
  const [needsClientCountryFallback, setNeedsClientCountryFallback] = useState(false);

  const fetchSeqRef = useRef(0);
  const countrySeqRef = useRef(0);

  // Sync TV 55"-100" mode & scale attributes to root <html> element
  useEffect(() => {
    document.documentElement.dataset.tvMode = prefs.tvMode ? 'true' : 'false';
    document.documentElement.dataset.tvScale = prefs.tvScale;
  }, [prefs.tvMode, prefs.tvScale]);

  // Listen for Google Maps quota exceeded events
  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Seed preset cities in offline cache once on mount
  useEffect(() => {
    seedInitialOfflineCache();
    setCachedLocations(getAllCachedLocations());
  }, []);

  const loadWeatherForCoords = useCallback(
    async (lat: number, lon: number, name?: string, region?: string) => {
      const seq = ++fetchSeqRef.current;
      setWeatherError(null);

      const cached = getCachedWeather(lat, lon);
      if (cached) {
        setWeather(cached.bundle);
        saveLastLocation(cached.bundle.lat, cached.bundle.lon, cached.bundle.locationName, cached.bundle.regionLabel);
        if (cached.isFresh) {
          return;
        }
      }

      if (!navigator.onLine) {
        if (!cached) {
          const seed = createOfflineSeedBundle(lat, lon, name, region);
          setWeather(seed);
          saveCachedWeather(seed);
          saveLastLocation(seed.lat, seed.lon, seed.locationName, seed.regionLabel);
          setCachedLocations(getAllCachedLocations());
        }
        return;
      }

      setIsLoading(true);
      try {
        const params = new URLSearchParams({
          lat: String(lat),
          lon: String(lon),
        });
        if (name) params.set('name', name);
        if (region) params.set('region', region);

        const res = await fetch(`/api/weather?${params.toString()}`);
        if (!res.ok) {
          throw new Error(`Weather API error: ${res.status}`);
        }
        const bundle = (await res.json()) as WeatherBundle;
        if (seq !== fetchSeqRef.current) return;

        setWeather(bundle);
        saveCachedWeather(bundle);
        saveLastLocation(bundle.lat, bundle.lon, bundle.locationName, bundle.regionLabel);
        setCachedLocations(getAllCachedLocations());
      } catch {
        if (seq !== fetchSeqRef.current) return;
        if (!cached) {
          const fallback = createOfflineSeedBundle(lat, lon, name, region);
          setWeather(fallback);
          saveCachedWeather(fallback);
        }
        setWeatherError('Live weather refresh unavailable. Displaying cached meteorological data.');
      } finally {
        if (seq === fetchSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    void loadWeatherForCoords(coords.lat, coords.lon, coords.name, coords.region);
  }, [coords.lat, coords.lon, coords.name, coords.region, loadWeatherForCoords]);

  // Load default 5 major cities for the active country
  useEffect(() => {
    const seq = ++countrySeqRef.current;
    setNeedsClientCountryFallback(false);

    const cached = getCachedCountryCities(activeCountryName);
    if (cached) {
      setCountryCities(cached.data);
      if (cached.isFresh && cached.data.cities.length > 0) {
        return;
      }
    }

    if (!navigator.onLine) return;

    setCountryCitiesLoading(true);
    const params = new URLSearchParams({ country: activeCountryName });
    if (activeCountryCode) params.set('countryCode', activeCountryCode);

    fetch(`/api/country-cities?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error('Country cities lookup failed');
        return res.json() as Promise<CountryCitiesResponse>;
      })
      .then((data) => {
        if (seq !== countrySeqRef.current) return;
        if (data.cities.length > 0) {
          setCountryCities(data);
          saveCachedCountryCities(activeCountryName, data);
        } else {
          setNeedsClientCountryFallback(true);
        }
      })
      .catch(() => {
        if (seq !== countrySeqRef.current) return;
        setNeedsClientCountryFallback(true);
      })
      .finally(() => {
        if (seq === countrySeqRef.current) {
          setCountryCitiesLoading(false);
        }
      });
  }, [activeCountryName, activeCountryCode]);

  const handleCountryCitiesResolved = useCallback((resolved: CountryCitiesResponse) => {
    if (resolved.cities.length > 0) {
      setCountryCities(resolved);
      saveCachedCountryCities(resolved.countryName, resolved);
      setNeedsClientCountryFallback(false);
    }
  }, []);

  const handleSelectLocation = useCallback(
    (lat: number, lon: number, name?: string, region?: string) => {
      setCoords({ lat, lon, name, region });
    },
    []
  );

  const handleToggleUnit = useCallback((unit: TempUnit) => {
    setPrefs((prev) => {
      const next = { ...prev, unit };
      saveUserPrefs(next);
      return next;
    });
  }, []);

  const handleToggleReducedMotion = useCallback(() => {
    setPrefs((prev) => {
      const next = { ...prev, reducedMotion: !prev.reducedMotion };
      saveUserPrefs(next);
      return next;
    });
  }, []);

  const handleToggleTvMode = useCallback(() => {
    setPrefs((prev) => {
      const nextTv = !prev.tvMode;
      const next = { ...prev, tvMode: nextTv };
      saveUserPrefs(next);
      if (!nextTv) {
        setTvKioskActive(false);
      }
      return next;
    });
  }, []);

  const handleSelectTvScale = useCallback((tvScale: TVDisplayScale) => {
    setPrefs((prev) => {
      const next = { ...prev, tvScale };
      saveUserPrefs(next);
      return next;
    });
  }, []);

  const handleToggleTvKiosk = useCallback(() => {
    setTvKioskActive((prev) => !prev);
  }, []);

  // TV Wallboard Auto-Cycle Kiosk Timer (rotates across country's 5 major cities or global hubs)
  useEffect(() => {
    if (!prefs.tvMode || !tvKioskActive) return;
    const pool =
      countryCities && countryCities.cities.length > 1
        ? countryCities.cities
        : PRESET_CITIES;
    if (pool.length <= 1) return;

    const timer = window.setInterval(() => {
      const currentIdx = pool.findIndex(
        (c) => Math.abs(c.lat - coords.lat) < 0.08 && Math.abs(c.lon - coords.lon) < 0.08
      );
      const nextIdx = getNextKioskCityIndex(currentIdx, pool.length);
      const nextCity = pool[nextIdx];
      if (nextCity) {
        setCoords({
          lat: nextCity.lat,
          lon: nextCity.lon,
          name: nextCity.name,
          region: nextCity.region,
        });
      }
    }, 15000);

    return () => window.clearInterval(timer);
  }, [prefs.tvMode, tvKioskActive, countryCities, coords.lat, coords.lon]);

  const handleStepHub = useCallback(
    (direction: 1 | -1) => {
      const pool =
        countryCities && countryCities.cities.length > 1
          ? countryCities.cities
          : PRESET_CITIES;
      if (pool.length <= 1) return;
      const currentIdx = pool.findIndex(
        (c) => Math.abs(c.lat - coords.lat) < 0.08 && Math.abs(c.lon - coords.lon) < 0.08
      );
      const nextIdx = stepKioskCityIndex(currentIdx, pool.length, direction);
      const nextCity = pool[nextIdx];
      if (nextCity) {
        setCoords({
          lat: nextCity.lat,
          lon: nextCity.lon,
          name: nextCity.name,
          region: nextCity.region,
        });
      }
    },
    [countryCities, coords.lat, coords.lon]
  );

  // Smart TV Remote / Keyboard navigation ('t' toggles TV Mode, Esc exits, ArrowLeft/Right steps hubs)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      if (ev.key === 't' || ev.key === 'T') {
        ev.preventDefault();
        handleToggleTvMode();
        return;
      }

      if (!prefs.tvMode) return;

      if (ev.key === 'Escape') {
        ev.preventDefault();
        handleToggleTvMode();
        return;
      }

      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        handleStepHub(1);
        return;
      }

      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        handleStepHub(-1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prefs.tvMode, handleToggleTvMode, handleStepHub]);

  const handleFocusSearch = useCallback(() => {
    const mapSection = document.getElementById('map');
    if (mapSection) {
      mapSection.scrollIntoView({ behavior: prefs.reducedMotion ? 'auto' : 'smooth' });
    }
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, prefs.reducedMotion ? 50 : 350);
  }, [prefs.reducedMotion]);

  return (
    <APIProvider
      apiKey={GOOGLE_MAPS_API_KEY}
      language="en"
      region="GB"
    >
      <MotionConfig reducedMotion={prefs.reducedMotion ? 'always' : 'user'}>
        <div
          id="top"
          data-reduced-motion={prefs.reducedMotion ? 'true' : 'false'}
          data-tv-mode={prefs.tvMode ? 'true' : 'false'}
          className={`${
            prefs.tvMode
              ? 'min-h-screen lg:h-dvh lg:overflow-hidden flex flex-col bg-[#060A14] text-slate-100'
              : 'min-h-screen flex flex-col bg-[#080D1A] text-slate-100'
          }`}
        >
          {quotaExceeded && (
            <div className="bg-amber-950/90 border-b border-amber-500/40 text-amber-200 px-4 py-2 text-xs text-center z-50">
              <span>
                Google Maps Platform quota reached. If you are the app owner, visit{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-300 hover:text-amber-100"
                >
                  maps developer site
                </a>{' '}
                for instructions to update your account.
              </span>
            </div>
          )}

          {prefs.tvMode ? (
            <TVWallboard
              weather={weather}
              unit={prefs.unit}
              reducedMotion={prefs.reducedMotion}
              tvScale={prefs.tvScale}
              tvKioskActive={tvKioskActive}
              isLoading={isLoading}
              isOnline={isOnline}
              activeCountryName={activeCountryName}
              countryCities={countryCities}
              countryCitiesLoading={countryCitiesLoading}
              onToggleUnit={handleToggleUnit}
              onToggleReducedMotion={handleToggleReducedMotion}
              onSelectTvScale={handleSelectTvScale}
              onToggleTvKiosk={handleToggleTvKiosk}
              onExitTvMode={handleToggleTvMode}
              onSelectLocation={handleSelectLocation}
              onStepHub={handleStepHub}
              onCountryCitiesResolved={handleCountryCitiesResolved}
            />
          ) : (
            <>
              {!isOnline && (
                <div
                  role="status"
                  aria-live="polite"
                  className="bg-amber-950/80 border-b border-amber-500/40 text-amber-200 px-4 py-2 text-xs font-medium text-center"
                >
                  Offline Mode — Serving cached weather forecasts for remote availability ({cachedLocations.length} cached locations).
                </div>
              )}

              {weatherError && (
                <div
                  role="status"
                  className="bg-[#101930] border-b border-cyan-500/30 text-cyan-200 px-4 py-2 text-xs text-center"
                >
                  {weatherError}
                </div>
              )}

              <Header onFocusSearch={handleFocusSearch} reducedMotion={prefs.reducedMotion} />

              <main className="flex-1">
                <HeroSection
                  weather={weather}
                  unit={prefs.unit}
                  onToggleUnit={handleToggleUnit}
                  reducedMotion={prefs.reducedMotion}
                  onToggleReducedMotion={handleToggleReducedMotion}
                  tvMode={prefs.tvMode}
                  tvScale={prefs.tvScale}
                  tvKioskActive={tvKioskActive}
                  onToggleTvMode={handleToggleTvMode}
                  onSelectTvScale={handleSelectTvScale}
                  onToggleTvKiosk={handleToggleTvKiosk}
                  isLoading={isLoading}
                  isOnline={isOnline}
                />

                <WeatherMapSection
                  selectedLat={weather.lat}
                  selectedLon={weather.lon}
                  selectedName={weather.locationName}
                  activeCountryName={activeCountryName}
                  activeCountryCode={activeCountryCode}
                  countryCities={countryCities}
                  countryCitiesLoading={countryCitiesLoading}
                  needsClientCountryFallback={needsClientCountryFallback}
                  unit={prefs.unit}
                  reducedMotion={prefs.reducedMotion}
                  tvKioskActive={tvKioskActive}
                  isLoading={isLoading}
                  isOnline={isOnline}
                  searchInputRef={searchInputRef}
                  onSelectLocation={handleSelectLocation}
                  onCountryCitiesResolved={handleCountryCitiesResolved}
                />

                <ForecastSection
                  weather={weather}
                  unit={prefs.unit}
                  reducedMotion={prefs.reducedMotion}
                />

                <SciFiCypherSection
                  weather={weather}
                  unit={prefs.unit}
                  reducedMotion={prefs.reducedMotion}
                />

                <DeepResearchSection
                  weather={weather}
                  isOnline={isOnline}
                  reducedMotion={prefs.reducedMotion}
                />
              </main>

              <Footer weather={weather} />
            </>
          )}
        </div>
      </MotionConfig>
    </APIProvider>
  );
}
