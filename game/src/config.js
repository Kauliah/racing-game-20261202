// Cinder Bay Circuit — shared tuning and track layout.
// Everything the other modules need to agree on lives here: the world
// size, the circuit's control points, the cars, and the physics numbers.
export const WORLD = { width: 2600, height: 1800 };

// The circuit centreline, as control points for a closed Catmull-Rom
// spline. Start/finish sits mid-way along the long bottom straight
// (index 0), then the loop runs clockwise: a fast right kink, a hairpin
// at the top right, a downhill S through the middle, and a tight
// left-hander back home.
export const CONTROL_POINTS = [
  [900, 1500], [1480, 1480], [1980, 1340], [2260, 1080],
  [2310, 720], [2120, 420], [1760, 290], [1400, 360],
  [1180, 590], [920, 560], [660, 360], [400, 300],
  [250, 620], [220, 1020], [300, 1320], [420, 1420],
];

export const TRACK = {
  halfWidth: 64,
  samples: 900,
  laps: 3,
  // Boost pads sit on the three longest straights, as fractions of a lap.
  boostAt: [0.08, 0.42, 0.78],
  boostLength: 90,
  boostPower: 240,
};

export const PHYSICS = {
  maxSpeed: 430,        // px/s on asphalt at full throttle
  maxReverse: 160,
  accel: 360,           // px/s^2
  brake: 640,
  drag: 0.55,           // 1/s, rolling + air drag
  offTrackMax: 210,     // gravel runoff cap
  offTrackAccel: 180,
  turnRate: 2.9,        // rad/s at full lock, low speed
  turnFalloff: 0.45,    // how much steering fades at top speed
  driftGrip: 0.86,      // lateral grip kept per step while drifting
  normalGrip: 0.94,
  carRadius: 17,
  edgeBounce: 0.55,     // speed kept after scraping the edge
};

export const CARS = [
  { id: 'you', name: 'YOU', color: '#ffcf3d', dark: '#c78d00', number: 7, skill: 1.0, offset: 0 },
  { id: 'mara', name: 'MARA VOSS', color: '#2fd6c8', dark: '#0f8a80', number: 12, skill: 0.985, offset: -26 },
  { id: 'juno', name: 'JUNO PARK', color: '#ff7a3d', dark: '#b34a12', number: 23, skill: 0.965, offset: 24 },
  { id: 'kip', name: 'KIP ANDERS', color: '#b07cff', dark: '#6d34c4', number: 41, skill: 0.945, offset: -8 },
];

export const PALETTE = {
  grassA: '#4d8a3f',
  grassB: '#458037',
  sand: '#c9b078',
  asphalt: '#3c3f46',
  asphaltEdge: '#2b2e34',
  kerbRed: '#d8443c',
  kerbWhite: '#f2ede2',
  lineWhite: '#e8e6da',
  lineYellow: '#f5c542',
  boost: '#39d5ff',
  boostGlow: 'rgba(57,213,255,0.35)',
  hudPanel: 'rgba(12,16,22,0.78)',
  hudText: '#f4f1e6',
  hudDim: '#b9c0c9',
  accent: '#ffcf3d',
};

export const VIEW = { width: 1280, height: 853, zoom: 0.92 };
