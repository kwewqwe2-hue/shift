"use strict";

const OPENING_END = 7.65;
const AMBUSH_BUSH = -4.35;
const IMPACT_BEATS = [2.24, 2.70, 2.87, 3.42];
const STROLL_SPEED=1.8;
const STROLL_ANCHOR=.34;
const HUM_PERIOD = 2.65;
const HUM_NOTES = [
  [.08,329,349,.25], [.40,392,392,.17], [.65,349,349,.20], [.94,494,440,.40]
];
const cueProgress = (t, a, b) => Math.max(0, Math.min(1, (t-a)/(b-a)));
const blendPose = (a,b,u) => a+(b-a)*u;

// The face, floating note and synthesizer all sample this same syllable.
function humAt(time,loop) {
  const phraseStart=loop?Math.floor(time/HUM_PERIOD)*HUM_PERIOD:0;
  for(const [offset,pitch,end,duration] of HUM_NOTES) {
    const start=phraseStart+offset, age=time-start;
    if(age>=0 && age<duration){
      const strength=Math.min(1,age/.035,(duration-age)/.055);
      return {start,age,pitch,end,duration,strength};
    }
  }
  return null;
}

// Cubic endpoint tangents are in world metres per second, like the chase.
function departing(t, begin, from, to, finalSpeed) {
  const u=cueProgress(t,begin,OPENING_END), span=OPENING_END-begin;
  return blendPose(from,to,u*u*(3-2*u)) + finalSpeed*span*u*u*(u-1);
}

class RobberyOpening {
  constructor() { this.mode="title";this.idle=0;this.time=0;this.origin=0;this.approach=1.65; }
  get idleX() { return this.idle*STROLL_SPEED; }
  get actionTime(){return this.mode==="title"?0:this.time-this.approach+1.65;}
  begin(frame={width:1000,height:600}) {
    if(this.mode!=="title")return false;
    const scale=strollScale(frame),distance=(1-STROLL_ANCHOR)*frame.width/scale+1.70;
    this.origin=this.idleX+distance-AMBUSH_BUSH;
    this.approach=(distance-1.05)/STROLL_SPEED;
    this.mode="intro";this.time=0;
    return true;
  }
  advance(dt) {
    if(this.mode==="title")this.idle+=dt;
    else this.time=Math.min(this.approach+OPENING_END-1.65,this.time+dt);
    return this.mode==="intro" && this.time>=this.approach+OPENING_END-1.65;
  }
  pose() {
    const t=this.actionTime,b=this.origin+AMBUSH_BUSH;
    const title=this.mode==="title",hum=title?humAt(this.idle,true):t<1.45?humAt(this.time,true):null;
    const walked=this.idleX+(title?0:Math.min(this.time,this.approach)*STROLL_SPEED);
    const p={x:walked,visible:true,gait:walked*4.7,walk:1,tilt:0,sink:0,crouch:0,face:"hum",mouth:hum?.strength??0,bag:true,groundShadow:true};
    const q={x:b,visible:false,walk:0,tilt:0,sink:0,crouch:0,face:"smug",bag:false,groundShadow:true};
    const view={p,q,t,isTitle:title,origin:this.origin,bushX:b,walked,close:1,scuffle:0,tug:0,anger:0,walkClock:this.idle+this.time,hum};
    if(title)return view;
    if(t<1.65) {
      p.x=walked;
    } else if(t<2.16) {
      const pull=cueProgress(t,1.65,2.16);
      p.x=blendPose(b-1.05,b-.40,smoothProgress(pull));
      p.tilt=.89*smoothProgress(pull);p.sink=.42*pull;p.face="shock";
      p.visible=pull<.84;
      view.tug=pull;
    } else {
      p.visible=false;p.bag=false;p.x=b+.11;
    }
    for(const beat of IMPACT_BEATS){
      const age=t-beat;
      if(age>=0&&age<.40)view.scuffle+=Math.sin(age*38)*Math.exp(-age*8);
    }
    if(t>=3.83) {
      q.visible=true;q.bag=true;
      const peek=smoothProgress(cueProgress(t,3.83,4.20));
      q.x=b+.38;q.sink=1.34*(1-peek);q.crouch=.14;
      if(t>=4.43) {
        q.x=departing(t,4.43,b+.38,this.origin+9.8,RIVAL_PACE);
        q.sink*=1-smoothProgress(cueProgress(t,4.43,4.92));
        q.crouch*=1-smoothProgress(cueProgress(t,4.43,4.92));
        q.face=t<5.85?"smug":null;
      }
    }
    // An empty beat at the bush separates the getaway from the recovery.
    if(t>=5.53) {
      p.visible=true;p.bag=false;p.walk=0;p.gait=undefined;
      const up=smoothProgress(cueProgress(t,5.53,6.28));
      p.x=b+.30+.62*up;p.sink=.50*(1-up);p.crouch=.92*(1-up);p.tilt=.37*(1-up);
      p.plant=1-up;
      p.face="angry";view.anger=Math.sin(Math.PI*cueProgress(t,5.94,6.65));
      if(t>=6.40) {
        p.x=departing(t,6.40,b+.92,this.origin,6.35);
        if(t>7.12)p.face=null;
      }
    }
    view.close=1-smoothProgress(cueProgress(t,5.5,7.50));
    return view;
  }
}

