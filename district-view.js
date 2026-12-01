"use strict";

function drawCritter(ctx, x, y, scale, animal, still = false) {
  const dead = animal.state === "dead" || animal.wasAlive === false;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale((animal.direction < 0 ? -1 : 1) * scale, scale);
  if (dead) {
    ctx.rotate(-.26);
    ctx.scale(1.05,.75);
  }
  const bob = dead || still || !animal.direction ? 0 : Math.abs(Math.sin(animal.position * 9)) * .08;
  ctx.translate(0, -bob);
  if (animal.species === "hare") {
    oval(ctx, -.04, -.19, .26, .18, "#e0c59a");
    oval(ctx, -.29, -.16, .095, .09, "#f4e7cd");
    oval(ctx, .17, -.35, .14, .14, "#d6b78d");
    stroke(ctx, [[.13, -.44], [dead ? -.05 : .065, dead ? -.47 : -.69]], "#d7b48a", .09);
    stroke(ctx, [[.21, -.44], [dead ? .02 : .22, dead ? -.53 : -.74]], "#d7b48a", .086);
    stroke(ctx, [[-.13, -.07], [-.26, -.03]], "#826e54", .057);
    stroke(ctx, [[.08, -.06], [.18, -.035]], "#826e54", .051);
    if (dead) stroke(ctx, [[.20, -.35], [.26, -.37]], "#534b3c", .025);
    else oval(ctx, .225, -.36, .024, .025, "#3d3c32");
  } else {
    polygon(ctx, [[-.35, -.1], [-.31, -.26], [-.23, -.24], [-.18, -.38], [-.10, -.32], [-.02, -.43],
    [.03, -.34], [.14, -.37], [.18, -.26], [.24, -.21], [.24, -.07]], "#80694e");
    oval(ctx, .12, -.15, .22, .12, "#caac7d");
    oval(ctx, .33, -.14, .045, .037, "#494a3b");
    if (dead) stroke(ctx, [[.15, -.18], [.22, -.19]], "#534b3c", .025);
    else oval(ctx, .20, -.19, .022, .025, "#3d3c32");
  }
  ctx.restore();
}

function drawMeadowAnimals(scene, game) {
  const { ctx, scale, width } = scene;
  for (const a of game.meadow.animals) {
    if(game.course) {
      const x=scene.toX(nearestOnTrack(a.home,scene.left+width/(2*scale)));
      if(x>-3*scale && x<width+3*scale)paintBurrow(ctx,a,x,scene.toY(landElevation(a.home)),scale,game.environmentTime);
      continue;
    }
    const size=Math.max(22,scale);
    if (a.state !== "alive" && a.state !== "dead") continue;
    const d = nearestOnTrack(a.position, scene.left + width / (2 * scale)), x = scene.toX(d);
    if (x < -20 || x > width + 20) continue;
    const y = scene.toY(landElevation(d));
    oval(ctx, x, y + 1, scale * .28, Math.max(1, scale * .042), "#56614b62");
    drawCritter(ctx,x,y,size,a);
  }
}

function paintBurrow(ctx,a,x,y,scale,clock) {
  const rim=Math.max(25,scale), size=Math.max(29,scale);
  ctx.save();
  oval(ctx,x,y+2,rim*.61,rim*.19,"#807054");
  ctx.save();
  ctx.beginPath();ctx.moveTo(x-rim*.50,y);
  ctx.bezierCurveTo(x-rim*.52,y+rim*.34,x-rim*.18,y+rim*.41,x+rim*.14,y+rim*.38);
  ctx.quadraticCurveTo(x+rim*.46,y+rim*.32,x+rim*.48,y);
  ctx.quadraticCurveTo(x,y-rim*.16,x-rim*.50,y);
  ctx.fillStyle="#403f30";ctx.fill();ctx.clip();
  if(a.water>.002){
    const top=y+rim*(.37-.40*a.water);
    ctx.fillStyle="#7aa4a7";ctx.fillRect(x-rim,top,rim*2,rim);
    stroke(ctx,[[x-rim*.5,top+1],[x-rim*.11,top-1],[x+rim*.45,top]],"#d0e8db",Math.max(1.3,rim*.028));
  }
  ctx.restore();
  for(const side of [-1,1])stroke(ctx,[[x+side*rim*.48,y],[x+side*rim*.58,y-rim*.16]],"#66734d",1.7);
  if(a.water>.01) {
    const level=a.water;
    stroke(ctx,[[x-rim*1.18,y-rim*.08],[x-rim*.77,y-rim*.045],[x-rim*.49,y],[x-rim*.40,y+rim*(.33-.35*level)]],"#a9d5cf",Math.max(1.5,level*rim*.055));
    const drift=(clock*1.5)%1;
    oval(ctx,x-rim*(1.12-.75*drift),y+rim*.021,rim*.059,rim*.023,"#e0ece0");
  }
  if(!["sheltered","flooding","carried","spent"].includes(a.state)) {
    const dx=(a.position-a.home)*scale, reveal=a.emergence || 0;
    const sink=a.species==="hare"?(1-reveal)*(.77-.28*(a.ears||0)):(1-reveal)*.45;
    ctx.beginPath();ctx.rect(x-size*1.2,y-2*size,size*3.5,size*2+1);ctx.clip();
    drawCritter(ctx,x+dx,y+size*sink,size,a,a.state!=="alive");
  }
  ctx.restore();
}

