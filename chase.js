"use strict";

const ROUND_TIME = 60;
const RAIN_START = 5;
const WIND_START_AGE = 7;
const GALE_PACE = 0.76;
const HEAVY_RAIN_AGE = 15;
const RAIN_END_AGE = 35;
const DRYING_TIME = 18;
const JUMP_SPEED = 5.35;
const TOWN_JUMP_SPEED = 6.35;
const GRAVITY = 12.8;
const THROW_COOLDOWN = 2;
const STONE_SLOW_TIME = 1.5;
const STONE_SLOW_FACTOR = 0.78;
const THROW_HAND = { x: 0.45, height: 1.33 };
const RIVAL_PACE = 6.2;
const PUDDLES = [
  { centre: 16.8, width: 4.3 }, { centre: 28.2, width: 3.6 }, { centre: 47.8, width: 5.1 },
];

function puddleHalfWidth(puddle, wetness) {
  return puddle.width * 0.5 * Math.sqrt(wetness);
}

function inWater(distance, wetness) {
  if (wetness < 0.04) return false;
  const position = trackPosition(distance);
  return PUDDLES.some(p => Math.abs(position - p.centre) < puddleHalfWidth(p, wetness));
}

function makeRunner(distance) {
  return { distance, height: 0, verticalSpeed: 0, boostUntil: 0, stunUntil: 0, tripUntil: 0,
    blockedBy: null, platform: null, streetBlock: null, boat: null, jumpOrigin: null, waterShock: false, stunCause: null,
    crouch: 0, crouchHeld:false, swell: 0, travelSpeed: 0, shield: false, guardFlashUntil: 0, gunAmmo: 0, hasSling:false, animals: [],
    boostSource: "fruit", surfUntil: 0, clearedWave: null, jumpedAt:-Infinity, landedAt:-Infinity };
}

function runnerLocked(runner, now) { return now < Math.max(runner.stunUntil, runner.tripUntil); }

function runnerSpeedFactor(runner, now, dt) {
  const available = Math.max(0, Math.min(dt, now - Math.max(runner.stunUntil, runner.tripUntil)));
  const boosted = Math.max(0, Math.min(available, runner.boostUntil - (now - available)));
  return (available + boosted * (FRUIT_BOOST_FACTOR - 1)) / dt;
}

function smoothProgress(value) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function weatherPhaseAt(age) {
  if (age <= 0) return "clear";
  if (age < WIND_START_AGE) return "rain";
  if (age < HEAVY_RAIN_AGE) return "wind";
  return age < RAIN_END_AGE ? "storm" : "after";
}

function weatherWetnessAt(age) {
  const rainWet = t => -0.8 * Math.expm1(-t / 5) - 0.2 * Math.expm1(-t / 28);
  if (age < WIND_START_AGE) return rainWet(Math.max(0, age - 0.25));
  const atWind = rainWet(WIND_START_AGE - 0.25);
  if (age < HEAVY_RAIN_AGE) return atWind * (1 - 0.62 * smoothProgress((age - WIND_START_AGE) / (HEAVY_RAIN_AGE - WIND_START_AGE)));
  const storm = Math.min(age, RAIN_END_AGE) - HEAVY_RAIN_AGE;
  const soaked = 1 - (1 - atWind * 0.38) * Math.exp(-storm / 4.3);
  return soaked * (1 - smoothProgress((age - RAIN_END_AGE) / DRYING_TIME));
}

function stoneHeightAt(stone, age) {
  const t = age / stone.duration;
  return stone.releaseHeight + stone.rise * Math.min(1, t) + 4 * stone.arc * t * (1 - t);
}

class Rival {
  constructor(distance) {
    Object.assign(this, makeRunner(distance));
    this.action = "run";
    this.actionUntil = 0;
    this.plannedDodge = null;
    this.nextDodgeAt = 0;
    this.nextSprintAt = 4;
    this.crouch = 0;
    this.hasSling = false;
    this.surfed = new Set();
    this.foundSlingAt = this.firedAt = -Infinity;
    this.nextCrateAt = 0;
    this.obstacleEscape = null;
  }

  get hitHeight() { return 1.9 - this.crouch * 0.95; }

