"use strict";

const SLING_INTERVAL = typeof LONG_ROUTE!=="undefined" && LONG_ROUTE ? 9 : 6;
const SLING_WARNING = 0.95;
const PLAYER_SLING_COOLDOWN = 4;
const MERCHANT_STUN = 5;
const FLASH_ROUNDS = 2;

function stunRunner(runner, now, seconds, cause) {
  if (runner.shield) {
    runner.shield = false;
    runner.guardFlashUntil = now + .75;
    return false;
  }
  runner.stunUntil = Math.max(runner.stunUntil, now + seconds);
  runner.stunCause = cause;
  runner.waterShock = cause === "water";
  if (runner instanceof Rival) runner.stumble();
  return true;
}

function firstCollector(game, oldP, oldQ, position, eligible) {
  let winner = null, entry = Infinity;
  for (const [r, before] of [[game.player, oldP], [game.target, oldQ]]) {
    if (runnerLocked(r, game.elapsed) || Math.abs(supportElevation(r)+r.height-landElevation(position)) > .76 || !eligible(r)) continue;
    const x = nearestOnTrack(position, before);
    if (before > x + .55 || r.distance < x - .55) continue;
    const t = Math.max(0, x - .55 - before) / Math.max(.001, r.distance - before);
    if (t < entry) {
      entry = t;
      winner = r;
    }
  }
  return winner;
}

function shotOrigin(runner, facing) {
  return {
    x: runner.distance + facing * .35,
    z: supportElevation(runner) + runner.height + Math.min(1.24, visibleBodyHeight(runner) * .72)
  };
}

function aimVector(dx, dz) {
  const length = Math.hypot(dx, dz);
  return length < .001 ? { x: 1, z: 0 } : { x: dx / length, z: dz / length };
}

// Release-frame nock (47,16) relative to the foot pivot (29,36).
function playerSlingOrigin(r) {
  return {x:r.distance+18*.078,z:supportElevation(r)+r.height+20*.078*visibleBodyHeight(r)/1.9};
}

function newPellet(kind, owner, direction,origin=shotOrigin(owner,Math.sign(direction.x)||1)) {
  return { kind, owner, x: origin.x, z: origin.z, previousX: origin.x, previousZ: origin.z, direction, age: 0, drop: 0 };
}

// An arcade light pellet. The preview and the moving sprite sample exactly
// the same weather curve. Rain only pulls down slingshot pellets.
function movePellet(shot, phase, dt) {
  const wet = shot.kind === "sling" && (phase === "rain" || phase === "storm");
  const speed = shot.kind === "gun" ? 44 : wet ? 13 : 22;
  const pull = wet ? (phase === "storm" ? 50 : 36) : 0;
  shot.previousX = shot.x;
  shot.previousZ = shot.z;
  shot.x += shot.direction.x * speed * dt;
  shot.z += (shot.direction.z * speed - shot.drop) * dt - pull * dt * dt / 2;
  shot.drop += pull * dt;
  shot.age += dt;
}

function groundContact(shot) {
  const from = shot.previousZ - surfaceElevation(shot.previousX);
  const to = shot.z - surfaceElevation(shot.x);
  if (from <= 0) return 0;
  const ground=to>0 ? Infinity : from/(from-to);
  return Math.min(ground,townObstacleContact(shot.previousX,shot.previousZ,shot.x,shot.z));
}

function crate(kind, x, height) {
  return {kind, position:x, base:landElevation(x), height, visible:kind!=="cache", brokenAt:null,
    loot:null, lootZ:landElevation(x), dropSpeed:0, taken:false};
}

function hoistPose(time, wind) {
  return { x:CRANE.tip + Math.sin(time*.91)*(.075+wind*.27),
    bottom:PIER_LEVEL+2.05+.21*Math.sin(time*.62),
    angle:.25 + .32*Math.sin(time*.62) };
}

