// The archipelago: a seeded heightfield of volcanic islands in a warm sea.
// heightAt() is the single source of truth — the renderer, the crash test
// and the landing check all read the same ground.

import { WORLD, clamp, lerp } from './config.js';
import { makeRng, fbm, ridged, hash2 } from './rng.js';

const RW = WORLD.runway;

// Island seeds: the home island under the runway, then a ring of neighbours
// so every heading shows land, water and a horizon worth flying toward.
export function buildArchipelago(seed = 1) {
  const rng = makeRng(seed * 7919 + 13);
  const islands = [
    { x: WORLD.homeIsland.x, z: WORLD.homeIsland.z, radius: WORLD.homeIsland.radius, peak: WORLD.homeIsland.peak, ridge: 0.25 },
    { x: -1150, z: 1500, radius: 780, peak: 210, ridge: 0.85 },   // the big volcano, ahead on takeoff
    { x: 1500, z: 900, radius: 620, peak: 130, ridge: 0.6 },
    { x: -1700, z: -500, radius: 700, peak: 160, ridge: 0.75 },
    { x: 900, z: -1500, radius: 560, peak: 95, ridge: 0.45 },
    { x: -500, z: -2100, radius: 820, peak: 240, ridge: 0.9 },
    { x: 2300, z: -400, radius: 640, peak: 150, ridge: 0.65 },
    { x: -2600, z: 900, radius: 590, peak: 120, ridge: 0.55 },
    { x: 300, z: 2900, radius: 900, peak: 190, ridge: 0.8 },
    { x: -3200, z: -1800, radius: 760, peak: 175, ridge: 0.7 },
    { x: 3400, z: 1900, radius: 820, peak: 205, ridge: 0.85 },
  ];
  for (const isle of islands.slice(1)) {
    isle.x += rng.range(-140, 140);
    isle.z += rng.range(-140, 140);
    isle.phase = rng.range(0, Math.PI * 2);
  }
  islands[0].phase = 0;
  return { seed, islands };
}

function islandHeight(arch, isle, x, z) {
  const dx = x - isle.x, dz = z - isle.z;
  const dist = Math.hypot(dx, dz);
  if (dist > isle.radius * 1.35) return -30;
  const t = clamp(1 - dist / isle.radius, 0, 1);
  const cone = Math.pow(t, 1.55);
  const detail = fbm(x + isle.phase * 300, z - isle.phase * 170, 420, 4, arch.seed);
  const spine = ridged(x, z, 560, 4, arch.seed + 31);
  const shape = lerp(detail, spine, isle.ridge);
  return -16 + cone * isle.peak * (0.45 + 0.85 * shape) + cone * 22 * detail;
}

// Flattened apron around the runway so the strip sits on honest flat ground
// with a beach shoulder, whatever the island noise wanted to do there.
function runwayFlatten(x, z, h) {
  const dx = Math.abs(x - RW.x);
  const dz = Math.abs(z - RW.z);
  const inner = Math.max(dx / (RW.halfWidth + 46), dz / (RW.halfLength + 90));
  if (inner >= 1.55) return h;
  const t = clamp((inner - 1) / 0.55, 0, 1);
  const blend = t * t * (3 - 2 * t);
  return lerp(RW.elevation, h, blend);
}

export function heightAt(arch, x, z) {
  let h = -26 + 10 * fbm(x, z, 900, 3, arch.seed + 7); // sea floor undulation
  for (const isle of arch.islands) {
    const ih = islandHeight(arch, isle, x, z);
    if (ih > h) h = ih;
  }
  return runwayFlatten(x, z, h);
}

// Slope estimate for shading and for deciding where trees can stand.
export function slopeAt(arch, x, z, h) {
  const e = 14;
  const hx = heightAt(arch, x + e, z) - h;
  const hz = heightAt(arch, x, z + e) - h;
  return Math.hypot(hx, hz) / e;
}

export function onRunway(x, z, margin = 0) {
  return Math.abs(x - RW.x) <= RW.halfWidth + margin &&
    Math.abs(z - RW.z) <= RW.halfLength + margin;
}

// ---- set dressing, all seeded -------------------------------------------

// Pine/banyan cones scattered where the land is green and not too steep.
// Precomputed once per archipelago; the renderer culls by distance.
export function scatterTrees(arch, count = 2600) {
  const rng = makeRng(arch.seed * 104729 + 5);
  const trees = [];
  let guard = 0;
  while (trees.length < count && guard++ < count * 14) {
    const isle = arch.islands[rng.int(0, arch.islands.length - 1)];
    const a = rng.range(0, Math.PI * 2);
    const r = isle.radius * Math.sqrt(rng.next()) * 0.96;
    const x = isle.x + Math.cos(a) * r;
    const z = isle.z + Math.sin(a) * r;
    if (onRunway(x, z, 70)) continue;
    const h = heightAt(arch, x, z);
    if (h < 3 || h > 150) continue;
    if (slopeAt(arch, x, z, h) > 0.85) continue;
    trees.push({ x, z, h, size: rng.range(7, 15), tone: rng.next() });
  }
  return trees;
}

// A harbour village beside the strip: whitewashed houses, terracotta roofs,
// a jetty and fishing boats. Positions are fixed relative to the runway.
export function village(arch) {
  const rng = makeRng(arch.seed * 31 + 7);
  const houses = [];
  for (let i = 0; i < 26; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const x = RW.x + side * rng.range(90, 260);
    const z = RW.z + rng.range(-420, 420);
    const h = heightAt(arch, x, z);
    if (h < 2.5) continue;
    houses.push({
      x, z, h, w: rng.range(10, 18), d: rng.range(9, 15),
      tall: rng.range(5, 9), rot: rng.range(-0.4, 0.4),
      wall: rng.pick(['#f3ead8', '#eed9c0', '#e8f0ee', '#f6e3e0']),
      roof: rng.pick(['#b5563c', '#a34a38', '#c06a44', '#8f5a3a']),
    });
  }
  const boats = [];
  for (let i = 0; i < 14; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(700, 2600);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (heightAt(arch, x, z) > -2) continue;
    boats.push({ x, z, rot: rng.range(0, Math.PI * 2), hull: rng.pick(['#c8553d', '#2e7d8c', '#e0a458', '#46689e']) });
  }
  // Lighthouse on the point east of the strip.
  const lx = RW.x + 470, lz = RW.z + 520;
  return { houses, boats, lighthouse: { x: lx, z: lz, h: Math.max(4, heightAt(arch, lx, lz)) } };
}

// Cumulus field: soft billboards drifting slowly east, wrapping in a big box.
export function scatterClouds(seed = 1, count = 90) {
  const rng = makeRng(seed * 15485863 + 3);
  const clouds = [];
  for (let i = 0; i < count; i++) {
    clouds.push({
      x: rng.range(-4200, 4200),
      z: rng.range(-4200, 4200),
      y: rng.range(330, 560),
      size: rng.range(120, 340),
      puffs: rng.int(4, 7),
      seed: rng.int(1, 99999),
    });
  }
  return clouds;
}

// Deterministic per-cell jitter so ground texture does not swim.
export function cellJitter(ix, iz, seed = 0) {
  return hash2(ix, iz, seed + 977);
}
