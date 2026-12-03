// Drawing only: the race state and the current screen in, pixels out. The
// track and the scenery are painted once onto a static layer at boot (grass,
// asphalt, kerbs, the checkered start line, trees, grandstands, floodlights),
// so each frame only draws the moving things: tyre marks, puffs, sparks, the
// cars, and the HUD. The camera follows the player, north-up, and pulls back
// a little as the speed rises so the speed reads in the frame.
import { CAR, CARS, FONT, LAPS, PALETTE, TRACK_HALF, VIEW } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

function fmtTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function createRenderer(canvas, initialTrack) {
  let track = initialTrack;
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const rand = createRandom(20261203);
  let staticLayer = null;
  let staticScale = 0.5;
  let staticOrigin = { x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? weight + ' ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  /** Paint the track and scenery once, onto an offscreen canvas. */
  function buildStatic() {
    const b = track.bounds;
    const margin = 1000;
    staticOrigin = { x: b.minX - margin, y: b.minY - margin };
    const w = Math.ceil((b.maxX - b.minX + margin * 2) * staticScale);
    const h = Math.ceil((b.maxY - b.minY + margin * 2) * staticScale);
    staticLayer = document.createElement('canvas');
    staticLayer.width = w;
    staticLayer.height = h;
    const g = staticLayer.getContext('2d');
    g.scale(staticScale, staticScale);
    g.translate(-staticOrigin.x, -staticOrigin.y);
    // Dusk grass.
    const grad = g.createLinearGradient(0, b.minY, 0, b.maxY);
    grad.addColorStop(0, '#2b5a44');
    grad.addColorStop(0.5, PALETTE.grass);
    grad.addColorStop(1, '#1a4430');
    g.fillStyle = grad;
    g.fillRect(b.minX - margin, b.minY - margin, b.maxX - b.minX + margin * 2, b.maxY - b.minY + margin * 2);
    for (let i = 0; i < 260; i += 1) {
      g.fillStyle = rand() < 0.5 ? PALETTE.grassDark : PALETTE.grassLight;
      g.globalAlpha = 0.25 + rand() * 0.3;
      g.beginPath();
      g.arc(b.minX + rand() * (b.maxX - b.minX), b.minY + rand() * (b.maxY - b.minY), 20 + rand() * 70, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // Asphalt: a dark edge, then the road, then the dashed centre line.
    const path = () => {
      g.beginPath();
      g.moveTo(track.samples[0].x, track.samples[0].y);
      for (let i = 1; i < track.samples.length; i += 1) g.lineTo(track.samples[i].x, track.samples[i].y);
      g.closePath();
    };
    g.lineJoin = 'round';
    g.lineCap = 'round';
    path();
    g.strokeStyle = PALETTE.asphaltEdge;
    g.lineWidth = TRACK_HALF * 2 + 10;
    g.stroke();
    path();
    g.strokeStyle = PALETTE.asphalt;
    g.lineWidth = TRACK_HALF * 2;
    g.stroke();
    // Kerbs on the sharp corners: alternating red and white blocks on both edges.
    for (let i = 0; i < track.samples.length; i += 1) {
      const s = track.samples[i];
      if (s.curve < 0.09) continue;
      const nx = -s.ty;
      const ny = s.tx;
      for (const side of [-1, 1]) {
        g.fillStyle = (Math.floor(i / 3) % 2 === 0) ? PALETTE.kerbRed : PALETTE.kerbWhite;
        g.fillRect(s.x + nx * side * (TRACK_HALF - 2) - 5, s.y + ny * side * (TRACK_HALF - 2) - 5, 10, 10);
      }
    }
    // Dashed centre line.
    g.setLineDash([26, 34]);
    path();
    g.strokeStyle = 'rgba(242,237,228,0.5)';
    g.lineWidth = 3;
    g.stroke();
    g.setLineDash([]);
    // Checkered start/finish line across the track at sample 0.
    const s0 = track.samples[0];
    const nx0 = -s0.ty;
    const ny0 = s0.tx;
    const cell = 9;
    for (let r = -5; r < 5; r += 1) {
      for (let c = -1; c < 2; c += 1) {
        const even = (r + c) % 2 === 0;
        g.fillStyle = even ? '#111111' : '#ffffff';
        const cx = s0.x + nx0 * r * cell + s0.tx * c * cell;
        const cy = s0.y + ny0 * r * cell + s0.ty * c * cell;
        g.save();
        g.translate(cx, cy);
        g.rotate(Math.atan2(s0.ty, s0.tx));
        g.fillRect(-cell / 2, -cell / 2, cell, cell);
        g.restore();
      }
    }
    // Trees away from the road, grandstands by the start straight, floodlights.
    for (let i = 0; i < 90; i += 1) {
      const x = b.minX + rand() * (b.maxX - b.minX);
      const y = b.minY + rand() * (b.maxY - b.minY);
      let near = false;
      for (let k = 0; k < track.samples.length; k += 24) {
        if (Math.hypot(track.samples[k].x - x, track.samples[k].y - y) < TRACK_HALF + 90) { near = true; break; }
      }
      if (near) continue;
      g.fillStyle = '#123324';
      g.beginPath();
      g.arc(x, y, 16 + rand() * 14, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#1d5c39';
      g.beginPath();
      g.arc(x - 4, y - 4, 10 + rand() * 10, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#241d33';
    g.fillRect(b.minX + 500, b.maxY - 130, 420, 60);
    g.fillStyle = '#ff7a1a';
    g.fillRect(b.minX + 500, b.maxY - 130, 420, 8);
    for (let i = 0; i < 24; i += 1) {
      g.fillStyle = i % 2 ? '#f4d35e' : '#e63946';
      g.fillRect(b.minX + 516 + i * 16, b.maxY - 112, 10, 22);
    }
    for (const [lx, ly] of [[b.minX + 200, b.minY + 200], [b.maxX - 200, b.minY + 200], [b.minX + 200, b.maxY - 200], [b.maxX - 200, b.maxY - 200]]) {
      g.fillStyle = '#2b2f38';
      g.fillRect(lx - 4, ly - 4, 8, 8);
      const glow = g.createRadialGradient(lx, ly, 4, lx, ly, 130);
      glow.addColorStop(0, 'rgba(255,214,102,0.20)');
      glow.addColorStop(1, 'rgba(255,214,102,0)');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(lx, ly, 130, 0, Math.PI * 2);
      g.fill();
    }
  }

  function drawMarks(state) {
    for (const mark of state.marks) {
      if (mark.kind !== 'tyre') continue;
      context.save();
      context.translate(mark.x, mark.y);
      context.rotate(mark.heading);
      // Softer than v2 (alpha 0.85, 56×6): the marks read as tyre rubber
      // on asphalt, not as black tape — still visible at a glance, and
      // they no longer dominate the smoke behind the car.
      context.globalAlpha = Math.max(0, mark.life) * 0.62;
      context.fillStyle = '#1a1a1a';
      context.fillRect(-24, -8, 48, 5);
      context.fillRect(-24, 3, 48, 5);
      context.restore();
    }
    context.globalAlpha = 1;
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      const a = Math.max(0, p.life / p.max);
      if (p.kind === 'smoke') {
        context.globalAlpha = a * 0.35;
        context.fillStyle = '#c9c2b8';
        context.beginPath();
        context.arc(p.x, p.y, 8 + (1 - a) * 12, 0, Math.PI * 2);
        context.fill();
      } else if (p.kind === 'dust') {
        context.globalAlpha = a * 0.45;
        context.fillStyle = '#beaa82';
        context.beginPath();
        context.arc(p.x, p.y, 7 + (1 - a) * 12, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  function drawCar(car, isPlayer) {
    const spec = car.spec;
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.heading);
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.beginPath();
    context.ellipse(2, 3, CAR.length / 2 + 2, CAR.width / 2 + 2, 0, 0, Math.PI * 2);
    context.fill();
    // Wheels (front pair steers with the car).
    context.fillStyle = '#101010';
    const wy = CAR.width / 2 - 2;
    for (const [wx, front] of [[-11, false], [11, true]]) {
      for (const side of [-1, 1]) {
        context.save();
        context.translate(wx, side * wy);
        if (front) context.rotate(car.steer * 0.35);
        context.fillRect(-6, -3, 12, 6);
        context.restore();
      }
    }
    // Body: nose, cabin, rear wing — a silhouette of its own.
    context.fillStyle = spec.color;
    context.beginPath();
    context.moveTo(CAR.length / 2, 0);
    context.lineTo(CAR.length / 2 - 8, -CAR.width / 2);
    context.lineTo(-CAR.length / 2 + 4, -CAR.width / 2);
    context.lineTo(-CAR.length / 2, -CAR.width / 2 + 4);
    context.lineTo(-CAR.length / 2, CAR.width / 2 - 4);
    context.lineTo(-CAR.length / 2 + 4, CAR.width / 2);
    context.lineTo(CAR.length / 2 - 8, CAR.width / 2);
    context.closePath();
    context.fill();
    // Rear wing and cabin.
    context.fillStyle = spec.dark;
    context.fillRect(-CAR.length / 2 - 1, -CAR.width / 2 - 2, 5, CAR.width + 4);
    context.fillStyle = '#20242e';
    context.beginPath();
    context.roundRect(-4, -6, 12, 12, 3);
    context.fill();
    // Number and, for the player, a gold stripe.
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(2, 0, 5.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#14141f';
    context.font = `bold 8px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(spec.number), 2, 0.5);
    if (isPlayer) {
      context.fillStyle = PALETTE.gold;
      context.fillRect(CAR.length / 2 - 14, -CAR.width / 2, 3, CAR.width);
    }
    context.restore();
    // Sparks where the car scrapes the edge.
    if (car.scrape) {
      context.fillStyle = PALETTE.spark;
      for (let i = 0; i < 5; i += 1) {
        context.fillRect(car.x + (Math.random() - 0.5) * 26, car.y + (Math.random() - 0.5) * 26, 3, 3);
      }
    }
  }

  function drawMinimap(state) {
    const box = { x: 24, y: VIEW.height - 168, w: 210, h: 144 };
    context.fillStyle = 'rgba(20,16,31,0.82)';
    context.beginPath();
    context.roundRect(box.x, box.y, box.w, box.h, 10);
    context.fill();
    const b = track.bounds;
    const sx = box.w / (b.maxX - b.minX);
    const sy = box.h / (b.maxY - b.minY);
    const scale = Math.min(sx, sy) * 0.92;
    const ox = box.x + (box.w - (b.maxX - b.minX) * scale) / 2;
    const oy = box.y + (box.h - (b.maxY - b.minY) * scale) / 2;
    const px = (x) => ox + (x - b.minX) * scale;
    const py = (y) => oy + (y - b.minY) * scale;
    context.strokeStyle = '#8b93a3';
    context.lineWidth = 5;
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(px(track.samples[0].x), py(track.samples[0].y));
    for (let i = 1; i < track.samples.length; i += 1) context.lineTo(px(track.samples[i].x), py(track.samples[i].y));
    context.closePath();
    context.stroke();
    context.strokeStyle = '#f2ede4';
    context.lineWidth = 1.5;
    context.stroke();
    for (const car of state.cars) {
      context.fillStyle = car.spec.color;
      context.beginPath();
      context.arc(px(car.x), py(car.y), car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      context.fill();
      if (car.isPlayer) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 1.5;
        context.stroke();
      }
    }
  }

  function drawHud(state, screen) {
    const player = state.cars.find((c) => c.isPlayer);
    const solo = state.cars.length === 1;
    context.textBaseline = 'alphabetic';
    // Top left: lap and position — in time trial the position is the mode.
    text(`LAP ${Math.min(state.lap, LAPS)}/${LAPS}`, 24, 52, 30, PALETTE.text, 'left', '700');
    if (solo) {
      text('TIME TRIAL', 24, 92, 30, PALETTE.gold, 'left', '800');
    } else {
      text(ORDINALS[state.position - 1] || '', 24, 92, 44, state.position <= 3 ? PALETTE.gold : PALETTE.text, 'left', '800');
      text(`/ ${CARS.length}`, 108, 92, 22, PALETTE.muted, 'left');
    }
    // Top right: race time and best lap.
    text(fmtTime(state.raceTime), VIEW.width - 24, 52, 30, PALETTE.text, 'right', '700');
    text(`BEST ${fmtTime(state.bestLap)}`, VIEW.width - 24, 84, 18, PALETTE.muted, 'right');
    // Bottom right: the speed readout.
    const kmh = Math.round(Math.abs(player.speed) * 0.45);
    text(String(kmh), VIEW.width - 24, VIEW.height - 40, 64, PALETTE.text, 'right', '800');
    text('km/h', VIEW.width - 24, VIEW.height - 12, 18, PALETTE.muted, 'right');
    const barW = 220;
    context.fillStyle = 'rgba(255,255,255,0.15)';
    context.fillRect(VIEW.width - 24 - barW, VIEW.height - 96, barW, 8);
    context.fillStyle = PALETTE.accent;
    context.fillRect(VIEW.width - 24 - barW, VIEW.height - 96, barW * Math.min(1, Math.abs(player.speed) / 560), 8);
    drawMinimap(state);
    if (screen === SCREEN_PLAY && state.lap === LAPS && !state.finished) {
      text('FINAL LAP', VIEW.width / 2, 120, 40, PALETTE.gold, 'center', '800');
    }
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 640;
    const height = 150 + lines.length * 36 + 70;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = 'rgba(28,22,38,0.94)';
    context.beginPath();
    context.roundRect(x, y, width, height, 16);
    context.fill();
    context.strokeStyle = accent || PALETTE.accent;
    context.lineWidth = 3;
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, VIEW.width / 2, y + 78, 52, PALETTE.text, 'center', '800');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 140 + i * 36, 22, PALETTE.muted, 'center');
    }
    text(prompt, VIEW.width / 2, y + height - 36, 22, PALETTE.gold, 'center');
  }

  function drawResults(state, best) {
    const width = 680;
    const rows = state.results || [];
    const height = 190 + rows.length * 40 + 90;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = 'rgba(28,22,38,0.95)';
    context.beginPath();
    context.roundRect(x, y, width, height, 16);
    context.fill();
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 3;
    context.stroke();
    context.textBaseline = 'alphabetic';
    const playerRow = rows.find((r) => r.isPlayer);
    const solo = rows.length === 1;
    const title = solo
      ? 'TIME TRIAL COMPLETE'
      : playerRow && playerRow.place === 1 ? 'YOU WIN — SENJA GP' : `P${playerRow ? playerRow.place : '?'} — RACE OVER`;
    text(title, VIEW.width / 2, y + 66, 40, PALETTE.text, 'center', '800');
    text(`Best lap ${fmtTime(state.bestLap)}  ·  Your best ${best ? fmtTime(best) : '--:--.---'}`, VIEW.width / 2, y + 100, 18, PALETTE.muted, 'center');
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const ry = y + 148 + i * 40;
      context.fillStyle = r.isPlayer ? 'rgba(255,122,26,0.25)' : 'rgba(255,255,255,0.05)';
      context.fillRect(x + 24, ry - 26, width - 48, 34);
      context.fillStyle = r.color;
      context.beginPath();
      context.arc(x + 52, ry - 9, 9, 0, Math.PI * 2);
      context.fill();
      text(`${r.place}`, x + 76, ry, 22, PALETTE.text, 'left', '700');
      text(`${r.name}  #${r.number}`, x + 116, ry, 22, r.isPlayer ? PALETTE.text : PALETTE.muted, 'left', r.isPlayer ? '700' : '400');
      text(r.gap === null ? fmtTime(r.time) : `+${r.gap.toFixed(1)}s`, x + width - 40, ry, 22, PALETTE.text, 'right');
    }
    text('Press Space or click to race again', VIEW.width / 2, y + height - 32, 22, PALETTE.gold, 'center');
  }

  /** Paint one frame. `camera` is { x, y, zoom } in world units, or null for the overview. */
  function draw(state, screen, best, banner, countdown) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const player = state.cars.find((c) => c.isPlayer) || state.cars[0];
    let cam;
    if (screen === SCREEN_TITLE) {
      const b = track.bounds;
      const zoom = Math.min(VIEW.width / (b.maxX - b.minX + 320), VIEW.height / (b.maxY - b.minY + 320));
      cam = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, zoom };
    } else {
      const speed01 = Math.min(1, Math.abs(player.speed) / 560);
      // Pull back a little more mid-slide, so the smoke and the tyre marks
      // behind the car read in the frame instead of cropping out. A staged
      // drift shot forces a tight zoom instead: at the normal zoom the car
      // is ~13 px and no slide is readable.
      const slide = player.slip > 0.35 ? 0.09 : 0;
      const zoom = state.shotZoom ?? (0.74 - speed01 * 0.12 - slide);
      cam = { x: player.x, y: player.y, zoom };
    }
    const s = view.scale;
    const z = cam.zoom;
    context.setTransform(s * z, 0, 0, s * z, view.x + (VIEW.width / 2 - cam.x * z) * s, view.y + (VIEW.height / 2 - cam.y * z) * s);
    if (staticLayer) {
      context.drawImage(staticLayer, staticOrigin.x, staticOrigin.y, staticLayer.width / staticScale, staticLayer.height / staticScale);
    }
    drawMarks(state);
    drawParticles(state);
    // Draw the cars furthest from the camera first — here, simply by lap order.
    const order = [...state.cars].sort((a, b) => (a.progress || 0) - (b.progress || 0));
    for (const car of order) drawCar(car, !!car.isPlayer);
    // HUD and panels live in the fixed 1280x720 space.
    context.setTransform(s, 0, 0, s, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      context.fillStyle = 'rgba(20,16,31,0.45)';
      context.fillRect(0, 0, VIEW.width, VIEW.height);
      text('SENJA GP', VIEW.width / 2, 190, 96, PALETTE.text, 'center', '800');
      const modeLine = state.cars.length === 1
        ? `${track.name}  ·  TIME TRIAL  ·  3 laps  ·  solo against the clock`
        : `${track.name}  ·  3 laps  ·  6 cars  ·  dusk is falling, the lights are on`;
      text(modeLine, VIEW.width / 2, 240, 24, PALETTE.gold, 'center');
      text(track.tagline, VIEW.width / 2, 280, 20, PALETTE.muted, 'center');
      text('↑ / W accelerate    ↓ / S brake    ← → steer    SPACE drift    P pause', VIEW.width / 2, 560, 22, PALETTE.text, 'center');
      text('← → change circuit    ↑ ↓ race / time trial', VIEW.width / 2, 596, 20, PALETTE.muted, 'center');
      text('Press Space or click to race', VIEW.width / 2, 640, 26, PALETTE.gold, 'center');
      text(`Best lap ${best ? fmtTime(best) : '--:--.---'}`, VIEW.width / 2, 676, 18, PALETTE.muted, 'center');
      return;
    }
    drawHud(state, screen);
    if (banner) {
      text(banner.text, VIEW.width / 2, 170, 44, PALETTE.gold, 'center', '800');
    }
    if (screen === SCREEN_COUNTDOWN) {
      const n = countdown > 2 ? '3' : countdown > 1 ? '2' : countdown > 0 ? '1' : 'GO!';
      for (let i = 0; i < 3; i += 1) {
        context.fillStyle = countdown > 2 - i ? '#e63946' : '#3a3f4a';
        context.beginPath();
        context.arc(VIEW.width / 2 - 60 + i * 60, 300, 26, 0, Math.PI * 2);
        context.fill();
      }
      text(n, VIEW.width / 2, 430, 110, n === 'GO!' ? '#7bd88a' : PALETTE.text, 'center', '800');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The field waits for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      drawResults(state, best);
    }
  }

  buildStatic();
  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    /** Swap the circuit (title-screen selection): repaint the static layer. */
    setTrack(newTrack) {
      track = newTrack;
      buildStatic();
    },
  };
}