  readThrow(stones, scrollSpeed, pace) {
    for (const stone of stones) {
      if (stone.age < 0.065) continue;
      const closingSpeed = stone.sideSpeed + (stone.scrolling ? scrollSpeed : 0) - pace;
      if (Math.abs(closingSpeed) < 0.01) continue;
      const arrival = (this.distance - stone.distance) / closingSpeed;
      if (arrival < 0.08 || arrival > 0.36) continue;
      const height = stoneHeightAt(stone, stone.age + arrival) - supportElevation(this);
      if (height >= 0.02 && height <= this.hitHeight + 0.08) return height >= 0.98 ? "duck" : "jump";
    }
    return null;
  }

  chooseAction(game, playerSpeed, pace, wetness) {
    const now = game.elapsed;
    if (runnerLocked(this, now)) { this.stumble(); return; }
    const onGround = this.height === 0 && this.verticalSpeed === 0;
    if (onGround && (wantsTownJump(game,this,pace) || game.harbour.shouldJump(this, pace) || this.blockedBy || game.orchard.logAhead(this.distance, pace * 0.26))) {
      this.action = "jump";
      this.plannedDodge = null;
      this.actionUntil = 0;
      game.jumpRunner(this);
      return;
    }
    if (this.action === "notice" && now >= this.actionUntil) {
      this.action = this.plannedDodge;
      this.plannedDodge = null;
      this.actionUntil = now + 0.55;
      this.nextDodgeAt = now + 2.65;
      if (this.action === "jump") game.jumpRunner(this);
      return;
    }
    if (this.action === "jump") {
      if (this.height > 0 || this.verticalSpeed > 0) return;
      this.action = "run";
    }
    if (now < this.actionUntil) return;
    this.action = "run";
    if (this.height > 0 || now < game.slowUntil) return;
    const crest = game.waves.at(this);
    if (onGround && crest && (crest.direction < 0 ? this.clearedWave !== crest.wave.id : !this.surfed.has(crest.wave.id))) {
      this.action = "jump";
      game.jumpRunner(this);
      return;
    }
    if (this.boat || isSwimming(this)) return;

    if (now >= this.nextDodgeAt) {
      const dodge = this.readThrow(game.stones, playerSpeed, pace);
      if (dodge) {
        this.action = "notice";
        this.plannedDodge = dodge;
        this.actionUntil = now + 0.12;
        return;
      }
    }
    const portX=townLocal(this.distance);
    const reserveRoofJump=portX>=COURSE.farPier-COURSE.yard && portX<1.55 &&
      (game.gap<=11.5 || this.shield);
    if (!reserveRoofJump && game.port.wantsCrate(this,pace,now)) {
      this.action = "jump";
      this.nextCrateAt = now + 3.2;
      game.jumpRunner(this);
    } else if (game.gap < 7.5 && now >= this.nextSprintAt) {
      this.action = "sprint";
      this.actionUntil = now + 1.10;
      this.nextSprintAt = now + 6;
    }
  }

  updateObstacleEscape(game, playerSpeed) {
    const p=game.player, advancing=playerSpeed>.01;
    const stoppedAtObstacle=!advancing && (p.streetBlock || p.blockedBy) && p.height===0 && p.verticalSpeed===0;
    if(!this.obstacleEscape){
      if(!stoppedAtObstacle)return;
      this.obstacleEscape="leaving";
    }
    if(this.obstacleEscape==="rejoining" && stoppedAtObstacle)this.obstacleEscape="leaving";
    if(this.obstacleEscape==="leaving" && advancing)this.obstacleEscape="rejoining";
    if(this.obstacleEscape==="rejoining")return;
    const beyond=rivalBeyondRight(game.course.frame(game),this);
    // Leave a little room between parking and waking, even on a moving or resized camera.
    if(this.obstacleEscape==="leaving" && beyond>=.85)this.obstacleEscape="waiting";
    else if(this.obstacleEscape==="waiting" && beyond<=.30)this.obstacleEscape=advancing?"rejoining":"leaving";
  }

