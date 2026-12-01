// Loaded only by engine verification scripts. Replays use ordinary jump, rewind,
// item selection and screen-space throwing. The model starts from a fresh title.
ShiftGame.beginTape=function(tape){
  this.init({seed:tape.seed,width:tape.viewport[0],height:tape.viewport[1],flagPixels:tape.flagPixels});
  this.input({type:"start"});
  while(this.mode==="intro")this.advance(1/120);
  this.replayTape=tape;this.replayTick=0;this.replayIndex=0;
  return this.summary();
};

ShiftGame.passiveRace=function(){
  this.input({type:"retry"});
  const fresh=this.summary();
  for(let i=0;i<28801 && this.mode==="running";i++)this.advance(1/120);
  const finished=this.summary();
  this.input({type:"retry"});
  return {fresh,finished,next:this.summary()};
};
ShiftGame.through=function(end){
  const inputs=this.replayTape.inputs,g=this.game,step=1/120;
  while(this.replayTick<end && this.mode==="running"){
    while(this.replayIndex<inputs.length&&inputs[this.replayIndex].tick===this.replayTick){
      const a=inputs[this.replayIndex++];
      if(a.type==="throw"){
        const f=g.course.frame(g);
        this.input({type:"throw",x:(a.world[0]-f.left)*f.scale,y:f.ground-(a.world[1]-f.elevation)*f.scale});
      }else this.input(a);
    }
    this.advance(step);this.replayTick++;
  }
  return {tick:this.replayTick,p:g.player.distance,r:g.target.distance,e:g.environmentTime,speed:g.target.travelSpeed,
      pebbles:g.player.pebbles,ammo:g.player.gunAmmo,weather:g.weatherPhase,phase:g.phase};
};

