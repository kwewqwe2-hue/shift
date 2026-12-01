"use strict";

const chase = new Chase();
const canvas = document.getElementById("scene");
const scene = new ChaseScene(canvas);
const panel = document.getElementById("panel");
const startButton = document.getElementById("start");
const jumpButton = document.getElementById("jump");
const jumpLabel = jumpButton.querySelector("span");
const guardCharge = document.getElementById("guard-charge");
const rewindButton = document.getElementById("rewind");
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

const shiftKeys = new Set();
const shiftPointers = new Set();
let spaceHeld = false;
let jumpPointer = null;
let lastTime = null;
let accumulator = 0;
let hudElapsed = 0;
const STEP = 1 / 120;

function clearInput() {
  shiftKeys.clear();
  shiftPointers.clear();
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
  jumpButton.dataset.down = String(spaceHeld || jumpPointer !== null);
  rewindButton.dataset.down = String(rewinding);
  rewindButton.setAttribute("aria-pressed", String(rewinding));
}

function updateClock() {
  const remaining = Math.ceil(chase.timeLeft);
  roundTime.textContent = Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0");
  const degrees = 360 / ROUND_TIME;
  const rainAt = chase.firstRainOnDial;
  weatherClock.style.setProperty("--angle", chase.environmentTime * degrees + "deg");
  weatherClock.style.setProperty("--time-angle", chase.timeLeft * degrees + "deg");
  weatherClock.style.setProperty("--rain-at", rainAt * degrees + "deg");
  weatherClock.style.setProperty("--wind-at", (rainAt + WIND_START_AGE) * degrees + "deg");
  weatherClock.style.setProperty("--storm-at", (rainAt + HEAVY_RAIN_AGE) * degrees + "deg");
  weatherClock.style.setProperty("--after-at", (rainAt + RAIN_END_AGE) * degrees + "deg");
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
  heldButton.textContent=kind==="animal"?"小动物 ×"+chase.player.animals.length:
    kind==="gun"?"眩晕枪 ×"+chase.player.gunAmmo:"石头";
  const canSwitch=chase.phase==="running" && chase.items().length>1;
  heldButton.disabled=!canSwitch;
  heldButton.setAttribute("aria-label",heldButton.textContent+(canSwitch?"，点按切换道具":""));
  const cooldown = chase.throwCooldown;
  const cooling = chase.phase === "running" && cooldown > 0;
  throwState.classList.toggle("cooling", cooling);
  if (chase.phase === "running" && runnerLocked(chase.player, chase.elapsed)) {
    throwState.textContent = chase.player.stunUntil > chase.elapsed ? "僵直中" : "起身中";
  } else if (cooling) throwState.textContent = (Math.ceil(cooldown * 10) / 10).toFixed(1) + " 秒";
  else throwState.textContent = chase.phase !== "running" ? "每 2 秒" : kind==="animal"?"可连投":kind==="gun"?"就绪":"可投掷";
}

function updateHud() {
  gapOutput.textContent = Math.abs(chase.gap).toFixed(1);
  const house=houseAt(chase.player.distance);
  portRoute.hidden=!townContains(chase.player.distance);
  if (!portRoute.hidden) {
    portRoute.textContent=house ? house.sign+" · "+(insideHouse(chase.player)?"屋内":"屋顶") :
      chase.player.platform?.kind==="deck" ? "外侧木台" : "旧港街巷";
  }
  updateClock();
  updateThrowHint();
  const boat = chase.player.boat;
  const swimming = isSwimming(chase.player);
  surface.classList.toggle("at-sea", Boolean(boat) || swimming);
  surface.classList.toggle("burning", Boolean(boat && boat.burningAt !== null));
  wetFill.parentElement.hidden = swimming;
  if (boat) {
    surfaceLabel.textContent = boat.burningAt === null ? "船体耐久" : "船体起火";
    wetValue.textContent = boat.hp + "/" + HULL_HP;
    wetFill.style.transform = "scaleX(" + boat.hp / HULL_HP + ")";
  } else if (swimming) {
    surfaceLabel.textContent = "海面";
    wetValue.textContent = "慢速游泳";
  } else {
    surfaceLabel.textContent = chase.wetness>.12?"湿滑加速":"路面湿度";
    wetValue.textContent = Math.round(chase.wetness * 100) + "%";
    wetFill.style.transform = "scaleX(" + chase.wetness + ")";
  }
  const crest=chase.phase==="running" && chase.waves.at(chase.player);
  jumpLabel.textContent=crest ? (crest.direction>0?"顺浪提速":"逆浪避阻") : chase.player.streetBlock ? "越过障碍" : "跳跃";
  guardCharge.hidden=!chase.player.shield;
  const atTree = chase.phase === "running" && chase.laps === 1 && chase.elapsed - chase.treeSeenAt < 2.3;
  if (atTree && notice.hidden) notice.textContent = "又是出发时的那棵树。";
  notice.hidden = !atTree;
}

