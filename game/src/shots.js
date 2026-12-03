// The screenshot scenes behind ?shot=start|race|drift|finish. Each one plays
// the real race forward from a fresh grid for a fixed amount of time, steered
// by the same pure-pursuit driver the rivals use, so the frame is what a real
// race looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { driveAi } from './ai.js';
import { EVENT_FINISH } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const RACE_SECONDS = 24;
/** The race shot is staged mid-lap two, when the field is spread and the
 * player is up to speed — on the longer Fajar lap that is 45 seconds in. */
function raceSeconds(track) {
  return track.length > 8000 ? 45 : RACE_SECONDS;
}
const LIMIT_SECONDS = 600;

/**
 * Set `race` to the named scene and return the screen to draw over it and the
 * best lap to show. `race` is the object createRace returns.
 */
export function stageShot(name, race, random) {
  const { state, track } = race;
  race.reset();
  if (name !== 'race' && name !== 'drift' && name !== 'finish') {
    // Title: the grid as it stands, the whole track behind it.
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const player = state.cars.find((c) => c.isPlayer);
  let handbrake = false;
  let handbrakeUntil = -1;
  let steps = 0;
  // Hold the slide for a moment before freezing the frame: the drift reads
  // by the tyre marks and smoke behind the car, and those only build up
  // after a second of sliding. The handbrake engages late (12 samples
  // before the apex, not 30) so the slide starts at the corner entry, not
  // on the straight — v2's first drift frame caught the straight approach
  // and showed no slide at all — and it stays on ~2.2 s through the
  // corner, so the frame freezes mid-slide with the trail behind the car.
  // (Breaking on the apex pass cut the slide short at ~0.5 s; and the
  // slide itself needs ~0.6 s to build past slip 0.3, so the hold has to
  // outlast the build-up plus the 45-step freeze window. A longer freeze
  // window (60 steps, tried in v3) lets the car slide clean off the
  // asphalt before the frame is taken — the drift then reads as losing
  // control into the grass, not as a slide on the road.)
  let slideSteps = 0;
  const SLIDE_HOLD = 45;
  // The drift shot zooms tight on the player: at the normal zoom the car
  // is ~13 px and no slide is readable. v3 tightens it a touch more
  // (1.02, was 0.95) so the car, its angle and the smoke all fill the
  // frame — the pack behind still reads at the frame edge.
  state.shotZoom = name === 'drift' ? 1.02 : null;
  // The drift scene runs until the slide happens (the drift corner is
  // mid-lap); the race scene is a fixed time; the finish runs the whole race.
  const limit = name === 'finish' ? LIMIT_SECONDS : name === 'drift' ? LIMIT_SECONDS : raceSeconds(track);
  while (steps < limit / STEP) {
    // Drift scene: hold the handbrake through the hairpin, where the track
    // is sharpest, so the frame shows the slide and the tyre marks behind
    // it. The handbrake latches on ~1.2 s once the corner is close — it
    // does not let go at the apex, or the slide ends before it paints.
    if (name === 'drift') {
      const distToHairpin = (track.drift - player.sample + track.samples.length) % track.samples.length;
      if (handbrakeUntil < 0 && distToHairpin < 12 && Math.abs(player.speed) > 200) {
        handbrakeUntil = steps + 132;
      }
      handbrake = steps <= handbrakeUntil;
    }
    // The autopilot chases the leader, so it never eases off on purpose.
    // In the drift window the staging driver holds full lock into the
    // corner: the autopilot's partial steer never builds enough slip for
    // the drift to read (measured max 0.17 at steer -0.7).
    const leader = race.rankCars()[0];
    const leaderProgress = (leader.lapsDone || 0) * track.length + leader.progress;
    const drive = driveAi(player, track, leaderProgress, STEP, random);
    drive.handbrake = handbrake;
    if (handbrake) drive.steer = drive.steer >= 0 ? 1 : -1;
    const events = race.step(STEP, drive, true);
    steps += 1;
    if (name === 'drift') {
      // The slide reads mid-corner, with the marks behind the car — after
      // the slide has run long enough to paint them. Never run on to the
      // results screen.
      if (player.slip > 0.3 && handbrake) slideSteps += 1;
      else slideSteps = 0;
      if ((slideSteps >= SLIDE_HOLD) || (events & EVENT_FINISH)) break;
    }
    if (name === 'finish' && (events & EVENT_FINISH)) break;
    if (name === 'race' && steps * STEP >= raceSeconds(track)) break;
  }
  const over = state.finished;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: state.bestLap || 0 };
}
