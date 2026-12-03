// Ember Apex GP — the staged screenshot scenes behind ?shot=start|play|
// overtake|end. Each one plays the real rules forward from a fresh race with
// the player's car driven by the same AI as the rivals, so every frame is
// what a real race looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { driveAI } from './ai.js';
import { SCREEN_FINISHED, SCREEN_RACE, SCREEN_TITLE } from './world.js';

const START_SECONDS = 0; // title: no driving, the grid on the overview
const PLAY_SECONDS = 16; // mid-race, lap 2, through the Sunset Esses
const OVERTAKE_SECONDS = 28; // lap 3, main straight, hunting the leader
const END_LIMIT_SECONDS = 600; // the whole race, to the finish

/**
 * Run the race forward for `seconds`, steering the player's car with an AI
 * driver of the given aggression, and return the screen to draw over it.
 */
function simulate(world, seconds, playerAggression) {
  const { state } = world;
  world.startCountdown();
  // Skip the countdown lights: the race starts at GO.
  state.screen = SCREEN_RACE;
  state.countdown = 0;
  const steps = Math.floor(seconds / STEP);
  const playerDriver = { car: state.player, aggression: playerAggression, lineOffset: 6, steerSmooth: 0 };
  const events = {};
  for (let i = 0; i < steps; i += 1) {
    const best = Math.max(...state.cars.map((c) => c.progress));
    const input = driveAI(playerDriver, world.track, STEP, best, state.raceTime);
    world.step(input, events);
    if (state.screen === SCREEN_FINISHED) break;
  }
  return state.screen;
}

export function stageShot(name, world) {
  world.reset();
  const bestSoFar = () => {
    const laps = world.state.player.lapTimes;
    return laps.length ? Math.min(...laps) : 0;
  };
  if (name === 'play') {
    simulate(world, PLAY_SECONDS, 0.82);
    return { screen: SCREEN_RACE, best: bestSoFar() };
  }
  if (name === 'overtake') {
    simulate(world, OVERTAKE_SECONDS, 0.75);
    return { screen: SCREEN_RACE, best: bestSoFar() };
  }
  if (name === 'end') {
    simulate(world, END_LIMIT_SECONDS, 0.95);
    return { screen: world.state.screen === SCREEN_FINISHED ? SCREEN_FINISHED : SCREEN_RACE, best: world.state.bestLap || bestSoFar() };
  }
  // start (and anything unknown): the title over the full track, cars on the grid.
  return { screen: SCREEN_TITLE, best: world.state.bestLap };
}
