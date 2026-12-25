// Deterministic hashing, PRNG, and canonical JSON utilities for BotArena.
// Zero Math.random usage anywhere in the engine or bots.

/**
 * Hash an arbitrary string into a 32-bit unsigned integer using FNV-1a + avalanche.
 * @param {string} input
 * @returns {number}
 */
export function hashString32(input) {
  let h = 2166136261 >>> 0;
  const str = String(input);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Mulberry32 deterministic PRNG seeded from a string or number.
 * Returns a function yielding floats in [0, 1).
 * @param {string|number} seed
 * @returns {() => number}
 */
export function createRng(seed) {
  let state = hashString32(`botarena:${seed}`);
  return function nextFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic integer in [min, max] inclusive.
 * @param {() => number} rng
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function rngInt(rng, min, max) {
  if (max <= min) return min;
  return min + Math.floor(rng() * (max - min + 1));
}

/**
 * Canonical JSON string with keys sorted lexicographically by code unit.
 * Ensures identical hashes across JS runtimes and key insertion orders.
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalJson(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const parts = [];
    for (const k of keys) {
      if (value[k] !== undefined) {
        parts.push(`${JSON.stringify(k)}:${canonicalJson(value[k])}`);
      }
    }
    return `{${parts.join(',')}}`;
  }
  return 'null';
}

/**
 * 64-bit (16 hex char) deterministic hash of any JSON-serializable object,
 * using dual-lane cyrb53/FNV-style mixing over its canonical JSON representation.
 * @param {unknown} payload
 * @returns {string}
 */
export function hashLog(payload) {
  const str = typeof payload === 'string' ? payload : canonicalJson(payload);
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ (str.length * 2654435761);
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761) >>> 0;
    h2 = Math.imul(h2 ^ ch, 1597334677) >>> 0;
  }
  h1 = (Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)) >>> 0;
  h2 = (Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)) >>> 0;
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}
