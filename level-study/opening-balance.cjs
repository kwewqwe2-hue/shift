"use strict";
// Fixed input replays of the actual default race. No clock, position, item,
// lightning or outcome is injected into a run.
const simulation=require("../tests/simulation.cjs");
const {newRun,WeatherCourse,long,step}=simulation;
const {COURSE,TRACK_LENGTH,CHANNEL,CRANE,terrainAt,runnerLocked,supportElevation,
  visibleBodyHeight,wantsTownJump}=long;
const round=n=>Math.round(n*1000)/1000;
const MARKS=[66,120,141,150,159,168,172,180,300,CRANE.tip,318,COURSE.yard+205,COURSE.road,560];

function runRoute(options={}) {
  const {seed=3,boat=true,roof=false,drain=false,drainDelay=.35,holds=[],shoot=false,
    viewport=[1178,520],finish=Infinity}=options;
  const game=newRun(seed,new WeatherCourse()),course=game.course,p=game.player,r=game.target;
  course.setViewport(...viewport);
  const marks=[{},{}],depth=[{peak:0,deep:0,sum:0,time:0},{peak:0,deep:0,sum:0,time:0}];
  const events=[],cargoWindows=[],rodWindows=[],stuns=[],inputs=[],vis={cargo:false,rod:false};
  const rooms=new Set(),roofs=new Set(),boarded=[];
  let touched=null,drainStart=null,drainEnd=null,holdIndex=0,holdStarted=null,nextShot=0;
  let lastProgress=0, seen=false,oldState="",previousGun=0, oldHare="";
  const rec=(type,more={})=>events.push({type,t:round(game.elapsed),env:round(game.environmentTime),p:round(p.distance),q:round(r.distance),...more});
  function window(key,value,list){
    if(value!==vis[key]){vis[key]=value;list.push({enter:value,t:round(game.elapsed),env:round(game.environmentTime),p:round(p.distance),weather:game.weatherPhase});}
  }
  while(game.phase==="running" && p.distance<finish){
    const pace=6.35*game.surfacePace(p);
    const boarding=Array.isArray(boat)?boat[Math.min(game.laps,boat.length-1)]:boat;
    if(p.streetBlock||p.blockedBy||(boarding&&game.harbour.shouldJump(p,pace))||(roof&&wantsTownJump(game,p,pace))){
      const before=p.verticalSpeed;
      game.jump();
      if(p.verticalSpeed>0 && before===0)inputs.push({t:round(game.elapsed),action:"jump"});
    }
    if(touched===null&&course.poolDepth(p.distance)>.18 && p.height<.15)touched=game.elapsed;
    if(drain && touched!==null && drainStart===null && game.elapsed>=touched+drainDelay){drainStart=game.elapsed;rec("slope-press");}
    if(drainStart!==null && drainEnd===null && game.environmentTime<=10.99){drainEnd=game.elapsed;rec("slope-release");}
    const plan=holds[holdIndex];
    if(plan && holdStarted===null && p.distance>=plan.at){holdStarted=game.elapsed;rec("press");}
    if(holdStarted!==null && (game.environmentTime<=plan.to || game.elapsed>=holdStarted+plan.seconds)){
      holdStarted=null;holdIndex++;rec("release");
    }
    if(shoot&&p.gunAmmo&&terrainAt(p.distance)==="road"&&game.elapsed>=nextShot&&!runnerLocked(p,game.elapsed)&&!runnerLocked(r,game.elapsed)&&game.gap>0&&game.gap<23){
      while(game.heldItem!=="gun")game.cycleItem();
      if(game.throwStone(r.distance+r.travelSpeed*game.gap/42,supportElevation(r)+r.height+visibleBodyHeight(r)*.52)){
        rec("fire", {rounds:p.gunAmmo});nextShot=game.elapsed+1.1;
      }
    }
    const old=[p.distance,r.distance], ps=p.stunUntil, qs=r.stunUntil, oldBoat=p.boat, animalCount=p.animals.length;
    game.step(step,holdStarted!==null||(drainStart!==null&&drainEnd===null));
    if(p.boat && !oldBoat)boarded.push({lap:game.laps+1,t:round(game.elapsed),id:p.boat.id});
    if(p.animals.length>animalCount)rec("pick-animal",{species:p.animals[0].species,lap:game.laps+1});
    if(game.laps===0){
      const inside=long.insideHouse(p);
      if(inside)rooms.add(inside.sign);
      if(p.platform?.kind==="roof")roofs.add(p.platform.sign);
    }
    for(const [i,who] of [p,r].entries()) {
      if(who.distance>=CHANNEL.start&&who.distance<=CHANNEL.end){
        const d=course.poolDepth(who.distance);depth[i].peak=Math.max(depth[i].peak,d);
        depth[i].deep+=d>=.60?step:0;depth[i].time+=step;depth[i].sum+=d*step;
      }
      const lap=Math.floor(who.distance/TRACK_LENGTH);
      for(const k of MARKS){
        const d=(k===TRACK_LENGTH?lap-1:lap)*TRACK_LENGTH+k;
        if(d>0&&old[i]<d&&who.distance>=d&&!marks[i][d]){
          marks[i][d]={t:round(game.elapsed),env:round(game.environmentTime),sky:game.weatherPhase,
            gap:round(game.gap),water:round(course.poolDepth(who.distance)),pebbles:p.pebbles};
        }
      }
    }
    if(ps<p.stunUntil || qs<r.stunUntil)stuns.push({who:ps<p.stunUntil?"player":"rival",t:round(game.elapsed),cause:ps<p.stunUntil?p.stunCause:r.stunCause,x:round(ps<p.stunUntil?p.distance:r.distance)});
    const frame=course.frame(game), oldCargo=lastProgress;lastProgress=course.exposure.value;
    window("cargo",game.port.suspended.inView,cargoWindows);
    window("rod",long.shopOnScreen(frame,game.port.merchant),rodWindows);
    if(oldCargo<2.5&&lastProgress>=2.5)rec("detach");
    if(oldCargo<3.5-1e-7&&lastProgress>=3.5-1e-7)rec("land");
    const hare=game.meadow.animals[0];
    if(hare.state!==oldHare){if(game.laps===0)rec("hare-"+hare.state);oldHare=hare.state;}
    if(!seen && game.weatherPhase==="rain"){seen=true;rec("first-rain");}
    const slot=course.shopSlot, key=slot?slot.warning+":"+slot.mode+":"+slot.struckAt:"";
    if(key!==oldState){if(slot)rec("rod-"+slot.mode,{pulse:round(slot.warning),strike:slot.struckAt});oldState=key;}
    if(p.gunAmmo>previousGun)rec("gun",{lap:game.laps+1});
    previousGun=p.gunAmmo;
    if(game.weatherPhase==="storm"&&(game.waves.active.length||game.waves.pace(p,game.elapsed)!==1))throw Error("Storm sea produced a playable wave");
  }
  return {seed,viewport,boat,roof,drain,holds,phase:game.phase,t:round(game.elapsed),p:round(p.distance),
    q:round(r.distance),lap:game.laps,gunTaken:!game.port.merchant.hasGun,
    marks,depth:depth.map(d=>({max:round(d.peak),deepSeconds:round(d.deep),mean:round(d.sum/(d.time||1))})),
    events,cargoWindows,rodWindows,stuns,inputs,boarded,rooms:[...rooms],roofs:[...roofs]};
}

