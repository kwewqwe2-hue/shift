"use strict";

const chase = new Chase(Math.random,new WeatherCourse(RobberyAtlas));
const canvas = document.getElementById("scene");
const scene = new ArtScene(canvas,chase,RobberyAtlas);
const panel = document.getElementById("panel");
const startButton = document.getElementById("start");
const jumpButton = document.getElementById("jump");
const jumpLabel = jumpButton.querySelector("span");
const guardCharge = document.getElementById("guard-charge");
const rewindButton = document.getElementById("rewind");
const crouchButton = document.getElementById("crouch");
const gapOutput = document.getElementById("gap");
const portRoute = document.getElementById("port-route");
const weatherClock = document.getElementById("weather-clock");
const roundTime = document.getElementById("round-time");
const forecast = [...weatherClock.querySelectorAll("[data-phase]")];
const throwState = document.getElementById("throw-state");
const heldButton = document.getElementById("held-item");
const wetFill = document.getElementById("wet-fill");
const wetValue = document.getElementById("wet-value");
const surface = document.getElementById("surface");
const surfaceLabel = document.getElementById("surface-label");
const notice = document.getElementById("notice");
const titleCard=document.getElementById("opening-title");
const controls=document.querySelector(".actions");
const raceHud=document.getElementById("race-hud");
const weatherSecond=document.getElementById("weather-second");
const opening=new RobberyOpening();
const openingSound=new OpeningSound();
const raceAudio=new RaceAudio();
let raceNeedsGesture=true;
let stageMode="title";
function showScreen(next) {
  stageMode=next;document.body.dataset.screen=next;
  titleCard.hidden=next!=="title";
  panel.hidden=next!=="result";
  raceHud.hidden=controls.hidden=next!=="running";
  if(next!=="running"){surface.hidden=true;notice.hidden=true;}
  if(next==="running"||next==="result")raceAudio.update(stageMode,chase);
}
const clockKey=`The green hand follows the ${chase.course.sky.period}-second weather cycle. The orange hand shows time left in the ${chase.duration}-second race.`;
weatherClock.title=clockKey;
weatherClock.setAttribute("aria-label",clockKey);
weatherClock.classList.add("cyclic");
const gapPanel=gapOutput.closest(".position-readout");
// Use measured labels, including long items and live cooldowns, to reserve
// room beside a centred clock. The burrow cutaway starts below this same HUD.
function measureHud() {
  if(raceHud.hidden)return;
  const room=(raceHud.clientWidth-weatherClock.offsetWidth)/2;
  raceHud.classList.toggle("side-clock",Math.max(controls.scrollWidth,gapPanel.offsetWidth)+9>room);
  raceHud.classList.toggle("stack-hud",controls.scrollWidth+weatherClock.offsetWidth+gapPanel.offsetWidth+20>raceHud.clientWidth);
  chase.course.hudBottom=raceHud.getBoundingClientRect().bottom-canvas.getBoundingClientRect().top;
  scene.measureHud();
}
const hudObserver=new ResizeObserver(measureHud);
for(const el of [raceHud,controls,weatherClock,gapPanel])hudObserver.observe(el);

const shiftKeys = new Set();
const shiftPointers = new Set();
const ctrlKeys=new Set(),ctrlPointers=new Set();
let spaceHeld = false;
let jumpPointer = null;
let lastTime = null;
let accumulator = 0;
let hudElapsed = 0;
let blurred=false;
const openingKeys=new Set();
const STEP = 1 / 120;

function clearInput() {
  shiftKeys.clear();
  shiftPointers.clear();
  ctrlKeys.clear();ctrlPointers.clear();
  spaceHeld = false;
  jumpPointer = null;
  chase.rewinding = false;
  clearAim();
  reflectInputs();
}

function rewindHeld() {
  return shiftKeys.size > 0 || shiftPointers.size > 0;
}

function reflectInputs() {
  const rewinding = rewindHeld();
  const low=ctrlKeys.size>0||ctrlPointers.size>0;
  chase.setCrouching(low);
  crouchButton.dataset.down=String(low);
  crouchButton.setAttribute("aria-pressed",String(low));
  jumpButton.dataset.down = String(spaceHeld || jumpPointer !== null);
  rewindButton.dataset.down = String(rewinding);
  rewindButton.setAttribute("aria-pressed", String(rewinding));
}

