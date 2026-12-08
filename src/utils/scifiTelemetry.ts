import type { TempUnit, WeatherBundle } from '../types/weather';
import { formatTemp, formatWindSpeed } from './weatherLogic';

export type CypherAlgorithm = 'caesar' | 'vigenere' | 'atbash' | 'hex-frame';
export type CypherMode = 'encrypt' | 'decrypt';
export type ExoWorldId = 'earth' | 'mars' | 'titan' | 'kepler' | 'arrakis';

export interface CypherResult {
  output: string;
  entropyBits: number;
  checksumValid?: boolean;
  checksumHex?: string;
}

export interface ExoWorldProfile {
  id: ExoWorldId;
  name: string;
  designation: string;
  atmosphere: string;
  gravityG: number;
  lightDelayLabel: string;
  description: string;
}

export interface RadarAxisPoint {
  label: string;
  earthValue: number; // 0..100
  worldValue: number; // 0..100
}

export interface ExoWorldSimulation {
  world: ExoWorldProfile;
  tempC: number;
  kelvin: number;
  pressureHpa: number;
  windKmh: number;
  humidityPct: number;
  ionFluxIndex: number;
  visibilityKm: number;
  radarAxes: RadarAxisPoint[];
}

export const EXO_WORLDS: ExoWorldProfile[] = [
  {
    id: 'earth',
    name: 'Earth Baseline',
    designation: 'SOL-III · N₂/O₂',
    atmosphere: '78% N₂ · 21% O₂ · 1% Ar',
    gravityG: 1.0,
    lightDelayLabel: '0.00 s',
    description: 'Live terrestrial station telemetry calibrated to mean sea-level reference.',
  },
  {
    id: 'mars',
    name: 'Mars · Jezero',
    designation: 'SOL-IV · CO₂',
    atmosphere: '95% CO₂ · 2.6% N₂ · 1.9% Ar',
    gravityG: 0.38,
    lightDelayLabel: '12m 40s',
    description: 'Rarefied Martian boundary layer with amplified radiative cooling and dust shear.',
  },
  {
    id: 'titan',
    name: 'Titan · Kraken',
    designation: 'SAT-VI · N₂/CH₄',
    atmosphere: '94.2% N₂ · 5.6% CH₄',
    gravityG: 0.14,
    lightDelayLabel: '79m 20s',
    description: 'Dense cryogenic nitrogen-methane envelope driving slow, heavy hydrocarbon weather.',
  },
  {
    id: 'kepler',
    name: 'Kepler-442b',
    designation: 'K442-B · Super-Earth',
    atmosphere: '72% N₂ · 26% O₂ · 2% CO₂',
    gravityG: 1.34,
    lightDelayLabel: '1,206 yr',
    description: 'High-gravity temperate ocean world with compressed barometric gradients and steady trade winds.',
  },
  {
    id: 'arrakis',
    name: 'Arrakis · Erg',
    designation: 'CAN-III · Arid',
    atmosphere: '75% N₂ · 23% O₂ · Trace SiO₂',
    gravityG: 0.91,
    lightDelayLabel: '310 yr',
    description: 'Hyper-arid silicate desert planet exhibiting extreme thermal gain and Coriolis dust fronts.',
  },
];

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function runCaesarCipher(text: string, shift: number, mode: CypherMode): string {
  const dir = mode === 'encrypt' ? 1 : -1;
  const letterShift = mod(shift * dir, 26);
  const digitShift = mod(shift * dir, 10);

  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      out += String.fromCharCode(65 + mod(code - 65 + letterShift, 26));
    } else if (code >= 97 && code <= 122) {
      out += String.fromCharCode(97 + mod(code - 97 + letterShift, 26));
    } else if (code >= 48 && code <= 57) {
      out += String.fromCharCode(48 + mod(code - 48 + digitShift, 10));
    } else {
      out += text[i];
    }
  }
  return out;
}

export function runVigenereCipher(text: string, key: string, mode: CypherMode): string {
  const cleanKey = key.toUpperCase().replace(/[^A-Z]/g, '') || 'AVIDAN';
  let keyIdx = 0;
  let out = '';

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const kShift = cleanKey.charCodeAt(keyIdx % cleanKey.length) - 65;
    const effective = mode === 'encrypt' ? kShift : -kShift;

    if (code >= 65 && code <= 90) {
      out += String.fromCharCode(65 + mod(code - 65 + effective, 26));
      keyIdx++;
    } else if (code >= 97 && code <= 122) {
      out += String.fromCharCode(97 + mod(code - 97 + effective, 26));
      keyIdx++;
    } else if (code >= 48 && code <= 57) {
      out += String.fromCharCode(48 + mod(code - 48 + effective, 10));
      keyIdx++;
    } else {
      out += text[i];
    }
  }
  return out;
}

export function runAtbashCipher(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      out += String.fromCharCode(90 - (code - 65));
    } else if (code >= 97 && code <= 122) {
      out += String.fromCharCode(122 - (code - 97));
    } else if (code >= 48 && code <= 57) {
      out += String.fromCharCode(57 - (code - 48));
    } else {
      out += text[i];
    }
  }
  return out;
}