function strollScale(frame){
  return Math.min(frame.height/5.7,frame.width/(frame.width<550?10.8:17.3));
}
function openingCamera(frame,pose) {
  const closeScale=strollScale(frame);
  const scale=blendPose(frame.scale,closeScale,pose.close);
  const focus=pose.isTitle?pose.p.x:Math.min(pose.p.x,pose.bushX-1.05);
  const closeLeft=focus-frame.width/closeScale*STROLL_ANCHOR;
  const left=blendPose(frame.left+pose.p.x,closeLeft,pose.close);
  return {...frame,left,right:left+frame.width/scale,scale,
    elevation:blendPose(landElevation(pose.p.x-pose.origin),0,pose.close)};
}

function drawMoneybag(ctx,x,y,sway=0) {
  ctx.save();ctx.translate(x,y);ctx.rotate(sway);
  // Teal double knot and a four-point coin stamp stay with the same bag.
  ctx.beginPath();ctx.moveTo(-.13,-.42);ctx.bezierCurveTo(-.43,-.29,-.61,.15,-.44,.34);
  ctx.bezierCurveTo(-.32,.52,.22,.50,.32,.28);ctx.bezierCurveTo(.44,.02,.15,-.28,.08,-.41);ctx.closePath();
  ctx.fillStyle="#e0a649";ctx.fill();ctx.strokeStyle="#6b472c";ctx.lineWidth=.045;ctx.stroke();
  polygon(ctx,[[-.14,-.42],[-.25,-.65],[-.08,-.61],[0,-.70],[.12,-.58],[.21,-.63],[.08,-.41]],"#bb803b");
  stroke(ctx,[[-.16,-.43],[.11,-.40],[.22,-.35],[.13,-.21]],"#285b51",.074);
  stroke(ctx,[[.13,-.39],[.32,-.35],[.42,-.45]],"#285b51",.052);
  polygon(ctx,[[-.06,-.23],[.015,-.07],[.16,.01],[.005,.09],[-.07,.26],[-.15,.10],[-.29,.025],[-.14,-.06]],"#78532e");
  oval(ctx,-.063,.015,.052,.052,"#f5cc79");ctx.restore();
}

function drawHedge(scene,shake=0) {
  const {ctx,scale}=scene;
  const mid=scene.left+scene.width/(2*scale),b=nearestOnTrack(AMBUSH_BUSH,mid),x=scene.toX(b);
  if(x < -2*scale || x>scene.width+2*scale)return;
  ctx.save();ctx.translate(x,scene.toY(landElevation(b)));ctx.scale(scale,scale);
  ctx.transform(1,0,.13*shake,1,0,0);ctx.translate(.14*shake,0);
  oval(ctx,0,.015,1.35,.12,"#54623c55");
  for(const [lx,ly,rx,ry,c] of [[-.81,-.37,.47,.38,"#526f50"],[-.56,-.66,.57,.54,"#648057"],
    [.06,-.83,.67,.62,"#69875b"],[.71,-.58,.55,.48,"#607d52"],[.85,-.31,.48,.32,"#54744b"],
    [-.38,-.30,.79,.36,"#56764d"],[.29,-.41,.61,.46,"#5e7f50"]])oval(ctx,lx,ly,rx,ry,c);
  for(const [lx,ly] of [[-.96,-.50],[-.51,-.89],[.05,-1.15],[.58,-.79],[.86,-.57],[-.17,-.52]]){
    stroke(ctx,[[lx-.07,ly+.04],[lx,ly],[lx+.08,ly-.01]],"#92a46a",.042);
  }
  ctx.restore();
}

