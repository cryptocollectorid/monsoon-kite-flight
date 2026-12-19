// Software 3-D renderer on a 2-D canvas: a perspective camera over the
// heightfield, painter-sorted terrain quads with distance fog, a sparkling
// sea, billboard cumulus, gold rings, the lit runway and harbour dressing.
// No WebGL, no assets — every pixel is drawn from the simulation state.

import { WORLD, PLANE, clamp, lerp } from './config.js';
import { heightAt, cellJitter } from './terrain.js';
import { hash2 } from './rng.js';

// ---- colour helpers -------------------------------------------------------
const rgbCache = new Map();
export function rgb(colour) {
  let c = rgbCache.get(colour);
  if (!c) {
    if (colour.startsWith('#')) {
      c = [parseInt(colour.slice(1, 3), 16), parseInt(colour.slice(3, 5), 16), parseInt(colour.slice(5, 7), 16)];
    } else {
      c = colour.match(/\d+/g).slice(0, 3).map(Number);
    }
    rgbCache.set(colour, c);
  }
  return c;
}
export function mixHex(a, b, t) {
  const ca = rgb(a), cb = rgb(b);
  const r = Math.round(lerp(ca[0], cb[0], t));
  const g = Math.round(lerp(ca[1], cb[1], t));
  const bl = Math.round(lerp(ca[2], cb[2], t));
  return `rgb(${r},${g},${bl})`;
}
function shade(hex, f) {
  const c = rgb(hex);
  return `rgb(${clamp(Math.round(c[0] * f), 0, 255)},${clamp(Math.round(c[1] * f), 0, 255)},${clamp(Math.round(c[2] * f), 0, 255)})`;
}

// ---- camera ---------------------------------------------------------------
export function makeCamera(w, h) {
  return {
    w, h, cx: w / 2, cy: h / 2,
    focal: (h / 2) / Math.tan(0.5), // ~57 degree vertical field of view
    pos: { x: 0, y: 0, z: 0 },
    fwd: { x: 0, y: 0, z: 1 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 },
  };
}

