"use strict";

// CSS-pixel coordinates shared by the fixed-step simulation and canvas.
// A comparison scene or camera inset never grants main-camera visibility.
function raceCamera(game, width, height) {
  const p=game.player, q=game.target, mobile=width<550;
  const boundedGap=game.course ? Math.max(-14,Math.min(mobile?15:24,game.gap)) : game.gap;
  const other=p.distance+boundedGap;
  const place=trackPosition(p.distance);
  const townFocus=smoothProgress((place-COURSE.farPier+7)/9)*(1-smoothProgress((place-COURSE.road)/6));
  let minSpan=mobile ? 21.5-4*townFocus : 23.4;
  if(game.course) {
    const offset=p.distance-nearestOnTrack(CRANE.tip,p.distance);
    const openQuay=smoothProgress((offset+43)/17)*(1-smoothProgress((offset-13)/13));
    const shop=p.distance-nearestOnTrack(game.port.merchant.position,p.distance);
    const marketStreet=smoothProgress((shop+43)/17)*(1-smoothProgress((shop-12)/13));
    minSpan+=(31-minSpan)*Math.max(openQuay,marketStreet);
  }
  const scale0=Math.min(55,height/7.3,width/Math.max(minSpan,(Math.abs(boundedGap)+2.3)/.66));
  const span=width/scale0;
  let left=Math.min(p.distance,other)-span*(mobile?.22:.26);
  let right=left+span;
  // A burst of slide or boat speed can carry a narrow screen past its own
  // forecast. Keep that nearby, already planted ground mark in the main shot.
  if(game.course && game.weatherPhase==="storm"){
    const t=game.environmentTime;
    for(const s of game.orchard.strikes){
      if(s.mode!=="ambient"||s.position===null||t<s.warning||t>s.impact+.40)continue;
      const d=nearestOnTrack(s.position,p.distance),pad=Math.max(.85,16/scale0);
      if(d<left-.5*span||d>right+.3*span)continue;
      const weight=1-smoothProgress((t-s.impact)/.40);
      left+=(Math.min(left,d-pad)-left)*weight;
      right+=(Math.max(right,d+pad)-right)*weight;
    }
  }
  let elevation=landElevation(p.distance);
  if (townContains(p.distance) || townContains(q.distance)) {
    const high=Math.max(...[p,q].map(r=>supportElevation(r)+r.height-landElevation(r.distance)));
    elevation+=Math.max(0,Math.min(1.85,high*.34));
  }
  const look=game.course?.lookWeight(game) ?? 0;
  let inset=null;
  if (look>0) {
    const hole=game.course.hareHome;
    if (!mobile) {
      const lookLeft=Math.min(left,hole-3.2), lookRight=Math.max(p.distance,q.distance)+3.7;
      left+=(lookLeft-left)*look;
      right+=(Math.max(right,lookRight)-right)*look;
    }
    // An extreme-left hole can be technically on screen but too small to
    // read. The same live cutaway accompanies this one look on both sizes.
    const w=mobile?Math.min(160,width*.46):Math.min(222,width*.24);
    const h=Math.min(mobile?101:124,height*.36);
    const hudBottom=game.course.hudBottom??(mobile?111:80);
    inset={x:12,y:Math.min(hudBottom+8,height-h-4),width:w,height:h,scale:w/2.9,alpha:look};
  }
  return {width,height,left,right,scale:width/(right-left),ground:height*(mobile?.73:.765),elevation,inset,flagPixels:game.course?.flagPixels};
}

function framePoint(frame, distance, z) {
  const x=nearestOnTrack(distance,(frame.left+frame.right)/2);
  return {x:(x-frame.left)*frame.scale,y:frame.ground-(z-frame.elevation)*frame.scale};
}

// Unwrapped race coordinates, just like the renderer's toX(runner.distance).
// Allow for the trailing foot, swinging bag and a fully prone runner.
const RIVAL_REAR_EXTENT = 2.2;
function rivalBeyondRight(frame,runner) {
  return runner.distance - RIVAL_REAR_EXTENT - frame.right;
}

// Require the whole meaningful object, including its upper and lower edges.
// Touching the clipping boundary or yielding only a clamped HUD arrow is out.
function frameContains(frame, x, low, high, leftExtent, rightExtent, margin=1) {
  const top=framePoint(frame,x,high), bottom=framePoint(frame,x,low);
  const edge=margin+1e-7; // Keep exact clipping boundaries stable after lap-to-pixel conversion.
  return top.x-leftExtent*frame.scale>edge && top.x+rightExtent*frame.scale<frame.width-edge &&
    top.y>edge && bottom.y<frame.height-edge;
}

const SHOP_FLAG_LABEL="Armory";
function shopFlagWidth(scale,pixels=52) { return Math.max(1.40,pixels/scale); }
const SHOP_POLE_OFFSET=.73, SHOP_FLAG_TOP=4.15;
function shopOnScreen(frame,merchant) {
  const floor=landElevation(merchant.position);
  return frameContains(frame,merchant.position,floor,floor+SHOP_FLAG_TOP+.10,1.48,
    SHOP_POLE_OFFSET+shopFlagWidth(frame.scale,frame.flagPixels));
}

function cargoOnScreen(frame,box,hoist) {
  const foot=framePoint(frame,box.position,box.base),top=framePoint(frame,box.position,box.base+box.height);
  const hook=framePoint(frame,hoist.x,hoist.bottom+box.height+.43),half=.53*frame.scale;
  const shown=Math.min(frame.width,foot.x+half)-Math.max(0,foot.x-half);
  if(shown<half*.50 || top.y>frame.height-1 || foot.y<1)return false;
  const jointVisible=p=>p.x>=0&&p.x<=frame.width&&p.y>=0&&p.y<=frame.height;
  return jointVisible(hook)||jointVisible(top);
}

// Shared model geometry for renderers in another JS realm or a native host.
const CHASE_ART_WORLD=Object.freeze({
  length:TRACK_LENGTH, course:COURSE, sea:SEA_LEVEL, pier:PIER_LEVEL, deck:DECK_LEVEL, hullHalf:HULL_HALF,
  houses:TOWN_HOUSES, platforms:TOWN_ACCESS, walls:TOWN_WALLS, crane:CRANE,
  land:landElevation, surface:surfaceElevation, support:supportElevation, swimming:isSwimming,
  nearest:nearestOnTrack, wrap:trackPosition, terrain:terrainAt, top:streetTop, treeSize,
  treePose:standingTreePose,treeSocket,treePixel:TREE_PIXEL_METRES,rootBury:TREE_ROOT_BURY,
  fruitX:fruitDistance, fruitY:fruitHeight, visibility:shopOnScreen,
  flagWidth:shopFlagWidth, poleOffset:SHOP_POLE_OFFSET, flagTop:SHOP_FLAG_TOP,
  bodyHeight:visibleBodyHeight, logLeft:LOG_LEFT,logWidth:LOG_WIDTH,logHeight:LOG_HEIGHT,
  treeBurn:TREE_BURN_TIME,treeFall:TREE_FALL_TIME
});