export function encodeHexTelemetryFrame(text: string): { frame: string; checksumHex: string } {
  const bytes = new TextEncoder().encode(text);
  let parity = 0;
  const hexParts: string[] = [];
  for (let i = 0; i < bytes.length; i++) {
    parity = (parity ^ bytes[i]) & 0xff;
    hexParts.push(bytes[i].toString(16).toUpperCase().padStart(2, '0'));
  }
  const checksumHex = parity.toString(16).toUpperCase().padStart(2, '0');
  return {
    frame: `AVX:${hexParts.join(' ')}|CHK:${checksumHex}`,
    checksumHex,
  };
}

export function decodeHexTelemetryFrame(frame: string): {
  text: string;
  checksumValid: boolean;
  checksumHex: string;
} {
  const trimmed = frame.trim();
  const match = /^AVX:([0-9A-Fa-f\s]*)\|CHK:([0-9A-Fa-f]{2})$/.exec(trimmed);
  if (!match) {
    return {
      text: 'Invalid telemetry frame header. Expect AVX:<HEX BYTES>|CHK:<XX>.',
      checksumValid: false,
      checksumHex: '00',
    };
  }

  const hexTokens = match[1].trim().split(/\s+/).filter(Boolean);
  const expectedChk = match[2].toUpperCase();
  const bytes = new Uint8Array(hexTokens.length);
  let parity = 0;

  for (let i = 0; i < hexTokens.length; i++) {
    const parsed = Number.parseInt(hexTokens[i], 16);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 255) {
      return {
        text: 'Malformed byte sequence in telemetry frame.',
        checksumValid: false,
        checksumHex: expectedChk,
      };
    }
    bytes[i] = parsed;
    parity = (parity ^ parsed) & 0xff;
  }

  const actualChk = parity.toString(16).toUpperCase().padStart(2, '0');
  const checksumValid = actualChk === expectedChk;
  const decoded = new TextDecoder().decode(bytes);
  return {
    text: checksumValid ? decoded : `${decoded} [PARITY MISMATCH: EXPECTED ${actualChk}]`,
    checksumValid,
    checksumHex: actualChk,
  };
}

export function computeShannonEntropy(text: string): number {
  if (!text) return 0;
  const freq = new Map<string, number>();
  for (const ch of text) {
    freq.set(ch, (freq.get(ch) ?? 0) + 1);
  }
  const len = text.length;
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return Math.round(entropy * 100) / 100;
}

export function runCypherTransform(params: {
  algorithm: CypherAlgorithm;
  text: string;
  mode: CypherMode;
  shift?: number;
  key?: string;
}): CypherResult {
  const { algorithm, text, mode, shift = 7, key = 'AVIDAN' } = params;

  if (algorithm === 'caesar') {
    const output = runCaesarCipher(text, shift, mode);
    return { output, entropyBits: computeShannonEntropy(output) };
  }
  if (algorithm === 'vigenere') {
    const output = runVigenereCipher(text, key, mode);
    return { output, entropyBits: computeShannonEntropy(output) };
  }
  if (algorithm === 'atbash') {
    const output = runAtbashCipher(text);
    return { output, entropyBits: computeShannonEntropy(output) };
  }

  if (mode === 'encrypt') {
    const { frame, checksumHex } = encodeHexTelemetryFrame(text);
    return {
      output: frame,
      entropyBits: computeShannonEntropy(frame),
      checksumValid: true,
      checksumHex,
    };
  }

  const decoded = decodeHexTelemetryFrame(text);
  return {
    output: decoded.text,
    entropyBits: computeShannonEntropy(decoded.text),
    checksumValid: decoded.checksumValid,
    checksumHex: decoded.checksumHex,
  };
}

export function computeSectorGridHash(lat: number, lon: number): string {
  const clampedLon = Math.max(-180, Math.min(179.9999, lon)) + 180;
  const clampedLat = Math.max(-90, Math.min(89.9999, lat)) + 90;

  const fieldLon = String.fromCharCode(65 + Math.floor(clampedLon / 20));
  const fieldLat = String.fromCharCode(65 + Math.floor(clampedLat / 10));
  const sqLon = Math.floor((clampedLon % 20) / 2);
  const sqLat = Math.floor(clampedLat % 10);
  const subLon = String.fromCharCode(65 + Math.floor(((clampedLon % 2) * 12)));
  const subLat = String.fromCharCode(65 + Math.floor(((clampedLat % 1) * 24)));

  return `SEC-${fieldLon}${fieldLat}${sqLon}${sqLat}-${subLon}${subLat}`;
}

export function computeStardate(unixMs: number): string {
  const d = new Date(unixMs);
  const year = d.getUTCFullYear();
  const startOfYear = Date.UTC(year, 0, 1);
  const dayFraction = (unixMs - startOfYear) / (365.25 * 86400000);
  const units = Math.round(dayFraction * 10000) / 10;
  return `${year}.${units.toFixed(1).padStart(5, '0')}`;
}

