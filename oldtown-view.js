"use strict";

const TOWN_PALETTE = {
  sand: { lime: "#d8c49a", gable: "#e7d2a6", tile: "#a75d43", light: "#cd845c", shade: "#7d4b3e" },
  clay: { lime: "#ceb49a", gable: "#e1c9a7", tile: "#64777b", light: "#92a3a0", shade: "#475b62" },
  lime: { lime: "#d8cbb3", gable: "#eee0bd", tile: "#926651", light: "#ba8b64", shade: "#705347" },
};

function townBeam(ctx, x0, y0, x1, y1, width, colour = "#674f3b") {
  stroke(ctx, [[x0, y0], [x1, y1]], colour, width);
  stroke(ctx, [[x0 - .013, y0 - .018], [x1 - .013, y1 - .018]], "#e0b77c55", width * .25);
}

function drawTownHorizon(scene, origin) {
  const { ctx, scale, width } = scene;
  if (scene.toX(origin + COURSE.road-COURSE.yard+3) < 0 || scene.toX(origin - 9) > width) return;
  const mast = scene.toX(origin - 4.5), hull = scene.toY(PIER_LEVEL) - 2.0 * scale;
  if (mast > -4 * scale && mast < width + 4 * scale) {
    polygon(ctx, [[mast - 2.2 * scale, hull], [mast + 2.35 * scale, hull - .14 * scale],
    [mast + 1.65 * scale, hull + .40 * scale], [mast - 1.60 * scale, hull + .40 * scale]], "#8a9e94");
    stroke(ctx, [[mast, hull], [mast, hull - 2.97 * scale]], "#73877f", 2);
    stroke(ctx, [[mast - 1.6 * scale, hull], [mast, hull - 2.86 * scale], [mast + 1.97 * scale, hull - .08 * scale]], "#899a8b", 1.2);
    polygon(ctx, [[mast - 1.0 * scale, hull - 2.45 * scale], [mast + .91 * scale, hull - 2.27 * scale],
    [mast + .74 * scale, hull - 1.58 * scale], [mast - .83 * scale, hull - 1.67 * scale]], "#b9b899");
  }
  // Two receding rows of crooked gables and a harbour watchtower.
  for (let row = 0; row < 2; row++) {
    const count=LONG_ROUTE?Math.ceil((COURSE.road-COURSE.yard+8)/4.05):15;
    for (let i = 0; i < count; i++) {
      const d = origin - 7 + i * 4.05 + row * 1.7, x = scene.toX(d);
      if (x < -5 * scale || x > width + 5 * scale) continue;
      const w = scale * (2.1 + noise(i + row * 40) * 1.15);
      const foot = scene.toY(PIER_LEVEL) + scale * .3;
      const eave = foot - scale * (2.4 + noise(i + 7) * 1.1 + row * .25);
      const peak = eave - scale * (.8 + noise(i + 19) * .75);
      ctx.fillStyle = row ? "#9eaa97" : "#aab7a7";
      ctx.fillRect(x - w * .5, eave, w, foot - eave);
      polygon(ctx, [[x - w * .58, eave], [x - w * .04, peak], [x + w * .58, eave]], row ? "#87998e" : "#98aaa0");
      ctx.fillStyle = "#7c918677";
      for (let j = -1; j <= 1; j++)ctx.fillRect(x + j * w * .24 - w * .035, eave + scale * .22, w * .07, scale * .20);
    }
  }
  const x = scene.toX(origin + 22), y = scene.toY(PIER_LEVEL);
  if (x > -4 * scale && x < width + 4 * scale) {
    ctx.fillStyle = "#879789";
    ctx.fillRect(x - .64 * scale, y - 4.85 * scale, 1.28 * scale, 4.85 * scale);
    polygon(ctx, [[x - .83 * scale, y - 4.80 * scale], [x, y - 6.40 * scale], [x + .83 * scale, y - 4.80 * scale]], "#768a82");
    oval(ctx, x, y - 4.25 * scale, .21 * scale, .31 * scale, "#6e837b");
  }
}

