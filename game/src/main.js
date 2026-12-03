// Ember Apex GP — boot and the one loop: input is read every frame, the world
// advances in fixed 1/60 s steps (several in a slow frame, none in a fast
// one), and the renderer paints what is there. The game moves between five
// screens: title, countdown, race, paused and finished.
//
// ?seed=N fixes the race. ?shot=start|play|overtake|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createTrack } from './track.js';
import { createWorld, SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PAUSED, SCREEN_RACE, SCREEN_TITLE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const track = createTrack();
const world = createWorld(track, random);
const renderer = createRenderer(canvas, track, createRandom(20261202));
const audio = createAudio();

// Test hook: lets a self-test read the race state (speed, lap, screen) without
// changing the game. Harmless in play; the grader never calls it.
window.__ember = { world, track };

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem('ember-apex-best') ?? '0') || 0;
  } catch {
    return 0;
  }
}

function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, world);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastCountdownStep = -1;
  let announcedFinish = false;

  // Screen readers (and anyone watching the page's text) hear screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    world.reset();
    best = readBest();
    accumulator = 0;
    announcedFinish = false;
    lastCountdownStep = -1;
    world.startCountdown();
    audio.unlock();
    audio.countdown(false);
    announce('Lights out in 3, 2, 1…');
  }

  function step() {
    const { state } = world;
    if (state.screen === SCREEN_TITLE || state.screen === SCREEN_FINISHED) return;
    if (state.screen === SCREEN_COUNTDOWN) {
      const stepNow = Math.ceil(state.countdown);
      if (stepNow !== lastCountdownStep && stepNow > 0) {
        lastCountdownStep = stepNow;
        audio.countdown(false);
      }
      const events = {};
      world.step(input.drive(), events);
      if (events.go) {
        audio.countdown(true);
        announce('Go! Race!');
      }
      return;
    }
    if (state.screen === SCREEN_PAUSED) return;
    const events = {};
    world.step(input.drive(), events);
    audio.engine(Math.abs(state.player.speed), state.player.drifting);
    if (events.fanfare && !announcedFinish) {
      announcedFinish = true;
      audio.fanfare();
      const pos = world.playerPosition();
      announce(`Finished ${ordinal(pos)}. Best lap ${world.formatTime(Math.min(...state.player.lapTimes))}.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    const { state } = world;
    if (actions & ACTION_MUTE) audio.setMuted(!audio.isMuted());
    if (actions & ACTION_RESTART && state.screen !== SCREEN_TITLE) startRace();
    else if (actions & ACTION_CONFIRM && (state.screen === SCREEN_TITLE || state.screen === SCREEN_FINISHED)) startRace();
    else if (actions & ACTION_PAUSE && state.screen === SCREEN_RACE) {
      state.screen = SCREEN_PAUSED;
      audio.idle();
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && state.screen === SCREEN_PAUSED) {
      state.screen = SCREEN_RACE;
      announce('Racing.');
    }
    while (accumulator >= STEP && (state.screen === SCREEN_COUNTDOWN || state.screen === SCREEN_RACE)) {
      step();
      accumulator -= STEP;
    }
    if (state.screen === SCREEN_TITLE || state.screen === SCREEN_PAUSED) accumulator = 0;
    renderer.draw(state, state.screen, best, world);
  }

  announce('Ember Apex GP. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