class CargoPort {
  constructor(random) {
    this.random = random;
    this.hoist=hoistPose(0,0);
    this.suspended=crate("suspended",this.hoist.x,.84);
    this.suspended.base=this.hoist.bottom;
    this.cacheHome=COURSE.yard+(LONG_ROUTE?70:3.35);
    this.cache=crate("cache",this.cacheHome,.67);
    this.crates=[crate("ground",COURSE.yard+(LONG_ROUTE?52:-4.55),.74),
      crate("ground",COURSE.yard+(LONG_ROUTE?114:25.5),.78),this.suspended,this.cache];
    this.merchant = { position: COURSE.yard + (LONG_ROUTE?205:42.2), stunnedUntil: 0, hasGun: true, forecasted: false };
    this.slingPosition = COURSE.farPier + .45;
    this.slingTaken = false;
    this.playerSlingAim=null;
    this.playerSlingReadyAt=0;
    this.attacks = { sling: { next: Infinity, aim: null }, gun: { next: Infinity, aim: null } };
    this.shots = [];
  }

  updateCargo(game,dt) {
    const age=game.rainAge;
    if(this.onEnvironmentClock){
      for(const box of this.crates){
        if(box.brokenAt!==null && !box.taken && game.environmentTime<box.brokenOnClock-1e-6){
          box.brokenAt=null;box.loot=null;box.dropSpeed=0;
        }
      }
    }
    const gust=smoothProgress((age-WIND_START_AGE)/1.15)*(1-smoothProgress((age-HEAVY_RAIN_AGE+.9)/.9));
    this.hoist=hoistPose(game.environmentTime,gust);
    if (this.suspended.brokenAt===null) {
      this.suspended.position=this.hoist.x;
      this.suspended.base=this.hoist.bottom;
    }
    if (this.cache.brokenAt===null) {
      const t=smoothProgress((age-WIND_START_AGE-1.6)/(HEAVY_RAIN_AGE-WIND_START_AGE-1.6));
      this.cache.visible=t>.005;
      this.cache.position=this.cacheHome+t*3.45;
      this.cache.base=landElevation(this.cache.position)+.24*(1-t);
    }
    for(const box of this.crates) {
      if (box.brokenAt===null || !box.loot || box.taken) continue;
      const floor=landElevation(box.position);
      if (box.lootZ>floor) {
        box.lootZ=Math.max(floor,box.lootZ-box.dropSpeed*dt-6*dt*dt);
        box.dropSpeed+=12*dt;
      }
    }
  }

  crateContact(x0, z0, x1, z1, padding = 0) {
    let first = null;
    for (const box of this.crates) {
      if (!box.visible || box.brokenAt !== null) continue;
      const x = nearestOnTrack(box.position, x0), base = box.base;
      const t = boxEntry(x0 - x, z0, x1 - x, z1, -.56 - padding, .56 + padding, base - .05 - padding, base + box.height + padding);
      if (t !== Infinity && (!first || t < first.t)) first = { box, x, z: base + box.height * .53, t };
    }
    return first;
  }

  breakBox(box, now) {
    if (!box.visible || box.brokenAt !== null) return;
    if (box.breakable === false) { box.bouncedAt = now; return; }
    box.brokenAt = now;
    box.lootZ=box.base;
    if(this.onEnvironmentClock && box.kind==="suspended")box.loot="sling";
    else {
      const roll=this.onEnvironmentClock?(box.lootRoll??=this.random()):this.random();
      box.loot=roll<.35?"shield":roll<.70?"boost":null;
    }
    if (this.onEnvironmentClock) box.brokenOnClock = this.clock;
  }

  wantsCrate(runner, pace, now) {
    const d = trackPosition(runner.distance);
    if (runner.platform || d < COURSE.farPier || d >= COURSE.road || runner.nextCrateAt > now ||
      (runner.shield && runner.boostUntil > now + 1)) return false;
    return this.crates.some(box => {
      if (!box.visible || box.brokenAt !== null || box.breakable === false) return false;
      const ahead = nearestOnTrack(box.position, runner.distance) - runner.distance;
      const descent=jumpDescent(runner,box.base+box.height);
      if(descent===null||ahead<=0)return false;
      return Math.abs(ahead - pace * descent) < .39;
    });
  }

