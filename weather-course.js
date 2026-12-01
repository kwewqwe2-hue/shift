"use strict";

const LONG_SKY = Object.freeze({clear:0, rain:11, storm:26.5, wind:72, after:94, period:106});
const HOIST_SWAY = 2.5, HOIST_FALL = 1;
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
  constructor() {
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
    for(const t of game.orchard.trees)t.dryGrowth=t.growth;
    game.port.onEnvironmentClock=true;
    game.meadow.animals=[["hare",this.hareHome],["hedgehog",45]].map(([species,home])=>({
      species,home,position:home,previous:home,direction:1,state:"sheltered",emergence:0,water:0,ears:0
    }));
    this.pebblesTaken=false;this.rabbitTakenAt=null;
    this.mudHintAt=-Infinity;
    this.lookStarted=null;this.lookEnded=null;this.fullSeen=0;
    this.exposure=new CargoExposure();this.wasCargoVisible=false;
    this.clock=0;
    this.shopSlot=null;
    const pulses=[];
    // Pulse times are fixed before anybody moves and cover every reachable cycle.
    for(let epoch=0;epoch<=this.duration;epoch+=this.sky.period) {
      const coastSites=[COURSE.sea+2+game.random()*4,COURSE.nearPier+1+game.random()*8,
        COURSE.sea+64+game.random()*18,COURSE.farPier+4+game.random()*10];
      if(epoch>0 && game.random()<.65)coastSites[1]=game.orchard.trees[Math.floor(game.random()*game.orchard.trees.length)].position;
      for(const [i,offset] of [1.4,12.0,23.1,34.3].entries()) {
        const warning=epoch+this.sky.storm+offset+(game.random()-.5)*.65;
        pulses.push({warning,impact:warning+LIGHTNING_WARNING,site:coastSites[i],
          position:null,struckAt:null,mode:"waiting",damagedBoats:new Set()});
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
    return 1.08*(1-.38*depth)*wind;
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
        a.ears=smoothProgress((age-2.3)/.30)*retreat;
        a.emergence=smoothProgress((age-3.55)/1.35)*retreat;
        a.state=age<=0||retreat<=.001?"sheltered":a.water<.999&&t<k.wind?"flooding":
          a.emergence<=.001?"watching":a.emergence<.999?"emerging":"alive";
        a.position=a.home+a.emergence*(.9+.07*Math.sin(t*1.7));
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
    if(game.meadow.animals[0].state==="alive")this.fullSeen+=dt;
    if(this.fullSeen>=1.05 || game.elapsed-this.lookStarted>=9.3)this.lookEnded=game.elapsed;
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
    const at=fruit.knocked?.at??gust, size=tree.baseSize+.38*this.growthAt(tree,at);
    const x=fruit.knocked?.x??tree.position+fruit.branchX*size, y=fruit.knocked?.y??fruit.branchY*size;
    const duration=Math.sqrt(Math.max(0,(y-FRUIT_HEIGHT)/6));
    const travel=Math.min(Math.max(0,this.clock-at),duration);
    const epoch=Math.floor(at/this.sky.period)*this.sky.period;
    const windy=Math.max(0,Math.min(at+travel,epoch+this.sky.after)-Math.max(at,epoch+gust));
    fruit.position=trackPosition(x+1.35*windy);fruit.height=Math.max(FRUIT_HEIGHT,y-6*travel*travel);
    fruit.fallSpeed=12*travel;fruit.state=travel>=duration?"ground":"falling";
  }
  cargoPose(port,clock,progress) {
    const charge=Math.min(1,progress/HOIST_SWAY);
    const at=this.exposure.crossing(HOIST_SWAY);
    const swingTime=progress>=HOIST_SWAY && at!==null?at:clock;
    const hung=hoistPose(swingTime,0);
    hung.x=CRANE.tip+Math.sin(swingTime*(charge?3.3:.7))*(.035+.45*charge);
    hung.bottom=PIER_LEVEL+2.05+.05*Math.sin(swingTime*.62);
    const fall=Math.max(0,Math.min(1,(progress-HOIST_SWAY)/HOIST_FALL));
    const landing=CRANE.tip+.72;
    return {hoist:hung,x:hung.x+(landing-hung.x)*fall,base:hung.bottom+(landElevation(landing)-hung.bottom)*fall*fall,fall};
  }
  updateCargo(game,previous,dt,frame) {
    const port=game.port, box=port.suspended, clock=this.clock, phase=this.phaseAt(clock), t=this.localTime(clock);
    port.clock=clock;
    for(const b of port.crates) {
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
    if(clock<previous)this.exposure.rewind(clock);
    let pose=this.cargoPose(port,clock,this.exposure.value);
    const visible=cargoOnScreen(frame,{position:pose.x,base:pose.base,height:box.height},pose.hoist);
    if(clock>previous && box.brokenAt===null){
      const progress=this.exposure.value;
      if(progress>0 && progress<HOIST_SWAY && (!visible || phase!=="wind"))this.exposure.record(clock,clock,0);
      else if(visible && this.wasCargoVisible && (phase==="wind" || progress>=HOIST_SWAY)) {
        const next=Math.min(HOIST_SWAY+HOIST_FALL,progress+(clock-previous));
        const nextPose=this.cargoPose(port,clock,next);
        if(cargoOnScreen(frame,{position:nextPose.x,base:nextPose.base,height:box.height},nextPose.hoist))
          this.exposure.record(previous,clock,next);
      }
      pose=this.cargoPose(port,clock,this.exposure.value);
    }
    this.wasCargoVisible=visible;box.inView=visible;port.hoist=pose.hoist;
    box.dropProgress=pose.fall;box.attached=this.exposure.value<HOIST_SWAY;
    box.breakable=this.exposure.value>=HOIST_SWAY+HOIST_FALL-1e-8;
    if(box.brokenAt===null){box.position=pose.x;box.base=pose.base;}
  }
  storm(game,previous,frame) {
    const clock=this.clock, m=game.port.merchant, slots=game.orchard.strikes;
    const onScreen=shopOnScreen(frame,m), storm=this.phaseAt(clock)==="storm";
    for(const s of slots){
      if(clock<previous) {
        if(s.mode==="rod" && s.struckAt===null){s.mode="cancelled";s.position=null;}
        if(clock<s.warning && s.mode!=="waiting"){
          // Replay the warning. Damage and living characters' timers belong
          // to the race, even when a later pass redirects this same pulse.
          s.mode="waiting";s.position=null;s.struckAt=null;
          if(this.shopSlot===s)this.shopSlot=null;
        }
        continue;
      }
      if(clock===previous || s.struckAt!==null)continue;
      if(previous<s.warning && clock>=s.warning && storm && s.mode==="waiting"){
        if(onScreen && m.hasGun){
          s.mode="rod";s.position=m.position+SHOP_POLE_OFFSET;this.shopSlot=s;
        }else{
          s.mode="ambient";
          s.position=s.site;
        }
      }
      if(s.mode==="rod" && (!onScreen || !storm || !m.hasGun)){
        s.mode="cancelled";s.position=null;continue;
      }
      if((s.mode==="rod"||s.mode==="ambient") && storm && previous<s.impact && clock>=s.impact){
        s.struckAt=game.elapsed;
        game.orchard.impact(game,s,s.mode==="rod");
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
