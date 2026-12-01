const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path");
const {newRun,WeatherCourse,long,advance,step}=require("./simulation.cjs");
const art=require("../art-frame.js"),atlas=require("../art/atlas.js");
const start=()=>newRun(3,new WeatherCourse());
const match=(ops,id)=>ops.filter(c=>c.asset===id);
const one=(ops,id)=>{const found=match(ops,id);assert.equal(found.length,1,id);return found[0];};
const at=(m,[x,y])=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
const near=(a,b,epsilon=1e-6)=>assert.ok(Math.abs(a-b)<epsilon,`${a} versus ${b}`);
function frame(g,options={},opening=null){
  let f=g.course.frame(g);
  if(opening)f=long.openingCamera(f,opening);
  const ops=art.buildFrame(g,f,opening,atlas,options);
  let clips=0;
  for(const c of ops){
    if(c.op==="image"){
      assert.ok(atlas.images[c.key],c.key);assert.ok(c.transform.every(Number.isFinite),c.asset);
      const [x,y,w,h]=c.src,[pw,ph]=atlas.images[c.key].size;
      assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=pw+.001&&y+h<=ph+.001,c.asset||c.key);
    }
    if(c.op==="clip")clips++;if(c.op==="pop")clips--;
    assert.ok(clips>=0);
  }
  assert.equal(clips,0);
  return {ops,f};
}

test("the offline atlas contains the approved 352 animations, 1235 frames, eleven RGBA sheets and three backgrounds",()=>{
  assert.equal(Object.keys(atlas.assets).length,352);
  assert.equal(Object.values(atlas.assets).reduce((n,a)=>n+a.frames.length,0),1235);
  assert.equal(Object.keys(atlas.images).length,14);
  for(const [key,img] of Object.entries(atlas.images)){
    const buf=fs.readFileSync(path.join(__dirname,"..",img.file));
    assert.deepEqual([buf.readUInt32BE(16),buf.readUInt32BE(20)],img.size);
    if(!key.startsWith("bg."))assert.equal(buf[25],6,key);
  }
});

test("title, ambush, hiding, handover and the result use one bag aligned to a moving back anchor",()=>{
  const g=start(),opening=new long.RobberyOpening();
  opening.advance(.16);
  const title=frame(g,{stage:"title"},opening.pose()).ops;
  one(title,"opening.logo_wide");
  const body=one(title,"black.proud_walk"),bag=one(title,"item.moneybag");
  const a=atlas.assets[body.asset],att=a.attachments[body.index][0],back=a.anchors[body.index][att.anchor];
  const expected=at(body.transform,[back[0]+att.offset[0],back[1]+att.offset[1]]);
  const actual=at(bag.transform,atlas.assets["item.moneybag"].pivot);
  near(actual[0],expected[0]);near(actual[1],expected[1]);assert.equal(bag.owner,"player");
  assert.ok(title.indexOf(bag)<title.indexOf(body));
  opening.begin();opening.advance(2.5);assert.equal(match(frame(g,{stage:"intro"},opening.pose()).ops,"item.moneybag").length,0);
  opening.advance(1.9);assert.equal(one(frame(g,{stage:"intro"},opening.pose()).ops,"item.moneybag").owner,"rival");
  assert.equal(one(frame(g).ops,"item.moneybag").owner,"rival");
  g.phase="caught";const win=frame(g,{stage:"result",resultAge:.3}).ops;
  assert.equal(one(win,"item.moneybag").owner,"player");one(win,"black.catch");one(win,"white.caught");
  g.phase="expired";assert.equal(one(frame(g).ops,"item.moneybag").owner,"rival");
});

test("the harbour draws six distinct workshops with the real roof spans, one crane, and cargo at the modelled hit box",()=>{
  const g=start(),w=g.artWorld,seen=new Set();
  for(const h of w.houses){
    g.player.distance=w.course.yard+(h.a+h.b)/2;g.target.distance=g.player.distance+9;
    for(const im of frame(g).ops)if(im.asset?.endsWith("_interior"))seen.add(im.asset);
  }
  assert.equal(seen.size,6);
  g.player.distance=w.crane.tip-3;g.target.distance=g.player.distance+9;
  const {ops,f}=frame(g),box=g.port.suspended,crate=one(ops,"port.crate_hung");
  one(ops,"port.crane_frame");one(ops,"port.treadwheel");one(ops,"port.hook");
  const [l,t,r,b]=atlas.assets[crate.asset].frames[crate.index].ink;
  const [sx,sy]=at(crate.transform,[(l+r)/2,b]);
  near(sx,(box.position-f.left)*f.scale);near(sy,f.ground+(f.elevation-box.base)*f.scale);
  near((b-t)*crate.transform[3],box.height*f.scale);
});

