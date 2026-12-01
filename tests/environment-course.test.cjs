const test = require("node:test");
const assert = require("node:assert/strict");
const {long, newRun, WeatherCourse, step, advance, until} = require("./simulation.cjs");
const {runRoute} = require("../level-study/opening-balance.cjs");
const {Chase, COURSE, TRACK_LENGTH, CHANNEL, CRANE, landElevation, supportElevation,
  framePoint, frameContains, shopOnScreen, cargoOnScreen} = long;
const race = (seed=3) => newRun(seed,new WeatherCourse());
const near = (a,b,tolerance=1e-6) => assert.ok(Math.abs(a-b)<=tolerance,`${a} vs ${b}`);

// Unit fixtures move just the environment clock. Travel replays below enter
// from the normal start and use the actual inputs, physics and expiry.
function sample(g,t) {
  const previous=g.environmentTime;
  g.environmentTime=t;
  g.course.updateEnvironment(g);
  const frame=g.course.frame(g);
  g.course.updateCargo(g,previous,step,frame);
  g.course.storm(g,previous,frame);
}
function observe(g,seconds) {
  for(let i=0;i<Math.round(seconds/step);i++){
    g.elapsed+=step;
    sample(g,g.environmentTime+step);
  }
}
function moveTo(g,x) {
  g.player.distance=x;
  g.target.distance=x+10;
}

test("the long lap and two independent hands support multiple cycles and reverse across the seam",()=>{
  const g=race(), sky=g.course;
  assert.equal(TRACK_LENGTH,560);assert.equal(g.duration,240);
  assert.deepEqual([COURSE.slope,COURSE.nearPier,COURSE.sea,COURSE.farPier,COURSE.yard,COURSE.road],[120,168,180,300,318,534]);
  for(const base of [0,106,212]){
    for(const [offset,phase] of [[0,"clear"],[11,"rain"],[26.5,"storm"],[72,"wind"],[94,"after"]])
      assert.equal(sky.phaseAt(base+offset),phase);
  }
  sample(g,106.15);const x=g.player.distance, time=g.timeLeft;
  advance(g,.1,true);near(g.environmentTime,105.85);assert.equal(g.weatherPhase,"after");
  advance(g,.2);near(g.environmentTime,106.05);assert.equal(g.weatherPhase,"clear");
  near(time-g.timeLeft,.3);assert.ok(g.player.distance>x);
  sample(g,.15);advance(g,.5,true);assert.equal(g.environmentTime,0);
});

test("the actual first crossing sees an empty hole, filling water, watching ears, a climbing hare and a visible adult",()=>{
  const g=race(),a=g.meadow.animals[0];
  for(const [t,stage] of [[10.4,"sheltered"],[11.01,"flooding"],[12.15,"flooding"],[13.65,"watching"],[15.1,"emerging"],[15.95,"alive"],[16.8,"alive"]]){
    advance(g,t-g.elapsed);
    assert.equal(a.state,stage);assert.equal(g.player.animals.length,0);
    if(t===11.01)near(g.player.distance,69.9,.1);
    if(t===12.15)near(a.water,.50,.02);
    if(t===13.65){assert.equal(a.ears,1);assert.equal(a.emergence,0);}
    if(t===15.1)assert.ok(a.emergence>.2&&a.emergence<.7);
    for(const [w,h] of [[1178,518],[348,518]]){
      const frame=long.raceCamera(g,w,h),live=frame.inset;
      assert.ok(live?.alpha>.9 && live.x+live.width<w && live.y+live.height<h);
      assert.ok(.783*live.scale>=40);
      for(const r of [g.player,g.target]){
        const pt=framePoint(frame,r.distance,0);assert.ok(pt.x>0&&pt.x<w);
      }
    }
  }
  sample(g,14);assert.equal(a.state,"watching");sample(g,11.8);assert.ok(a.water<.4);
  sample(g,10.9);assert.equal(a.state,"sheltered");
});

test("a natural later crossing equips one rabbit, a spent animal stays spent and unused stones can be selected again",()=>{
  const g=race(),hare=g.meadow.animals[0];
  sample(g,125);moveTo(g,TRACK_LENGTH+hare.position-.6);g.laps=1;advance(g,.03);
  assert.equal(g.heldItem,"animal");assert.equal(g.player.animals[0],hare);
  g.cycleItem();assert.equal(g.heldItem,"stone");g.cycleItem();assert.equal(g.heldItem,"animal");
  assert.ok(g.throwStone(g.target.distance,supportElevation(g.target)+1));
  assert.equal(g.heldItem,"stone");assert.equal(g.player.pebbles,2);
  for(const t of [5,25,125,231])sample(g,t);
  assert.equal(hare.state,"spent");assert.equal(g.player.animals.length,0);
  assert.equal(g.course.lookStarted,null);
});

