"use strict";

const FRUIT_BOOST_TIME = 4;
const FRUIT_BOOST_FACTOR = 1.28;
const LIGHTNING_WARNING = typeof LONG_ROUTE!=="undefined" && LONG_ROUTE ? 1.5 : 2;
const LIGHTNING_STUN = 2;
const STRIKE_RADIUS = 1.35;
const TREE_BURN_TIME = 3;
const TREE_FALL_TIME = 0.65;
const LOG_LEFT = -0.23;
const LOG_WIDTH = 1.48;
const LOG_HEIGHT = 0.46;
const TRIP_TIME = 0.95;
const FRUIT_HEIGHT = 0.17;
const RIPE_HANG=.20;
const TREE_PIXEL_METRES=.046;
const TREE_ROOT_BURY=.055;

const TREE_RAINFALL = { clear: 0, rain: 0.7, wind: 0, storm: 1, after: 0 };

function nearestOnTrack(position, reference) {
  return position + Math.round((reference - position) / TRACK_LENGTH) * TRACK_LENGTH;
}

function treeSize(tree) { return tree.baseSize + 0.38 * tree.growth; }

// The body is uniformly scaled about its painted root. Frame selection is
// shared by collision and drawing so the animated crown owns its sockets.
function standingTreePose(tree,phase,clock,now,atlas=globalThis.RobberyAtlas,growth=tree.growth) {
  const id=tree.condition==="burning"?"orchard.tree_burn":phase==="wind"?"orchard.tree_wind":
    tree.landmark?"orchard.tree_back":"orchard.tree_grow";
  const asset=atlas?.assets[id];
  if(!asset)return null;
  let index=0;
  if(id==="orchard.tree_grow")index=Math.round(Math.max(0,Math.min(1,growth))*(asset.count-1));
  else if(asset.count>1){
    const durations=asset.duration_ms,total=durations.reduce((sum,n)=>sum+n,0);
    const time=Math.max(0,(id==="orchard.tree_burn"?now-tree.ignitedAt:clock)*1000);
    let ms=asset.playback==="loop"?time%total:Math.min(time,total-1);
    while(index<asset.count-1&&ms>=durations[index]){
      ms-=durations[index];
      index++;
    }
  }
  return {id,index,root:asset.frames[index].rootContact??asset.pivot,anchors:asset.anchors[index]};
}

function treeSocket(tree,fruit,pose=tree.branchPose,growth=tree.growth) {
  const size=tree.baseSize+.38*growth,ground=landElevation(tree.position);
  const point=pose?.anchors[fruit.socket];
  if(!point)return {x:tree.position+fruit.branchX*size,y:ground+fruit.branchY*size};
  const unit=TREE_PIXEL_METRES*size;
  return {x:tree.position+(point[0]-pose.root[0])*unit,
    y:ground-TREE_ROOT_BURY+(pose.root[1]-point[1])*unit};
}

function fruitDistance(tree, fruit) {
  return fruit.state === "ripe" || fruit.state === "bud"
    ? treeSocket(tree,fruit).x : fruit.position;
}

function fruitHeight(tree, fruit) {
  return fruit.state === "ripe" || fruit.state === "bud"
    ? treeSocket(tree,fruit).y-(LONG_ROUTE&&fruit.state==="ripe"?RIPE_HANG:0) : fruit.height;
}

function fruitContact(x0, y0, x1, y1, x, y, radius) {
  const dx = x1 - x0, dy = y1 - y0;
  const ox = x0 - x, oy = y0 - y;
  const c = ox*ox + oy*oy - radius*radius;
  if (c <= 0) return 0;
  const a = dx*dx + dy*dy;
  const b = ox*dx + oy*dy;
  const discriminant = b*b - a*c;
  if (a === 0 || discriminant < 0) return Infinity;
  const entry = (-b - Math.sqrt(discriminant)) / a;
  return entry >= 0 && entry <= 1 ? entry : Infinity;
}