function norm(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}
function cross(a, b) {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

// Place the camera for chase or cockpit view and build its basis. Roll is
// applied around the view axis so the horizon banks with the kite.
export function placeCamera(cam, plane, mode) {
  const sinH = Math.sin(plane.heading), cosH = Math.cos(plane.heading);
  if (mode === 'cockpit') {
    cam.pos = { x: plane.x + sinH * 1.6, y: plane.y + 1.55, z: plane.z + cosH * 1.6 };
    const viewPitch = plane.pitch + 0.045; // look over the nose, like a pilot
    const cp = Math.cos(viewPitch);
    cam.fwd = norm({ x: sinH * cp, y: Math.sin(viewPitch), z: cosH * cp });
    applyRoll(cam, plane.roll);
  } else {
    const back = 30, lift = 8.5;
    cam.pos = {
      x: plane.x - sinH * back,
      y: plane.y + lift - Math.sin(plane.pitch) * 10,
      z: plane.z - cosH * back,
    };
    const target = {
      x: plane.x + sinH * 70,
      y: plane.y + Math.sin(plane.pitch) * 46 - 2,
      z: plane.z + cosH * 70,
    };
    cam.fwd = norm({
      x: target.x - cam.pos.x, y: target.y - cam.pos.y, z: target.z - cam.pos.z,
    });
    applyRoll(cam, plane.roll * 0.55);
  }
  return cam;
}

function applyRoll(cam, roll) {
  let right = norm(cross(cam.fwd, { x: 0, y: 1, z: 0 }));
  if (Math.hypot(right.x, right.y, right.z) < 0.01) right = { x: 1, y: 0, z: 0 };
  let up = cross(right, cam.fwd);
  const c = Math.cos(roll), s = Math.sin(roll);
  cam.right = norm({
    x: right.x * c + up.x * s, y: right.y * c + up.y * s, z: right.z * c + up.z * s,
  });
  cam.up = norm({
    x: up.x * c - right.x * s, y: up.y * c - right.y * s, z: up.z * c - right.z * s,
  });
}

// Project a world point; returns null behind the near plane.
export function project(cam, x, y, z) {
  const dx = x - cam.pos.x, dy = y - cam.pos.y, dz = z - cam.pos.z;
  const depth = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
  if (depth < 2.2) return null;
  const sx = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
  const sy = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
  return {
    x: cam.cx + (sx / depth) * cam.focal,
    y: cam.cy - (sy / depth) * cam.focal,
    depth,
    scale: cam.focal / depth,
  };
}

function fogFactor(depth) {
  return clamp((depth - 500) / 3400, 0, 0.92);
}

// ---- sky ------------------------------------------------------------------
export function drawSky(ctx, cam, palette, plane, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, cam.h);
  grad.addColorStop(0, palette.skyTop);
  grad.addColorStop(0.52, palette.skyMid);
  grad.addColorStop(0.78, palette.skyLow);
  grad.addColorStop(1, palette.fog);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cam.w, cam.h);

  // Stars fade in with the palette; positions hash off the view direction so
  // they wheel with the kite instead of sticking to the glass.
  if (palette.stars > 0.02) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 150; i++) {
      const az = hash2(i, 17) * Math.PI * 2;
      const el = 0.08 + hash2(i, 29) * 1.25;
      const dir = {
        x: Math.sin(az) * Math.cos(el), y: Math.sin(el), z: Math.cos(az) * Math.cos(el),
      };
      const depth = dir.x * cam.fwd.x + dir.y * cam.fwd.y + dir.z * cam.fwd.z;
      if (depth < 0.25) continue;
      const sx = dir.x * cam.right.x + dir.y * cam.right.y + dir.z * cam.right.z;
      const sy = dir.x * cam.up.x + dir.y * cam.up.y + dir.z * cam.up.z;
      const px = cam.cx + (sx / depth) * cam.focal;
      const py = cam.cy - (sy / depth) * cam.focal;
      if (px < 0 || px > cam.w || py < 0 || py > cam.h) continue;
      const twinkle = 0.55 + 0.45 * Math.sin(time * 2.4 + i * 1.7);
      ctx.globalAlpha = palette.stars * twinkle * clamp(depth, 0, 1);
      const s = hash2(i, 41) > 0.85 ? 2 : 1.2;
      ctx.fillRect(px, py, s, s);
    }
    ctx.globalAlpha = 1;
  }

  // Sun disc with a halo, placed by palette azimuth/elevation.
  const az = palette.sunAzimuth, el = palette.sunElevation;
  const sunDir = {
    x: Math.sin(az) * Math.cos(el), y: Math.sin(el), z: Math.cos(az) * Math.cos(el),
  };
  const depth = sunDir.x * cam.fwd.x + sunDir.y * cam.fwd.y + sunDir.z * cam.fwd.z;
  if (depth > 0.05) {
    const sx = sunDir.x * cam.right.x + sunDir.y * cam.right.y + sunDir.z * cam.right.z;
    const sy = sunDir.x * cam.up.x + sunDir.y * cam.up.y + sunDir.z * cam.up.z;
    const px = cam.cx + (sx / depth) * cam.focal;
    const py = cam.cy - (sy / depth) * cam.focal;
    const halo = ctx.createRadialGradient(px, py, 4, px, py, cam.h * 0.62);
    halo.addColorStop(0, palette.sunGlow);
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, cam.w, cam.h);
    ctx.beginPath();
    ctx.arc(px, py, cam.h * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = palette.sun;
    ctx.fill();
  }
  void plane;
}

// ---- sea and land ---------------------------------------------------------
function landColour(palette, h, slope, jitter) {
  let base;
  if (h < 1.7) base = palette.sand;
  else if (h < 46) base = mixHex(palette.grass, palette.forest, clamp((h - 2) / 44, 0, 1) * 0.62 + jitter * 0.28);
  else if (h < 120) base = mixHex(palette.forest, palette.rock, clamp((h - 46) / 74, 0, 1));
  else if (h < 190) base = mixHex(palette.rock, palette.snow, clamp((h - 120) / 70, 0, 1) * 0.75);
  else base = palette.snow;
  if (slope > 0.75 && h > 6) base = mixHex(base, palette.rock, clamp((slope - 0.75) * 0.9, 0, 0.8));
  return base;
}