function archedDoor(ctx, x, bottom, width, height, fill) {
  const left = x - width / 2, right = x + width / 2, crown = bottom - height;
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(left, crown + width * .32);
  ctx.quadraticCurveTo(x, crown - width * .27, right, crown + width * .32);
  ctx.lineTo(right, bottom);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = .075;
  ctx.strokeStyle = "#806c51";
  ctx.stroke();
}

function shutterWindow(ctx, x, y, w, h) {
  ctx.fillStyle = "#554b3b";
  ctx.fillRect(x - w / 2 - .045, y - .035, w + .09, h + .09);
  ctx.fillStyle = "#d2af6c";
  ctx.fillRect(x - w / 2, y, w, h);
  townBeam(ctx, x, y, x, y + h, .035);
  townBeam(ctx, x - w / 2, y + h * .47, x + w / 2, y + h * .47, .028);
  for (const side of [-1, 1]) {
    const sx = x + side * (w / 2 + .13);
    ctx.fillStyle = "#66736a";
    ctx.fillRect(sx - .09, y - .015, .18, h + .04);
    stroke(ctx, [[sx - .07, y + h * .19], [sx + .07, y + h * .19]], "#4e5b54", .027);
    stroke(ctx, [[sx - .065, y + h * .84], [sx + .065, y + h * .84]], "#4e5b54", .024);
  }
}

function workshop(ctx, w, eave, floor, index) {
  const x = w * .52, base = floor(x), beam = eave + .22;
  if (index === 0 || index === 2) {
    const left = w * .20, right = w * .78, top = beam + .23;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(right, top + .08);
    ctx.quadraticCurveTo(right - .12, top + .86, x, top + 1);
    ctx.lineTo(left, top + .45);
    ctx.closePath();
    ctx.fillStyle = index === 0 ? "#b9aa80" : "#7d8872";
    ctx.fill();
    ctx.clip();
    for (let k = -5; k < 18; k++) {
      const px = left + k * .24;
      stroke(ctx, [[px, top - .1], [px + .60, top + 1.08]], index === 0 ? "#948767" : "#b1b290", .018);
      if (index === 2) stroke(ctx, [[px, top - .1], [px - .6, top + 1.08]], "#bac1a1", .018);
    }
    ctx.restore();
    townBeam(ctx, left - .08, top - .03, right + .06, top + .05, .042);
  } else {
    const shelf = base - .74;
    townBeam(ctx, w * .29, shelf, w * .75, shelf, .083);
    for (let i = 0; i < 3; i++) {
      const px = w * (.37 + i * .13), h = .19 + .055 * (i % 2);
      oval(ctx, px, shelf - h * .55, .10, h * .65, i % 2 ? "#9f8660" : "#ada581");
      stroke(ctx, [[px - .055, shelf - h], [px + .055, shelf - h]], "#c2b390", .029);
    }
  }
  const lx = w * .16, ly = beam + .37;
  stroke(ctx, [[lx, beam], [lx, ly]], "#493e32", .026);
  polygon(ctx, [[lx - .085, ly + .04], [lx, ly - .075], [lx + .09, ly + .04], [lx + .065, ly + .21], [lx - .065, ly + .21]], "#d9af62");
  stroke(ctx, [[lx - .086, ly + .035], [lx + .087, ly + .035]], "#67523b", .028);
}