function createTree(position, growth, baseSize, landmark) {
  const branches = [[-1.05, 2.88, 0.73], [0.97, 3.09, 0.89]];
  return {
    position, growth, baseSize, landmark, condition: "standing", rainfall: 0, wetness: 0, ignitedAt: 0,
    fruits: branches.map(([branchX, branchY, ripensAt],i) => ({
      socket:i===0?"branch_1":"branch_3",branchX, branchY, ripensAt, state: "bud", wetness: 0, position: 0, height: 0, fallSpeed: 0,
    })),
  };
}

class TrackEnvironment {
  constructor(random) {
    this.random = random;
    this.distantTreeWarned = false;
    this.trees = [createTree(LONG_ROUTE?TRACK_LENGTH-.35:1.35,.44,.73,true), createTree(LONG_ROUTE?33:18.5,.30,.64,false),
      createTree(LONG_ROUTE?85:35.6,.58,.62,false), createTree(LONG_ROUTE?108:52.2,.67,.69,false)];
    // Forecast slots live on the weather clock. A location is chosen once,
    // when its warning first appears, and stays fixed as the camera moves.
    this.strikes = [];
    let warning = HEAVY_RAIN_AGE + 0.4 + random()*0.65;
    while (warning + LIGHTNING_WARNING < RAIN_END_AGE) {
      this.strikes.push({ warning, impact: warning + LIGHTNING_WARNING, position: null, struckAt: null });
      warning += 3.6 + random()*0.9;
    }
  }

  grow(phase, wetness, now, dt, meadow) {
    for (const tree of this.trees) {
      tree.rainfall = TREE_RAINFALL[phase];
      tree.wetness = wetness;
      if (tree.condition === "standing") {
        const growthRate = 0.006 + 0.112 * tree.rainfall + 0.006 * tree.wetness;
        tree.growth = this.course ? this.course.growthAt(tree,this.course.clock) : Math.min(1, tree.growth + growthRate * dt);
        if(this.course)tree.branchPose=standingTreePose(tree,phase,this.course.clock,now,this.course.treeAtlas);
      }
      if (tree.condition === "burning" && now - tree.ignitedAt >= TREE_BURN_TIME) tree.condition = "falling";
      if (tree.condition === "falling") {
        const fall = (now-tree.ignitedAt-TREE_BURN_TIME)/TREE_FALL_TIME;
        // Low branches sweep a wider area than the trunk left on the road.
        if (meadow && fall >= .55) {
          meadow.killInSpan(tree.position, LOG_LEFT-.18, LOG_WIDTH+.35+treeSize(tree)*smoothProgress(fall));
        }
        if (fall >= 1-1e-8) tree.condition = "fallen";
      }
      for (const fruit of tree.fruits) {
        fruit.wetness = fruit.state === "ground" ? tree.wetness : tree.rainfall;
        if(this.course && tree.condition==="standing"){
          this.course.growFruit(tree,fruit);
          continue;
        }
        if (fruit.state === "bud" && tree.condition === "standing" && tree.growth >= fruit.ripensAt) fruit.state = "ripe";
        if (phase==="wind" && fruit.state==="ripe") {
          this.dropFruit({fruit, x:fruitDistance(tree,fruit), y:fruitHeight(tree,fruit)});
        }
        if (fruit.state === "falling") {
          if (phase==="wind") fruit.position=trackPosition(fruit.position+1.35*dt);
          fruit.height -= fruit.fallSpeed * dt + 6 * dt * dt;
          fruit.fallSpeed += 12 * dt;
          const floor=landElevation(fruit.position)+FRUIT_HEIGHT;
          if (fruit.height <= floor) {
            fruit.height = floor;
            fruit.state = "ground";
          }
        }
      }
    }
  }