function drawOpeningActors(scene,game,v) {
  const {ctx,scale}=scene;
  const breeze=1-smoothProgress(cueProgress(v.t,0,1.5));
  if(breeze>0){
    ctx.save();ctx.globalAlpha=.48*breeze;
    const shift=v.walkClock*.52,spacing=1.61;
    for(let i=Math.floor((scene.left+shift)/spacing);i*spacing-shift<scene.left+scene.width/scale+1;i++){
      const d=i*spacing-shift,x=scene.toX(d),y=scene.toY(landElevation(d))+scale*(.23+.16*noise(i+71));
      stroke(ctx,[[x-.09*scale,y],[x,y+.026*scale],[x+.063*scale,y-.043*scale]],"#6d8452",Math.max(1,scale*.024));
    }
    ctx.restore();
  }
  function actor(p,player) {
    if(!p.visible)return;
    const r={...(player?game.player:game.target),distance:p.x,crouch:p.crouch};
    const x=scene.toX(p.x), y=scene.toY(landElevation(p.x));
    oval(ctx,x,y+1,scale*.44,scale*.062,"#2b3a3048");
    ctx.save();ctx.beginPath();ctx.rect(x-3*scale,y-3.3*scale,6*scale,3.3*scale+1);ctx.clip();
    ctx.translate(x,y+p.sink*scale);ctx.rotate(p.tilt);
    drawRunner(ctx,r,0,0,scale,player,true,0,false,game.duration,p);ctx.restore();
  }
  actor(v.q,false);actor(v.p,true);
  drawHedge(scene,v.scuffle+Math.sin(v.tug*Math.PI)*.8);
  const bx=scene.toX(AMBUSH_BUSH),by=scene.toY(landElevation(AMBUSH_BUSH));
  if(v.tug>.34 && v.tug<.98) {
    const u=cueProgress(v.tug,.34,.98);
    ctx.save();ctx.translate(bx,by);ctx.scale(scale,scale);
    stroke(ctx,[[-.88,-.43],[-1.17+.33*u,-.27],[-1.58+.7*u,-.46+.22*u]],"#37483a",.12);
    stroke(ctx,[[-1.50+.6*u,-.43],[-1.70+.77*u,-.43]],"#293e32",.10);
    stroke(ctx,[[-.95,-.63],[-1.25+.42*u,-.73],[-1.45+.52*u,-.64]],"#2b6055",.042);
    ctx.restore();
  }
  if(v.p.plant>.02) {
    const x=scene.toX(v.p.x), y=scene.toY(landElevation(v.p.x)), reach=v.p.plant;
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    stroke(ctx,[[.08,-.78],[.42,-.47],[.58+.20*reach,-.055]],"#bb8667",.095);
    stroke(ctx,[[.56+.20*reach,-.055],[.73+.20*reach,-.04]],"#ae785e",.08);ctx.restore();
  }
  if(v.hum){
    const x=scene.toX(v.p.x+.45),y=scene.toY(landElevation(v.p.x)+1.86);
    const rise=v.hum.age/v.hum.duration;
    ctx.save();ctx.translate(x+scale*rise*.42,y-scale*rise*.32);ctx.globalAlpha=v.hum.strength;
    ctx.fillStyle="#344f40";ctx.font=`bold ${Math.max(16,scale*.37)}px Georgia,serif`;ctx.fillText("♪",0,0);ctx.restore();
  }
  for(const [i,beat] of IMPACT_BEATS.entries()){
    const age=v.t-beat;if(age<0||age>.50)continue;
    ctx.save();ctx.translate(bx,by);ctx.scale(scale,scale);ctx.globalAlpha=1-age/.50;
    for(let k=0;k<6;k++){
      const a=(k+1)*.41+i*.2, d=age*3;
      const x=Math.cos(a)*(.85+d), y=-1.05-Math.sin(a)*(.25+d)+age*age*1.6;
      if(k%2)oval(ctx,x,y,.08,.042,"#6b824a");
      else polygon(ctx,[[x,y-.14],[x+.045,y-.04],[x+.14,y],[x+.045,y+.04],[x,y+.14],[x-.035,y+.04],[x-.14,y],[x-.035,y-.035]],"#d28a40");
    }
    if(i!==2){ctx.fillStyle="#694b32";ctx.font='bold .42px "Microsoft YaHei",sans-serif';ctx.textAlign="center";
      ctx.fillText(["Ding!","Clink!","","Clatter!"][i],(i%2?.57:-.50),-1.78-age*.8);}
    ctx.restore();
  }
  if(v.anger>.05){const x=scene.toX(v.p.x-.22),y=scene.toY(landElevation(v.p.x)+2.03);
    ctx.save();ctx.globalAlpha=v.anger;stroke(ctx,[[x-scale*.17,y],[x-scale*.09,y+scale*.04],[x-scale*.1,y+scale*.15]],"#b5492d",Math.max(2,scale*.05));
    stroke(ctx,[[x+scale*.05,y-scale*.11],[x+scale*.04,y],[x+scale*.14,y+scale*.02]],"#b5492d",Math.max(2,scale*.05));ctx.restore();}
}

