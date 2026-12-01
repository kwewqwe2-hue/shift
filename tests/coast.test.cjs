const test = require("node:test");
const assert = require("node:assert/strict");
const { COURSE, TRACK_LENGTH, HULL_HP, SEA_LEVEL, DECK_LEVEL, terrainAt, landElevation,
  isSwimming, supportElevation, step, newRun, advance, until } = require("./simulation.cjs");

function twoPilots() {
  const g = newRun();
  until(g,()=>g.player.distance>=COURSE.sea-1.35,20);
  assert.equal(terrainAt(g.player.distance), "pier");
  assert.ok(g.target.boat);
  g.jump();
  assert.equal(g.player.boat, null);
  until(g, () => g.player.boat !== null, 1.2);
  g.heldItem="stone";
  assert.notEqual(g.player.boat, g.target.boat);
  return g;
}

function strikeAt(g, position) {
  const slot = g.orchard.strikes[0];
  slot.position = position;
  g.rainStartedAt = 5;
  g.elapsed = g.environmentTime = 5 + slot.impact;
  g.orchard.lightning(g, slot.impact - step);
}

test("extended meadow, continuous descent, two piers, sea, cargo yard and empty return sector", () => {
  const g = newRun();
  assert.ok(g.orchard.trees.length>1 && g.orchard.trees.every(tree=>terrainAt(tree.position)==="grass"));
  for (const [position, zone] of [[0,"grass"],[COURSE.slope+2,"slope"],[COURSE.nearPier+1,"pier"],
    [COURSE.sea+5,"sea"],[COURSE.farPier+2,"pier"],[COURSE.yard+4,"port"],[COURSE.road+3,"road"]]) {
    assert.equal(terrainAt(position), zone);
    assert.equal(terrainAt(position+TRACK_LENGTH), zone);
  }
  assert.ok(landElevation(COURSE.slope) > landElevation(COURSE.nearPier));
  assert.equal(landElevation(TRACK_LENGTH-0.001), landElevation(0));
});

test("both runners slide downhill faster when it rains", () => {
  function travel(wet) {
    const g=newRun();g.player.distance=COURSE.slope+.3;g.target.distance=COURSE.slope+10;
    if (wet) {g.elapsed=g.environmentTime=10;g.rainStartedAt=5;}
    advance(g,0.25);
    return [g.player.distance-COURSE.slope-.3,g.target.distance-COURSE.slope-10];
  }
  const dry=travel(false),wet=travel(true);
  assert.ok(wet[0]>dry[0]*1.1 && wet[1]>dry[1]*1.1);
  assert.ok(dry[0]>.25*6.35 && dry[1]>.25*5.92);
});

test("both competitors land on separate live decks, steer across, and get off at the far pier", () => {
  const g=twoPilots(), mine=g.player.boat, theirs=g.target.boat;
  assert.equal(supportElevation(g.player),DECK_LEVEL+mine.swell);
  const from=g.player.distance;
  advance(g,0.6);
  assert.ok(g.player.distance-from>3.4);
  assert.equal(mine.driver,g.player);
  until(g,()=>g.player.distance>=COURSE.farPier,8);
  assert.equal(g.player.boat,null);assert.equal(g.target.boat,null);
  assert.equal(mine.driver,null);assert.equal(theirs.driver,null);
  advance(g,3);
  assert.ok(mine.position>=COURSE.farPier && theirs.position>=COURSE.farPier);
  assert.equal(mine.hp,HULL_HP);
});

test("walking off the pier does not board; swimmers can jump onto a surviving boat", () => {
  const g=newRun();g.player.distance=COURSE.sea-.05;g.target.distance=COURSE.farPier+8;
  until(g,()=>isSwimming(g.player),1);
  assert.equal(g.player.boat,null);
  g.jump();
  until(g,()=>g.player.boat!==null,1);
  assert.equal(g.player.boat.id,1);
});

