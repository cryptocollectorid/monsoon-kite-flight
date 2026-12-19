// Heads-up display and screen cards. The HUD is drawn in both cameras:
// compass tape, speed and altitude tapes, throttle/fuel/hull bars, score,
// combo, objective arrow and a radar minimap. Cards (start, pause, result)
// sit over the live scene, never over a blank screen.

import {
  clamp, lerp, msToKnots, mToFeet, msToFpm, headingDeg, compassPoint, gradeFor,
} from './config.js';
import { objective } from './flight.js';
import { project } from './render.js';
import { CONTROL_HELP } from './input.js';

const INK = 'rgba(10,22,28,0.62)';
const PAPER = '#f4efe2';
const GOLD = '#ffd76a';
const MINT = '#8ef0c8';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function fmtTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function drawHud(ctx, cam, state, time, cameraMode = 'chase') {
  const w = cam.w, h = cam.h;
  const p = state.plane;
  const knots = msToKnots(p.speed);
  const feet = mToFeet(Math.max(0, p.y));
  const hdg = headingDeg(p.heading);
  ctx.textBaseline = 'alphabetic';

  drawCompassTape(ctx, w, h, hdg);
  if (cameraMode === 'cockpit') {
    // The panel already carries speed/altitude/heading; the HUD keeps the
    // compass, score and objective so the windshield stays clear.
    drawScoreCard(ctx, w, h, state);
    drawObjective(ctx, cam, state, time);
    drawPopups(ctx, cam, state);
    drawCentreMessages(ctx, w, h, state, time);
    return;
  }
  drawTape(ctx, w * 0.018, h * 0.30, w * 0.085, h * 0.34, {
    label: 'SPD KT', value: knots, step: 20, span: 90,
    format: (v) => String(Math.round(v)),
    danger: (v) => v < 47,
  });
  drawTape(ctx, w * 0.897, h * 0.30, w * 0.085, h * 0.34, {
    label: 'ALT FT', value: feet, step: 200, span: 900,
    format: (v) => String(Math.round(v)),
    danger: () => false,
  });
  // Vertical speed under the altitude tape.
  const fpm = Math.round(msToFpm(p.vy));
  panel(ctx, w * 0.897, h * 0.655, w * 0.085, h * 0.075, 8);
  ctx.fillStyle = '#9fd8c9';
  ctx.font = `600 ${Math.max(9, h * 0.024)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('VERT FPM', w * 0.9395, h * 0.682);
  ctx.fillStyle = fpm < -700 ? '#ff8a70' : PAPER;
  ctx.font = `700 ${Math.max(12, h * 0.034)}px ui-monospace, monospace`;
  ctx.fillText(`${fpm > 0 ? '+' : ''}${fpm}`, w * 0.9395, h * 0.718);

  drawScoreCard(ctx, w, h, state);
  drawBars(ctx, w, h, state);
  drawRadar(ctx, w, h, state);
  drawObjective(ctx, cam, state, time);
  drawPopups(ctx, cam, state);

  drawCentreMessages(ctx, w, h, state, time);
}

function drawCentreMessages(ctx, w, h, state, time) {
  const p = state.plane;
  if (state.messageTimer > 0 && state.message) {
    ctx.font = `700 ${Math.max(15, h * 0.042)}px system-ui, sans-serif`;
    const tw = ctx.measureText(state.message).width;
    panel(ctx, w / 2 - tw / 2 - 18, h * 0.145, tw + 36, h * 0.075, 12);
    ctx.fillStyle = PAPER;
    ctx.textAlign = 'center';
    ctx.fillText(state.message, w / 2, h * 0.145 + h * 0.052);
  }
  if (p.stalled && Math.sin(time * 10) > -0.3) {
    ctx.font = `800 ${Math.max(20, h * 0.062)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5040';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 8;
    ctx.fillText('⚠ STALL — NOSE DOWN, ADD POWER', w / 2, h * 0.30);
    ctx.shadowBlur = 0;
  }
  if (p.boost) {
    ctx.fillStyle = MINT;
    ctx.font = `700 ${Math.max(11, h * 0.03)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('BOOST', w / 2, h * 0.255);
  }
  // Flight-path marker.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.46, 9, 0, Math.PI * 2);
  ctx.moveTo(w / 2 - 20, h * 0.46); ctx.lineTo(w / 2 - 11, h * 0.46);
  ctx.moveTo(w / 2 + 11, h * 0.46); ctx.lineTo(w / 2 + 20, h * 0.46);
  ctx.stroke();
}

function drawCompassTape(ctx, w, h, hdg) {
  const tw = w * 0.34, th = h * 0.085;
  const x = w / 2 - tw / 2, y = h * 0.018;
  panel(ctx, x, y, tw, th, 10);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, tw, th, 10);
  ctx.clip();
  const pxPerDeg = tw / 110;
  ctx.textAlign = 'center';
  for (let d = -70; d <= 70; d += 5) {
    let deg = Math.round((hdg + d) / 5) * 5;
    const offset = ((deg - hdg + 540) % 360) - 180;
    deg = ((deg % 360) + 360) % 360;
    const px = w / 2 + offset * pxPerDeg;
    if (px < x + 4 || px > x + tw - 4) continue;
    const major = deg % 30 === 0;
    ctx.strokeStyle = 'rgba(244,239,226,0.85)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(px, y + th - (major ? th * 0.34 : th * 0.2));
    ctx.lineTo(px, y + th - 3);
    ctx.stroke();
    if (major) {
      const label = deg % 90 === 0 ? compassPoint(deg) : String(deg / 10).padStart(2, '0');
      ctx.fillStyle = deg === 0 ? '#ff8a70' : PAPER;
      ctx.font = `700 ${Math.max(10, h * 0.032)}px system-ui, sans-serif`;
      ctx.fillText(label, px, y + th * 0.44);
    }
  }
  ctx.restore();
  // Heading bug + digital readout.
  ctx.beginPath();
  ctx.moveTo(w / 2, y + th + 2);
  ctx.lineTo(w / 2 - 7, y + th + 12);
  ctx.lineTo(w / 2 + 7, y + th + 12);
  ctx.closePath();
  ctx.fillStyle = GOLD;
  ctx.fill();
  panel(ctx, w / 2 - w * 0.045, y + th + 13, w * 0.09, h * 0.062, 8);
  ctx.fillStyle = PAPER;
  ctx.font = `700 ${Math.max(13, h * 0.04)}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}° ${compassPoint(hdg)}`, w / 2, y + th + 13 + h * 0.045);
}

function drawTape(ctx, x, y, w, h, { label, value, step, span, format, danger }) {
  panel(ctx, x, y, w, h, 10);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.clip();
  const pxPerUnit = h / span;
  const first = Math.floor((value - span / 2) / step) * step;
  ctx.textAlign = 'center';
  for (let v = first; v <= value + span / 2 + step; v += step) {
    if (v < 0) continue;
    const py = y + h / 2 - (v - value) * pxPerUnit;
    if (py < y + h * 0.17 || py > y + h * 0.94) continue;
    ctx.strokeStyle = danger(v) ? 'rgba(255,90,70,0.9)' : 'rgba(244,239,226,0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.68, py);
    ctx.lineTo(x + w - 5, py);
    ctx.stroke();
    ctx.fillStyle = danger(v) ? '#ff8a70' : 'rgba(244,239,226,0.85)';
    ctx.font = `600 ${Math.max(9, h * 0.052)}px ui-monospace, monospace`;
    ctx.fillText(format(v), x + w * 0.36, py + h * 0.02);
  }
  ctx.restore();
  // Current value box at tape centre.
  ctx.beginPath();
  ctx.roundRect(x + 3, y + h / 2 - h * 0.085, w - 6, h * 0.17, 7);
  ctx.fillStyle = danger(value) ? 'rgba(120,26,16,0.88)' : 'rgba(8,30,34,0.9)';
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = PAPER;
  ctx.font = `800 ${Math.max(15, h * 0.105)}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.fillText(format(value), x + w / 2, y + h / 2 + h * 0.04);
  ctx.fillStyle = '#9fd8c9';
  ctx.font = `700 ${Math.max(9, h * 0.055)}px system-ui, sans-serif`;
  ctx.fillText(label, x + w / 2, y + h * 0.09);
}

