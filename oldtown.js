"use strict";

// All heights here share the quay datum. The same roof segments are drawn,
// landed on, and used to stop projectiles and jumps from the rooms below.
const TOWN_HOUSES = [
  { a: 1.9, b: 6.25, eave: 2.04, pitch: .90, tint: "sand", sign: "Sailmaker" },
  { a: 7.35, b: 12.85, eave: 2.97, pitch: 1.13, tint: "clay", sign: "Salt Store" },
  { a: 14.75, b: 20.6, eave: 2.88, pitch: 1.34, tint: "lime", sign: "Net Loft" },
  { a: 22.65, b: 28.15, eave: 2.75, pitch: 1.10, tint: "sand", sign: "Harbour Inn" },
  { a: 29.7, b: 35.7, eave: 3.60, pitch: 1.42, tint: "clay", sign: "Guildhall" },
  { a: 37.55, b: 44.4, eave: 3.10, pitch: 1.25, tint: "lime", sign: "Ship Chandler" },
].map((house,i) => {
  const span = LONG_ROUTE ? [[3,20],[32,50],[63,82],[96,115],[129,149],[161,181]][i] : [house.a,house.b];
  return { ...house, a:span[0], b:span[1], kind:"roof" };
});

const TOWN_ACCESS = LONG_ROUTE ? [
  {a:-5,b:2.5,eave:.92,pitch:0,kind:"deck"},
  ...TOWN_HOUSES.slice(0,-1).map((h,i)=>({a:h.b+1.5,b:TOWN_HOUSES[i+1].a-1.7,
    eave:(h.eave+TOWN_HOUSES[i+1].eave)/2-.12,pitch:0,kind:"deck"})),
  {a:86,b:90,eave:1.05,pitch:0,kind:"deck"}, {a:91.1,b:94.5,eave:1.87,pitch:0,kind:"deck"}
] : [
  { a: -3.55, b: 1.55, eave: .90, pitch: 0, kind: "deck" },
  { a: 17.3, b: 20.45, eave: 1.24, pitch: 0, kind: "deck" },
  { a: 20.65, b: 22.4, eave: 1.85, pitch: 0, kind: "deck" },
];
const TOWN_WALLS = (LONG_ROUTE ? [
  {a:26.1,b:27.0,rise:.76},{a:88.3,b:89.1,rise:.80},{a:155.1,b:155.9,rise:.84}
] : [
  { a: 13.28, b: 14.03, rise: .82 },
  { a: 21.13, b: 21.94, rise: .80 },
  { a: 36.25, b: 36.99, rise: .92 },
]).map(wall => ({ ...wall, kind: "wall", pitch: 0 }));
const TOWN_SURFACES = [...TOWN_HOUSES, ...TOWN_ACCESS, ...TOWN_WALLS];
const CRANE = Object.freeze({ foot: COURSE.yard - 1.1, tip: COURSE.yard - 3.75, tipHeight: 5.12 });
const ROOF_BEAM = .13;
const BODY_CLEARANCE = 1.62;

function townLocal(distance) { return trackPosition(distance) - COURSE.yard; }
function townContains(distance) {
  const x = townLocal(distance);
  return x >= (LONG_ROUTE?-11:-7.5) && x <= COURSE.road - COURSE.yard + 1;
}

function streetTop(surface, x) {
  if (surface.kind === "wall") return landElevation(COURSE.yard + (surface.a + surface.b) / 2) + surface.rise;
  const t = Math.max(0, Math.min(1, (x - surface.a) / (surface.b - surface.a)));
  return PIER_LEVEL + surface.eave + surface.pitch * (1 - Math.abs(2 * t - 1));
}

function houseAt(distance) {
  const x = townLocal(distance);
  return TOWN_HOUSES.find(h => x >= h.a && x <= h.b);
}

function insideHouse(runner) {
  const house = houseAt(runner.distance);
  return house && supportElevation(runner) + runner.height < streetTop(house, townLocal(runner.distance)) - ROOF_BEAM
    ? house : null;
}

function townPace(runner) {
  if (runner.platform?.kind === "roof") return 1.08;
  return insideHouse(runner) ? .83 : 1;
}

