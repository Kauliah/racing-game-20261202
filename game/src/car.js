// Car physics and driving brains for Cinder Bay Circuit.
// One step function drives the player (from input) and the AI rivals
// (from a look-ahead racing line), so both obey the same grip, gravel
// and edge rules — the race is fair because it is literally the same code.
import { PHYSICS, TRACK } from './config.js';
import { angleDelta, clamp } from './rng.js';

export function makeCar(def, track, gridIndex) {
  // Grid slots sit just behind the start/finish line (index 0), two rows
  // of two on the start straight, so the first crossing of the line
  // starts lap 1's timing.
  const slot = ((gridIndex * 13 - 52) % track.count + track.count) % track.count;
  const start = track.pointAt(slot);
  const angle = track.angleAt(slot);
  const lat = (gridIndex % 2 === 0 ? -1 : 1) * 26 + (gridIndex < 2 ? 0 : 0);
  const nx = -Math.sin(angle), ny = Math.cos(angle);
  return {
    id: def.id, name: def.name, color: def.color, dark: def.dark,
    number: def.number, skill: def.skill, offset: def.offset,
    x: start.x + nx * lat, y: start.y + ny * lat,
    angle, speed: 0,
    vx: 0, vy: 0,
    trackIndex: slot, trackDist: 0, lateral: lat,
    offTrack: false, boosting: 0, boostCooldown: 0,
    lap: 1, lapStart: 0, lapTimes: [], bestLap: null,
    checkpoints: 0, finished: false, finishTime: null,
    progress: 0, // laps completed * length + distance along lap
    drift: 0, scrape: 0, wrongWay: false,
  };
}

