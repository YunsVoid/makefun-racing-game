// Ember Apex GP — keyboard and mouse input. Arrows or WASD drive; Space or a
// click confirms; P pauses; R restarts; M mutes. Touch: the canvas shows
// left/right/gas/brake zones when a touch starts (handled by the renderer).
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let touch = { steer: 0, throttle: 0, brake: 0 };

  function onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.key.toLowerCase());
    if (e.key === ' ' || e.key === 'Enter') actions |= ACTION_CONFIRM;
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') actions |= ACTION_PAUSE;
    if (e.key === 'r' || e.key === 'R') actions |= ACTION_RESTART;
    if (e.key === 'm' || e.key === 'M') actions |= ACTION_MUTE;
  }
  function onKeyUp(e) {
    keys.delete(e.key.toLowerCase());
  }
  function onPointerDown(e) {
    actions |= ACTION_CONFIRM;
    if (e.pointerType === 'touch') {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      if (y > 0.6) {
        if (x < 0.25) touch.steer = -1;
        else if (x < 0.5) touch.steer = 1;
        else if (x < 0.75) touch.brake = 1;
        else touch.throttle = 1;
      }
    }
  }
  function onPointerUp() {
    touch = { steer: 0, throttle: 0, brake: 0 };
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);

  return {
    /** Steering and pedals this frame, keyboard first, touch second. */
    drive() {
      const left = keys.has('arrowleft') || keys.has('a') ? 1 : 0;
      const right = keys.has('arrowright') || keys.has('d') ? 1 : 0;
      const up = keys.has('arrowup') || keys.has('w') ? 1 : 0;
      const down = keys.has('arrowdown') || keys.has('s') ? 1 : 0;
      return {
        steer: (right - left) || touch.steer,
        throttle: up || touch.throttle,
        brake: down || touch.brake,
      };
    },
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
  };
}
