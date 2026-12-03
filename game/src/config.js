// SENJA GP — every tuning number, colour and car in one place.
// The race world is ~3400 x 2400 units; the camera follows the player and the
// renderer scales the 1280x720 view to the window, so no rule below depends on
// the screen size.

export const STEP = 1 / 60;
export const LAPS = 3;
export const CAR_COUNT = 6;

/** Track half-width in world units (asphalt is 92 wide). */
export const TRACK_HALF = 46;

/** Control points of Senja Circuit, a closed loop (clockwise, y grows down). */
export const TRACK_POINTS = [
  [400, 1900], // start/finish straight, heading +x
  [1000, 1900],
  [1600, 1880],
  [2200, 1800], // T1 approach
  [2700, 1650], // T1, fast right
  [3050, 1350], // right side, climbing
  [3150, 950],
  [3000, 600], // hairpin entry — "Jepit Senja"
  [2650, 420], // hairpin apex
  [2250, 480], // hairpin exit
  [1900, 700], // S-curves — "Ular"
  [1500, 550],
  [1100, 750],
  [700, 900], // left side, falling
  [450, 1250], // "Bulan" sweeper
  [500, 1650],
  [420, 1850], // chicane before the straight
];

/**
 * Control points of Fajar Circuit: a longer, faster loop for the second
 * track — a long main straight, a double-apex right-hander, a true hairpin
 * ("Tikungan Fajar", a ~90° reversal), a flowing S and a slow final corner.
 * Lap ~9.700 units, about a third longer than Senja, so three laps feel
 * like a race instead of a sprint.
 */
export const FAJAR_POINTS = [
  [450, 2080], // start/finish straight, heading +x
  [1150, 2080],
  [1850, 2050],
  [2500, 1950], // fast kink right
  [3000, 1740],
  [3250, 1400], // right side, climbing
  [3280, 1000],
  [3100, 660], // double-apex entry
  [2700, 460], // double-apex
  [2250, 400], // top run, heading west
  [1950, 400], // notch mouth — "Tikungan Fajar"
  [1880, 620], // notch down
  [1920, 860], // notch bottom, the sharpest point on the loop
  [2120, 880], // notch bottom
  [2180, 640], // notch up
  [2120, 420], // notch exit, back onto the top run
  [1650, 400], // top run west
  [1150, 430],
  [750, 620], // top-left
  [480, 950], // left side, falling
  [380, 1350],
  [420, 1700],
  [450, 1950], // back onto the straight
];

/** The circuits on the menu, in order. */
export const TRACKS = [
  { name: 'Senja Circuit', points: TRACK_POINTS, tagline: 'Out-brake them into Jepit Senja. Hold the drift through Ular. Win the straight.' },
  { name: 'Fajar Circuit', points: FAJAR_POINTS, tagline: 'Brake late into Tikungan Fajar. Thread the double-apex. Win the straight.' },
];

/** The six cars: name, colour, number and how each one drives.
 *  The accel floor is 446 (was 420): on twisty Fajar the tail cars lost
 *  ~5 s purely from corner-exit acceleration — every braking zone
 *  re-opened the gap the straight could not close, because top speed is
 *  capped by the physics and the rubber band cannot push a car past it.
 *  Tightening the accel spread (446–462, was 420–462) keeps the cars
 *  distinct (top speed still spans 532–560) while the field stays
 *  inside ~3 s on both tracks (measured in the sim, seeds 0–3).
 *  Two more targeted floors, found by per-lap timing (diag-laps):
 *  KOMET lost a steady ~1.2 s/lap on Fajar, not in one incident — its
 *  steer 0.98 (lowest) and grip 1.01 could not hold the line through
 *  Fajar's long corners, so it went wide every time; steer 1.03 and
 *  grip 1.04 fix the cornering while its top speed 552 stays its
 *  identity (the straight-line car). LUMBA lost the same ~1.2 s/lap
 *  from the opposite side — the lowest top speed (540) AND the lowest
 *  accel together, slow on Fajar's long straights and slow out of its
 *  corners; top speed 548 and accel 452 fix the combination while it
 *  stays the balanced car. */
export const CARS = [
  { name: 'SENJA', color: '#ff7a1a', dark: '#c25a08', number: 7, topSpeed: 560, accel: 462, grip: 1.04, steer: 1.05 },
  { name: 'KOMET', color: '#e63946', dark: '#a82633', number: 11, topSpeed: 552, accel: 446, grip: 1.04, steer: 1.03 },
  { name: 'LUMBA', color: '#2ec4b6', dark: '#1d8a80', number: 23, topSpeed: 548, accel: 452, grip: 1.04, steer: 1.03 },
  { name: 'ANGIN', color: '#f4d35e', dark: '#b89b2e', number: 5, topSpeed: 536, accel: 448, grip: 1.02, steer: 1.05 },
  { name: 'PELANGI', color: '#9b5de5', dark: '#6d34ad', number: 31, topSpeed: 546, accel: 446, grip: 1.01, steer: 1.0 },
  { name: 'ARUNIKA', color: '#4cc9f0', dark: '#2a86a8', number: 88, topSpeed: 532, accel: 450, grip: 1.06, steer: 1.02 },
];

export const PLAYER_INDEX = 0;

/** Physics: 1 world unit = 0.5 m, so display km/h = speed * 0.45. */
export const CAR = {
  length: 34,
  width: 18,
  radius: 15,
  brake: 760,
  reverseMax: 130,
  drag: 0.00045,
  offTrackDrag: 0.004,
  offTrackAccel: 0.42,
  driftGrip: 0.18,
  steerRate: 2.5,
};

export const VIEW = { width: 1280, height: 720 };

export const PALETTE = {
  backdrop: '#14101f',
  grass: '#1d4a33',
  grassDark: '#173d2a',
  grassLight: '#256040',
  asphalt: '#3a3f4a',
  asphaltEdge: '#2b2f38',
  kerbRed: '#d64545',
  kerbWhite: '#f2ede4',
  line: '#f2ede4',
  startLine: '#ffffff',
  text: '#f5efe4',
  muted: '#b9b3a6',
  accent: '#ff7a1a',
  gold: '#f4d35e',
  panel: '#1c1626',
  panelEdge: '#ff7a1a',
  smoke: 'rgba(220,220,220,0.55)',
  dust: 'rgba(190,170,130,0.5)',
  spark: '#ffd166',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'senja-gp.best-lap';
