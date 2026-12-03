// Cinder Bay Circuit — the race itself: screens, countdown, laps,
// checkpoints, positions, timing, and the messages the HUD shows.
// Screens: 'title' | 'countdown' | 'race' | 'paused' | 'finish'.
import { CARS, PHYSICS, TRACK } from './config.js';
import { autopilotDrive, makeCar, rankCars, resolveCarCollisions, stepCar } from './car.js';
import { clamp } from './rng.js';

export const SCREENS = { TITLE: 'title', COUNTDOWN: 'countdown', RACE: 'race', PAUSED: 'paused', FINISH: 'finish' };

export class Game {
  constructor(track, sound) {
    this.track = track;
    this.sound = sound;
    this.screen = SCREENS.TITLE;
    this.time = 0;            // race clock (runs only in race/countdown)
    this.countdown = 0;       // seconds left on the start lights
    this.countdownStep = -1;
    this.cars = [];
    this.player = null;
    this.message = null;      // { text, sub, until }
    this.attractTime = 0;
    this.bestEver = null;     // best lap across restarts in this session
    this.reset(true);
  }

  reset(attract = false) {
    this.cars = CARS.map((def, i) => makeCar(def, this.track, i));
    this.player = this.cars[0];
    this.time = 0;
    this.countdown = 0;
    this.countdownStep = -1;
    this.message = null;
    if (attract) {
      this.screen = SCREENS.TITLE;
      // Attract mode: the field circulates on autopilot behind the title.
      for (const car of this.cars) car.speed = 300;
    } else {
      this.screen = SCREENS.COUNTDOWN;
      this.countdown = 3.6;
      this.countdownStep = 4;
    }
  }

  startRace() {
    this.sound.unlock();
    this.reset(false);
  }

  showMessage(text, sub, seconds = 2.2) {
    this.message = { text, sub: sub || '', until: this.time + seconds };
  }

  // Crossing the start line with every checkpoint banked completes a lap.
  noteLapCrossing(car) {
    if (car.finished) return;
    if (car.checkpoints < this.track.checkpoints.length) return;
    car.checkpoints = 0;
    const lapTime = this.time - car.lapStart;
    car.lapTimes.push(lapTime);
    if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
    if (car.lap >= TRACK.laps) {
      car.finished = true;
      car.finishTime = this.time;
      if (car === this.player) {
        this.sound.fanfare();
        this.screen = SCREENS.FINISH;
        this.showMessage('RACE COMPLETE', '', 60);
      }
    } else {
      car.lap += 1;
      car.lapStart = this.time;
      if (car === this.player) {
        this.showMessage(car.lap === TRACK.laps ? 'FINAL LAP!' : `LAP ${car.lap}/${TRACK.laps}`, 'Keep it clean', 2.2);
      }
    }
  }

  update(dt, drive, input) {
    // Global keys, whatever the screen.
    if (input.pressed('m', 'M')) this.sound.toggleMute();
    if (this.screen === SCREENS.TITLE) {
      this.attractTime += dt;
      for (const car of this.cars) {
        stepCar(car, autopilotDrive(car, this.track, car.skill, 170), this.track, dt, this.time);
      }
      resolveCarCollisions(this.cars);
      if (input.pressed('Enter', ' ') || input.clicked()) this.startRace();
      return;
    }
    if (this.screen === SCREENS.FINISH) {
      if (input.pressed('r', 'R', 'Enter') || input.clicked()) this.startRace();
      // Rivals keep circulating behind the results.
      for (const car of this.cars) {
        if (!car.finished) stepCar(car, autopilotDrive(car, this.track, car.skill, 170), this.track, dt, this.time);
      }
      return;
    }
    if (this.screen === SCREENS.PAUSED) {
      if (input.pressed('p', 'P', 'Escape') || input.clicked()) this.screen = SCREENS.RACE;
      if (input.pressed('r', 'R')) this.startRace();
      return;
    }
    // Countdown: lights tick down, cars held on the grid.
    if (this.screen === SCREENS.COUNTDOWN) {
      this.countdown -= dt;
      const step = Math.ceil(this.countdown);
      if (step !== this.countdownStep && step >= 0) {
        this.countdownStep = step;
        this.sound.countdown(step === 0);
      }
      if (this.countdown <= 0) {
        this.screen = SCREENS.RACE;
        this.time = 0;
        for (const car of this.cars) car.lapStart = 0;
        this.showMessage('GO!', '', 1.2);
      }
      return;
    }
    // Racing.
    if (input.pressed('p', 'P', 'Escape')) { this.screen = SCREENS.PAUSED; return; }
    if (input.pressed('r', 'R')) { this.startRace(); return; }
    this.time += dt;
    if (this.message && this.time > this.message.until) this.message = null;

    const playerDrive = this.player.finished ? { steer: 0, throttle: 0.4, brake: 0, drift: false } : drive;
    for (const car of this.cars) {
      const prevIndex = car.trackIndex;
      const isPlayer = car === this.player;
      let d;
      if (isPlayer) {
        d = playerDrive;
      } else {
        // Gentle rubber-banding keeps the field close all race long: a
        // rival far behind the player finds a little extra pace, and one
        // far ahead loses a little, never more than a nudge.
        const gap = this.player.progress - car.progress;
        const aggression = clamp(car.skill + gap * 0.000012, 0.9, 1.04);
        d = autopilotDrive(car, this.track, aggression, 150);
      }
      const events = stepCar(car, d, this.track, dt, this.time);
      if (events.boosted && isPlayer) {
        this.sound.boost();
        this.showMessage('BOOST!', 'Hold the line', 1.2);
      }
      if (events.leftRoad && isPlayer) this.showMessage('OFF TRACK', 'Gravel — slow!', 1.4);
      if (car.wrongWay && isPlayer) this.showMessage('WRONG WAY!', 'Turn around', 1.4);
      // Checkpoints bank in order as the car passes each one; a lap only
      // counts once all three are banked, so cutting the course gains
      // nothing.
      const cp = this.track.checkpoints[car.checkpoints];
      if (cp !== undefined) {
        const crossedForward = prevIndex <= cp && car.trackIndex >= cp;
        const crossedOnWrap = prevIndex > car.trackIndex
          && (cp > prevIndex || cp <= car.trackIndex);
        if (crossedForward || crossedOnWrap) car.checkpoints += 1;
      }
      // Start-line crossing: index wraps from the end of the loop to 0.
      if (prevIndex > this.track.count * 0.9 && car.trackIndex < this.track.count * 0.1) {
        this.noteLapCrossing(car);
      }
    }
    // Positions, and the session best lap.
    resolveCarCollisions(this.cars);
    this.standing = rankCars(this.cars, this.track);
    this.position = this.standing.indexOf(this.player) + 1;
    if (this.player.bestLap !== null && (this.bestEver === null || this.player.bestLap < this.bestEver)) {
      this.bestEver = this.player.bestLap;
    }
    // Engine + skid audio follows the player's car.
    const frac = clamp(Math.abs(this.player.speed) / PHYSICS.maxSpeed, 0, 1);
    this.sound.setEngine(frac, true);
    this.sound.setSkid(clamp(this.player.drift, 0, 1) * (this.player.offTrack ? 0.4 : 1));
  }

  standings() {
    return rankCars(this.cars, this.track);
  }
}

// Format seconds as M:SS.mmm — the timing the HUD and results show.
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
