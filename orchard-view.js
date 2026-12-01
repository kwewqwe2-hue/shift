"use strict";

function drawFruit(ctx, x, y, scale, wet, bud) {
  const r = bud ? Math.max(2, scale * 0.085) : Math.max(4.4, scale * FRUIT_HEIGHT);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  stroke(ctx, [[0,-0.64],[0.12,-1.28]], "#453d2d", 0.18);
  polygon(ctx, [[0.08,-1.08],[0.43,-1.47],[0.87,-1.38],[0.60,-1.08]], "#45663f");
  oval(ctx, 0, 0, 1.04, 0.94, bud ? "#b7c06b" : "#813f2d");
  oval(ctx, -0.06, -0.08, 0.87, 0.78, bud ? "#c6cf7a" : "#df6340");
  if (!bud) oval(ctx, -0.34, -0.34, 0.20, 0.15, wet > 0.25 ? "#fff3cc" : "#f4ad76");
  ctx.restore();
}

function drawTreeFire(ctx, x, ground, scale, now, seed) {
  ctx.save();
  ctx.translate(x, ground);
  ctx.scale(scale, scale);
  function flame(px, base, width, height, sway, colour) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(px - width, base);
    ctx.bezierCurveTo(px - width*1.5, base-height*.40, px+width*.28, base-height*.58, px+sway, base-height);
    ctx.bezierCurveTo(px+sway+width*.2, base-height*.55, px+width*1.65, base-height*.27, px+width, base);
    ctx.quadraticCurveTo(px, base+width*.6, px-width, base);
    ctx.fill();
  }
  for (let i = 0; i < 5; i++) {
    const wave = Math.sin(now*7 + i*2.12 + seed);
    const px = (i - 2) * 0.19;
    const base = -0.12 - (i % 2)*0.34;
    const tall = 0.70 + 0.38 * (1 + wave);
    flame(px, base, 0.24, tall, wave*.22, "#db6134");
    flame(px, base-.02, 0.12, tall*.61, wave*.10, "#ffbf55");
    const rise = (now*0.52+i/7)%1;
    oval(ctx, px + Math.sin(rise*5+i)*0.20, -1.1-rise*1.7, 0.028, 0.048, "#e49c56");
  }
  ctx.restore();
}

function drawFallenTree(ctx, x, ground, scale, tree) {
  ctx.save();
  ctx.translate(x, ground);
  ctx.scale(scale, scale);
  const right = LOG_LEFT + LOG_WIDTH;
  oval(ctx, 0.52, 0.035, 0.99, 0.085, "#45544760");
  polygon(ctx, [[LOG_LEFT,0],[LOG_LEFT-.14,-.23],[LOG_LEFT+.03,-LOG_HEIGHT],
    [right-.11,-LOG_HEIGHT+.04],[right,-.22],[right-.09,0]], "#4b4439");
  stroke(ctx, [[LOG_LEFT+.15,-.34],[.43,-.32],[right-.17,-.35]], "#85735a", .042);
  stroke(ctx, [[.22,-.35],[.05,-.66],[-.09,-.71]], "#504b3d", .088);
  oval(ctx, right-.08, -.22, .17, .205, "#3a4035");
  oval(ctx, right-.07, -.22, .125, .16, "#b78c5f");
  oval(ctx, right-.06, -.22, .059, .088, "#775c45");
  if (tree.landmark) polygon(ctx, [[.09,-.42],[.23,-.42],[.17,-.02],[.04,-.03]], "#d59254");
  ctx.restore();
}

