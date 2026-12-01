const test = require("node:test");
const assert = require("node:assert/strict");
const { COURSE, TRACK_LENGTH, newRun, step, advance, until, terrainPace, supportElevation,
  landElevation, WIND_START_AGE, HEAVY_RAIN_AGE, GALE_PACE, TOWN_HOUSES, TOWN_WALLS,
  townLocal, streetTop, insideHouse, wantsTownJump, canTag, townObstacleContact } = require("./simulation.cjs");

function startAtQuay() {
  const g = newRun(2);
  g.player.distance = COURSE.farPier + 1;
  g.target.distance = COURSE.road + 16;
  g.elapsed = g.environmentTime = 43;
  g.rainStartedAt = 5;
  return g;
}

test("running straight is blocked by a real sill; a standing jump releases the runner", () => {
  const g = startAtQuay();
  until(g, () => g.player.streetBlock, 5);
  const wall = g.player.streetBlock, stopped = g.player.distance;
  assert.equal(wall, TOWN_WALLS[0]);
  advance(g, .45);
  assert.ok(Math.abs(g.player.distance - stopped) < 1e-8);
  g.jump();
  until(g, () => townLocal(g.player.distance) > wall.b, 1);
});

test("both routes reach the exit, the lower one through all six rooms and the faster one over the roofs", () => {
  function traverse(upper) {
    const g = startAtQuay(), rooms = new Set(), tiles = new Set(), start = g.elapsed;
    for (let i = 0; i < 15 / step && g.player.distance < COURSE.road; i++) {
      const p = g.player, pace = 6.35 * terrainPace(p, g.wetness, g.weatherPhase);
      if (upper ? wantsTownJump(g, p, pace) : p.streetBlock && !p.height && !p.verticalSpeed) g.jump();
      g.step(step, false);
      if (insideHouse(p)) rooms.add(insideHouse(p));
      if (p.platform?.kind === "roof") tiles.add(p.platform);
    }
    assert.ok(g.player.distance >= COURSE.road);
    return { rooms, tiles, time: g.elapsed - start };
  }
  const street = traverse(false), roof = traverse(true);
  assert.equal(street.rooms.size, TOWN_HOUSES.length);
  assert.equal(street.tiles.size, 0);
  assert.equal(roof.tiles.size, TOWN_HOUSES.length);
  assert.ok(roof.time + 1 < street.time);
});

test("a solid roof blocks jumping and projectiles from below and separates the two racers", () => {
  const g = newRun(), house = TOWN_HOUSES[0], x = house.a + .5, d = COURSE.yard + x;
  g.player.distance = g.target.distance = d;
  const floor = landElevation(d), ceiling = streetTop(house, x);
  g.jump();
  let max = floor;
  for (let i = 0; i < 120; i++) {
    g.harbour.move(g.player, 0, step);
    max = Math.max(max, supportElevation(g.player) + g.player.height);
  }
  assert.ok(max < ceiling - 1.55 && max > floor + .15);
  assert.equal(g.player.platform, null);
  assert.ok(townObstacleContact(d, floor + .25, d, ceiling + 2) < 1);
  assert.equal(townObstacleContact(d, floor + .7, d + 1, floor + .7), Infinity);
  g.target.platform = house;
  assert.equal(canTag(g.player, g.target), false);
  g.player.platform = house;
  assert.ok(canTag(g.player, g.target));
  g.target.distance += TRACK_LENGTH;
  assert.equal(canTag(g.player, g.target), false);
});

test("missing the jump across a roof gap drops the player to the lower house", () => {
  const g = newRun(), a = TOWN_HOUSES[0], next = TOWN_HOUSES[1];
  g.player.distance = COURSE.yard + a.b - .1;
  g.player.platform = a;
  for (let i = 0; i < 145; i++)g.harbour.move(g.player, 6, step);
  assert.equal(g.player.platform, null);
  assert.equal(insideHouse(g.player), next);
});

test("street-level supplies cannot be collected through a roof", () => {
  const g = newRun(), m = g.port.merchant, house = TOWN_HOUSES.at(-1);
  g.player.distance = m.position + .35;
  g.player.platform = house;
  g.elapsed = 4;
  g.port.lightning(m.position, 4);
  const visit = () => g.port.visit(g, g.player.distance - .04, g.target.distance - .04,
    supportElevation(g.player), supportElevation(g.target));
  visit();
  assert.equal(g.player.gunAmmo, 0);
  assert.ok(m.hasGun);
  g.player.platform = null;
  visit();
  assert.equal(g.player.gunAmmo, 2);
  assert.equal(m.hasGun, false);
});

