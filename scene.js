"use strict";

const TAG_FONT="600 11px Arial, sans-serif";

const TAU = Math.PI * 2;

function noise(seed) {
  const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function tint(dry, wet, amount) {
  const values = dry.map((v, i) => Math.round(v + (wet[i] - v) * amount));
  return "rgb(" + values.join(",") + ")";
}

function polygon(ctx, points, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fill();
}

function oval(ctx, x, y, rx, ry, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

function stroke(ctx, points, colour, width) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.stroke();
}

// Each stream repeats on the same physical spot of the ring. Its delay, speed
// and landing point are fixed. The environment clock alone determines its
// current position, including its brief ripple after landing.
const RAIN_COLUMNS = Math.round(330*TRACK_LENGTH/208);
const RAIN_STREAMS = Array.from({ length: RAIN_COLUMNS }, (_, i) => {
  const fall = 0.55 + noise(i + 103) * 0.43;
  return {
    position: (i + noise(i + 417) * 0.85) / RAIN_COLUMNS * TRACK_LENGTH,
    delay: noise(i + 71) * 0.78,
    fall,
    period: fall + 0.22 + noise(i + 77) * 0.54,
    depth: noise(i + 83),
    heavyOnly: noise(i + 951) > 0.65,
  };
});

function drawTree(ctx, x, y, scale, tree, burn) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  oval(ctx, -0.1, 0.008, 1.08, 0.065, "#53634f6b");
  polygon(ctx, [[-0.28,0],[-0.18,-0.8],[-0.27,-1.8],[-0.11,-2.6],
    [-0.18,-3.45],[0.05,-3.5],[0.16,-2.52],[0.03,-1.72],[0.14,-0.7],[0.26,0]], "#524c3e");
  stroke(ctx, [[-0.03,-1.96],[-0.58,-2.76],[-1.34,-3.02]], "#504c3e", 0.18);
  stroke(ctx, [[-0.04,-2.48],[0.76,-3.17],[1.32,-3.34]], "#504c3e", 0.16);
  stroke(ctx, [[-0.04,-2.68],[-0.37,-3.61]], "#635b45", 0.12);

  function crown(cx, cy, rx, ry, colour, seed) {
    const contour = [];
    for (let i = 0; i < 20; i++) {
      const angle = i / 20 * TAU;
      const radius = 0.92 + noise(seed + i) * 0.14;
      contour.push([cx + Math.cos(angle) * rx * radius, cy + Math.sin(angle) * ry * radius]);
    }
    polygon(ctx, contour, colour);
  }
  ctx.save();
  ctx.globalAlpha *= 1 - 0.93*burn;
  const shade = tree.wetness;
  crown(-0.80, -3.30, 1.46, 0.73, tint([98,121,99],[70,99,80],shade), 10);
  crown(0.87, -3.52, 1.47, 0.81, tint([104,127,101],[78,107,84],shade), 38);
  crown(-0.30, -3.98, 1.47, 0.90, tint([114,139,105],[86,117,87],shade), 65);
  crown(-1.23, -3.76, 0.89, 0.48, tint([131,151,116],[105,132,99],shade), 96);
  crown(0.46, -4.18, 0.94, 0.51, tint([131,152,115],[106,133,98],shade), 130);
  ctx.restore();
  if (tree.landmark) {
    polygon(ctx, [[-0.17,-1.08],[0.12,-1.13],[0.12,-0.94],[-0.17,-0.91]], "#df9b52");
    polygon(ctx, [[-0.16,-1.08],[-0.53,-1.20],[-0.84,-1.12],[-0.63,-1.05],
      [-0.76,-0.98],[-0.46,-1.04],[-0.14,-0.95]], "#c97843");
  }
  ctx.restore();
}