  visit(game, oldP, oldQ, oldPZ, oldQZ) {
    const now = game.elapsed, rival = game.target;
    if (!this.slingTaken && this.slingExposed !== false) {
      const marker = nearestOnTrack(this.slingPosition, oldQ);
      if (oldQ <= marker && rival.distance >= marker) {
        this.slingTaken = true;
        rival.hasSling = true;
        this.attacks.sling.next = now + SLING_INTERVAL;
        rival.foundSlingAt = now;
      }
    }
    for (const box of this.crates) {
      if (!box.visible) continue;
      if (box.brokenAt === null) {
        for (const [r, oldZ, before] of [[game.player, oldPZ, oldP], [rival, oldQZ, oldQ]]) {
          const x = nearestOnTrack(box.position, r.distance), top = box.base + box.height;
          const newZ = supportElevation(r) + r.height;
          if (oldZ > top && newZ <= top && newZ < oldZ) {
            const fraction = (oldZ - top) / (oldZ - newZ);
            if (Math.abs(before + (r.distance - before) * fraction - x) <= .67) this.breakBox(box, now);
          }
        }
      }
      const pickupX=box.lootX??box.position+.38;
      if (!box.loot || box.taken || box.lootReady===false || box.lootZ>landElevation(pickupX)+.04) continue;
      const taker=firstCollector(game,oldP,oldQ,pickupX,r=>box.loot==="sling"?
        r===game.player&&!r.hasSling:box.loot!=="shield"||!r.shield);
      if (!taker) continue;
      box.taken = true;
      if(box.loot==="sling"){taker.hasSling=true;game.heldItem="sling";}
      else if (box.loot === "shield") taker.shield = true;
      else {
        taker.boostUntil = now + FRUIT_BOOST_TIME;
        taker.boostSource = "supply";
      }
    }
    const merchant = this.merchant;
    if (merchant.hasGun && merchant.stunnedUntil > now) {
      const taker = firstCollector(game, oldP, oldQ, merchant.position + .35, () => true);
      if (taker) {
        merchant.hasGun = false;
        taker.gunAmmo = FLASH_ROUNDS;
        if (taker === game.player) game.heldItem = "gun";
        else this.attacks.gun.next = now + 1.5;
      }
    }
  }

  lightning(position, now) {
    const m = this.merchant;
    if (Math.abs(nearestOnTrack(m.position, position) - position) <= STRIKE_RADIUS) m.stunnedUntil = now + MERCHANT_STUN;
  }

  firePlayer(game, x, z) {
    const p = game.player, origin = shotOrigin(p, x >= p.distance ? 1 : -1);
    const dir = aimVector(x - origin.x, z - origin.z);
    this.shots.push(newPellet("gun", p, dir));
    p.gunAmmo--;
    game.lastThrowAt = game.elapsed;
    game.chooseAvailableItem();
  }

  aimPlayerSling(game,x,z) {
    if(!game.player.hasSling||this.playerSlingAim||game.elapsed<this.playerSlingReadyAt)return false;
    const origin=playerSlingOrigin(game.player);
    this.playerSlingAim={direction:aimVector(x-origin.x,z-origin.z),started:game.elapsed,fireAt:game.elapsed+SLING_WARNING};
    return true;
  }

  releasePlayerSling(game) {
    const aim=this.playerSlingAim;
    if(!aim)return;
    if(game.heldItem!=="sling"||runnerLocked(game.player,game.elapsed)){this.playerSlingAim=null;return;}
    if(game.elapsed+1e-8<aim.fireAt)return;
    this.shots.push(newPellet("sling",game.player,aim.direction,playerSlingOrigin(game.player)));
    game.lastUseKind="sling";game.lastThrowAt=game.elapsed;
    this.playerSlingReadyAt=game.elapsed+PLAYER_SLING_COOLDOWN;
    this.playerSlingAim=null;
  }

