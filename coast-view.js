"use strict";

function drawLandStrip(scene, start, end, grass, wet) {
  const { ctx, height, scale } = scene;
  const from = Math.max(start, scene.left - 0.15);
  const to = Math.min(end, scene.left + scene.width/scale + 0.15);
  if (from >= to) return;
  const edge = [];
  for (let d = from; d < to; d += 0.36) edge.push([scene.toX(d), scene.toY(landElevation(d))]);
  edge.push([scene.toX(to), scene.toY(landElevation(to))]);
  const soil = ctx.createLinearGradient(0, Math.min(...edge.map(p => p[1])), 0, height);
  soil.addColorStop(0, grass ? tint([175,185,126],[119,151,125],wet) : "#c7b997");
  soil.addColorStop(1, grass ? tint([155,158,106],[103,132,112],wet) : "#b7a98b");
  polygon(ctx, [...edge, [edge.at(-1)[0],height], [edge[0][0],height]], soil);
  stroke(ctx, edge, grass ? tint([97,128,74],[76,113,84],wet) : "#9f957a", grass ? Math.max(3,scale*.11) : 2);
  if (!grass) {
    // Fade bare soil into the meadow at the lap seam without placing props
    // on the unfinished return road.
    const seam = scene.toX(end);
    if (seam > -1 && seam < scene.width + 3*scale) {
      const y = scene.toY(0);
      const turf = ctx.createLinearGradient(0,y,0,height);
      turf.addColorStop(0,tint([175,185,126],[119,151,125],wet));
      turf.addColorStop(1,tint([155,158,106],[103,132,112],wet));
      ctx.save();
      ctx.fillStyle = turf;
      for (let i = 0; i < 24; i++) {
        ctx.globalAlpha = (i+1)/24;
        ctx.fillRect(seam - 3*scale + i*scale/8, y+1, scale/8+.1, height-y);
      }
      ctx.restore();
    }
    return;
  }
  for (let i = Math.floor(from*1.8); i < to*1.8; i++) {
    const d = (i + noise(i+29)*0.68)/1.8;
    if (d < from || d > to) continue;
    const x = scene.toX(d), y = scene.toY(landElevation(d));
    const blade = scale * (0.07 + noise(i+82)*0.1);
    stroke(ctx, [[x-blade*.65,y-blade],[x,y],[x+blade*.56,y-blade*1.2]], "#718a5a", 1.15);
    if (i % 2 === 0) {
      const inset = 9 + noise(i+37)*Math.max(10,height-y-14);
      stroke(ctx, [[x,y+inset],[x+blade*1.7,y+inset+1]], "#73835f64", 1.3);
    }
  }
}

function drawCoastalHorizon(scene, game) {
  const d = trackPosition(game.player.distance);
  const coast = smoothProgress((d-COURSE.slope)/14) * (1-smoothProgress((d-COURSE.farPier)/12));
  if (coast <= 0) return;
  const {ctx, width:w, height:h, ground} = scene;
  const y = ground * .71;
  ctx.save();
  ctx.globalAlpha = coast;
  const water = ctx.createLinearGradient(0,y,0,h);
  water.addColorStop(0,tint([161,195,188],[137,167,171],game.cloudCover));
  water.addColorStop(1,tint([100,157,154],[94,133,140],game.cloudCover));
  ctx.fillStyle = water;
  ctx.fillRect(0,y,w,h-y);
  stroke(ctx, [[0,y],[w,y]], "#d1dcd0", 1);
  const offset = Math.sin(d/TRACK_LENGTH*TAU)*w*.06;
  polygon(ctx, [[w*.62+offset,y],[w*.68+offset,y-h*.025],[w*.73+offset,y-h*.018],
    [w*.76+offset,y-h*.035],[w*.84+offset,y]], "#91aba1");
  for (let i=0;i<24;i++) {
    const x = (noise(i+112)*w - game.player.distance*(0.6+i%3) + w*3) % w;
    const lineY = y+4+noise(i+70)*(ground-y)*.88;
    stroke(ctx, [[x,lineY],[x+5+noise(i+4)*24,lineY]], "#e1e7d77a", 1);
  }
  ctx.restore();
}