function updateClock() {
  const remaining = Math.ceil(chase.timeLeft);
  roundTime.textContent = Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0");
  const degrees = 360 / chase.duration;
  const rainAt = chase.firstRainOnDial;
  const weatherDegrees=chase.course ? 360/chase.course.sky.period : degrees;
  const sky=chase.course?.sky;
  weatherSecond.textContent=Math.floor(sky?chase.course.localTime(chase.environmentTime):chase.environmentTime)+" s";
  weatherClock.style.setProperty("--angle", (chase.course?chase.course.localTime(chase.environmentTime):chase.environmentTime)*weatherDegrees+"deg");
  weatherClock.style.setProperty("--time-angle", chase.timeLeft * degrees + "deg");
  weatherClock.style.setProperty("--rain-at", (sky?.rain??rainAt)*weatherDegrees+"deg");
  weatherClock.style.setProperty("--wind-at", (sky?.wind??(rainAt+WIND_START_AGE))*weatherDegrees+"deg");
  weatherClock.style.setProperty("--storm-at", (sky?.storm??(rainAt+HEAVY_RAIN_AGE))*weatherDegrees+"deg");
  weatherClock.style.setProperty("--after-at", (sky?.after??(rainAt+RAIN_END_AGE))*weatherDegrees+"deg");
  weatherClock.classList.toggle("urgent", chase.timeLeft <= 10 && chase.phase === "running");
  weatherClock.classList.toggle("reversing", chase.rewinding);
  const phase = chase.weatherPhase;
  if (weatherClock.dataset.phase !== phase) {
    weatherClock.dataset.phase = phase;
    for (const item of forecast) {
      if (item.dataset.phase === phase) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    }
  }
}

function updateThrowHint() {
  const kind=chase.heldItem;
  heldButton.textContent=kind==="animal"?(chase.course?(chase.player.animals[0]?.species==="hare"?"Hare ×1":"Hedgehog ×1"):"Critters ×"+chase.player.animals.length):
    kind==="sling"?"Slingshot":kind==="gun"?"Stun gun ×"+chase.player.gunAmmo:kind==="empty"?"Empty":chase.course?"Pebbles ×"+chase.player.pebbles:"Stones";
  const canSwitch=chase.phase==="running" && chase.items().length>1;
  heldButton.disabled=!canSwitch;
  heldButton.setAttribute("aria-label",(kind==="empty"?"Hands empty":"Holding "+heldButton.textContent)+(canSwitch?". Select to switch items.":"."));
  const cooldown = chase.throwCooldown;
  const cooling = chase.phase === "running" && cooldown > 0;
  throwState.classList.toggle("cooling", cooling);
  if (chase.phase === "running" && runnerLocked(chase.player, chase.elapsed)) {
    throwState.textContent = chase.player.stunUntil > chase.elapsed ? "Stunned" : "Getting up";
  } else if(kind==="sling" && chase.port.playerSlingAim)throwState.textContent="Aiming";
  else if (cooling) throwState.textContent = (Math.ceil(cooldown * 10) / 10).toFixed(1) + " s";
  else throwState.textContent = "";
}

function updateHud() {
  gapOutput.textContent = Math.abs(chase.gap).toFixed(1);
  const house=houseAt(chase.player.distance);
  portRoute.hidden=!townContains(chase.player.distance);
  if (!portRoute.hidden) {
    portRoute.textContent=house ? house.sign+" · "+(insideHouse(chase.player)?"Inside":"Roof") :
      chase.player.platform?.kind==="deck" ? "Timber walkway" : "Old Harbour";
  }
  updateClock();
  updateThrowHint();
  const boat = chase.player.boat;
  const swimming = isSwimming(chase.player);
  const crest=chase.phase==="running" && chase.waves.surfExposed!==false && chase.waves.at(chase.player);
  const fieldPace=Boolean(chase.course) && ["grass","slope"].includes(terrainAt(chase.player.distance));
  surface.hidden=stageMode!=="running" || !(boat || swimming || (fieldPace && chase.course.poolDepth(chase.player.distance)>.12));
  surface.classList.toggle("at-sea", Boolean(boat) || swimming);
  surface.classList.toggle("course-pace", fieldPace);
  surface.classList.toggle("burning", Boolean(boat && boat.burningAt !== null));
  wetFill.parentElement.hidden = swimming;
  if (boat) {
    surfaceLabel.textContent = boat.burningAt === null ? "Hull" : "Hull on fire";
    wetValue.textContent = boat.hp + " / " + HULL_HP;
    wetFill.style.transform = "scaleX(" + boat.hp / HULL_HP + ")";
  } else if (swimming) {
    surfaceLabel.textContent = crest?.direction>0?"Swell push":"Swimming";
    wetValue.textContent = crest?.direction>0?chase.player.travelSpeed.toFixed(2)+" m/s":"";
  } else if (fieldPace) {
    const depth=chase.course.poolDepth(chase.player.distance);
    surfaceLabel.textContent=depth>.05&&chase.player.height<.15?"Floodwater":terrainAt(chase.player.distance)==="slope"?"Downhill":"Grass";
    wetValue.textContent=chase.player.travelSpeed.toFixed(2)+" m/s";
    wetFill.style.transform="scaleX("+Math.min(1,chase.player.travelSpeed/6.35)+")";
  } else {
    surfaceLabel.textContent = chase.wetness>.12?"Wet footing":"Ground moisture";
    wetValue.textContent = Math.round(chase.wetness * 100) + "%";
    wetFill.style.transform = "scaleX(" + chase.wetness + ")";
  }
  jumpLabel.textContent=crest ? (crest.direction>0?"Surf":"Clear wave") : chase.player.streetBlock ? "Vault" : "Jump";
  jumpButton.setAttribute("aria-label",jumpLabel.textContent+" (Space)");
  guardCharge.hidden=!chase.player.shield;
  const atTree = chase.phase === "running" && chase.laps === 1 && chase.elapsed - chase.treeSeenAt < 2.3;
  const message=chase.course?.hint(chase) || (!chase.course&&atTree?"Back at the starting tree.":"");
  if(notice.textContent!==message)notice.textContent=message;
  notice.hidden=!message;
}

