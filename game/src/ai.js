// Ember Apex GP — the AI drivers: each rival chases a look-ahead point on the
// racing line, brakes for corners by their curvature, and rubber-bands a
// little so the field stays close for a whole race. The same driver steers
// the player's car in the staged screenshot scenes.
import { PHYSICS } from './config.js';

/** Per-car driver state: its line offset and its aggression (0..1). */
export function createDriver(car, aggression, lineOffset) {
  return { car, aggression, lineOffset, steerSmooth: 0 };
}

/**
 * Drive one step. `rivalProgress` is the best progress of any other car, used
 * for the rubber band. Returns the { throttle, brake, steer } input.
 */
export function driveAI(driver, track, dt, rivalProgress, raceTime) {
  const { car, aggression } = driver;
  const P = PHYSICS;
  const near = track.nearest(car.x, car.y);
  const speed = Math.abs(car.speed);

  // Look ahead further the faster we go, and aim at the racing line there.
  const look = 70 + speed * 0.35;
  const ahead = track.at(near.s + look);
  const tx = ahead.x + -ahead.ty * (ahead.lineOffset + driver.lineOffset);
  const ty = ahead.y + ahead.tx * (ahead.lineOffset + driver.lineOffset);

  const dx = tx - car.x;
  const dy = ty - car.y;
  const wantAngle = Math.atan2(dy, dx);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.2));
  driver.steerSmooth += (steer - driver.steerSmooth) * Math.min(1, 10 * dt);

  // Target speed from the sharpest bend in the next stretch: brake for the
  // tightest corner ahead, not just the one at the look-ahead point, so an
  // S-bend cannot sucker the car in too fast and spit it off the track.
  const bend = track.maxCurvature(near.s + 20, near.s + 260);
  const cornerSpeed = bend < 0.0004 ? P.topSpeed : Math.sqrt(900 / Math.max(bend, 0.0004));
  let target = Math.min(P.topSpeed * (0.9 + aggression * 0.1), cornerSpeed);
  // Rubber band: a car left behind gains a little, a runaway leader loses a little.
  const gap = rivalProgress - car.progress;
  if (gap > 260) target *= 1.06;
  else if (gap < -420) target *= 0.94;
  // Gentle wobble so rivals do not drive in lockstep.
  target *= 1 + 0.02 * Math.sin(raceTime * 0.7 + driver.lineOffset);

  const brake = speed > target + 18 ? 1 : 0;
  const throttle = brake ? 0 : 1;
  return { throttle, brake, steer: driver.steerSmooth };
}