// One grid pass of terrain quads. Two passes (fine near, coarse far) keep
// the coast crisp under the kite and the volcanoes readable at distance.
function terrainPass(ctx, cam, arch, palette, cell, extent, skipInner) {
  const cx = Math.round(cam.pos.x / cell) * cell;
  const cz = Math.round(cam.pos.z / cell) * cell;
  const quads = [];
  for (let gx = -extent; gx < extent; gx += cell) {
    for (let gz = -extent; gz < extent; gz += cell) {
      const x = cx + gx, z = cz + gz;
      if (skipInner && Math.abs(x - cam.pos.x) < skipInner && Math.abs(z - cam.pos.z) < skipInner) continue;
      const h00 = heightAt(arch, x, z);
      const h10 = heightAt(arch, x + cell, z);
      const h11 = heightAt(arch, x + cell, z + cell);
      const h01 = heightAt(arch, x, z + cell);
      const hMax = Math.max(h00, h10, h11, h01);
      if (hMax < -1.5) continue; // open sea: the water pass owns it
      const mx = x + cell / 2, mz = z + cell / 2;
      const mh = (h00 + h10 + h11 + h01) / 4;
      const depth = (mx - cam.pos.x) * cam.fwd.x + (mh - cam.pos.y) * cam.fwd.y + (mz - cam.pos.z) * cam.fwd.z;
      if (depth < -cell * 1.6) continue;
      quads.push({ x, z, h00, h10, h11, h01, mh, depth });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  const sunX = Math.sin(palette.sunAzimuth), sunZ = Math.cos(palette.sunAzimuth);
  for (const q of quads) {
    const p00 = project(cam, q.x, q.h00, q.z);
    const p10 = project(cam, q.x + cell, q.h10, q.z);
    const p11 = project(cam, q.x + cell, q.h11, q.z + cell);
    const p01 = project(cam, q.x, q.h01, q.z + cell);
    if (!p00 || !p10 || !p11 || !p01) continue;
    if (Math.max(p00.x, p10.x, p11.x, p01.x) < -60 || Math.min(p00.x, p10.x, p11.x, p01.x) > cam.w + 60) continue;
    if (Math.max(p00.y, p10.y, p11.y, p01.y) < -60 || Math.min(p00.y, p10.y, p11.y, p01.y) > cam.h + 60) continue;
    // Lambert-ish shading from the quad's own gradient.
    const gx = (q.h10 + q.h11 - q.h00 - q.h01) / (2 * cell);
    const gz = (q.h01 + q.h11 - q.h00 - q.h10) / (2 * cell);
    const slope = Math.hypot(gx, gz);
    const lit = clamp(0.72 + (gx * sunX + gz * sunZ) * 0.55, 0.45, 1.18) * palette.ambient;
    const jitter = cellJitter(Math.round(q.x / cell), Math.round(q.z / cell), arch.seed);
    let colour = shade(landColour(palette, q.mh, slope, jitter), lit * (0.965 + jitter * 0.07));
    const fog = fogFactor(q.depth);
    if (fog > 0.02) colour = mixHex(colour, palette.fog, fog);
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y);
    ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p11.x, p11.y);
    ctx.lineTo(p01.x, p01.y);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  }
}