function startChase() {
  openingSound.finish();
  scene.resultAge=0;
  clearInput();
  chase.start();
  showScreen("running");
  canvas.classList.add("playing");
  panel.hidden = true;
  jumpButton.disabled = false;
  rewindButton.disabled = false;
  crouchButton.disabled=false;
  lastTime = null;
  accumulator = 0;
  updateHud();
  measureHud();
  canvas.focus({ preventScroll: true });
}

function finishChase() {
  clearInput();
  canvas.classList.remove("playing");
  showScreen("result");
  const caught = chase.phase === "caught";
  document.getElementById("panel-title").textContent = caught?"You got your money back.":"The thief got away.";
  startButton.textContent="Try again";
  jumpButton.disabled = true;
  rewindButton.disabled = true;
  crouchButton.disabled=true;
  updateHud();
  startButton.focus({ preventScroll: true });
}

function primeRaceAudio(event) {
  if(!event?.isTrusted||document.hidden||blurred||(!raceNeedsGesture&&!raceAudio.needsGesture))return;
  raceAudio.prime();
  const active=navigator.userActivation?.isActive??!(event.type==="pointerdown"&&event.pointerType==="touch");
  raceNeedsGesture=!active;
}
startButton.addEventListener("click",event=>{
  if(stageMode!=="result")return;
  raceNeedsGesture=true;
  primeRaceAudio(event);
  startChase();
});
function beginOpening(event) {
  if(stageMode!=="title" || !opening.begin(raceCamera(chase,scene.width,scene.height)))return;
  primeRaceAudio(event);
  openingSound.silence();
  openingSound.unlock();
  clearInput();showScreen("intro");lastTime=null;
  canvas.focus({preventScroll:true});
}
// Touch activation can be granted on release, after the stage's pointerdown.
function unlockOnRelease(event) {
  if(stageMode==="intro"||stageMode==="running")primeRaceAudio(event);
  if(stageMode==="intro" && openingSound.ctx?.state!=="running")wakeOpeningSound();
}
window.addEventListener("pointerup",unlockOnRelease,true);
window.addEventListener("touchend",unlockOnRelease,{capture:true,passive:true});
document.getElementById("title-start").addEventListener("click",beginOpening);
canvas.closest(".stage").addEventListener("pointerdown",event=>{
  if(event.button!==0)return;
  if(stageMode==="title"){event.preventDefault();beginOpening(event);}
  else if(stageMode==="intro"||stageMode==="running")primeRaceAudio(event);
},true);
heldButton.addEventListener("click",()=>{
  chase.cycleItem();
  updateThrowHint();
  canvas.focus({preventScroll:true});
});

function clearAim() {
  scene.aim = null;
  canvas.classList.remove("show-reticle");
}

function aimAtPointer(event) {
  const bounds = canvas.getBoundingClientRect();
  const point = {
    x: (event.clientX - bounds.left) / bounds.width,
    y: (event.clientY - bounds.top) / bounds.height,
  };
  if (event.pointerType === "touch") {
    clearAim();
  } else {
    scene.aim = point;
    scene.aimAt=chase.elapsed;
    canvas.classList.add("show-reticle");
  }
  return point;
}

canvas.addEventListener("pointermove", event => {
  if (chase.phase === "running") aimAtPointer(event);
});
canvas.addEventListener("pointerleave", clearAim);
canvas.addEventListener("pointercancel", clearAim);
canvas.addEventListener("contextmenu",event=>{if(chase.phase==="running"&&chase.player.crouchHeld)event.preventDefault();});
canvas.addEventListener("pointerdown", event => {
  if (chase.phase !== "running" || event.button !== 0) return;
  event.preventDefault();
  const point = aimAtPointer(event);
  if (chase.throwStone(scene.left + point.x * scene.width / scene.scale,
    scene.viewElevation + (scene.ground - point.y * scene.height) / scene.scale, Math.max(0.34, 9 / scene.scale))) updateThrowHint();
  canvas.focus({ preventScroll: true });
});

