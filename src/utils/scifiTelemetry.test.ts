import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSectorGridHash,
  computeShannonEntropy,
  computeStardate,
  runCypherTransform,
  simulateExoWorldWeather,
} from './scifiTelemetry';
import { createOfflineSeedBundle } from './weatherLogic';

test('Caesar cypher encrypts and decrypts letters and digits cleanly', () => {
  const plain = 'LONDON 25C WIND 16KMH';
  const enc = runCypherTransform({
    algorithm: 'caesar',
    text: plain,
    mode: 'encrypt',
    shift: 9,
  });
  assert.notEqual(enc.output, plain);
  const dec = runCypherTransform({
    algorithm: 'caesar',
    text: enc.output,
    mode: 'decrypt',
    shift: 9,
  });
  assert.equal(dec.output, plain);
});

test('Vigenere cypher round-trips mixed text accurately', () => {
  const plain = 'Abuja: Clear skies 24C';
  const enc = runCypherTransform({
    algorithm: 'vigenere',
    text: plain,
    mode: 'encrypt',
    key: 'AVIDAN',
  });
  assert.notEqual(enc.output, plain);
  const dec = runCypherTransform({
    algorithm: 'vigenere',
    text: enc.output,
    mode: 'decrypt',
    key: 'AVIDAN',
  });
  assert.equal(dec.output, plain);
});

test('Atbash cypher is symmetric involution', () => {
  const plain = 'Orbital Telemetry 2026';
  const enc = runCypherTransform({ algorithm: 'atbash', text: plain, mode: 'encrypt' });
  const dec = runCypherTransform({ algorithm: 'atbash', text: enc.output, mode: 'decrypt' });
  assert.equal(dec.output, plain);
});

test('Hex telemetry frame encodes parity checksum and rejects tampered frames', () => {
  const plain = 'LAGOS | TEMP 27C';
  const enc = runCypherTransform({ algorithm: 'hex-frame', text: plain, mode: 'encrypt' });
  assert.ok(enc.output.startsWith('AVX:'));
  assert.equal(enc.checksumValid, true);

  const dec = runCypherTransform({ algorithm: 'hex-frame', text: enc.output, mode: 'decrypt' });
  assert.equal(dec.output, plain);
  assert.equal(dec.checksumValid, true);

  const tampered = enc.output.slice(0, -2) + (enc.output.endsWith('FF') ? '00' : 'FF');
  const bad = runCypherTransform({ algorithm: 'hex-frame', text: tampered, mode: 'decrypt' });
  assert.equal(bad.checksumValid, false);
});

test('Orbital coordinates, stardate, entropy, and exo-world simulation produce calibrated outputs', () => {
  const grid = computeSectorGridHash(51.5074, -0.1278);
  assert.match(grid, /^SEC-[A-Z]{2}\d{2}-[A-Z]{2}$/);

  const stardate = computeStardate(Date.UTC(2026, 6, 2, 12, 0, 0));
  assert.ok(stardate.startsWith('2026.'));

  assert.equal(computeShannonEntropy('AAAA'), 0);
  assert.ok(computeShannonEntropy('ABCD') === 2);

  const seed = createOfflineSeedBundle(6.5244, 3.3792, 'Lagos', 'Nigeria');
  const mars = simulateExoWorldWeather(seed, 'mars');
  assert.ok(mars.tempC < seed.current.tempC);
  assert.ok(mars.pressureHpa < 20);
  assert.equal(mars.radarAxes.length, 6);
});