function summary(route) {
  const checkpoints=[66,141,159,168,180,300,CRANE.tip,COURSE.yard+205,560,874.25,1083,1120];
  const passes=Object.fromEntries(checkpoints.filter(x=>route.marks[0][x]).map(x=>[x,route.marks[0][x]]));
  return {seed:route.seed,end:[route.phase,route.t,route.p],depth:route.depth,passes,
    rivalChannel:[route.marks[1][141],route.marks[1][159]],boarded:route.boarded,
    rooms:route.rooms,roofs:route.roofs,events:route.events,cargoWindows:route.cargoWindows,
    rodWindows:route.rodWindows,stuns:route.stuns};
}

function openingThrows(samples,classic){
  const result={runs:samples,clicks:0,stones:0,animals:0,caughtBefore62:0};
  const model=classic?simulation:long;
  for(let seed=1;seed<=samples;seed++){
    const g=newRun(seed,classic?null:new WeatherCourse());
    let nextClick=0;
    while(g.phase==="running"&&g.player.distance<62){
      if(g.elapsed+1e-8>=nextClick){
        const item=g.heldItem, r=g.target;
        result.clicks++;
        if(g.throwStone(r.distance,model.supportElevation(r)+r.height+model.visibleBodyHeight(r)*.5)){
          if(item==="stone")result.stones++;
          if(item==="animal")result.animals++;
        }
        nextClick+=.5;
      }
      g.step(step,false);
    }
    if(g.phase==="caught"&&g.player.distance<62)result.caughtBefore62++;
  }
  return result;
}

function survey(count,startSeed){
  for(const [route,options] of Object.entries({boat:{},swim:{boat:false},roof:{roof:true}})){
    const report=[];
    for(let seed=startSeed;seed<startSeed+count;seed++){
      const a=runRoute({seed,...options,finish:1120}),m=a.marks[0];
      report.push({seed,crane:m[CRANE.tip]?.t,firstMarket:m[523]?.t,firstLap:m[560]?.t,
        secondMarket:m[1083]?.t,secondLap:m[1120]?.t,phase:a.phase});
    }
    console.log(route,JSON.stringify(report));
  }
}
if(require.main===module){
  if(process.argv[2]==="--survey")survey(Number(process.argv[3])||6,Number(process.argv[4])||201);
  else{
    const samples=Number(process.argv[2])||64;
    for(const [name,opts] of Object.entries({boat:{},swim:{boat:false},roof:{roof:true,finish:560},
      drain:{drain:true,finish:560},market:{drain:true,holds:[{at:1000,seconds:2.15}],shoot:true},
      hoist:{boat:[false,true],holds:[{at:546,seconds:15}],finish:885}})){
      console.log(name,JSON.stringify(summary(runRoute(opts))));
    }
    console.log("openingThrows",JSON.stringify({original:openingThrows(samples,true),long:openingThrows(samples,false)}));
  }
}
module.exports={runRoute,summary,openingThrows};
