const test = require("node:test");
const assert = require("node:assert/strict");
const { newRun, step, advance, until, COURSE, SLING_INTERVAL, SLING_WARNING,
  landElevation, terrainPace, RIVAL_PACE, newPellet, movePellet, stunRunner } = require("./simulation.cjs");

function strike(g, position) {
  const event = g.orchard.strikes.find(s => s.struckAt === null);
  event.position = position;
  g.rainStartedAt = 5;
  g.environmentTime = g.elapsed = 5 + event.impact;
  g.orchard.lightning(g, event.impact - step);
}

test("live and dead meadow animals share stone effects, but can be thrown once per click without a timer", () => {
  const g = newRun();
  const [live, dead] = g.meadow.animals;
  g.meadow.killInSpan(dead.position, -.2, .2);
  assert.equal(dead.state, "dead");
  const still = dead.position;
  g.meadow.move(2, .25);
  assert.equal(dead.position, still);
  g.player.distance = dead.position + .1;
  g.meadow.gather(g, 0);
  assert.ok(g.player.animals.includes(live) && g.player.animals.includes(dead));
  g.heldItem = "stone";
  assert.ok(g.throwStone(18, 1.1));
  assert.ok(!g.throwStone(18, 1.1));
  g.heldItem = "animal";
  assert.ok(g.throwStone(18, 1.1));
  assert.ok(g.throwStone(18, 1.1));
  const [stone, a, b] = g.stones;
  assert.ok(a.animal && b.animal);
  for (const property of ["arc", "duration", "sideSpeed", "rise"]) assert.equal(stone[property], a[property]);
  assert.equal(g.player.animals.length, 0);
  assert.equal(g.heldItem, "stone");
  assert.ok(g.throwCooldown > 0);
  advance(g, .2);
  assert.ok(g.player.animals.every(item => item !== live && item !== dead));
});

test("roaming wildlife can die at a strike or falling trunk and remains collectible", () => {
  const g = newRun(4), [a, b] = g.meadow.animals;
  const before = a.position;
  g.meadow.move(.1, .2);
  assert.notEqual(a.position, before);
  strike(g, a.position);
  assert.equal(a.state, "dead");
  const tree = g.orchard.trees[2];
  b.position = tree.position + .8;
  tree.condition = "falling";
  tree.ignitedAt = 5;
  g.orchard.grow("storm", .8, 8.7, .01, g.meadow);
  assert.equal(tree.condition, "fallen");
  assert.equal(b.state, "dead");
  g.player.distance = b.position;
  g.meadow.gather(g, b.position - .1);
  assert.ok(g.player.animals.includes(b));
});

test("a following swell grants speed only on a jump; jumping an opposing swell avoids its slowdown", () => {
  for (const direction of [1, -1]) for (const who of ["player", "target"]) {
    const g = newRun(), r = g[who];
    g.waves.crests = [{ id: 8, birth: 0, direction, speed: 4, width: 2, size: .4 }];
    g.waves.update(3, false);
    r.distance = g.waves.active[0].x;
    assert.equal(g.waves.pace(r, g.elapsed), direction === 1 ? 1 : .66);
    if (who === "player") g.jump(); else r.chooseAction(g, 3, 2.3, .6);
    assert.ok(r.verticalSpeed > 0);
    assert.equal(g.waves.pace(r, g.elapsed), direction === 1 ? 1.35 : 1);
    const until = r.surfUntil;
    g.elapsed += .3;
    g.jumpRunner(r);
    assert.equal(r.surfUntil, until);
    r.height = 0;
    r.verticalSpeed = 0;
    g.jumpRunner(r);
    assert.equal(r.surfUntil, direction === 1 ? g.elapsed + 1.45 : until);
    g.waves.update(3, true);
    assert.equal(g.waves.at(r).direction, -direction);
  }
});

