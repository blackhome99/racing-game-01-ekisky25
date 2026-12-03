// Keyboard and mouse, nothing else: arrows or WASD to drive, Space to
// handbrake-drift, P to pause, Enter or Space to confirm, and a click or tap
// does the same as Space. The game reads the held keys every frame, so the
// caller asks for a fresh drive state instead of reacting to events.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let clicked = false;
  // Edge-triggered menu presses (title-screen selection): each keydown is
  // queued once, so holding an arrow does not cycle the menu repeatedly.
  const menuQueue = [];

  function down(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) event.preventDefault();
    keys.add(event.key.toLowerCase());
    if (event.key === ' ' || event.key === 'Enter') actions |= ACTION_CONFIRM;
    if (event.key.toLowerCase() === 'p') actions |= ACTION_PAUSE;
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(event.key.toLowerCase())) {
      menuQueue.push(event.key.toLowerCase());
    }
  }
  function up(event) {
    keys.delete(event.key.toLowerCase());
  }
  function click() {
    clicked = true;
  }
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  canvas.addEventListener('pointerdown', click);

  function drive() {
    const left = keys.has('arrowleft') || keys.has('a');
    const right = keys.has('arrowright') || keys.has('d');
    const upKey = keys.has('arrowup') || keys.has('w');
    const downKey = keys.has('arrowdown') || keys.has('s');
    return {
      throttle: upKey ? 1 : 0,
      brake: downKey ? 1 : 0,
      steer: (left ? -1 : 0) + (right ? 1 : 0),
      handbrake: keys.has(' '),
    };
  }

  /** Actions since the last call (confirm, pause, click), then cleared. */
  function takeActions() {
    const found = actions | (clicked ? ACTION_CONFIRM : 0);
    actions = 0;
    clicked = false;
    return found;
  }

  /** Menu keys pressed since the last call, then cleared. */
  function takeMenu() {
    return menuQueue.splice(0);
  }

  return { drive, takeActions, takeMenu };
}
