// Flight model and sortie rules. Arcade-honest physics: throttle makes
// speed, speed makes lift, bank makes the turn, and the ground is
// unforgiving. The renderer only reads this state; it never writes it.

import { WORLD, PLANE, MISSIONS, clamp, lerp, wrapAngle, headingDeg } from './config.js';
import { makeRng } from './rng.js';
import { heightAt, onRunway } from './terrain.js';

export function newSortie(missionIndex, seed = 1) {
  const mission = MISSIONS[missionIndex];
  const rng = makeRng(seed * 2654435761 + missionIndex * 97 + 11);
  const rings = buildRingCourse(mission, rng);
  return {
    missionIndex,
    mission,
    phase: 'ready',          // ready | flying | paused | landed | crashed
    time: 0,
    plane: {
      x: WORLD.runway.x, y: WORLD.runway.elevation + 2.2, z: WORLD.runway.z - 300,
      heading: 0, pitch: 0, roll: 0,
      speed: 0, throttle: 0, vy: 0,
      onGround: true, stalled: false, boost: false,
    },
    rings,
    nextRing: 0,
    score: 0, combo: 0, comboTimer: 0, bestCombo: 0,
    fuel: mission.fuel, hull: 100,
    message: '', messageTimer: 0,
    popups: [],              // floating score text {x,y,z,text,age}
    particles: [],
    windPhase: rng.range(0, 100),
    result: null,            // filled on landing / crash
    stallBeepTimer: 0,
    scrapeTimer: 0,
  };
}

// Rings march away from the home island in a loose slalom, each one turned
// to face the pilot arriving from the previous ring.
function buildRingCourse(mission, rng) {
  const rings = [];
  let x = 0, z = 700;
  let heading = rng.range(-0.35, 0.35);
  for (let i = 0; i < mission.rings; i++) {
    const leg = rng.range(620, 980);
    heading += rng.range(-0.62, 0.62);
    // Steer the course back toward the archipelago if it wanders too far.
    const distHome = Math.hypot(x, z);
    if (distHome > mission.courseSpread) {
      const home = Math.atan2(-x, -z);
      heading = heading + wrapAngle(home - heading) * 0.75;
    }
    x += Math.sin(heading) * leg;
    z += Math.cos(heading) * leg;
    const y = rng.range(mission.ringAlt[0], mission.ringAlt[1]);
    rings.push({ x, y, z, heading, passed: false, id: i });
  }
  return rings;
}

export function objective(state) {
  if (state.nextRing < state.rings.length) {
    const r = state.rings[state.nextRing];
    return { kind: 'ring', x: r.x, y: r.y, z: r.z, label: `Ring ${state.nextRing + 1} of ${state.rings.length}` };
  }
  return {
    kind: 'runway', x: WORLD.runway.x, y: WORLD.runway.elevation + 6, z: WORLD.runway.z,
    label: 'Land on runway 36',
  };
}

function say(state, text, seconds = 2.6) {
  state.message = text;
  state.messageTimer = seconds;
}

function burst(state, x, y, z, colours, count = 42, speed = 16) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const up = Math.random() * 0.9;
    const sp = speed * (0.35 + Math.random() * 0.85);
    state.particles.push({
      x, y, z,
      vx: Math.cos(a) * sp, vy: up * sp, vz: Math.sin(a) * sp,
      age: 0, life: 0.9 + Math.random() * 0.9,
      colour: colours[i % colours.length],
      size: 1.4 + Math.random() * 2.4,
    });
  }
}