function drawWater(scene, start, end, game) {
  const {ctx, height, width, scale} = scene;
  const left = Math.max(-2,scene.toX(start)), right = Math.min(width+2,scene.toX(end));
  if (right <= left) return;
  const y = scene.toY(SEA_LEVEL);
  const deep = ctx.createLinearGradient(0,y,0,Math.max(height,y+20));
  deep.addColorStop(0,tint([95,159,158],[77,127,139],game.cloudCover));
  deep.addColorStop(.45,tint([73,139,144],[66,112,129],game.cloudCover));
  deep.addColorStop(1,"#466f7c");
  const edge = [];
  for (let x=left;x<right;x+=8) {
    const wave = (scene.left+x/scale)*2.3-game.environmentTime*2.6;
    edge.push([x,game.course&&game.weatherPhase==="storm"?y:y+Math.sin(wave)*1.5+Math.sin(wave*.6)*.6]);
  }
  edge.push([right,y]);
  polygon(ctx,[...edge,[right,height],[left,height]],deep);
  stroke(ctx,edge,"#d5e6d6",1.8);
  ctx.save();
  ctx.beginPath();ctx.rect(left,y+2,right-left,height-y);ctx.clip();
  const from = Math.floor(scene.left);
  for (let i=from-2;i<scene.left+width/scale+2;i++) {
    const id=Math.floor(trackPosition(i));
    const x=scene.toX(i+.2*Math.sin(game.environmentTime*1.5+id));
    const rippleY=y+5+noise(id+67)*Math.max(5,height-y-9);
    stroke(ctx,[[x,rippleY],[x+scale*.2,rippleY-1],[x+scale*.40,rippleY]],"#bbdcd490",1.2);
  }
  const shockAge=game.elapsed-game.harbour.waterStrikeAt;
  if (shockAge >= 0 && shockAge < 0.55) {
    ctx.globalAlpha=1-shockAge/.55;
    for (let i=0;i<3;i++) {
      const points=[];
      for(let x=left-6;x<=right+12;x+=12) points.push([x,y+6+i*8+noise(x+i)*6]);
      stroke(ctx,points,"#ffdf82",2);
    }
  }
  ctx.restore();
}

function drawPier(scene, start, end) {
  const {ctx,scale,width} = scene;
  if (scene.toX(end)<-8 || scene.toX(start)>width+8) return;
  const y=scene.toY(PIER_LEVEL), x0=scene.toX(start), x1=scene.toX(end);
  for(let d=start+.30; d<end; d+=1.83) {
    const x=scene.toX(d);
    polygon(ctx,[[x-scale*.085,y],[x+scale*.12,y],[x+scale*.06,y+scale*1.22],[x-scale*.10,y+scale*1.16]],"#635c48");
    stroke(ctx,[[x,y+scale*.12],[x+scale*.71,y+scale*.53]],"#786e53",Math.max(2,scale*.065));
  }
  ctx.fillStyle="#8b7151";ctx.fillRect(x0,y,x1-x0,Math.max(4,scale*.19));
  stroke(ctx,[[x0,y],[x1,y]],"#d5b884",Math.max(2,scale*.08));
  for(let d=start+.14;d<end;d+=.48) {
    const x=scene.toX(d);
    stroke(ctx,[[x,y-1],[x+scale*.05,y+scale*.12]],"#695c49",1.3);
  }
}

function drawRoadSign(scene, d, key, caption) {
  const {ctx,scale,width}=scene, x=scene.toX(d);
  if(x<-75||x>width+75) return;
  const base=scene.toY(landElevation(d));
  const y=base-Math.max(65,scale*2.54);
  ctx.save();
  const keyFont="700 13px Arial, sans-serif", captionFont="11px Arial, sans-serif";
  ctx.font=keyFont;
  const keyWidth=ctx.measureText(key).width;
  ctx.font=captionFont;
  const w=Math.max(64,Math.ceil(Math.max(ctx.measureText(caption).width,keyWidth))+18);
  stroke(ctx,[[x,base-2],[x,y+10]],"#847e60",Math.max(2.4,scale*.065));
  ctx.beginPath();ctx.roundRect(x-w/2,y-22,w,caption?39:26,4);ctx.fillStyle="#f0ead1";ctx.fill();
  ctx.strokeStyle="#69775e";ctx.lineWidth=1.1;ctx.stroke();
  ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle="#334c40";
  ctx.font=keyFont;ctx.fillText(key,x,y-10);
  if(caption){ctx.font=captionFont;ctx.fillText(caption,x,y+6);}
  ctx.restore();
}

function drawRunoff(scene,game,origin) {
  const {ctx,scale,width}=scene,c=game.course;
  const from=Math.max(132,scene.left-origin-1),to=Math.min(162,scene.left+width/scale-origin+1);
  if(from>=to)return;
  const line=[];
  for(let x=from;x<to+.3;x+=.3)line.push([scene.toX(origin+x),scene.toY(landElevation(x))+scale*.25]);
  if(line.length<2)return;
  stroke(ctx,line,"#776e51",Math.max(2,scale*.115));
  if(c.ditchFill>.01)stroke(ctx,line,"#81a6a1",Math.max(1,c.ditchFill*scale*.082));
  for(let d=Math.max(from,CHANNEL.start);d<Math.min(to,CHANNEL.end);d+=.30) {
    const depth=c.poolDepth(d);if(depth<=.015)continue;
    const next=Math.min(d+.31,CHANNEL.end),x=scene.toX(origin+d),end=scene.toX(origin+next);
    const y=scene.toY(landElevation(d)),y2=scene.toY(landElevation(next));
    polygon(ctx,[[x,y-1],[end,y2-1],[end,y2+scale*(.08+.22*depth)],[x,y+scale*(.08+.22*depth)]],tint([155,174,149],[85,139,150],depth));
    if(Math.floor(d*3)%4===0)stroke(ctx,[[x,y+2],[end,y2+2]],"#d6e6d2",1.4);
  }
}

