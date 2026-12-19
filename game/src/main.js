// Monsoon Kite — Spice Route Flight. Boot, game loop and screen flow.
// The simulation lives in flight.js, the world in terrain.js, drawing in
// render.js / aircraft.js / hud.js. This file wires them to the canvas,
// the keyboard and mouse, and the deterministic screenshot poses.

import { PALETTES, MISSIONS, clamp } from './config.js';
import { buildArchipelago, scatterTrees, scatterClouds, village } from './terrain.js';
import { newSortie, stepFlight, maybeFinishRollout } from './flight.js';
import {
  makeCamera, placeCamera, drawSky, drawWorld, drawRunway, drawRings,
  drawClouds, drawTrees, drawVillage, drawParticles, drawPlaneShadow,
} from './render.js';
import { drawChasePlane, drawCockpit } from './aircraft.js';
import { drawHud, drawStartCard, drawPauseCard, drawResultCard } from './hud.js';
import { Input } from './input.js';
import { FlightAudio } from './audio.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1) || 1;
const shotName = params.get('shot');

const arch = buildArchipelago(seed);
const trees = scatterTrees(arch);
const clouds = scatterClouds(seed);
const villageData = village(arch);
const input = new Input(canvas);
const audio = new FlightAudio();

let missionIndex = 0;
let state = newSortie(missionIndex, seed);
let cameraMode = 'chase';
let screen = 'start';            // start | flying | paused | result
let attractAngle = 0.6;
let lastTimestamp = 0;
let visualTime = 0;

const cam = makeCamera(1280, 480);
function resize() {
  const dpr = shotName ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  cam.w = canvas.width;
  cam.h = canvas.height;
  cam.cx = cam.w / 2;
  cam.cy = cam.h / 2;
  cam.focal = (cam.h / 2) / Math.tan(0.5);
}
window.addEventListener('resize', resize);
resize();

function announce(text) {
  if (statusLine) statusLine.textContent = text;
}

function startSortie(index) {
  missionIndex = index;
  state = newSortie(missionIndex, seed);
  state.phase = 'flying';
  screen = 'flying';
  cameraMode = 'chase';
  announce(`${MISSIONS[index].name}. Throttle up with Shift, pull back with S to climb.`);
}

function handleEvents(events) {
  for (const event of events) {
    const type = typeof event === 'string' ? event : event.type;
    if (type === 'ring') audio.ringChime(event.combo || 1);
    else if (type === 'stallBeep') audio.stallBeep();
    else if (type === 'touchdown') audio.touchdown(event.soft);
    else if (type === 'scrape') audio.touchdown(false);
    else if (type === 'crash') audio.crash();
    else if (type === 'landed') audio.fanfare();
    else if (type === 'liftoff') audio.click();
  }
}

function handlePresses() {
  for (const code of input.takePresses()) {
    if (input.anyGesture) audio.ensureStarted();
    if (code === 'KeyM') {
      audio.setMuted(!audio.muted);
      announce(audio.muted ? 'Sound muted.' : 'Sound on.');
      continue;
    }
    if (screen === 'start' || screen === 'result') {
      if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
        missionIndex = Number(code.slice(-1)) - 1;
        state = newSortie(missionIndex, seed);
        audio.click();
      } else if (code === 'Enter' || code === 'Space' || code === 'MouseDown') {
        startSortie(missionIndex);
        audio.click();
      }
      continue;
    }
    if (code === 'KeyC') {
      cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
      announce(cameraMode === 'cockpit' ? 'Cockpit camera.' : 'Chase camera.');
      audio.click();
    } else if (code === 'KeyP') {
      if (screen === 'flying') { screen = 'paused'; announce('Paused.'); }
      else if (screen === 'paused') { screen = 'flying'; announce('Resumed.'); }
    } else if (code === 'KeyR') {
      startSortie(missionIndex);
    }
  }
}

// Attract flight behind the start card: a lazy circuit over the home island.
function attractPlane(dt) {
  attractAngle += dt * 0.055;
  const p = state.plane;
  const radius = 980;
  p.x = Math.sin(attractAngle) * radius;
  p.z = Math.cos(attractAngle) * radius + 260;
  p.y = 185 + Math.sin(attractAngle * 2.3) * 26;
  p.heading = attractAngle + Math.PI / 2 + Math.PI;
  p.roll = -0.32;
  p.pitch = 0.03;
  p.speed = 57;
  p.throttle = 0.68;
  p.onGround = false;
}

function draw() {
  const palette = PALETTES[state.mission.palette];
  placeCamera(cam, state.plane, cameraMode);
  drawSky(ctx, cam, palette, state.plane, visualTime);
  drawWorld(ctx, cam, arch, palette, visualTime);
  drawRunway(ctx, cam, palette, visualTime, state.nextRing >= state.rings.length);
  drawVillage(ctx, cam, villageData, palette, visualTime);
  drawTrees(ctx, cam, trees, palette);
  drawRings(ctx, cam, state, visualTime);
  drawClouds(ctx, cam, clouds, palette, visualTime);
  drawPlaneShadow(ctx, cam, arch, state.plane, palette);
  drawParticles(ctx, cam, state);
  if (cameraMode === 'cockpit') {
    drawCockpit(ctx, cam, state, input.intent(), visualTime);
  } else if (state.phase !== 'crashed') {
    drawChasePlane(ctx, cam, state.plane, visualTime);
  }
  if (screen === 'flying' || screen === 'paused') drawHud(ctx, cam, state, visualTime, cameraMode);
  if (screen === 'start') drawStartCard(ctx, cam, state, missionIndex);
  if (screen === 'paused') drawPauseCard(ctx, cam);
  if (screen === 'result') drawResultCard(ctx, cam, state);
}

