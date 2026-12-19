// Keyboard + mouse flight controls. Held keys and the mouse offset from
// screen centre are merged into one intent object the physics reads each
// step; discrete presses (camera, pause, restart...) go through a queue so
// the game loop decides when they land.

import { clamp } from './config.js';

const PREVENT = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
]);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.presses = [];
    this.mouse = { x: 0, y: 0, down: false, seen: false };
    this.wheelDelta = 0;
    this.anyGesture = false;

    window.addEventListener('keydown', (e) => {
      if (PREVENT.has(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.presses.push(e.code);
        this.anyGesture = true;
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      this.mouse.y = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
      this.mouse.seen = true;
    });
    canvas.addEventListener('mousedown', () => {
      this.mouse.down = true;
      this.anyGesture = true;
      this.presses.push('MouseDown');
    });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheelDelta += Math.sign(e.deltaY);
    }, { passive: false });
    canvas.addEventListener('touchstart', (e) => {
      this.anyGesture = true;
      this.presses.push('MouseDown');
      const t = e.touches[0];
      const r = canvas.getBoundingClientRect();
      this.mouse.x = clamp(((t.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      this.mouse.y = clamp(((t.clientY - r.top) / r.height) * 2 - 1, -1, 1);
      this.mouse.seen = true;
      this.mouse.down = true;
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      const t = e.touches[0];
      const r = canvas.getBoundingClientRect();
      this.mouse.x = clamp(((t.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      this.mouse.y = clamp(((t.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    }, { passive: true });
    canvas.addEventListener('touchend', () => { this.mouse.down = false; });
  }

  held(...codes) { return codes.some((c) => this.keys.has(c)); }

  // Drain discrete presses accumulated since the last frame.
  takePresses() {
    const out = this.presses;
    this.presses = [];
    return out;
  }

  takeWheel() {
    const w = this.wheelDelta;
    this.wheelDelta = 0;
    return w;
  }

  // Continuous intent: pitch/roll in [-1,1] (positive pitch = nose up,
  // positive roll = bank right), throttle nudge, boost flag.
  intent() {
    let pitch = 0, roll = 0;
    if (this.held('KeyW', 'ArrowUp')) pitch -= 1;      // stick forward
    if (this.held('KeyS', 'ArrowDown')) pitch += 1;    // stick back, climb
    if (this.held('KeyA', 'ArrowLeft')) roll -= 1;
    if (this.held('KeyD', 'ArrowRight')) roll += 1;

    // Mouse steers like a stick when it moves away from centre; a dead zone
    // keeps the kite calm while the pilot reads the instruments.
    if (this.mouse.seen) {
      const dead = 0.14;
      const mx = Math.abs(this.mouse.x) > dead ? (this.mouse.x - Math.sign(this.mouse.x) * dead) / (1 - dead) : 0;
      const my = Math.abs(this.mouse.y) > dead ? (this.mouse.y - Math.sign(this.mouse.y) * dead) / (1 - dead) : 0;
      roll += clamp(mx, -1, 1) * 0.9;
      pitch += clamp(-my, -1, 1) * 0.8; // mouse up = climb, arcade style
    }

    let throttleNudge = 0;
    if (this.held('ShiftLeft', 'ShiftRight', 'Equal')) throttleNudge += 1;
    if (this.held('ControlLeft', 'ControlRight', 'Minus')) throttleNudge -= 1;

    return {
      pitch: clamp(pitch, -1, 1),
      roll: clamp(roll, -1, 1),
      throttleNudge,
      boost: this.held('Space') || this.mouse.down,
    };
  }
}

export const CONTROL_HELP = [
  ['W / S or ↑ / ↓', 'pitch (S climbs, W dives)'],
  ['A / D or ← / →', 'bank left / right'],
  ['Mouse', 'steer like a stick'],
  ['Shift / Ctrl or + / −', 'throttle up / down'],
  ['Mouse wheel', 'throttle'],
  ['Space or mouse hold', 'boost (burns fuel)'],
  ['C', 'chase / cockpit camera'],
  ['P', 'pause'],
  ['R', 'restart sortie'],
  ['M', 'mute'],
  ['1 / 2 / 3', 'choose sortie on the start card'],
];