function startChase() {
  clearInput();
  chase.start();
  canvas.classList.add("playing");
  panel.hidden = true;
  jumpButton.disabled = false;
  rewindButton.disabled = false;
  lastTime = null;
  accumulator = 0;
  updateHud();
  canvas.focus({ preventScroll: true });
}

function finishChase() {
  clearInput();
  canvas.classList.remove("playing");
  panel.hidden = false;
  const caught = chase.phase === "caught";
  document.getElementById("panel-title").textContent = caught ? "追上了。" : "时间到了。";
  document.getElementById("panel-copy").textContent = caught
    ? "用时 " + chase.elapsed.toFixed(1) + " 秒，跑过起点 " + chase.laps + " 次。"
    : "蓝衣人逃脱了，最后相距 " + Math.abs(chase.gap).toFixed(1) + " 米。";
  startButton.firstChild.textContent = "再跑一次 ";
  jumpButton.disabled = true;
  rewindButton.disabled = true;
  updateHud();
  startButton.focus({ preventScroll: true });
}

startButton.addEventListener("click", startChase);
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
    canvas.classList.add("show-reticle");
  }
  return point;
}

canvas.addEventListener("pointermove", event => {
  if (chase.phase === "running") aimAtPointer(event);
});
canvas.addEventListener("pointerleave", clearAim);
canvas.addEventListener("pointercancel", clearAim);
canvas.addEventListener("pointerdown", event => {
  if (chase.phase !== "running" || event.button !== 0) return;
  event.preventDefault();
  const point = aimAtPointer(event);
  if (chase.throwStone(scene.left + point.x * scene.width / scene.scale,
    scene.viewElevation + (scene.ground - point.y * scene.height) / scene.scale, Math.max(0.34, 9 / scene.scale))) updateThrowHint();
  canvas.focus({ preventScroll: true });
});

window.addEventListener("keydown", event => {
  if (chase.phase !== "running" || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.code === "Space") {
    event.preventDefault();
    if (!spaceHeld && !event.repeat) chase.jump();
    spaceHeld = true;
  } else if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
    event.preventDefault();
    shiftKeys.add(event.code);
  } else return;
  reflectInputs();
});

window.addEventListener("keyup", event => {
  if (event.code === "Space") spaceHeld = false;
  else if (event.code === "ShiftLeft" || event.code === "ShiftRight") shiftKeys.delete(event.code);
  else return;
  reflectInputs();
});

// Jump and rewind also work by touch or mouse. Each held pointer is released
// independently, including when its capture is interrupted by the browser.
for (const button of [jumpButton, rewindButton]) {
  button.addEventListener("pointerdown", event => {
    if (chase.phase !== "running" || event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    if (button === jumpButton) {
      jumpPointer = event.pointerId;
      chase.jump();
    } else shiftPointers.add(event.pointerId);
    reflectInputs();
  });
  function release(event) {
    if (button === jumpButton && jumpPointer === event.pointerId) jumpPointer = null;
    if (button === rewindButton) shiftPointers.delete(event.pointerId);
    reflectInputs();
  }
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("lostpointercapture", release);
}

function suspendFrame() {
  clearInput();
  lastTime = null;
  accumulator = 0;
}
window.addEventListener("blur", suspendFrame);
document.addEventListener("visibilitychange", suspendFrame);

function frame(time) {
  if (!document.hidden) {
    const delta = lastTime === null ? 0 : Math.max(0, (time - lastTime) / 1000);
    const running = chase.phase === "running";
    if (running) {
      accumulator += Math.min(delta, chase.timeLeft);
      while (accumulator >= STEP && chase.phase === "running") {
        chase.step(STEP, rewindHeld());
        accumulator -= STEP;
      }
      if (chase.phase !== "running") finishChase();
      hudElapsed += delta;
      if (hudElapsed >= 0.06) {
        updateHud();
        hudElapsed = 0;
      }
    }
    if (running || scene.needsRedraw) scene.draw(chase);
    lastTime = time;
  }
  requestAnimationFrame(frame);
}

updateHud();
scene.draw(chase);
requestAnimationFrame(frame);