  planAttack(game, kind) {
    const r = game.target, now = game.elapsed, timer = this.attacks[kind];
    const warning = kind === "sling" ? SLING_WARNING : .70;
    if ((kind === "sling" && !r.hasSling) || (kind === "gun" && !r.gunAmmo)) {
      timer.aim = null;
      return;
    }
    if (runnerLocked(r, now)) {
      timer.aim = null;
      timer.next = Math.max(timer.next, now + warning);
      return;
    }
    if (now + 1e-8 < timer.next - warning) return;
    if (!timer.aim) {
      if (kind === "gun" && Math.abs(timer.next - this.attacks.sling.next) < 1.15) {
        timer.next = this.attacks.sling.next + 1.35;
        return;
      }
      const p = game.player;
      const origin = shotOrigin(r, p.distance >= r.distance ? 1 : -1);
      timer.aim = aimVector(p.distance - origin.x, supportElevation(p) + p.height + visibleBodyHeight(p) * .55 - origin.z);
    }
    if (now + 1e-8 < timer.next) return;
    this.shots.push(newPellet(kind, r, timer.aim));
    if (kind === "gun") r.gunAmmo--;
    r.firedAt = now;
    r.firedWeapon=kind;
    timer.aim = null;
    timer.next = now + (kind === "sling" ? SLING_INTERVAL : 2.7);
  }

  warningPath(game, kind,owner=game.target) {
    const aim=owner===game.player?this.playerSlingAim?.direction:this.attacks[kind].aim;
    if (!aim) return [];
    const origin=owner===game.player?playerSlingOrigin(owner):undefined;
    const shot=newPellet(kind,owner,aim,origin),points=[[shot.x,shot.z]];
    for (let i = 0; i < 66; i++) {
      movePellet(shot, game.weatherPhase, 1 / 30);
      const crate = this.crateContact(shot.previousX, shot.previousZ, shot.x, shot.z);
      const hull = game.harbour.stoneContact(shot.previousX, shot.previousZ, shot.x, shot.z, true);
      const hit = Math.min(crate?.t ?? Infinity, hull?.t ?? Infinity, groundContact(shot));
      if (hit !== Infinity) {
        points.push([shot.previousX + (shot.x - shot.previousX) * hit, shot.previousZ + (shot.z - shot.previousZ) * hit]);
        break;
      }
      points.push([shot.x, shot.z]);
    }
    return points;
  }

  moveShots(game, dt, oldP, oldPZ, oldQ, oldQZ) {
    this.shots = this.shots.filter(shot => {
      movePellet(shot, game.weatherPhase, dt);
      const atPlayer = shot.owner === game.target, other = atPlayer ? game.player : game.target;
      const before = atPlayer ? oldP : oldQ, beforeZ = atPlayer ? oldPZ : oldQZ;
      const hit = runnerContact(shot.previousX - before, shot.previousZ - beforeZ, shot.x - other.distance,
        shot.z - supportElevation(other) - other.height, other, game.elapsed);
      const crate = this.crateContact(shot.previousX, shot.previousZ, shot.x, shot.z);
      const hull = game.harbour.stoneContact(shot.previousX, shot.previousZ, shot.x, shot.z);
      const ground = groundContact(shot);
      if (ground !== Infinity && ground < Math.min(hit, crate?.t ?? Infinity, hull?.t ?? Infinity)) return false;
      if (crate && crate.t <= hit && crate.t <= (hull?.t ?? Infinity)) {
        this.breakBox(crate.box, game.elapsed);
        return false;
      }
      if (hull && hull.t <= hit) {
        game.harbour.damage(hull.boat, game.elapsed);
        return false;
      }
      if (hit !== Infinity) {
        if(shot.owner===game.player && other===game.target)game.audioMarks.hit++;
        stunRunner(other, game.elapsed, shot.kind === "sling" ? 2 : 3, shot.kind);
        return false;
      }
      return shot.age < 2.2 && ground === Infinity;
    });
  }
}