export function stepFlight(state, arch, intent, dt, events) {
  const p = state.plane;
  const mission = state.mission;
  state.time += dt;
  state.messageTimer = Math.max(0, state.messageTimer - dt);
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) state.combo = 0;
  }
  for (const pop of state.popups) pop.age += dt;
  state.popups = state.popups.filter((pop) => pop.age < 1.6);
  for (const pt of state.particles) {
    pt.age += dt;
    pt.vy -= 9.5 * dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
  }
  state.particles = state.particles.filter((pt) => pt.age < pt.life);

  // Throttle lever: nudge keys, wheel handled by caller, boost over-revs.
  p.throttle = clamp(p.throttle + intent.throttleNudge * dt * 0.55, 0, 1);
  const engineOn = state.fuel > 0;
  p.boost = intent.boost && engineOn && state.fuel > 1;
  const thrust = engineOn ? p.throttle + (p.boost ? 0.45 : 0) : 0;
  state.fuel = Math.max(0, state.fuel - dt * (0.05 + p.throttle * 0.22 + (p.boost ? 0.9 : 0)));
  if (state.fuel === 0 && !state.fuelWarned) {
    state.fuelWarned = true;
    say(state, 'Fuel exhausted — glide her home!', 4);
    events.push('fuelEmpty');
  }

  // Attitude: stick moves pitch/roll toward limits, both relax to trim.
  const authority = clamp(p.speed / 34, 0.3, 1);
  // Stick position commands an attitude; the kite settles onto it with a
  // little lag, faster when the airflow over the tail is strong.
  const pitchTarget = intent.pitch * 0.44 + 0.02;
  const rollTarget = intent.roll * 1.02;
  p.pitch += (pitchTarget - p.pitch) * clamp(dt * 2.3 * authority, 0, 1);
  p.roll += (rollTarget - p.roll) * clamp(dt * 2.9 * authority, 0, 1);
  p.pitch = clamp(p.pitch, PLANE.minPitch, PLANE.maxPitch);
  p.roll = clamp(p.roll, -PLANE.maxRoll, PLANE.maxRoll);

  // Stall: too slow with the nose up and the wing lets go.
  p.stalled = !p.onGround && p.speed < PLANE.stallSpeed && p.pitch > -0.05;
  if (p.stalled) {
    p.pitch -= dt * 0.55;
    state.stallBeepTimer -= dt;
    if (state.stallBeepTimer <= 0) {
      state.stallBeepTimer = 0.42;
      events.push('stallBeep');
    }
  }

  // Speed: thrust against drag and gravity along the flight path.
  const drag = 0.0034 * p.speed * p.speed + 0.35;
  const accel = thrust * 13.5 - drag - 9.81 * Math.sin(p.pitch) * 0.92;
  p.speed = clamp(p.speed + accel * dt, 0, PLANE.maxSpeed + (p.boost ? 14 : 0));

  // Banked turn: heading rate from roll and speed, like a real wing.
  if (!p.onGround) {
    const turn = Math.tan(p.roll) * 9.81 / Math.max(p.speed, 21);
    p.heading = wrapAngle(p.heading + turn * dt);
  } else if (p.speed > 4) {
    p.heading = wrapAngle(p.heading + intent.roll * dt * 0.22); // nose-wheel steering
  }

  // Wind: steady crosswind plus sinusoidal gusts on the harder sorties.
  const gust = Math.sin(state.time * 0.7 + state.windPhase) *
    Math.sin(state.time * 0.23 + state.windPhase * 2);
  const windX = mission.wind + gust * mission.gusts;
  const windZ = mission.wind * 0.35;

  const liftFactor = clamp(p.speed / PLANE.cruiseSpeed, 0, 1.25);
  const climb = p.onGround ? 0 : p.speed * Math.sin(p.pitch) * liftFactor - (p.stalled ? 7.5 : 0);
  p.vy = lerp(p.vy, climb, clamp(dt * 3.2, 0, 1));

  const prev = { x: p.x, y: p.y, z: p.z };
  p.x += (Math.sin(p.heading) * p.speed + (p.onGround ? 0 : windX)) * dt;
  p.z += (Math.cos(p.heading) * p.speed + (p.onGround ? 0 : windZ)) * dt;
  p.y += p.vy * dt;
  if (p.y > WORLD.ceiling) { p.y = WORLD.ceiling; p.vy = Math.min(p.vy, 0); }

  // Liftoff.
  const ground = heightAt(arch, p.x, p.z);
  const gearHeight = 2.2;
  if (p.onGround) {
    p.y = ground + gearHeight;
    p.pitch = lerp(p.pitch, 0, dt * 4);
    if (p.speed > 31 && intent.pitch > 0.15) {
      p.onGround = false;
      p.pitch = 0.16;
      say(state, 'Airborne — chase the gold rings!', 3);
      events.push('liftoff');
    } else if (p.speed > 40) {
      p.onGround = false; // ran out of strip and staggered into the air
      say(state, 'Off the end of the strip — climb!', 3);
      events.push('liftoff');
    }
  } else {
    checkRingPass(state, prev, events);
    if (p.y <= ground + gearHeight) {
      touchGround(state, arch, ground, events);
    }
  }
  return state;
}

function checkRingPass(state, prev, events) {
  const ring = state.rings[state.nextRing];
  if (!ring) return;
  const p = state.plane;
  // Signed distance to the ring plane before and after the step.
  const nx = Math.sin(ring.heading), nz = Math.cos(ring.heading);
  const dPrev = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const dNow = (p.x - ring.x) * nx + (p.z - ring.z) * nz;
  if (dPrev === 0 || Math.sign(dPrev) === Math.sign(dNow)) return;
  const t = Math.abs(dPrev) / (Math.abs(dPrev) + Math.abs(dNow));
  const cx = lerp(prev.x, p.x, t), cy = lerp(prev.y, p.y, t), cz = lerp(prev.z, p.z, t);
  const offCentre = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
  if (offCentre > PLANE.ringRadius) {
    say(state, 'Missed the ring — loop back through it!', 2.4);
    state.combo = 0;
    events.push('ringMiss');
    return;
  }
  ring.passed = true;
  state.nextRing++;
  state.combo = state.comboTimer > 0 ? state.combo + 1 : 1;
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  state.comboTimer = 14;
  const centreBonus = Math.round((1 - offCentre / PLANE.ringRadius) * 160);
  const points = (300 + centreBonus) * state.combo;
  state.score += points;
  state.popups.push({ x: ring.x, y: ring.y + 8, z: ring.z, text: `+${points}`, age: 0 });
  burst(state, ring.x, ring.y, ring.z, ['#ffd76a', '#fff3c4', '#ff9d5c', '#7fe0c3'], 46, 17);
  events.push({ type: 'ring', combo: state.combo });
  if (state.nextRing >= state.rings.length) {
    say(state, 'All rings threaded — bring her home to runway 36.', 4);
  } else {
    say(state, `Ring ${state.nextRing} of ${state.rings.length} — combo x${state.combo}`, 2.2);
  }
}

