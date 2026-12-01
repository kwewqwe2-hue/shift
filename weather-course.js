"use strict";

const LONG_SKY = Object.freeze({clear:0, rain:11, storm:26.5, wind:72, after:94, period:106});
const HOIST_SWAY=1.2, HOIST_FALL=.85, SLING_POP=.60;
const STORM_INTERVAL=8.6;
const CHANNEL = Object.freeze({start:141,end:159,overflow:21.25,frontSpeed:7.8,deepens:1.65});

// Only observed gust/fall intervals are written. Reversing trims this
// piecewise-linear history, including a cancelled, interrupted wind-up.
class CargoExposure {
  constructor() { this.segments=[]; this.value=0; }
  record(a,b,next) {
    if (Math.abs(next-this.value)<1e-10) return;
    const last=this.segments.at(-1);
    if (b>a && last && last.b>last.a && Math.abs(last.b-a)<1e-7 &&
        Math.abs((last.q-last.p)/(last.b-last.a)-(next-this.value)/(b-a))<1e-6) {
      last.b=b; last.q=next;
    } else this.segments.push({a,b,p:this.value,q:next});
    this.value=next;
  }
  rewind(t) {
    while (this.segments.length && this.segments.at(-1).a>=t) this.segments.pop();
    const s=this.segments.at(-1);
    if (s && s.b>t) {
      s.q=s.p+(s.q-s.p)*(t-s.a)/(s.b-s.a);
      s.b=t;
    }
    this.value=s?.q??0;
  }
  crossing(value) {
    const s=this.segments.findLast(s=>s.b>s.a && s.p<value && s.q>=value);
    return s ? s.a+(value-s.p)*(s.b-s.a)/(s.q-s.p) : null;
  }
}