function drawFace(ctx, x, y, skin, age, expression, mouth=0) {
  ctx.save();
  ctx.translate(x, y);
  if(expression==="hum"){ctx.translate(.014,-.035);ctx.rotate(-.22);}
  if(expression==="smug"){ctx.rotate(-.12);ctx.scale(-1,1);}
  oval(ctx, 0, 0, 0.14, 0.177, skin);
  polygon(ctx, [[.095,-.04],[.18,.01],[.105,.025]], skin);
  const hair = tint([51,65,59], [197,201,191], age);
  polygon(ctx, [[-.15,.02],[-.162,-.095],[-.10,-.19],[.035,-.21],
    [.14-.065*age,-.14],[.14-.075*age,-.08],[.15*age-.015,-.09],[-.085,.03+.03*age]], hair);
  if (age > 0) {
    ctx.globalAlpha *= age;
    stroke(ctx, [[-.154,-.065],[-.144,-.113],[-.094,-.185],[.028,-.205]], "#78877d", .022);
    polygon(ctx, [[-.07,.055],[.045,.12],[.12,.085],[.093,.176],[.015,.225],[-.078,.15]], "#d7d8c8");
    stroke(ctx, [[.035,-.012],[.096,-.021]], "#6d6756", .021);
  }
  if(expression){
    stroke(ctx,[[.040,expression==="angry"?-.089:-.052],[.112,expression==="smug"?-.076:-.037]],"#463c32",.023);
    if(expression==="shock")oval(ctx,.108,.093,.037,.032,"#6e4234");
    else if(expression==="hum" && mouth>0)
      oval(ctx,.108,.093,.018+.019*mouth,.008+.024*mouth,"#6e4234");
    else stroke(ctx,[[.035,.083],[.071,expression==="angry"?.071:.110],[.121,.077]],"#754731",.024);
  }
  ctx.restore();
}