function drawScoreCard(ctx, w, h, state) {
  const x = w * 0.018, y = h * 0.018;
  panel(ctx, x, y, w * 0.205, h * 0.185, 12);
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = `800 ${Math.max(13, h * 0.04)}px system-ui, sans-serif`;
  ctx.fillText(state.mission.name.toUpperCase(), x + 14, y + h * 0.052);
  ctx.fillStyle = PAPER;
  ctx.font = `800 ${Math.max(18, h * 0.058)}px ui-monospace, monospace`;
  ctx.fillText(String(state.score).padStart(6, '0'), x + 14, y + h * 0.112);
  ctx.font = `600 ${Math.max(11, h * 0.032)}px system-ui, sans-serif`;
  ctx.fillStyle = '#cfe4da';
  const ringsDone = state.rings.filter((r) => r.passed).length;
  ctx.fillText(`Rings ${ringsDone}/${state.rings.length}   Time ${fmtTime(state.time)}`, x + 14, y + h * 0.152);
  if (state.combo > 1) {
    const frac = clamp(state.comboTimer / 14, 0, 1);
    ctx.fillStyle = GOLD;
    ctx.font = `800 ${Math.max(13, h * 0.042)}px system-ui, sans-serif`;
    ctx.fillText(`COMBO x${state.combo}`, x + w * 0.135, y + h * 0.112);
    ctx.fillStyle = 'rgba(255,215,106,0.3)';
    ctx.fillRect(x + w * 0.135, y + h * 0.125, w * 0.058, 4);
    ctx.fillStyle = GOLD;
    ctx.fillRect(x + w * 0.135, y + h * 0.125, w * 0.058 * frac, 4);
  }
}

