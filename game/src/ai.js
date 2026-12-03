// The five rivals: each one chases a point ahead on the racing line, brakes
// early for the corners it can see coming, and drives a little differently —
// one is quickest down the straight, one brakes latest, one never slides.
// A gentle rubber band keeps the field close: a rival ahead of the player
// eases off a touch, one behind pushes a touch harder, never more than 4%.
import { sampleAhead } from './track.js';

/** How far ahead, in world units, a driver looks for its steering target. */
function lookAhead(car) {
  return 110 + Math.abs(car.speed) * 0.42;
}

/**
 * The fastest speed a corner of sharpness `curve` allows. `curve` is the
 * angle between tangents `arc` units apart, so the corner's radius is about
 * arc / curve and the speed is sqrt(lateral grip * radius). The grip
 * constant is 300, not the 430 the physics would allow: the 10-sample
 * curve metric under-reads long sharp turns (Fajar's notch reads 0.29
 * while the closing chicane reads 2.63), so at 430 the cars entered the
 * notch at near top speed, could not hold the line, and spent ~46% of
 * the race in the grass — the Fajar tail spread to +5.2 s on who cut
 * worst, not who drove fastest. At 300 the cars brake properly for the
 * sharp corners, stay on the asphalt, and the field stays tight.
 */
function cornerSpeed(curve, arc) {
  if (curve < 0.02) return Infinity;
  return Math.sqrt(300 * arc / curve);
}

export function driveAi(car, track, playerProgress, dt, random) {
  const spec = car.spec;
  // Racing line: the centreline, with a small personal offset that weaves
  // quickly, so the rivals do not sit in a single file. The weave is
  // FAST (±8 units, a full cycle every ~314 units) and small on purpose:
  // a slow, wide weave (±16 over ~1,570 units) resonated with the track
  // and made one car systematically slow — SENJA lost 4 seconds a race on
  // Fajar purely from its wobble phase (verified by swapping numbers).
  const wobble = Math.sin(car.progress * 0.02 + spec.number) * 8;
  const ahead = sampleAhead(track, car.sample, lookAhead(car));
  // Target point: ahead sample, shifted sideways by the wobble.
  const nx = -ahead.ty;
  const ny = ahead.tx;
  const px = ahead.x + nx * wobble;
  const py = ahead.y + ny * wobble;
  const wantAngle = Math.atan2(py - car.y, px - car.x);
  let diff = wantAngle - car.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.2));

  // Brake early: scan the corner ahead inside the braking distance.
  // The sharpness is measured over 10 samples, so the arc is 10 sample steps.
  const arc = 10 * (track.length / track.samples.length);
  let targetSpeed = spec.topSpeed;
  const scan = sampleAhead(track, car.sample, 60 + Math.abs(car.speed) * 0.55);
  const cs = cornerSpeed(scan.curve, arc);
  if (cs < targetSpeed) targetSpeed = cs;
  // And the corner right under the nose, in case the scan missed it.
  const here = cornerSpeed(track.samples[car.sample].curve, arc);
  if (here < targetSpeed) targetSpeed = here;

  // Rubber band: stay near the player, never run away with the race.
  // The band is a little stronger than v1's ±6% — the longer, twistier
  // Fajar circuit spreads the field more, and the band is what keeps the
  // whole field inside a couple of seconds on either track. (A stronger
  // ±15% band was tried and REJECTED: it made the tail slower, not
  // faster — boosted cars entered corners past the grip limit, went wide
  // into the grass and lost more than the boost gave. The band must stay
  // inside what the corners allow; the field is tightened by the specs
  // instead, see config.js.)
  const gap = playerProgress - car.progress;
  const band = 1 + Math.max(-0.08, Math.min(0.08, gap / 5000));
  targetSpeed *= band;

  // A little human wobble in the steering, seeded so it replays.
  const jitter = (random() - 0.5) * 0.06;
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 12 ? 1 : 0;
  return { throttle, brake, steer: Math.max(-1, Math.min(1, steer + jitter)), handbrake: false };
}