function drawRunner(ctx, runner, x, ground, scale, player, running, now, throwing = false, duration = ROUND_TIME, acting=null) {
  if (runnerLocked(runner, now) || runner.blockedBy) running = false;
  const phase = acting?.gait ?? runner.distance * 3.0 + (player ? 0 : 0.8);
  const airborne = runner.height > 0.035;
  const crouch = runner.crouch || 0;
  const sprinting = running && runner.action === "sprint";
  let bounce = running && !airborne ? Math.abs(Math.cos(phase)) * 0.055 : 0;
  if (airborne) bounce = 0.03;
  const jersey = player ? "#ba563c" : "#496d80";
  const limb = player ? "#313d39" : "#344854";
  const farLimb = player ? "#596358" : "#61737a";
  const skin = player ? "#bb8667" : "#b98d6d";
  const age = player ? smoothProgress(now / duration) : 0;
  if (!isSwimming(runner) && !acting?.groundShadow) oval(ctx, x, ground + 1, scale * Math.max(0.1,0.44 - runner.height * 0.06), scale * 0.062,
    "rgba(43,58,48," + (0.29 - runner.height * 0.09) + ")");
  ctx.save();
  ctx.translate(x, ground - runner.height * scale);
  ctx.scale(scale, scale);
  if (runner.tripUntil > now) {
    ctx.translate(-0.1, -0.09);
    ctx.rotate(-1.27);
  } else if (runner.stunUntil > now) {
    const head = visibleBodyHeight(runner);
    if (runner.stunCause === "gun" || runner.stunCause === "sling") {
      for (let i=0;i<3;i++) {
        const a=now*5+i*TAU/3, sx=.12+.33*Math.cos(a), sy=-head-.07+.10*Math.sin(a);
        polygon(ctx,[[sx,sy-.075],[sx+.028,sy-.02],[sx+.078,sy],[sx+.024,sy+.026],[sx,sy+.08],[sx-.026,sy+.02],[sx-.072,sy],[sx-.025,sy-.02]],"#e9bf65");
      }
    } else {
      stroke(ctx, [[-.40,-head+.12],[-.23,-head-.10],[-.34,-head-.06],[-.21,-head-.26]], "#f6cf65", .065);
      stroke(ctx, [[.44,-head+.28],[.61,-head], [.50,-head+.04],[.63,-head-.17]], "#f6cf65", .055);
    }
  } else if (runner.boostUntil > now) {
    stroke(ctx, [[-.90,-.86],[-.37,-.86]], "#b9dc8c", .073);
    stroke(ctx, [[-.76,-1.04],[-.30,-1.04]], "#e3eeb5", .054);
  }
  if (runner.tripUntil <= now && drawTravelPose(ctx,runner,age,jersey,limb,skin,player,throwing)) {
    if(acting?.bag) {
      ctx.save();ctx.translate(-.26,isSwimming(runner)?-.27:-.79);ctx.scale(.79,.79);
      drawMoneybag(ctx,0,0,.08*Math.sin(phase-.7));ctx.restore();
    }
    ctx.restore();
    return;
  }

  const stride = running ? (airborne ? 0.73 : Math.sin(phase)) : 0.2;
  function leg(side, near) {
    const swing = stride * side;
    const lift = (!running ? 0 : airborne ? (near ? 0.53 : 0.25) : Math.max(0, Math.cos(phase) * side) * 0.48) * (1 - 0.7*crouch);
    const hip = [-0.025, -0.83 - bounce + 0.53*crouch];
    const knee = [0.08 + swing*0.27 + lift*0.46 + 0.22*crouch, -0.45 - lift*0.5 - bounce + 0.19*crouch];
    const foot = [swing * (sprinting ? 0.67 : 0.51) * (1 - 0.4*crouch) - 0.06, -0.065 - lift];
    stroke(ctx, [hip, knee, foot], near ? limb : farLimb, near ? 0.135 : 0.115);
    stroke(ctx, [foot,[foot[0] + 0.14, foot[1] + 0.015]], near ? "#263630" : farLimb, 0.094);
  }
  function arm(side, near) {
    const swing = stride * side;
    const shoulder = [0.12, -1.36 - bounce];
    let elbow = [0.06 - swing * 0.31, -1.09 - bounce];
    let hand = running ? [elbow[0] + 0.19 - swing * 0.11, elbow[1] - 0.10 + swing * 0.10]
      : [elbow[0] - 0.005, -0.86];
    if (near && throwing) {
      elbow = [0.29, -1.29 - bounce];
      hand = [THROW_HAND.x, -THROW_HAND.height];
    }
    stroke(ctx, [shoulder, elbow], near ? jersey : farLimb, 0.126);
    stroke(ctx, [elbow, hand], skin, 0.089);
  }
  if (sprinting) {
    stroke(ctx, [[-0.95,-0.86],[-0.40,-0.86]], "#eff1d4cb", 0.045);
    stroke(ctx, [[-0.80,-1.06],[-0.26,-1.06]], "#eff1d4ad", 0.036);
  }
  leg(-1, false);
  leg(1, true);
  // Bend the legs and tilt the upper body from the hip as the lower
  // collision shape takes effect. The feet stay on the running surface.
  const pivot = -0.83 - bounce;
  const swagger=acting?.walk?Math.sin(phase)*.09+.085:0;
  const lean = -0.38*crouch - (sprinting ? 0.19 : 0) - 0.18*age + swagger;
  const torsoScale = 1 - 0.41*crouch - 0.065*age;
  ctx.translate(0, pivot + 0.53*crouch);
  ctx.transform(1, 0, lean, torsoScale, 0, 0);
  ctx.translate(0, -pivot);
  arm(-1, false);
  if(acting?.bag)drawMoneybag(ctx,-.29,-1.02-bounce+.045*Math.sin(phase-.85),.14*Math.sin(phase-.85));
  polygon(ctx, [[-0.145,-0.83-bounce],[-0.12,-1.12-bounce],[0.005,-1.44-bounce],
    [0.23,-1.44-bounce],[0.24,-1.22-bounce],[0.13,-0.86-bounce]], jersey);
  polygon(ctx, [[-0.145,-0.89-bounce],[0.15,-0.90-bounce],[0.12,-0.72-bounce],[-0.15,-0.74-bounce]], limb);
  stroke(ctx, [[0.13,-1.38-bounce],[0.19,-1.52-bounce]], skin, 0.12);
  if (player) {
    const flutter = running ? Math.sin(phase) * 0.05 : 0;
    polygon(ctx, [[0.10,-1.45-bounce],[-0.13,-1.38-bounce],[-0.42,-1.46+flutter-bounce],
      [-0.59,-1.40+flutter-bounce],[-0.37,-1.34+flutter-bounce],[-0.12,-1.28-bounce],[0.12,-1.37-bounce]], "#e29a54");
  }
  // Keep the head upright while the shoulders lean into the crouch.
  ctx.save();
  ctx.translate(0.205, -1.61-bounce);
  ctx.transform(1, 0, -lean/torsoScale, 1/torsoScale, 0, 0);
  ctx.translate(-0.205, 1.61+bounce);
  drawFace(ctx, 0.205, -1.61-bounce, skin, age, acting?.face,acting?.mouth);
  ctx.restore();
  arm(1, true);
  ctx.restore();
}