  branchHit(x0, y0, x1, y1, radius = 0.29) {
    let best = null;
    for (const tree of this.trees) {
      for (const fruit of tree.fruits) {
        if (fruit.state !== "ripe") continue;
        const x = nearestOnTrack(fruitDistance(tree, fruit), x0);
        const y = fruitHeight(tree, fruit);
        const t = fruitContact(x0, y0, x1, y1, x, y, this.course?Math.max(.34,radius):radius);
        if (t !== Infinity && (!best || t < best.t)) best = { tree, fruit, x, y, t };
      }
    }
    return best;
  }

  dropFruit(hit) {
    if(this.course)hit.fruit.knocked={at:this.course.clock,x:trackPosition(hit.x),y:hit.y};
    hit.fruit.position = trackPosition(hit.x);
    hit.fruit.height = hit.y;
    hit.fruit.fallSpeed = 0;
    hit.fruit.state = "falling";
  }

  collectFruit(game, oldPlayer, oldTarget) {
    for (const tree of this.trees) {
      for (const fruit of tree.fruits) {
        if (fruit.state !== "ground") continue;
        let eater = null, first = Infinity;
        for (const [runner, before] of [[game.player, oldPlayer], [game.target, oldTarget]]) {
          if (runner.height > 0.50 || runnerLocked(runner, game.elapsed)) continue;
          const x = nearestOnTrack(fruit.position, before);
          if (before > x + 0.43 || runner.distance < x - 0.43) continue;
          const entry = Math.max(0, x - 0.43 - before) / Math.max(0.001, runner.distance - before);
          if (entry < first) { first = entry; eater = runner; }
        }
        if (eater) {
          fruit.state = "eaten";
          eater.boostUntil = game.elapsed + FRUIT_BOOST_TIME;
          eater.boostSource = "fruit";
        }
      }
    }
  }

  chooseStrikeSpot(game, slot) {
    const ahead = game.player.distance + 9 + this.random()*6;
    const merchant=game.port.merchant;
    if (!game.course && merchant.hasGun && !merchant.forecasted && [game.player,game.target].some(r=>{
      const aheadOfRunner=nearestOnTrack(merchant.position,r.distance)-r.distance;
      const approach=aheadOfRunner/Math.max(1,r.travelSpeed||0);
      return approach>LIGHTNING_WARNING-.2 && approach<LIGHTNING_WARNING+MERCHANT_STUN-.3;
    })) {
      merchant.forecasted=true;
      return merchant.position + (this.random()-.5)*.7;
    }
    const swimmers = [game.player, game.target].filter(isSwimming);
    if (swimmers.length && this.random() < 0.45) {
      const swimmer = swimmers[Math.floor(this.random() * swimmers.length)];
      const water = trackPosition(swimmer.distance) - 4 + this.random() * 13;
      return Math.max(COURSE.sea + 0.4, Math.min(COURSE.farPier - 0.4, water));
    }
    if (!this.distantTreeWarned && ["grass","road"].includes(terrainAt(game.player.distance))) {
      const waiting = this.trees.filter(tree => {
        const aheadOfRunner=trackPosition(tree.position-game.player.distance);
        return tree.condition==="standing" && aheadOfRunner>=24 && aheadOfRunner<=55 &&
          game.meadow.animals.some(a=>a.state==="alive" && Math.abs(a.position-tree.position)<4.2);
      });
      if (waiting.length) {
        this.distantTreeWarned=true;
        const tree=waiting[Math.floor(this.random()*waiting.length)];
        return trackPosition(tree.position-.6-this.random()*.45);
      }
    }
    const landmarks = [];
    const wildlife = game.meadow.animals.filter(a=>a.state==="alive" &&
      Math.abs(nearestOnTrack(a.position,ahead)-ahead)<13);
    if(wildlife.length)landmarks.push(nearestOnTrack(wildlife[Math.floor(this.random()*wildlife.length)].position,ahead));
    if (!game.course && merchant.hasGun && merchant.stunnedUntil<=game.elapsed) landmarks.push(nearestOnTrack(merchant.position,ahead));
    for (const tree of this.trees) {
      if (tree.condition === "standing") landmarks.push(nearestOnTrack(tree.position, ahead));
    }
    for (const boat of game.harbour.boats) {
      if (boat.hp && boat.state !== "arrived") {
        const forecast = boat.state === "sailing" ? Math.min(COURSE.farPier, boat.position + boat.speed * LIGHTNING_WARNING) : boat.position;
        landmarks.push(nearestOnTrack(forecast, ahead));
      }
    }
    const nearby = landmarks.filter(x => Math.abs(x - ahead) < 17);
    if (nearby.length && (slot === this.strikes[0] || this.random() < 0.48)) {
      const spot = nearby[Math.floor(this.random() * nearby.length)];
      return trackPosition(spot + (this.random() - 0.5) * 1.25);
    }
    const lane = this.random() < 0.55 ? game.player.distance : game.target.distance;
    return trackPosition(lane + 9 + this.random()*6);
  }

