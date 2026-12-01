const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = ["course.js", "oldtown.js", "field.js", "port.js", "orchard.js", "chase.js", "chase-camera.js", "weather-course.js", "opening.js"].map(file =>
  fs.readFileSync(path.join(__dirname, "..", file), "utf8")).join("\n");
function load(layout) { return vm.runInNewContext(source + `
  ;({ Chase, WeatherCourse, fruitDistance, fruitHeight, nearestOnTrack, runnerLocked, LOG_LEFT, LOG_WIDTH,
      COURSE, TRACK_LENGTH, terrainAt, terrainPace, landElevation, supportElevation, isSwimming,
      SEA_LEVEL, DECK_LEVEL, STRIKE_RADIUS, HULL_HP, HULL_HALF, takeOff, RIVAL_PACE,
      SLING_INTERVAL, SLING_WARNING, MERCHANT_STUN, visibleBodyHeight, stunRunner,
      newPellet, movePellet, aimVector, WIND_START_AGE, HEAVY_RAIN_AGE, GALE_PACE,
      TOWN_HOUSES, TOWN_ACCESS, TOWN_WALLS, walkTown, wantsTownJump, streetTop, townLocal,
      insideHouse, canTag, townObstacleContact, CRANE, hoistPose, LONG_SKY, CHANNEL, raceCamera,
      framePoint, frameContains, shopOnScreen, cargoOnScreen, HOIST_SWAY, HOIST_FALL,
      RobberyOpening, OpeningSound, OPENING_END, openingCamera, RIVAL_REAR_EXTENT, rivalBeyondRight })
`, {chaseLayout:layout}); }
const model=load("classic"),long=load("long");
const step = 1 / 120;
function newRun(seed = 1, course = null) {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const Engine=course?long.Chase:model.Chase;
  const game = new Engine(random, course);
  game.start();
  return game;
}
function advance(game, seconds, rewind = false) {
  for (let i = 0; i < Math.round(seconds / step); i++) game.step(step, rewind);
}
function until(game, predicate, limit) {
  for (let i = 0; i < limit / step && !predicate() && game.phase === "running"; i++) game.step(step, false);
  assert.ok(predicate(), "Expected event did not occur within " + limit + " seconds");
}
module.exports = { ...model, WeatherCourse:long.WeatherCourse, long, step, newRun, advance, until };