function drawReticle(ctx, x, y, cooldown) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, TAU);
  for (const [dx, dy] of [[1,0], [-1,0], [0,1], [0,-1]]) {
    ctx.moveTo(dx*5, dy*5);
    ctx.lineTo(dx*13, dy*13);
  }
  ctx.lineCap = "round";
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "#f7f5e5";
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#29453d";
  ctx.stroke();
  oval(ctx, 0, 0, 1.75, 1.75, "#29453d");
  if (cooldown > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, 15, -Math.PI/2, -Math.PI/2 + TAU * (1 - cooldown/THROW_COOLDOWN));
    ctx.strokeStyle = "#af623c";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.restore();
}

class ChaseScene {
  constructor(canvas,owner=null) {
    this.canvas = canvas;
    this.owner=owner;
    this.ctx = canvas.getContext("2d", { alpha: false });
    if(owner?.course){
      this.ctx.font=TAG_FONT;
      owner.course.flagPixels=Math.max(52,Math.ceil(this.ctx.measureText(SHOP_FLAG_LABEL).width)+12);
    }
    this.aim = null;
    this.resize();
    new ResizeObserver(() => {
      this.needsRedraw = true;
      const rect=canvas.getBoundingClientRect();
      this.owner?.course?.setViewport(rect.width,rect.height);
    }).observe(canvas);
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    this.owner?.course?.setViewport(width,height);
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (width === this.width && height === this.height && ratio === this.pixelRatio) return;
    this.width = width;
    this.height = height;
    this.pixelRatio = ratio;
    this.canvas.width = Math.max(1, Math.round(width * ratio));
    this.canvas.height = Math.max(1, Math.round(height * ratio));
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.needsRedraw = true;
  }