test("both racers use the moving front on the slope, with a dry ditch before rain and full pace in a jump",()=>{
  const g=race(),c=g.course;
  sample(g,22);assert.ok(c.ditchFill>.9);assert.ok(c.poolDepth(141)>.35);assert.equal(c.poolDepth(155),0);
  sample(g,26);moveTo(g,150);g.target.distance=g.player.distance;
  near(g.surfacePace(g.player),1.08*.62);near(g.surfacePace(g.target),1.08*.62);
  g.player.height=.50;near(g.surfacePace(g.player),1.08);
  sample(g,20);assert.equal(c.poolDepth(150),0);assert.ok(c.ditchFill>.9);
  sample(g,10);assert.equal(c.ditchFill,0);near(g.surfacePace(g.target),1.08);
  const wet=runRoute({finish:168}),dry=runRoute({drain:true,finish:170});
  assert.ok(wet.depth[0].deepSeconds>2.8&&wet.depth[0].max>=.99);
  assert.ok(wet.depth[1].max<.15);
  assert.ok(wet.marks[0][168].t-dry.marks[0][168].t>.8);
  assert.ok(wet.marks[0][168].gap-dry.marks[0][168].gap>4);
});

test("ready and restart equip two stones, only released projectiles consume them, and Shift cannot replenish them",()=>{
  const g=new Chase(Math.random,new WeatherCourse()), miss=()=>g.throwStone(g.player.distance-2,5);
  assert.equal(g.phase,"ready");assert.equal(g.heldItem,"stone");assert.equal(g.player.pebbles,2);
  assert.equal(miss(),false);g.start();
  g.player.stunUntil=.2;assert.equal(miss(),false);assert.equal(g.player.pebbles,2);
  advance(g,.25);assert.ok(miss());assert.equal(g.player.pebbles,1);
  assert.equal(miss(),false);advance(g,1.95);assert.equal(miss(),false);
  advance(g,.05);assert.ok(miss());assert.equal(g.player.pebbles,0);assert.equal(g.heldItem,"empty");
  advance(g,2.3,true);assert.equal(g.environmentTime,0);assert.equal(miss(),false);
  g.start();assert.equal(g.heldItem,"stone");assert.equal(g.player.pebbles,2);assert.equal(g.throwCooldown,0);
});

test("sunlit boats and bank stay locked, the rain exposes two extra stones exactly once across reversals and laps",()=>{
  for(const spend of [false,true]){
    const g=race();advance(g,12,true);const boat=g.harbour.boats[0];
    assert.equal(g.heldItem,"stone");assert.equal(g.player.pebbles,2);
    assert.ok(g.orchard.trees.every(t=>t.fruits.every(f=>f.state==="bud")));
    g.harbour.damage(boat,g.elapsed);assert.equal(boat.hp,2);assert.equal(g.harbour.freeDeckAt(boat.position),undefined);
    if(spend){assert.ok(g.throwStone(-2,5));advance(g,2,true);assert.ok(g.throwStone(-2,5));}
    moveTo(g,g.course.pebbleBank);const gather=()=>g.course.gather(g,g.player.distance-.02);
    gather();assert.equal(g.course.pebblesTaken,false);sample(g,12.2);
    assert.equal(g.harbour.freeDeckAt(boat.position),boat);
    gather();assert.equal(g.player.pebbles,spend?2:4);
    sample(g,2);sample(g,15);gather();g.player.distance+=TRACK_LENGTH;sample(g,124);gather();
    assert.equal(g.player.pebbles,spend?2:4);assert.ok(g.port.slingExposed);
  }
});

test("unclaimed ripe fruit and rain-sealed crates can be retried, consumed rewards survive the rewind",()=>{
  const g=race(),tree=g.orchard.trees.at(-1),fruit=tree.fruits[0];
  const set=t=>{sample(g,t);g.orchard.grow(g.weatherPhase,g.wetness,g.elapsed,step,g.meadow);};
  set(22);assert.equal(fruit.state,"ripe");set(75);assert.equal(fruit.state,"ground");
  set(22);assert.equal(fruit.state,"ripe");fruit.state="eaten";set(5);set(175);assert.equal(fruit.state,"eaten");
  const ground=g.port.crates.find(b=>b.kind==="ground");
  set(0);g.port.breakBox(ground,1);assert.equal(ground.brokenAt,null);
  set(14);g.port.breakBox(ground,2);const loot=ground.loot;
  set(1);assert.equal(ground.brokenAt,null);set(14);g.port.breakBox(ground,3);
  assert.equal(ground.loot,loot);ground.taken=true;set(0);assert.equal(ground.brokenAt,3);
  assert.equal(g.port.cache.visible,false);set(80);assert.ok(g.port.cache.visible&&g.port.cache.breakable);
});