function touchGround(state, arch, ground, events) {
  const p = state.plane;
  const overSea = ground < 1.2;
  const onStrip = onRunway(p.x, p.z, 4) && Math.abs(ground - WORLD.runway.elevation) < 3;
  const headingError = Math.abs(wrapAngle(p.heading - WORLD.runway.heading));
  const descent = -p.vy;
  const allRings = state.nextRing >= state.rings.length;

  if (overSea) return crash(state, 'Ditched in the sea. The kite floats, the mail does not.', events);
  if (descent > 7.5 || Math.abs(p.roll) > 0.62) {
    return crash(state, descent > 7.5
      ? 'Slammed into the ground — flare before touchdown.'
      : 'Caught a wingtip and cartwheeled.', events);
  }
  if (!onStrip) {
    if (p.speed > 46) return crash(state, 'Touched down far too fast on rough ground.', events);
    // Rough-field landing: survivable, costly, and you can take off again.
    state.hull -= 18;
    p.onGround = true;
    p.y = ground + 2.2;
    p.vy = 0;
    say(state, 'Rough field landing — hull scraped. Throttle up to fly again.', 3.6);
    events.push('scrape');
    if (state.hull <= 0) return crash(state, 'The airframe gave up after one scrape too many.', events);
    return;
  }
  // On the strip.
  if (headingError > 0.5 && p.speed > 30) {
    return crash(state, 'Landed across the strip and ran into the village fence.', events);
  }
  p.onGround = true;
  p.y = WORLD.runway.elevation + 2.2;
  p.vy = 0;
  const soft = descent < 2.2;
  events.push({ type: 'touchdown', soft });
  burst(state, p.x, p.y - 1, p.z, ['#e8e2d4', '#cfc6b4'], soft ? 14 : 30, 6);
  if (!allRings) {
    say(state, 'Down safely — but rings remain. Take off and finish the route!', 3.6);
    return;
  }
  if (p.speed < 34) finishLanding(state, soft, descent, events);
  else say(state, 'Touchdown! Brake with Ctrl and roll to a stop.', 3);
}

// Called by the loop once the kite has rolled slow on the strip.
export function maybeFinishRollout(state, events) {
  const p = state.plane;
  if (state.phase !== 'flying' || !p.onGround) return;
  if (state.nextRing < state.rings.length) return;
  if (onRunway(p.x, p.z, 30) && p.speed < 9 && state.time > 20) {
    finishLanding(state, true, 1.4, events);
  }
}

function finishLanding(state, soft, descent, events) {
  const p = state.plane;
  const centreOff = Math.abs(p.x - WORLD.runway.x);
  const landingPoints = Math.max(150, Math.round(
    900 - descent * 90 - centreOff * 9 - Math.abs(wrapAngle(p.heading)) * 260));
  const timeBonus = Math.max(0, Math.round((state.mission.parTime - state.time) * 4));
  const fuelBonus = Math.round(state.fuel * 3);
  const hullBonus = Math.round(state.hull * 2);
  state.score += landingPoints + timeBonus + fuelBonus + hullBonus;
  state.phase = 'landed';
  state.result = {
    kind: 'landed', soft, landingPoints, timeBonus, fuelBonus, hullBonus,
    headline: soft ? 'Greased it on. The harbour cheers.' : 'Down in one piece — mostly.',
  };
  events.push('landed');
}

function crash(state, reason, events) {
  const p = state.plane;
  state.phase = 'crashed';
  state.result = { kind: 'crashed', headline: reason };
  burst(state, p.x, p.y + 2, p.z, ['#ff9d5c', '#ff5c47', '#ffd76a', '#5a5a66'], 90, 24);
  events.push('crash');
}

export function planeReadout(state) {
  const p = state.plane;
  return {
    headingDeg: headingDeg(p.heading),
    altitudeM: Math.max(0, p.y),
    speedMs: p.speed,
    verticalMs: p.vy,
  };
}