test("the raised cargo yard has slippery surfaces, faster for both competitors in the rain", () => {
  const g = newRun();
  assert.ok(RIVAL_PACE > 5.92);
  assert.ok(landElevation(COURSE.yard + 12) > landElevation(COURSE.yard + 23) + 1);
  for (const r of [g.player, g.target]) {
    for (const d of [22, COURSE.farPier + 1, COURSE.yard + 16]) {
      r.distance = d;
      assert.ok(terrainPace(r, .8, "rain") > terrainPace(r, 0, "clear"));
    }
  }
});

test("both runners can win crate supplies; a shield blocks precisely one stun and a box rolls once", () => {
  for (const who of ["player", "target"]) for (const [roll, loot] of [[.14, "shield"], [.55, "boost"], [.91, null]]) {
    const g = newRun(), box = g.port.crates[0], r = g[who];
    g.port.random = () => roll;
    g.port.breakBox(box, 1);
    g.port.random = () => 0;
    g.port.breakBox(box, 2);
    assert.equal(box.loot, loot);
    g.elapsed = 3;
    r.distance = box.position + .34;
    g.port.visit(g, g.player.distance - .08, g.target.distance - .08, 0, 0);
    if (loot === "shield") {
      assert.ok(r.shield);
      assert.equal(stunRunner(r, 3, 2, "water"), false);
      assert.equal(r.stunUntil, 0);
      assert.equal(r.shield, false);
      assert.equal(stunRunner(r, 3, 3, "gun"), true);
      assert.equal(r.stunUntil, 6);
    } else if (loot === "boost") {
      assert.equal(r.boostUntil, 7);
      assert.equal(r.boostSource, "supply");
    }
    else assert.ok(!r.shield && r.boostUntil === 0);
  }
});

test("stones break crates in flight and the rival deliberately jumps onto a useful one", () => {
  const g = newRun(), box = g.port.crates[1];
  g.player.distance = box.position - 5;
  g.target.distance = box.position + 15;
  assert.ok(g.throwStone(box.position, landElevation(box.position) + box.height * .5));
  until(g, () => box.brokenAt !== null, 1.2);
  const other = newRun(), first = other.port.crates[0];
  other.target.distance = first.position - 4.0;
  other.player.distance = other.target.distance - 13;
  until(other, () => first.brokenAt !== null, 2);
  assert.ok(other.target.nextCrateAt > other.elapsed);
});

test("entering the landing grants the sling exactly once, with a warning before each six-second shot", () => {
  const g = newRun();
  until(g, () => g.target.hasSling, 23);
  const found = g.target.foundSlingAt;
  assert.ok(g.target.distance >= g.port.slingPosition);
  assert.equal(g.port.attacks.sling.next, found + 6);
  until(g, () => g.port.attacks.sling.aim !== null, 6);
  assert.ok(Math.abs(g.elapsed - found - (SLING_INTERVAL - SLING_WARNING)) < .012);
  assert.ok(g.port.warningPath(g, "sling").length > 1);
  until(g, () => g.target.firedAt > found, 1.2);
  assert.ok(Math.abs(g.target.firedAt - found - 6) < .012);
  assert.ok(Math.abs(g.port.attacks.sling.next - found - 12) < .012);
});

test("the sling is straight when dry, but a rainy pellet drops and ends close to its origin", () => {
  const g = newRun();
  g.target.distance = 36;
  function trace(phase) {
    const shot = newPellet("sling", g.target, { x: -1, z: 0 });
    const first = shot.x, height = shot.z;
    while (shot.age < 1.7 && shot.z > 0) movePellet(shot, phase, step);
    return { range: first - shot.x, heightChange: shot.z - height };
  }
  const dry = trace("clear"), rain = trace("rain"), storm = trace("storm");
  assert.ok(dry.range > 32 && dry.heightChange === 0);
  assert.ok(rain.range < 5 && rain.heightChange < -1 && storm.range <= rain.range);
});