test("the thunder sea has no swell, active crest or residual surfing pace, and conducts only to swimmers",()=>{
  const g=race();moveTo(g,COURSE.sea+40);sample(g,73);g.step(step,false);
  assert.ok(g.waves.active.length>0);assert.ok(g.waves.active.every(c=>c.direction===1));g.player.surfUntil=30;
  sample(g,72.01);g.step(step,true);assert.equal(g.weatherPhase,"storm");assert.equal(g.waves.surfExposed,false);
  assert.equal(g.waves.active.length,0);assert.equal(g.waves.liftAt(g.player.distance),0);assert.equal(g.waves.pace(g.player,g.elapsed),1);
  g.target.distance=COURSE.nearPier+3;
  g.orchard.impact(g,{position:COURSE.sea+57},false);
  near(g.player.stunUntil-g.elapsed,2);assert.equal(g.target.stunUntil,0);
});

test("camera clipping tests the actual hook, box, market canopy and entire flag at pixel boundaries",()=>{
  const g=race(),m=g.port.merchant,box=g.port.suspended,h=g.port.hoist;
  for(const w of [348,1178]){
    g.course.setViewport(w,518);moveTo(g,m.position-7);
    const f=g.course.frame(g);assert.ok(shopOnScreen(f,m));
    const crop={...f,left:m.position-1.48-1/f.scale,right:m.position-1.48-1/f.scale+w/f.scale};
    assert.equal(shopOnScreen(crop,m),false);crop.left-=.01;crop.right-=.01;assert.ok(shopOnScreen(crop,m));
    moveTo(g,CRANE.tip-6);const q=g.course.frame(g);assert.ok(cargoOnScreen(q,box,h));
    const top=framePoint(q,h.x,h.bottom+box.height+.43);
    const cropped={...q,ground:q.ground-top.y+.5};assert.equal(cargoOnScreen(cropped,box,h),false);
    assert.equal(frameContains(q,q.left,0,2,.4,.4),false);
  }
});

test("visible wind must accumulate continuously, a partly fallen box pauses offscreen, and unclaimed cargo rewinds",()=>{
  const g=race(),box=g.port.suspended;
  moveTo(g,40);sample(g,76);assert.equal(box.attached,true);
  moveTo(g,CRANE.tip-4);observe(g,1.2);assert.ok(g.course.exposure.value>1.1);
  moveTo(g,50);observe(g,.2);assert.equal(g.course.exposure.value,0);
  moveTo(g,CRANE.tip-4);observe(g,2.85);const fallen=box.dropProgress;
  assert.ok(fallen>.3&&fallen<.4);g.port.breakBox(box,g.elapsed);assert.equal(box.brokenAt,null);
  moveTo(g,50);observe(g,2);near(box.dropProgress,fallen);moveTo(g,CRANE.tip-4);
  observe(g,.2);assert.ok(box.dropProgress<.65);observe(g,.65);assert.ok(box.breakable);
  near(box.base,landElevation(box.position));g.port.breakBox(box,g.elapsed);assert.equal(box.loot,"boost");
  sample(g,74);assert.ok(box.attached);assert.equal(box.brokenAt,null);
  observe(g,3.6);g.port.breakBox(box,g.elapsed);box.taken=true;const brokeAt=box.brokenAt;
  sample(g,72);assert.equal(box.brokenAt,brokeAt);assert.ok(box.taken);
});

test("stones, animals and stun rounds all hit the physical suspended box without breaking it",()=>{
  for(const kind of ["stone","animal","gun"]){
    const g=race(),box=g.port.suspended;
    moveTo(g,COURSE.yard-7.3);g.target.distance=COURSE.road+5;
    if(kind==="animal")g.player.animals=[{species:"hedgehog",state:"carried"}];
    if(kind==="gun")g.player.gunAmmo=1;
    g.heldItem=kind;
    assert.ok(g.throwStone(box.position,box.base+box.height*.52));
    until(g,()=>Number.isFinite(box.bouncedAt),1);assert.equal(box.brokenAt,null);
  }
});

