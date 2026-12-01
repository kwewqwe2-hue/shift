const test = require("node:test");
const assert = require("node:assert/strict");
const { fruitDistance, fruitHeight, nearestOnTrack, runnerLocked, TRACK_LENGTH,
  LOG_LEFT, LOG_WIDTH, RIVAL_PACE, step, newRun, advance, until } = require("./simulation.cjs");

test("rain wets trees and fruit, increases growth and ripens the individual branches", () => {
  function grow(phase, wetness) {
    const garden = newRun().orchard;
    for (let i = 0; i < 600; i++) garden.grow(phase, wetness, i*step, step);
    return garden.trees[0];
  }
  const dry = grow("clear", 0), rain = grow("rain", 0.6), storm = grow("storm", 0.95);
  assert.ok(dry.growth < rain.growth && rain.growth < storm.growth);
  assert.equal(dry.fruits[0].state, "bud");
  assert.equal(rain.fruits[0].state, "ripe");
  assert.ok(rain.wetness > 0 && rain.fruits[0].wetness > 0);
});

for (const who of ["player", "target"]) {
  test(who + " can win the race to a knocked fruit, which is consumed exactly once", () => {
    const g = newRun();
    // Approach the landmark again after its fruit has ripened.
    g.orchard.grow("rain",.6,12,12);
    g.player.distance=TRACK_LENGTH-(who==="player"?9:17);
    g.target.distance=g.player.distance+(who==="player"?10:6.1);
    const tree = g.orchard.trees[0], fruit = tree.fruits[0];
    const x = nearestOnTrack(fruitDistance(tree, fruit), g.player.distance);
    assert.equal(fruit.state, "ripe");
    assert.ok(g.throwStone(x, fruitHeight(tree, fruit)));
    until(g, () => fruit.state === "falling", 1);
    until(g, () => fruit.state === "ground", 1);
    assert.equal(g.player.boostUntil + g.target.boostUntil, 0);
    until(g, () => fruit.state === "eaten", 2);
    const expiry = g[who].boostUntil;
    assert.ok(Math.abs(expiry - g.elapsed - 4) < 1e-8);
    assert.equal(g[who === "player" ? "target" : "player"].boostUntil, 0);
    advance(g, 2, true);
    assert.equal(fruit.state, "eaten");
    assert.equal(g[who].boostUntil, expiry);
  });
}

test("fruit haste stacks with stone slow; lightning overrides both for its full duration", () => {
  const g = newRun();
  g.target.boostUntil = g.slowUntil = 5;
  let start = g.target.distance;
  advance(g, 0.25);
  assert.ok(Math.abs(g.target.distance - start - 0.25*RIVAL_PACE*0.78*1.28) < 1e-7);
  g.target.stunUntil = g.elapsed + 2;
  g.player.stunUntil = g.target.stunUntil;
  start = g.target.distance;
  advance(g, 2, true);
  assert.ok(Math.abs(g.target.distance - start) < 1e-8);
  advance(g, 0.25, true);
  assert.ok(Math.abs(g.target.distance - start - 0.25*RIVAL_PACE*0.78*1.28) < 1e-7);
});

test("a forecast site is fixed for two weather seconds; rewinding it cannot duplicate an ignition", () => {
  const g = newRun(), slot = g.orchard.strikes[0];
  for (const animal of g.meadow.animals) animal.state = "carried";
  g.elapsed = g.environmentTime = 5 + slot.warning - 0.1;
  g.rainStartedAt = 5;
  g.player.distance = TRACK_LENGTH - 13;
  g.target.distance = g.player.distance + 14;
  until(g, () => slot.position !== null, 25);
  assert.ok(Math.abs(slot.impact - slot.warning - 2) < 1e-9);
  const position = slot.position;
  advance(g, 0.8); advance(g, 1.0, true);
  assert.equal(slot.struckAt, null);
  assert.equal(position, slot.position);
  assert.ok(g.rainAge < slot.warning);
  until(g, () => slot.struckAt !== null, 3);
  const tree = g.orchard.trees.find(t => t.condition === "burning");
  assert.ok(tree && tree.wetness > 0);
  const impact = slot.struckAt;
  advance(g, 0.6, true); advance(g, 0.8);
  assert.equal(slot.struckAt, impact);
  assert.equal(tree.ignitedAt, impact);
  until(g, () => tree.condition === "falling", 3);
  until(g, () => tree.condition === "fallen", 1);
  advance(g, 0.5, true);
  assert.equal(tree.condition, "fallen");
});

for (const who of ["player", "target"]) {
  test("a direct strike stuns the " + who + " for two seconds", () => {
    const g = newRun(), runner = g[who], slot = g.orchard.strikes[0];
    g.target.distance = 22;
    slot.position = runner.distance;
    g.rainStartedAt = 5;
    g.elapsed = g.environmentTime = 5 + slot.impact - step/2;
    g.step(step, false);
    assert.ok(Math.abs(runner.stunUntil - g.elapsed - 2) < 1e-8);
    const place = runner.distance;
    if (who === "player") { g.jump(); assert.equal(g.throwStone(place+6, 1), false); }
    advance(g, 1.95);
    assert.equal(runner.distance, place);
    assert.ok(runnerLocked(runner, g.elapsed));
    advance(g, 0.1);
    assert.ok(!runnerLocked(runner, g.elapsed));
  });
}

test("a missed log at the lap seam blocks both runners until a jump clears it", () => {
  const g = newRun();
  const tree = g.orchard.trees[0];
  tree.position = 0;
  tree.condition = "fallen";
  const left = nearestOnTrack(tree.position + LOG_LEFT, TRACK_LENGTH);
  for (const runner of [g.player, g.target]) {
    runner.distance = left + 0.03;
    g.orchard.checkLogs(runner, left - 0.02, 0, 10);
    assert.equal(runner.blockedBy, tree);
    assert.equal(runner.distance, left);
    runner.distance += 0.06;
    g.orchard.checkLogs(runner, left, 0, 12);
    assert.equal(runner.distance, left);
    runner.height = 0.55;
    runner.distance += 0.05;
    g.orchard.checkLogs(runner, left, 0.44, 12.2);
    assert.equal(runner.blockedBy, null);
    runner.distance = left + LOG_WIDTH + 0.2;
    g.orchard.checkLogs(runner, left + 0.05, 0.6, 12.5);
    assert.ok(runner.distance > left + LOG_WIDTH);
  }
  g.start();
  assert.equal(g.orchard.trees[0].condition, "standing");
  assert.equal(g.player.blockedBy, null);
  assert.ok(g.orchard.strikes.every(slot => slot.position === null));
});