function seaPass(ctx, cam, palette, time) {
  const cell = 190, extent = 4200;
  const cx = Math.round(cam.pos.x / cell) * cell;
  const cz = Math.round(cam.pos.z / cell) * cell;
  const quads = [];
  for (let gx = -extent; gx < extent; gx += cell) {
    for (let gz = -extent; gz < extent; gz += cell) {
      const x = cx + gx, z = cz + gz;
      const depth = (x + cell / 2 - cam.pos.x) * cam.fwd.x + (z + cell / 2 - cam.pos.z) * cam.fwd.z;
      if (depth < -cell) continue;
      quads.push({ x, z, depth });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) {
    const p00 = project(cam, q.x, 0, q.z);
    const p10 = project(cam, q.x + cell, 0, q.z);
    const p11 = project(cam, q.x + cell, 0, q.z + cell);
    const p01 = project(cam, q.x, 0, q.z + cell);
    if (!p00 || !p10 || !p11 || !p01) continue;
    const shimmer = hash2(Math.round(q.x / cell), Math.round(q.z / cell), 55);
    let colour = mixHex(palette.seaDeep, palette.seaShallow,
      clamp(0.25 + shimmer * 0.4 - q.depth / 5200, 0, 1));
    colour = mixHex(colour, palette.fog, fogFactor(q.depth));
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y); ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p11.x, p11.y); ctx.lineTo(p01.x, p01.y);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    // Sun glitter: a few short strokes on near cells, phase-locked to time.
    if (q.depth > 60 && q.depth < 1500 && shimmer > 0.45) {
      ctx.strokeStyle = palette.seaSparkle;
      ctx.lineWidth = Math.max(1, 900 / q.depth);
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const fx = hash2(Math.round(q.x / cell) * 3 + i, Math.round(q.z / cell), 71);
        const fz = hash2(Math.round(q.x / cell), Math.round(q.z / cell) * 3 + i, 83);
        const wx = q.x + fx * cell, wz = q.z + fz * cell;
        const a = project(cam, wx, 0.15, wz);
        const b = project(cam, wx + 3.5 + 2 * Math.sin(time * 2 + fx * 9), 0.15, wz);
        if (a && b) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
      }
      ctx.stroke();
    }
  }
}

export function drawWorld(ctx, cam, arch, palette, time) {
  seaPass(ctx, cam, palette, time);
  terrainPass(ctx, cam, arch, palette, 120, 3000, 640);
  terrainPass(ctx, cam, arch, palette, 34, 680, 0);
}

