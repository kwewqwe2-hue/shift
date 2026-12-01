"use strict";

// Godot supplies viewport, elapsed time and physical input. Movement and
// every weather interaction stay in the shared Chase / WeatherCourse model.
class EngineMatch {
  constructor() {
    this.atlas = null;
    this.game = null;
    this.width = 1120;
    this.height = 630;
    this.aim = null;
    this.sounds = [];
    this.accumulator = 0;
    this.seed = null;
    this.mode = "title";
    this.reverse = false;
  }

  resources() {
    this.atlas = globalThis.RobberyAtlas;
    const ui = Object.fromEntries(Object.entries(this.atlas.assets).filter(([id]) =>
      id.startsWith("ui.") || id.startsWith("opening.logo") || id === "item.slingshot"));
    return {images:this.atlas.images, ui, soundBank:globalThis.RobberySoundBank};
  }

  init(options) {
    this.seed = options.seed ?? null;
    let random = Math.random;
    if (this.seed !== null) {
      let state = this.seed >>> 0;
      random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      };
    }
    this.game = new Chase(random, new WeatherCourse());
    this.opening = new RobberyOpening();
    this.mode = "title";
    this.reverse = false;
    this.aim = null;
    this.sounds = [];
    this.accumulator = 0;
    this.resultAge = 0;
    this.resize(options);
    return this.summary();
  }

  resize({width, height, hudBottom, flagPixels}) {
    if (width > 0 && height > 0) {
      this.width = width; this.height = height;
      this.game.course.setViewport(width, height);
    }
    if (Number.isFinite(hudBottom)) this.game.course.hudBottom = hudBottom;
    this.game.course.flagPixels = Number.isFinite(flagPixels) ? Math.max(52, flagPixels) : (this.game.course.flagPixels ?? 52);
    return null;
  }

  beginRace() {
    this.reverse = false;
    this.aim = null;
    this.accumulator = 0;
    this.resultAge = 0;
    this.game.start();
    this.mode = "running";
  }

  input(action) {
    const g = this.game;
    if (action.type === "release") { this.reverse = false; g.setCrouching(false); this.aim = null; this.lastHum = null; return null; }
    if (action.type === "start" && this.mode === "title") {
      this.opening.begin(g.course.frame(g)); this.mode = "intro"; this.sounds = []; this.lastHum = null;
      return this.mode;
    }
    if (action.type === "retry" && this.mode === "result") { this.beginRace(); return this.mode; }
    if (this.mode !== "running") return this.mode;
    switch (action.type) {
      case "jump": g.jump(); break;
      case "rewind": this.reverse = !!action.down; break;
      case "crouch": g.setCrouching(!!action.down); break;
      case "cycle": g.cycleItem(); break;
      case "aim": this.aim = action.x == null ? null : {x:action.x, y:action.y}; this.aimAt = g.elapsed; break;
      case "throw": {
        const f = g.course.frame(g);
        g.throwStone(f.left + action.x / f.scale, f.elevation + (f.ground - action.y) / f.scale,
          Math.max(.34, 9 / f.scale));
        break;
      }
    }
    return this.mode;
  }

  advance(dt) {
    if (this.mode === "title" || this.mode === "intro") {
      const o = this.opening, title = this.mode === "title", before = o.actionTime;
      const done = o.advance(Math.min(.1, dt));
      const hum = o.pose().hum;
      if (hum && hum.start !== this.lastHum) {
        this.sounds.push([hum.pitch, hum.end, Math.max(.04, hum.duration - hum.age), "hum"]);
        this.lastHum = hum.start;
      }
      if (!title) for (const [at, pitch, end, length, type] of BUSH_SOUNDS) {
        if (before < at && at <= o.actionTime) this.sounds.push([pitch, end, length, type]);
      }
      if (done) this.beginRace();
      return;
    }
    if (this.mode !== "running") {
      if (this.mode === "result") this.resultAge += dt;
      return;
    }
    this.accumulator += Math.min(Math.max(0, dt), this.game.timeLeft);
    const step = 1 / 120;
    while (this.accumulator + 1e-12 >= step && this.game.phase === "running") {
      this.game.step(step, this.reverse);
      this.accumulator -= step;
    }
    if (this.game.phase !== "running") {
      this.mode = "result"; this.reverse = false; this.aim = null; this.accumulator = 0;
    }
  }

  hud() {
    const g=this.game, p=g.player, terrain=terrainAt(p.distance);
    const local=g.course.localTime(g.environmentTime), sky=g.weatherPhase;
    const item=g.heldItem, animal=p.animals[0]?.species === "hare" ? "Hare" : "Hedgehog";
    const held=item==="sling" ? "Slingshot" : item==="gun" ? "Stun gun ×"+p.gunAmmo : item==="animal" ? animal+" ×1" :
      item==="stone" ? "Pebbles ×"+p.pebbles : "Empty";
    const surface=g.course.poolDepth(p.distance), crest=g.waves.at(p), house=houseAt(p.distance);
    let feedback="";
    if(p.boat)feedback=(p.boat.burningAt===null?"Hull ":"Hull on fire ")+p.boat.hp+" / "+HULL_HP;
    else if(isSwimming(p))feedback="Swimming";
    else if((terrain==="grass"||terrain==="slope") && surface>.12)
      feedback=(p.height<.15?"Floodwater":"Downhill")+"  "+p.travelSpeed.toFixed(2)+" m/s";
    const status=runnerLocked(p,g.elapsed)?(p.stunUntil>g.elapsed?"Stunned":"Getting up"):item==="sling"&&g.port.playerSlingAim?"Aiming":
      g.throwCooldown>0?(Math.ceil(g.throwCooldown*10)/10).toFixed(1)+" s":"";
    return {
      weather:sky, weatherLabel:{clear:"Clear",rain:"Rain",storm:"Storm",wind:"Gale",after:"After rain"}[sky],
      weatherSeconds:Math.floor(local), weatherAngle:2*Math.PI*local/g.course.sky.period,
      timeAngle:2*Math.PI*g.timeLeft/g.duration, time:Math.ceil(g.timeLeft),
      gap:Math.abs(g.gap).toFixed(1), gapSigned:g.gap, item, held, canCycle:g.items().length>1,
      jump:crest?(crest.direction>0?"Surf":"Clear wave"):p.streetBlock?"Vault":"Jump",
      status, shield:!!p.shield, feedback, hint:g.course.hint(g), rewinding:g.rewinding,
      clockReversing:g.rewinding && g.environmentTime > 0, crouching:!!p.crouchHeld,
      region:!townContains(p.distance)?"":house?house.sign+" · "+(insideHouse(p)?"Inside":"Roof"):
        p.platform?.kind==="deck"?"Timber walkway":"Old Harbour",
      caught:g.phase==="caught"
    };
  }

  summary() {
    const g=this.game;
    return {mode:this.mode, phase:g.phase, elapsed:g.elapsed, environment:g.environmentTime,
      distance:g.player.distance, rival:g.target.distance, height:g.player.height,
      pebbles:g.player.pebbles, left:g.timeLeft, rate:g.course.rewindRate, track:TRACK_LENGTH};
  }

  frame(options) {
    this.advance(options.dt || 0);
    const g=this.game, opening=this.mode==="title"||this.mode==="intro";
    const pose=opening?this.opening.pose():null;
    const base=g.course.frame(g), camera=pose?openingCamera(base,pose):base;
    const aim = this.aim ? {x:this.aim.x / this.width, y:this.aim.y / this.height} : null;
    const artOptions={stage:this.mode,aim,aimAge:g.elapsed-(this.aimAt??-Infinity),
      title:this.mode==="title",elapsed:g.elapsed,openingTime:this.opening.time,
      openingIdle:this.opening.idle,rewinding:g.rewinding,resultAge:this.resultAge};
    const commands=RobberyArt.buildFrame(g,camera,pose,this.atlas,artOptions);
    const sounds=this.sounds;this.sounds=[];
    return {mode:this.mode,hud:this.hud(),commands,sounds,marks:g.audioMarks};
  }
}
globalThis.ShiftGame = new EngineMatch();

