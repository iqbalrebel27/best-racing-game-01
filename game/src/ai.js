// Ember GP — AI drivers: pure-pursuit steering down the racing line, with
// corner-speed judgement and a rubber band that keeps the field close.
// One job: decide throttle, brake, steer and drift for one rival.

import { curvatureAhead, pointAt } from './tracks.js';
import { RUBBER_MAX, RUBBER_MIN } from './config.js';

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/**
 * Build one AI input for this frame.
 * `playerProgress` is the player's continuous race distance; the rubber band
 * scales the rival's target speed by its gap to the player so nobody runs
 * away with the race — and on the last lap every rival pushes a little
 * harder, so the finish stays tense.
 */
export function aiInput(car, track, playerProgress) {
  const def = car.def;
  const spd = Math.abs(car.speed);

  // Rubber band: ahead of the player -> ease off; behind -> push.
  const gap = playerProgress - car.progress;
  let pace = 1 + gap / 520;
  pace = Math.max(RUBBER_MIN, Math.min(RUBBER_MAX, pace));
  if (car.lap >= 3) pace = Math.min(1.18, pace + 0.04); // last-lap push

  // Look ahead down the track: the further ahead, the faster we go.
  const look = 20 + spd * 0.42;
  const target = pointAt(track, car.s + look);
  const wantHeading = Math.atan2(target.y - car.y, target.x - car.x);
  let steer = angleDiff(car.heading, wantHeading) / 0.3;
  steer = Math.max(-1, Math.min(1, steer));

  // Corner speed: read the curvature ahead and brake early for it — the
  // same discipline the friction circle rewards in the player.
  const curve = curvatureAhead(track, car.s, 130);
  const cornerSpeed = curve > 0.0045 ? 150 : curve > 0.0028 ? 205 : def.topSpeed;
  const targetSpeed = Math.min(def.topSpeed, cornerSpeed) * pace;

  let throttle = 0;
  let brake = 0;
  if (spd < targetSpeed) throttle = 1;
  else if (spd > targetSpeed + 12) brake = 1;

  // Drift the tight corners: a little wobble keeps the line human.
  const drift = curve > 0.0042 && spd > 170 && Math.abs(steer) > 0.45;
  return { throttle, brake, steer, drift };
}
