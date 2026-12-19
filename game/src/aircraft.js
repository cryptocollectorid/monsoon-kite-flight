// The kite herself: a hand-drawn vector aeroplane for the chase camera and
// a lit instrument panel for the cockpit camera. Both are pure functions of
// the flight state — needles, prop blur and warning lamps all read live.

import { clamp, lerp, msToKnots, mToFeet, msToFpm, headingDeg } from './config.js';

const LIVERY = {
  cream: '#f6ecd9', teal: '#177e89', tealDark: '#0f5a63',
  coral: '#e4572e', coralDark: '#b83f1e', ink: '#22303a',
  glass: '#a8d8e8', glassDark: '#3d6e8c',
};

// Chase view: the plane sits low-centre, banking and pitching with the sim.
export function drawChasePlane(ctx, cam, plane, time) {
  const w = cam.w, h = cam.h;
  const size = Math.min(w, h * 2.4) * 0.30;         // wingspan in px
  const cx = w / 2;
  const cy = h * 0.66 - plane.pitch * h * 0.10;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.82);
  const u = size / 100;                              // unit: 1% of wingspan

  // Propeller disc + blades, ahead of the nose.
  const propY = -16 * u;
  const spin = time * (14 + plane.throttle * 46);
  ctx.beginPath();
  ctx.ellipse(0, propY, 21 * u, 5.2 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,48,56,0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,48,56,0.35)';
  ctx.lineWidth = 1.4 * u;
  ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const a = spin + (i * Math.PI * 2) / 3;
    const bx = Math.cos(a) * 20 * u;
    const by = propY + Math.sin(a) * 4.6 * u;
    ctx.beginPath();
    ctx.moveTo(0, propY);
    ctx.lineTo(bx, by);
    ctx.strokeStyle = 'rgba(34,42,50,0.75)';
    ctx.lineWidth = 2.6 * u;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx, by, 1.7 * u, 0, Math.PI * 2);
    ctx.fillStyle = LIVERY.coral;
    ctx.fill();
  }

  // Main wing with dihedral, aileron lines and coral tips.
  const wing = (side) => {
    ctx.beginPath();
    ctx.moveTo(side * 4 * u, -3 * u);
    ctx.lineTo(side * 50 * u, -9.5 * u);
    ctx.quadraticCurveTo(side * 53 * u, -9 * u, side * 52 * u, -5.5 * u);
    ctx.lineTo(side * 46 * u, 1.5 * u);
    ctx.lineTo(side * 5 * u, 6 * u);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, -10 * u, 0, 7 * u);
    grad.addColorStop(0, LIVERY.teal);
    grad.addColorStop(1, LIVERY.tealDark);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,40,46,0.55)';
    ctx.lineWidth = 0.8 * u;
    ctx.stroke();
    // Coral tip + roundel.
    ctx.beginPath();
    ctx.moveTo(side * 41 * u, -8.6 * u);
    ctx.lineTo(side * 50 * u, -9.5 * u);
    ctx.quadraticCurveTo(side * 53 * u, -9 * u, side * 52 * u, -5.5 * u);
    ctx.lineTo(side * 46 * u, 1.5 * u);
    ctx.lineTo(side * 40 * u, 0.4 * u);
    ctx.closePath();
    ctx.fillStyle = LIVERY.coral;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * 30 * u, -2.6 * u, 4.6 * u, 0, Math.PI * 2);
    ctx.fillStyle = LIVERY.cream;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * 30 * u, -2.6 * u, 2.7 * u, 0, Math.PI * 2);
    ctx.fillStyle = LIVERY.coral;
    ctx.fill();
    // Aileron hinge line.
    ctx.beginPath();
    ctx.moveTo(side * 24 * u, 2.6 * u);
    ctx.lineTo(side * 45 * u, -0.4 * u);
    ctx.strokeStyle = 'rgba(8,34,40,0.6)';
    ctx.lineWidth = 0.7 * u;
    ctx.stroke();
    // Navigation light: red port, green starboard, strobing.
    const strobe = Math.sin(time * 7.5) > 0.86;
    ctx.beginPath();
    ctx.arc(side * 51.5 * u, -7 * u, (strobe ? 2.4 : 1.5) * u, 0, Math.PI * 2);
    ctx.fillStyle = side < 0 ? '#ff4040' : '#38ff7a';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = strobe ? 16 : 6;
    ctx.fill();
    ctx.shadowBlur = 0;
  };
  wing(-1);
  wing(1);

  // Tailplane.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 2.5 * u, 21 * u);
    ctx.lineTo(side * 19 * u, 17.5 * u);
    ctx.lineTo(side * 19.5 * u, 21 * u);
    ctx.lineTo(side * 3 * u, 25 * u);
    ctx.closePath();
    ctx.fillStyle = LIVERY.teal;
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,40,46,0.5)';
    ctx.lineWidth = 0.7 * u;
    ctx.stroke();
  }

  // Fuselage: tapered body from spinner to tail cone.
  ctx.beginPath();
  ctx.moveTo(0, -19 * u);
  ctx.bezierCurveTo(6.5 * u, -17 * u, 8 * u, -8 * u, 7.4 * u, 0);
  ctx.bezierCurveTo(6.6 * u, 10 * u, 4.2 * u, 19 * u, 1.6 * u, 26 * u);
  ctx.lineTo(-1.6 * u, 26 * u);
  ctx.bezierCurveTo(-4.2 * u, 19 * u, -6.6 * u, 10 * u, -7.4 * u, 0);
  ctx.bezierCurveTo(-8 * u, -8 * u, -6.5 * u, -17 * u, 0, -19 * u);
  ctx.closePath();
  const body = ctx.createLinearGradient(-8 * u, 0, 8 * u, 0);
  body.addColorStop(0, '#d9cbae');
  body.addColorStop(0.38, LIVERY.cream);
  body.addColorStop(0.62, '#fff8ea');
  body.addColorStop(1, '#c9b892');
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,58,38,0.5)';
  ctx.lineWidth = 0.8 * u;
  ctx.stroke();

  // Cheatline stripe along the flank.
  ctx.beginPath();
  ctx.moveTo(-7.2 * u, -4 * u);
  ctx.bezierCurveTo(-6.4 * u, 6 * u, -4.4 * u, 15 * u, -2 * u, 24 * u);
  ctx.lineTo(2 * u, 24 * u);
  ctx.bezierCurveTo(4.4 * u, 15 * u, 6.4 * u, 6 * u, 7.2 * u, -4 * u);
  ctx.bezierCurveTo(4 * u, -1.5 * u, -4 * u, -1.5 * u, -7.2 * u, -4 * u);
  ctx.closePath();
  ctx.fillStyle = LIVERY.coral;
  ctx.globalAlpha = 0.9;
  ctx.fill();
  ctx.globalAlpha = 1;

  // Engine cowling + exhausts.
  ctx.beginPath();
  ctx.ellipse(0, -15.5 * u, 6.4 * u, 4.6 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = LIVERY.tealDark;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -16.4 * u, 3.4 * u, 2.4 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = LIVERY.teal;
  ctx.fill();
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 6.8 * u, -9 * u, 1.5 * u, 3.2 * u, side * 0.25, 0, Math.PI * 2);
    ctx.fillStyle = '#4a4238';
    ctx.fill();
  }
  // Spinner.
  ctx.beginPath();
  ctx.ellipse(0, -17.5 * u, 2.5 * u, 3.4 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = LIVERY.coral;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-0.8 * u, -18.6 * u, 0.9 * u, 1.5 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fill();

  // Canopy glass with a sky reflection and the pilot's helmet.
  ctx.beginPath();
  ctx.moveTo(-4.6 * u, -9 * u);
  ctx.bezierCurveTo(-4.8 * u, -2 * u, -3.6 * u, 4 * u, 0, 6.5 * u);
  ctx.bezierCurveTo(3.6 * u, 4 * u, 4.8 * u, -2 * u, 4.6 * u, -9 * u);
  ctx.bezierCurveTo(2.4 * u, -11.5 * u, -2.4 * u, -11.5 * u, -4.6 * u, -9 * u);
  ctx.closePath();
  const glass = ctx.createLinearGradient(-5 * u, -11 * u, 5 * u, 6 * u);
  glass.addColorStop(0, LIVERY.glass);
  glass.addColorStop(0.45, LIVERY.glassDark);
  glass.addColorStop(1, '#274b63');
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.strokeStyle = LIVERY.ink;
  ctx.lineWidth = 0.9 * u;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -1.5 * u, 2.5 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#8a5a3b';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -2.4 * u, 2.6 * u, Math.PI, Math.PI * 2);
  ctx.fillStyle = LIVERY.coral;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-3.4 * u, -9.6 * u);
  ctx.quadraticCurveTo(-1 * u, -3 * u, -2.6 * u, 3.4 * u);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.5 * u;
  ctx.stroke();

  // Vertical fin with coral flash + rudder line.
  ctx.beginPath();
  ctx.moveTo(0, 13 * u);
  ctx.quadraticCurveTo(0.6 * u, 20 * u, 0.8 * u, 27 * u);
  ctx.lineTo(-0.8 * u, 27 * u);
  ctx.quadraticCurveTo(-0.6 * u, 20 * u, 0, 13 * u);
  ctx.closePath();
  ctx.fillStyle = LIVERY.tealDark;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-1.1 * u, 24.5 * u);
  ctx.lineTo(1.1 * u, 24.5 * u);
  ctx.lineTo(0.9 * u, 28.5 * u);
  ctx.lineTo(-0.9 * u, 28.5 * u);
  ctx.closePath();
  ctx.fillStyle = LIVERY.coral;
  ctx.fill();
  // Tail position light.
  ctx.beginPath();
  ctx.arc(0, 28.6 * u, 1.2 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Fixed gear: struts, spats and wheels (she is a bush kite).
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 5.5 * u, 2 * u);
    ctx.lineTo(side * 10.5 * u, 10 * u);
    ctx.strokeStyle = '#5a5148';
    ctx.lineWidth = 1.7 * u;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(side * 11 * u, 12.5 * u, 2.3 * u, 4.6 * u, 0, 0, Math.PI * 2);
    ctx.fillStyle = LIVERY.coralDark;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(side * 11 * u, 15.2 * u, 1.9 * u, 2.7 * u, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#22262b';
    ctx.fill();
  }
  ctx.restore();
}