function drawOrchard(scene, game) {
  const { ctx, scale, width } = scene;
  for (let lap = scene.firstLap; lap <= scene.lastLap; lap++) {
    for (const tree of game.orchard.trees) {
      const offset = lap * TRACK_LENGTH;
      const x = scene.toX(offset + tree.position);
      const ground = scene.toY(landElevation(tree.position));
      if (x < -scale*3 || x > width + scale*3) continue;
      if (tree.condition === "fallen") {
        drawFallenTree(ctx, x, ground, scale, tree);
      } else {
        const burning = tree.condition !== "standing";
        const burn = burning ? Math.min(1, (game.elapsed - tree.ignitedAt) / TREE_BURN_TIME) : 0;
        const fall = tree.condition === "falling" ? smoothProgress((game.elapsed - tree.ignitedAt - TREE_BURN_TIME) / TREE_FALL_TIME) : 0;
        ctx.save();
        ctx.translate(x, ground);
        ctx.scale(1 - fall * 0.65, 1);
        ctx.rotate(fall * 1.52);
        if(game.weatherPhase==="wind" && !burning) {
          ctx.transform(1,0,-.045-.014*Math.sin(game.environmentTime*6+tree.position),1,0,0);
        }
        drawTree(ctx, 0, -scale*.035, scale*treeSize(tree), tree, burn);
        if (burning) drawTreeFire(ctx, 0, 0, scale*treeSize(tree)*(1-fall*.7), game.elapsed, tree.position);
        ctx.restore();
      }
      for (const fruit of tree.fruits) {
        if (fruit.state === "eaten" || fruit.state === "scorched") continue;
        const bud = fruit.state === "bud";
        if (bud && tree.growth < fruit.ripensAt - 0.14) continue;
        const px = scene.toX(offset + nearestOnTrack(fruitDistance(tree, fruit), tree.position));
        if (fruit.state === "ground") oval(ctx, px, ground+1, scale*.24, Math.max(1,scale*.035), "#45544761");
        drawFruit(ctx, px, ground-fruitHeight(tree, fruit)*scale, scale, fruit.wetness, bud);
      }
    }
  }
}