class WeatherCourse {
  constructor(treeAtlas=globalThis.RobberyAtlas) {
    this.treeAtlas=treeAtlas;
    this.duration=240;
    this.rewindRate=5;
    this.sky=LONG_SKY;
    this.hareHome=66;
    this.pebbleBank=172;
    this.viewport={width:1178,height:520};
  }
  localTime(t) { return Math.max(0,t)%this.sky.period; }
  phaseAt(t) {
    const s=this.localTime(t), k=this.sky;
    return s<k.rain?"clear":s<k.storm?"rain":s<k.wind?"storm":s<k.after?"wind":"after";
  }
  dampAt(clock) {
    const t=this.localTime(clock), k=this.sky;
    if(t<k.rain)return 0;
    if(t<k.storm)return .78*smoothProgress((t-k.rain)/8);
    if(t<k.wind)return .78+.20*smoothProgress((t-k.storm)/5);
    if(t<k.after)return .98-.64*smoothProgress((t-k.wind)/16);
    return .34*(1-smoothProgress((t-k.after)/(k.period-k.after)));
  }
  cloudAt(clock) {
    const t=this.localTime(clock),k=this.sky;
    return .56*smoothProgress((t-k.rain)/3)+.42*smoothProgress((t-k.storm)/3)
      -.58*smoothProgress((t-k.wind)/3)-.40*smoothProgress((t-k.after)/7);
  }
  setViewport(w,h) { if(w>0 && h>0)this.viewport={width:w,height:h}; }
  frame(game) {return raceCamera(game,this.viewport.width,this.viewport.height);}
  reset(game) {
    game.rainStartedAt=this.sky.rain;
    game.player.pebbles=2;game.heldItem="stone";
    for(const r of [game.player,game.target])r.swimPace=.58;
    game.orchard.course=this;
    for(const t of game.orchard.trees){
      t.dryGrowth=t.growth;
      t.branchPose=standingTreePose(t,"clear",0,0,this.treeAtlas);
    }
    game.port.onEnvironmentClock=true;
    game.meadow.animals=[
      {id:"hare-east",species:"hare",home:this.hareHome,delay:0,direction:1},
      {id:"hare-west",species:"hare",home:this.hareHome,delay:.60,direction:-1},
      {id:"hedgehog",species:"hedgehog",home:45,delay:0,direction:1}
    ].map(a=>({...a,position:a.home,previous:a.home,state:"sheltered",emergence:0,water:0,ears:0}));
    this.rabbitBurrow=game.meadow.animals.filter(a=>a.species==="hare");
    this.burrows=[this.rabbitBurrow,[game.meadow.animals[2]]];
    this.pebblesTaken=false;this.rabbitTakenAt=null;
    this.mudHintAt=-Infinity;
    this.lookStarted=null;this.lookEnded=null;this.fullSeen=0;
    this.exposure=new CargoExposure();
    this.clock=0;
    this.shopSlot=null;
    const pulses=[];
    // Times live on the absolute environment clock. A forecast picks one
    // world coordinate on its opening edge, then stays there as the camera rolls.
    for(let epoch=0;epoch<=this.duration;epoch+=this.sky.period) {
      for(let i=0;;i++) {
        const warning=epoch+this.sky.storm+i*STORM_INTERVAL,impact=warning+LIGHTNING_WARNING;
        if(impact>=epoch+this.sky.wind)break;
        const scatter=(i*.61803398875+game.random()*.22)%1;
        pulses.push({warning,impact,scatter,site:null,position:null,struckAt:null,mode:"waiting",
          rodEligible:false,waterHit:false,damagedBoats:new Set(),affectedRunners:new Set()});
      }
    }
    game.orchard.strikes=pulses;
    this.updateEnvironment(game);
    this.updateCargo(game,0,0,this.frame(game));
  }
  poolDepth(distance,clock=this.clock) {
    const d=trackPosition(distance),t=this.localTime(clock);
    if(d<CHANNEL.start || d>CHANNEL.end || t<this.sky.rain)return 0;
    const arrival=CHANNEL.overflow+(d-CHANNEL.start)/CHANNEL.frontSpeed;
    const depth=smoothProgress((t-arrival)/CHANNEL.deepens);
    return depth*(1-smoothProgress((t-this.sky.wind)/16));
  }
  fieldPace(game,r) {
    const phase=game.weatherPhase, wind=phase==="wind"?GALE_PACE:1;
    if(terrainAt(r.distance)!=="slope")return wind;
    const depth=r.height<.15?this.poolDepth(r.distance):0;
    const downhill=smoothProgress((trackPosition(r.distance)-COURSE.slope)/(COURSE.nearPier-COURSE.slope));
    const slide=1.04+.50*downhill+.07*downhill*game.wetness*(1-depth);
    return slide*(1-.38*depth)*wind;
  }
  updateEnvironment(game) {
    this.clock=game.environmentTime;
    const t=this.localTime(this.clock), k=this.sky, phase=this.phaseAt(this.clock);
    this.ditchFill=smoothProgress((t-k.rain)/9.5)*(1-smoothProgress((t-k.wind)/16));
    for(const a of game.meadow.animals) {
      a.previous=a.position;
      if(a.species==="hare") {
        const age=t-k.rain, retreat=1-smoothProgress((t-k.wind)/1.5);
        a.water=smoothProgress(age/2.3)*retreat;
        if(["carried","spent","dead"].includes(a.state))continue;
        a.ears=smoothProgress((age-2.3-a.delay)/.30)*retreat;
        a.emergence=smoothProgress((age-3.55-a.delay)/1.35)*retreat;
        a.state=age<=0||retreat<=.001?"sheltered":a.water<.999&&t<k.wind?"flooding":
          a.emergence<=.001?"watching":a.emergence<.999?"emerging":"alive";
        a.position=a.home+a.direction*a.emergence*(.92+.07*Math.sin((t-a.delay)*1.7));
      } else {
        if(["carried","spent","dead"].includes(a.state))continue;
        a.emergence=smoothProgress((t-k.after-.25)/1.2)*(1-smoothProgress((t-k.period+1.5)/1.5));
        a.state=a.emergence<.02?"sheltered":a.emergence<.99?"emerging":"alive";
        a.position=a.home+a.emergence*.85;
      }
    }
    this.pebblesExposed=t>=k.rain+1.1;
    game.port.slingExposed=this.pebblesExposed;
    game.waves.surfExposed=phase==="wind";
    for(const b of game.harbour.boats)b.grounded=b.state==="moored" && t<k.rain+1;
  }
  updateLook(game,dt) {
    if(this.lookStarted===null && game.laps===0 && game.player.distance>=this.hareHome-10) this.lookStarted=game.elapsed;
    if(this.lookStarted===null || this.lookEnded!==null)return;
    const bothOut=this.rabbitBurrow.every(a=>["alive","dead","carried","spent"].includes(a.state));
    this.fullSeen=bothOut?this.fullSeen+dt:0;
    if(this.fullSeen>=1.05 || game.elapsed-this.lookStarted>=10.1)this.lookEnded=game.elapsed;
  }
  lookWeight(game) {
    if(this.lookStarted===null)return 0;
    const out=this.lookEnded===null?1:1-smoothProgress((game.elapsed-this.lookEnded)/1);
    return smoothProgress((game.elapsed-this.lookStarted)/.7)*out;
  }
  growthAt(tree,clock) {
    const t=this.localTime(clock),k=this.sky;
    const rain=Math.max(0,Math.min(t,k.storm)-k.rain);
    const storm=Math.max(0,Math.min(t,k.wind)-k.storm);
    return Math.min(1,tree.dryGrowth+.044*rain+.055*storm);
  }
  growFruit(tree,fruit) {
    if(fruit.state==="eaten" || fruit.state==="scorched")return;
    if(fruit.knocked && this.clock<fruit.knocked.at)fruit.knocked=null;
    // The same physical fruit stays on the ground on subsequent cycles.
    const gust=this.sky.wind;
    if(!fruit.knocked && this.clock<gust){
      fruit.state=tree.growth>=fruit.ripensAt?"ripe":"bud";return;
    }
    const at=fruit.knocked?.at??gust;
    let x,y;
    if(fruit.knocked)({x,y}=fruit.knocked);
    else {
      // Detach at the last attached branch, not the crown's later wind pose.
      const growth=this.growthAt(tree,at),before=at-1e-7;
      const pose=standingTreePose(tree,this.phaseAt(before),before,0,this.treeAtlas,growth);
      const socket=treeSocket(tree,fruit,pose,growth);
      x=socket.x;y=socket.y-RIPE_HANG;
    }
    const epoch=Math.floor(at/this.sky.period)*this.sky.period;
    const drift=age=>1.35*Math.max(0,Math.min(at+age,epoch+this.sky.after)-Math.max(at,epoch+gust));
    if(!fruit.flight||fruit.flight.at!==at||fruit.flight.x!==x||fruit.flight.y!==y){
      const startGround=landElevation(x)+FRUIT_HEIGHT;
      let duration=Math.sqrt(Math.max(0,(y-startGround)/6));
      if(Math.abs(landElevation(x+drift(duration))+FRUIT_HEIGHT-startGround)>.00001){
        let lo=0,hi=Math.sqrt(Math.max(0,(y-PIER_LEVEL-FRUIT_HEIGHT)/6))+.02;
        for(let i=0;i<14;i++){
          const mid=(lo+hi)/2;
          if(y-6*mid*mid>landElevation(x+drift(mid))+FRUIT_HEIGHT)lo=mid;else hi=mid;
        }
        duration=hi;
      }
      fruit.flight={at,x,y,duration};
    }
    const duration=fruit.flight.duration,travel=Math.min(Math.max(0,this.clock-at),duration);
    fruit.position=trackPosition(x+drift(travel));
    const floor=landElevation(fruit.position)+FRUIT_HEIGHT;
    const landed=travel>=duration || y-6*travel*travel<=floor;
    fruit.height=landed?floor:y-6*travel*travel;
    fruit.fallSpeed=12*travel;fruit.state=landed?"ground":"falling";
  }
  cargoPose(port,clock,progress) {
    const charge=Math.min(1,progress/HOIST_SWAY);
    const at=this.exposure.crossing(HOIST_SWAY);
    const swingTime=progress>=HOIST_SWAY && at!==null?at:clock;
    const hung=hoistPose(swingTime,0);
    hung.x=CRANE.tip+Math.sin(swingTime*(charge?4.7:.7))*(.035+.82*charge);
    hung.bottom=PIER_LEVEL+2.05+.05*Math.sin(swingTime*.62)+charge*.13*Math.abs(Math.sin(swingTime*4.7));
    const fall=Math.max(0,Math.min(1,(progress-HOIST_SWAY)/HOIST_FALL));
    const landing=CRANE.tip+.72;
    return {hoist:hung,x:hung.x+(landing-hung.x)*fall,base:hung.bottom+(landElevation(landing)-hung.bottom)*fall*fall,fall};
  }
  updateCargo(game,previous,dt,frame) {
    const port=game.port, box=port.suspended, clock=this.clock, phase=this.phaseAt(clock), t=this.localTime(clock);
    port.clock=clock;
    for(const b of port.crates) {
      if(b===box)continue;
      if(b.brokenAt!==null && !b.taken && clock<b.brokenOnClock-1e-7) {
        b.brokenAt=null;b.loot=null;b.dropSpeed=0;
      }
      if(b.kind==="ground")b.breakable=t>=this.sky.rain+1.2;
      if(b.brokenAt!==null && !b.taken && b.loot && b.lootZ>landElevation(b.position)) {
        b.lootZ=Math.max(landElevation(b.position),b.lootZ-b.dropSpeed*dt-6*dt*dt);b.dropSpeed+=12*dt;
      }
    }
    const cache=port.cache;
    if(cache.brokenAt===null){
      const pushed=smoothProgress((t-this.sky.wind-1.6)/6.4);
      cache.visible=pushed>.005;cache.position=port.cacheHome+pushed*3.45;
      cache.base=landElevation(cache.position)+.24*(1-pushed);
      cache.breakable=cache.visible && t>=this.sky.wind+2.4;
    }
    const landing=HOIST_SWAY+HOIST_FALL;
    if(box.taken){box.attached=false;box.dropProgress=1;box.inView=cargoOnScreen(frame,box,port.hoist);return;}
    if(clock<previous)this.exposure.rewind(clock);
    let pose=this.cargoPose(port,clock,this.exposure.value);
    const visible=cargoOnScreen(frame,{position:pose.x,base:pose.base,height:box.height},pose.hoist);
    if(clock>previous){
      const progress=this.exposure.value;
      if(progress>0 && progress<HOIST_SWAY && phase!=="wind")this.exposure.record(clock,clock,0);
      else if(visible && (phase==="wind" || progress>=HOIST_SWAY)) {
        this.exposure.record(previous,clock,Math.min(landing+SLING_POP,progress+clock-previous));
      }
      pose=this.cargoPose(port,clock,this.exposure.value);
    }
    box.inView=visible;port.hoist=pose.hoist;
    box.windCharge=Math.min(1,this.exposure.value/HOIST_SWAY);
    box.dropProgress=pose.fall;box.attached=this.exposure.value<HOIST_SWAY;
    box.position=pose.x;box.base=pose.base;
    box.breakable=this.exposure.value>=landing-1e-8;
    if(!box.breakable){
      box.brokenAt=null;box.loot=null;box.lootReady=false;box.popAge=0;
      return;
    }
    if(box.brokenAt===null)port.breakBox(box,game.elapsed);
    box.popAge=Math.max(0,this.exposure.value-landing);
    const pop=Math.min(1,box.popAge/SLING_POP);
    box.lootReady=pop>=1-1e-7;
    box.lootX=box.position+.85*pop;
    box.lootZ=landElevation(box.lootX)+.72*4*pop*(1-pop);
  }
  strikeSite(game,frame,pulse) {
    const span=frame.right-frame.left,margin=Math.min(1.1,span*.065);
    const far=frame.right-margin;
    const travel=Math.max(0,game.player.travelSpeed)*(pulse.impact-pulse.warning);
    const near=Math.min(far-Math.min(2.4,span*.10),
      Math.max(game.player.distance+span*.18,frame.left+travel+margin));
    if(pulse.site!==null){
      const old=nearestOnTrack(pulse.site,game.player.distance);
      if(old>=near&&old<=far)return pulse.site;
    }
    return trackPosition(near+(far-near)*pulse.scatter);
  }
  storm(game,previous,frame) {
    const clock=this.clock, m=game.port.merchant, slots=game.orchard.strikes;
    const onScreen=shopOnScreen(frame,m), storm=this.phaseAt(clock)==="storm";
    for(const s of slots){
      if(clock<previous) {
        if(clock<s.warning && s.mode!=="waiting"){
          s.mode="waiting";s.position=null;s.struckAt=null;s.rodEligible=false;s.waterHit=false;
          if(this.shopSlot===s)this.shopSlot=null;
        }else if(clock<s.impact && previous>=s.impact)s.struckAt=null;
        if(s.mode==="rod"&&clock<s.impact&&(!onScreen||!m.hasGun))s.rodEligible=false;
        continue;
      }
      if(clock===previous)continue;
      if(previous<s.warning && clock>=s.warning && storm && s.mode==="waiting"){
        if(onScreen && m.hasGun){
          s.mode="rod";s.position=m.position+SHOP_POLE_OFFSET;s.rodEligible=true;this.shopSlot=s;
        }else{
          s.mode="ambient";s.site=this.strikeSite(game,frame,s);s.position=s.site;
        }
      }
      if(s.mode==="rod"&&clock>=s.warning&&previous<s.impact&&(!onScreen||!storm||!m.hasGun))s.rodEligible=false;
      if((s.mode==="rod"||s.mode==="ambient") && storm && previous<s.impact && clock>=s.impact){
        s.struckAt=game.elapsed;
        s.waterHit=game.orchard.impact(game,s,s.mode==="rod"&&s.rodEligible&&onScreen&&m.hasGun);
        s.rodEligible=false;
      }
    }
  }
  gather(game,before) {
    const p=game.player;
    if(!runnerLocked(p,game.elapsed)){
      if(!p.animals.length){
        for(const a of game.meadow.animals){
          if(a.state!=="alive" && a.state!=="dead")continue;
          const x=nearestOnTrack(a.position,before);
          if(before>x+.55 || p.distance<x-.55 || p.height>.8)continue;
          a.wasAlive=a.state==="alive";a.state="carried";p.animals.push(a);
          if(game.heldItem==="empty"||game.heldItem==="stone")game.heldItem="animal";
          if(a.species==="hare")this.rabbitTakenAt=game.elapsed;
          break;
        }
      }
      const x=nearestOnTrack(this.pebbleBank,before);
      if(this.pebblesExposed&&!this.pebblesTaken&&before<=x+.55&&p.distance>=x-.55&&p.height<.65){
        this.pebblesTaken=true;p.pebbles+=2;game.chooseAvailableItem();
      }
    }
    if(this.mudHintAt===-Infinity && game.laps===0 && p.height<.15 && this.poolDepth(p.distance)>.18 && p.travelSpeed>0)
      this.mudHintAt=game.elapsed;
  }
  hint(game) {
    return game.phase==="running"&&game.elapsed-this.mudHintAt<2.0?"Flooded ground. Hold Shift to drain it.":"";
  }
}
