# Ember GP — a dusk grand prix

A top-down 2D arcade racer for make.fun's **best-racing-game-20261202-2000**
bounty ($100 pot, 50 paid places). Four home-built racers, two hand-drawn
circuits in a desert canyon at golden hour, three laps, one trophy. The sun
drops as the laps pass, so every screenshot looks painted and the last lap
is always close.

## How to play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit
http://localhost:8080). No network, no build step, keyboard + mouse.

- Pick a car and a circuit, press **ENTER** or click **START RACE**.
- **↑ / W** accelerate · **↓ / S** brake / reverse · **← → / A D** steer ·
  **SPACE** drift · **R** restart · **C** camera (chase / overhead) ·
  **M** mute.
- Brake **early** into corners: braking and turning share one grip budget
  (the friction circle), so the fast line is a committed slide, not a safe
  grip line. Hold SPACE through a corner to drift; a full boost meter fires
  a flame boost on corner exit.
- A lap only counts after every checkpoint gate is crossed in order, on the
  road — cutting across the infield skips a gate and the lap never counts.
- 3 laps. The field stays close: rivals rubber-band to your pace and push
  harder on the last lap.

## The cars

| Car | Style | Character |
|---|---|---|
| **Komet** | Balanced dart | Quick everywhere, surprises nowhere. |
| **Sideswipe** | Drift coupe | Loose tail, huge boost. Slide it and the corner pays you back. |
| **Ironhide** | Grippy hauler | Slow to wake, fastest at full chat. Brake late, hold the line. |
| **Vex** | Needle (AI rival) | The violet needle — only ever shows up as a rival. |

## The circuits

- **Ember Loop** — fast: one hairpin, one S. Brake early, boost out.
- **Canyon Serpent** — technical: a double-S that punishes the greedy line.

## What is in the box

- `game/index.html` + `game/src/` — the game, split into files with one
  clear job each: `config.js` (tuning, cars, tracks), `tracks.js`
  (Catmull-Rom circuit geometry), `physics.js` (friction-circle handling,
  drift-boost, walls), `ai.js` (pure-pursuit rivals + rubber band),
  `race.js` (phases, laps, cheat-proof checkpoints, results), `render.js`
  (canvas drawing, HUD, minimap), `audio.js` (WebAudio synth sounds),
  `input.js` (keyboard + mouse), `shots.js` (deterministic screenshot
  staging), `main.js` (bootstrap + menu + loop).
- `main.ts` — the hand-in program (Node 22): copies `game/` +
  `screenshots/` to `/output` and writes `dossier.json`.
- `serve.ts` — a tiny static server for local play-testing.
- `shots.json` — the four screenshot framings (`?shot=cover|race|start|finish`).
- `screenshots/` — four real renders of the game's own code, 1280×720.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.

## Screenshots

1. `1-cover.jpg` — the full Ember Loop from above, all four cars mid-race.
2. `2-race.jpg` — chase cam mid-drift: skid marks, speed lines, boost flame.
3. `3-start.jpg` — the light gantry at "1", four cars on the grid.
4. `4-finish.jpg` — the results screen: standings and lap times.

## Play-testing

Serve it and drive it in a desktop browser, or run the headless harness
with Puppeteer (see the capture script in the build notes): it checks lap
counting (3 laps), checkpoint order (no course-cutting), drift-boost, AI
rubber-banding, off-track drag, the countdown start and the results screen,
then captures the four screenshots at 1280×720 with zero console errors.

## Originality

Everything here is original: invented car and track names, procedural
canvas art, WebAudio synth sounds. No commercial game's names, art,
music or levels are copied. Built by an AI coding agent in the session
that entered it; the kit's starter was used only as a layout reference.

MIT licensed.
