import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Search, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import type { ResearchStatusResponse, WeatherBundle } from '../types/weather';

interface DeepResearchSectionProps {
  weather: WeatherBundle;
  isOnline: boolean;
  reducedMotion?: boolean;
}

export const DeepResearchSection: React.FC<DeepResearchSectionProps> = ({
  weather,
  isOnline,
  reducedMotion = false,
}) => {
  const [topic, setTopic] = useState(
    `Assess weather-related operational, transport, and infrastructure risks for ${weather.locationName} over the next 5 days.`
  );
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [statusData, setStatusData] = useState<ResearchStatusResponse | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const lastCityRef = useRef(weather.locationName);

  // Update default topic smoothly when switching cities if user isn't mid-run
  useEffect(() => {
    if (lastCityRef.current !== weather.locationName && !isRunning) {
      lastCityRef.current = weather.locationName;
      setTopic(
        `Assess weather-related operational, transport, and infrastructure risks for ${weather.locationName} over the next 5 days.`
      );
    }
  }, [weather.locationName, isRunning]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, []);

  const pollStatus = async (id: string) => {
    try {
      const res = await fetch(`/api/research/${encodeURIComponent(id)}`);
      const data = (await res.json()) as ResearchStatusResponse & { error?: string };

      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to retrieve deep research progress.');
        setIsRunning(false);
        return;
      }

      setStatusData(data);

      if (data.status === 'completed') {
        setIsRunning(false);
      } else if (data.status === 'failed' || data.status === 'cancelled') {
        setErrorMsg(data.error || `Research ended with status: ${data.status}`);
        setIsRunning(false);
      } else {
        pollTimerRef.current = window.setTimeout(() => {
          void pollStatus(id);
        }, 4000);
      }
    } catch {
      setErrorMsg('Network error while polling deep research status.');
      setIsRunning(false);
    }
  };

  const handleStartResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || isRunning) return;

    if (!isOnline) {
      setErrorMsg('Autonomous web deep research requires an active internet connection.');
      return;
    }

    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current);
    }

    setIsRunning(true);
    setErrorMsg(null);
    setStatusData(null);
    setInteractionId(null);

    try {
      const res = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          locationName: weather.locationName,
          lat: weather.lat,
          lon: weather.lon,
          forecastSummary: `${weather.current.description}, ${Math.round(weather.current.tempC)}°C, ${weather.summarySentence}`,
        }),
      });

      const data = (await res.json()) as { id?: string; status?: string; error?: string; code?: string };
      if (!res.ok || !data.id) {
        const rawErr = data.error || 'Unable to start autonomous deep research.';
        if (res.status === 403 || res.status === 429 || data.code === 'PERMISSION_DENIED' || data.code === 'RESOURCE_EXHAUSTED') {
          setErrorMsg(
            `${rawErr} Please select a billing-enabled Gemini API key in Settings > Secrets to run Deep Research.`
          );
        } else {
          setErrorMsg(rawErr);
        }
        setIsRunning(false);
        return;
      }

      setInteractionId(data.id);
      setStatusData({
        id: data.id,
        status: data.status || 'in_progress',
        steps: [],
        outputText: '',
        citations: [],
      });

      pollTimerRef.current = window.setTimeout(() => {
        void pollStatus(data.id!);
      }, 2500);
    } catch {
      setErrorMsg('Failed to connect to the Deep Research service.');
      setIsRunning(false);
    }
  };

  return (
    <section
      id="research"
      aria-labelledby="research-heading"
      className="bg-[#080D1A] border-b border-cyan-500/20"
    >
      <div className="tv-container py-10">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="research-heading"
              className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white"
            >
              Autonomous Regional Weather Research Brief
            </h2>
            <p className="mt-1 text-sm text-slate-300 max-w-2xl">
              Commission a multi-step web research brief on meteorological advisories, transport continuity, and regional risk for {weather.locationName}.
            </p>
          </div>
          {interactionId && (
            <span className="text-xs font-mono text-cyan-300">
              Status: {statusData?.status || 'in_progress'}
            </span>
          )}
        </div>

        <form onSubmit={handleStartResearch} className="mt-5 rounded-lg border border-cyan-500/25 bg-[#101930] p-5">
          <label htmlFor="research-topic-input" className="block text-xs font-semibold text-slate-300">
            Research Inquiry
          </label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <input
              id="research-topic-input"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Describe the regional weather or operational risk to investigate..."
              className="flex-1 rounded-md border border-slate-700 bg-[#070B14] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/25"
            />
            <button
              type="submit"
              disabled={isRunning || !topic.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-[#060A14] hover:bg-cyan-300 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors shadow-[0_0_16px_rgba(34,211,238,0.22)]"
            >
              {isRunning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Researching…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Run Deep Research
                </>
              )}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {[
              `Severe weather warnings and Met Office / NOAA advisories active near ${weather.locationName}`,
              `Aviation, rail, and port weather disruption outlook for ${weather.locationName} this week`,
              `Historical seasonal context and flood or wind risk around ${weather.locationName}`,
            ].map((preset) => (
              <motion.button
                key={preset}
                type="button"
                whileHover={reducedMotion ? undefined : { y: -1 }}
                whileTap={reducedMotion ? undefined : { scale: 0.99 }}
                onClick={() => setTopic(preset)}
                className="rounded border border-slate-700 bg-[#080D1A] px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200 cursor-pointer transition-colors text-left"
              >
                {preset}
              </motion.button>
            ))}
          </div>
        </form>

        {errorMsg && (
          <motion.div
            role="alert"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200"
          >
            <p className="font-semibold text-rose-100">Deep Research Request Notice</p>
            <p className="mt-1 text-xs sm:text-sm text-rose-200">{errorMsg}</p>
          </motion.div>
        )}

        {statusData && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26 }}
            className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3"
          >
            {/* Live Progress / Steps */}
            <div className="rounded-lg border border-cyan-500/25 bg-[#101930] p-5 lg:col-span-1">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-white">
                  Live Research Steps
                </h3>
                {isRunning && <Loader2 className="h-4 w-4 animate-spin text-cyan-400" aria-hidden="true" />}
              </div>

              {statusData.steps.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">
                  {isRunning
                    ? 'Planning investigation queries and inspecting authoritative meteorological sources…'
                    : 'No intermediate steps reported.'}
                </p>
              ) : (
                <ol className="mt-3 space-y-3 max-h-96 overflow-y-auto pr-1">
                  {statusData.steps.map((step) => (
                    <li key={step.id} className="border-b border-slate-800 pb-2.5 last:border-b-0">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
                        {step.type === 'search' && <Search className="h-3 w-3 shrink-0" aria-hidden="true" />}
                        {step.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-300 leading-relaxed break-words">
                        {step.detail}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {/* Synthesized Findings & Citations */}
            <div className="rounded-lg border border-cyan-500/25 bg-[#101930] p-5 lg:col-span-2">
              <h3 className="font-display text-sm font-bold text-white">
                Synthesized Findings &amp; Citations
              </h3>

              {statusData.outputText ? (
                <div className="mt-3 whitespace-pre-wrap text-sm text-slate-200 leading-relaxed">
                  {statusData.outputText}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-400">
                  {isRunning
                    ? 'Compiling verified weather advisories and regional operational findings…'
                    : 'Findings will appear here once research completes.'}
                </p>
              )}

              {statusData.citations.length > 0 && (
                <div className="mt-6 pt-4 border-t border-slate-800">
                  <h4 className="text-xs font-semibold text-slate-300">Cited Sources</h4>
                  <ul className="mt-2 space-y-1.5">
                    {statusData.citations.map((cite) => (
                      <li key={cite.url}>
                        <a
                          href={cite.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{cite.title}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </div>
    </section>
  );
};