// Advance one car by dt seconds. `drive` is { steer: -1..1, throttle:
// 0..1, brake: 0..1, drift: bool }. Returns events the game may react to.
export function stepCar(car, drive, track, dt, time) {
  const onRoad = !car.offTrack;
  const maxSpeed = car.boosting > 0
    ? PHYSICS.maxSpeed + TRACK.boostPower
    : onRoad ? PHYSICS.maxSpeed : PHYSICS.offTrackMax;
  const accel = onRoad ? PHYSICS.accel : PHYSICS.offTrackAccel;

  if (drive.throttle > 0) car.speed += accel * drive.throttle * dt;
  if (drive.brake > 0) {
    car.speed -= PHYSICS.brake * drive.brake * dt;
    if (car.speed < 0) car.speed = Math.max(car.speed, -PHYSICS.maxReverse);
  }
  // Drag always pulls toward a stop; stronger at speed.
  car.speed -= car.speed * PHYSICS.drag * dt * (car.speed > 0 ? 1 : 0.4);
  if (Math.abs(car.speed) < 4 && drive.throttle === 0 && drive.brake === 0) car.speed = 0;
  car.speed = clamp(car.speed, -PHYSICS.maxReverse, maxSpeed + 60);

  // Steering fades as speed rises, and reversing flips the wheel.
  const speedFactor = clamp(Math.abs(car.speed) / PHYSICS.maxSpeed, 0, 1);
  const turnAuthority = PHYSICS.turnRate * (1 - PHYSICS.turnFalloff * speedFactor);
  const direction = car.speed >= 0 ? 1 : -1;
  car.angle += drive.steer * turnAuthority * direction * dt * clamp(Math.abs(car.speed) / 140, 0, 1);

  // Velocity follows the nose, with a little lateral slide kept when
  // drifting so a handbrake turn leaves the tail out.
  const grip = drive.drift && Math.abs(car.speed) > 200 ? PHYSICS.driftGrip : PHYSICS.normalGrip;
  const nx = Math.cos(car.angle), ny = Math.sin(car.angle);
  const fwdSpeed = car.vx * nx + car.vy * ny;
  const latVx = car.vx - nx * fwdSpeed, latVy = car.vy - ny * fwdSpeed;
  car.vx = nx * car.speed + latVx * grip;
  car.vy = ny * car.speed + latVy * grip;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  car.drift = drive.drift && Math.abs(car.speed) > 200
    ? Math.min(1, car.drift + dt * 4) : Math.max(0, car.drift - dt * 3);

  // Where on the track are we, and are we still on the asphalt?
  const near = track.nearest(car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.lateral = track.lateral(car.x, car.y, near.index);
  const wasOff = car.offTrack;
  car.offTrack = near.dist > TRACK.halfWidth - 6;
  // Wrong way: moving against the track direction while on the road.
  const along = (car.vx * Math.cos(track.angleAt(near.index)) + car.vy * Math.sin(track.angleAt(near.index)));
  car.wrongWay = !car.offTrack && along < -60 && Math.abs(car.speed) > 80;

  // The edge is a low wall: scrape along it, lose speed, leave a mark.
  const edge = TRACK.halfWidth + PHYSICS.carRadius - 4;
  if (near.dist > edge) {
    const push = near.dist - edge;
    const dx = (car.x - near.px) / near.dist, dy = (car.y - near.py) / near.dist;
    car.x -= dx * push; car.y -= dy * push;
    const intoWall = car.vx * dx + car.vy * dy;
    if (intoWall > 0) {
      car.vx -= dx * intoWall * (1 + PHYSICS.edgeBounce);
      car.vy -= dy * intoWall * (1 + PHYSICS.edgeBounce);
      car.speed *= PHYSICS.edgeBounce;
    }
    car.scrape = 1;
  } else {
    car.scrape = Math.max(0, car.scrape - dt * 2);
  }

  // Boost pads: a chevron strip across the road; one hit per pass.
  car.boostCooldown = Math.max(0, car.boostCooldown - dt);
  car.boosting = Math.max(0, car.boosting - dt);
  let boosted = false;
  if (car.boostCooldown <= 0) {
    for (const pad of track.boosts) {
      const di = Math.abs(car.trackIndex - pad.index);
      const wrapped = Math.min(di, track.count - di);
      if (wrapped < 3 && Math.abs(car.lateral) < TRACK.halfWidth) {
        car.boosting = 1.1;
        car.boostCooldown = 4;
        car.speed = Math.min(car.speed + 120, PHYSICS.maxSpeed + TRACK.boostPower);
        boosted = true;
        break;
      }
    }
  }
  return { leftRoad: !wasOff && car.offTrack, boosted, scrape: car.scrape > 0.7 };
}

// AI + autopilot: steer at a point ahead on the racing line, brake for
// bends, and never drive slower than the car can manage. `aggression`
// scales the target speed; `lookAhead` how far down the road it aims.
export function autopilotDrive(car, track, aggression = 1, lookAhead = 150) {
  const aheadIdx = (car.trackIndex + Math.round(lookAhead / (track.length / track.count))) % track.count;
  const target = track.pointAt(aheadIdx);
  const lat = car.offset || 0;
  const a = track.angleAt(aheadIdx);
  const tx = target.x + -Math.sin(a) * lat;
  const ty = target.y + Math.cos(a) * lat;
  const want = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(angleDelta(car.angle, want) * 2.2, -1, 1);
  // Bend ahead sets the corner speed; straights mean flat out.
  const bend = track.curve[car.trackIndex];
  const cornerSpeed = PHYSICS.maxSpeed - bend * 520;
  const targetSpeed = Math.max(200, cornerSpeed * aggression);
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 40 ? 1 : 0;
  return { steer, throttle, brake, drift: Math.abs(steer) > 0.85 && car.speed > 320 };
}

// Rank cars by race progress: laps done, then distance along the lap.
export function rankCars(cars, track) {
  for (const car of cars) {
    car.progress = (car.lap - 1) * track.length + track.distanceAlong(car.trackIndex);
    if (car.finished) car.progress += 1e9;
  }
  return [...cars].sort((a, b) => b.progress - a.progress);
}

// Cars are solid: push overlapping pairs apart so rivals cannot drive
// through each other (or through the player) on the racing line.
export function resolveCarCollisions(cars) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i], b = cars[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 36;
      if (d >= min || d === 0) continue;
      const push = (min - d) / 2;
      const nx = dx / d, ny = dy / d;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      // Scrub a little speed off both cars in the contact.
      a.speed *= 0.985; b.speed *= 0.985;
    }
  }
}