test("rain fills the true rabbit hole, thunder leaves flat water, and wind/water/boat states read from the course",()=>{
  const g=start();advance(g,13.68);
  let images=frame(g).ops;
  assert.ok(match(images,"orchard.hole_full").length>=1);
  assert.ok(match(images,"orchard.rabbit_look").length>=1);assert.ok(images.some(c=>c.op==="clip"));
  g.player.distance=200;g.target.distance=206;g.environmentTime=35;g.course.updateEnvironment(g);
  g.player.boat=g.harbour.boats[0];g.player.boat.driver=g.player;g.player.boat.position=200;g.player.boat.state="sailing";
  images=frame(g).ops;one(images,"black.row");one(images,"item.oar");one(images,"sea.boat1_row");
  assert.ok(match(images,"fx.rain").length);assert.ok(match(images,"sea.surface_flat").length);
  assert.equal(match(images,"sea.surface_with").length,0);
  g.rewinding=true;assert.ok(match(frame(g).ops,"fx.rain_reverse").length);
  g.environmentTime=79;g.course.updateEnvironment(g);g.waves.update(79,false,72,94);
  g.player.distance=g.waves.active[0].x;g.target.distance=g.player.distance+4;
  assert.ok(match(frame(g).ops,"sea.surface_with").length>=1);
  const boat=g.harbour.boats[0];g.harbour.damage(boat,g.elapsed,true);g.player.distance=200;g.target.distance=206;
  assert.equal(boat.hp,1);one(frame(g).ops,"sea.boat1_fire");
  g.harbour.damage(boat,g.elapsed);one(frame(g).ops,"sea.boat1_sink");assert.equal(g.player.boat,null);
});

test("the shop's single stun device moves from merchant to ground to the actual collector",()=>{
  const g=start(),m=g.port.merchant,p=g.player,n=g.target;
  p.distance=m.position-4;n.distance=m.position+6;g.elapsed=30;
  const guns=()=>frame(g).ops.filter(c=>c.asset?.startsWith("item.stunner"));
  assert.deepEqual(guns().map(c=>c.owner),["merchant"]);
  m.stunnedUntil=35;assert.deepEqual(guns().map(c=>[c.asset,c.owner]),[["item.stunner.drop","ground"]]);
  g.elapsed+=.6;assert.deepEqual(guns().map(c=>[c.asset,c.owner]),[["item.stunner.ground","ground"]]);
  p.distance=m.position+.35;
  g.port.visit(g,p.distance-.1,n.distance,g.artWorld.support(p),g.artWorld.support(n));
  assert.equal(p.gunAmmo,2);assert.deepEqual(guns().map(c=>c.owner),["player"]);
  assert.ok(g.throwStone(n.distance,g.artWorld.support(n)+1));assert.equal(p.gunAmmo,1);
  const {ops}=frame(g);one(ops,"black.pulse_fire");one(ops,"item.stun_pulse");
});

test("held animals, thrown stones, brief actions, status and character ageing follow race time",()=>{
  const g=start(),p=g.player,n=g.target;g.elapsed=120;
  p.animals=[{species:"hare",state:"carried"}];g.heldItem="animal";
  let ops=frame(g).ops;one(ops,"animal.rabbit.carried");
  assert.equal(one(ops,"actor.age_overlay").owner,"player");near(one(ops,"actor.age_overlay").alpha,.5);
  g.throwStone(n.distance,1);ops=frame(g).ops;one(ops,"animal.rabbit.air");one(ops,"black.rabbit_throw_release");
  assert.equal(match(ops,"animal.rabbit.carried").length,0);
  g.elapsed+=.5;g.jump();g.step(step,true);assert.ok(frame(g).ops.some(c=>c.asset?.startsWith("black.jump_")));
  n.stunUntil=g.elapsed+2;n.stunCause="lightning";one(frame(g).ops,"white.electric");
  p.stunUntil=g.elapsed+2;p.stunCause="water";one(frame(g).ops,"black.electric");
});

test("weather hand, race hand and inventory icons share a DOM-free, deterministic frame on a narrow viewport",()=>{
  const g=start();g.course.setViewport(350,780);const opts={stage:"running",hud:{dial:[6,55,53,53],item:[140,10,20,18],weather:[64,62,17,16]}};
  advance(g,8);const current=frame(g,opts).ops;assert.deepEqual(current,frame(g,opts).ops);
  const degrees=c=>(Math.atan2(c.transform[1],c.transform[0])*180/Math.PI+360)%360;
  const before=degrees(one(current,"ui.hand_weather"));near(before,8/106*360);
  near(degrees(one(current,"ui.hand_remaining")),232/240*360);
  one(current,"ui.slot_stone");advance(g,1,true);
  const rewind=frame(g,opts).ops;near(degrees(one(rewind,"ui.hand_weather")),3/106*360);
  near(degrees(one(rewind,"ui.hand_remaining")),231/240*360);
  one(rewind,"ui.rewind");assert.equal(one(rewind,"ui.dial").layer,"hud");assert.equal(g.player.pebbles,2);
});