function drawTownHouse(scene, origin, house, index, game) {
  const { ctx, scale, width } = scene;
  const x = scene.toX(origin + house.a), w = house.b - house.a;
  if (x + w * scale < -scale || x > width + scale) return;
  const seenInside = insideHouse(game.player) === house || insideHouse(game.target) === house;
  const colours = TOWN_PALETTE[house.tint];
  const e = -house.eave, ridge = e - house.pitch, mid = w / 2;
  const upperStorey = index === 4 ? .68 : index === 2 ? .38 : 0;
  const floor = t => PIER_LEVEL - landElevation(origin + house.a + t);
  ctx.save();
  ctx.translate(x, scene.toY(PIER_LEVEL));
  ctx.scale(scale, scale);
  // Chimney and gutters are behind the walkable roof edge.
  const chimney = w * (index % 2 ? .73 : .25);
  ctx.fillStyle = "#866f59";
  ctx.fillRect(chimney, ridge - .19, .23, house.pitch + .57);
  ctx.fillStyle = "#a18c6d";
  ctx.fillRect(chimney - .055, ridge - .25, .34, .11);
  const foundation = [];
  for (let i = 0; i <= 10; i++) {
    const t = w * i / 10;
    foundation.push([t, floor(t) + .02]);
  }
  polygon(ctx, [[0, e], [w, e], ...foundation.reverse()], colours.lime);
  // The two ends open onto the street. Inside, the cutaway exposes the
  // back wall, a lamp and the floor, with the runners drawn in front.
  const bays = Math.max(2, Math.round(w / 1.6)), cell = w / bays;
  for (let i = 0; i < bays; i++) {
    const cx = (i + .5) * cell, fy = floor(cx);
    const archHeight = Math.max(1.18, fy - e - .20 - upperStorey);
    const infill = !seenInside && i > 0 && (i < bays - 1 || bays === 2);
    if (infill) {
      const panelTop = e + .20 + upperStorey;
      ctx.fillStyle = index % 2 ? "#c6bdaa" : "#ceb58d";
      ctx.fillRect(i * cell + .06, panelTop, cell - .12, fy - panelTop);
      townBeam(ctx, i * cell + .08, fy - .07, (i + 1) * cell - .08, panelTop + .07, .045);
      shutterWindow(ctx, cx, Math.max(panelTop + .15, fy - 1.22), Math.min(.38, cell * .31), .48);
      continue;
    }
    if (index === 1 || index === 4 || i === 0) {
      archedDoor(ctx, cx, fy + .07, cell - .15, archHeight, seenInside ? "#83664a" : "#675a48");
      if (index === 1 || index === 4) {
        for (let j = 0; j < 7; j++) {
          const a = Math.PI + j * Math.PI / 6;
          const px = cx + Math.cos(a) * (cell - .15) * .50;
          const py = fy - archHeight * .91 + .20 + Math.sin(a) * .29;
          stroke(ctx, [[px, py], [px + .052 * Math.cos(a), py + .06 * Math.sin(a)]], "#ae9e80", .048);
        }
      }
    } else {
      ctx.fillStyle = seenInside ? "#876d50" : "#655a48";
      ctx.fillRect(i * cell + .07, e + .23 + upperStorey, cell - .14, fy - e - .16 - upperStorey);
      townBeam(ctx, i * cell + .12, e + .62, (i + 1) * cell - .12, fy - .17, .052, "#745e44");
    }
    ctx.fillStyle = seenInside ? "#a47e51" : "#857054";
    ctx.fillRect(cx - cell * .36, fy - .34, cell * .72, .18);
    townBeam(ctx, cx - cell * .33, fy - .20, cx + cell * .33, fy - .20, .055, "#534936");
    if ((index + i) % 2 === 0) {
      const wy = fy - archHeight * .58;
      ctx.fillStyle = "#c8a15e";
      ctx.fillRect(cx - .13, wy - .17, .26, .32);
      townBeam(ctx, cx, wy - .18, cx, wy + .14, .028);
      townBeam(ctx, cx - .12, wy, cx + .12, wy, .024);
    } else {
      ctx.strokeStyle = "#af986d";
      ctx.lineWidth = .027;
      ctx.beginPath();
      ctx.arc(cx, fy - .53, .16, 0, TAU);
      ctx.stroke();
    }
  }
  if (seenInside) workshop(ctx, w, e + upperStorey, floor, index);
  if (index === (LONG_ROUTE?2:0)) {
    const gate = game.port.cacheHome-COURSE.yard-house.a, fy = floor(gate);
    const open = Math.max(0, Math.min(1, (game.port.cache.position-game.port.cacheHome) / 1.05));
    ctx.fillStyle = "#4c493b";
    ctx.fillRect(gate - .57, fy - .86, 1.14, .86);
    ctx.fillStyle = "#887356";
    ctx.fillRect(gate - .55, fy - .84, (1 - open) * .52 + .04, .82);
    ctx.fillRect(gate + .52 - open * .002 - (1 - open) * .51, fy - .84, (1 - open) * .51 + .025, .82);
    stroke(ctx, [[gate - .55, fy - .85], [gate + .55, fy - .85]], "#a58c66", .055);
  }
  const band = e + .21 + upperStorey;
  if (upperStorey > 0) {
    ctx.fillStyle = colours.gable;
    ctx.fillRect(-.075, e + .12, w + .15, upperStorey + .08);
    for (let bay = 0; bay < 3; bay++) {
      const px = (bay + .5) * w / 3;
      townBeam(ctx, px - w / 6, band - .05, px - w / 6 + .43, e + .16, .055);
      shutterWindow(ctx, px, e + .15, upperStorey > .5 ? .39 : .24, upperStorey - .10);
    }
    townBeam(ctx, -.12, band, w + .12, band, .14);
    for (let px = .13; px < w; px += .48) {
      stroke(ctx, [[px, band + .025], [px, band + .105]], "#6d553d", .067);
    }
  }
  townBeam(ctx, .06, band, w - .06, band, .13);
  for (let i = 0; i <= bays; i++) {
    const px = .07 + (w - .14) * i / bays, fy = floor(px);
    townBeam(ctx, px, band, px, fy, .105);
    if (i < bays) townBeam(ctx, px, band + .49, px + .34, band, .066);
  }
  // An upper timber gable under steep overlapping slate or clay courses.
  polygon(ctx, [[0, e + .10], [mid, ridge + .10], [w, e + .10]], colours.gable);
  for (let k = -2; k <= 2; k++) {
    const px = mid + k * w * .14, top = e - house.pitch * (1 - Math.abs(2 * px / w - 1));
    townBeam(ctx, px, e + .10, px, top + .12, .065);
  }
  townBeam(ctx, mid, ridge + .15, w * .24, e + .08, .067);
  townBeam(ctx, mid, ridge + .15, w * .76, e + .08, .067);
  if (index % 3 === 1) {
    shutterWindow(ctx, mid, e - .45, .31, .40);
  } else {
    oval(ctx, mid, e - .27, .17, .22, "#544e42");
    townBeam(ctx, mid, e - .49, mid, e - .06, .032);
    townBeam(ctx, mid - .15, e - .27, mid + .15, e - .27, .028);
  }
  polygon(ctx, [[-.11, e + .10], [mid, ridge - .055], [w + .11, e + .10], [w + .05, e + .27], [mid, ridge + .20], [-.08, e + .27]], colours.shade);
  polygon(ctx, [[-.11, e + .075], [mid, ridge - .065], [w + .11, e + .075], [w + .08, e + .16], [mid, ridge + .07], [-.11, e + .18]], colours.tile);
  for (let i = 0; i <= Math.ceil(w / .23); i++) {
    const px = i * w / Math.ceil(w / .23), y = e - house.pitch * (1 - Math.abs(2 * px / w - 1));
    stroke(ctx, [[px, y + .01], [px - .04, y + .14]], colours.light, .023);
  }
  stroke(ctx, [[0, e], [mid, ridge], [w, e]], "#e5c68d", .047);
  if (index < TOWN_HOUSES.length - 1) {
    const flagX = w - .78, flagY = e - house.pitch * (1 - Math.abs(2 * flagX / w - 1));
    stroke(ctx, [[flagX, flagY - .02], [flagX, flagY - .43]], "#806b4d", .034);
    const flap = Math.sin(game.environmentTime * 3.0 + index) * .045;
    polygon(ctx, [[flagX, flagY - .42], [flagX + .29, flagY - .39 + flap], [flagX + .21, flagY - .32 + flap * .6], [flagX, flagY - .31]], "#cf9d53");
  }
  if (index === 0 || index === 3 || index === 5) {
    const px = w - .35, py = band + .18;
    townBeam(ctx, px - .13, py, px + .33, py, .055);
    ctx.fillStyle = index === 3 ? "#53716a" : "#966749";
    ctx.fillRect(px + .06, py + .035, .23, .40);
    polygon(ctx, [[px + .06, py + .43], [px + .29, py + .43], [px + .17, py + .56]], ctx.fillStyle);
  }
  ctx.restore();
}