  advance(game, playerSpeed, wetness, dt) {
    const playerDisabled=game.course && runnerLocked(game.player,game.elapsed);
    if(playerDisabled)this.obstacleEscape="rejoining";
    else if(game.course)this.updateObstacleEscape(game,playerSpeed);
    if(this.obstacleEscape==="waiting"){
      game.harbour.move(this,0,dt);
      return;
    }
    const pace = Math.max(4.5, RIVAL_PACE - Math.max(0, game.gap - 12) * 0.35);
    const multiplier = game.surfacePace(this, wetness);
    this.chooseAction(game, playerSpeed, pace * multiplier, wetness);
    this.crouch = this.action === "duck" ? Math.min(1, this.crouch + dt * 9) : Math.max(0, this.crouch - dt * 6);
    const burst = this.action === "sprint" ? 1.35 : 0;
    const slow = game.elapsed < game.slowUntil ? STONE_SLOW_FACTOR : 1;
    const speed = (pace + burst - this.crouch * 0.82) * multiplier * game.waves.pace(this, game.elapsed)
      * slow * runnerSpeedFactor(this, game.elapsed, dt);
    // Ordinary race pacing keeps the established routes and item timings.
    // Only a physical obstruction starts the camera-based escape above.
    const atSea = terrainAt(this.distance) === "sea" || terrainAt(game.player.distance) === "sea";
    const normalPace = Math.max(0, playerSpeed + (atSea ? 42 : 16) - game.gap);
    let travel=Math.min(speed,normalPace);
    if(playerDisabled||this.obstacleEscape==="leaving")travel=speed;
    else if(this.obstacleEscape==="rejoining"){
      travel=Math.min(speed,Math.max(normalPace,playerSpeed>.01?playerSpeed*.82:speed));
      if(speed>0 && normalPace>=speed)this.obstacleEscape=null;
    }
    game.harbour.move(this,travel,dt);
  }

  stumble() {
    this.action = "run";
    this.plannedDodge = null;
    this.actionUntil = 0;
  }
}

// The segment is expressed relative to the moving sprite, so even a stone
// crossing it between two ticks can register a hit.
function runnerContact(x0, y0, x1, y1, rival, now) {
  const fallen = rival.tripUntil > now;
  const height = fallen ? 0.78 : visibleBodyHeight(rival);
  return boxEntry(x0, y0, x1, y1, fallen ? -1.85 : -0.42, fallen ? 0.18 : 0.48 + 0.32*rival.crouch, 0.02, height);
}

function visibleBodyHeight(runner) {
  if (isSwimming(runner)) return 0.52;
  const body=1.9-.95*(runner.crouch||0);
  if ((runner.boat || terrainAt(runner.distance) === "slope") && runner.height < 0.06) return Math.min(1.24,body);
  return body;
}

class Chase {
  constructor(random = Math.random, course = null) {
    this.random = random;
    this.course = course;
    this.reset();
  }

  reset() {
    this.phase = "ready";
    this.elapsed = 0;
    this.audioMarks={hit:0,thunder:0};
    this.environmentTime = 0;
    this.rainStartedAt = null;
    this.player = makeRunner(0);
    this.target = new Rival(9.8);
    this.waves = new SeaWaves(this.random, this.course?.sky.period ?? this.duration);
    this.harbour = new Harbour(this.waves);
    this.orchard = new TrackEnvironment(this.random);
    this.meadow = new MeadowAnimals(this.random);
    this.port = new CargoPort(this.random);
    this.heldItem = "stone";
    this.laps = 0;
    this.treeSeenAt = -Infinity;
    this.rewinding = false;
    this.stones = [];
    this.slowUntil = 0;
    this.lastThrowAt = -Infinity;
    this.lastUseKind=null;
    this.lastStoneAt = -Infinity;
    if (this.course) this.course.reset(this);
  }

  start() {
    this.reset();
    this.phase = "running";
  }

  get gap() { return this.target.distance - this.player.distance; }
  get artWorld() { return CHASE_ART_WORLD; }

  get duration() { return this.course?.duration ?? ROUND_TIME; }
  get timeLeft() { return Math.max(0, this.duration - this.elapsed); }

