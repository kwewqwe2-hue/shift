"use strict";
const {newRun,WeatherCourse,long,step}=require("../tests/simulation.cjs");
const round=n=>Number(n.toFixed(4));

// A fresh race, seed 3, first boat jump, then the street under the six roofs.
// The only other input is a jump two seconds after the thief has stopped.
function wallReplay(viewport=[982,551]) {
  const game=newRun(3,new WeatherCourse()),p=game.player,n=game.target;
  game.course.setViewport(...viewport);
  const events=[],inputs=[];
  let blocked=null,waiting=null,following=false,entered=null;
  let sampledInside=false,crossed=false,sampledWait=false;
  function record(event) {
    const f=game.course.frame(game);
    events.push({event,tick:Math.round(game.elapsed/step),t:round(game.elapsed),
      player:round(p.distance),rival:round(n.distance),speed:round(n.travelSpeed),
      right:round(f.right),rearClearance:round(long.rivalBeyondRight(f,n)),route:n.platform?.kind??"street"});
  }
  while(game.phase==="running" && game.elapsed<75){
    if(waiting!==null && game.elapsed-waiting>=2)following=true;
    if(game.harbour.shouldJump(p,6.35*game.surfacePace(p)) || (following && p.streetBlock)){
      const before=p.verticalSpeed;
      game.jump();
      if(before===0 && p.verticalSpeed>0)inputs.push(Math.round(game.elapsed/step));
    }
    const old=n.obstacleEscape;
    game.step(step,false);
    if(blocked===null && p.streetBlock){blocked=game.elapsed;record("wall");}
    if(blocked===null)continue;
    const f=game.course.frame(game);
    if(!sampledInside && game.elapsed-blocked>=.45){record("running in frame");sampledInside=true;}
    if(!crossed && long.rivalBeyondRight(f,n)>0){record("fully outside");crossed=true;}
    if(old!=="waiting" && n.obstacleEscape==="waiting"){waiting=game.elapsed;record("waiting");}
    if(waiting!==null && !sampledWait && game.elapsed-waiting>=1.5){record("still waiting");sampledWait=true;}
    if(old==="waiting" && n.obstacleEscape!=="waiting")record("resumed");
    if(following && entered===null && n.distance<=f.right){entered=game.elapsed;record("back in frame");}
    if(entered!==null && game.elapsed-entered>=.6){record("running after re-entry");break;}
  }
  return {viewport,inputs,events};
}
if(require.main===module){
  for(const size of [[982,551],[350,780],[844,390]])console.log(JSON.stringify(wallReplay(size),null,2));
}
module.exports={wallReplay};