function drawRoomFront(scene, game) {
  // Only thin timbers occupy the foreground in a cutaway; opening sides,
  // the actor and the walkable floor remain readable in a small viewport.
  const active = new Set([insideHouse(game.player), insideHouse(game.target)]);
  for (const house of active) {
    if (!house) continue;
    const { ctx, scale, width } = scene;
    const d = nearestOnTrack(COURSE.yard + house.a, scene.left + width / (2 * scale));
    const w = house.b - house.a, bays = Math.max(2, Math.round(w / 1.6));
    const boards = [];
    for (let i = 0; i <= 12; i++) {
      const at = d + w * i / 12;
      boards.push([scene.toX(at), scene.toY(landElevation(at))]);
    }
    const underside = boards.slice().reverse().map(([px, py]) => [px, py + scale * .105]);
    polygon(ctx, [...boards, ...underside], "#8b7050");
    stroke(ctx, boards, "#cfac77", Math.max(1.5, scale * .034));
    for (let at = d + .18; at < d + w; at += .45) {
      const px = scene.toX(at), py = scene.toY(landElevation(at));
      stroke(ctx, [[px, py], [px + .045 * scale, py + .09 * scale]], "#66543f", 1);
    }
    for (let i = 0; i <= bays; i++) {
      const at = d + .07 + (w - .14) * i / bays, x = scene.toX(at);
      const floor = scene.toY(landElevation(at)), beam = scene.toY(PIER_LEVEL + house.eave - .23);
      stroke(ctx, [[x, beam], [x, floor - .02 * scale]], "#73583e", Math.max(1.7, scale * .045));
    }
  }
}