  surfacePace(runner, wetness = this.wetness) {
    if (this.course && ["grass","slope"].includes(terrainAt(runner.distance))) return this.course.fieldPace(this, runner);
    return terrainPace(runner, wetness, this.weatherPhase);
  }

  get throwCooldown() {
    if(this.heldItem==="sling")return Math.max(0,this.port.playerSlingReadyAt-this.elapsed);
    if (this.heldItem !== "stone") return 0;
    const left = this.lastStoneAt + THROW_COOLDOWN - this.elapsed;
    return left > 1e-8 ? left : 0;
  }

  // If the dry opening is rewound, the first shower still arrives five
  // chase seconds after the start. The dial sectors follow that same event.
  get firstRainOnDial() {
    return this.rainStartedAt ?? this.environmentTime + Math.max(0, RAIN_START - this.elapsed);
  }

  get rainAge() {
    if(this.course)return this.course.localTime(this.environmentTime)-this.course.sky.rain;
    return this.rainStartedAt === null ? -1 : this.environmentTime - this.rainStartedAt;
  }

  get wetness() {
    return this.course?this.course.dampAt(this.environmentTime):weatherWetnessAt(this.rainAge);
  }

  get weatherPhase() {
    return this.course?this.course.phaseAt(this.environmentTime):weatherPhaseAt(this.rainAge);
  }

  get cloudCover() {
    if(this.course)return this.course.cloudAt(this.environmentTime);
    const age = this.rainAge;
    return 0.59 * smoothProgress(age / 4) - .26 * smoothProgress((age-WIND_START_AGE)/2) + 0.65 * smoothProgress((age - HEAVY_RAIN_AGE) / 3)
      - 0.98 * smoothProgress((age - RAIN_END_AGE) / 7);
  }

  jumpRunner(runner) {
    if (this.phase !== "running" || runnerLocked(runner,this.elapsed) || runner.height !== 0 || runner.verticalSpeed !== 0) return;
    this.waves.jump(runner,this.elapsed);
    takeOff(runner);
    runner.jumpedAt=this.elapsed;
  }

  jump() { this.jumpRunner(this.player); }

  setCrouching(held) { this.player.crouchHeld=this.phase==="running" && held; }

  items() {
    const items=!this.course || this.player.pebbles > 0 ? ["stone"] : [];
    if (this.player.animals.length) items.push("animal");
    if (this.player.hasSling) items.push("sling");
    if (this.player.gunAmmo) items.push("gun");
    return items;
  }

  chooseAvailableItem() {
    const items=this.items();
    if (!items.includes(this.heldItem)) this.heldItem=this.player.gunAmmo ? "gun" : this.player.animals.length ? "animal" : this.player.pebbles>0?"stone":(items[0] || "empty");
  }

  cycleItem() {
    const items=this.items();
    if (!items.length) return;
    this.heldItem=items[(items.indexOf(this.heldItem)+1)%items.length];
    if(this.heldItem!=="sling")this.port.playerSlingAim=null;
  }

  throwStone(aimDistance, aimHeight, aimRadius = 0.34) {
    this.chooseAvailableItem();
    if (this.phase !== "running" || this.heldItem === "empty" || this.throwCooldown > 0 || runnerLocked(this.player, this.elapsed)) return false;
    if(this.heldItem==="sling")return this.port.aimPlayerSling(this,aimDistance,aimHeight);
    this.lastUseKind=this.heldItem==="animal"?this.player.animals.at(-1)?.species:this.heldItem;
    if (this.heldItem === "gun") {
      this.port.firePlayer(this,aimDistance,aimHeight);
      return true;
    }
    const branch = this.orchard.branchHit(aimDistance, aimHeight, aimDistance, aimHeight, aimRadius);
    const hull = this.harbour.stoneContact(aimDistance, aimHeight, aimDistance, aimHeight, true, Math.min(0.20, aimRadius/2));
    const crate = this.port.crateContact(aimDistance,aimHeight,aimDistance,aimHeight,Math.min(.2,aimRadius/2));
    const distance = this.player.distance + THROW_HAND.x;
    const height = supportElevation(this.player) + this.player.height + Math.min(THROW_HAND.height, visibleBodyHeight(this.player)*0.74);
    let across = (branch ? branch.x : crate ? crate.x : aimDistance) - distance;
    const rise = (branch ? branch.y : crate ? crate.z : hull ? SEA_LEVEL+hull.boat.swell+0.15 : aimHeight) - height;
    const reach = Math.hypot(across, rise);
    const duration = 0.18 + reach * 0.027;
    if (hull) across += hull.boat.speed * duration;
    const animal=this.heldItem==="animal" ? this.player.animals.pop() : null;
    if (animal) animal.state="spent";
    else {
      this.lastStoneAt=this.elapsed;
      if (this.course) this.player.pebbles--;
    }
    this.stones.push({
      distance, height, previousDistance: distance, previousHeight: height,
      releaseHeight: height, rise, sideSpeed: across / duration,
      arc: 0.16 + Math.min(0.52, reach * 0.045), duration, age: 0, scrolling: !branch && !hull && !crate, animal,
    });
    this.lastThrowAt = this.elapsed;
    this.chooseAvailableItem();
    return true;
  }

