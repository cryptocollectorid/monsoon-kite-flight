# monsoon-kite-flight

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/cryptocollectorid/monsoon-kite-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/cryptocollectorid/monsoon-kite-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**MONSOON KITE — Spice Route Flight** is an original flight game for the
desktop browser. You fly the mail kite over a volcanic archipelago: thread
every gold ring, mind the fuel gauge, and grease the landing on runway 36
beside the harbour village. Three sorties — **Spice Run** at noon (6 rings),
**Monsoon Ridge** at sunset with crosswind gusts (8 rings), and **Night
Mail** at dusk under a star field with the runway lamps lit (10 rings).
Every island, ring, instrument and sound is procedural: a seeded
heightfield, a hand-drawn vector aeroplane, a lit six-pack cockpit, and
WebAudio engine, wind and chimes. No network, no build step, no assets.

![Chase view over the home islands: gold ring ahead, full HUD with speed, altitude and heading](screenshots/1-chase-day.jpg)

![Cockpit view on final approach: lit gauges, digital readouts, runway 36 ahead](screenshots/2-cockpit-runway.jpg)

![Banking through the sunset ridge toward the next ring](screenshots/3-chase-sunset.jpg)

![Dusk approach: runway lamps, village lights and the lighthouse beam](screenshots/4-approach-dusk.jpg)

## How to fly

Take off from runway 36 (throttle up, pull back at speed), follow the gold
diamond to each ring in order, then come home and land on the strip.
Centre hits and fast chains build a combo multiplier; the landing itself
is scored on softness, centreline and heading, with bonuses for time, fuel
and hull. Stall her, ditch her, or run the tank dry and the mail gets wet.

| Control | Action |
| --- | --- |
| W / S or ↑ / ↓ | pitch (S climbs, W dives) |
| A / D or ← / → | bank left / right |
| Mouse | steer like a stick |
| Shift / Ctrl or + / − | throttle up / down |
| Mouse wheel | throttle |
| Space or mouse hold | boost (burns fuel) |
| C | chase / cockpit camera |
| P | pause |
| R | restart sortie |
| M | mute |
| 1 / 2 / 3 | choose sortie on the start card |

The flight model is arcade-honest: throttle makes speed, speed makes lift,
bank makes the turn. Too slow with the nose up and the wing stalls; boost
trades fuel for speed; rough-field landings scrape the hull but let you
take off again. The HUD carries a compass tape, speed and altitude tapes,
vertical speed, throttle/fuel/hull bars, an objective arrow with distance,
and a north-up radar. The cockpit camera swaps the tapes for a working
instrument panel — airspeed, attitude, altimeter, turn coordinator,
heading and vertical speed, plus warning lamps and a moving yoke.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Any static file server pointed at `game/` works too; the game loads
nothing from the network.

`main.ts` is the make.fun hand-in program: it copies `game/` and
`screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes
`dossier.json` with the vendored library in `vendor/makefun-game.ts`,
deterministically — two runs produce byte-identical output.

Screenshot poses are reproducible: open
`game/index.html?shot=chase-day&seed=1` (also `cockpit-runway`,
`chase-sunset`, `approach-dusk`; see `shots.json`) and the game freezes a
composed moment of real gameplay at exactly the frame in `screenshots/`.

## Layout

- `game/index.html` — the page; canvas plus screen-reader status line.
- `game/src/config.js` — palettes for noon/sunset/dusk, sorties, grades.
- `game/src/rng.js` — seeded RNG and value-noise fields.
- `game/src/terrain.js` — the archipelago heightfield, runway apron,
  trees, village, boats, lighthouse, clouds.
- `game/src/flight.js` — flight model, ring course, landing/crash rules,
  scoring.
- `game/src/render.js` — software 3-D renderer: camera, sky, sea, terrain
  with fog, rings, lit runway, set dressing.
- `game/src/aircraft.js` — the chase-view aeroplane and the cockpit panel.
- `game/src/hud.js` — HUD tapes, compass, radar, objective marker, cards.
- `game/src/input.js` — keyboard + mouse flight controls.
- `game/src/audio.js` — synthesised engine, wind and event sounds.
- `game/src/main.js` — boot, loop, screen flow, screenshot poses.
- `main.ts`, `serve.ts`, `shots.json`, `vendor/makefun-game.ts` — hand-in
  program, local server, screenshot manifest, vendored dossier library.

MIT licensed; see `LICENSE`.
