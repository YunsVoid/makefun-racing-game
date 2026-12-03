// Ember Apex GP — shared constants: canvas, race, cars, physics, colours.
// One clear job: every number the rest of the game tunes against lives here.
export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 2400, height: 1500 };
export const RACE = { laps: 3, cars: 4, trackWidth: 96, countdownSeconds: 3 };
export const STEP = 1 / 60;

// The four cars: the player is EMBER (orange, #07); rivals are told apart by
// colour, number and silhouette (wing / no wing / stripe), never by name alone.
export const CARS = [
  { name: 'EMBER', number: '07', color: '#ff7a1a', dark: '#c85a08', wing: true, stripe: true, player: true },
  { name: 'AQUA', number: '12', color: '#17c3b2', dark: '#0d8a7e', wing: false, stripe: false, player: false },
  { name: 'ROSE', number: '23', color: '#ff4d8d', dark: '#c22a63', wing: true, stripe: false, player: false },
  { name: 'GOLD', number: '42', color: '#ffd23e', dark: '#c79a12', wing: false, stripe: true, player: false },
];

// Car physics, tuned so a corner rewards braking early and a straight rewards
// holding the throttle: top speed ~620 px/s, about 224 km/h on the readout.
export const PHYSICS = {
  accel: 540, // px/s^2 at full throttle
  brake: 980, // px/s^2
  reverseAccel: 320,
  topSpeed: 620,
  reverseTop: 160,
  drag: 0.28, // 1/s, air drag at speed
  offTrackDrag: 1.6, // extra drag on the grass
  grip: 7.5, // 1/s, how fast sideways velocity bleeds off
  driftGrip: 3.2, // grip while sliding hard
  steerRate: 2.9, // rad/s at the sweet spot
  steerLowSpeed: 1.4, // steer authority multiplier at crawl
  steerHighSpeed: 0.62, // ...at top speed
  wallSlow: 0.55, // speed kept after kissing the tyre wall
  carRadius: 15, // collision circle
  carLength: 34,
  carWidth: 18,
};

// Sunset "Ember" palette: dusk grass, slate asphalt, ember accents.
export const COLORS = {
  grass: '#27502e',
  grassLight: '#2f5d36',
  grassDark: '#1f4226',
  asphalt: '#33363f',
  asphaltEdge: '#4a4e59',
  centreDash: '#cfd3da',
  curbRed: '#e23b3b',
  curbWhite: '#f2f0e8',
  wall: '#8a8f9c',
  cream: '#fff3e0',
  panel: 'rgba(18, 14, 26, 0.72)',
  panelEdge: 'rgba(255, 243, 224, 0.25)',
  ember: '#ff7a1a',
  sky: '#1b1030',
};

// Corner names, painted on the grass so the track has a shape you remember.
export const CORNERS = [
  { s: 0.10, label: 'EMBER STRAIGHT' },
  { s: 0.30, label: 'HAIRPIN' },
  { s: 0.52, label: 'SUNSET ESSES' },
  { s: 0.74, label: 'DUSK SWEEP' },
  { s: 0.90, label: 'EMBER STRAIGHT' },
];