function drawBars(ctx, w, h, state) {
  const x = w * 0.018, y = h * 0.80;
  const bw = w * 0.17;
  panel(ctx, x, y, bw + 24, h * 0.175, 12);
  const bar = (label, frac, colour, row) => {
    const by = y + h * 0.028 + row * h * 0.05;
    ctx.fillStyle = '#cfe4da';
    ctx.font = `700 ${Math.max(9, h * 0.026)}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 12, by + h * 0.026);
    ctx.beginPath();
    ctx.roundRect(x + 12, by + h * 0.032, bw, h * 0.02, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x + 12, by + h * 0.032, bw * clamp(frac, 0, 1), h * 0.02, 4);
    ctx.fillStyle = colour;
    ctx.fill();
  };
  bar('THROTTLE', state.plane.throttle, GOLD, 0);
  bar('FUEL', state.fuel / 100, state.fuel < 18 ? '#ff8a70' : MINT, 1);
  bar('HULL', state.hull / 100, state.hull < 40 ? '#ff8a70' : '#7fc8e8', 2);
}

function drawRadar(ctx, w, h, state) {
  const r = Math.min(w, h) * 0.115;
  const cx = w - r - w * 0.022;
  const cy = h - r - h * 0.03;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8,26,30,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(143,240,200,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(143,240,200,0.18)';
  for (const f of [0.4, 0.72]) {
    ctx.beginPath(); ctx.arc(cx, cy, r * f, 0, Math.PI * 2); ctx.stroke();
  }
  const range = 3200;
  const plot = (wx, wz) => {
    // North-up radar: x east, z north on the dial.
    const dx = (wx - state.plane.x) / range;
    const dz = (wz - state.plane.z) / range;
    const d = Math.hypot(dx, dz);
    const cl = d > 0.94 ? 0.94 / d : 1;
    return { x: cx + dx * cl * r, y: cy - dz * cl * r, clipped: d > 0.94 };
  };
  ctx.fillStyle = '#9fd8c9';
  ctx.font = `700 ${Math.max(9, r * 0.22)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - r + Math.max(11, r * 0.26));
  // Runway.
  const rw = plot(0, 0);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(rw.x, rw.y - r * 0.09);
  ctx.lineTo(rw.x, rw.y + r * 0.09);
  ctx.stroke();
  // Rings: gold next, dim upcoming, green done.
  state.rings.forEach((ring, i) => {
    const pt = plot(ring.x, ring.z);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, i === state.nextRing ? r * 0.075 : r * 0.05, 0, Math.PI * 2);
    ctx.fillStyle = ring.passed ? '#38c96a' : i === state.nextRing ? GOLD : 'rgba(255,215,106,0.45)';
    ctx.fill();
    if (i === state.nextRing) {
      ctx.strokeStyle = 'rgba(255,215,106,0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, r * 0.13, 0, Math.PI * 2); ctx.stroke();
    }
  });
  // Own ship: a kite arrow pointing along heading.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(state.plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.16);
  ctx.lineTo(r * 0.1, r * 0.12);
  ctx.lineTo(0, r * 0.05);
  ctx.lineTo(-r * 0.1, r * 0.12);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
}

