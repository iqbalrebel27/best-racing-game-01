// Ember GP — tuning constants, car roster, track definitions and palette.
// One job: the numbers that make the game play the way the design promises.
// Units: world units are roughly metres; speeds are units per second.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const TOTAL_LAPS = 3;
export const MAX_SPEED_KMH = 248; // display scale: top speed reads ~248 km/h

// --- palette: golden-hour dusk, 60-30-10 (burnt sand / ember / deep teal) ---
export const PALETTE = {
  sand: '#c98d4e',
  sandDark: '#a06a35',
  ember: '#ff7a1a',
  emberSoft: '#ffb347',
  teal: '#0e3a3f',
  tealDeep: '#082226',
  asphalt: '#3a3f46',
  asphaltDark: '#2e333a',
  kerbRed: '#d8443c',
  kerbWhite: '#f2ede2',
  grass: '#7a6a3f',
  hud: '#fff3df',
  hudDim: '#ffd9a0',
};

// --- cars: three selectable, one AI-only rival (Vex) ---
// topSpeed in world units/s; accel in units/s^2; grip is a multiplier on the
// friction-circle budget; driftBoost scales how fast a slide charges boost.
// The `bar` ratings (0–5) are what the car-select menu draws.
export const CARS = [
  {
    id: 'komet', name: 'KOMET', tag: 'Balanced dart',
    color: '#ff7a1a', accent: '#ffd23e', silhouette: 'dart',
    topSpeed: 322, accel: 152, grip: 1.0, driftBoost: 1.0, steer: 1.0,
    bar: { speed: 3, accel: 3, grip: 3, drift: 3 },
    blurb: 'The all-rounder. Quick everywhere, surprises nowhere.',
  },
  {
    id: 'sideswipe', name: 'SIDESWIPE', tag: 'Drift coupe',
    color: '#19b8a6', accent: '#8ff5e4', silhouette: 'coupe',
    topSpeed: 306, accel: 168, grip: 0.82, driftBoost: 1.4, steer: 1.12,
    bar: { speed: 3, accel: 4, grip: 2, drift: 5 },
    blurb: 'Loose tail, huge boost. Slide it and the corner pays you back.',
  },
  {
    id: 'ironhide', name: 'IRONHIDE', tag: 'Grippy hauler',
    color: '#5b7fa6', accent: '#cfe6ff', silhouette: 'hauler',
    topSpeed: 346, accel: 122, grip: 1.16, driftBoost: 0.8, steer: 0.9,
    bar: { speed: 5, accel: 2, grip: 5, drift: 2 },
    blurb: 'Slow to wake, fastest at full chat. Brake late, hold the line.',
  },
  {
    id: 'vex', name: 'VEX', tag: 'AI rival only',
    color: '#9b5de5', accent: '#e3c8ff', silhouette: 'needle',
    topSpeed: 314, accel: 150, grip: 1.0, driftBoost: 1.0, steer: 1.0,
    bar: { speed: 3, accel: 3, grip: 3, drift: 3 },
    blurb: 'The violet needle. Only ever shows up as a rival.',
  },
];

// --- tracks: closed Catmull-Rom control loops (world units) ---
// Ember Loop: a lightning-bolt loop with one hairpin and an S at the bottom.
// Canyon Serpent: a technical double-S with a corkscrew kink.
export const TRACKS = [
  {
    id: 'ember',
    name: 'EMBER LOOP',
    blurb: 'Fast. One hairpin, one S — brake early, boost out.',
    width: 17,
    points: [
      [0, 300], [220, 300], [380, 262], [462, 142], [432, -38],
      [472, -178], [382, -282], [262, -302], [182, -222], [122, -122],
      [-38, -162], [-222, -202], [-362, -122], [-422, 38], [-362, 202],
      [-202, 262],
    ],
  },
  {
    id: 'canyon',
    name: 'CANYON SERPENT',
    blurb: 'Technical. A double-S that punishes the greedy line.',
    width: 16,
    points: [
      [0, 300], [242, 292], [402, 202], [422, 62], [302, -18],
      [142, -58], [42, -182], [-122, -262], [-302, -242], [-402, -122],
      [-362, 18], [-222, 82], [-122, 202],
    ],
  },
];

// Checkpoints as fractions of lap length — placed on straights so a car
// slightly wide still counts, but a course-cut across the infield misses.
export const CHECKPOINTS = [0.25, 0.5, 0.75];

// Rubber-band window: an AI rival's pace factor is clamped to this range,
// scaled by its gap to the player (see ai.js).
export const RUBBER_MIN = 0.86;
export const RUBBER_MAX = 1.14;

// Sun position per lap (0..1 across the race): the sun visibly drops and the
// palette warms as laps pass — laps feel like time passing.
export const SUN_HEIGHT = [0.34, 0.26, 0.17];