// ---- cockpit --------------------------------------------------------------
function gauge(ctx, x, y, r, label, drawFace) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#141a20';
  ctx.fill();
  ctx.lineWidth = r * 0.09;
  ctx.strokeStyle = '#3d4753';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.9, 0, Math.PI * 2);
  const face = ctx.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
  face.addColorStop(0, '#232d36');
  face.addColorStop(1, '#10161c');
  ctx.fillStyle = face;
  ctx.fill();
  ctx.clip();
  drawFace(x, y, r * 0.9);
  ctx.restore();
  ctx.fillStyle = '#9fd8c9';
  ctx.font = `600 ${Math.max(8, r * 0.24)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r * 0.82);
  // Glass glint.
  ctx.beginPath();
  ctx.ellipse(x - r * 0.34, y - r * 0.44, r * 0.42, r * 0.2, -0.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(190,225,240,0.13)';
  ctx.fill();
}

function needle(ctx, x, y, r, angle, colour = '#ffd76a') {
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(angle) * r * 0.18, y - Math.sin(angle) * r * 0.18);
  ctx.lineTo(x + Math.cos(angle) * r * 0.8, y + Math.sin(angle) * r * 0.8);
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(1.6, r * 0.07);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = '#e8e2d4';
  ctx.fill();
}

function tickRing(ctx, x, y, r, count, majorEvery, labelFn) {
  ctx.fillStyle = '#dfe9e4';
  ctx.strokeStyle = '#dfe9e4';
  ctx.font = `600 ${Math.max(7, r * 0.26)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2;
    const major = i % majorEvery === 0;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * (major ? 0.78 : 0.86), y + Math.sin(a) * r * (major ? 0.78 : 0.86));
    ctx.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94);
    ctx.lineWidth = major ? 2 : 1;
    ctx.stroke();
    if (major && labelFn) {
      ctx.fillText(labelFn(i), x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6);
    }
  }
  ctx.textBaseline = 'alphabetic';
}