  drawLandscape(distance, wet) {
    const { ctx, width: w, height: h, ground } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, ground);
    sky.addColorStop(0, tint([190,210,202], [151,172,177], wet));
    sky.addColorStop(0.82, tint([240,231,199], [200,212,202], wet));
    sky.addColorStop(1, tint([231,221,187], [199,206,188], wet));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const angle = trackPosition(distance) / TRACK_LENGTH * TAU;
    const sunX = w * (0.77 - Math.sin(angle) * 0.035);
    const sunY = ground * 0.35;
    const sunSize = Math.min(w, h) * 0.051;
    oval(ctx, sunX, sunY, sunSize, sunSize, "rgba(252,239,196," + (0.86 - wet * 0.55) + ")");
    if (wet > 0.12) {
      ctx.save();
      ctx.globalAlpha = smoothProgress((wet - 0.12) / 0.86) * 0.66;
      const cloud = ctx.createLinearGradient(0, 0, 0, ground * 0.42);
      cloud.addColorStop(0, "#596e79");
      cloud.addColorStop(1, "#98acaf");
      ctx.fillStyle = cloud;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let x = 0; x < w + 12; x += 10) {
        const a = x / Math.max(w, 500) * 6 + angle;
        ctx.lineTo(x, ground * (0.24 + 0.055 * Math.sin(a) + 0.024 * Math.sin(3*a + 0.5) + 0.012 * Math.sin(7*a)));
      }
      ctx.lineTo(w + 12, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const ridges = [
      { base: .77, height: .11, shift: 0.2, colour: tint([170,185,161], [152,170,167], wet) },
      { base: .84, height: .093, shift: 1.6, colour: tint([144,166,143], [130,153,148], wet) },
      { base: .94, height: .06, shift: 3.2, colour: tint([119,147,122], [111,137,125], wet) },
    ];
    for (let layer = 0; layer < ridges.length; layer++) {
      const ridge = ridges[layer];
      ctx.beginPath();
      ctx.moveTo(-8, h);
      for (let x = -8; x < w + 10; x += 8) {
        const a = x / Math.max(w, 500) * (3.7 + layer * 1.2) + angle + ridge.shift;
        const shape = Math.sin(a) + 0.45 * Math.sin(2*a + 1.4) + 0.24 * Math.sin(5*a - 1.1) + 0.11 * Math.sin(9*a + 0.5);
        ctx.lineTo(x, ground * (ridge.base + shape * ridge.height * 0.57));
      }
      ctx.lineTo(w + 10, h);
      ctx.closePath();
      ctx.fillStyle = ridge.colour;
      ctx.fill();
    }
  }

  drawRain(age,course=null) {
    if (age < 0) return;
    if(course && !["rain","storm"].includes(course.phaseAt(course.clock)))return;
    const { ctx, width: w, ground, scale } = this;
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(0.9, Math.min(1.6, scale * 0.034));
    ctx.strokeStyle = "rgba(72,104,118,.6)";
    ctx.beginPath();
    for (let lap = this.firstLap; lap <= this.lastLap; lap++) {
      for (const stream of RAIN_STREAMS) {
        const base = this.toX(lap * TRACK_LENGTH + stream.position);
        if (base < -scale || base > w + scale || age < stream.delay) continue;
        const phase = (age - stream.delay) % stream.period;
        const emittedAt = age - phase;
        if(course){
          const emitted=emittedAt+course.sky.rain;
          if(emitted>=course.sky.wind || (stream.heavyOnly&&emitted<course.sky.storm))continue;
        }else if (emittedAt >= RAIN_END_AGE || (emittedAt>=WIND_START_AGE && emittedAt<HEAVY_RAIN_AGE) ||
            (stream.heavyOnly && emittedAt < HEAVY_RAIN_AGE)) continue;
        const progress = phase / stream.fall;
        const bottom = this.toY(surfaceElevation(stream.position)) - scale * 0.24 + stream.depth * scale * 0.45;
        if (progress <= 1) {
          const x = base + (1-progress) * scale * 0.8;
          const y = -20 + (bottom + 20) * progress;
          const length = 6 + stream.depth * Math.min(12,scale*.31);
          ctx.moveTo(x + length * scale * .8 / (bottom + 20), y - length);
          ctx.lineTo(x, y);
        } else if (phase - stream.fall < 0.19 && stream.depth > 0.47) {
          const r = (phase - stream.fall) / 0.19 * scale * 0.115 + 0.06;
          ctx.moveTo(base+r, bottom);
          ctx.ellipse(base, bottom, r, r*.22, 0, 0, TAU);
        }
      }
    }
    ctx.stroke();
  }

  toX(distance) { return (distance - this.left) * this.scale; }
  toY(elevation) { return this.ground - (elevation - (this.viewElevation ?? 0)) * this.scale; }