// ---- runway ---------------------------------------------------------------
export function drawRunway(ctx, cam, palette, time, objectiveIsRunway) {
  const rw = WORLD.runway;
  const y = rw.elevation + 0.25;
  const corners = [
    [rw.x - rw.halfWidth, rw.z - rw.halfLength], [rw.x + rw.halfWidth, rw.z - rw.halfLength],
    [rw.x + rw.halfWidth, rw.z + rw.halfLength], [rw.x - rw.halfWidth, rw.z + rw.halfLength],
  ].map(([x, z]) => project(cam, x, y, z));
  if (corners.some((c) => !c)) return;
  const depth = corners[0].depth;
  ctx.beginPath();
  corners.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
  ctx.closePath();
  ctx.fillStyle = mixHex('#3c4148', palette.fog, fogFactor(depth) * 0.7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = Math.max(1, 260 / depth);
  ctx.stroke();

  const quad = (x0, z0, x1, z1, fill) => {
    const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => project(cam, x, y + 0.12, z));
    if (pts.some((p) => !p)) return;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  // Threshold piano keys at both ends.
  for (const endZ of [rw.z - rw.halfLength + 16, rw.z + rw.halfLength - 46]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      quad(rw.x + i * 6.4 - 1.7, endZ, rw.x + i * 6.4 + 1.7, endZ + 30, 'rgba(245,248,250,0.92)');
    }
  }
  // Centreline dashes.
  for (let z = -rw.halfLength + 70; z < rw.halfLength - 70; z += 56) {
    quad(rw.x - 1.1, rw.z + z, rw.x + 1.1, rw.z + z + 30, 'rgba(245,248,250,0.85)');
  }
  // Edge lamps: always lit, brighter at dusk; green threshold, red far end.
  const lampR = clamp(1500 / Math.max(depth, 60), 1.2, 7);
  for (let z = -rw.halfLength; z <= rw.halfLength; z += 57) {
    for (const side of [-1, 1]) {
      const p = project(cam, rw.x + side * (rw.halfWidth + 3.5), y + 1.1, rw.z + z);
      if (!p) continue;
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, lampR * 3.2);
      glow.addColorStop(0, palette.lamp);
      glow.addColorStop(1, 'rgba(255,215,106,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(p.x, p.y, lampR * 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff7dd';
      ctx.beginPath(); ctx.arc(p.x, p.y, lampR * 0.55, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (let i = -3; i <= 3; i++) {
    const near = project(cam, rw.x + i * 7, y + 1, rw.z - rw.halfLength - 4);
    const far = project(cam, rw.x + i * 7, y + 1, rw.z + rw.halfLength + 4);
    if (near) { ctx.fillStyle = '#3dff8a'; ctx.beginPath(); ctx.arc(near.x, near.y, lampR * 0.7, 0, Math.PI * 2); ctx.fill(); }
    if (far) { ctx.fillStyle = '#ff5040'; ctx.beginPath(); ctx.arc(far.x, far.y, lampR * 0.7, 0, Math.PI * 2); ctx.fill(); }
  }
  // Sequenced approach flashers running toward the threshold.
  if (objectiveIsRunway) {
    for (let i = 0; i < 7; i++) {
      const phase = (time * 2.2 - i * 0.16) % 1;
      const p = project(cam, rw.x, y + 1.4, rw.z - rw.halfLength - 26 - i * 34);
      if (!p) continue;
      const on = phase > 0 && phase < 0.22;
      ctx.fillStyle = on ? '#ffffff' : 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, lampR * (on ? 1.15 : 0.6), 0, Math.PI * 2); ctx.fill();
    }
  }
  // PAPI lights beside the touchdown zone.
  const papi = [[-1, '#ffffff'], [-1, '#ffffff'], [1, '#ff5040'], [1, '#ff5040']];
  papi.forEach(([, colour], i) => {
    const p = project(cam, rw.x - rw.halfWidth - 12 - i * 5, y + 1.2, rw.z - rw.halfLength + 120);
    if (!p) return;
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.arc(p.x, p.y, lampR * 0.65, 0, Math.PI * 2); ctx.fill();
  });
}

// ---- rings ----------------------------------------------------------------
export function drawRings(ctx, cam, state, time) {
  const sorted = state.rings
    .map((ring, i) => ({ ring, i, p: project(cam, ring.x, ring.y, ring.z) }))
    .filter((e) => e.p)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { ring, i, p } of sorted) {
    if (ring.passed && p.depth > 850) continue; // done rings fade into memory
    const isNext = i === state.nextRing;
    const done = ring.passed;
    const nx = Math.sin(ring.heading), nz = Math.cos(ring.heading);
    const rx = Math.cos(ring.heading), rz = -Math.sin(ring.heading);
    const radius = PLANE.ringRadius * (isNext ? 1 + Math.sin(time * 3.2) * 0.025 : 1);
    const points = [];
    for (let s = 0; s <= 44; s++) {
      const a = (s / 44) * Math.PI * 2;
      const wx = ring.x + rx * Math.cos(a) * radius;
      const wy = ring.y + Math.sin(a) * radius;
      const wz = ring.z + rz * Math.cos(a) * radius;
      points.push(project(cam, wx, wy, wz));
    }
    if (points.some((pt) => !pt)) continue;
    const tube = clamp(p.scale * 2.6, 1.4, 15);
    // Translucent disc so the hoop reads as a target, not a wire.
    ctx.beginPath();
    points.forEach((pt, s) => (s === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.closePath();
    ctx.fillStyle = done ? 'rgba(80,255,170,0.03)' : isNext ? 'rgba(255,205,80,0.13)' : 'rgba(255,205,80,0.05)';
    ctx.fill();
    const strokeRing = (width, style) => {
      ctx.beginPath();
      points.forEach((pt, s) => (s === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.closePath();
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    if (done) {
      strokeRing(tube, 'rgba(46,160,110,0.38)');
      strokeRing(tube * 0.45, 'rgba(150,255,205,0.45)');
    } else if (isNext) {
      strokeRing(tube * 1.7, 'rgba(120,70,10,0.85)');
      strokeRing(tube, '#ffb52e');
      strokeRing(tube * 0.42, '#ffe9a8');
      // Beacon lights around the hoop + a light pillar to the ground.
      for (let s = 0; s < 8; s++) {
        const pt = points[Math.floor((s / 8) * 44)];
        const blink = Math.sin(time * 5 + s * 1.3) > 0;
        ctx.fillStyle = blink ? '#ffffff' : '#ffd76a';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, clamp(tube * 0.55, 1.4, 6), 0, Math.PI * 2);
        ctx.fill();
      }
      const groundY = Math.max(0, ring.y - 260);
      const top = project(cam, ring.x, ring.y - radius, ring.z);
      const bottom = project(cam, ring.x, groundY, ring.z);
      if (top && bottom) {
        const beam = ctx.createLinearGradient(top.x, top.y, bottom.x, bottom.y);
        beam.addColorStop(0, 'rgba(255,200,80,0.30)');
        beam.addColorStop(1, 'rgba(255,200,80,0)');
        ctx.strokeStyle = beam;
        ctx.lineWidth = clamp(tube * 1.4, 2, 12);
        ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bottom.x, bottom.y); ctx.stroke();
      }
      void nx; void nz;
    } else {
      strokeRing(tube, 'rgba(214,150,52,0.75)');
      strokeRing(tube * 0.4, 'rgba(255,226,160,0.7)');
    }
    // Number pennant on the next ring.
    if (isNext && p.depth < 1600) {
      const top = points[11];
      ctx.font = `700 ${clamp(p.scale * 7, 11, 30)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(40,26,4,0.75)';
      ctx.fillText(String(i + 1), top.x + 1.5, top.y - tube - 4);
      ctx.fillStyle = '#ffd76a';
      ctx.fillText(String(i + 1), top.x, top.y - tube - 6);
    }
  }
}

// ---- clouds, trees, village ----------------------------------------------
export function drawClouds(ctx, cam, clouds, palette, time) {
  const drift = (time * 4.5) % 8400;
  const list = [];
  for (const cloud of clouds) {
    let x = cloud.x + drift;
    if (x > 4200) x -= 8400;
    // Wrap clouds around the camera so the field never empties.
    x = cam.pos.x + (((x - cam.pos.x) % 8400) + 8400) % 8400 - 4200;
    const z = cam.pos.z + (((cloud.z - cam.pos.z) % 8400) + 8400) % 8400 - 4200;
    const p = project(cam, x, cloud.y, z);
    if (p && p.depth < 5200) list.push({ cloud, p });
  }
  list.sort((a, b) => b.p.depth - a.p.depth);
  for (const { cloud, p } of list) {
    const w = cloud.size * p.scale;
    if (w < 6) continue;
    const fog = fogFactor(p.depth);
    ctx.globalAlpha = clamp(1 - fog * 0.75, 0.12, 1);
    for (let i = 0; i < cloud.puffs; i++) {
      const fx = hash2(cloud.seed, i * 3 + 1) - 0.5;
      const fy = hash2(cloud.seed, i * 5 + 2) - 0.5;
      const pr = w * (0.34 + hash2(cloud.seed, i * 7 + 3) * 0.3);
      const px = p.x + fx * w * 1.25;
      const py = p.y + fy * w * 0.3;
      const grad = ctx.createRadialGradient(px, py - pr * 0.35, pr * 0.1, px, py, pr);
      grad.addColorStop(0, palette.cloud);
      grad.addColorStop(0.72, palette.cloudShade);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawTrees(ctx, cam, trees, palette) {
  const near = [];
  for (const tree of trees) {
    const dx = tree.x - cam.pos.x, dz = tree.z - cam.pos.z;
    const dist2 = dx * dx + dz * dz;
    if (dist2 > 780 * 780) continue;
    const base = project(cam, tree.x, tree.h, tree.z);
    if (base) near.push({ tree, base });
  }
  near.sort((a, b) => b.base.depth - a.base.depth);
  for (const { tree, base } of near) {
    const hPx = tree.size * base.scale;
    if (hPx < 2.5) continue;
    const wPx = hPx * 0.42;
    const tone = mixHex(palette.forest, '#173d24', tree.tone * 0.6);
    ctx.fillStyle = 'rgba(60,42,28,0.9)';
    ctx.fillRect(base.x - wPx * 0.07, base.y - hPx * 0.22, wPx * 0.14, hPx * 0.22);
    for (let layer = 0; layer < 3; layer++) {
      const ly = base.y - hPx * (0.16 + layer * 0.27);
      const lw = wPx * (1 - layer * 0.24);
      ctx.beginPath();
      ctx.moveTo(base.x - lw / 2, ly);
      ctx.lineTo(base.x + lw / 2, ly);
      ctx.lineTo(base.x, ly - hPx * 0.42);
      ctx.closePath();
      ctx.fillStyle = shade(tone, 0.82 + layer * 0.16);
      ctx.fill();
    }
  }
}

function drawBox(ctx, cam, x, y, z, w, d, tall, rot, wall, roof) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const corner = (lx, lz, ly) => project(cam,
    x + lx * c - lz * s, y + ly, z + lx * s + lz * c);
  const b = [corner(-w / 2, -d / 2, 0), corner(w / 2, -d / 2, 0),
    corner(w / 2, d / 2, 0), corner(-w / 2, d / 2, 0)];
  const t = [corner(-w / 2, -d / 2, tall), corner(w / 2, -d / 2, tall),
    corner(w / 2, d / 2, tall), corner(-w / 2, d / 2, tall)];
  if ([...b, ...t].some((p) => !p)) return;
  const face = (pts, fill) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  face([b[0], b[1], t[1], t[0]], shade(wall, 0.86));
  face([b[1], b[2], t[2], t[1]], shade(wall, 0.72));
  face([b[3], b[0], t[0], t[3]], shade(wall, 0.95));
  // Pitched roof: two slabs meeting at a ridge.
  const ridgeA = corner(0, -d / 2 - 1, tall + tall * 0.55);
  const ridgeB = corner(0, d / 2 + 1, tall + tall * 0.55);
  if (ridgeA && ridgeB) {
    face([t[0], t[3], ridgeB, ridgeA], shade(roof, 1.02));
    face([t[1], t[2], ridgeB, ridgeA], shade(roof, 0.78));
  }
}

export function drawVillage(ctx, cam, villageData, palette, time) {
  const items = [];
  for (const house of villageData.houses) {
    const p = project(cam, house.x, house.h, house.z);
    if (p && p.depth < 2600) items.push({ kind: 'house', house, p });
  }
  for (const boat of villageData.boats) {
    const p = project(cam, boat.x, 0, boat.z);
    if (p && p.depth < 2600) items.push({ kind: 'boat', boat, p });
  }
  const lh = villageData.lighthouse;
  const lp = project(cam, lh.x, lh.h, lh.z);
  if (lp && lp.depth < 4200) items.push({ kind: 'lighthouse', lh, p: lp });
  items.sort((a, b) => b.p.depth - a.p.depth);

  for (const item of items) {
    if (item.kind === 'house') {
      const h = item.house;
      drawBox(ctx, cam, h.x, h.h - 0.5, h.z, h.w, h.d, h.tall, h.rot, h.wall, h.roof);
      // Lit windows after dark.
      if (palette.stars > 0.3 && item.p.depth < 900) {
        ctx.fillStyle = 'rgba(255,205,110,0.95)';
        const s = clamp(item.p.scale * 1.5, 1, 4);
        ctx.fillRect(item.p.x - s * 2, item.p.y - s * 3, s, s * 1.3);
        ctx.fillRect(item.p.x + s, item.p.y - s * 2.2, s, s * 1.3);
      }
    } else if (item.kind === 'boat') {
      const boat = item.boat;
      const bob = Math.sin(time * 1.3 + boat.x * 0.01) * 0.35;
      const c = Math.cos(boat.rot), s = Math.sin(boat.rot);
      const pt = (lx, lz, ly) => project(cam, boat.x + lx * c - lz * s, ly + bob, boat.z + lx * s + lz * c);
      const hull = [pt(-2.4, -8, 0.4), pt(2.4, -8, 0.4), pt(1.6, 6, 1.1), pt(0, 9.5, 1.6), pt(-1.6, 6, 1.1)];
      if (hull.some((p) => !p)) continue;
      ctx.beginPath();
      hull.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = boat.hull;
      ctx.fill();
      const mastBase = pt(0, 0, 1), mastTop = pt(0, 0, 11);
      const sailTip = pt(0, -6.5, 1.4);
      if (mastBase && mastTop && sailTip) {
        ctx.beginPath();
        ctx.moveTo(mastBase.x, mastBase.y);
        ctx.lineTo(mastTop.x, mastTop.y);
        ctx.lineTo(sailTip.x, sailTip.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(250,246,235,0.95)';
        ctx.fill();
      }
    } else {
      const { lh: tower } = item;
      const base = project(cam, tower.x, tower.h, tower.z);
      const top = project(cam, tower.x, tower.h + 34, tower.z);
      if (!base || !top) continue;
      const wPx = clamp(base.scale * 5.5, 2, 46);
      for (let band = 0; band < 5; band++) {
        const y0 = lerp(base.y, top.y, band / 5);
        const y1 = lerp(base.y, top.y, (band + 1) / 5);
        const w0 = lerp(wPx, wPx * 0.62, band / 5);
        const w1 = lerp(wPx, wPx * 0.62, (band + 1) / 5);
        ctx.beginPath();
        ctx.moveTo(base.x - w0 / 2, y0); ctx.lineTo(base.x + w0 / 2, y0);
        ctx.lineTo(base.x + w1 / 2, y1); ctx.lineTo(base.x - w1 / 2, y1);
        ctx.closePath();
        ctx.fillStyle = band % 2 ? '#f2ede2' : '#c8452f';
        ctx.fill();
      }
      ctx.fillStyle = '#2c3038';
      ctx.fillRect(top.x - wPx * 0.34, top.y - wPx * 0.42, wPx * 0.68, wPx * 0.42);
      // Rotating beam, strongest at dusk.
      const beamA = time * 0.55;
      const beamEnd = project(cam,
        tower.x + Math.sin(beamA) * 620, tower.h + 30, tower.z + Math.cos(beamA) * 620);
      if (beamEnd && palette.stars > 0.15) {
        const grad = ctx.createLinearGradient(top.x, top.y, beamEnd.x, beamEnd.y);
        grad.addColorStop(0, `rgba(255,240,190,${0.5 * palette.stars})`);
        grad.addColorStop(1, 'rgba(255,240,190,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = clamp(wPx * 0.5, 2, 20);
        ctx.beginPath(); ctx.moveTo(top.x, top.y - wPx * 0.2); ctx.lineTo(beamEnd.x, beamEnd.y); ctx.stroke();
      }
      ctx.fillStyle = palette.lamp;
      ctx.beginPath();
      ctx.arc(top.x, top.y - wPx * 0.2, clamp(wPx * 0.22, 1.5, 9), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawParticles(ctx, cam, state) {
  for (const pt of state.particles) {
    const p = project(cam, pt.x, pt.y, pt.z);
    if (!p) continue;
    const fade = 1 - pt.age / pt.life;
    ctx.globalAlpha = clamp(fade, 0, 1);
    ctx.fillStyle = pt.colour;
    const s = clamp(pt.size * p.scale, 1, 9);
    ctx.beginPath();
    ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Soft shadow blob where the kite's sun-shadow lands — the pilot's best
// height cue over water.
export function drawPlaneShadow(ctx, cam, arch, plane, palette) {
  const ground = Math.max(0, heightAt(arch, plane.x + 14, plane.z + 9));
  const p = project(cam, plane.x + 14, ground + 0.4, plane.z + 9);
  if (!p) return;
  const heightAbove = plane.y - ground;
  const r = clamp((13 + heightAbove * 0.05) * p.scale, 4, 130);
  ctx.globalAlpha = clamp(0.34 - heightAbove / 1400, 0.05, 0.34) * palette.ambient;
  ctx.fillStyle = '#0c1c26';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}