function frame(timestamp) {
  requestAnimationFrame(frame);
  const dt = clamp((timestamp - lastTimestamp) / 1000 || 0.016, 0, 0.05);
  lastTimestamp = timestamp;
  visualTime += dt;
  handlePresses();

  if (screen === 'start') {
    attractPlane(dt);
  } else if (screen === 'flying') {
    const intent = input.intent();
    const wheel = input.takeWheel();
    if (wheel !== 0) {
      state.plane.throttle = clamp(state.plane.throttle - wheel * 0.07, 0, 1);
    }
    const events = [];
    // Two physics substeps keep ring crossings honest at boost speed.
    stepFlight(state, arch, intent, dt / 2, events);
    if (state.phase === 'flying') stepFlight(state, arch, intent, dt / 2, events);
    maybeFinishRollout(state, events);
    handleEvents(events);
    if (state.phase === 'landed' || state.phase === 'crashed') {
      screen = 'result';
      announce(state.result.headline);
    }
  }
  const p = state.plane;
  audio.update({
    throttle: p.throttle,
    speed: p.speed,
    engineOn: screen === 'flying' && state.fuel > 0,
    stalled: p.stalled,
  });
  draw();
}

// ---- deterministic screenshot poses ---------------------------------------
// ?shot=<name>&seed=1 freezes a composed moment of real gameplay: the same
// renderer, the same HUD, a hand-placed aeroplane. Physics is parked so the
// frame is identical on every run.
function poseShot(name) {
  const place = (mission, plane, extra = {}) => {
    missionIndex = mission;
    state = newSortie(mission, seed);
    Object.assign(state.plane, plane);
    Object.assign(state, extra);
    state.phase = 'flying';
    screen = 'flying';
    visualTime = 12.34;
  };
  const ringAhead = (dist, dy = 12) => {
    const p = state.plane;
    const ring = state.rings[state.nextRing];
    ring.x = p.x + Math.sin(p.heading) * dist;
    ring.z = p.z + Math.cos(p.heading) * dist;
    ring.y = p.y + dy;
    ring.heading = p.heading;
    const next = state.rings[state.nextRing + 1];
    if (next) {
      next.x = ring.x + Math.sin(p.heading + 0.5) * 760;
      next.z = ring.z + Math.cos(p.heading + 0.5) * 760;
      next.y = ring.y + 55;
      next.heading = p.heading + 0.5;
    }
  };

  if (name === 'chase-day') {
    place(0,
      { x: -120, y: 168, z: 780, heading: -0.32, pitch: 0.05, roll: -0.16, speed: 58, throttle: 0.72, vy: 3.1, onGround: false },
      { score: 1840, combo: 3, comboTimer: 9, time: 64, fuel: 78, nextRing: 2 });
    state.rings[0].passed = state.rings[1].passed = true;
    ringAhead(330, 22);
    cameraMode = 'chase';
  } else if (name === 'cockpit-runway') {
    place(0,
      { x: 5, y: 42, z: -640, heading: 0.012, pitch: -0.05, roll: 0.03, speed: 43, throttle: 0.38, vy: -2.4, onGround: false },
      { score: 2960, combo: 0, time: 138, fuel: 61, nextRing: 6 });
    state.rings.forEach((r) => { r.passed = true; });
    cameraMode = 'cockpit';
  } else if (name === 'chase-sunset') {
    place(1,
      { x: 380, y: 312, z: -1220, heading: -0.88, pitch: 0.02, roll: 0.52, speed: 63, throttle: 0.8, vy: 1.2, onGround: false },
      { score: 3260, combo: 4, comboTimer: 11, time: 112, fuel: 66, nextRing: 4 });
    state.rings.forEach((r, i) => { r.passed = i < 4; });
    ringAhead(300, -16);
    cameraMode = 'chase';
  } else if (name === 'approach-dusk') {
    place(2,
      { x: -30, y: 90, z: -770, heading: 0.035, pitch: -0.04, roll: -0.05, speed: 45, throttle: 0.42, vy: -2.1, onGround: false },
      { score: 4410, combo: 0, time: 224, fuel: 38, nextRing: 10 });
    state.rings.forEach((r) => { r.passed = true; });
    cameraMode = 'chase';
  } else {
    return false;
  }
  draw();
  window.__shotReady = true;
  return true;
}

if (shotName && poseShot(shotName)) {
  // Frozen frame; redraw once after fonts settle for a crisp capture.
  requestAnimationFrame(() => draw());
} else {
  announce('Monsoon Kite. Press Enter to take off.');
  requestAnimationFrame(frame);
}