function drawObjective(ctx, cam, state, time) {
  const target = objective(state);
  const p = state.plane;
  const dist = Math.hypot(target.x - p.x, target.y - p.y, target.z - p.z);
  const proj = project(cam, target.x, target.y, target.z);
  const w = cam.w, h = cam.h;
  const label = `${target.label} · ${dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`}`;
  if (proj && proj.x > 30 && proj.x < w - 30 && proj.y > 30 && proj.y < h - 30) {
    // Diamond marker on the target itself.
    const s = 13 + Math.sin(time * 4) * 2.5;
    ctx.save();
    ctx.translate(proj.x, proj.y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2.4;
    ctx.strokeRect(-s / 1.4, -s / 1.4, s * 1.42, s * 1.42);
    ctx.restore();
    ctx.font = `700 ${Math.max(11, h * 0.03)}px system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    // Near the panel the label flips above the diamond instead of over it.
    const labelY = proj.y > h * 0.46 ? proj.y - s - 26 - h * 0.055 : proj.y + s + 26;
    panel(ctx, proj.x - tw / 2 - 10, labelY, tw + 20, h * 0.055, 8);
    ctx.fillStyle = PAPER;
    ctx.textAlign = 'center';
    ctx.fillText(label, proj.x, labelY + h * 0.038);
  } else {
    // Edge arrow pointing the way to turn.
    const bearing = Math.atan2(target.x - p.x, target.z - p.z);
    let rel = bearing - p.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const ax = w / 2 + Math.sin(rel) * w * 0.34;
    const ay = h * 0.42 - Math.cos(rel) * h * 0.2;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rel);
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(13, 12); ctx.lineTo(0, 5); ctx.lineTo(-13, 12);
    ctx.closePath();
    ctx.fillStyle = GOLD;
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 6;
    ctx.fill();
    ctx.restore();
    ctx.font = `700 ${Math.max(11, h * 0.03)}px system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    panel(ctx, ax - tw / 2 - 10, ay + 20, tw + 20, h * 0.055, 8);
    ctx.fillStyle = PAPER;
    ctx.textAlign = 'center';
    ctx.fillText(label, ax, ay + 20 + h * 0.038);
  }
}

function drawPopups(ctx, cam, state) {
  for (const pop of state.popups) {
    const p = project(cam, pop.x, pop.y + pop.age * 14, pop.z);
    if (!p) continue;
    ctx.globalAlpha = clamp(1.3 - pop.age, 0, 1);
    ctx.font = `800 ${clamp(p.scale * 9, 15, 40)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = GOLD;
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 6;
    ctx.fillText(pop.text, p.x, p.y);
    ctx.shadowBlur = 0;
  }
  ctx.globalAlpha = 1;
}