// Cockpit view: windshield frame, glareshield, six-pack gauges, throttle
// quadrant and a yoke that moves with the stick.
export function drawCockpit(ctx, cam, state, intent, time) {
  const w = cam.w, h = cam.h;
  const p = state.plane;
  const panelTop = h * 0.60;

  // Nose + spinner hint at the bottom of the windshield.
  ctx.beginPath();
  ctx.ellipse(w / 2, panelTop + h * 0.018, w * 0.04, h * 0.024, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = LIVERY.tealDark;
  ctx.fill();
  const spin = time * (14 + p.throttle * 46);
  ctx.beginPath();
  ctx.ellipse(w / 2, panelTop - h * 0.004, w * 0.062, h * 0.02, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,48,56,0.14)';
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = spin + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(w / 2, panelTop - h * 0.004);
    ctx.lineTo(w / 2 + Math.cos(a) * w * 0.06, panelTop - h * 0.004 + Math.sin(a) * h * 0.018);
    ctx.strokeStyle = 'rgba(34,42,50,0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Windshield pillars + centre post.
  ctx.fillStyle = '#1d262e';
  const pillar = (x0, x1) => {
    ctx.beginPath();
    ctx.moveTo(x0, 0); ctx.lineTo(x1, 0);
    ctx.lineTo(x1 + (x1 < w / 2 ? w * 0.035 : -w * 0.035), panelTop);
    ctx.lineTo(x0 + (x0 < w / 2 ? w * 0.01 : -w * 0.01), panelTop);
    ctx.closePath(); ctx.fill();
  };
  pillar(0, w * 0.045);
  pillar(w, w * 0.955);
  ctx.fillRect(w / 2 - 3, 0, 6, h * 0.1);

  // Glareshield + panel body.
  const panelGrad = ctx.createLinearGradient(0, panelTop, 0, h);
  panelGrad.addColorStop(0, '#2b353f');
  panelGrad.addColorStop(0.16, '#232c34');
  panelGrad.addColorStop(1, '#141a20');
  ctx.beginPath();
  ctx.moveTo(0, panelTop + h * 0.03);
  ctx.quadraticCurveTo(w / 2, panelTop - h * 0.035, w, panelTop + h * 0.03);
  ctx.lineTo(w, h); ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fillStyle = panelGrad;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, panelTop + h * 0.03);
  ctx.quadraticCurveTo(w / 2, panelTop - h * 0.035, w, panelTop + h * 0.03);
  ctx.strokeStyle = 'rgba(255,215,106,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Warning lamps on the glareshield.
  const lamps = [
    { label: 'STALL', on: p.stalled && Math.sin(time * 9) > -0.2, colour: '#ff5040' },
    { label: 'FUEL', on: state.fuel < 18, colour: '#ffb52e' },
    { label: 'BOOST', on: p.boost, colour: '#38ff7a' },
    { label: 'GEAR', on: true, colour: '#38ff7a' },
  ];
  lamps.forEach((lamp, i) => {
    const lx = w * 0.5 + (i - 1.5) * w * 0.075;
    const ly = panelTop + h * 0.038;
    ctx.beginPath();
    ctx.roundRect(lx - w * 0.03, ly - h * 0.021, w * 0.06, h * 0.042, 4);
    ctx.fillStyle = lamp.on ? lamp.colour : '#20282f';
    ctx.shadowColor = lamp.colour;
    ctx.shadowBlur = lamp.on ? 14 : 0;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = lamp.on ? '#1a1206' : '#5a6a72';
    ctx.font = `700 ${Math.max(8, h * 0.024)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(lamp.label, lx, ly + h * 0.009);
  });

  // Six-pack gauges, centred-left; yoke below centre.
  const r = Math.min(h * 0.075, w * 0.042);
  const gx = w * 0.5 - r * 2.25;
  const gy = panelTop + h * 0.12;
  const knots = msToKnots(p.speed);
  const feet = mToFeet(Math.max(0, p.y));
  const hdg = headingDeg(p.heading);

  gauge(ctx, gx, gy, r, 'KNOTS', (x, y, rr) => {
    tickRing(ctx, x, y, rr, 18, 2, (i) => String(i * 10));
    // Green arc 55-140 kt, red line at stall.
    ctx.beginPath();
    ctx.arc(x, y, rr * 0.88, Math.PI * 0.75 + (55 / 180) * Math.PI * 1.5,
      Math.PI * 0.75 + (140 / 180) * Math.PI * 1.5);
    ctx.strokeStyle = '#38c96a'; ctx.lineWidth = rr * 0.09; ctx.stroke();
    needle(ctx, x, y, rr, Math.PI * 0.75 + clamp(knots / 180, 0, 1) * Math.PI * 1.5);
  });
  gauge(ctx, gx + r * 2.25, gy, r, 'ATTITUDE', (x, y, rr) => {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.clip();
    ctx.translate(x, y);
    ctx.rotate(-p.roll);
    const pitchPx = clamp(p.pitch, -0.6, 0.6) * rr * 1.15;
    ctx.fillStyle = '#3d7ab8';
    ctx.fillRect(-rr, -rr, rr * 2, rr + pitchPx);
    ctx.fillStyle = '#7a5a38';
    ctx.fillRect(-rr, pitchPx, rr * 2, rr);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-rr, pitchPx - 1, rr * 2, 2);
    for (const d of [-20, -10, 10, 20]) {
      const ly = pitchPx + d * rr * 0.028;
      ctx.fillRect(-rr * 0.32, ly, rr * 0.64, 1.6);
    }
    ctx.restore();
    // Fixed miniature aeroplane.
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = Math.max(2, r * 0.07);
    ctx.beginPath();
    ctx.moveTo(x - rr * 0.62, y); ctx.lineTo(x - rr * 0.18, y);
    ctx.lineTo(x - rr * 0.18, y + rr * 0.14);
    ctx.moveTo(x + rr * 0.62, y); ctx.lineTo(x + rr * 0.18, y);
    ctx.lineTo(x + rr * 0.18, y + rr * 0.14);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, rr * 0.07, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd76a'; ctx.fill();
  });
  gauge(ctx, gx + r * 4.5, gy, r, 'ALT FT', (x, y, rr) => {
    tickRing(ctx, x, y, rr, 10, 1, (i) => String(i));
    needle(ctx, x, y, rr, (feet % 1000) / 1000 * Math.PI * 2 - Math.PI / 2);
    needle(ctx, x, y, rr * 0.62, (feet % 10000) / 10000 * Math.PI * 2 - Math.PI / 2, '#9fd8c9');
  });
  const gy2 = gy + r * 2.12;
  gauge(ctx, gx, gy2, r, 'TURN', (x, y, rr) => {
    tickRing(ctx, x, y, rr, 12, 3, null);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(clamp(p.roll, -0.7, 0.7) * 0.8);
    ctx.strokeStyle = '#e8e2d4';
    ctx.lineWidth = Math.max(2, r * 0.08);
    ctx.beginPath();
    ctx.moveTo(-rr * 0.66, rr * 0.1); ctx.lineTo(0, -rr * 0.16); ctx.lineTo(rr * 0.66, rr * 0.1);
    ctx.stroke();
    ctx.restore();
    // Slip ball.
    const ballX = x + clamp(-p.roll * 0.4 + intent.roll * 0.12, -0.5, 0.5) * rr;
    ctx.beginPath();
    ctx.arc(ballX, y + rr * 0.55, rr * 0.13, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd76a'; ctx.fill();
  });
  gauge(ctx, gx + r * 2.25, gy2, r, 'HEADING', (x, y, rr) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-(hdg * Math.PI) / 180);
    const labels = ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'];
    ctx.font = `700 ${Math.max(8, rr * 0.3)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    labels.forEach((label, i) => {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.fillStyle = label === 'N' ? '#ff7a5c' : '#dfe9e4';
      ctx.fillText(label, Math.cos(a) * rr * 0.68, Math.sin(a) * rr * 0.68);
    });
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
    ctx.beginPath();
    ctx.moveTo(x, y - rr * 0.98); ctx.lineTo(x - rr * 0.1, y - rr * 0.78); ctx.lineTo(x + rr * 0.1, y - rr * 0.78);
    ctx.closePath();
    ctx.fillStyle = '#ffd76a'; ctx.fill();
    // Miniature plane.
    ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = Math.max(2, r * 0.07);
    ctx.beginPath();
    ctx.moveTo(x, y - rr * 0.34); ctx.lineTo(x, y + rr * 0.3);
    ctx.moveTo(x - rr * 0.4, y + rr * 0.02); ctx.lineTo(x + rr * 0.4, y + rr * 0.02);
    ctx.stroke();
  });
  gauge(ctx, gx + r * 4.5, gy2, r, 'VERT FPM', (x, y, rr) => {
    tickRing(ctx, x, y, rr, 10, 5, null);
    const fpm = clamp(msToFpm(p.vy), -2000, 2000);
    needle(ctx, x, y, rr, Math.PI + (fpm / 2000) * Math.PI * 0.85);
    ctx.fillStyle = '#dfe9e4';
    ctx.font = `600 ${Math.max(7, rr * 0.24)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('UP', x, y - rr * 0.42);
    ctx.fillText('DN', x, y + rr * 0.52);
  });

  // Digital readouts flanking the six-pack.
  const readout = (x, y, label, value, colour = '#8ef0c8') => {
    ctx.beginPath();
    ctx.roundRect(x - w * 0.052, y - h * 0.036, w * 0.104, h * 0.072, 6);
    ctx.fillStyle = '#0c1210';
    ctx.fill();
    ctx.strokeStyle = '#2c3a34'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#6fae94';
    ctx.font = `600 ${Math.max(8, h * 0.022)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y - h * 0.012);
    ctx.fillStyle = colour;
    ctx.font = `700 ${Math.max(13, h * 0.042)}px ui-monospace, monospace`;
    ctx.fillText(value, x, y + h * 0.026);
  };
  readout(w * 0.14, gy, 'AIRSPEED KT', String(Math.round(knots)).padStart(3, '0'));
  readout(w * 0.14, gy2, 'ALTITUDE FT', String(Math.round(feet)).padStart(4, '0'));
  readout(w * 0.86, gy, 'HEADING', `${String(Math.round(hdg)).padStart(3, '0')}°`);
  readout(w * 0.86, gy2, 'FUEL', `${Math.round(state.fuel)}%`,
    state.fuel < 18 ? '#ffb52e' : '#8ef0c8');

  // Throttle quadrant right of the yoke.
  const qx = w * 0.72, qTop = panelTop + h * 0.13, qBot = h * 0.965;
  ctx.beginPath();
  ctx.roundRect(qx - w * 0.016, qTop, w * 0.032, qBot - qTop, 8);
  ctx.fillStyle = '#10161c'; ctx.fill();
  ctx.strokeStyle = '#3d4753'; ctx.stroke();
  const leverY = lerp(qBot - h * 0.02, qTop + h * 0.02, p.throttle);
  ctx.strokeStyle = '#8a97a3'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(qx, qBot - h * 0.015); ctx.lineTo(qx, leverY); ctx.stroke();
  ctx.beginPath();
  ctx.arc(qx, leverY, h * 0.026, 0, Math.PI * 2);
  ctx.fillStyle = '#20282f'; ctx.fill();
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#9fd8c9';
  ctx.font = `600 ${Math.max(8, h * 0.022)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('THR', qx, qTop - h * 0.045);
  ctx.fillStyle = '#ffd76a';
  ctx.font = `700 ${Math.max(10, h * 0.03)}px ui-monospace, monospace`;
  ctx.fillText(`${Math.round(p.throttle * 100)}%`, qx, qTop - h * 0.012);

  // Yoke: column + ram's-horn wheel, turning and pushing with the stick.
  const yokeX = w * 0.5 + intent.roll * w * 0.012;
  const yokeY = h * 0.965 + intent.pitch * h * 0.014;
  ctx.strokeStyle = '#39434d';
  ctx.lineWidth = h * 0.02;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h);
  ctx.lineTo(yokeX, yokeY + h * 0.03);
  ctx.stroke();
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate(intent.roll * 0.65 + p.roll * 0.12);
  ctx.strokeStyle = '#232c34';
  ctx.lineWidth = h * 0.024;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.052, Math.PI * 0.12, Math.PI * 0.88, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-w * 0.052, h * 0.012); ctx.lineTo(-w * 0.052, -h * 0.035);
  ctx.moveTo(w * 0.052, h * 0.012); ctx.lineTo(w * 0.052, -h * 0.035);
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(-w * 0.026, -h * 0.018, w * 0.052, h * 0.042, 7);
  ctx.fillStyle = '#2b353f'; ctx.fill();
  ctx.strokeStyle = '#4a5763'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = LIVERY.coral;
  ctx.beginPath(); ctx.arc(0, h * 0.003, h * 0.011, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.lineCap = 'butt';
}
