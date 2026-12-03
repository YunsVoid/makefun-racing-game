// Ember Apex GP — one car's physics: arcade bicycle model with a drift state.
// The same step drives the player and the AI cars; only the inputs differ.
// Speed is forward px/s, heading is the car's nose, and the velocity can lag
// the heading while sliding — that lag is the drift, and it draws skid marks.
import { PHYSICS } from './config.js';

export function createCar(def, x, y, angle) {
  return {
    def,
    x,
    y,
    angle,
    speed: 0,
    // Sideways velocity in the car's frame; decays by grip each step.
    slide: 0,
    drifting: false,
    offTrack: false,
    progress: 0, // continuous lap distance: lap * trackLength + s
    lap: 1,
    finished: false,
    finishTime: 0,
    lapTimes: [],
    lapStart: 0,
    wrongWay: false,
    lastS: 0,
  };
}

/**
 * Advance one car a fixed step.
 * input: { throttle: 0..1, brake: 0..1, steer: -1..1 }.
 * track: the circuit (nearest/at). Returns events: { skid: bool, scrape: bool }.
 */
export function stepCar(car, input, dt, track) {
  const P = PHYSICS;
  const near = track.nearest(car.x, car.y);
  car.offTrack = near.dist > track.half - 6;

  // --- longitudinal ---
  let accel = 0;
  if (input.throttle > 0) accel += P.accel * input.throttle;
  if (input.brake > 0) {
    accel -= car.speed > 5 ? P.brake * input.brake : -P.reverseAccel * input.brake;
  }
  accel -= car.speed * P.drag;
  if (car.offTrack) accel -= car.speed * P.offTrackDrag;
  car.speed += accel * dt;
  if (car.speed > P.topSpeed) car.speed = P.topSpeed;
  if (car.speed < -P.reverseTop) car.speed = -P.reverseTop;
  if (Math.abs(car.speed) < 2 && input.throttle === 0 && input.brake === 0) car.speed = 0;

  // --- steering: authority peaks at mid speed, fades at crawl and at top speed ---
  const spd = Math.abs(car.speed);
  const spdFrac = Math.min(1, spd / 260);
  const authority = P.steerLowSpeed + (1 - P.steerLowSpeed) * spdFrac;
  const highCut = 1 - (1 - P.steerHighSpeed) * Math.min(1, spd / P.topSpeed);
  const steerRate = P.steerRate * authority * highCut;
  const dir = car.speed >= 0 ? 1 : -1;
  car.angle += input.steer * steerRate * dir * dt * Math.min(1, 0.25 + spd / 120);

  // --- drift: hard steering at speed builds slide; grip bleeds it away ---
  const wantSlide = input.steer * spd * 0.32;
  const sliding = Math.abs(input.steer) > 0.55 && spd > 260;
  const grip = sliding ? P.driftGrip : P.grip;
  car.slide += (wantSlide - car.slide) * Math.min(1, grip * dt);
  if (sliding) car.speed -= car.speed * 0.12 * dt; // sliding scrubs speed
  car.drifting = sliding && Math.abs(car.slide) > 26;

  // --- integrate: forward along the nose, sideways along the slide ---
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  car.x += (fx * car.speed - fy * car.slide) * dt;
  car.y += (fy * car.speed + fx * car.slide) * dt;

  // --- tyre wall: soft clamp, keeps the car on the circuit ---
  const after = track.nearest(car.x, car.y);
  let scrape = false;
  if (after.dist > track.half + 8) {
    const pt = track.at(after.s);
    const nx = (car.x - pt.x) / after.dist;
    const ny = (car.y - pt.y) / after.dist;
    car.x = pt.x + nx * (track.half + 8);
    car.y = pt.y + ny * (track.half + 8);
    if (car.speed > 60) scrape = true;
    car.speed *= P.wallSlow;
    car.slide *= 0.4;
  }

  // --- lap progress: unwrap s across the start line, forward only ---
  const s = after.s;
  let ds = s - car.lastS;
  if (ds < -track.length / 2) ds += track.length;
  if (ds > track.length / 2) ds -= track.length;
  car.progress += ds;
  car.lastS = s;
  car.wrongWay = ds < -0.5;
  return { skid: car.drifting, scrape };
}