export function formatBriefForCipher(weather: WeatherBundle, unit: TempUnit): string {
  const t = `${formatTemp(weather.current.tempC, unit)}${unit}`;
  const w = formatWindSpeed(weather.current.windKmh, unit).toUpperCase().replace(/\s+/g, '');
  const sector = computeSectorGridHash(weather.lat, weather.lon);
  return `${weather.locationName.toUpperCase()} | ${sector} | TEMP ${t} | WIND ${w} | PRES ${Math.round(weather.current.pressureHpa)}HPA | ${weather.current.description.toUpperCase()}`;
}

function clampPct(n: number): number {
  return Math.max(4, Math.min(100, Math.round(n)));
}

export function simulateExoWorldWeather(
  weather: WeatherBundle,
  worldId: ExoWorldId
): ExoWorldSimulation {
  const world = EXO_WORLDS.find((w) => w.id === worldId) || EXO_WORLDS[0];
  const baseTemp = weather.current.tempC;
  const basePress = weather.current.pressureHpa || 1013;
  const baseWind = weather.current.windKmh;
  const baseHum = weather.current.humidity;

  const earthThermal = clampPct(((baseTemp + 40) / 90) * 100);
  const earthPress = clampPct((basePress / 1500) * 100);
  const earthWind = clampPct((baseWind / 120) * 100);
  const earthMoisture = clampPct(baseHum);
  const earthIon = clampPct(25 + (Math.abs(weather.lat) / 90) * 45 + (weather.current.uvIndex ?? 2) * 3);
  const earthVis = clampPct(weather.current.condition === 'fog' ? 28 : weather.current.condition === 'heavy-rain' ? 45 : 88);

  let tempC = baseTemp;
  let pressureHpa = basePress;
  let windKmh = baseWind;
  let humidityPct = baseHum;
  let ionFluxIndex = earthIon;
  let visibilityKm = Math.round((earthVis / 100) * 40);

  if (worldId === 'mars') {
    tempC = baseTemp - 82;
    pressureHpa = Math.max(4, Math.round((basePress / 1013) * 6.5 * 10) / 10);
    windKmh = Math.round(baseWind * 2.4 + 14);
    humidityPct = Math.max(1, Math.round(baseHum * 0.04));
    ionFluxIndex = clampPct(earthIon + 36);
    visibilityKm = Math.max(3, Math.round(28 - baseWind * 0.25));
  } else if (worldId === 'titan') {
    tempC = Math.round((baseTemp * 0.25 - 183) * 10) / 10;
    pressureHpa = Math.round((basePress / 1013) * 1467);
    windKmh = Math.round(Math.max(2, baseWind * 0.35));
    humidityPct = clampPct(baseHum * 0.85 + 12); // methane saturation index
    ionFluxIndex = clampPct(earthIon * 0.45);
    visibilityKm = 11;
  } else if (worldId === 'kepler') {
    tempC = Math.round((baseTemp + 4.5) * 10) / 10;
    pressureHpa = Math.round(basePress * 1.28);
    windKmh = Math.round(baseWind * 1.32 + 6);
    humidityPct = clampPct(baseHum * 1.08);
    ionFluxIndex = clampPct(earthIon + 14);
    visibilityKm = Math.round(visibilityKm * 0.85);
  } else if (worldId === 'arrakis') {
    tempC = Math.round((baseTemp + 24.5) * 10) / 10;
    pressureHpa = Math.round(basePress * 0.94);
    windKmh = Math.round(baseWind * 1.85 + 22);
    humidityPct = Math.max(1, Math.round(baseHum * 0.06));
    ionFluxIndex = clampPct(earthIon + 22);
    visibilityKm = Math.max(2, Math.round(18 - baseWind * 0.2));
  }

  const worldThermal = clampPct(((tempC + 200) / 260) * 100);
  const worldPress = clampPct((pressureHpa / 1500) * 100);
  const worldWind = clampPct((windKmh / 120) * 100);
  const worldMoisture = clampPct(humidityPct);
  const worldVis = clampPct((visibilityKm / 40) * 100);

  return {
    world,
    tempC: Math.round(tempC * 10) / 10,
    kelvin: Math.round((tempC + 273.15) * 10) / 10,
    pressureHpa,
    windKmh,
    humidityPct,
    ionFluxIndex,
    visibilityKm,
    radarAxes: [
      { label: 'Thermal', earthValue: earthThermal, worldValue: worldThermal },
      { label: 'Pressure', earthValue: earthPress, worldValue: worldPress },
      { label: 'Wind Shear', earthValue: earthWind, worldValue: worldWind },
      { label: 'Saturation', earthValue: earthMoisture, worldValue: worldMoisture },
      { label: 'Ion Flux', earthValue: earthIon, worldValue: ionFluxIndex },
      { label: 'Visibility', earthValue: earthVis, worldValue: worldVis },
    ],
  };
}