const BUSH_SOUNDS = [
  [1.74,230,54,.16,"sawtooth"], [2.24,960,580,.12,"sine"], [2.70,482,290,.11,"triangle"],
  [2.87,1180,660,.16,"sine"], [3.42,205,55,.21,"triangle"], [3.49,760,460,.13,"sine"]
];

class OpeningSound {
  constructor() {
    this.sounding=new Map();
    this.lastHumStart=null;
  }
  unlock() {
    try {
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)return;
      this.ctx??=new Audio();
      if(this.ctx.state!=="running")this.ctx.resume().catch(()=>{});
    } catch { /* The visual animation also carries every cue. */ }
  }
  silence() {
    for(const [osc,gain] of this.sounding){
      gain.disconnect();
      osc.stop();
    }
    this.sounding.clear();
    this.lastHumStart=null;
  }
  finish() {
    this.silence();
    if(this.ctx)this.ctx.close().catch(()=>{});
    this.ctx=null;
  }
  play(hum,before,now) {
    const ctx=this.ctx;
    if(!ctx||ctx.state!=="running")return;
    try {
      if(hum && hum.start!==this.lastHumStart){
        this.lastHumStart=hum.start;
        // A newly audible tab joins the current note for its remaining time.
        const pitch=hum.pitch*Math.pow(hum.end/hum.pitch,hum.age/hum.duration);
        this.tone(ctx,pitch,hum.end,hum.duration-hum.age,"hum");
      }
      for(const [at,pitch,end,length,timbre] of BUSH_SOUNDS){
        if(before<at && at<=now)this.tone(ctx,pitch,end,length,timbre);
      }
    } catch {
      this.silence();
      this.ctx=null;
    }
  }
  tone(ctx,pitch,end,length,timbre) {
    const osc=ctx.createOscillator(), gain=ctx.createGain(), now=ctx.currentTime;
    const hum=timbre==="hum",voice=hum?ctx.createBiquadFilter():null;
    osc.type=hum?"triangle":timbre;
    osc.frequency.setValueAtTime(pitch,now);
    osc.frequency.exponentialRampToValueAtTime(end,now+length);
    const volume=timbre==="sawtooth"?.028:hum?.12:.08;
    gain.gain.setValueAtTime(.001,now);
    gain.gain.exponentialRampToValueAtTime(volume,now+Math.min(hum?.05:.018,length/2));
    gain.gain.exponentialRampToValueAtTime(.001,now+length);
    if(voice){
      voice.type="lowpass";voice.frequency.value=800;voice.Q.value=1;
      osc.connect(voice);voice.connect(gain);
    } else osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended=()=>{this.sounding.delete(osc);osc.disconnect();voice?.disconnect();gain.disconnect();};
    osc.start(now);osc.stop(now+length+.01);
    this.sounding.set(osc,gain);
  }
}
