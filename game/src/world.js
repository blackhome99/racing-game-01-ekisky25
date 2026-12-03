// The race itself: the grid, the laps, the positions, the clock and the
// results. No drawing and no browser in it — step() advances one fixed step
// and returns what happened as bit flags, so the caller can react without the
// world knowing about screens or sound.
import { CAR_COUNT, CARS, LAPS, PLAYER_INDEX, TRACKS } from './config.js';
import { buildTrack } from './track.js';
import { collideCars, createCar, stepCar } from './physics.js';
import { driveAi } from './ai.js';

export const EVENT_LAP = 1;
export const EVENT_FINAL_LAP = 2;
export const EVENT_FINISH = 4;
export const EVENT_SCRAPE = 8;

const GRID_ROW = 44;

/** A skid mark or a puff of smoke/dust, fading over its life. */
function makeMark(x, y, heading, kind) {
  return { x, y, heading, kind, life: kind === 'tyre' ? 1 : 1.0, max: kind === 'tyre' ? 1 : 1.0 };
}

export function createRace(random, trackIndex = 0, solo = false) {
  const trackDef = TRACKS[trackIndex] || TRACKS[0];
  const track = buildTrack(trackDef.points, trackDef.name, trackDef.tagline);
  const cars = [];
  const carCount = solo ? 1 : CAR_COUNT;
  const state = {
    cars,
    lap: 1,
    position: carCount,
    raceTime: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    finished: false,
    results: null,
    marks: [],
    particles: [],
    countdown: 0,
    shotZoom: null,
  };

  /** Place every car on the grid, the player last, nose on the start line. */
  function reset() {
    cars.length = 0;
    state.marks.length = 0;
    state.particles.length = 0;
    const start = track.samples[0];
    const bx = -start.ty;
    const by = start.tx;
    for (let i = 0; i < carCount; i += 1) {
      const row = Math.floor(i / 2);
      const side = i % 2 === 0 ? -1 : 1;
      const back = 30 + row * GRID_ROW;
      const x = start.x - start.tx * back + bx * side * 26;
      const y = start.y - start.ty * back + by * side * 26;
      const heading = Math.atan2(start.ty, start.tx);
      // Player starts at the back of the grid: the fight is through the field.
      // In time trial there is no field — the one car on the grid is the player.
      const spec = solo ? CARS[PLAYER_INDEX] : CARS[i === carCount - 1 ? PLAYER_INDEX : (i % (CARS.length - 1)) + 1];
      const car = createCar(spec, x, y, heading);
      // The marker must sit where the car really is — behind the line, not
      // on it. Forcing it to 0 made the first crossing look like the race
      // start instead of the end of lap 1, so the race ran four laps and the
      // lap counter read one behind (verified in the sim: finishes at ~78 s
      // for a 3-lap race, LAP 2/3 shown while actually on lap 3).
      const step = track.length / track.samples.length;
      car.sample = Math.round((track.length - back) / step) % track.samples.length;
      car.progress = track.samples[car.sample].s;
      car.isPlayer = solo ? true : i === carCount - 1;
      cars.push(car);
    }
    state.lap = 1;
    state.position = carCount;
    state.raceTime = 0;
    state.lapStart = 0;
    state.lapTimes = [];
    state.bestLap = null;
    state.finished = false;
    state.results = null;
    state.countdown = 0;
  }

  function totalProgress(car) {
    return (car.lapsDone || 0) * track.length + car.progress;
  }

  function rankCars() {
    const order = [...cars].sort((a, b) => totalProgress(b) - totalProgress(a));
    return order;
  }

  function finishRace() {
    state.finished = true;
    const lapLength = track.length;
    // Every car's projected finish: its real time, or the first finisher's
    // time plus the seconds it still needs to cover the road left. Rank by
    // that projection, so a car sitting a tenth from the line is not shown
    // behind cars that finished seconds after it would have (on Fajar the
    // old finishers-first order once showed a 5th-place car at +0.0s).
    const firstFinish = Math.min(...cars.filter((c) => c.finishTime !== undefined).map((c) => c.finishTime));
    const projected = cars.map((car) => {
      let time;
      if (car.finishTime !== undefined) {
        time = car.finishTime;
      } else {
        const remaining = Math.max(0, LAPS * lapLength - totalProgress(car));
        const eta = remaining / Math.max(120, Math.abs(car.speed) || 120);
        time = firstFinish + eta;
      }
      return { car, time };
    });
    projected.sort((a, b) => a.time - b.time);
    const winnerTime = projected[0].time;
    state.results = projected.map(({ car, time }, i) => ({
      name: car.spec.name,
      number: car.spec.number,
      color: car.spec.color,
      isPlayer: !!car.isPlayer,
      place: i + 1,
      time,
      gap: i === 0 ? null : time - winnerTime,
      bestLap: car.bestLap || null,
    }));
  }

  /**
   * One fixed step. `drive` is the player's input; the rivals drive
   * themselves. `running` is false during the countdown, so the cars hold
   * still on the grid. Returns event flags.
   */
  function step(dt, drive, running) {
    let events = 0;
    if (!running || state.finished) return events;
    state.raceTime += dt;
    const player = cars.find((c) => c.isPlayer);

    for (const car of cars) {
      const input = car.isPlayer ? drive : driveAi(car, track, totalProgress(player), dt, random);
      stepCar(car, input, dt, track);
      // Lap crossing: the car's progress wrapped past the start line while
      // moving forwards. The FIRST crossing is the race start, not a lap:
      // the grid sits just behind the line, so it only starts the clock.
      if (car.prevProgress !== undefined) {
        const wrapped = car.progress < track.length * 0.1 && car.prevProgress > track.length * 0.9;
        if (wrapped && car.speed > 0) {
          if (!car.started) {
            car.started = true;
            if (car.isPlayer) state.lapStart = state.raceTime;
          } else {
            car.lapsDone = (car.lapsDone || 0) + 1;
            if (car.lapsDone === LAPS) {
              // This car is done: its time is now, whatever place it holds.
              car.finishTime = state.raceTime;
            }
            if (car.isPlayer) {
              const lapTime = state.raceTime - state.lapStart;
              state.lapTimes.push(lapTime);
              state.lapStart = state.raceTime;
              if (state.bestLap === null || lapTime < state.bestLap) state.bestLap = lapTime;
              if (car.lapsDone === LAPS) {
                events |= EVENT_FINISH;
                finishRace();
              } else if (car.lapsDone === LAPS - 1) {
                events |= EVENT_FINAL_LAP;
                state.lap = LAPS;
              } else {
                events |= EVENT_LAP;
                state.lap = car.lapsDone + 1;
              }
            }
          }
        }
      }
      car.prevProgress = car.progress;
      // Tyre marks and smoke while sliding, dust in the grass. A hard slide
      // throws a puff most steps (a second while properly sideways) so the
      // cloud reads at a glance — one wisp every other step did not. The
      // puffs land with a little scatter and stay small, or they merge
      // into one solid white tube behind the car (v2's first drift frames).
      if (car.slip > 0.35 && Math.abs(car.speed) > 140) {
        state.marks.push(makeMark(car.x, car.y, car.heading, 'tyre'));
        if (state.marks.length > 700) state.marks.shift();
        if (random() < 0.6) {
          state.particles.push(makeMark(car.x + (random() - 0.5) * 20, car.y + (random() - 0.5) * 20, car.heading, 'smoke'));
        }
        if (car.slip > 0.5 && random() < 0.4) state.particles.push(makeMark(car.x + (random() - 0.5) * 20, car.y + (random() - 0.5) * 20, car.heading, 'smoke'));
      } else if (car.offTrack && Math.abs(car.speed) > 120 && random() < 0.3) {
        state.particles.push(makeMark(car.x, car.y, car.heading, 'dust'));
      }
      if (car.scrape) events |= EVENT_SCRAPE;
    }

    // Car-to-car bumps.
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) collideCars(cars[i], cars[j]);
    }

    // Fade the marks and puffs. Tyre marks linger (a drift reads by the
    // black arcs it leaves behind); smoke clears faster.
    for (let i = state.marks.length - 1; i >= 0; i -= 1) {
      state.marks[i].life -= dt * 0.08;
      if (state.marks[i].life <= 0) state.marks.splice(i, 1);
    }
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      state.particles[i].life -= dt * 1.0;
      if (state.particles[i].life <= 0) state.particles.splice(i, 1);
    }

    const order = rankCars();
    state.position = order.indexOf(player) + 1;
    return events;
  }

  reset();
  return { state, track, reset, step, rankCars };
}