  drawStones(stones) {
    const { ctx, scale, ground } = this;
    const r = Math.max(3.7, scale * 0.125);
    for (const stone of stones) {
      const x = this.toX(stone.distance);
      const y = this.toY(stone.height);
      const trailX = (stone.distance - stone.previousDistance) * scale * 1.8;
      const trailY = (stone.height - stone.previousHeight) * scale * 1.8;
      stroke(ctx, [[x - trailX, y + trailY], [x,y]], "#f4e8c2cd", r * 0.72);
      if (stone.animal) {
        drawCritter(ctx,x,y+r,scale*.72,stone.animal,true);
        continue;
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(stone.age * 9);
      ctx.scale(r, r);
      polygon(ctx, [[-1,-0.36],[-0.25,-0.9],[0.65,-0.6],[1,0.16],[0.28,0.78],[-0.78,0.65]], "#34423d");
      polygon(ctx, [[-0.85,-0.32],[-0.22,-0.77],[0.43,-0.55],[-0.09,-0.18]], "#b9b6a0");
      ctx.restore();
    }
  }

  drawHitPulse(game) {
    const remaining = game.slowUntil - game.elapsed;
    if (remaining <= 0 || game.phase !== "running") return;
    const { ctx, ground, scale } = this;
    const x = this.toX(game.target.distance + 0.12);
    const foot = this.toY(supportElevation(game.target) + game.target.height);
    const age = STONE_SLOW_TIME - remaining;
    ctx.save();
    if (age < 0.22) {
      const pulse = age / 0.22;
      ctx.beginPath();
      ctx.arc(x, foot - scale * 1.05, scale * (0.2 + pulse * 0.65), 0, TAU);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "rgba(255,223,146," + (1 - pulse) + ")";
      ctx.stroke();
    }
    ctx.restore();
  }

  draw(game,opening=null) {
    if (this.needsRedraw) this.resize();
    const { ctx, width: w, height: h } = this;
    if (w < 1 || h < 1) return;
    this.needsRedraw = false;
    const base=raceCamera(game,w,h);
    const frame=opening?openingCamera(base,opening):base;
    this.ground=frame.ground;this.viewElevation=frame.elevation;this.scale=frame.scale;this.left=frame.left;
    this.firstLap = Math.floor((this.left - 3) / TRACK_LENGTH);
    this.lastLap = Math.floor((this.left + w/this.scale + 3) / TRACK_LENGTH);

    this.drawLandscape(opening?opening.p.x:game.player.distance, game.cloudCover);
    drawCourse(this, game);
    drawOrchard(this, game);
    drawMeadowAnimals(this,game);
    drawPortObjects(this,game);
    drawBoats(this, game);
    if(opening){drawOpeningActors(this,game,opening);return;}
    if(game.course)drawHedge(this);
    const running = game.phase === "running" || game.phase === "expired";
    drawRunner(ctx, game.target, this.toX(game.target.distance), this.toY(supportElevation(game.target)), this.scale, false, running, game.elapsed,
      false,game.duration,game.course && game.phase!=="caught"?{bag:true}:null);
    drawRunner(ctx, game.player, this.toX(game.player.distance), this.toY(supportElevation(game.player)), this.scale, true, running, game.elapsed,
      running && game.elapsed - game.lastThrowAt < 0.18, game.duration,game.course && game.phase==="caught"?{bag:true}:null);
    drawGear(this,game,game.target,false);
    drawGear(this,game,game.player,true);
    drawRoomFront(this,game);
    this.drawRain(game.rainAge,game.course);
    drawGale(this,game);
    this.drawStones(game.stones);
    if (game.phase === "running" && game.target.action === "notice") {
      const x = this.toX(game.target.distance + 0.15);
      const y = this.toY(supportElevation(game.target) + game.target.height + visibleBodyHeight(game.target)) - 12;
      oval(ctx, x, y, 8, 8, "#e1ab66");
      ctx.fillStyle = "#263d35";
      ctx.font = "bold 12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("!", x, y + 4);
    }
    this.drawHitPulse(game);
    drawRunnerStatus(this, game, game.target, false);
    drawRunnerStatus(this, game, game.player, true);
    drawStormHazards(this, game);
    drawPortShots(this,game);
    if(frame.inset)drawBurrowInset(this,game,frame.inset);
    if (game.phase === "running" && this.aim) drawReticle(ctx, this.aim.x * w, this.aim.y * h, game.throwCooldown);
  }
}