test("the round finishes on contact on the same level, or on time across separate storeys", () => {
  for (const roof of [false, true]) {
    const g = newRun(), house = TOWN_HOUSES[1];
    g.player.distance = g.target.distance = COURSE.yard + (house.a + house.b) / 2;
    if (roof) g.target.platform = house;
    g.elapsed = 60 - step / 2;
    g.step(step, false);
    assert.equal(g.phase, roof ? "expired" : "caught");
  }
});

test("the crane has one destructible hanging load with falling loot and only two ordinary ground crates", () => {
  const g = newRun(), box = g.port.suspended;
  assert.equal(g.port.crates.filter(b => b.kind === "suspended").length, 1);
  assert.equal(g.port.crates.filter(b => b.kind === "ground").length, 2);
  assert.equal(g.port.crates.filter(b => b.visible).length, 3);
  g.player.distance = COURSE.yard - 7.3;
  g.target.distance = COURSE.road + 5;
  g.port.random = () => .1;
  assert.ok(box.base > landElevation(box.position) + 1.7);
  assert.ok(g.throwStone(box.position, box.base + box.height * .5));
  until(g, () => box.brokenAt !== null, 1);
  assert.equal(box.loot, "shield");
  assert.ok(box.lootZ > landElevation(box.position) + 1);
  assert.equal(g.port.crates.filter(b => b.brokenAt !== null).length, 1);
  advance(g, .85);
  assert.equal(box.lootZ, landElevation(box.position));
  assert.equal(g.port.suspended, box);
});

test("wind pushes a cache out of its hatch; an intact cache can rewind, a broken cache cannot be rolled again", () => {
  const g = newRun(), box = g.port.cache, start = box.position;
  g.port.breakBox(box, 0);
  assert.equal(box.brokenAt, null);
  assert.equal(g.port.crateContact(start, box.base + .3, start, box.base + .3), null);
  g.rainStartedAt = 5;
  function setClock(t) {
    g.elapsed++;
    g.environmentTime = t;
    g.port.updateCargo(g, step);
  }
  setClock(15);
  const mid = box.position;
  assert.ok(box.visible && mid > start);
  setClock(20.1);
  assert.ok(box.position > mid + 1.5);
  setClock(11.5);
  assert.equal(box.visible, false);
  assert.equal(box.position, start);
  setClock(16);
  g.port.breakBox(box, g.elapsed);
  const spent = box.position, roll = box.loot;
  setClock(10);
  setClock(24);
  g.port.breakBox(box, g.elapsed);
  assert.equal(box.position, spent);
  assert.equal(box.loot, roll);
  assert.equal(g.port.crateContact(spent, box.base + .3, spent, box.base + .3), null);
});

test("gale appears on the reversible weather clock, drops ripe fruit and slows both racers", () => {
  const g = newRun(), ripe = g.orchard.trees.at(-1).fruits[0];
  advance(g, 11.8);
  assert.equal(g.weatherPhase, "rain");
  assert.equal(ripe.state, "ripe");
  advance(g, .3);
  assert.equal(g.weatherPhase, "wind");
  assert.equal(ripe.state, "falling");
  const x = ripe.position;
  advance(g, .33);
  assert.notEqual(ripe.position, x);
  advance(g, 1, true);
  assert.equal(g.weatherPhase, "rain");
  assert.equal(ripe.state, "ground");
  for (const r of [g.player, g.target]) {
    for (const d of [10, COURSE.nearPier + 1, COURSE.sea + 10, COURSE.yard + 9]) {
      r.distance = d;
      assert.ok(Math.abs(terrainPace(r, .2, "wind") / terrainPace(r, .2, "clear") - GALE_PACE) < 1e-8);
    }
    r.boat = g.harbour.boats[0];
    assert.equal(terrainPace(r, 0, "wind"), 1.42 * GALE_PACE);
  }
});

test("all gale waves are favourable, including on rewind, and only an active jump earns the surf boost", () => {
  const g = newRun(), start = 5 + WIND_START_AGE, end = 5 + HEAVY_RAIN_AGE;
  for (const reverse of [false, true]) {
    for (let t = start + .25; t < end; t += .29) {
      g.waves.update(t, reverse, start, end);
      assert.ok(g.waves.active.length && g.waves.active.every(w => w.direction === 1));
    }
  }
  g.player.distance = g.waves.active[0].x;
  assert.equal(g.waves.pace(g.player, 1), 1);
  g.elapsed = 1;
  g.jump();
  assert.equal(g.waves.pace(g.player, 1), 1.35);
});