function drawCourse(scene, game) {
  drawCoastalHorizon(scene,game);
  for(let lap=scene.firstLap;lap<=scene.lastLap;lap++) {
    const start = lap*TRACK_LENGTH;
    drawTownHorizon(scene,start+COURSE.yard);
    drawWater(scene,start+COURSE.nearPier,start+COURSE.yard,game);
    if(!game.course || game.weatherPhase==="wind")drawCrests(scene,game,lap);
    drawLandStrip(scene,start,start+COURSE.nearPier,true,game.wetness);
    const meadowEdge=start+TRACK_LENGTH-(game.course?16:0);
    drawLandStrip(scene,start+COURSE.road,meadowEdge,false,game.wetness);
    if(game.course)drawLandStrip(scene,meadowEdge,start+TRACK_LENGTH,true,game.wetness);
    drawPier(scene,start+COURSE.nearPier,start+COURSE.sea);
    drawPier(scene,start+COURSE.farPier,start+COURSE.yard);
    drawOldPort(scene,start,game);
    if(game.course)drawRunoff(scene,game,start);
    const fill=game.wetness;
    for(const p of (game.course ? [] : PUDDLES)) {
      if(fill<=0.01) break;
      const x=scene.toX(start+p.centre), y=scene.toY(0)+scene.scale*.075;
      const half=puddleHalfWidth(p,fill)*scene.scale, depth=scene.scale*(.02+fill*(game.course ? .19 : .08));
      if(x+half<0||x-half>scene.width) continue;
      oval(scene.ctx,x,y,half,depth,"#82a4a2");
      oval(scene.ctx,x-half*.14,y-depth*.18,half*.64,depth*.27,"#dbe7d4aa");
    }
    if(game.course) {
      drawRoadSign(scene,start+17,"Space to jump","Hold Shift to rewind");
      drawRoadSign(scene,start+39,"Click or tap to throw","");
      if(game.course.pebblesExposed && !game.course.pebblesTaken) {
        const at=start+game.course.pebbleBank,x=scene.toX(at),y=scene.toY(landElevation(at));
        for(const n of [-1,1]) {
          oval(scene.ctx,x+n*scene.scale*.18,y-3,Math.max(3,scene.scale*.12),Math.max(2,scene.scale*.075),"#5a5e57");
          stroke(scene.ctx,[[x+n*scene.scale*.18-2,y-5],[x+n*scene.scale*.18+1,y-5]],"#dde1cf",1.2);
        }
      }
    } else {
      drawRoadSign(scene,start+8,"Hold Shift","Rewind the weather");
      drawRoadSign(scene,start+22,"Pick up critters","Throw without a cooldown");
      drawRoadSign(scene,start+43,"Click to throw","Aim for fruit or the thief");
    }
    if(!game.course)drawRoadSign(scene,start+COURSE.sea-2,"Jump aboard","Jump on a wave to surf");
    townWaymark(scene,start+COURSE.yard);
  }
}

const BOAT_COLOURS = ["#a45e46","#447e78","#52728b"];

