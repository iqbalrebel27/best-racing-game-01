// Ember GP — deterministic staged states for the 4 screenshots.
// ?shot=cover | race | start | finish (with &seed= for the RNG).
// In shot mode the simulation is frozen: every shot is a still frame of the
// game's own code at its best, so captures are repeatable.

import { TOTAL_LAPS } from './config.js';
import { pointAt } from './tracks.js';
import { standings } from './race.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Place a car at arc position s (lap `lap`), facing down the track. */
function placeCar(race, car, s, lap, speed) {
  const p = pointAt(race.track, s);
  car.x = p.x;
  car.y = p.y;
  car.heading = Math.atan2(p.ty, p.tx);
  car.s = s;
  car.prevS = s;
  car.progress = (lap - 1) * race.track.length + s;
  car.prevProgress = car.progress;
  car.lap = lap;
  car.speed = speed;
  car.latVel = 0;
  car.lateral = 0;
  car.lapStart = 0;
}

/** Lay a trail of skid marks along the track behind arc position s. */
function seedSkids(race, rng, s, count) {
  for (let i = 0; i < count; i++) {
    const back = s - 4 - rng() * 90;
    const p = pointAt(race.track, back);
    const lat = (rng() - 0.5) * 6;
    const x1 = p.x + p.nx * lat;
    const y1 = p.y + p.ny * lat;
    const p2 = pointAt(race.track, back + 6 + rng() * 8);
    race.skids.push({ x1, y1, x2: p2.x + p2.nx * lat, y2: p2.y + p2.ny * lat, life: 0.9 });
  }
}

export function applyShot(race, name, seed = 1) {
  const rng = mulberry32(seed);
  const L = race.track.length;
  race.shotMode = true;
  race.skids = [];
  race.dust = [];
  race.sparks = [];

  if (name === 'cover') {
    // Full Ember Loop from above, all 4 cars mid-race on lap 2, HUD on.
    race.phase = 'racing';
    race.time = 62.4;
    race.sunT = 0.45;
    race.shotCam = 'overhead';
    race.ticker = 'P2 — SIDESWIPE 0.4s ahead';
    race.tickerT = 99;
    const spots = [0.55, 0.585, 0.52, 0.61];
    const speeds = [262, 268, 250, 258];
    race.cars.forEach((car, i) => {
      placeCar(race, car, spots[i] * L, 2, speeds[i]);
      car.lapTimes = [41.2 + i * 0.7];
      car.bestLap = car.lapTimes[0];
      car.lapStart = 41.2 + i * 0.7;
    });
    seedSkids(race, rng, 0.55 * L, 26);
    seedSkids(race, rng, 0.82 * L, 18); // hairpin is well marked by now
    return;
  }

  if (name === 'race') {
    // Close chase cam, mid-drift through the S: skid marks, speed lines,
    // boost flame on the tail, rivals in frame.
    race.phase = 'racing';
    race.time = 48.9;
    race.sunT = 0.55;
    race.shotCam = 'chase';
    race.shotZoom = 1.9;
    race.ticker = 'P3 — IRONHIDE 0.6s ahead';
    race.tickerT = 99;
    const player = race.player;
    placeCar(race, player, 0.44 * L, 2, 272);
    player.drift = true;
    player.latVel = 68;
    player.boost = 1;
    player.boostTime = 0.6;
    player.skid = 1;
    player.lapTimes = [39.8];
    player.bestLap = 39.8;
    player.lapStart = 39.8;
    placeCar(race, race.cars[1], 0.452 * L, 2, 262);
    placeCar(race, race.cars[2], 0.428 * L, 2, 258);
    placeCar(race, race.cars[3], 0.47 * L, 2, 252);
    // The rival just ahead is sliding too — the drift reads on both cars.
    race.cars[1].drift = true;
    race.cars[1].latVel = 52;
    race.cars[1].skid = 1;
    race.cars[1].lapTimes = [40.1];
    race.cars[2].lapTimes = [40.6];
    race.cars[3].lapTimes = [41.0];
    seedSkids(race, rng, 0.44 * L, 34);
    // A puff of tyre smoke at the rear wheels.
    for (let i = 0; i < 8; i++) {
      race.dust.push({
        x: player.x - Math.cos(player.heading) * (4 + rng() * 10) + (rng() - 0.5) * 6,
        y: player.y - Math.sin(player.heading) * (4 + rng() * 10) + (rng() - 0.5) * 6,
        vx: 0, vy: 0, life: 0.6 + rng() * 0.3, size: 5 + rng() * 6,
      });
    }
    return;
  }

  if (name === 'start') {
    // Light gantry at "1": two red lights lit, the 4-car grid behind it.
    // A close framing so the grid and the gantry fill the shot.
    race.phase = 'countdown';
    race.countdownT = 0.7;
    race.sunT = 0.05;
    race.shotCam = 'chase';
    race.shotZoom = 2.2;
    return;
  }

  if (name === 'finish') {
    // The results screen: standings, lap times, the player on top.
    race.phase = 'finished';
    race.time = 128.42;
    race.sunT = 0.95;
    race.shotCam = 'chase';
    const totals = [128.42, 129.15, 130.88, 132.4];
    const bests = [41.05, 41.6, 42.3, 42.9];
    race.cars.forEach((car, i) => {
      placeCar(race, car, 0.02 * L, 4, 0);
      car.finished = true;
      car.finishTime = totals[i];
      car.bestLap = bests[i];
      car.lapTimes = [totals[i] / 3 + 0.4, totals[i] / 3 - 0.2, totals[i] / 3 - 0.2];
      car.progress = 3 * L + (3 - i) * 8;
    });
    // Player wins by 0.7s.
    race.cars[0].progress = 3 * L + 24;
    const order = standings(race);
    race.results = {
      rows: order.map(({ car, pos }) => ({
        pos, name: car.def.name, color: car.def.color,
        total: car.finishTime, bestLap: car.bestLap,
        laps: car.lapTimes, isPlayer: car.isPlayer,
      })),
      winner: null,
      playerRow: null,
      playerBest: race.player.bestLap,
      raceTime: race.time,
    };
    race.results.winner = race.results.rows[0];
    race.results.playerRow = race.results.rows.find((r) => r.isPlayer);
    return;
  }

  // Unknown shot name: fall back to the cover.
  applyShot(race, 'cover', seed);
}

export { TOTAL_LAPS };
