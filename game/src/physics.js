// One car's motion: an arcade model with a velocity vector of its own, so a
// car can slide. The engine pushes along the heading, the tyres kill sideways
// speed — slowly when the handbrake is down, which is what a drift is — and
// grass drags everything down. No wall clock, no randomness: the same inputs
// always give the same race.
import { CAR, TRACK_HALF } from './config.js';
import { locate } from './track.js';

/**
 * A car: x, y, heading (radians), vx, vy, speed along the heading, plus the
 * per-frame feel values the renderer reads (slip, offTrack, scraping).
 */
export function createCar(spec, x, y, heading) {
  return {
    spec,
    x, y, heading,
    vx: 0, vy: 0,
    speed: 0,
    steer: 0,
    slip: 0,
    offTrack: false,
    scrape: 0,
    sample: 0,
    progress: 0,
  };
}

/**
 * One fixed step. `drive` is { throttle 0..1, brake 0..1, steer -1..1,
 * handbrake bool }. Returns nothing; the car's fields are updated in place.
 */
export function stepCar(car, drive, dt, track) {
  const spec = car.spec;
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  // Speed along the heading, and sideways speed the tyres must kill.
  let forward = car.vx * fx + car.vy * fy;
  let lateral = -car.vx * fy + car.vy * fx;

  const loc = locate(track, car.x, car.y, car.sample);
  // The sample is the car's mile-marker: it only ever moves a couple of
  // samples per step (a car covers ~9 units per step, a sample is ~18).
  // The track folds back near itself where it closes, so a raw nearest-
  // sample lookup can jump from the last samples to the first ones and fake
  // a lap. Gate the step by the car's real motion along the track: while it
  // drives forwards the marker can only advance, so a shove off the road
  // next to the line can never flip it backwards across the line and fake
  // another crossing. (Verified in the sim: without this, a car bumped into
  // the grass by the line got a free lap.)
  const n = track.samples.length;
  const s0 = track.samples[car.sample];
  const along = car.vx * s0.tx + car.vy * s0.ty;
  let delta = loc.index - car.sample;
  if (delta > n / 2) delta -= n;
  if (delta < -n / 2) delta += n;
  if (along >= 0) delta = Math.max(0, Math.min(2, delta));
  else delta = Math.max(-2, Math.min(0, delta));
  car.sample = (car.sample + delta + n) % n;
  car.offTrack = loc.dist > TRACK_HALF;
  car.progress = track.samples[car.sample].s;

  // Engine and brakes.
  const accel = car.offTrack ? spec.accel * CAR.offTrackAccel : spec.accel;
  if (drive.throttle > 0) forward += accel * drive.throttle * dt;
  if (drive.brake > 0) {
    if (forward > 10) forward -= CAR.brake * drive.brake * dt;
    else forward -= accel * 0.5 * dt; // reverse, gently
  }
  // Drag: light on asphalt, heavy in the grass.
  const drag = CAR.drag * forward * Math.abs(forward) + (car.offTrack ? CAR.offTrackDrag * forward * Math.abs(forward) : 0);
  forward -= drag * dt;
  if (forward > spec.topSpeed) forward = spec.topSpeed;
  if (forward < -CAR.reverseMax) forward = -CAR.reverseMax;

  // Steering: sharper when slow, calmer when fast; the car only turns while it
  // moves, and backwards it steers the other way, as a real car does.
  const speedFactor = 1 / (1 + Math.abs(forward) / 260);
  const turn = drive.steer * CAR.steerRate * speedFactor * spec.steer;
  const headingBefore = car.heading;
  car.heading += turn * dt * (forward >= 0 ? 1 : -1) * Math.min(1, Math.abs(forward) / 60 + 0.2);
  car.steer = drive.steer;
  // Turning the nose swings it away from the velocity, which becomes
  // sideways speed: the car slides unless the tyres kill it. Without this
  // term the velocity followed the heading for free and steering could
  // never build slip at all — the handbrake drift was a no-op (measured
  // max slip 0.17, and that was only traffic bumps, not the slide).
  lateral -= forward * Math.sin(car.heading - headingBefore);

  // Grip: the handbrake (or grass) lets the sideways speed live, so the car
  // slides instead of turning — a drift. Otherwise the tyres eat it.
  const grip = drive.handbrake ? CAR.driftGrip : car.offTrack ? 0.55 : 1.0;
  const gripRate = 8 * grip * spec.grip;
  lateral *= Math.max(0, 1 - gripRate * dt);
  car.slip = Math.abs(lateral) / Math.max(1, Math.abs(forward) + Math.abs(lateral));

  // Rebuild the velocity from the new heading and the two components.
  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  car.vx = nfx * forward - nfy * lateral;
  car.vy = nfy * forward + nfx * lateral;
  car.speed = forward;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Scraping the track's edge throws sparks and costs speed.
  car.scrape = 0;
  if (loc.dist > TRACK_HALF + 6 && Math.abs(forward) > 120) {
    car.scrape = 1;
    car.speed *= 0.995;
  }
}

/** Push two overlapping cars apart and trade a little of their speed. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = CAR.radius * 2;
  if (dist === 0 || dist >= min) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const push = (min - dist) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.4;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
  }
}
