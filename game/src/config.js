// Monsoon Kite — Spice Route Flight: shared constants, sky palettes and the
// three sorties. Everything visual that changes with the time of day lives in
// PALETTES so the renderer never hard-codes a colour.

export const WORLD = {
  seaLevel: 0,
  ceiling: 620,          // metres; soft ceiling, the kite wallows above it
  runway: { x: 0, z: 0, halfLength: 340, halfWidth: 26, heading: 0, elevation: 14 },
  homeIsland: { x: 0, z: 0, radius: 620, peak: 46 },
};

export const PLANE = {
  stallSpeed: 24,        // m/s
  cruiseSpeed: 56,
  maxSpeed: 92,
  minPitch: -0.62,
  maxPitch: 0.55,
  maxRoll: 1.15,
  ringRadius: 27,
};

// Each palette paints sky, fog, sea, land ramp and light for one time of day.
export const PALETTES = {
  day: {
    skyTop: '#2e6fd8', skyMid: '#7db8ec', skyLow: '#cfe9f7',
    fog: '#c4e2f2', sun: '#fff6d8', sunGlow: 'rgba(255,244,190,0.55)',
    sunAzimuth: 0.7, sunElevation: 0.62, stars: 0,
    seaDeep: '#14608e', seaShallow: '#2e97b8', seaSparkle: 'rgba(255,255,255,0.38)',
    sand: '#e8d49a', grass: '#58a34c', forest: '#2f7038', rock: '#8a7f72', snow: '#f4f8fa',
    cloud: 'rgba(255,255,255,0.92)', cloudShade: 'rgba(190,214,238,0.85)',
    ambient: 1.0, lamp: '#ffd76a',
  },
  sunset: {
    skyTop: '#3b3f7d', skyMid: '#c65d7b', skyLow: '#ffb36b',
    fog: '#e8a37c', sun: '#ffd9a0', sunGlow: 'rgba(255,170,90,0.65)',
    sunAzimuth: -0.9, sunElevation: 0.10, stars: 0.25,
    seaDeep: '#274b73', seaShallow: '#7d6a8f', seaSparkle: 'rgba(255,190,130,0.65)',
    sand: '#d9b183', grass: '#6d8a44', forest: '#3d6038', rock: '#7d6a63', snow: '#f7e3d3',
    cloud: 'rgba(255,205,180,0.9)', cloudShade: 'rgba(150,110,150,0.8)',
    ambient: 0.82, lamp: '#ffcf6a',
  },
  dusk: {
    skyTop: '#16224a', skyMid: '#36477e', skyLow: '#8a6a9c',
    fog: '#5c5c88', sun: '#ffb98a', sunGlow: 'rgba(255,150,100,0.4)',
    sunAzimuth: -1.25, sunElevation: 0.015, stars: 0.9,
    seaDeep: '#1a3049', seaShallow: '#31597a', seaSparkle: 'rgba(255,200,150,0.32)',
    sand: '#a89478', grass: '#47704c', forest: '#2c4f36', rock: '#565064', snow: '#cdd6e4',
    cloud: 'rgba(120,125,170,0.75)', cloudShade: 'rgba(60,65,110,0.8)',
    ambient: 0.72, lamp: '#ffd76a',
  },
};

// A sortie: palette, ring count, wind, fuel and the story card shown at start.
export const MISSIONS = [
  {
    id: 'spice-run',
    name: 'Sortie 1 — Spice Run',
    brief: 'Thread 6 gold rings over the home islands, then land on runway 36.',
    palette: 'day', rings: 6, wind: 0, gusts: 0, fuel: 100, parTime: 150,
    ringAlt: [90, 190], courseSpread: 1500,
  },
  {
    id: 'monsoon-ridge',
    name: 'Sortie 2 — Monsoon Ridge',
    brief: '8 rings through the sunset ridge. Crosswind gusts will shove the kite — crab into them.',
    palette: 'sunset', rings: 8, wind: 7, gusts: 5, fuel: 92, parTime: 210,
    ringAlt: [110, 300], courseSpread: 2100,
  },
  {
    id: 'night-mail',
    name: 'Sortie 3 — Night Mail',
    brief: '10 rings at dusk with the mail aboard. The runway lamps are lit — bring her home.',
    palette: 'dusk', rings: 10, wind: 4, gusts: 3, fuel: 84, parTime: 270,
    ringAlt: [80, 260], courseSpread: 2600,
  },
];

export const GRADES = [
  { min: 5200, grade: 'S', title: 'Monsoon Ace' },
  { min: 4000, grade: 'A', title: 'Spice Captain' },
  { min: 2900, grade: 'B', title: 'Route Pilot' },
  { min: 1800, grade: 'C', title: 'Kite Hand' },
  { min: 0, grade: 'D', title: 'Still Learning the Wind' },
];

export function gradeFor(score) {
  return GRADES.find((g) => score >= g.min) || GRADES[GRADES.length - 1];
}

// Unit conversions for the instruments (the sim itself is metric).
export const msToKnots = (v) => v * 1.94384;
export const mToFeet = (v) => v * 3.28084;
export const msToFpm = (v) => v * 196.85;
export const radToDeg = (r) => (r * 180) / Math.PI;
export const degToRad = (d) => (d * Math.PI) / 180;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export function headingDeg(headingRad) {
  const d = radToDeg(headingRad) % 360;
  return d < 0 ? d + 360 : d;
}
export const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function compassPoint(deg) {
  return COMPASS_POINTS[Math.round(deg / 45) % 8];
}
