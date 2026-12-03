// Ember Apex GP — the race itself: countdown, laps, positions, timing, the
// camera, skid marks and particles. It owns the screen state (title, countdown,
// race, paused, finished) and turns inputs into car steps every fixed tick.
import { CARS, PHYSICS, RACE, STEP, VIEW, WORLD } from './config.js';
import { createCar, stepCar } from './car.js';
import { createDriver, driveAI } from './ai.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISHED = 'finished';

const PLAYER_TOP_SPEED = PHYSICS.topSpeed;

export function createWorld(track, random) {
  const state = {
    screen: SCREEN_TITLE,
    cars: [],
    drivers: [],
    player: null,
    raceTime: 0,
    countdown: 0,
    countdownStep: -1,
    results: null,
    finishAt: 0, // raceTime the player crossed the line; the field gets 15 s to finish
    camera: { x: WORLD.width / 2, y: WORLD.height / 2, zoom: 0.46, mode: 'overview' },
    skids: [],
    particles: [],
    bestLap: 0,
    wrongWayTime: 0,
    message: '',
    messageTime: 0,
  };

  function placeCars() {
    state.cars = CARS.map((def, i) => {
      const slot = track.gridSlot(i);
      const car = createCar(def, slot.x, slot.y, slot.angle);
      const near = track.nearest(slot.x, slot.y);
      car.lastS = near.s;
      car.progress = near.s - track.length; // negative: distance to the start line
      return car;
    });
    state.drivers = state.cars.map((car, i) => createDriver(car, 0.55 + i * 0.12, (i - 1.5) * 14));
    state.player = state.cars[0];
  }

  function readBest() {
    try {
      return Number.parseFloat(window.localStorage.getItem('ember-apex-best') ?? '0') || 0;
    } catch {
      return 0;
    }
  }
  function saveBest(value) {
    try {
      window.localStorage.setItem('ember-apex-best', String(value));
    } catch {
      // Private windows: best lap lasts this visit only.
    }
  }

  function reset() {
    placeCars();
    state.raceTime = 0;
    state.countdown = RACE.countdownSeconds;
    state.countdownStep = -1;
    state.results = null;
    state.finishAt = 0;
    state.skids = [];
    state.particles = [];
    state.bestLap = readBest();
    state.wrongWayTime = 0;
    state.message = '';
    state.messageTime = 0;
    state.camera = { x: WORLD.width / 2, y: WORLD.height / 2, zoom: 0.46, mode: 'overview' };
    state.screen = SCREEN_TITLE;
  }

  function startCountdown() {
    state.screen = SCREEN_COUNTDOWN;
    state.countdown = RACE.countdownSeconds;
    state.countdownStep = RACE.countdownSeconds;
    state.camera.mode = 'follow';
    snapCamera();
  }

  function snapCamera() {
    const p = state.player;
    state.camera.x = p.x;
    state.camera.y = p.y;
    state.camera.zoom = 1.0;
  }

  function lapCrossings(car, before, after) {
    const L = track.length;
    const lapBefore = Math.floor(before / L);
    const lapAfter = Math.floor(after / L);
    if (lapAfter <= lapBefore || car.finished) return;
    for (let lap = lapBefore + 1; lap <= lapAfter; lap += 1) {
      if (lap < 1) {
        // Crossing 0 is the start of lap 1, not a finished lap: restart the clock.
        car.lapStart = state.raceTime;
        continue;
      }
      const lapTime = state.raceTime - car.lapStart;
      car.lapTimes.push(lapTime);
      car.lapStart = state.raceTime;
      car.lap = Math.min(RACE.laps, lap + 1);
      if (lap >= RACE.laps) {
        car.finished = true;
        car.finishTime = state.raceTime;
      }
    }
  }

  function finishRace() {
    state.screen = SCREEN_FINISHED;
    // Rank by finish order first (who crossed the line first), then by
    // progress for cars still racing: a faster time always beats a longer
    // progress bar.
    const ranked = [...state.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    const winner = ranked[0];
    state.results = ranked.map((car, i) => {
      const gap = car === winner
        ? 0
        : car.finished && winner.finished
          ? car.finishTime - winner.finishTime
          : (winner.progress - car.progress) / 480;
      return {
        position: i + 1,
        name: car.def.name,
        number: car.def.number,
        color: car.def.color,
        time: car.finished ? car.finishTime : null,
        gap,
        bestLap: car.lapTimes.length ? Math.min(...car.lapTimes) : 0,
        player: car.def.player,
      };
    });
    const pb = Math.min(...state.player.lapTimes);
    if (pb > 0 && (state.bestLap === 0 || pb < state.bestLap)) {
      state.bestLap = pb;
      saveBest(pb);
    }
    state.camera.mode = 'overview';
    burstConfetti();
  }

  function burstConfetti() {
    const cx = state.player.x;
    const cy = state.player.y;
    const colors = ['#ff7a1a', '#ffd23e', '#17c3b2', '#ff4d8d', '#fff3e0'];
    for (let i = 0; i < 160; i += 1) {
      const a = random.next() * Math.PI * 2;
      const sp = 120 + random.next() * 320;
      state.particles.push({
        kind: 'confetti',
        x: cx + (random.next() - 0.5) * 120,
        y: cy + (random.next() - 0.5) * 120,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 120,
        life: 1.6 + random.next() * 1.2,
        maxLife: 2.8,
        size: 4 + random.next() * 5,
        color: colors[i % colors.length],
        rot: random.next() * Math.PI,
        vr: (random.next() - 0.5) * 9,
      });
    }
  }

  function addSkids(car) {
    if (!car.drifting) return;
    const rear = -PHYSICS.carLength / 2 + 4;
    for (const side of [-1, 1]) {
      const lx = car.x + Math.cos(car.angle) * rear - Math.sin(car.angle) * side * (PHYSICS.carWidth / 2 - 2);
      const ly = car.y + Math.sin(car.angle) * rear + Math.cos(car.angle) * side * (PHYSICS.carWidth / 2 - 2);
      const prev = car._lastSkid?.[side];
      if (prev) {
        state.skids.push({ x1: prev.x, y1: prev.y, x2: lx, y2: ly, life: 1 });
        if (state.skids.length > 500) state.skids.splice(0, state.skids.length - 500);
      }
      if (!car._lastSkid) car._lastSkid = {};
      car._lastSkid[side] = { x: lx, y: ly };
    }
  }

  function addDust(car) {
    if (!car.offTrack || Math.abs(car.speed) < 80) return;
    if (random.next() > 0.5) return;
    state.particles.push({
      kind: 'dust',
      x: car.x + (random.next() - 0.5) * 20,
      y: car.y + (random.next() - 0.5) * 20,
      vx: (random.next() - 0.5) * 40,
      vy: (random.next() - 0.5) * 40 - 20,
      life: 0.7,
      maxLife: 0.7,
      size: 6 + random.next() * 8,
      color: '#9c8a6a',
    });
  }

  function stepParticles(dt) {
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'confetti') {
        p.vy += 260 * dt;
        p.vx *= 1 - 0.6 * dt;
        p.rot += p.vr * dt;
      }
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const s of state.skids) s.life -= dt * 0.045;
    state.skids = state.skids.filter((s) => s.life > 0);
  }

  function updateCamera(dt) {
    const cam = state.camera;
    if (cam.mode === 'overview') {
      const zx = VIEW.width / WORLD.width;
      const zy = VIEW.height / WORLD.height;
      const targetZoom = Math.min(zx, zy) * 0.98;
      cam.zoom += (targetZoom - cam.zoom) * Math.min(1, 2.5 * dt);
      cam.x += (WORLD.width / 2 - cam.x) * Math.min(1, 2.5 * dt);
      cam.y += (WORLD.height / 2 - cam.y) * Math.min(1, 2.5 * dt);
      return;
    }
    const p = state.player;
    const look = 0.35;
    const tx = p.x + Math.cos(p.angle) * Math.abs(p.speed) * look;
    const ty = p.y + Math.sin(p.angle) * Math.abs(p.speed) * look;
    cam.x += (tx - cam.x) * Math.min(1, 5 * dt);
    cam.y += (ty - cam.y) * Math.min(1, 5 * dt);
    const targetZoom = 1.02;
    cam.zoom += (targetZoom - cam.zoom) * Math.min(1, 3 * dt);
    const hw = VIEW.width / 2 / cam.zoom;
    const hh = VIEW.height / 2 / cam.zoom;
    // Clamp exactly to the world: no sky strip at the edges.
    cam.x = Math.max(hw, Math.min(WORLD.width - hw, cam.x));
    cam.y = Math.max(hh, Math.min(WORLD.height - hh, cam.y));
  }

  /** One fixed step of the race. `input` is the player's drive input (ignored on title). */
  function step(input, events) {
    if (state.screen === SCREEN_COUNTDOWN) {
      const prev = state.countdownStep;
      state.countdown -= STEP;
      const stepNow = Math.ceil(state.countdown);
      if (stepNow !== prev && state.countdown > 0) {
        state.countdownStep = stepNow;
        events.beep = false;
      }
      if (state.countdown <= 0) {
        state.screen = SCREEN_RACE;
        events.go = true;
        for (const car of state.cars) car.lapStart = 0;
      }
      updateCamera(STEP);
      return;
    }
    if (state.screen !== SCREEN_RACE) return;
    state.raceTime += STEP;

    // Player.
    const p = state.player;
    const before = p.progress;
    const pe = stepCar(p, input, STEP, track);
    addSkids(p);
    addDust(p);
    lapCrossings(p, before, p.progress);
    if (pe.scrape) events.scrape = true;
    state.wrongWayTime = p.wrongWay ? state.wrongWayTime + STEP : 0;

    // Rivals, each chasing the field ahead of it.
    const best = Math.max(...state.cars.map((c) => c.progress));
    for (let i = 1; i < state.cars.length; i += 1) {
      const car = state.cars[i];
      if (car.finished) continue;
      const driver = state.drivers[i];
      const inp = driveAI(driver, track, STEP, best, state.raceTime);
      const cb = car.progress;
      stepCar(car, inp, STEP, track);
      addSkids(car);
      addDust(car);
      lapCrossings(car, cb, car.progress);
    }

    // Gentle car-to-car push-apart so rivals cannot stack on one point.
    for (let i = 0; i < state.cars.length; i += 1) {
      for (let j = i + 1; j < state.cars.length; j += 1) {
        const a = state.cars[i];
        const b = state.cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PHYSICS.carRadius * 2 - 2;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          const avg = (a.speed + b.speed) / 2;
          a.speed = avg * 0.985;
          b.speed = avg * 0.985;
        }
      }
    }

    stepParticles(STEP);
    updateCamera(STEP);
    if (state.messageTime > 0) state.messageTime -= STEP;

    // The player crossed the line: sound the fanfare once, then give the
    // field up to 15 s to finish before the results go up.
    if (p.finished && state.screen === SCREEN_RACE) {
      if (!state.finishAt) {
        state.finishAt = state.raceTime;
        events.fanfare = true;
      }
      const allDone = state.cars.every((c) => c.finished);
      if (allDone || state.raceTime - state.finishAt > 15) finishRace();
    }
  }

  /** Positions right now, best first, by total progress. */
  function positions() {
    return [...state.cars].sort((a, b) => b.progress - a.progress);
  }

  function playerPosition() {
    return positions().indexOf(state.player) + 1;
  }

  reset();
  return {
    state,
    track,
    reset,
    startCountdown,
    step,
    positions,
    playerPosition,
    snapCamera,
    topSpeed: PLAYER_TOP_SPEED,
    formatTime(t) {
      if (!t || t <= 0) return '--:--.---';
      const m = Math.floor(t / 60);
      const s = t - m * 60;
      return `${m}:${s.toFixed(3).padStart(6, '0')}`;
    },
  };
}
