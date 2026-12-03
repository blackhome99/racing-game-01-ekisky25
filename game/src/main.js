// Boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens: title,
// countdown, play, paused and results.
//
// ?seed=N fixes the rivals' wobble. ?shot=start|race|drift|finish (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP, TRACKS } from './config.js';
import { createRandom } from './random.js';
import { createRace, EVENT_FINAL_LAP, EVENT_FINISH, EVENT_LAP } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;
/** The lights: 3 seconds of countdown, then the field is released. */
const COUNTDOWN_SECONDS = 3;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
// ?track=1 picks Fajar Circuit, ?mode=trial picks the solo time trial —
// the title screen offers the same choice with the arrow keys.
const trackParam = Number.parseInt(params.get('track') ?? '', 10);
const startTrack = Number.isInteger(trackParam) && trackParam >= 0 && trackParam < TRACKS.length ? trackParam : 0;
const startSolo = params.get('mode') === 'trial';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
let trackIndex = startTrack;
let solo = startSolo;
let race = createRace(random, trackIndex, solo);
let renderer = createRenderer(canvas, race.track);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race, random);
  let painted = 0;
  function paint() {
    renderer.draw(race.state, scene.screen, scene.best, null, 0);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let countdown = 0;
  let banner = null;
  let bannerUntil = 0;

  // Screen readers (and anyone watching the page's text) hear the screen
  // changes and each lap.
  function announce(message) {
    status.textContent = message;
  }

  function showBanner(text, seconds) {
    banner = { text };
    bannerUntil = performance.now() / 1000 + seconds;
  }

  function startRace() {
    race.reset();
    countdown = COUNTDOWN_SECONDS;
    screen = SCREEN_COUNTDOWN;
    audio.unlock();
    audio.countdown();
    announce('Senja GP. Lights out in 3 seconds.');
  }

  function endRace() {
    screen = SCREEN_OVER;
    const playerBest = race.state.bestLap;
    if (playerBest && (best === 0 || playerBest < best)) {
      best = playerBest;
      saveBest(best);
    }
    audio.finish();
    const place = race.state.results?.find((r) => r.isPlayer)?.place;
    announce(solo
      ? `Time trial complete. Best lap ${race.state.bestLap?.toFixed(3) ?? '--'}.`
      : `Race over. You finished ${place}. Best lap ${race.state.bestLap?.toFixed(3) ?? '--'}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (screen === SCREEN_TITLE) {
      // Arrow keys pick the circuit and the mode before the race starts.
      let changed = false;
      for (const key of input.takeMenu()) {
        if (key === 'arrowleft' || key === 'arrowright') {
          trackIndex = (trackIndex + (key === 'arrowright' ? 1 : TRACKS.length - 1)) % TRACKS.length;
          changed = true;
        } else if (key === 'arrowup' || key === 'arrowdown') {
          solo = !solo;
          changed = true;
        }
      }
      if (changed) {
        race = createRace(random, trackIndex, solo);
        renderer.setTrack(race.track);
        announce(`${race.track.name}. ${solo ? 'Time trial, solo against the clock.' : 'Race, six cars, three laps.'}`);
      }
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startRace();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step(dt) {
    if (screen === SCREEN_COUNTDOWN) {
      countdown -= dt;
      if (countdown <= 0) {
        screen = SCREEN_PLAY;
        showBanner('GO!', 1);
        announce('Go! Race on.');
      }
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const events = race.step(dt, input.drive(), true);
    if (events & EVENT_LAP) {
      showBanner(`LAP ${race.state.lap}`, 2);
      announce(`Lap ${race.state.lap}.`);
    } else if (events & EVENT_FINAL_LAP) {
      showBanner('FINAL LAP', 2.5);
      announce('Final lap.');
    } else if (events & EVENT_FINISH) {
      endRace();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
        step(STEP);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    if (banner && now / 1000 > bannerUntil) banner = null;
    const player = race.state.cars.find((c) => c.isPlayer);
    audio.engine(Math.min(1, Math.abs(player.speed) / 560), player.slip > 0.35);
    renderer.draw(race.state, screen, best, banner, Math.max(0, countdown));
  }

  // Leaving the tab pauses a running race rather than letting the field drive unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce(`Senja GP. ${race.track.name}, ${solo ? 'time trial.' : 'six cars, three laps.'} Press Space or click to race.`);
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