test("a geographical lightning pulse can replay at sea without double damage, then be redirected to the visible pole",()=>{
  const g=race(4),pulse=g.orchard.strikes[0],boat=g.harbour.boats[0],merchant=g.port.merchant;
  for(const other of g.harbour.boats.slice(1))other.position=COURSE.farPier;
  boat.position=pulse.site;
  const warn=()=>sample(g,pulse.warning+.005), strike=()=>{g.elapsed+=2;sample(g,pulse.impact+.005);};
  sample(g,pulse.warning-.2);warn();assert.equal(pulse.mode,"ambient");strike();assert.equal(boat.hp,1);
  sample(g,pulse.warning-.2);warn();strike();assert.equal(boat.hp,1);
  boat.position=COURSE.farPier;assert.equal(g.harbour.boats[1].hp,2);g.harbour.boats[1].position=pulse.site;
  sample(g,pulse.warning-.2);warn();strike();assert.equal(g.harbour.boats[1].hp,1);
  g.harbour.boats[1].position=COURSE.farPier;g.harbour.boats[2].position=COURSE.farPier;
  moveTo(g,COURSE.sea+35);sample(g,pulse.warning-.2);warn();strike();
  near(g.player.stunUntil-g.elapsed,2);
  sample(g,pulse.warning-.2);moveTo(g,merchant.position-8);warn();assert.equal(pulse.mode,"rod");strike();
  assert.equal(boat.hp,1);near(merchant.stunnedUntil-g.elapsed,5);
  const realDeadline=merchant.stunnedUntil;
  g.elapsed+=.73;sample(g,pulse.warning-.2);assert.equal(merchant.stunnedUntil,realDeadline);
  moveTo(g,merchant.position+.35);g.player.height=3;
  const visit=()=>g.port.visit(g,g.player.distance-.1,g.target.distance,supportElevation(g.player),supportElevation(g.target));
  visit();assert.ok(merchant.hasGun);g.player.height=0;visit();assert.equal(g.player.gunAmmo,2);
  g.heldItem="gun";assert.ok(g.throwStone(g.target.distance,supportElevation(g.target)+1));
  sample(g,pulse.warning-.3);warn();strike();visit();assert.equal(g.player.gunAmmo,1);assert.equal(merchant.hasGun,false);
});

test("a late entrance, leaving the viewport or pressing rewind during warning cannot drop a merchant's weapon",()=>{
  const g=race(),m=g.port.merchant,pulse=g.orchard.strikes[1];
  const before=()=>sample(g,pulse.warning-.1), warn=()=>sample(g,pulse.warning+.01), hit=()=>sample(g,pulse.impact+.01);
  moveTo(g,45);before();warn();moveTo(g,m.position-5);hit();assert.equal(m.stunnedUntil,0);
  before();warn();assert.equal(pulse.mode,"rod");moveTo(g,45);sample(g,pulse.warning+.5);
  moveTo(g,m.position-5);hit();assert.equal(m.stunnedUntil,0);
  before();warn();sample(g,pulse.warning+.007);hit();assert.equal(m.stunnedUntil,0);
  before();warn();hit();assert.ok(m.stunnedUntil>0);
});

test("a continuous second crossing lets a moving racer see the gust detach and land cargo on both viewports",()=>{
  for(const w of [348,1178]){
    const r=runRoute({viewport:[w,518],boat:[false,true],holds:[{at:560,seconds:24}],finish:885});
    const off=r.cargoWindows[1],on=r.cargoWindows[2],out=r.cargoWindows[3];
    assert.ok(off.env<72&&r.events.filter(e=>e.type==="detach").length===1);
    const release=r.events.find(e=>e.type==="detach"),land=r.events.find(e=>e.type==="land");
    assert.ok(r.boarded.some(b=>b.lap===2));assert.ok(on.t<release.t&&land.t<out.t);
    near(land.t-release.t,1,.015);assert.ok(land.p-release.p>5);assert.ok(release.p>TRACK_LENGTH);
  }
});

test("ordinary upper and lower streets are traversable and the naturally timed market stays open after the first box",()=>{
  const low=runRoute({finish:535}),high=runRoute({roof:true,finish:535});
  assert.equal(low.rooms.length,6);assert.equal(high.roofs.length,6);
  assert.ok(low.marks[0][523].t>72+2);assert.ok(low.marks[0][314.25].t<70);
  assert.equal(low.events.some(e=>e.type==="gun"),false);
  assert.ok(high.marks[0][523].t<low.marks[0][523].t);
});

test("replaying an already discharged storm on lap two enables lower-street pickup and an actual same-layer capture",()=>{
  for(const w of [348,1178]){
    const a=runRoute({seed:3,viewport:[w,518],drain:true,holds:[{at:1000,seconds:3.2}],shoot:true});
    const gun=a.events.find(e=>e.type==="gun"),rod=a.events.filter(e=>e.type==="rod-rod");
    assert.equal(gun?.lap,2);assert.ok(a.events.some(e=>e.type==="fire"));assert.ok(a.stuns.some(s=>s.cause==="gun"));
    assert.equal(rod.length,2);near(rod[1].t-rod[0].t,2,.01);
    assert.ok(rod[1].p-rod[0].p>12);assert.equal(a.phase,"caught");assert.ok(a.t<240);
  }
});
