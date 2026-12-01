const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const scripts = ["port.js", "orchard.js", "chase.js", "level-study/weather-world.js"];
const E = vm.runInNewContext(scripts.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n") + "\nWeatherWorkshop");
function run(g, seconds, reverse = false) {
  for (let i = 0; i < Math.round(seconds * 120); i++) E.step(g, 1 / 120, reverse);
}
function hit(g, id) {
  const p = E.targets(g).find(t => t.id === id);
  assert.ok(p, id);
  assert.ok(E.shoot(g, p.x, p.y));
  run(g, .55);
}

test("weather unfolds in five stages; rewinding restores untouched fruit and moves the player forward", () => {
  const g = E.create(); E.seek(g, 3);
  assert.equal(E.phase(g.time), "clear");
  run(g, 6); assert.equal(E.phase(g.time), "rain"); assert.ok(E.wet(g.time) > .3);
  const attached = E.fruitPose(g);
  assert.ok(attached.ripe && !attached.ground);
  run(g, 6); assert.equal(E.phase(g.time), "wind"); assert.ok(E.fruitPose(g).ground);
  const distance = g.travel; run(g, 2, true);
  assert.ok(g.travel > distance); assert.ok(Math.abs(E.fruitPose(g).y - attached.y) < 1e-7);
  run(g, 14); assert.equal(E.phase(g.time), "storm");
  run(g, 20); assert.equal(E.phase(g.time), "after"); assert.ok(E.wet(g.time) > 0);
});
test("the same shop strike can be replayed, but only one two-charge pickup exists", () => {
  const g = E.create();
  E.seek(g, 20.7); run(g, 2.4);
  assert.ok(E.frame(g).stunned); assert.equal(g.rounds, 0);
  run(g, .12, true); run(g, .5);
  assert.ok(g.lastBolt < 2.4, "scrubbing on the impact itself cannot restun");
  run(g, 3.1);
  assert.ok(g.gunTaken); assert.equal(g.rounds, 2);
  hit(g, "loft"); assert.equal(g.rounds, 1); assert.ok(g.loftBroken);
  const first = g.lastBolt;
  run(g, 3, true); run(g, 8);
  assert.ok(g.lastBolt > first); assert.ok(g.gunTaken); assert.equal(g.rounds, 1); assert.ok(!g.loftBroken);
});
test("a missed shop pickup can be recovered on a later pass by retiming the same bolt", () => {
  const g = E.create();
  run(g, 12.1);
  assert.ok(!g.gunTaken && !E.frame(g).stunned);
  const elapsed = g.elapsed;
  run(g, 3.8, true); assert.ok(g.armed);
  run(g, 9.7); assert.ok(g.gunTaken); assert.equal(g.rounds, 2);
  assert.ok(g.lastBolt > elapsed);
});
test("a freed float stays put in calm air, reverses with the gust, and reaches the port only once", () => {
  const g=E.create(); g.scene="sea"; E.seek(g,1);
  hit(g,"pin");assert.equal(g.cargo.hits,1);hit(g,"pin");assert.ok(g.cargo.free);assert.equal(g.cargo.drift,0);
  E.seek(g,13);run(g,.7);const partial=g.cargo.drift;assert.ok(partial>0&&partial<1);
  run(g,.2,true);assert.ok(g.cargo.drift<partial);run(g,3);assert.ok(g.cargo.docked);
  g.scene="port";E.seek(g,2);assert.ok(E.cacheVisible(g));hit(g,"cache");
  assert.ok(g.cacheBroken);E.seek(g,16);run(g,1,true);assert.ok(g.cargo.docked&&g.cacheBroken);
});
test("the two animals occupy one carry slot and have different uses in other scenes", () => {
  const g=E.create();g.scene="orchard";E.seek(g,2);run(g,3);
  assert.equal(g.animal,"hare");assert.equal(g.animals.hedgehog,"wild");
  g.scene="port";hit(g,"hatch");assert.ok(g.hatchOpen);assert.equal(g.animal,null);
  g.scene="orchard";E.seek(g,3);
  for(let i=0;i<120*11 && !g.animal;i++)E.step(g,1/120,false);
  assert.equal(g.animal,"hedgehog");g.scene="sea";hit(g,"pin");assert.ok(g.cargo.free);
  E.seek(g,2);g.scene="orchard";run(g,11);assert.equal(g.animal,null);
});
test("seeking a preview cannot grant a gun, and a calm normal stone cannot open the guarded hoist", () => {
  const g=E.create();E.seek(g,43);
  assert.ok(!g.gunTaken&&!E.frame(g).stunned);
  hit(g,"loft");assert.ok(!g.loftBroken);
  E.seek(g,16);hit(g,"loft");assert.ok(g.loftBroken);
});
test("ordinary breakage rewinds so the same intact object can be tried in a different phase", () => {
  const g=E.create();
  hit(g,"loft");assert.ok(g.loftBroken);
  run(g,1,true);assert.ok(!g.loftBroken);
  E.seek(g,4);hit(g,"loft");assert.ok(!g.loftBroken);
  g.scene="sea";hit(g,"pin");hit(g,"pin");assert.ok(g.cargo.free);
  run(g,1,true);assert.ok(!g.cargo.free);assert.equal(g.cargo.hits,0);
});