test("the rival uses both fast charges, previews its shots, and can stun the player for three seconds", () => {
  const g = newRun();
  g.player.distance = 11;
  g.target.distance = 19;
  g.target.gunAmmo = 2;
  g.port.attacks.gun.next = 1.5;
  let sawWarning = false, firstExpiry = 0;
  for (let i = 0; i < 5 / step; i++) {
    g.elapsed += step;
    g.port.moveShots(g, step, 11, 0, 19, 0);
    g.port.planAttack(g, "gun");
    if (g.port.attacks.gun.aim) sawWarning = true;
    if (!firstExpiry && g.player.stunUntil > 0) {
      firstExpiry = g.player.stunUntil;
      assert.ok(Math.abs(firstExpiry - g.elapsed - 3) < 1e-8);
    }
  }
  assert.ok(sawWarning && firstExpiry > 0);
  assert.equal(g.target.gunAmmo, 0);
  assert.equal(g.player.stunCause, "gun");
  assert.ok(g.player.stunUntil > firstExpiry);
});

test("a new round resets the consumable stocks, gun ownership, supplies and opponent's weapon timers", () => {
  const g = newRun();
  g.player.shield = true;
  g.player.animals.push(g.meadow.animals[0]);
  g.heldItem = "animal";
  g.target.gunAmmo = 2;
  g.target.hasSling = g.port.slingTaken = true;
  g.port.merchant.hasGun = false;
  g.port.breakBox(g.port.crates[0], 5);
  g.port.attacks.sling.next = 9;
  g.start();
  assert.equal(g.heldItem, "stone");
  assert.equal(g.player.animals.length + g.target.gunAmmo, 0);
  assert.ok(!g.player.shield && !g.target.hasSling && g.port.merchant.hasGun);
  assert.ok(g.port.crates.every(box => box.brokenAt === null));
  assert.equal(g.port.attacks.sling.next, Infinity);
  assert.equal(g.port.shots.length, 0);
});

for (const who of ["player", "target"]) {
  test(who + " can take the stunned merchant's single two-charge gun; the other runner cannot duplicate it", () => {
    const g = newRun(), r = g[who], m = g.port.merchant;
    g.elapsed = 12;
    r.distance = m.position + .32;
    const visit = () => g.port.visit(g, g.player.distance - .1, g.target.distance - .1, 0, 0);
    visit();
    assert.equal(r.gunAmmo, 0);
    g.port.lightning(m.position, 12);
    visit();
    assert.equal(r.gunAmmo, 2);
    assert.equal(m.hasGun, false);
    g.player.distance = g.target.distance = m.position + .3;
    visit();
    assert.equal(g.player.gunAmmo + g.target.gunAmmo, 2);
    if (who === "player") assert.equal(g.heldItem, "gun");
    else assert.ok(Number.isFinite(g.port.attacks.gun.next));
  });
}

test("both slingshot and fast two-charge gun cause their specified stun; rain leaves gun shots fast", () => {
  for (const [kind, duration] of [["sling", 2], ["gun", 3]]) {
    const g = newRun(), enemy = kind === "sling" ? g.target : g.player, other = kind === "sling" ? g.player : g.target;
    g.player.distance = 12;
    g.target.distance = 20;
    if (kind === "gun") {
      g.player.gunAmmo = 2;
      g.heldItem = "gun";
      assert.ok(g.throwStone(20, 1.12));
      assert.ok(g.throwStone(20, 1.12));
      assert.equal(g.player.gunAmmo, 0);
      assert.equal(g.heldItem, "stone");
      const pellet = g.port.shots[0], old = pellet.x;
      movePellet(pellet, "storm", .05);
      assert.ok(pellet.x - old > 2);
    } else g.port.shots.push(newPellet(kind, enemy, { x: -1, z: 0 }));
    for (let i = 0; i < 90 && other.stunUntil === 0; i++) {
      g.elapsed += step;
      g.port.moveShots(g, step, 12, 0, 20, 0);
    }
    assert.ok(Math.abs(other.stunUntil - g.elapsed - duration) < 1e-7);
    assert.equal(other.stunCause, kind);
  }
});
