import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Droplets, Globe2, Loader2, MapPin, Search, Wind } from 'lucide-react';
import { motion } from 'motion/react';
import type {
  CountryCitiesResponse,
  CountryCitySummary,
  PresetCity,
  TempUnit,
} from '../types/weather';
import {
  PRESET_CITIES,
  deduplicateCountryCities,
  formatTemp,
  formatWindSpeed,
  isWithinUsEuPrecipitationCoverage,
} from '../utils/weatherLogic';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { WeatherAtmosphere } from './WeatherAtmosphere';
import { WeatherIcon } from './WeatherIcon';
import { AnimatedNumber } from './AnimatedNumber';

interface WeatherMapSectionProps {
  selectedLat: number;
  selectedLon: number;
  selectedName: string;
  activeCountryName: string;
  activeCountryCode: string;
  countryCities: CountryCitiesResponse | null;
  countryCitiesLoading: boolean;
  needsClientCountryFallback: boolean;
  unit: TempUnit;
  reducedMotion: boolean;
  tvKioskActive?: boolean;
  isLoading: boolean;
  isOnline: boolean;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectLocation: (lat: number, lon: number, name?: string, region?: string) => void;
  onCountryCitiesResolved: (resolved: CountryCitiesResponse) => void;
}

interface PrecipLayerControllerProps {
  enabled: boolean;
  inUsEuCoverage: boolean;
}

const PrecipitationOverlayController: React.FC<PrecipLayerControllerProps> = ({
  enabled,
  inUsEuCoverage,
}) => {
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
      const precipTileLayer = new google.maps.ImageMapType({
        getTileUrl: (coord, zoom) => {
          if (!coord || zoom < 0 || zoom > 16) return '';
          const tilesCount = 1 << zoom;
          const x = ((coord.x % tilesCount) + tilesCount) % tilesCount;
          if (coord.y < 0 || coord.y >= tilesCount) return '';
          return `/api/tiles/precipitation/${zoom}/${x}/${coord.y}.png`;
        },
        tileSize: new google.maps.Size(256, 256),
        opacity: 0.68,
        name: 'US/EU Precipitation Radar',
      });
      overlayRef.current = precipTileLayer;
      map.overlayMapTypes.push(precipTileLayer);
    }

    return () => {
      removeExisting();
    };
  }, [map, enabled, inUsEuCoverage]);

  return null;
};

interface MapCameraSyncProps {
  lat: number;
  lon: number;
}

