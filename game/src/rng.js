// Deterministic randomness: a mulberry32 generator plus a 2-D value-noise
// field. The same seed always builds the same archipelago, the same clouds
// and the same ring course, which is what makes the screenshot poses exact.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(lo, hi) { return lo + this.next() * (hi - lo); },
    int(lo, hi) { return Math.floor(this.range(lo, hi + 1)); },
    pick(list) { return list[Math.floor(this.next() * list.length)]; },
  };
}

// Integer lattice hash -> [0,1). Stable across runs and engines.
export function hash2(ix, iz, seed = 0) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }

// Value noise sampled at world coordinates; scale is the lattice spacing.
export function valueNoise(x, z, scale, seed = 0) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = smooth(gx - ix), fz = smooth(gz - iz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

// Fractal sum, normalised to roughly [0,1].
export function fbm(x, z, baseScale, octaves, seed = 0) {
  let sum = 0, amp = 0.55, scale = baseScale, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x, z, scale, seed + i * 101);
    norm += amp;
    amp *= 0.52;
    scale *= 0.48;
  }
  return sum / norm;
}

// Ridged noise for mountain spines: sharp crests, soft valleys.
export function ridged(x, z, baseScale, octaves, seed = 0) {
  let sum = 0, amp = 0.6, scale = baseScale, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(2 * valueNoise(x, z, scale, seed + i * 57) - 1);
    sum += amp * n * n;
    norm += amp;
    amp *= 0.5;
    scale *= 0.5;
  }
  return sum / norm;
}