test("when the fleet is gone both can swim, and a swimmer climbs out at the far pier", () => {
  const g=newRun();
  for(const b of g.harbour.boats){g.harbour.damage(b,0);g.harbour.damage(b,0);}
  g.player.distance=COURSE.sea+.2;g.target.distance=COURSE.farPier-4;
  const p=g.player.distance,q=g.target.distance;advance(g,.5);
  assert.ok(isSwimming(g.player) && isSwimming(g.target));
  assert.ok(g.player.distance-p>0 && g.player.distance-p<1.2);
  assert.ok(g.target.distance-q>0 && g.target.distance-q<1.2);
  until(g,()=>g.player.distance>=COURSE.farPier,27);
  assert.equal(terrainAt(g.player.distance),"pier");
  assert.ok(!isSwimming(g.player));
});

test("an empty hull takes projectile damage before boarding, independently of its neighbours", () => {
  const g=newRun();g.player.distance=COURSE.nearPier+1;g.target.distance=COURSE.farPier+7;
  const [first,second]=g.harbour.boats;
  assert.ok(g.throwStone(first.position,SEA_LEVEL+.12));
  until(g,()=>first.hp===1,1);
  assert.equal(first.state,"moored");assert.equal(second.hp,2);
  assert.equal(g.throwStone(first.position,SEA_LEVEL+.12),false);
  until(g,()=>g.throwCooldown===0,2);
  assert.ok(g.throwStone(first.position,SEA_LEVEL+.12));
  until(g,()=>first.state==="sunk",1);
  assert.equal(first.hp,0);assert.equal(second.hp,2);
  assert.equal(g.harbour.freeDeckAt(first.position),undefined);
});

test("a moving boat can be sunk by stones and immediately releases its rider into the sea", () => {
  const g=twoPilots(), boat=g.player.boat;
  for(let hit=1;hit<=2;hit++){
    assert.ok(g.throwStone(boat.position+.45,SEA_LEVEL+.12));
    until(g,()=>boat.hp===2-hit,1);
    if(hit===1)until(g,()=>g.throwCooldown===0,2);
  }
  assert.equal(boat.state,"sunk");assert.equal(boat.driver,null);
  assert.ok(isSwimming(g.player));
});

test("a lightning-struck hull loses HP, burns on chase time, and can sink under its pilot", () => {
  const g=twoPilots(), boat=g.player.boat, other=g.target.boat;
  strikeAt(g,boat.position);
  assert.equal(boat.hp,1);assert.equal(boat.burningAt,g.elapsed);assert.equal(other.hp,2);
  assert.equal(g.harbour.waterStrikeAt,-Infinity);
  advance(g,1.9,true);
  assert.equal(boat.hp,1);assert.equal(g.player.boat,boat);
  advance(g,0.15,true);
  assert.equal(boat.hp,0);assert.ok(isSwimming(g.player));assert.equal(other.hp,2);
  g.start();
  assert.ok(g.harbour.boats.every(b=>b.state==="moored" && b.hp===2 && b.burningAt===null));
});

test("lightning in open water paralyses every swimmer for two seconds, including distant swimmers", () => {
  const g=newRun();
  g.player.distance=COURSE.sea+12;g.target.distance=COURSE.farPier-9;
  strikeAt(g,COURSE.sea+20);
  for(const r of [g.player,g.target]) {
    assert.equal(r.stunUntil,g.elapsed+2);assert.equal(r.waterShock,true);
  }
  const p=g.player.distance,q=g.target.distance;
  advance(g,2,true);
  assert.ok(Math.abs(g.player.distance-p)<1e-8 && Math.abs(g.target.distance-q)<1e-8);
  advance(g,.1,true);assert.ok(g.player.distance>p && g.target.distance>q);
});

test("open-water conduction does not stun a distant pilot or a runner on the pier", () => {
  const g=twoPilots();
  const boat=g.player.boat;
  g.target.boat.driver=null;g.target.boat=null;g.target.distance=COURSE.farPier+3;
  strikeAt(g,COURSE.farPier-12);
  assert.equal(g.player.stunUntil,0);assert.equal(g.target.stunUntil,0);
  assert.equal(boat.hp,2);
});