// ---- cards ----------------------------------------------------------------
export function drawStartCard(ctx, cam, state, selectedMission) {
  const w = cam.w, h = cam.h;
  ctx.fillStyle = 'rgba(8,18,26,0.38)';
  ctx.fillRect(0, 0, w, h);
  const cw = Math.min(w * 0.62, 760), ch = h * 0.86;
  const x = w / 2 - cw / 2, y = h * 0.07;
  panel(ctx, x, y, cw, ch, 18);
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = `800 ${Math.max(26, h * 0.085)}px Georgia, serif`;
  ctx.fillText('MONSOON KITE', w / 2, y + h * 0.115);
  ctx.fillStyle = PAPER;
  ctx.font = `italic 600 ${Math.max(13, h * 0.04)}px Georgia, serif`;
  ctx.fillText('— Spice Route Flight —', w / 2, y + h * 0.165);
  ctx.font = `500 ${Math.max(12, h * 0.034)}px system-ui, sans-serif`;
  ctx.fillStyle = '#cfe4da';
  wrapText(ctx,
    'Fly the mail kite over the archipelago: thread every gold ring, mind the fuel, and grease the landing on runway 36.',
    w / 2, y + h * 0.215, cw * 0.86, h * 0.045);

  // Sortie picker.
  const missions = ['1  Spice Run — 6 rings, noon', '2  Monsoon Ridge — 8 rings, sunset gusts', '3  Night Mail — 10 rings, dusk'];
  missions.forEach((label, i) => {
    const by = y + h * 0.315 + i * h * 0.082;
    ctx.beginPath();
    ctx.roundRect(w / 2 - cw * 0.36, by, cw * 0.72, h * 0.068, 10);
    ctx.fillStyle = i === selectedMission ? 'rgba(255,181,46,0.9)' : 'rgba(255,255,255,0.1)';
    ctx.fill();
    ctx.fillStyle = i === selectedMission ? '#2a1c04' : PAPER;
    ctx.font = `700 ${Math.max(12, h * 0.036)}px system-ui, sans-serif`;
    ctx.fillText(label, w / 2, by + h * 0.046);
  });
  ctx.fillStyle = '#cfe4da';
  ctx.font = `italic 500 ${Math.max(11, h * 0.03)}px system-ui, sans-serif`;
  ctx.fillText(state.mission.brief, w / 2, y + h * 0.585);

  // Controls, two columns.
  ctx.textAlign = 'left';
  const colW = cw * 0.44;
  CONTROL_HELP.forEach(([key, what], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const cx = w / 2 - cw * 0.45 + col * colW;
    const cy = y + h * 0.635 + row * h * 0.042;
    ctx.fillStyle = GOLD;
    ctx.font = `700 ${Math.max(10, h * 0.028)}px system-ui, sans-serif`;
    ctx.fillText(key, cx, cy);
    ctx.fillStyle = '#cfe4da';
    ctx.font = `500 ${Math.max(10, h * 0.028)}px system-ui, sans-serif`;
    ctx.fillText(what, cx + cw * 0.19, cy);
  });

  const pulse = 0.75 + Math.sin(performance.now() / 380) * 0.25;
  ctx.globalAlpha = pulse;
  ctx.textAlign = 'center';
  ctx.fillStyle = MINT;
  ctx.font = `800 ${Math.max(15, h * 0.046)}px system-ui, sans-serif`;
  ctx.fillText('Press ENTER or click to take off', w / 2, y + ch - h * 0.035);
  ctx.globalAlpha = 1;
}