function drawTravelPose(ctx, runner, age, jersey, limb, skin, player, throwing) {
  const swim = isSwimming(runner);
  const pilot = runner.boat && runner.height < 0.06;
  const slide = terrainAt(runner.distance) === "slope" && runner.height < 0.06;
  if (!swim && !pilot && !slide) return false;
  const phase = runner.distance * 2.6;
  if (swim) {
    const reach = Math.sin(phase);
    oval(ctx, -.18, -.025, .37, .105, jersey);
    stroke(ctx, [[-.28,-.05],[-.19+reach*.19,-.17-Math.max(0,reach)*.22],[.11+reach*.34,-.04]], skin, .09);
    drawFace(ctx, .18, -.23+.035*Math.sin(phase), skin, age);
    if (player) polygon(ctx, [[.07,-.15],[-.14,-.10],[-.43,-.16],[-.27,-.04],[.08,-.08]], "#dfa15f");
    stroke(ctx, [[-.66,.04],[-.42,.08],[-.13,.04]], "#d6eae2", .045);
    stroke(ctx, [[.10,.06],[.37,.08],[.54,.025]], "#c0dfd8", .04);
    return true;
  }
  const headX = (slide ? -.14 : .02) + .11*age;
  const headY = -1.04 + .09*age;
  if (pilot) {
    const swing = Math.sin(phase*.56);
    const handle = [.24+swing*.13,-.65];
    const blade = [.63-swing*.40,.45+swing*.08];
    stroke(ctx,[handle,blade],"#6b5843",.055);
    stroke(ctx,[[blade[0]-.06,blade[1]-.12],blade],"#aa8962",.115);
  }
  stroke(ctx, [[-.09,-.32],[.30,slide ? -.16 : -.42],[slide ? .68 : .36,-.055]], limb, .145);
  stroke(ctx, [[-.13,-.31],[.16,-.22],[slide ? .43 : .17,-.04]], "#59665b", .12);
  polygon(ctx, [[-.20,-.29],[headX-.14,-.84],[headX+.12,-.90],[.12,-.34]],jersey);
  stroke(ctx, [[headX+.04,-.81],[.24,-.61],[throwing ? .59 : .39,throwing ? -.85 : -.66]],skin,.09);
  if (player) polygon(ctx, [[headX+.04,-.88],[headX-.21,-.80],[headX-.58,-.91],[headX-.30,-.73],[headX+.05,-.78]], "#e29a54");
  drawFace(ctx,headX+.09,headY,skin,age);
  if (slide) {
    stroke(ctx, [[-.67,-.03],[-.31,-.03]], "#e4e1bf", .045);
    stroke(ctx, [[-.83,-.12],[-.48,-.09]], "#e4e1bf", .035);
  }
  return true;
}

function drawBoats(scene,game) {
  const {ctx,scale,width}=scene;
  for(let lap=scene.firstLap;lap<=scene.lastLap;lap++) {
    for(const boat of game.harbour.boats) {
      const sinking=boat.sunkAt===null?0:game.elapsed-boat.sunkAt;
      if(!boat.hp && sinking>1.1) continue;
      const x=scene.toX(lap*TRACK_LENGTH+boat.position);
      if(x < -2*scale || x>width+2*scale) continue;
      const bob=Math.sin(game.environmentTime*2.55+boat.id)*scale*.025;
      const waterY=scene.toY(SEA_LEVEL+boat.swell), y=waterY+bob;
      if(boat.grounded)stroke(ctx,[[x-scale*.9,y-scale*.25],[x-scale*1.52,y-scale*.45],[x-scale*1.55,y-scale*.62]],"#8e794f",2);
      ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
      if(!boat.hp) {ctx.globalAlpha=Math.max(0,1-sinking/1.1);ctx.translate(0,sinking*.75);ctx.rotate(sinking*.55);}
      if(boat.driver && boat.speed>0.2 && !(game.course&&game.weatherPhase==="storm")) {
        stroke(ctx,[[-1.20,.03],[-1.72,.09],[-2.18,.05]],"#d6ece0",.065);
        stroke(ctx,[[-1.32,.16],[-1.87,.20]],"#c2e0d9",.045);
      }
      polygon(ctx,[[-1.43,-.44],[-.90,-.32],[.77,-.32],[1.43,-.51],[1.02,.03],[.64,.17],[-.76,.16],[-1.12,.03]],"#514f44");
      polygon(ctx,[[-1.32,-.38],[-.88,-.26],[.81,-.26],[1.33,-.45],[1.06,-.12],[.79,-.035],[-.97,-.05]],BOAT_COLOURS[boat.id-1]);
      stroke(ctx,[[-1.43,-.44],[-.89,-.32],[.77,-.32],[1.43,-.51]],"#e5c99a",.075);
      stroke(ctx,[[-.38,-.415],[.38,-.415]],"#9d815b",.085);
      stroke(ctx,[[-.84,-.34],[-.63,-.58],[-.42,-.59]],"#5d5949",.055);
      if(boat.burningAt!==null) drawTreeFire(ctx,-.60,-.32,.52,game.elapsed,boat.id*3);
      ctx.restore();
      if(!boat.hp) continue;
      const screenDeck=scene.toY(DECK_LEVEL+boat.swell);
      const bx=x+scale*.52, by=screenDeck-Math.max(10,scale*.21);
      ctx.save();
      ctx.fillStyle="#263e39";ctx.beginPath();ctx.roundRect(bx-9,by-4,18,8,3);ctx.fill();
      for(let pip=0;pip<HULL_HP;pip++){
        ctx.fillStyle=pip<boat.hp?(boat.burningAt===null?"#d6dfaf":"#e6a15e"):"#65756b";
        ctx.fillRect(bx-6+pip*7,by-1.7,5,3.4);
      }
      if(game.elapsed-boat.hitAt<.20) {
        ctx.strokeStyle="#fff0aa";ctx.lineWidth=2;ctx.beginPath();
        ctx.ellipse(x,y-scale*.13,scale*.70,scale*.27,0,0,TAU);ctx.stroke();
      }
      ctx.restore();
    }
  }
}