function townWaymark(scene, origin) {
  const { ctx, scale } = scene, x = scene.toX(origin - 6.9);
  if (x < -74 || x > scene.width + 74) return;
  const y = scene.toY(PIER_LEVEL) - Math.max(63, scale * 2.35);
  ctx.save();
  stroke(ctx, [[x, scene.toY(PIER_LEVEL) - 1], [x, y - 15]], "#846a47", Math.max(3, scale * .085));
  const signs=[[-11,LONG_ROUTE?"Roofs ↑":"Space ↑  Rooftops","#775c3c"],[8,LONG_ROUTE?"Arcade →":"Street →  Arcade","#586656"]];
  ctx.font=TAG_FONT;
  const w=Math.ceil(Math.max(...signs.map(([,label])=>ctx.measureText(label).width))/2)+11;
  for (const [offset, label, col] of signs) {
    polygon(ctx, [[x - w, y + offset - 8], [x + w - 8, y + offset - 8], [x + w, y + offset], [x + w - 8, y + offset + 8], [x - w, y + offset + 8]], col);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff0cc";
    ctx.fillText(label, x - 2, y + offset);
  }
  ctx.restore();
}

function drawTownPlatforms(scene, origin) {
  const { ctx, scale, width } = scene;
  for (const deck of TOWN_ACCESS) {
    const x = scene.toX(origin + deck.a), end = scene.toX(origin + deck.b);
    if (end < 0 || x > width) continue;
    const y = scene.toY(streetTop(deck, deck.a));
    ctx.fillStyle = "#756046";
    ctx.fillRect(x, y, end - x, scale * .12);
    stroke(ctx, [[x, y], [end, y]], "#e5bd7e", Math.max(2, scale * .065));
    for (let d = deck.a + .2; d < deck.b; d += .50) {
      const px = scene.toX(origin + d);
      stroke(ctx, [[px, y], [px + scale * .035, y + scale * .105]], "#68533d", 1.2);
    }
    for (const d of [deck.a + .22, deck.b - .23]) {
      const px = scene.toX(origin + d), base = scene.toY(landElevation(origin + d));
      townBeam(ctx, px, y + scale * .10, px, base, scale * .075, "#826a4d");
      stroke(ctx, [[px, y + scale * .35], [px + scale * .30, y + scale * .11]], "#987a52", Math.max(1.4, scale * .052));
    }
  }
  for (const wall of TOWN_WALLS) {
    const x = scene.toX(origin + wall.a), end = scene.toX(origin + wall.b);
    if (end < 0 || x > width) continue;
    const y = scene.toY(streetTop(wall, wall.a)), h = wall.rise * scale;
    ctx.fillStyle = "#887e68";
    ctx.fillRect(x, y, end - x, h + 1);
    for (let j = 1; j < 3; j++) {
      const py = y + h * j / 3;
      stroke(ctx, [[x, py], [end, py]], "#b7ac90", 1.5);
      const joint = x + (end - x) * (j % 2 ? .35 : .68);
      stroke(ctx, [[joint, py], [joint, py + h * .29]], "#b7ac90", 1.2);
    }
    stroke(ctx, [[x - 2, y], [end + 2, y]], "#debf86", Math.max(3, scale * .085));
  }
}

