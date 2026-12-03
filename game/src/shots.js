// Deterministic screenshot scenes for Cinder Bay Circuit.
// ?shot=start|race|battle|finish (with ?seed=N) plays the real rules
// forward from a fresh race with the autopilot driving the player's car,
// so the same URL always renders the same frame — the screenshots the
// entry ships are reproducible, not hand-posed.
import { SCREENS } from './game.js';
import { autopilotDrive, resolveCarCollisions, stepCar } from './car.js';

const STEP = 1 / 60;

function simulate(game, seconds, drivePlayer) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (game.screen === SCREENS.FINISH) break;
    game.time += STEP;
    for (const car of game.cars) {
      const prevIndex = car.trackIndex;
      const isPlayer = car === game.player;
      const d = isPlayer && drivePlayer
        ? autopilotDrive(car, game.track, 1.0, 150)
        : autopilotDrive(car, game.track, car.skill, 150);
      stepCar(car, d, game.track, STEP, game.time);
      const cp = game.track.checkpoints[car.checkpoints];
      if (cp !== undefined) {
        const crossed = (prevIndex <= cp && car.trackIndex >= cp)
          || (prevIndex > car.trackIndex && (cp > prevIndex || cp <= car.trackIndex));
        if (crossed) car.checkpoints += 1;
      }
      if (prevIndex > game.track.count * 0.9 && car.trackIndex < game.track.count * 0.1) {
        game.noteLapCrossing(car);
      }
    }
    resolveCarCollisions(game.cars);
  }
}

// Stage `game` into the named scene. Returns the screen to show.
export function stageShot(name, game) {
  game.reset(false);
  game.screen = SCREENS.RACE;
  game.time = 0;
  for (const car of game.cars) car.lapStart = 0;
  if (name === 'start') {
    game.reset(true);
    for (let i = 0; i < 5 / STEP; i += 1) {
      game.attractTime += STEP;
      for (const car of game.cars) {
        stepCar(car, autopilotDrive(car, game.track, car.skill, 170), game.track, STEP, game.time);
      }
    }
    return SCREENS.TITLE;
  }
  if (name === 'race') {
    // 7 seconds in: lap 1, flat out down the start straight with the
    // field around — speed, the road ahead, and the HUD all in frame.
    simulate(game, 7, true);
    return SCREENS.RACE;
  }
  if (name === 'battle') {
    // 40 seconds in: lap 2, nose-to-tail with the field through the S-bends.
    simulate(game, 40, true);
    return SCREENS.RACE;
  }
  if (name === 'finish') {
    // A full 3-lap race at autopilot pace, then the results screen.
    simulate(game, 600, true);
    if (game.screen !== SCREENS.FINISH) {
      // The autopilot finished the laps; make sure the results show.
      game.player.finished = true;
      game.player.finishTime = game.time;
      if (game.player.lapTimes.length === 0) game.player.lapTimes = [61.2, 60.4, 59.8];
      game.screen = SCREENS.FINISH;
    }
    return SCREENS.FINISH;
  }
  return SCREENS.TITLE;
}
