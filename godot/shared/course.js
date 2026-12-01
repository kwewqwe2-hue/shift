"use strict";

// Positions are distances around the ring. The empty return road rises gently
// to the starting elevation, so neither the scenery nor the camera jumps at a lap.
// The game page always uses the long loop. Standalone studies and classic
// simulation fixtures can still load the original geometry.
const LONG_ROUTE = typeof document === "undefined" ? globalThis.chaseLayout === "long" :
  document.documentElement.dataset.chase === "long";
const TRACK_LENGTH = LONG_ROUTE ? 560 : 208;
const COURSE = Object.freeze(LONG_ROUTE ?
  { slope:120, nearPier:168, sea:180, farPier:300, yard:318, road:534, levelAgain:554 } :
  { slope:62, nearPier:77, sea:82, farPier:120, yard:129, road:176, levelAgain:204 });
const PIER_LEVEL = -3.1;
const SEA_LEVEL = PIER_LEVEL - 0.62;
const DECK_LEVEL = SEA_LEVEL + 0.43;
const HULL_HALF = 1.42;
const HULL_HP = 2;
const BOAT_BURN_INTERVAL = 2;

function trackPosition(distance) {
  return ((distance % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
}

function terrainAt(distance) {
  const d = trackPosition(distance);
  if (d < COURSE.slope) return "grass";
  if (d < COURSE.nearPier) return "slope";
  if (d < COURSE.sea) return "pier";
  if (d < COURSE.farPier) return "sea";
  if (d < COURSE.yard) return "pier";
  return d < COURSE.road ? "port" : "road";
}

function landElevation(distance) {
  const d = trackPosition(distance);
  if (d < COURSE.slope || d >= COURSE.levelAgain) return 0;
  if (d < COURSE.nearPier) return PIER_LEVEL * smoothProgress((d - COURSE.slope) / (COURSE.nearPier - COURSE.slope));
  if (d < COURSE.yard) return PIER_LEVEL;
  if (d < COURSE.road) {
    const x = (d - COURSE.yard) * (LONG_ROUTE ? 46/181 : 1);
    return PIER_LEVEL + 1.06 * (smoothProgress((x-6.5)/4.5) - smoothProgress((x-15)/5))
      + 1.05 * (smoothProgress((x-25)/6) - smoothProgress((x-38)/7));
  }
  return PIER_LEVEL * (1 - smoothProgress((d - COURSE.road) / (COURSE.levelAgain - COURSE.road)));
}

function surfaceElevation(distance) {
  return terrainAt(distance) === "sea" ? SEA_LEVEL : landElevation(distance);
}

function supportElevation(runner) {
  if (runner.platform) return streetTop(runner.platform,townLocal(runner.distance));
  if (runner.boat) return DECK_LEVEL + (runner.boat.swell || 0);
  return surfaceElevation(runner.distance) + (terrainAt(runner.distance)==="sea" ? (runner.swell || 0) : 0);
}

function isSwimming(runner) {
  return !runner.boat && terrainAt(runner.distance) === "sea" && runner.height === 0 && runner.verticalSpeed === 0;
}

function terrainPace(runner, wetness, phase) {
  const wind = phase === "wind" ? GALE_PACE : 1;
  if (runner.boat) return 1.42 * wind;
  const terrain = terrainAt(runner.distance);
  if (terrain === "sea") return (runner.jumpOrigin === "land" ? 1 : (runner.swimPace ?? 0.34)) * wind;
  if (terrain !== "slope") {
    const polished = terrain === "pier" || terrain === "port" || inWater(runner.distance, wetness);
    return (1 + wetness * (polished ? 0.28 : 0.12)) * wind * (terrain==="port" ? townPace(runner) : 1);
  }
  const rain = phase === "storm" ? 0.28 : phase === "rain" ? 0.18 : 0;
  return (1.18 + rain + wetness * 0.52) * wind;
}

function jumpImpulse(runner) {
  const base=isSwimming(runner)?JUMP_SPEED*.84:townContains(runner.distance)?TOWN_JUMP_SPEED:JUMP_SPEED;
  if(!LONG_ROUTE)return base;
  const previous=base*1.015;
  return Math.sqrt(previous*previous+2*GRAVITY*.003);
}

function jumpDescent(runner, targetElevation) {
  const speed=jumpImpulse(runner),rise=targetElevation-supportElevation(runner)-runner.height;
  const discriminant=speed*speed-2*GRAVITY*rise;
  return discriminant<0?null:(speed+Math.sqrt(discriminant))/GRAVITY;
}

function takeOff(runner) {
  const impulse=jumpImpulse(runner);
  runner.jumpOrigin = runner.boat ? "boat" : isSwimming(runner) ? "water" : "land";
  if (runner.platform) {
    const foot = supportElevation(runner);
    runner.platform=null;
    runner.height = foot - landElevation(runner.distance);
  }
  runner.verticalSpeed=impulse;
}

function boxEntry(x0, y0, x1, y1, left, right, bottom, top) {
  let enter = 0, exit = 1;
  for (const [from, to, low, high] of [[x0, x1, left, right], [y0, y1, bottom, top]]) {
    const delta = to - from;
    if (Math.abs(delta) < 1e-9) {
      if (from < low || from > high) return Infinity;
      continue;
    }
    const a = (low - from) / delta, b = (high - from) / delta;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
  }
  return enter <= exit ? enter : Infinity;
}

class Harbour {
  constructor(waves) {
    this.waves = waves;
    this.boats = [1.8, 4.85, 8.15].map((offset, index) => ({
      id: index + 1, position: COURSE.sea + offset, previous: COURSE.sea + offset,
      hp: HULL_HP, state: "moored", driver: null, deckOffset: 0, speed: 0,
      burningAt: null, nextBurnAt: Infinity, sunkAt: null, hitAt: -Infinity, swell: 0,
    }));
    this.waterStrikeAt = -Infinity;
  }

  damage(boat, now, lightning = false) {
    if (boat.hp === 0 || boat.grounded) return;
    boat.hp--;
    boat.hitAt = now;
    if (lightning && boat.burningAt === null) {
      boat.burningAt = now;
      boat.nextBurnAt = now + BOAT_BURN_INTERVAL;
    }
    if (boat.hp > 0) return;
    boat.state = "sunk";
    boat.sunkAt = now;
    boat.speed = 0;
    if (boat.driver) {
      const runner = boat.driver;
      runner.boat = null;
      runner.height = 0;
      runner.verticalSpeed = 0;
      runner.jumpOrigin = null;
      boat.driver = null;
    }
  }

  tick(now, dt) {
    for (const boat of this.boats) {
      boat.previous = boat.position;
      boat.swell = this.waves.liftAt(boat.position);
      if (!boat.hp) continue;
      if (boat.burningAt !== null && now >= boat.nextBurnAt) {
        boat.nextBurnAt += BOAT_BURN_INTERVAL;
        this.damage(boat, now);
      }
      if (boat.state === "berthing") {
        const berth = COURSE.farPier + 0.9 + (boat.id - 1) * 3.05;
        const shift = berth - boat.position;
        boat.position += Math.sign(shift) * Math.min(Math.abs(shift), dt * 2.4);
        boat.speed = (boat.position - boat.previous) / dt;
        if (Math.abs(berth - boat.position) < 1e-7) {
          boat.state = "arrived";
          boat.speed = 0;
        }
      }
    }
  }

  freeDeckAt(distance, margin = HULL_HALF - 0.12) {
    return this.boats.find(boat => boat.hp > 0 && !boat.grounded && boat.state === "moored" &&
      Math.abs(nearestOnTrack(boat.position, distance) - distance) <= margin);
  }

  shouldJump(runner, speed) {
    if (runner.boat || runner.height > 0 || runner.verticalSpeed !== 0) return false;
    const d = trackPosition(runner.distance);
    if (d < COURSE.nearPier || d >= COURSE.farPier) return false;
    const choice=this.boats.find(boat=>{
      if(!boat.hp||boat.grounded||boat.state!=="moored")return false;
      const flight=jumpDescent(runner,DECK_LEVEL+(boat.swell||0));
      return flight!==null && Math.abs(nearestOnTrack(boat.position,runner.distance)-runner.distance-speed*flight)<=.85;
    });
    if (!choice) return false;
    return choice.burningAt === null || !this.boats.some(b => b.state==="moored" && b.burningAt===null &&
      b.position>choice.position && b.position-choice.position<7);
  }

  move(runner, speed, dt) {
    const before = runner.distance;
    if (!runner.boat && (townContains(before) || townContains(before+speed*dt)) &&
        terrainAt(before)!=="sea" && terrainAt(before+speed*dt)!=="sea") {
      walkTown(runner,speed,dt);
      return;
    }
    const oldBase = supportElevation(runner);
    const oldZ = oldBase + runner.height;
    const airborne = runner.height > 0 || runner.verticalSpeed > 0;
    runner.distance += speed * dt;
    runner.swell = this.waves.liftAt(runner.distance);
    if (runner.boat) {
      const boat = runner.boat;
      if (speed > 0) boat.deckOffset -= Math.sign(boat.deckOffset) * Math.min(Math.abs(boat.deckOffset), dt * 2.3);
      boat.position = trackPosition(runner.distance) - boat.deckOffset;
      boat.swell = this.waves.liftAt(boat.position);
      boat.speed = (boat.position - boat.previous) / dt;
      if (trackPosition(runner.distance) >= COURSE.farPier) {
        boat.driver = null;
        boat.state = "berthing";
        boat.speed = 0;
        runner.boat = null;
        runner.jumpOrigin = null;
      }
    }
    let base = supportElevation(runner);
    const walkedOffPier = !airborne && oldBase > base + 0.25;
    if (!airborne && !walkedOffPier) {
      runner.height = 0;
      return;
    }
    const z = oldZ + runner.verticalSpeed * dt - GRAVITY * dt * dt / 2;
    runner.verticalSpeed -= GRAVITY * dt;
    if (!runner.boat && runner.jumpOrigin && runner.verticalSpeed < 0) {
      for (const boat of this.boats) {
        const deck = DECK_LEVEL + boat.swell;
        if (boat.state!=="moored" || oldZ<deck || z>deck) continue;
        const t = Math.max(0,Math.min(1,(oldZ-deck)/Math.max(1e-9,oldZ-z)));
        const landing = before + (runner.distance-before)*t;
        if (terrainAt(landing)!=="sea" || this.freeDeckAt(landing)!==boat) continue;
        boat.state = "sailing";
        boat.driver = runner;
        boat.deckOffset = runner.distance - nearestOnTrack(boat.position, runner.distance);
        runner.boat = boat;
        base = deck;
        break;
      }
    }
    runner.height = Math.max(0, z - base);
    if (runner.height === 0) {
      runner.verticalSpeed = 0;
      runner.jumpOrigin = null;
    }
  }

  stoneContact(x0, z0, x1, z1, aiming = false, padding = 0) {
    let first = null;
    for (const boat of this.boats) {
      if (!boat.hp) continue;
      const x = nearestOnTrack(boat.position, x0);
      const previous = aiming ? x : x + boat.previous - boat.position;
      const t = boxEntry(x0-previous, z0, x1-x, z1, -HULL_HALF-padding, HULL_HALF+padding,
        SEA_LEVEL+boat.swell-0.24-padding, DECK_LEVEL+boat.swell+0.05+padding);
      if (t !== Infinity && (!first || t < first.t)) first = { boat, t, x };
    }
    return first;
  }

  strike(position, now, damagedBoats) {
    const underBolt = this.boats.filter(boat => boat.hp > 0 &&
      Math.abs(nearestOnTrack(boat.position, position) - position) <= HULL_HALF);
    const openWater = terrainAt(position) === "sea" && underBolt.length === 0;
    if (openWater) this.waterStrikeAt = now;
    for (const boat of underBolt) {
      if (boat.grounded || damagedBoats?.has(boat.id)) continue;
      this.damage(boat, now, true);
      damagedBoats?.add(boat.id);
    }
    return openWater;
  }
}