const MapCameraSync: React.FC<MapCameraSyncProps> = ({ lat, lon }) => {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    map.panTo({ lat, lng: lon });
  }, [map, lat, lon]);

  useEffect(() => {
    if (!map) return;
    const handleResize = () => {
      map.setCenter({ lat, lng: lon });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [map, lat, lon]);

  return null;
};

export const WeatherMapSection: React.FC<WeatherMapSectionProps> = ({
  selectedLat,
  selectedLon,
  selectedName,
  activeCountryName,
  activeCountryCode,
  countryCities,
  countryCitiesLoading,
  needsClientCountryFallback,
  unit,
  reducedMotion,
  tvKioskActive = false,
  isLoading,
  isOnline,
  searchInputRef,
  onSelectLocation,
  onCountryCitiesResolved,
}) => {
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');

  const [query, setQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showPrecipOverlay, setShowPrecipOverlay] = useState(true);
  const [clientFallbackBusy, setClientFallbackBusy] = useState(false);

  const clientFallbackAttemptedRef = useRef<Set<string>>(new Set());
  const clientFallbackHaltedRef = useRef(false);

  const inUsEuCoverage = isWithinUsEuPrecipitationCoverage(selectedLat, selectedLon);
  const { suggestions, isLoading: acLoading, resetSession } = useAutocompleteSuggestions(query);

  // Browser Places API (New) SearchByText fallback if server REST call was blocked or unavailable
  const discoverCountryCitiesClientSide = useCallback(
    async (countryName: string, countryCode?: string): Promise<CountryCitiesResponse | null> => {
      if (
        !placesLib?.Place?.searchByText ||
        clientFallbackHaltedRef.current ||
        !navigator.onLine
      ) {
        return null;
      }

      try {
        const req: google.maps.places.SearchByTextRequest = {
          textQuery: `major cities in ${countryName}`,
          fields: ['displayName', 'location', 'formattedAddress', 'addressComponents'],
          maxResultCount: 10,
          language: 'en',
        };
        if (countryCode && /^[A-Za-z]{2}$/.test(countryCode)) {
          req.region = countryCode.toLowerCase();
        }

        const { places } = await placesLib.Place.searchByText(req);
        if (!places || places.length === 0) return null;

        const mapped = places
          .map((p) => {
            const name = p.displayName?.trim() || '';
            const lat = p.location?.lat();
            const lon = p.location?.lng();
            if (!name || typeof lat !== 'number' || typeof lon !== 'number') return null;

            const comps = p.addressComponents || [];
            const cComp = comps.find((c) => c.types?.includes('country'));
            const pCode = cComp?.shortText?.toUpperCase() || countryCode?.toUpperCase() || '';
            const pCountry = cComp?.longText || countryName;
            if (countryCode && pCode && pCode !== countryCode.toUpperCase()) return null;

            const admin1 = comps.find((c) =>
              c.types?.includes('administrative_area_level_1')
            )?.longText;

            return {
              name,
              region:
                [admin1 && admin1 !== name ? admin1 : null, pCountry]
                  .filter(Boolean)
                  .join(', ') || pCountry,
              countryName: pCountry,
              countryCode: pCode,
              lat,
              lon,
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null);

        const deduped = deduplicateCountryCities(mapped, countryName, 5);
        if (deduped.length === 0) return null;

        const wxRes = await fetch('/api/country-cities-weather', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            countryName,
            countryCode: countryCode || deduped[0].countryCode,
            candidates: deduped,
          }),
        });
        if (!wxRes.ok) return null;
        return (await wxRes.json()) as CountryCitiesResponse;
      } catch (err) {
        const msg = String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('429')
        ) {
          clientFallbackHaltedRef.current = true;
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        } else if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) {
          clientFallbackHaltedRef.current = true;
        }
        return null;
      }
    },
    [placesLib]
  );

  useEffect(() => {
    if (!needsClientCountryFallback || !isOnline) return;
    const key = `${activeCountryName.toLowerCase()}:${activeCountryCode}`;
    if (clientFallbackAttemptedRef.current.has(key) || clientFallbackHaltedRef.current) return;
    if (!placesLib?.Place?.searchByText) return;

    clientFallbackAttemptedRef.current.add(key);
    setClientFallbackBusy(true);
    void discoverCountryCitiesClientSide(activeCountryName, activeCountryCode)
      .then((resolved) => {
        if (resolved && resolved.cities.length > 0) {
          onCountryCitiesResolved(resolved);
        }
      })
      .finally(() => {
        setClientFallbackBusy(false);
      });
  }, [
    needsClientCountryFallback,
    isOnline,
    activeCountryName,
    activeCountryCode,
    placesLib,
    discoverCountryCitiesClientSide,
    onCountryCitiesResolved,
  ]);

  const handleSuggestionPick = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      setSearchBusy(true);
      setSearchError(null);
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'addressComponents', 'types'],
        });
        if (place.location) {
          const lat = place.location.lat();
          const lon = place.location.lng();
          const name = place.displayName || suggestion.placePrediction.text.text.split(',')[0];
          const region = place.formattedAddress || undefined;
          const isCountry = Array.isArray(place.types) && place.types.includes('country');
          const cComp = place.addressComponents?.find((c) => c.types?.includes('country'));
          const cName = cComp?.longText || name;
          const cCode = cComp?.shortText?.toUpperCase() || '';

          setQuery('');
          setShowDropdown(false);
          resetSession();

          if (isCountry) {
            const params = new URLSearchParams({ country: cName });
            if (cCode) params.set('countryCode', cCode);
            try {
              const cRes = await fetch(`/api/country-cities?${params.toString()}`);
              let resolved = cRes.ok
                ? ((await cRes.json()) as CountryCitiesResponse)
                : null;
              if (!resolved || resolved.cities.length === 0) {
                resolved = await discoverCountryCitiesClientSide(cName, cCode);
              }
              if (resolved && resolved.cities.length > 0) {
                onCountryCitiesResolved(resolved);
                const lead = resolved.cities[0];
                onSelectLocation(lead.lat, lead.lon, lead.name, lead.region);
                return;
              }
            } catch {
              // Fall back to country centroid
            }
          }

          onSelectLocation(lat, lon, name, region);
        }
      } catch (err) {
        const msg = String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchError('Unable to resolve place details. Try submitting the city name directly.');
      } finally {
        setSearchBusy(false);
      }
    },
    [placesLib, onSelectLocation, resetSession, discoverCountryCitiesClientSide, onCountryCitiesResolved]
  );

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setSearchBusy(true);
    setSearchError(null);
    setShowDropdown(false);

    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`);
      if (!res.ok) throw new Error('Geocoding lookup failed.');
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
      if (!first) {
        setSearchError(`No coordinates found for "${trimmed}". Try a nearby major city.`);
        return;
      }

      setQuery('');
      resetSession();

      if (first.isCountryQuery) {
        const cName = first.countryName || first.name;
        const cCode = first.countryCode || '';
        const params = new URLSearchParams({ country: cName });
        if (cCode) params.set('countryCode', cCode);

        try {
          const cRes = await fetch(`/api/country-cities?${params.toString()}`);
          let resolved = cRes.ok
            ? ((await cRes.json()) as CountryCitiesResponse)
            : null;
          if (!resolved || resolved.cities.length === 0) {
            resolved = await discoverCountryCitiesClientSide(cName, cCode);
          }
          if (resolved && resolved.cities.length > 0) {
            onCountryCitiesResolved(resolved);
            const lead = resolved.cities[0];
            onSelectLocation(lead.lat, lead.lon, lead.name, lead.region);
            return;
          }
        } catch {
          // Fall back to country centroid
        }
      }

      onSelectLocation(first.lat, first.lon, first.name, first.region);
    } catch {
      setSearchError('Location search unavailable while offline. Select a cached regional city below.');
    } finally {
      setSearchBusy(false);
    }
  };

  const handlePresetClick = (city: PresetCity) => {
    setSearchError(null);
    setShowDropdown(false);
    onSelectLocation(city.lat, city.lon, city.name, city.region);
  };

  const handleCountryCityClick = (city: CountryCitySummary) => {
    setSearchError(null);
    setShowDropdown(false);
    onSelectLocation(city.lat, city.lon, city.name, city.region);
  };

  const visibleCountryCities = countryCities?.cities || [];
  const displayedCountryTitle = countryCities?.countryName || activeCountryName;
  const isFetchingCountryCities = (countryCitiesLoading || clientFallbackBusy) && visibleCountryCities.length === 0;

  // Deduplicate global preset pins against active country city markers so pins do not overlap
  const secondaryPresetPins = useMemo(() => {
    return PRESET_CITIES.filter(
      (preset) =>
        !visibleCountryCities.some(
          (cc) =>
            Math.abs(cc.lat - preset.lat) < 0.15 &&
            Math.abs(cc.lon - preset.lon) < 0.15
        )
    );
  }, [visibleCountryCities]);

  const hasExactMarkerMatch =
    visibleCountryCities.some(
      (c) => Math.abs(c.lat - selectedLat) < 0.08 && Math.abs(c.lon - selectedLon) < 0.08
    ) ||
    secondaryPresetPins.some(
      (c) => Math.abs(c.lat - selectedLat) < 0.08 && Math.abs(c.lon - selectedLon) < 0.08
    );

  const mapUnavailable =
    !isOnline ||
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE;

  return (
    <section
      id="map"
      aria-labelledby="map-section-heading"
      className="bg-[#0C1324] border-b border-cyan-500/20"
    >
      <div className="tv-container py-10">
        {/* Section Header + Search Controls */}
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2
              id="map-section-heading"
              className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white"
            >
              Interactive Forecast &amp; Precipitation Map
            </h2>
            <p className="mt-1.5 text-sm text-slate-300 max-w-2xl">
              Click anywhere on the map, pick a regional city below, or search any city or country (for example Nigeria, Japan, or Germany) to load forecasts and its top 5 cities.
            </p>
          </div>

          <form
            onSubmit={handleFormSubmit}
            className="relative w-full lg:w-96"
            role="search"
            aria-label="Search city, country, or coordinates"
          >
            <label htmlFor="location-search-input" className="sr-only">
              Search city or country
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-cyan-400"
                  aria-hidden="true"
                />
                <input
                  id="location-search-input"
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShowDropdown(true);
                    setSearchError(null);
                  }}
                  onFocus={() => setShowDropdown(true)}
                  placeholder="Search city or country…"
                  className="w-full rounded-md border border-slate-700 bg-[#070B14] py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/25"
                />
              </div>
              <button
                type="submit"
                disabled={searchBusy || !query.trim()}
                className="rounded-md bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-[#060A14] hover:bg-cyan-300 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {searchBusy ? 'Searching…' : 'Search'}
              </button>
            </div>

            {showDropdown && suggestions.length > 0 && (
              <ul
                role="listbox"
                aria-label="Place suggestions"
                className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-60 overflow-y-auto rounded-md border border-cyan-500/30 bg-[#0F172A] shadow-2xl"
              >
                {suggestions.map((s) => {
                  const pred = s.placePrediction;
                  if (!pred) return null;
                  return (
                    <li key={pred.placeId || pred.text.text}>
                      <button
                        type="button"
                        onClick={() => void handleSuggestionPick(s)}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-slate-200 hover:bg-cyan-500/15 hover:text-cyan-200 cursor-pointer"
                      >
                        <MapPin className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
                        <span className="truncate">{pred.text.text}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {acLoading && showDropdown && query.trim().length >= 2 && (
              <div className="mt-1 text-xs text-cyan-300">Finding matching locations…</div>
            )}
            {searchError && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-rose-400">
                {searchError}
              </p>
            )}
          </form>
        </div>

        {/* Preset Global Hubs & Radar Layer Telemetry Bar */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-t-lg border border-b-0 border-cyan-500/25 bg-[#101930] px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick global hubs">
            {PRESET_CITIES.map((city) => {
              const active =
                Math.abs(city.lat - selectedLat) < 0.08 &&
                Math.abs(city.lon - selectedLon) < 0.08;
              return (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => handlePresetClick(city)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-cyan-400 text-[#060A14] font-semibold shadow-[0_0_12px_rgba(34,211,238,0.3)]'
                      : 'bg-[#080D1A] text-slate-300 border border-slate-800 hover:border-cyan-500/50 hover:text-cyan-200'
                  }`}
                >
                  {city.name}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <span>
              {inUsEuCoverage
                ? 'US/EU Coverage: Precipitation radar overlay active'
                : 'Outside US/EU Coverage: Clean base map with regional city markers'}
            </span>
            {inUsEuCoverage && (
              <button
                type="button"
                onClick={() => setShowPrecipOverlay((prev) => !prev)}
                aria-pressed={showPrecipOverlay}
                className={`rounded border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showPrecipOverlay
                    ? 'border-cyan-400 bg-cyan-400 text-[#060A14]'
                    : 'border-slate-700 bg-[#080D1A] text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200'
                }`}
              >
                {showPrecipOverlay ? 'Radar Layer: On' : 'Radar Layer: Off'}
              </button>
            )}
          </div>
        </div>

        {/* Map Viewport Container */}
        <div
          data-testid="weather-map-container"
          className="relative h-[380px] sm:h-[440px] lg:h-[500px] min-[1840px]:h-[580px] min-[2560px]:h-[680px] w-full overflow-hidden rounded-b-lg border border-cyan-500/25 bg-[#070B14]"
        >
          {showPrecipOverlay && inUsEuCoverage && !reducedMotion && !mapUnavailable && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-cyan-400/20 via-cyan-500/5 to-transparent wx-radar-scan"
            />
          )}

          {isLoading && (
            <div
              role="status"
              aria-live="polite"
              className="absolute right-3 top-3 z-20 inline-flex items-center gap-2 rounded-md border border-cyan-400/40 bg-[#080D1A]/95 px-3 py-1.5 text-xs font-semibold text-cyan-300 shadow-lg"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" aria-hidden="true" />
              Loading forecast for coordinate…
            </div>
          )}

          {mapUnavailable ? (
            <div className="flex h-full w-full flex-col items-center justify-center bg-[#080D1A] p-6 text-center">
              <MapPin className="h-8 w-8 text-cyan-400" aria-hidden="true" />
              <p className="mt-3 font-display text-base font-semibold text-white">
                {selectedName} ({selectedLat.toFixed(2)}°, {selectedLon.toFixed(2)}°)
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-400">
                {!isOnline
                  ? 'Dynamic map tiles require connectivity. Select any cached regional hub above to inspect offline forecasts.'
                  : 'Dynamic Google Map is currently unavailable. Select any regional city above or below to inspect forecasts.'}
              </p>
            </div>
          ) : (
            <GoogleMap
              defaultCenter={{ lat: selectedLat, lng: selectedLon }}
              defaultZoom={inUsEuCoverage ? 6 : 5}
              mapId="DEMO_MAP_ID"
              colorScheme="DARK"
              gestureHandling="cooperative"
              streetViewControl={false}
              mapTypeControl={true}
              fullscreenControl={true}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              onClick={(ev) => {
                const ll = ev.detail?.latLng;
                if (ll) {
                  onSelectLocation(ll.lat, ll.lng);
                }
              }}
              style={{ width: '100%', height: '100%' }}
            >
              <MapCameraSync lat={selectedLat} lon={selectedLon} />
              <PrecipitationOverlayController
                enabled={showPrecipOverlay}
                inUsEuCoverage={inUsEuCoverage}
              />

              {/* Major 5 Cities markers for the currently active country */}
              {visibleCountryCities.map((city) => {
                const isSelected =
                  Math.abs(city.lat - selectedLat) < 0.08 &&
                  Math.abs(city.lon - selectedLon) < 0.08;
                return (
                  <AdvancedMarker
                    key={`country-pin-${city.name}-${city.lat.toFixed(2)}`}
                    position={{ lat: city.lat, lng: city.lon }}
                    title={`${city.name}, ${city.countryName} — ${formatTemp(city.tempC, unit)}°${unit}`}
                    onClick={() => handleCountryCityClick(city)}
                  >
                    <Pin
                      background={isSelected ? '#22D3EE' : '#0F172A'}
                      borderColor="#22D3EE"
                      glyphColor={isSelected ? '#060A14' : '#22D3EE'}
                      scale={isSelected ? 1.2 : 1.0}
                    />
                  </AdvancedMarker>
                );
              })}

              {/* Global hub markers outside active country */}
              {secondaryPresetPins.map((city) => {
                const isSelected =
                  Math.abs(city.lat - selectedLat) < 0.08 &&
                  Math.abs(city.lon - selectedLon) < 0.08;
                return (
                  <AdvancedMarker
                    key={city.id}
                    position={{ lat: city.lat, lng: city.lon }}
                    title={`${city.name}, ${city.region}`}
                    onClick={() => handlePresetClick(city)}
                  >
                    <Pin
                      background={isSelected ? '#22D3EE' : '#1E293B'}
                      borderColor={isSelected ? '#FFFFFF' : '#94A3B8'}
                      glyphColor={isSelected ? '#060A14' : '#E2E8F0'}
                      scale={isSelected ? 1.15 : 0.85}
                    />
                  </AdvancedMarker>
                );
              })}

              {/* Custom coordinate marker if user clicked away from plotted markers */}
              {!hasExactMarkerMatch && (
                <AdvancedMarker
                  position={{ lat: selectedLat, lng: selectedLon }}
                  title={selectedName}
                >
                  <Pin
                    background="#22D3EE"
                    borderColor="#FFFFFF"
                    glyphColor="#060A14"
                    scale={1.15}
                  />
                </AdvancedMarker>
              )}
            </GoogleMap>
          )}
        </div>

        {/* Default 5 Major Cities Strip for Active Country */}
        <div
          data-testid="country-cities-strip"
          aria-live="polite"
          className="mt-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <h3 className="font-display text-base sm:text-lg font-bold text-white">
                Major Cities in {displayedCountryTitle}
              </h3>
            </div>
            <span className="text-xs text-slate-400">
              {countryCitiesLoading || clientFallbackBusy
                ? 'Refreshing regional stations…'
                : visibleCountryCities.length > 0
                ? 'Select any city to inspect full 12-hour & 5-day conditions'
                : 'Regional coverage varies by coordinate'}
            </span>
          </div>

          {isFetchingCountryCities ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-28 rounded-lg border border-slate-800 bg-[#101930] p-3.5 animate-pulse"
                >
                  <div className="h-4 w-24 rounded bg-slate-800" />
                  <div className="mt-3 h-6 w-14 rounded bg-slate-800" />
                  <div className="mt-3 h-3 w-32 rounded bg-slate-800/80" />
                </div>
              ))}
            </div>
          ) : visibleCountryCities.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {visibleCountryCities.map((city, idx) => {
                const isActive =
                  Math.abs(city.lat - selectedLat) < 0.08 &&
                  Math.abs(city.lon - selectedLon) < 0.08;
                return (
                  <motion.button
                    key={`${city.name}-${city.lat.toFixed(2)}`}
                    type="button"
                    onClick={() => handleCountryCityClick(city)}
                    initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { duration: 0.28, delay: Math.min(idx * 0.05, 0.25) }
                    }
                    whileHover={reducedMotion ? undefined : { y: -2 }}
                    whileTap={reducedMotion ? undefined : { scale: 0.99 }}
                    className={`relative overflow-hidden text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                      isActive
                        ? 'border-cyan-400 bg-[#0F2544] text-white shadow-[0_0_24px_rgba(34,211,238,0.18)]'
                        : 'border-slate-800 bg-[#101930] text-slate-100 hover:border-cyan-500/50 hover:bg-[#13203D]'
                    }`}
                  >
                    <WeatherAtmosphere
                      condition={city.condition}
                      reducedMotion={reducedMotion}
                      variant="card"
                    />
                    <div className="relative z-10 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold truncate text-white">
                          {city.name}
                        </div>
                        <div
                          className={`text-[11px] truncate ${
                            isActive ? 'text-cyan-200' : 'text-slate-400'
                          }`}
                        >
                          {city.description}
                        </div>
                      </div>
                      <WeatherIcon
                        condition={city.condition}
                        size={32}
                        reducedMotion={reducedMotion}
                        inverted={isActive}
                        className="shrink-0"
                      />
                    </div>

                    <div className="relative z-10 mt-3 flex items-baseline justify-between gap-2">
                      <span
                        className={`text-xl font-bold tabular-nums ${
                          isActive ? 'text-cyan-300' : 'text-white'
                        }`}
                      >
                        <AnimatedNumber
                          value={formatTemp(city.tempC, unit)}
                          reducedMotion={reducedMotion}
                          suffix={`°${unit}`}
                        />
                      </span>
                      <div
                        className={`flex items-center gap-2 text-[11px] tabular-nums ${
                          isActive ? 'text-slate-200' : 'text-slate-300'
                        }`}
                      >
                        <span className="inline-flex items-center gap-0.5">
                          <Droplets className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                          <AnimatedNumber
                            value={Math.round(city.pop * 100)}
                            reducedMotion={reducedMotion}
                            suffix="%"
                          />
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Wind className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                          {formatWindSpeed(city.windKmh, unit)}
                        </span>
                      </div>
                    </div>

                    {isActive && tvKioskActive && !reducedMotion && (
                      <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-slate-900/70">
                        <motion.div
                          key={`kiosk-bar-${city.name}`}
                          className="h-full origin-left rounded-full bg-cyan-400"
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: 15, ease: 'linear' }}
                        />
                      </div>
                    )}
                  </motion.button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
};
