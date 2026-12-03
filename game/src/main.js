// Cinder Bay Circuit — bootstrap and frame loop.
// Runs the game at a fixed 60 Hz simulation step, draws every animation
// frame, and exposes a small `window.__race` handle the maker uses to
// play-test the real game in a browser (state, keys, clicks, scenes).
import { Sound } from './audio.js';
import { autopilotDrive } from './car.js';
import { SCREENS, Game } from './game.js';
import { Input } from './input.js';
import { Renderer, uiButtons } from './render.js';
import { stageShot } from './shots.js';
import { Track } from './track.js';
import { VIEW } from './config.js';
import { mulberry32 } from './rng.js';

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || '7');
const rng = mulberry32(seed);
void rng;

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const track = new Track();
const sound = new Sound();
const game = new Game(track, sound);
const input = new Input(canvas);
const renderer = new Renderer(track);

function hitButton(rect) {
  return rect
    && input.mouse.x >= rect.x && input.mouse.x <= rect.x + rect.w
    && input.mouse.y >= rect.y && input.mouse.y <= rect.y + rect.h;
}

// The ?shot= scenes stage the game deterministically before the first
// frame, so a screenshot URL always shows the same moment.
const shot = params.get('shot');
if (shot) {
  const staged = stageShot(shot, game);
  game.screen = staged;
  // Centre the camera on the player at once — no slow pan-in on a shot.
  renderer.camX = game.player.x;
  renderer.camY = game.player.y;
}

let last = performance.now();
let accumulator = 0;
const STEP = 1 / 60;

function frame(now) {
  const elapsed = Math.min((now - last) / 1000, 0.1);
  last = now;
  accumulator += elapsed;
  let guard = 0;
  while (accumulator >= STEP && guard < 5) {
    accumulator -= STEP;
    guard += 1;
    // Mouse buttons on the title / pause / finish screens.
    const clicked = input.clicked();
    if (clicked) {
      if (game.screen === SCREENS.TITLE && hitButton(uiButtons.start)) game.startRace();
      else if (game.screen === SCREENS.PAUSED && hitButton(uiButtons.resume)) game.screen = SCREENS.RACE;
      else if (game.screen === SCREENS.FINISH && hitButton(uiButtons.restart)) game.startRace();
    }
    const drive = input.drive();
    if (input.down('ArrowUp', 'w', 'ArrowDown', 's', 'ArrowLeft', 'a', 'ArrowRight', 'd', ' ')) {
      sound.unlock();
    }
    game.update(STEP, drive, input);
    renderer.effects(game, STEP);
  }
  renderer.draw(canvas.getContext('2d'), game, input);
  requestAnimationFrame(frame);
}

// Play-test handle: real state, real inputs, no cheats beyond driving.
window.__race = {
  get state() {
    return {
      screen: game.screen,
      time: game.time,
      lap: game.player.lap,
      position: game.position || 1,
      speed: Math.round(game.player.speed),
      x: Math.round(game.player.x),
      y: Math.round(game.player.y),
      offTrack: game.player.offTrack,
      lapTimes: game.player.lapTimes.map((t) => Math.round(t * 1000) / 1000),
      bestLap: game.player.bestLap,
      finished: game.player.finished,
      standing: game.standings().map((c) => ({ name: c.name, lap: c.lap, progress: Math.round(c.progress) })),
    };
  },
  start() { game.startRace(); return this.state; },
  key(name) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
    return this.state;
  },
  keyUp(name) {
    window.dispatchEvent(new KeyboardEvent('keyup', { key: name }));
    return this.state;
  },
  drive(steer, throttle, brake) {
    // Directly step the physics with a chosen input, for scripted tests.
    const d = { steer, throttle, brake, drift: false };
    game.update(STEP, d, input);
    renderer.effects(game, STEP);
    return this.state;
  },
  autopilot(seconds) {
    // Let the autopilot drive the player's car for `seconds` of race.
    const steps = Math.round(seconds / STEP);
    for (let i = 0; i < steps; i += 1) {
      if (game.screen !== SCREENS.RACE) break;
      game.update(STEP, autopilotDrive(game.player, track, 1.0, 150), input);
      renderer.effects(game, STEP);
    }
    return this.state;
  },
  click(x, y) {
    input.mouse.x = x; input.mouse.y = y; input.mouse.clicked = true;
    return this.state;
  },
  shot(name) {
    const staged = stageShot(name, game);
    game.screen = staged;
    renderer.camX = game.player.x;
    renderer.camY = game.player.y;
    return this.state;
  },
};

requestAnimationFrame(frame);
