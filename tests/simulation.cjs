const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = ["course.js", "oldtown.js", "field.js", "port.js", "orchard.js", "chase.js"].map(file =>
  fs.readFileSync(path.join(__dirname, "..", file), "utf8")).join("\n");
const model = vm.runInNewContext(source + `
  ;({ Chase, fruitDistance, fruitHeight, nearestOnTrack, runnerLocked, LOG_LEFT, LOG_WIDTH,
      COURSE, TRACK_LENGTH, terrainAt, terrainPace, landElevation, supportElevation, isSwimming,
      SEA_LEVEL, DECK_LEVEL, STRIKE_RADIUS, HULL_HP, HULL_HALF, takeOff, RIVAL_PACE,
      SLING_INTERVAL, SLING_WARNING, MERCHANT_STUN, visibleBodyHeight, stunRunner,
      newPellet, movePellet, aimVector, WIND_START_AGE, HEAVY_RAIN_AGE, GALE_PACE,
      TOWN_HOUSES, TOWN_ACCESS, TOWN_WALLS, walkTown, wantsTownJump, streetTop, townLocal,
      insideHouse, canTag, townObstacleContact, CRANE, hoistPose })
`);
const step = 1 / 120;
function newRun(seed = 1) {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const game = new model.Chase(random);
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
module.exports = { ...model, step, newRun, advance, until };