window.addEventListener("keydown", event => {
  if(stageMode==="title" || stageMode==="intro"){
    if(event.target.closest?.("a") || event.isComposing)return;
    openingKeys.add(event.code||event.key);
    event.preventDefault();
    if(stageMode==="title" && !event.repeat)beginOpening(event);
    else if(stageMode==="intro"&&!event.repeat)primeRaceAudio(event);
    return;
  }
  if(openingKeys.has(event.code||event.key)||event.repeat)return;
  if (chase.phase !== "running" || event.altKey || event.metaKey) return;
  primeRaceAudio(event);
  if (event.code === "Space") {
    event.preventDefault();
    if (!spaceHeld && !event.repeat) chase.jump();
    spaceHeld = true;
  } else if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
    event.preventDefault();
    shiftKeys.add(event.code);
  } else if(event.code==="ControlLeft"||event.code==="ControlRight") {
    event.preventDefault();ctrlKeys.add(event.code);
  } else return;
  reflectInputs();
});

window.addEventListener("keyup", event => {
  openingKeys.delete(event.code||event.key);
  if (event.code === "Space") spaceHeld = false;
  else if (event.code === "ShiftLeft" || event.code === "ShiftRight") shiftKeys.delete(event.code);
  else if(event.code==="ControlLeft"||event.code==="ControlRight")ctrlKeys.delete(event.code);
  else return;
  reflectInputs();
});

// Jump and rewind also work by touch or mouse. Each held pointer is released
// independently, including when its capture is interrupted by the browser.
for (const button of [jumpButton, rewindButton,crouchButton]) {
  button.addEventListener("pointerdown", event => {
    if (chase.phase !== "running" || event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    if (button === jumpButton) {
      jumpPointer = event.pointerId;
      chase.jump();
    } else if(button===crouchButton)ctrlPointers.add(event.pointerId);
    else shiftPointers.add(event.pointerId);
    reflectInputs();
  });
  function release(event) {
    if (button === jumpButton && jumpPointer === event.pointerId) jumpPointer = null;
    if (button === rewindButton) shiftPointers.delete(event.pointerId);
    if(button===crouchButton)ctrlPointers.delete(event.pointerId);
    reflectInputs();
  }
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("lostpointercapture", release);
}

function suspendFrame() {
  if(document.hidden||blurred){
    raceNeedsGesture=true;
    raceAudio.suspend();
  }
  openingSound.silence();
  clearInput();
  lastTime = null;
  accumulator = 0;
}
window.addEventListener("blur",()=>{blurred=true;openingKeys.clear();suspendFrame();});
function wakeOpeningSound() {
  if(!document.hidden && !blurred && (stageMode==="title"||stageMode==="intro"))openingSound.unlock();
}
window.addEventListener("focus",()=>{blurred=false;lastTime=null;wakeOpeningSound();});
document.addEventListener("visibilitychange",()=>{suspendFrame();wakeOpeningSound();});

function frame(time) {
  if(!scene.loaded){lastTime=null;requestAnimationFrame(frame);return;}
  if (!document.hidden && !blurred) {
    const delta = lastTime === null ? 0 : Math.max(0, (time - lastTime) / 1000);
    if(stageMode==="title" || stageMode==="intro"){
      const before=opening.actionTime,done=opening.advance(Math.min(.1,delta));
      if(done){startChase();scene.draw(chase);}
      else {
        const pose=opening.pose();
        openingSound.play(pose.hum,before,opening.actionTime);
        scene.draw(chase,pose);
      }
      lastTime=time;requestAnimationFrame(frame);return;
    }
    const running = chase.phase === "running";
    if (running) {
      accumulator += Math.min(delta, chase.timeLeft);
      while (accumulator >= STEP && chase.phase === "running") {
        chase.step(STEP, rewindHeld());
        accumulator -= STEP;
      }
      raceAudio.update(stageMode,chase);
      if (chase.phase !== "running") finishChase();
      hudElapsed += delta;
      if (hudElapsed >= 0.06) {
        updateHud();
        hudElapsed = 0;
      }
    }
    const closing=stageMode==="result"&&(scene.resultAge??0)<1.25;
    if(closing&&!running)scene.resultAge=Math.min(1.25,(scene.resultAge??0)+Math.min(.1,delta));
    if (running || closing || scene.needsRedraw) scene.draw(chase);
    lastTime = time;
  }
  requestAnimationFrame(frame);
}

showScreen(stageMode);updateHud();
scene.draw(chase,opening?.pose());
wakeOpeningSound();
requestAnimationFrame(frame);