  lightning(game, previousAge) {
    const age = game.rainAge;
    if (age < HEAVY_RAIN_AGE || age >= RAIN_END_AGE) return;
    for (const slot of this.strikes) {
      if (slot.struckAt !== null || age < slot.warning) continue;
      if (slot.position === null) {
        slot.position = this.chooseStrikeSpot(game, slot);
      }
      if (previousAge >= slot.impact || age < slot.impact) continue;
      slot.struckAt = game.elapsed;
      this.impact(game,slot,true);
    }
  }

  impact(game,slot,hitShop) {
      // Called on the forward strike edge, independently of what the bolt hits.
      game.audioMarks.thunder++;
      const waterHit = game.harbour.strike(slot.position, game.elapsed, slot.damagedBoats);
      game.meadow.killInSpan(slot.position,-STRIKE_RADIUS,STRIKE_RADIUS);
      if(hitShop)game.port.lightning(slot.position,game.elapsed);
      for (const runner of [game.player, game.target]) {
        const conducted = waterHit && isSwimming(runner);
        const direct = Math.abs(nearestOnTrack(slot.position, runner.distance) - runner.distance) <= STRIKE_RADIUS;
        if ((!direct && !conducted)||slot.affectedRunners?.has(runner)) continue;
        stunRunner(runner,game.elapsed,LIGHTNING_STUN,conducted?"water":"lightning");
        slot.affectedRunners?.add(runner);
      }
      for (const tree of this.trees) {
        if (tree.condition !== "standing" || Math.abs(nearestOnTrack(tree.position, slot.position) - slot.position) > STRIKE_RADIUS) continue;
        tree.condition = "burning";
        tree.ignitedAt = game.elapsed;
        for (const fruit of tree.fruits) {
          if (fruit.state === "bud" || fruit.state === "ripe") fruit.state = "scorched";
        }
      }
      return waterHit;
  }

  logAhead(distance, reach) {
    return this.trees.some(tree => tree.condition === "fallen" &&
      trackPosition(tree.position + LOG_LEFT - distance) <= reach);
  }

  checkLogs(runner, before, beforeHeight, now) {
    for (const tree of this.trees) {
      if (tree.condition !== "fallen") continue;
      const left = nearestOnTrack(tree.position + LOG_LEFT, before);
      const right = left + LOG_WIDTH;
      if (runner.blockedBy === tree) {
        if (runner.height < LOG_HEIGHT) { runner.distance = left; return; }
        runner.blockedBy = null;
        continue;
      }
      if (runner.distance < left || before > right || runner.distance <= before) continue;
      const travel = runner.distance - before;
      const enter = Math.max(0, (left - before) / travel);
      const exit = Math.min(1, (right - before) / travel);
      const lift = runner.height - beforeHeight;
      if (Math.min(beforeHeight + lift*enter, beforeHeight + lift*exit) >= LOG_HEIGHT) continue;
      runner.distance = left;
      runner.height = 0;
      runner.verticalSpeed = 0;
      runner.blockedBy = tree;
      runner.tripUntil = now + TRIP_TIME;
      return;
    }
  }
}