  moveStones(dt, playerTravel, oldTargetDistance, oldTargetZ) {
    if (this.stones.length === 0) return;
    this.stones = this.stones.filter(stone => {
      stone.previousDistance = stone.distance;
      stone.previousHeight = stone.height;
      stone.age += dt;
      // The arc passes through the selected point in the scrolling view.
      // On a miss it carries on past that point and drops out of play.
      stone.distance += (stone.scrolling ? playerTravel : 0) + stone.sideSpeed * dt;
      stone.height = stoneHeightAt(stone, stone.age);
      const rivalAt = runnerContact(stone.previousDistance - oldTargetDistance, stone.previousHeight - oldTargetZ,
        stone.distance - this.target.distance, stone.height - supportElevation(this.target) - this.target.height, this.target, this.elapsed);
      const branch = this.orchard.branchHit(stone.previousDistance, stone.previousHeight, stone.distance, stone.height);
      const hull = this.harbour.stoneContact(stone.previousDistance, stone.previousHeight, stone.distance, stone.height);
      const crate=this.port.crateContact(stone.previousDistance,stone.previousHeight,stone.distance,stone.height);
      const structure = townObstacleContact(stone.previousDistance,stone.previousHeight,stone.distance,stone.height);
      if (structure!==Infinity && structure<Math.min(rivalAt,branch?.t??Infinity,hull?.t??Infinity,crate?.t??Infinity)) return false;
      if (crate && crate.t<=Math.min(rivalAt,branch?.t??Infinity,hull?.t??Infinity)) {
        this.port.breakBox(crate.box,this.elapsed);
        return false;
      }
      if (hull && hull.t <= rivalAt && hull.t <= (branch?.t ?? Infinity)) {
        this.harbour.damage(hull.boat, this.elapsed);
        return false;
      }
      if (branch && branch.t <= rivalAt) {
        this.orchard.dropFruit(branch);
        return false;
      }
      if (rivalAt !== Infinity) {
        this.audioMarks.hit++;
        this.slowUntil = this.elapsed + STONE_SLOW_TIME;
        this.target.stumble();
        return false;
      }
      return stone.height > surfaceElevation(stone.distance) && stone.age < 3;
    });
  }