function drawBurrowInset(scene,game,box) {
  const {ctx}=scene, a=game.meadow.animals[0];
  ctx.save();ctx.globalAlpha=box.alpha;ctx.translate(box.x,box.y);
  ctx.fillStyle="#e9ead5";ctx.strokeStyle="#556e60";ctx.lineWidth=2;
  ctx.beginPath();ctx.roundRect(0,0,box.width,box.height,7);ctx.fill();ctx.stroke();ctx.clip();
  const ground=box.height*.67;
  ctx.fillStyle="#a2ab7f";ctx.fillRect(0,ground,box.width,box.height-ground);
  stroke(ctx,[[0,ground],[box.width,ground]],"#617d58",2);
  ctx.fillStyle="#354c40";ctx.font='600 11px "Microsoft YaHei", sans-serif';ctx.textAlign="left";
  ctx.fillText("Burrow behind you",8,15);
  paintBurrow(ctx,a,box.width*.40,ground,box.scale,game.environmentTime);
  ctx.restore();
}

function drawCrests(scene, game, lap) {
  const { ctx, scale, width } = scene, y = scene.toY(SEA_LEVEL);
  for (const crest of game.waves.active) {
    const x = scene.toX(lap * TRACK_LENGTH + crest.x), half = crest.wave.width * scale;
    if (x + half < 0 || x - half > width) continue;
    const points = [];
    for (let i = 0; i <= 20; i++) {
      const u = i / 10 - 1;
      points.push([x + u * half, y - crest.wave.size * scale * smoothProgress(1 - Math.abs(u))]);
    }
    polygon(ctx, [...points, [x + half, y + 2], [x - half, y + 2]], crest.direction > 0 ? "#639f9c" : "#568897");
    stroke(ctx, points, "#e3f0df", Math.max(2, scale * .055));
    const tip = x + crest.direction * 10, top = y - crest.wave.size * scale - 9;
    const shaft = [[x - crest.direction * 9, top], [tip, top]];
    const barb = [[tip - crest.direction * 6, top - 4], [tip, top], [tip - crest.direction * 6, top + 4]];
    stroke(ctx, shaft, "#e2eee0", 4);
    stroke(ctx, barb, "#e2eee0", 4);
    stroke(ctx, shaft, "#345951", 1.8);
    stroke(ctx, barb, "#345951", 1.8);
  }
}