function walkTown(runner, speed, dt) {
  const from = townLocal(runner.distance), origin = runner.distance - from;
  let to = from + speed * dt;
  const oldPlatform = runner.platform;
  const oldZ = supportElevation(runner) + runner.height;
  const airborne = runner.height > 0 || runner.verticalSpeed !== 0;
  let z = oldZ + runner.verticalSpeed * dt - GRAVITY * dt * dt / 2;
  let v = runner.verticalSpeed - GRAVITY * dt;
  runner.streetBlock = null;

  // Solid sills and the ends of roofs stop the body, while the opening
  // beneath each roof remains traversable. Jumping at a stopped wall works.
  for (const s of TOWN_SURFACES) {
    if (s === oldPlatform || s.kind === "deck") continue;
    const face = s.a - .16;
    if (from > face + 1e-6 || to <= face) continue;
    const t = Math.max(0, (face - from) / Math.max(1e-8, to - from));
    const foot = airborne ? oldZ + (z - oldZ) * t : oldPlatform ? streetTop(oldPlatform, face) : landElevation(origin + face);
    const top = streetTop(s, s.a);
    if (foot >= top - .015 || (s.kind === "roof" && foot + BODY_CLEARANCE <= top - ROOF_BEAM)) continue;
    to = face;
    runner.streetBlock = s;
  }
  runner.distance = origin + to;
  if (oldPlatform && to >= oldPlatform.a - .165 && to <= oldPlatform.b + .02 && !airborne) {
    runner.height = runner.verticalSpeed = 0;
    return;
  }
  runner.platform = null;
  if (!airborne && !oldPlatform) {
    runner.height = runner.verticalSpeed = 0;
    return;
  }
  // A lintel is solid from below. A runner coming from an outside awning
  // can instead clear its lip and land on the tiles from above.
  if (v > 0) {
    for (const roof of TOWN_HOUSES) {
      if (to < roof.a || to > roof.b) continue;
      const ceiling = streetTop(roof, to) - ROOF_BEAM;
      if (oldZ + BODY_CLEARANCE <= streetTop(roof, from) - ROOF_BEAM + .025 && z + BODY_CLEARANCE >= ceiling) {
        z = ceiling - BODY_CLEARANCE;
        v = 0;
      }
    }
  }
  let landing = null, highest = -Infinity;
  for (const s of TOWN_SURFACES) {
    if (to < s.a - .012 || to > s.b + .012) continue;
    const top = streetTop(s, to);
    if (oldZ >= streetTop(s, from) - .014 && z <= top + .004 && top > highest) {
      landing = s;
      highest = top;
    }
  }
  const ground = landElevation(runner.distance);
  if (landing && highest > ground + .035) {
    runner.platform = landing;
    runner.height = runner.verticalSpeed = 0;
    runner.jumpOrigin = null;
  } else {
    runner.height = Math.max(0, z - ground);
    runner.verticalSpeed = runner.height > 0 ? v : 0;
    if (runner.height === 0) runner.jumpOrigin = null;
  }
}

function wantsTownJump(game, runner, pace) {
  if (!townContains(runner.distance) || runner.height > 0 || runner.verticalSpeed !== 0) return false;
  if (runner.streetBlock) return true;
  const x = townLocal(runner.distance), standing = runner.platform;
  if (standing && standing.kind !== "wall") {
    if (standing.b > TOWN_HOUSES.at(-1).a) return false;
    // Take the street exit for the merchant if there is still time to reach him.
    const m = game.port.merchant, ahead = m.position - trackPosition(runner.distance);
    if (m.hasGun && m.stunnedUntil > game.elapsed && ahead > 0 && ahead < 13) return false;
    return standing.b - x < Math.max(.72, pace * .27);
  }
  const takeRoof = (x > (LONG_ROUTE?-9.2:-7.4) && x < -4.15) ||
    (x > (LONG_ROUTE?82:14.5) && x < (LONG_ROUTE?85.2:16.8) && !insideHouse(runner));
  if (takeRoof) {
    const seekSupplies = runner === game.target && x < 0 && !runner.shield && game.gap > 11.5 &&
      game.port.crates[0].brokenAt === null;
    return !seekSupplies;
  }
  return TOWN_WALLS.some(w => w.a - x > .18 && w.a - x < Math.max(.78, pace * .27));
}

function townObstacleContact(x0, z0, x1, z1) {
  const centre = nearestOnTrack(COURSE.yard, (x0 + x1) / 2);
  const a = x0 - centre, b = x1 - centre;
  if (Math.max(a,b)<TOWN_ACCESS[0].a-.1 || Math.min(a,b)>TOWN_HOUSES.at(-1).b+1.6) return Infinity;
  let hit = Infinity;
  for (const s of TOWN_SURFACES) {
    if (Math.max(a, b) < s.a || Math.min(a, b) > s.b) continue;
    if (s.kind === "wall") {
      hit = Math.min(hit, boxEntry(a, z0, b, z1, s.a, s.b, streetTop(s, s.a) - s.rise, streetTop(s, s.a)));
      continue;
    }
    const mid = (s.a + s.b) / 2;
    for (const [lo, hi] of [[s.a, mid], [mid, s.b]]) {
      const base = streetTop(s, lo), grade = (streetTop(s, hi) - base) / (hi - lo);
      hit = Math.min(hit, boxEntry(a, z0 - base - (a - lo) * grade, b, z1 - base - (b - lo) * grade, lo, hi, -ROOF_BEAM, 0));
    }
  }
  return hit;
}

function canTag(player, rival) {
  if (Math.abs(rival.distance - player.distance) > .34) return false;
  const p = supportElevation(player) + player.height, q = supportElevation(rival) + rival.height;
  if (p > q + visibleBodyHeight(rival) || q > p + visibleBodyHeight(player)) return false;
  // The timber floor separates a runner above from a runner in the room.
  const house = houseAt((player.distance + rival.distance) / 2);
  if (!house) return true;
  const roof = streetTop(house, townLocal((player.distance + rival.distance) / 2));
  return (p >= roof - .08) === (q >= roof - .08);
}