function drawStormHazards(scene, game) {
  const { ctx, scale, width } = scene;
  const centre = scene.left + width / (2*scale);
  ctx.save();
  for (const slot of game.orchard.strikes) {
    if (slot.position === null) continue;
    const x = scene.toX(nearestOnTrack(slot.position, centre));
    if(game.course && (x < -scale*1.5 || x > width+scale*1.5)) continue;
    const ground = scene.toY(surfaceElevation(slot.position));
    if (slot.struckAt === null) {
      if(game.course && slot.mode!=="ambient" && slot.mode!=="rod")continue;
      const left = slot.impact - (game.course?game.environmentTime:game.rainAge);
      if (left <= 0 || left > LIGHTNING_WARNING) continue;
      const pulse = 1 - left / LIGHTNING_WARNING;
      const radius = STRIKE_RADIUS * scale;
      oval(ctx, x, ground+1, radius, Math.max(4,scale*.12), "rgba(194,57,44,"+(0.20+pulse*.3)+")");
      stroke(ctx, [[x-radius,ground],[x+radius,ground]], "#a6362b", 2);
      const pole = game.course && slot.mode==="rod";
      const y = pole ? ground-SHOP_FLAG_TOP*scale-36 : ground-Math.max(30, scale*.75);
      const seconds = (Math.ceil(left*10)/10).toFixed(1) + " s";
      const label = (x < 0 ? "‹ " : "") + seconds + (x > width ? " ›" : "");
      ctx.font = 'bold 13px Consolas, sans-serif';
      const half = Math.ceil((ctx.measureText(label).width + 33) / 2);
      const marker = Math.max(half + 3, Math.min(width - half - 3, x));
      const groundX = Math.max(2, Math.min(width - 2, x));
      stroke(ctx, [[marker,y+10],[groundX,pole?ground-SHOP_FLAG_TOP*scale-4:ground-3]], "#aa3028", 2);
      ctx.beginPath();
      ctx.roundRect(marker-half, y-12, half*2, 24, 5);
      ctx.fillStyle = "#fff0dd";
      ctx.fill();
      ctx.strokeStyle = "#ac3329";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#8f3026";
      ctx.fillText(label, marker-half+23, y+1);
      ctx.font = "900 20px sans-serif";
      ctx.fillStyle = "#c33127";
      ctx.fillText("!", marker-half+8, y+1);
    } else {
      const age = game.elapsed - slot.struckAt;
      if (age < 0 || age > 0.34 || x < -scale || x > width+scale) continue;
      ctx.save();
      ctx.globalAlpha = 1 - age / 0.34;
      const boltEnd=game.course&&slot.mode==="rod"?ground-SHOP_FLAG_TOP*scale:ground;
      const line = [[x + scale*0.55, 0]];
      for (let i = 1; i < 9; i++) {
        line.push([x + (noise(slot.position+i)-0.5)*scale*1.5, boltEnd*i/9]);
      }
      line.push([x, boltEnd]);
      stroke(ctx, line, "#8795a8", 8);
      stroke(ctx, line, "#fff5c3", 3.5);
      const [branchX, branchY] = line[4];
      stroke(ctx, [line[4], [branchX+scale*.55, branchY-scale*.38], [branchX+scale*.72, branchY-scale]], "#fff4c6", 2);
      const flare = (0.5+age/.34)*scale;
      oval(ctx,x,ground,flare,Math.max(2,flare*.13),"#f7cd7ba6");
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawRunnerStatus(scene, game, runner, player) {
  if (game.phase !== "running") return;
  const now = game.elapsed;
  let label, progress, accent;
  if (runner.stunUntil > now) {
    const causes={water:"Water shock",lightning:"Lightning strike",sling:"Slingshot hit",gun:"Stun gun hit"};
    label = causes[runner.stunCause] || "Stunned";
    progress = (runner.stunUntil - now) / (runner.stunCause==="gun"?3:LIGHTNING_STUN);
    accent = "#eece6c";
  } else if (runner.tripUntil > now) {
    label = "Tripped";
    progress = (runner.tripUntil - now) / TRIP_TIME;
    accent = "#e09a71";
  } else if (runner.blockedBy && player) {
    label = "Jump the log";
    progress = 1;
    accent = "#e2b277";
  } else if (runner.streetBlock && player && runner.height<.1) {
    label = runner.streetBlock.kind==="wall" ? "Vault the wall" : "Jump to the eaves";
    progress=1; accent="#deb275";
  } else if (runner.guardFlashUntil>now) {
    label="Shield block"; progress=(runner.guardFlashUntil-now)/.75; accent="#99cfcc";
  } else if (game.waves.surfExposed!==false && runner.surfUntil>now && terrainAt(runner.distance)==="sea") {
    label="Surf boost"; progress=(runner.surfUntil-now)/1.45; accent="#9ad6cb";
  } else if (runner.boostUntil > now) {
    label = runner.boostSource==="supply"?"Supply boost":"Fruit boost";
    if(!player && game.slowUntil>now)label+=" · Slowed";
    progress = (runner.boostUntil - now) / FRUIT_BOOST_TIME;
    accent = "#a5d68c";
  } else if (!player && game.slowUntil > now) {
    label = "Slowed";
    progress = (game.slowUntil - now) / STONE_SLOW_TIME;
    accent = "#e6ac65";
  } else return;
  const { ctx, scale } = scene;
  ctx.save();
  ctx.font = TAG_FONT;
  const width = Math.ceil(ctx.measureText(label).width) + 16;
  const x = Math.max(width/2+2, Math.min(scene.width-width/2-2, scene.toX(runner.distance + 0.12)));
  const poseHeight = runner.tripUntil > now ? 0.7 : visibleBodyHeight(runner);
  const top = scene.toY(supportElevation(runner) + runner.height + poseHeight) - 25;
  ctx.beginPath();
  ctx.roundRect(x-width/2, top, width, 21, 5);
  ctx.fillStyle = "#30463e";
  ctx.fill();
  ctx.fillStyle = "#fff6d7";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, top+8.5);
  ctx.fillStyle = accent;
  ctx.fillRect(x-width/2+5, top+16, (width-10)*Math.min(1,progress), 2);
  ctx.restore();
}