function drawTownPaving(scene, left, game) {
  const { ctx, scale, width, height } = scene;
  const right = left + COURSE.road - COURSE.yard;
  const wh = scene.toY(PIER_LEVEL);
  ctx.save();
  const from = Math.max(left, scene.left - .1), to = Math.min(right, scene.left + width / scale + .15);
  if (to > from) {
    const edge = [];
    for (let d = from; d < to; d += .28)edge.push([scene.toX(d), scene.toY(landElevation(d))]);
    edge.push([scene.toX(to), scene.toY(landElevation(to))]);
    const paving = ctx.createLinearGradient(0, wh - 2 * scale, 0, Math.max(wh + 1, height));
    paving.addColorStop(0, tint([178, 166, 139], [125, 151, 146], game.wetness));
    paving.addColorStop(1, tint([146, 139, 119], [102, 125, 126], game.wetness));
    polygon(ctx, [...edge, [edge.at(-1)[0], height], [edge[0][0], height]], paving);
    stroke(ctx, edge, "#666e60", Math.max(2, scale * .055));
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(edge[0][0],edge[0][1]);
    for(const [x,y] of edge.slice(1))ctx.lineTo(x,y);
    ctx.lineTo(scene.toX(to),height);ctx.lineTo(scene.toX(from),height);ctx.closePath();ctx.clip();
    for(let row=0;row<7;row++){
      const offset=row%2*.44;
      for(let i=Math.floor((from-offset)/.88);i<=(to-offset)/.88;i++){
        const d=offset+i*.88+noise(i+row*29)*.10;
        const x=scene.toX(d), nx=scene.toX(d+.85);
        const depth=scale*(.22+row*.39);
        const y=scene.toY(landElevation(d))+depth, ny=scene.toY(landElevation(d+.85))+depth;
        stroke(ctx,[[x,y-scale*.18],[x+1,y],[nx,ny]],row<2?"#706d5c70":"#79756446",1.1);
        if(row===0 && game.wetness>.12 && i%3!==0) {
          stroke(ctx,[[x+3,y-4],[x+(nx-x)*.57,(y+ny)*.5-4]],"#c7d7c999",1.5);
        }
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawCache(scene, x, y, box, now) {
  const { ctx, scale } = scene;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (box.brokenAt === null) {
    const h = box.height;
    ctx.fillStyle = "#997a51";
    ctx.fillRect(-.53, -h, 1.06, h);
    ctx.strokeStyle = "#654f3e";
    ctx.lineWidth = .052;
    ctx.strokeRect(-.53, -h, 1.06, h);
    stroke(ctx, [[-.47, -h + .07], [.46, -.065]], "#d2b887", .072);
    stroke(ctx, [[.46, -h + .07], [-.47, -.065]], "#d2b887", .072);
    stroke(ctx, [[-.49, -h * .45], [.49, -h * .45]], "#766142", .032);
    if (box.kind==="suspended" && !(box.dropProgress>=1)) {
      for(const side of [-.34,.34]) stroke(ctx,[[side,-h],[side,.005]],"#dcc389",.05);
    }
  } else {
    stroke(ctx, [[-.57, -.04], [-.12, -.12], [.24, -.06]], "#7f674b", .075);
    stroke(ctx, [[.21, -.02], [.50, -.13]], "#ab9065", .07);
    if (box.loot && !box.taken) {
      const lift = box.lootZ-landElevation(box.position)+.48 + .08 * Math.sin(now * 4 + box.position);
      oval(ctx, .38, -lift, .24, .24, "#edf0d7");
      if (box.loot === "shield") polygon(ctx, [[.38, -lift - .17], [.52, -lift - .10], [.49, -lift + .08], [.38, -lift + .18], [.26, -lift + .07], [.24, -lift - .10]], "#548e9b");
      else polygon(ctx, [[.38, -lift - .18], [.25, -lift + .02], [.36, -lift + .02], [.32, -lift + .18], [.52, -lift - .06], [.40, -lift - .06]], "#77994d");
    }
  }
  ctx.restore();
}

function drawMerchant(ctx, x, y, scale, down, hasGun) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (down) ctx.rotate(-1.07);
  stroke(ctx, [[-.13, -.66], [-.18, -.04]], "#4c5049", .14);
  stroke(ctx, [[.1, -.65], [.20, -.045]], "#4c5049", .14);
  polygon(ctx, [[-.22, -.62], [-.18, -1.28], [.18, -1.30], [.27, -.59]], "#aa895c");
  drawFace(ctx, .04, -1.48, "#ad8063", .25);
  stroke(ctx, [[-.20, -1.61], [.27, -1.61]], "#514f44", .086);
  if (hasGun && !down) drawEmitter(ctx, .25, -.89, 1);
  ctx.restore();
  if (hasGun && down) {
    ctx.save();
    ctx.translate(x + .35 * scale, y - .26 * scale);
    ctx.scale(scale * 1.45, scale * 1.45);
    drawEmitter(ctx, 0, 0, 1);
    ctx.restore();
  }
}

function drawPortObjects(scene, game) {
  const { ctx, scale, width } = scene, centre = scene.left + width / (2 * scale);
  for (const box of game.port.crates) {
    if (!box.visible) continue;
    const x = scene.toX(nearestOnTrack(box.position, centre));
    if (x > -scale && x < width + scale) {
      const y=scene.toY(box.brokenAt===null ? box.base : landElevation(box.position));
      if (box.kind==="cache" && game.weatherPhase==="wind" && box.brokenAt===null) {
        for(let i=0;i<3;i++){
          const tail=.82+((game.environmentTime*1.8+i*.31)%1)*.52;
          stroke(ctx,[[x-scale*tail,y-scale*(.12+i*.11)],[x-scale*(tail-.3),y-scale*(.14+i*.11)]],"#f4e9bfbb",1.5);
        }
      }
      drawCache(scene,x,y,box,game.elapsed);
      if (box.brokenAt===null && box.breakable===false) {
        stroke(ctx,[[x-scale*.47,y-scale*box.height*.52],[x+scale*.47,y-scale*box.height*.52]],"#555950",Math.max(2,scale*.085));
        if(game.elapsed-box.bouncedAt<.24)stroke(ctx,[[x-scale*.23,y-scale*.9],[x-scale*.34,y-scale*1.07]],"#fff1bd",3);
      }
    }
  }
  const m = game.port.merchant, x = scene.toX(nearestOnTrack(m.position, centre)), y = scene.toY(landElevation(m.position));
  if(game.course && x>-4*scale && x<width+2*scale) {
    const px=x+SHOP_POLE_OFFSET*scale, top=y-SHOP_FLAG_TOP*scale, flagW=shopFlagWidth(scale,game.course.flagPixels)*scale;
    stroke(ctx,[[x-1.1*scale,y],[x-1.1*scale,y-2.25*scale],[x+.62*scale,y-2.25*scale]],"#6d5947",Math.max(2,.07*scale));
    polygon(ctx,[[x-1.35*scale,y-2.36*scale],[x+.60*scale,y-2.36*scale],[x+.94*scale,y-2.09*scale],[x-1.48*scale,y-2.09*scale]],"#93846a");
    ctx.fillStyle="#947854";ctx.fillRect(x-1.08*scale,y-.75*scale,.79*scale,.75*scale);
    stroke(ctx,[[x-1.17*scale,y-.78*scale],[x-.24*scale,y-.78*scale]],"#614e3b",Math.max(2,.10*scale));
    stroke(ctx,[[px,y+1],[px,top]],"#455855",Math.max(2,scale*.085));
    oval(ctx,px,top-1,Math.max(2,scale*.08),Math.max(2,scale*.08),"#c6ad75");
    polygon(ctx,[[px,top+3],[px+flagW,top+4],[px+flagW-5,top+12],[px+flagW,top+20],[px,top+19]],"#685b42");
    ctx.save();ctx.textAlign="center";ctx.textBaseline="middle";ctx.font=TAG_FONT;ctx.fillStyle="#fff1c8";
    ctx.fillText(SHOP_FLAG_LABEL,px+(flagW-4)/2,top+11);ctx.restore();
  }
  if (x > -70 && x < width + 70) {
    const down = m.stunnedUntil > game.elapsed;
    drawMerchant(ctx, x, y, scale, down, m.hasGun);
    if(game.course && !down) {
      if(x>=0 && x<=width){
        const lines=["Over my dead body.","You can’t afford this gun."];
        ctx.save();ctx.font=TAG_FONT;
        const half=Math.max(...lines.map(line=>ctx.measureText(line).width))/2+6;
        ctx.restore();
        const left=x-1.48*scale-7-half;
        const right=x+(SHOP_POLE_OFFSET+shopFlagWidth(scale,game.course.flagPixels))*scale+7+half;
        const fitsLeft=left>=half+2, fitsRight=right+half<=width-2;
        const tx=fitsLeft?left:Math.min(width-half-2,right);
        const ty=fitsLeft||fitsRight?y-2.15*scale-29:y-SHOP_FLAG_TOP*scale-34;
        lines.forEach((line,i)=>worldTag(ctx,tx,ty+18*i,line,"#596151"));
      }
    } else {
      const text = down ? (m.hasGun ? "Stun gun · 2 shots" : "Stunned") : "Arms dealer";
      worldTag(ctx, x, y - scale * (down ? .88 : 1.94), text, down ? "#9b6342" : "#566458");
    }
  }
  if (!game.port.slingTaken && game.port.slingExposed !== false) {
    const sx = scene.toX(nearestOnTrack(game.port.slingPosition, centre));
    if (sx > -20 && sx < width + 20) {
      ctx.save();
      ctx.translate(sx, scene.toY(PIER_LEVEL) - scale * .36);
      ctx.scale(scale * 1.45, scale * 1.45);
      drawSling(ctx, 0, 0, 1);
      ctx.restore();
    }
  }
}

function worldTag(ctx, x, y, text, colour, viewportWidth) {
  ctx.save();
  ctx.font = TAG_FONT;
  const w = ctx.measureText(text).width + 12;
  if(viewportWidth)x=Math.max(w/2+2,Math.min(viewportWidth-w/2-2,x));
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 9, w, 18, 4);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.fillStyle = "#fff7dc";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawEmitter(ctx, x, y, side) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  polygon(ctx, [[-.11, -.07], [.25, -.07], [.28, .015], [.045, .045], [-.015, .16], [-.105, .13]], "#525d63");
  stroke(ctx, [[.07, -.045], [.24, -.045]], "#f3c879", .04);
  ctx.restore();
}

function drawSling(ctx, x, y, side) {
  stroke(ctx, [[x, y + .15], [x + side * .025, y - .02], [x + side * .13, y - .16]], "#795734", .065);
  stroke(ctx, [[x + side * .025, y - .02], [x - side * .08, y - .17]], "#795734", .065);
  stroke(ctx, [[x - side * .08, y - .17], [x + side * .13, y - .16]], "#bd875c", .025);
}

function drawGear(scene, game, r, player) {
  const { ctx, scale } = scene, x = scene.toX(r.distance), foot = scene.toY(supportElevation(r) + r.height);
  const h = visibleBodyHeight(r);
  if (r.shield || r.guardFlashUntil > game.elapsed) {
    ctx.save();
    ctx.strokeStyle = r.shield ? "#9cdddc" : "#f5dec1";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(x, foot - h * scale * .52, Math.max(9, scale * .51), Math.max(9, scale * h * .58), 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  const gunAim = game.port.attacks.gun.aim, slingAim = game.port.attacks.sling.aim;
  const aim = gunAim || slingAim;
  const side = !player && aim ? Math.sign(aim.x)||1 : 1;
  const handX = x + scale * side * .36, handY = foot - scale * Math.min(1.2, h * .67);
  if (player && game.heldItem === "animal" && r.animals.length) {
    drawCritter(ctx, handX + scale * .08, handY + scale * .08, scale * .62, r.animals.at(-1), true);
  } else if ((player ? game.heldItem === "gun" : r.gunAmmo > 0) || (!player && r.hasSling)) {
    ctx.save();
    ctx.translate(handX, handY);
    ctx.scale(scale, scale);
    if (!player && aim) stroke(ctx, [[.25, .06], [.12, -.08], [0, 0]], "#b98d6d", .09);
    if (player || gunAim || (!slingAim && r.gunAmmo > 0)) drawEmitter(ctx, 0, 0, side);
    else drawSling(ctx, 0, 0, side);
    ctx.restore();
  }
  if (!player && game.elapsed - r.foundSlingAt < 1.4) worldTag(ctx, x, foot - h * scale - 40, "Slingshot found", "#665744");
}

function drawPortShots(scene, game) {
  const { ctx } = scene;
  for (const kind of ["sling", "gun"]) {
    const path = game.port.warningPath(game, kind);
    if (path.length < 2) continue;
    ctx.save();
    ctx.setLineDash([7, 4]);
    ctx.globalAlpha = .86;
    stroke(ctx, path.map(([x, z]) => [scene.toX(x), scene.toY(z)]), "#bd3c35", 2.1);
    ctx.restore();
    const head = scene.toY(supportElevation(game.target) + game.target.height + visibleBodyHeight(game.target));
    worldTag(ctx, scene.toX(game.target.distance), Math.max(12, head - 41),
      kind === "gun" ? "Stun shot!" : "Slingshot!", "#a33f35",scene.width);
  }
  for (const shot of game.port.shots) {
    const x = scene.toX(shot.x), y = scene.toY(shot.z), enemy = shot.owner === game.target;
    stroke(ctx, [[scene.toX(shot.previousX), scene.toY(shot.previousZ)], [x, y]], enemy ? "#d56957" : "#ecc46e", 4.5);
    oval(ctx, x, y, shot.kind === "gun" ? 3.6 : 3.1, 3, enemy ? "#8c463c" : "#a47836");
  }
}
