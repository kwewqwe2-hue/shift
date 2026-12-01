"use strict";

// A Canvas backend for the same affine commands consumed by the native game.
function paintArt(ctx,commands,images,ratio){
  const screen=()=>ctx.setTransform(ratio,0,0,ratio,0,0);
  for(const c of commands){
    if(c.op==="pop"){ctx.restore();continue;}
    screen();ctx.globalAlpha=c.alpha??1;
    if(c.op==="image"){
      const [a,b,k,d,x,y]=c.transform,[sx,sy,w,h]=c.src;
      ctx.setTransform(a*ratio,b*ratio,k*ratio,d*ratio,x*ratio,y*ratio);
      ctx.drawImage(images[c.key],sx,sy,w,h,0,0,w,h);
    }else if(c.op==="rect"){
      ctx.fillStyle=c.color;ctx.fillRect(...c.rect);
    }else if(c.op==="clip"){
      ctx.save();ctx.beginPath();ctx.rect(...c.rect);ctx.clip();
    }else if(c.op==="line"||c.op==="poly"){
      ctx.beginPath();ctx.moveTo(...c.points[0]);
      for(let i=1;i<c.points.length;i++)ctx.lineTo(...c.points[i]);
      if(c.op==="poly"){ctx.closePath();ctx.fillStyle=c.color;ctx.fill();}
      else{ctx.strokeStyle=c.color;ctx.lineWidth=c.width;ctx.lineJoin="round";ctx.lineCap="round";ctx.stroke();}
    }else if(c.op==="text"){
      ctx.font=`600 ${c.size}px Arial, sans-serif`;
      ctx.textBaseline="middle";ctx.textAlign=c.align;
      if(c.background){
        const width=ctx.measureText(c.text).width,pad=c.padding??4;
        const left=c.x-(c.align==="center"?width/2:c.align==="right"?width:0);
        ctx.fillStyle=c.background;ctx.fillRect(left-pad,c.y-c.size*.60-pad,width+2*pad,c.size*1.2+2*pad);
      }
      ctx.fillStyle=c.color;ctx.fillText(c.text,c.x,c.y);
    }
  }
  screen();ctx.globalAlpha=1;
}

class ArtScene {
  constructor(canvas,game,atlas){
    this.canvas=canvas;this.owner=game;this.atlas=atlas;this.ctx=canvas.getContext("2d",{alpha:false});
    this.overlay=document.getElementById("art-overlay");this.uiContext=this.overlay.getContext("2d");
    this.images=Object.create(null);this.aim=null;this.loaded=false;this.needsRedraw=true;
    this.resize();
    this.ctx.font="600 11px Arial, sans-serif";
    game.course.flagPixels=Math.max(52,Math.ceil(this.ctx.measureText(SHOP_FLAG_LABEL).width)+12);
    this.resizeObserver=new ResizeObserver(()=>{this.resize();this.needsRedraw=true;});
    this.resizeObserver.observe(canvas);
    this.ready=Promise.all(Object.entries(atlas.images).map(([key,resource])=>new Promise((resolve,reject)=>{
      const img=new Image();img.onload=()=>{this.images[key]=img;resolve();};
      img.onerror=()=>reject(new Error("Could not load "+resource.file));img.src=resource.file;
    }))).then(()=>{
      this.loaded=true;this.needsRedraw=true;document.body.classList.add("art-ready");
    }).catch(error=>{
      const m=document.getElementById("asset-error");m.textContent="Game art could not load. Reopen the game with its art folder.";m.hidden=false;
      console.error(error);
    });
  }
  resize(){
    const {width,height}=this.canvas.getBoundingClientRect(),ratio=Math.min(2,window.devicePixelRatio||1);
    this.owner.course.setViewport(width,height);
    if(this.width===width&&this.height===height&&this.ratio===ratio)return;
    this.width=width;this.height=height;this.ratio=ratio;
    for(const c of [this.canvas,this.overlay]){c.width=Math.max(1,Math.round(width*ratio));c.height=Math.max(1,Math.round(height*ratio));}
    this.ctx.imageSmoothingEnabled=false;this.uiContext.imageSmoothingEnabled=false;
  }
  toX(d){return (d-this.left)*this.scale;}
  toY(z){return this.ground+(this.viewElevation-z)*this.scale;}
  measureHud(){
    const stage=this.canvas.getBoundingClientRect();
    const rect=id=>{const b=document.querySelector(id).getBoundingClientRect();return [b.x-stage.x,b.y-stage.y,b.width,b.height];};
    this.hud={dial:rect(".dial"),item:rect("#item-art"),weather:rect("#weather-art"),crouch:rect("#crouch-key"),
      touch:window.matchMedia("(pointer:coarse)").matches};
  }
  draw(game,opening=null){
    if(!this.loaded)return;
    const base=raceCamera(game,this.width,this.height),f=opening?openingCamera(base,opening):base;
    this.left=f.left;this.scale=f.scale;this.ground=f.ground;this.viewElevation=f.elevation;
    this.commands=RobberyArt.buildFrame(game,f,opening,this.atlas,{
      stage:document.body.dataset.screen,hud:this.hud,aim:this.aim,aimAge:game.elapsed-(this.aimAt??-Infinity),resultAge:this.resultAge??0
    });
    this.uiContext.setTransform(1,0,0,1,0,0);this.uiContext.clearRect(0,0,this.overlay.width,this.overlay.height);
    paintArt(this.ctx,this.commands.filter(c=>c.layer!=="hud"),this.images,this.ratio);
    paintArt(this.uiContext,this.commands.filter(c=>c.layer==="hud"),this.images,this.ratio);
    this.needsRedraw=false;
  }
}
