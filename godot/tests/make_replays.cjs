// Record normal web-player inputs and sparse reference positions. Run from the Godot source tree.
const fs=require("node:fs"),path=require("node:path");
const root=process.argv[2] || path.resolve(__dirname,"../..");
const {long}=require(path.join(root,"tests/simulation.cjs"));
const {runRoute}=require(path.join(root,"level-study/opening-balance.cjs"));
const {wallReplay}=require(path.join(root,"level-study/obstacle-replay.cjs"));
const proto=long.Chase.prototype,stepSeconds=1/120;
const original=Object.fromEntries(["jump","step","cycleItem","throwStone"].map(n=>[n,proto[n]]));
let tape;
function event(game,type,more={}){tape.inputs.push({tick:Math.round(game.elapsed/stepSeconds),type,...more});}
function sample(g){return {tick:Math.round(g.elapsed/stepSeconds),p:g.player.distance,r:g.target.distance,e:g.environmentTime,
  speed:g.target.travelSpeed,pebbles:g.player.pebbles,ammo:g.player.gunAmmo,weather:g.weatherPhase,phase:g.phase};}
proto.jump=function(){const v=this.player.verticalSpeed;original.jump.call(this);
  if(this.player.verticalSpeed>0&&this.player.verticalSpeed!==v)event(this,"jump");};
proto.cycleItem=function(){event(this,"cycle");return original.cycleItem.call(this);};
proto.throwStone=function(x,y,...rest){const fires=original.throwStone.call(this,x,y,...rest);
  if(fires)event(this,"throw",{world:[x,y]});return fires;};
proto.step=function(dt,reverse){if(Boolean(reverse)!==tape.held){tape.held=Boolean(reverse);event(this,"rewind",{down:tape.held});}
  original.step.call(this,dt,reverse);tape.all.push(sample(this));};
const cases=[];
for(const viewport of [[982,551],[350,780]]) for(const route of ["wall","market"]){
  tape={inputs:[],all:[],held:false};
  const run=route==="wall"?wallReplay(viewport):
    runRoute({seed:3,viewport,drain:true,holds:[{at:1000,seconds:2.15}],shoot:true});
  const ticks=new Set([1,tape.all.at(-1).tick]);
  for(const a of tape.all)if(a.tick%1200===0)ticks.add(a.tick);
  for(const a of run.events)ticks.add(a.tick ?? Math.round(a.t*120));
  cases.push({route,seed:3,viewport,inputs:tape.inputs,samples:tape.all.filter(a=>ticks.has(a.tick))});
}
const out=path.join(__dirname,"replays.json");fs.writeFileSync(out,JSON.stringify(cases));
console.log(cases.map(c=>[c.route,c.viewport,c.inputs.length,c.samples.at(-1).tick,c.samples.at(-1).phase]));