function drawTreadwheel(scene, origin, game) {
  const { ctx, scale, width } = scene;
  const x = scene.toX(origin + CRANE.foot - COURSE.yard), ground = scene.toY(PIER_LEVEL);
  if (x < -4 * scale || x > width + 5 * scale) return;
  const tip = CRANE.tip - CRANE.foot, h = CRANE.tipHeight, pose = game.port.hoist;
  const box = game.port.suspended, attached = box.attached ?? !(box.dropProgress > 0);
  const crateX = (game.course && attached && box.brokenAt===null ? box.position : pose.x) - CRANE.foot;
  const crateTop = PIER_LEVEL - pose.bottom - box.height;
  ctx.save();
  ctx.translate(x, ground);
  ctx.scale(scale, scale);
  // Cross-braced oak frame, axle, twin wheel rims, plank treads and winch rope.
  for (const post of [-.86, 1.33]) {
    polygon(ctx, [[post - .28, .01], [post - .21, -.21], [post + .23, -.21], [post + .30, .01]], "#8c836d");
    townBeam(ctx, post, -.18, post - .07, -2.22, .20, "#67503c");
  }
  townBeam(ctx, -1.04, -.24, 1.53, -.24, .24);
  townBeam(ctx, -.84, -.36, 1.27, -2.32, .14);
  townBeam(ctx, 1.28, -.33, -.80, -2.33, .14);
  townBeam(ctx, -.74, -.33, -.23, -4.26, .24);
  townBeam(ctx, .87, -.35, -.20, -4.24, .19);
  townBeam(ctx, -.52, -2.64, tip, -h, .24);
  townBeam(ctx, .19, -3.82, tip, -h, .18);
  townBeam(ctx, tip + .8, -h + .34, tip + .5, -h + .61, .11);
  townBeam(ctx, -1.02, -2.23, 1.4, -2.23, .20);
  stroke(ctx, [[.08, -1.66], [-.24, -4.33], [tip, -h]], "#ad925e", .045);
  stroke(ctx, [[.16, -1.62], [-.15, -4.25], [tip + .04, -h + .08]], "#d0b57f", .03);
  const wx = .38, wy = -1.81, r = 1.38, depth = .32, angle = pose.angle;
  function hoop(cx, cy, rad, colour, lw) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rad * .91, rad, 0, 0, TAU);
    ctx.strokeStyle = colour;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  hoop(wx + depth, wy - .12, r, "#715840", .14);
  for (let i = 0; i < 26; i++) {
    const a = angle + i * TAU / 26, px = wx + Math.cos(a) * r * .91, py = wy + Math.sin(a) * r;
    stroke(ctx, [[px, py], [px + depth, py - .12]], i % 2 ? "#a48559" : "#b79767", .105);
  }
  // The worker stands on the inside tread; the wheel never resembles a gear.
  const gait = Math.sin(game.environmentTime * 2.5) * .12;
  stroke(ctx, [[wx + .10, wy + .77], [wx - .13 + gait, wy + 1.21]], "#454d42", .09);
  stroke(ctx, [[wx + .09, wy + .76], [wx + .20 - gait, wy + 1.22]], "#55594b", .088);
  townBeam(ctx, wx + .08, wy + .79, wx + .19, wy + .36, .19, "#8c6d4c");
  oval(ctx, wx + .22, wy + .23, .12, .15, "#be9672");
  stroke(ctx, [[wx + .16, wy + .40], [wx + .43, wy + .31]], "#b18b68", .064);
  for (let i = 0; i < 8; i++) {
    const a = angle + i * TAU / 8;
    townBeam(ctx, wx, wy, wx + .91 * (r - .08) * Math.cos(a), wy + (r - .08) * Math.sin(a), .088, "#796042");
  }
  hoop(wx, wy, r, "#5f4c38", .16);
  hoop(wx, wy, r - .076, "#b29461", .055);
  // The hoisting drum is on the same axle as the treadwheel.
  ctx.fillStyle = "#8d704a";
  ctx.fillRect(wx - .42, wy - .15, .46, .30);
  oval(ctx, wx - .42, wy, .08, .17, "#68563c");
  for (let turn = 0; turn < 6; turn++) {
    const sx = wx - .37 + turn * .06;
    stroke(ctx, [[sx, wy - .14], [sx + .025, wy + .14]], "#c4a978", .034);
  }
  oval(ctx, wx, wy, .17, .20, "#665037");
  oval(ctx, wx, wy, .072, .078, "#a49b78");
  for (const [px, py] of [[tip, -h], [-.22, -4.26]]) {
    oval(ctx, px, py, .12, .13, "#554d39");
    oval(ctx, px, py, .06, .066, "#b7a16d");
  }
  const intact = box.brokenAt === null && attached;
  const hookY = crateTop - .33;
  stroke(ctx, [[tip - .04, -h], [crateX - .052, hookY]], "#7c6646", .045);
  stroke(ctx, [[tip + .065, -h], [crateX + .045, hookY]], "#c7ac72", .042);
  oval(ctx, crateX, hookY, .082, .106, "#565849");
  if (intact) {
    stroke(ctx, [[crateX, hookY + .06], [crateX - .44, crateTop], [crateX - .36, crateTop + .18]], "#bd9f6b", .045);
    stroke(ctx, [[crateX, hookY + .06], [crateX + .43, crateTop], [crateX + .36, crateTop + .18]], "#bd9f6b", .045);
  }
  ctx.restore();
}

