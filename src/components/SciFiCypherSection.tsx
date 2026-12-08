import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Lock, Orbit, RefreshCw, Unlock } from 'lucide-react';
import { motion } from 'motion/react';
import type { TempUnit, WeatherBundle } from '../types/weather';
import {
  EXO_WORLDS,
  computeSectorGridHash,
  computeStardate,
  formatBriefForCipher,
  runCypherTransform,
  simulateExoWorldWeather,
  type CypherAlgorithm,
  type CypherMode,
  type ExoWorldId,
} from '../utils/scifiTelemetry';
import { formatTemp } from '../utils/weatherLogic';
import { AnimatedNumber } from './AnimatedNumber';

interface SciFiCypherSectionProps {
  weather: WeatherBundle;
  unit: TempUnit;
  reducedMotion: boolean;
}

const ALGORITHM_TABS: Array<{ id: CypherAlgorithm; label: string }> = [
  { id: 'caesar', label: 'Caesar Shift' },
  { id: 'vigenere', label: 'Vigenère Key' },
  { id: 'atbash', label: 'Atbash Mirror' },
  { id: 'hex-frame', label: 'Hex Telemetry Frame' },
];

export const SciFiCypherSection: React.FC<SciFiCypherSectionProps> = ({
  weather,
  unit,
  reducedMotion,
}) => {
  const defaultBrief = useMemo(() => formatBriefForCipher(weather, unit), [weather, unit]);

  const [algorithm, setAlgorithm] = useState<CypherAlgorithm>('caesar');
  const [mode, setMode] = useState<CypherMode>('encrypt');
  const [shift, setShift] = useState<number>(7);
  const [vigenereKey, setVigenereKey] = useState<string>('AVIDAN');
  const [inputText, setInputText] = useState<string>(defaultBrief);
  const [userEdited, setUserEdited] = useState(false);
  const [copied, setCopied] = useState(false);

  const [selectedWorld, setSelectedWorld] = useState<ExoWorldId>('mars');
  const [hoveredAxis, setHoveredAxis] = useState<number | null>(null);

  useEffect(() => {
    if (!userEdited) {
      setInputText(defaultBrief);
    }
  }, [defaultBrief, userEdited]);

  const cypherResult = useMemo(
    () =>
      runCypherTransform({
        algorithm,
        text: inputText,
        mode,
        shift,
        key: vigenereKey,
      }),
    [algorithm, inputText, mode, shift, vigenereKey]
  );

  const exoSim = useMemo(
    () => simulateExoWorldWeather(weather, selectedWorld),
    [weather, selectedWorld]
  );

  const sectorGrid = useMemo(
    () => computeSectorGridHash(weather.lat, weather.lon),
    [weather.lat, weather.lon]
  );
  const stardate = useMemo(() => computeStardate(weather.observedAt), [weather.observedAt]);

  const handleLoadBrief = () => {
    setUserEdited(false);
    setMode('encrypt');
    setInputText(defaultBrief);
  };

  const handleSwapPayload = () => {
    setUserEdited(true);
    setInputText(cypherResult.output);
    setMode((prev) => (prev === 'encrypt' ? 'decrypt' : 'encrypt'));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(cypherResult.output);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission denials cleanly
    }
  };

  const cx = 160;
  const cy = 138;
  const maxR = 84;
  const ringLevels = [0.33, 0.66, 1];

  const getVertex = (idx: number, ratio: number) => {
    const angle = (Math.PI * 2 * idx) / 6 - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * maxR * ratio,
      y: cy + Math.sin(angle) * maxR * ratio,
      labelX: cx + Math.cos(angle) * (maxR + 18),
      labelY: cy + Math.sin(angle) * (maxR + 18),
    };
  };

  const earthPoints = exoSim.radarAxes
    .map((axis, idx) => {
      const p = getVertex(idx, axis.earthValue / 100);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  const worldPoints = exoSim.radarAxes
    .map((axis, idx) => {
      const p = getVertex(idx, axis.worldValue / 100);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  const activeAxis = hoveredAxis !== null ? exoSim.radarAxes[hoveredAxis] : null;

  const windUnitLabel = unit === 'F' ? 'mph' : 'km/h';
  const exoWindVal = Math.round(unit === 'F' ? exoSim.windKmh * 0.621371 : exoSim.windKmh);
  const entropyNormalized = Math.max(0.05, Math.min(1, cypherResult.entropyBits / 5.5));

  return (
    <section
      id="telemetry"
      aria-labelledby="telemetry-heading"
      className="bg-[#0C1324] border-b border-cyan-500/20"
    >
      <div className="tv-container py-10">
        {/* Section Title + Orbital Telemetry Line */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="telemetry-heading"
              className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white"
            >
              Cypher Dispatch &amp; Exo-Atmospheric Simulator
            </h2>
            <p className="mt-1 text-sm text-slate-300 max-w-2xl">
              Encode live station dispatches with classical or framed cyphers, and project {weather.locationName}&apos;s atmospheric vector across planetary environments.
            </p>
          </div>
          <p className="font-mono text-xs text-cyan-300 tabular-nums shrink-0">
            Grid {sectorGrid} · Stardate {stardate}
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
          {/* Panel 1: Cypher Dispatch Console */}
          <div className="lg:col-span-7 flex flex-col justify-between rounded-lg border border-cyan-500/25 bg-[#101930] p-5">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  {mode === 'encrypt' ? (
                    <Lock className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                  ) : (
                    <Unlock className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  )}
                  <h3 className="font-display text-base font-bold text-white">
                    Meteorological Cypher Terminal
                  </h3>
                </div>

                {/* Encrypt / Decrypt Mode Switch */}
                <div
                  role="group"
                  aria-label="Cypher mode"
                  className="inline-flex items-center rounded-md border border-slate-700 bg-[#080D1A] p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setMode('encrypt')}
                    aria-pressed={mode === 'encrypt'}
                    className={`rounded px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mode === 'encrypt'
                        ? 'bg-cyan-400 text-[#060A14]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Encrypt
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('decrypt')}
                    aria-pressed={mode === 'decrypt'}
                    className={`rounded px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mode === 'decrypt'
                        ? 'bg-emerald-400 text-[#060A14]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Decrypt
                  </button>
                </div>
              </div>

              {/* Cypher Algorithm Tabs */}
              <div
                role="tablist"
                aria-label="Cypher algorithm"
                className="mt-4 flex flex-wrap gap-1.5"
              >
                {ALGORITHM_TABS.map((tab) => {
                  const active = algorithm === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setAlgorithm(tab.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-cyan-400 text-[#060A14] font-semibold shadow-[0_0_12px_rgba(34,211,238,0.28)]'
                          : 'bg-[#080D1A] text-slate-300 border border-slate-800 hover:border-cyan-500/50 hover:text-cyan-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Algorithm Parameters Row */}
              {algorithm === 'caesar' && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-md border border-slate-800 bg-[#080D1A] px-3.5 py-2.5">
                  <label htmlFor="cypher-shift-slider" className="text-xs font-medium text-slate-300">
                    Shift Offset
                  </label>
                  <div className="flex flex-1 max-w-xs items-center gap-3">
                    <input
                      id="cypher-shift-slider"
                      type="range"
                      min={1}
                      max={25}
                      value={shift}
                      onChange={(e) => setShift(Number(e.target.value))}
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                    <span className="font-mono text-xs font-semibold text-cyan-300 tabular-nums w-8 text-right">
                      +{shift}
                    </span>
                  </div>
                </div>
              )}

              {algorithm === 'vigenere' && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-800 bg-[#080D1A] px-3.5 py-2.5">
                  <label htmlFor="vigenere-key-input" className="text-xs font-medium text-slate-300">
                    Passphrase Key
                  </label>
                  <input
                    id="vigenere-key-input"
                    type="text"
                    value={vigenereKey}
                    onChange={(e) => setVigenereKey(e.target.value.toUpperCase())}
                    placeholder="AVIDAN"
                    maxLength={24}
                    className="w-48 rounded border border-slate-700 bg-[#101930] px-2.5 py-1 font-mono text-xs font-semibold text-cyan-300 uppercase focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400"
                  />
                </div>
              )}

              {/* Input Dispatch Payload */}
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="cypher-input-area" className="text-xs font-semibold text-slate-300">
                    {mode === 'encrypt' ? 'Source Dispatch Text' : 'Encoded Payload Input'}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleLoadBrief}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#080D1A] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <RefreshCw className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                      Load Live Brief
                    </button>
                    <button
                      type="button"
                      onClick={handleSwapPayload}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#080D1A] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <ArrowLeftRight className="h-3 w-3 text-violet-400" aria-hidden="true" />
                      Swap to {mode === 'encrypt' ? 'Decrypt' : 'Encrypt'}
                    </button>
                  </div>
                </div>
                <textarea
                  id="cypher-input-area"
                  rows={5}
                  value={inputText}
                  onChange={(e) => {
                    setUserEdited(true);
                    setInputText(e.target.value);
                  }}
                  placeholder="Enter message or paste cyphertext to decode…"
                  className="w-full rounded-md border border-slate-700 bg-[#070B14] px-3 py-2 font-mono text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/25"
                />
              </div>

              {/* Encoded / Decoded Output Readout */}
              <div className="mt-4">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-semibold text-slate-300">
                    {mode === 'encrypt' ? 'Encrypted Transmission Output' : 'Decoded Clear Output'}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#080D1A] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                        Copy Output
                      </>
                    )}
                  </button>
                </div>

                <motion.div
                  key={`${algorithm}-${mode}`}
                  data-testid="cypher-output"
                  initial={reducedMotion ? false : { opacity: 0.65, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="rounded-md border border-cyan-500/35 bg-[#050811] p-3.5 font-mono text-xs sm:text-sm text-cyan-300 break-all min-h-[120px] leading-relaxed select-all shadow-[inset_0_0_24px_rgba(34,211,238,0.06)]"
                >
                  {cypherResult.output || '—'}
                </motion.div>
              </div>
            </div>

            {/* Clean unboxed telemetry metadata footer + neon Shannon Entropy meter */}
            <div className="mt-4 pt-3 border-t border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400 tabular-nums">
                <span>
                  Shannon Entropy:{' '}
                  <strong className="text-cyan-300">
                    <AnimatedNumber
                      value={cypherResult.entropyBits}
                      decimals={2}
                      reducedMotion={reducedMotion}
                      suffix=" bits/char"
                    />
                  </strong>
                  {' · '}Payload: <AnimatedNumber value={cypherResult.output.length} reducedMotion={reducedMotion} suffix=" chars" />
                </span>
                {algorithm === 'hex-frame' && typeof cypherResult.checksumValid === 'boolean' && (
                  <span className={cypherResult.checksumValid ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                    {cypherResult.checksumValid
                      ? `● Parity Valid (CHK:${cypherResult.checksumHex})`
                      : `✖ Parity Error (${cypherResult.checksumHex})`}
                  </span>
                )}
              </div>
              <div
                aria-hidden="true"
                className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
              >
                <motion.div
                  className="h-full origin-left rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-violet-400 shadow-[0_0_10px_rgba(34,211,238,0.45)]"
                  initial={false}
                  animate={{ scaleX: entropyNormalized }}
                  transition={{ duration: reducedMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>
            </div>
          </div>

          {/* Panel 2: Exo-World Atmospheric Translator & Neon 6-Axis Radar */}
          <div className="lg:col-span-5 flex flex-col justify-between rounded-lg border border-cyan-500/25 bg-[#101930] p-5">
            <div>
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <Orbit className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                  <h3 className="font-display text-base font-bold text-white">
                    Exo-World Telemetry Projection
                  </h3>
                </div>
                <span className="font-mono text-xs text-violet-300">
                  {exoSim.world.designation}
                </span>
              </div>

              {/* World Selector Buttons */}
              <div
                role="group"
                aria-label="Target planetary atmosphere"
                className="mt-4 flex flex-wrap gap-1.5"
              >
                {EXO_WORLDS.map((w) => {
                  const active = selectedWorld === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setSelectedWorld(w.id)}
                      aria-pressed={active}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-cyan-400 text-[#060A14] font-semibold shadow-[0_0_12px_rgba(34,211,238,0.28)]'
                          : 'bg-[#080D1A] text-slate-300 border border-slate-800 hover:border-cyan-500/50 hover:text-cyan-200'
                      }`}
                    >
                      {w.name}
                    </button>
                  );
                })}
              </div>

              {/* 6-Axis Atmospheric Radar SVG Chart */}
              <div className="mt-4 flex flex-col items-center rounded-md border border-slate-800 bg-[#070B14] p-3">
                <svg
                  viewBox="0 0 320 276"
                  className="w-full max-w-[310px] h-auto"
                  role="img"
                  aria-label={`6-axis atmospheric telemetry radar comparing Earth baseline and ${exoSim.world.name}`}
                >
                  {ringLevels.map((ratio) => {
                    const pts = Array.from({ length: 6 }, (_, i) => {
                      const p = getVertex(i, ratio);
                      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                    }).join(' ');
                    return (
                      <polygon
                        key={ratio}
                        points={pts}
                        fill="none"
                        stroke="#1E293B"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {exoSim.radarAxes.map((axis, idx) => {
                    const outer = getVertex(idx, 1);
                    const anchor =
                      idx === 1 || idx === 2
                        ? 'start'
                        : idx === 4 || idx === 5
                        ? 'end'
                        : 'middle';
                    return (
                      <g key={axis.label}>
                        <line
                          x1={cx}
                          y1={cy}
                          x2={outer.x}
                          y2={outer.y}
                          stroke="#1E293B"
                          strokeWidth="1"
                        />
                        <text
                          x={outer.labelX}
                          y={outer.labelY}
                          textAnchor={anchor}
                          dominantBaseline="middle"
                          className="fill-slate-300 font-mono text-[9.5px] font-medium"
                        >
                          {axis.label}
                        </text>
                      </g>
                    );
                  })}

                  {/* Rotating Orbital Sweep Arm */}
                  {!reducedMotion && (
                    <g className="wx-animated wx-spin">
                      <circle cx={cx} cy={cy} r={maxR} fill="none" stroke="none" />
                      <line
                        x1={cx}
                        y1={cy}
                        x2={cx}
                        y2={cy - maxR}
                        stroke="#22D3EE"
                        strokeOpacity="0.45"
                        strokeWidth="1.5"
                      />
                    </g>
                  )}

                  {/* Earth Baseline Dashed Polygon (Neon Violet) */}
                  <motion.polygon
                    initial={false}
                    animate={{ points: earthPoints }}
                    transition={{ duration: reducedMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
                    fill="#A78BFA"
                    fillOpacity="0.14"
                    stroke="#A78BFA"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />

                  {/* Projected Exo-World Solid Polygon (Neon Cyan) */}
                  <motion.polygon
                    fill="#22D3EE"
                    fillOpacity="0.24"
                    stroke="#22D3EE"
                    strokeWidth="2"
                    initial={false}
                    animate={{ points: worldPoints, opacity: 1 }}
                    transition={{ duration: reducedMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
                  />

                  {/* Interactive Gliding Vertex Dots */}
                  {exoSim.radarAxes.map((axis, idx) => {
                    const v = getVertex(idx, axis.worldValue / 100);
                    return (
                      <motion.circle
                        key={`pt-${axis.label}`}
                        initial={false}
                        animate={{
                          cx: v.x,
                          cy: v.y,
                          r: hoveredAxis === idx ? 5.5 : 3.5,
                        }}
                        transition={{ duration: reducedMotion ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
                        fill="#22D3EE"
                        stroke="#060A14"
                        strokeWidth="1.5"
                        className="cursor-crosshair"
                        onMouseEnter={() => setHoveredAxis(idx)}
                        onMouseLeave={() => setHoveredAxis(null)}
                      />
                    );
                  })}
                </svg>

                <div className="mt-1 flex flex-wrap items-center justify-between w-full gap-2 text-[11px] font-mono text-slate-300 px-1">
                  <span>
                    {activeAxis
                      ? `${activeAxis.label}: Earth ${activeAxis.earthValue} · ${exoSim.world.name} ${activeAxis.worldValue}`
                      : `Violet Dashed: Earth (${weather.locationName}) · Cyan Solid: ${exoSim.world.name}`}
                  </span>
                  <span className="text-cyan-300">g = {exoSim.world.gravityG.toFixed(2)}</span>
                </div>
              </div>

              <p className="mt-3 text-xs text-slate-300 leading-relaxed">
                {exoSim.world.description} Composition: <span className="font-mono text-cyan-300">{exoSim.world.atmosphere}</span>.
              </p>
            </div>

            {/* Calibrated Tabular Telemetry Matrix */}
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2 min-[1840px]:grid-cols-4">
              <div className="rounded-md border border-slate-800 bg-[#070B14] px-3 py-2">
                <p className="text-[11px] text-slate-400">Projected Temp</p>
                <p
                  data-testid="exo-temp"
                  className="font-mono text-base font-bold text-cyan-300 tabular-nums"
                >
                  <AnimatedNumber
                    value={formatTemp(exoSim.tempC, unit)}
                    reducedMotion={reducedMotion}
                    suffix={`°${unit}`}
                  />
                </p>
                <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                  <AnimatedNumber
                    value={exoSim.kelvin}
                    decimals={1}
                    reducedMotion={reducedMotion}
                    suffix=" K"
                  />
                </p>
              </div>

              <div className="rounded-md border border-slate-800 bg-[#070B14] px-3 py-2">
                <p className="text-[11px] text-slate-400">Barometric</p>
                <p
                  data-testid="exo-pressure"
                  className="font-mono text-base font-bold text-violet-300 tabular-nums"
                >
                  <AnimatedNumber
                    value={exoSim.pressureHpa}
                    decimals={exoSim.pressureHpa < 50 ? 1 : 0}
                    reducedMotion={reducedMotion}
                  />{' '}
                  <span className="text-xs font-normal text-slate-400">hPa</span>
                </p>
                <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                  Delay {exoSim.world.lightDelayLabel}
                </p>
              </div>

              <div className="rounded-md border border-slate-800 bg-[#070B14] px-3 py-2">
                <p className="text-[11px] text-slate-400">Wind Shear</p>
                <p className="font-mono text-base font-bold text-emerald-300 tabular-nums">
                  <AnimatedNumber
                    value={exoWindVal}
                    reducedMotion={reducedMotion}
                    suffix={` ${windUnitLabel}`}
                  />
                </p>
                <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                  Vis <AnimatedNumber value={exoSim.visibilityKm} reducedMotion={reducedMotion} suffix=" km" />
                </p>
              </div>

              <div className="rounded-md border border-slate-800 bg-[#070B14] px-3 py-2">
                <p className="text-[11px] text-slate-400">Saturation / Ion</p>
                <p className="font-mono text-base font-bold text-white tabular-nums">
                  <AnimatedNumber value={exoSim.humidityPct} reducedMotion={reducedMotion} suffix="%" />{' '}
                  <span className="text-xs font-normal text-amber-300">
                    / <AnimatedNumber value={exoSim.ionFluxIndex} reducedMotion={reducedMotion} />
                  </span>
                </p>
                <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                  Orbital Flux Index
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