export function drawPauseCard(ctx, cam) {
  const w = cam.w, h = cam.h;
  ctx.fillStyle = 'rgba(8,18,26,0.45)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - w * 0.19, h * 0.32, w * 0.38, h * 0.36, 16);
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = `800 ${Math.max(24, h * 0.08)}px Georgia, serif`;
  ctx.fillText('PAUSED', w / 2, h * 0.45);
  ctx.fillStyle = PAPER;
  ctx.font = `500 ${Math.max(13, h * 0.038)}px system-ui, sans-serif`;
  ctx.fillText('P — resume      R — restart sortie', w / 2, h * 0.545);
  ctx.fillText('C — camera      M — mute', w / 2, h * 0.61);
}

export function drawResultCard(ctx, cam, state) {
  const w = cam.w, h = cam.h;
  const result = state.result;
  ctx.fillStyle = 'rgba(8,18,26,0.42)';
  ctx.fillRect(0, 0, w, h);
  const cw = Math.min(w * 0.52, 620), ch = h * 0.8;
  const x = w / 2 - cw / 2, y = h * 0.1;
  panel(ctx, x, y, cw, ch, 18);
  ctx.textAlign = 'center';
  const landed = result.kind === 'landed';
  ctx.fillStyle = landed ? MINT : '#ff8a70';
  ctx.font = `800 ${Math.max(24, h * 0.08)}px Georgia, serif`;
  ctx.fillText(landed ? 'MAIL DELIVERED' : 'KITE DOWN', w / 2, y + h * 0.11);
  ctx.fillStyle = PAPER;
  ctx.font = `italic 500 ${Math.max(13, h * 0.038)}px Georgia, serif`;
  wrapText(ctx, result.headline, w / 2, y + h * 0.165, cw * 0.85, h * 0.05);

  const ringsDone = state.rings.filter((r) => r.passed).length;
  const rows = [
    ['Rings threaded', `${ringsDone} / ${state.rings.length}`],
    ['Best combo', `x${Math.max(1, state.bestCombo)}`],
    ['Flight time', fmtTime(state.time)],
  ];
  if (landed) {
    rows.push(['Landing', `+${result.landingPoints}`]);
    rows.push(['Time bonus', `+${result.timeBonus}`]);
    rows.push(['Fuel + hull bonus', `+${result.fuelBonus + result.hullBonus}`]);
  }
  rows.forEach(([label, value], i) => {
    const ry = y + h * 0.27 + i * h * 0.062;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cfe4da';
    ctx.font = `500 ${Math.max(13, h * 0.04)}px system-ui, sans-serif`;
    ctx.fillText(label, x + cw * 0.16, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = PAPER;
    ctx.font = `700 ${Math.max(13, h * 0.04)}px ui-monospace, monospace`;
    ctx.fillText(value, x + cw * 0.84, ry);
  });

  const grade = gradeFor(state.score);
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = `800 ${Math.max(20, h * 0.062)}px ui-monospace, monospace`;
  ctx.fillText(`SCORE ${state.score}`, w / 2, y + ch - h * 0.17);
  if (landed) {
    ctx.font = `800 ${Math.max(30, h * 0.1)}px Georgia, serif`;
    ctx.fillText(grade.grade, w / 2 - cw * 0.3, y + ch - h * 0.045);
    ctx.font = `italic 600 ${Math.max(13, h * 0.04)}px Georgia, serif`;
    ctx.fillStyle = PAPER;
    ctx.textAlign = 'left';
    ctx.fillText(grade.title, w / 2 - cw * 0.3 + h * 0.07, y + ch - h * 0.055);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = MINT;
  ctx.font = `700 ${Math.max(13, h * 0.04)}px system-ui, sans-serif`;
  ctx.fillText('ENTER — fly again      1/2/3 — change sortie', w / 2, y + ch - h * 0.008 + h * 0.0 - 2);
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, cx, ly);
      line = word;
      ly += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, cx, ly);
  return ly;
}

export { lerp };