  step(dt, rewindHeld) {
    if (this.phase !== "running" || dt <= 0) return;
    dt = Math.min(dt, this.timeLeft);
    const previousAge = this.rainAge;
    const previousClock = this.environmentTime;
    this.rewinding = rewindHeld;
    const direction = rewindHeld ? -(this.course?.rewindRate ?? 1) : 1;

    // The first shower is triggered by five seconds of the chase, even if
    // Shift was used in the dry opening. Its timestamp then belongs to the
    // environment, so rewinding and replaying it produces identical weather.
    if (this.rainStartedAt === null && this.elapsed + dt >= RAIN_START) {
      this.rainStartedAt = Math.max(0, this.environmentTime + (RAIN_START - this.elapsed) * direction);
    }
    this.environmentTime = Math.max(0, this.environmentTime + dt * direction);
    this.elapsed += dt;
    if (this.timeLeft < 1e-8) this.elapsed = this.duration;

    const p=this.player;
    p.crouch=p.crouchHeld?Math.min(1,p.crouch+dt*9):Math.max(0,p.crouch-dt*6);
    const wetness = this.wetness;
    if (this.course) {
      this.course.updateEnvironment(this);
      if(this.weatherPhase==="wind"){
        this.waves.update(this.course.localTime(this.environmentTime),this.rewinding,this.course.sky.wind,this.course.sky.after);
      } else this.waves.active.length=0;
    } else {
      this.waves.update(this.environmentTime,this.rewinding,this.firstRainOnDial+WIND_START_AGE,this.firstRainOnDial+HEAVY_RAIN_AGE);
      this.port.updateCargo(this,dt);
    }
    for (const runner of [this.player,this.target]) {
      if (runner.clearedWave!==null) {
        const crest=this.waves.at(runner);
        if (crest?.wave.id!==runner.clearedWave || crest.direction>0) runner.clearedWave=null;
      }
    }
    this.harbour.tick(this.elapsed, dt);
    if (!this.course) this.meadow.move(this.elapsed,dt);
    this.orchard.grow(this.weatherPhase, wetness, this.elapsed, dt, this.meadow);
    const playerSpeed = 6.35 * this.surfacePace(this.player, wetness) * this.waves.pace(this.player,this.elapsed)
      * runnerSpeedFactor(this.player, this.elapsed, dt);

    const oldPlayerDistance = this.player.distance;
    const oldPlayerHeight = this.player.height;
    const oldPlayerZ=supportElevation(this.player)+oldPlayerHeight;
    const oldTargetDistance = this.target.distance;
    const oldTargetHeight = this.target.height;
    const oldTargetZ = supportElevation(this.target) + oldTargetHeight;
    this.harbour.move(this.player, playerSpeed, dt);
    this.orchard.checkLogs(this.player, oldPlayerDistance, oldPlayerHeight, this.elapsed);
    const playerTravel = this.player.distance - oldPlayerDistance;
    this.target.advance(this, Math.max(0, playerTravel / dt), wetness, dt);
    this.orchard.checkLogs(this.target, oldTargetDistance, oldTargetHeight, this.elapsed);
    if(oldPlayerHeight>0 && this.player.height===0)this.player.landedAt=this.elapsed;
    if(oldTargetHeight>0 && this.target.height===0)this.target.landedAt=this.elapsed;
    this.player.travelSpeed = Math.max(0, playerTravel/dt);
    this.target.travelSpeed = Math.max(0, (this.target.distance-oldTargetDistance)/dt);
    if(this.course){
      this.course.updateLook(this,dt);
      const frame=this.course.frame(this);
      this.course.updateCargo(this,previousClock,dt,frame);
      this.course.storm(this,previousClock,frame);
    }
    this.moveStones(dt, playerTravel, oldTargetDistance, oldTargetZ);
    this.port.moveShots(this,dt,oldPlayerDistance,oldPlayerZ,oldTargetDistance,oldTargetZ);
    this.port.releasePlayerSling(this);
    if(!this.course)this.orchard.lightning(this, previousAge);
    this.orchard.collectFruit(this, oldPlayerDistance, oldTargetDistance);
    if (this.course) this.course.gather(this,oldPlayerDistance);
    else this.meadow.gather(this,oldPlayerDistance);
    this.port.visit(this,oldPlayerDistance,oldTargetDistance,oldPlayerZ,oldTargetZ);
    this.port.planAttack(this,"sling");
    this.port.planAttack(this,"gun");

    const laps = Math.floor(this.player.distance / TRACK_LENGTH);
    if (laps > this.laps) {
      this.laps = laps;
      this.treeSeenAt = this.elapsed;
    }
    const caught = canTag(this.player,this.target);
    if (caught || this.timeLeft === 0) {
      this.phase = caught ? "caught" : "expired";
      this.rewinding = false;
      this.stones.length = 0;
      this.port.shots.length = 0;
      this.port.playerSlingAim=null;
      this.port.attacks.sling.aim = this.port.attacks.gun.aim = null;
    }
  }
}