function drawOldPort(scene, start, game) {
  const origin = start + COURSE.yard;
  if (scene.toX(origin + COURSE.road-COURSE.yard+2) < 0 || scene.toX(origin - 9) > scene.width) return;
  for (let i = 0; i < TOWN_HOUSES.length; i++)drawTownHouse(scene, origin, TOWN_HOUSES[i], i, game);
  drawTownPaving(scene, origin, game);
  drawTreadwheel(scene, origin, game);
  drawTownPlatforms(scene, origin);
}

function drawGale(scene, game) {
  if (game.weatherPhase !== "wind") return;
  const { ctx, width: w, height: h } = scene;
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < 20; i++) {
    const extent = w + 130, x = ((noise(i + 241) * extent + game.environmentTime * (118 + i % 4 * 35)) % extent + extent) % extent - 100;
    const y = h * (.13 + .70 * noise(i + 108)) + Math.sin(game.environmentTime * 2 + i) * 5;
    const length = 24 + noise(i + 88) * 48;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + length * .35, y + 6, x + length * .62, y - 7, x + length, y - 2);
    ctx.strokeStyle = i % 4 ? "#f6f2d880" : "#74998a99";
    ctx.lineWidth = i % 4 ? 1.4 : 1.9;
    ctx.stroke();
    if (i % 4 === 0) {
      ctx.beginPath();
      ctx.moveTo(x - 12, y + 4);
      ctx.quadraticCurveTo(x + length * .3, y + 10, x + length * .64, y + 3);
      ctx.strokeStyle = "#e7edce99";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.save();
      ctx.translate(x + length + 8, y - 2);
      ctx.rotate(Math.sin(i + game.environmentTime * 3) * .75);
      polygon(ctx, [[-3, 0], [0, -2.1], [4, 0], [0, 1.8]], "#a28e55");
      ctx.restore();
    }
  }
  ctx.restore();
}
