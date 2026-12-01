/* The bench uses the chase's weather, fruit reward and merchant timing. World
   coordinates are the coordinates in the fixed-camera illustrations (400 × 216). */
const WeatherWorkshop = (() => {
  "use strict";
  const W = 400, H = 216, FLOOR = 171, END = 48, BOLT = RAIN_START + HEAVY_RAIN_AGE + 3;
  const WIND = RAIN_START + WIND_START_AGE, STORM = RAIN_START + HEAVY_RAIN_AGE;
  const phaseNames = {clear:"晴", rain:"中雨", wind:"大风", storm:"雷暴", after:"雨后"};
  const sceneNames = {orchard:"果园", sea:"海面", port:"旧港"};
  const itemNames = {stone:"石子", hare:"小兔", hedgehog:"刺猬", gun:"眩晕枪"};
  const stops = {clear:2, rain:9.5, wind:16, storm:STORM + .7, after:44};
  const limit = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const range = (v, a, b) => limit((v - a) / (b - a), 0, 1);
  const phase = t => weatherPhaseAt(t - RAIN_START);
  const wet = t => weatherWetnessAt(t - RAIN_START);
  const gust = t => smoothProgress((t - WIND) / 1.1) * (1 - smoothProgress((t - STORM + 1.2) / 1.2));
  const windTravel = t => limit(t - WIND, 0, STORM - WIND);
  function create() {
    return { scene:"port", time:stops.wind, elapsed:0, travel:0, air:0, reverse:false,
      armed:true, lastBolt:-Infinity, stunnedUntil:-Infinity, gunTaken:false, rounds:0, boostUntil:0,
      animal:null, animals:{hare:"wild",hedgehog:"wild"}, equipped:"stone", shot:null, lastShot:-Infinity,
      fruit:{taken:false, hit:null}, cargo:{hits:0,free:false,drift:0,docked:false},
      hatchOpen:false, cacheBroken:false, loftBroken:false, changes:[],
      last:{}, discoveries:new Map() };
  }
  function note(g, place, key, words) {
    if (g.scene === place) {
      g.last[place] = {key, words, at:g.elapsed};
      if (!g.discoveries.has(key)) g.discoveries.set(key, {place,words});
    }
  }
  function actorX(g) { return ((64 + g.travel) % 440) - 24; }
  function height(g) { return g.air > 0 ? Math.sin(Math.PI * g.air / .88) * 37 : 0; }
  function frame(g) {
    const t = g.time;
    return {phase:phase(t), wet:wet(t), wind:gust(t),
      warning:g.armed && t >= BOLT - LIGHTNING_WARNING && t < BOLT,
      flash: g.elapsed - g.lastBolt < .55,
      stunned:g.elapsed < g.stunnedUntil};
  }
  function fruitPose(g) {
    const t = g.time, hit = g.fruit.hit, fall = hit ? range(t - hit.time,0,.85) : range(t,WIND + .35,WIND + 1.45);
    const ripe = t >= 8.8 || Boolean(hit);
    const sx = hit ? hit.x : 174 + 12 * gust(t);
    const sy = hit ? hit.y : 90 - 9 * range(t,5,11);
    const land = hit ? hit.x + 14 + 31 * gust(t) : 226;
    return {x:sx + (land - sx) * fall, y:sy + (FLOOR - 5 - sy) * fall * fall, ripe, ground:fall >= .999};
  }
  function animals(g) {
    const cover = smoothProgress((g.time-STORM)/1.2) * (1-smoothProgress((g.time-40)/2));
    return [{id:"hare",home:83,den:43,seed:1}, {id:"hedgehog",home:268,den:309,seed:3}].map(a => {
      const roaming = a.home + Math.sin(g.time*.53+a.seed)*10;
      return {id:a.id,x:roaming+(a.den-roaming)*cover,hidden:cover>.93,cover};
    });
  }
  function wave(g, x) {
    const size = 1.9 + 4.7*gust(g.time) + 3.8*(phase(g.time)==="storm" ? 1 : 0);
    return Math.sin(x/18 - g.time*2.1)*size + Math.sin(x/10 - g.time*1.35)*size*.34;
  }
  function floatX(g) { return 139 + gust(g.time)*19 + g.cargo.drift*246; }
  function floatY(g) { return 151 + wave(g,floatX(g)); }
  function hoist(g) {
    const w = gust(g.time), angle = .035*Math.sin(g.time*1.2) + w*(.61+.14*Math.sin(g.time*2.3));
    return {x:120+64*Math.sin(angle),y:38+64*Math.cos(angle)};
  }
  function cacheVisible(g) { return g.hatchOpen || g.cargo.docked || gust(g.time) > .52; }
  function available(g) { return ["stone", ...(g.animal ? [g.animal] : []), ...(g.rounds ? ["gun"] : [])]; }
  function equip(g, item) { if (available(g).includes(item)) g.equipped=item; }
  function remember(g, id, previous = null) { g.changes.push({id, time:g.time, previous}); }
  function changeAge(g, id) {
    const entry = g.changes.findLast(e => e.id === id);
    return entry ? Math.max(0, g.time - entry.time) : Infinity;
  }
  function rewindChanges(g) {
    while (g.changes.length && g.changes.at(-1).time > g.time + 1e-8) {
      const e = g.changes.pop();
      if (e.id === "fruit" && !g.fruit.taken) g.fruit.hit=null;
      if (e.id === "pin" && !g.cargo.docked) {
        g.cargo.hits=e.previous; g.cargo.free=false; g.cargo.drift=0;
        note(g,"sea","rewind-pin","木销退回受力之前，浮箱又系在桥边。");
      }
      if (e.id === "hatch") g.hatchOpen=false;
      if (e.id === "cache") {
        g.cacheBroken=false;note(g,"port","rewind-cache","散开的箱板重新合成了木箱。");
      }
      if (e.id === "loft") {
        g.loftBroken=false;note(g,"port","rewind-loft","吊箱回到了绳上，可以换一种天气再试。");
      }
    }
  }
  function targets(g) {
    if (g.scene === "orchard") {
      const f = fruitPose(g);
      return g.fruit.taken ? [] : [{id:"fruit",name:"果枝",x:f.x,y:f.y,r:16}];
    }
    if (g.scene === "sea") {
      return g.cargo.free ? [] : [{id:"pin",name:"木销",x:107,y:142,r:15}, {id:"pin",name:"系绳的浮箱",x:floatX(g),y:floatY(g)-17,r:18}];
    }
    const h = hoist(g);
    const items = [];
    if (!g.loftBroken) items.push({id:"loft",name:"吊箱",x:h.x,y:h.y+11,r:21});
    if (!g.cacheBroken && cacheVisible(g)) items.push({id:"cache",name:"矮舱木箱",x:207,y:151,r:17});
    items.push({id:"hatch",name:"矮舱口",x:180,y:155,r:14}, {id:"merchant",name:"武器商",x:291,y:147,r:19});
    return items;
  }
  function shoot(g, x, y, slop=1) {
    if (g.elapsed - g.lastShot < .52 || g.shot) return false;
    const kind = g.equipped;
    g.lastShot = g.elapsed;
    const target = targets(g).map(v=>({v,dist:Math.hypot(x-v.x,y-v.y)/v.r})).filter(v=>v.dist<=slop).sort((a,b)=>a.dist-b.dist)[0]?.v;
    if (kind === "gun") g.rounds--;
    if (kind === "hare" || kind === "hedgehog") { g.animals[kind]="used"; g.animal=null; }
    if (!available(g).includes(g.equipped)) g.equipped = g.rounds ? "gun" : g.animal || "stone";
    g.shot = {kind,scene:g.scene,at:g.elapsed,span:kind==="gun"?.18:.43,
      from:actorX(g),fromY:FLOOR-height(g)-21,x:target?.x??x,y:target?.y??y,target:target?.id};
    return true;
  }
  function resolveShot(g, s) {
    const heavy = s.kind === "hedgehog" || s.kind === "gun";
    if (s.target === "fruit" && !g.fruit.taken) {
      const f=fruitPose(g);
      if (f.ripe && !f.ground && !g.fruit.hit) {
        remember(g,"fruit");
        g.fruit.hit={x:f.x,y:f.y,time:g.time};
        note(g,"orchard","fruit-hit","果子被打离了树枝。");
      } else if (!f.ripe) note(g,"orchard","fruit-green","树枝晃了晃，青果还很牢。");
    } else if (s.target === "pin" && !g.cargo.free) {
      if (s.kind === "hare") { note(g,"sea","hare-hop","小兔越过了木销。"); return; }
      remember(g,"pin",g.cargo.hits);
      g.cargo.hits += heavy ? 2 : 1;
      g.cargo.free = g.cargo.hits >= 2;
      note(g,"sea",g.cargo.free?"unmoored":"crack",g.cargo.free?"木销断了，浮箱解开了。":"木销上多了一道裂纹。");
    } else if (s.target === "hatch" && s.kind === "hare" && !g.hatchOpen && !g.cargo.docked) {
      remember(g,"hatch");g.hatchOpen=true; note(g,"port","rabbit-hatch","小兔钻进矮舱，从里面顶开了门。");
    } else if ((s.target === "hatch" || s.target === "cache") && cacheVisible(g) && !g.cacheBroken) {
      remember(g,"cache");g.cacheBroken=true;
      note(g,"port","cache-broken","薄木箱裂开，垮下的箱板铺在矮舱前。");
    } else if (s.target === "loft" && !g.loftBroken) {
      if (heavy || gust(g.time)>.52) {
        remember(g,"loft");g.loftBroken=true;
        note(g,"port","loft-fall","吊箱脱落，斜搭在街边成了跳台。");
      } else note(g,"port","rim","打中了吊箱外面的护框。");
    } else if (s.target === "merchant") note(g,"port","merchant-gesture","武器商低头护住了自己的装备。");
  }
  function jump(g) {
    if (g.air>0) return false;
    g.air=.88;
    const x=actorX(g);
    if (g.scene==="sea" && x>86 && x<321 && gust(g.time)>.5 && wave(g,x)<2) {
      g.boostUntil=Math.max(g.boostUntil,g.elapsed+1.45); note(g,"sea","surf","你借浪向前冲了一段。");
    }
    if (g.scene==="port" && (g.loftBroken || g.cacheBroken)) {
      const nearLoft=g.loftBroken&&changeAge(g,"loft")>=.55&&Math.abs(x-132)<27, nearCache=g.cacheBroken&&Math.abs(x-207)<24;
      if (nearLoft || nearCache) {
        g.boostUntil=Math.max(g.boostUntil,g.elapsed+1.45);
        note(g,"port","board","你借箱板起跳，抄过了街口。");
      }
    }
    return true;
  }
  function seek(g, t) {
    const before=g.time;
    g.time=limit(t,0,END); g.reverse=false;
    if(g.time < before){
      if(g.cargo.free&&!g.cargo.docked)g.cargo.drift=limit(g.cargo.drift+(windTravel(g.time)-windTravel(before))/2.8,0,1);
      rewindChanges(g);
    }
    if (g.time <= BOLT-LIGHTNING_WARNING) g.armed=true;
    else if (g.time >= BOLT) g.armed=false;
  }
  function step(g, dt, backward) {
    if (!(dt > 0)) return;
    const before=g.time;
    const wasStunned = g.elapsed < g.stunnedUntil;
    g.time=limit(before + (backward?-3:1)*dt,0,END);
    g.reverse=backward; g.elapsed+=dt;
    g.travel+=45*dt*(g.boostUntil>g.elapsed?FRUIT_BOOST_FACTOR:1);
    g.air=Math.max(0,g.air-dt);
    if (g.cargo.free && !g.cargo.docked) {
      g.cargo.drift=limit(g.cargo.drift+(windTravel(g.time)-windTravel(before))/2.8,0,1);
      if (g.cargo.drift>=1-1e-8) {
        g.cargo.docked=true;
        note(g,"sea","sent","浮箱被风送进旧港。");
        note(g,"port","arrival","海上来的浮箱撞开了旧港的矮舱门。");
      }
    }
    if (backward) rewindChanges(g);
    if (g.time <= BOLT-LIGHTNING_WARNING) g.armed=true;
    if (g.armed && before < BOLT && g.time >= BOLT && !backward) {
      g.armed=false; g.lastBolt=g.elapsed; g.stunnedUntil=g.elapsed+MERCHANT_STUN;
      note(g,"port","strike",g.gunTaken?"同一道雷又落到了棚边。":"雷落在棚边，武器商倒下，手里的东西滑了出来。");
    }
    if (wasStunned && g.elapsed >= g.stunnedUntil) {
      note(g,"port","merchant-up",g.gunTaken?"武器商撑着棚架站了起来。":"武器商站起来，把路上的装备收回了手边。");
    }
    if (g.shot && g.elapsed-g.shot.at>=g.shot.span) {
      resolveShot(g,g.shot); g.shot=null;
    }
    const x=actorX(g);
    if (height(g)>8) return;
    if (g.scene==="port" && !g.gunTaken && g.elapsed<g.stunnedUntil && Math.abs(x-301)<9) {
      g.gunTaken=true;g.rounds=FLASH_ROUNDS;g.equipped="gun";
      note(g,"port","gun","路过摊前，你捡到了眩晕枪。两发。");
    } else if (g.scene==="orchard") {
      const f=fruitPose(g);
      if (!g.fruit.taken && f.ground && Math.abs(x-f.x)<10) {
        g.fruit.taken=true;g.boostUntil=g.elapsed+FRUIT_BOOST_TIME;
        note(g,"orchard","ate-fruit","你接到了落果，脚步快了起来。");
      }
      if (!g.animal) {
        const a=animals(g).find(a=>!a.hidden && g.animals[a.id]==="wild" && Math.abs(x-a.x)<9);
        if (a) {
          g.animal=a.id;g.animals[a.id]="held";if (g.equipped==="stone") g.equipped=a.id;
          note(g,"orchard","carry-"+a.id,itemNames[a.id]+"跟上了你，手中可以带一只。");
        }
      }
    }
  }
  return {W,H,FLOOR,END,BOLT,stops,phaseNames,sceneNames,itemNames,phase,wet,gust,create,frame,actorX,height,
    fruitPose,animals,wave,floatX,floatY,hoist,cacheVisible,available,equip,changeAge,targets,shoot,jump,seek,step};
})();
