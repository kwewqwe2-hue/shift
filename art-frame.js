"use strict";

// Shared with the native renderer. Only this file decides which pictures
// describe the current simulation; a backend replays the ordered commands.
const RobberyArt = (() => {
  const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
  const mod=(x,n)=>((x%n)+n)%n;
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=x=>{const t=clamp(x);return t*t*(3-2*t);};
  const gray=n=>"#"+Math.round(clamp(n,0,255)).toString(16).padStart(2,"0").repeat(3);
  const hash=n=>mod(Math.sin(n*73.19+1.34)*43758.5453,1);
  const TAU=2*Math.PI, ACTOR_PIXEL=.078;
  const STORE_IDS=["sailmaker","salt","net","inn","guild","chandler"];

  function indexAt(a,seconds,manual){
    if(manual!==undefined)return clamp(Math.floor(manual),0,a.count-1);
    if(a.count===1||a.playback==="manual"||a.playback==="hold")return 0;
    const total=a.duration_ms.reduce((sum,d)=>sum+d,0);
    let ms=a.playback==="loop"?mod(seconds*1000,total):clamp(seconds*1000,0,total-1);
    for(let i=0;i<a.count;i++){ms-=a.duration_ms[i];if(ms<0)return i;}
    return a.count-1;
  }
  function matrix(x,y,sx,sy,angle,pivot){
    const co=Math.cos(angle),si=Math.sin(angle),a=co*sx,b=si*sx,c=-si*sy,d=co*sy;
    return [a,b,c,d,x-a*pivot[0]-c*pivot[1],y-b*pivot[0]-d*pivot[1]];
  }
  function point(m,p){return [m[0]*p[0]+m[2]*p[1]+m[4],m[1]*p[0]+m[3]*p[1]+m[5]];}
  function compose(a,b){
    const [x,y]=point(a,[b[4],b[5]]);
    return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],x,y];
  }
  class Drawing {
    constructor(game,frame,opening,atlas,options){
      this.g=game;this.w=game.artWorld;this.atlas=atlas;this.options=options;
      const origin=opening?.origin??0;
      this.f=origin?{...frame,left:frame.left-origin,right:frame.right-origin}:frame;
      this.o=opening?{...opening,p:{...opening.p,x:opening.p.x-origin},q:{...opening.q,x:opening.q.x-origin}}:null;
      this.ops=[];this.z=frame.scale;this.now=game.elapsed;this.env=game.environmentTime;
      this.phase=game.weatherPhase;this.centre=(this.f.left+this.f.right)/2;
      let bottom=frame.ground+12;
      for(let d=this.f.left;d<=this.f.right+2;d+=2)bottom=Math.max(bottom,this.y(this.w.surface(d))+8);
      this.backBottom=Math.min(frame.height,Math.max(1,bottom));
    }
    x(d){return (d-this.f.left)*this.z;}
    y(h){return this.f.ground+(this.f.elevation-h)*this.z;}
    near(d){return this.w.nearest(d,this.centre);}
    visible(d,pad=2){return d+pad>this.f.left && d-pad<this.f.right;}
    rect(x,y,w,h,color,alpha=1){if(w>0&&h>0&&alpha>0)this.ops.push({op:"rect",rect:[x,y,w,h],color,alpha});}
    poly(points,color,alpha=1){if(alpha>0)this.ops.push({op:"poly",points,color,alpha});}
    line(points,width,color,alpha=1){if(alpha>0)this.ops.push({op:"line",points,width,color,alpha});}
    text(text,x,y,size=12,align="center",color="#242424",alpha=1){
      this.ops.push({op:"text",text,x,y,size,align,color,alpha});
    }
    tag(text,x,y,align="center",dark=true){
      // The backend measures its own English font for this small text plate.
      this.ops.push({op:"text",text,x,y,size:12,align,color:dark?"#ffffff":"#202020",alpha:1,
        background:dark?"#353535":"#ececec",padding:4});
    }
    clip(x,y,w,h){this.ops.push({op:"clip",rect:[x,y,Math.max(0,w),Math.max(0,h)]});}
    pop(){this.ops.push({op:"pop"});}
    image(key,src,transform,alpha=1,extra={}){
      if(alpha>0)this.ops.push({op:"image",key,src,transform,alpha,...extra});
    }
    emit(id,i,m,alpha=1,owner){
      const fr=this.atlas.assets[id].frames[i];
      this.image(fr.page,fr.rect,m,alpha,owner?{asset:id,index:i,owner}:{asset:id,index:i});
    }
    sprite(id,x,y,unit,opts={}){
      const a=this.atlas.assets[id],i=indexAt(a,opts.time??this.env,opts.frame);
      const pivot=opts.pivot??a.pivot,m=matrix(x,y,unit,opts.sy??unit,opts.angle??0,pivot);
      this.emit(id,i,m,opts.alpha??1,opts.owner);return {a,i,m};
    }
    // Fit the painted pixels, not transparent margins, to a real object.
    fit(id,x,y,width,height,opts={}){
      const a=this.atlas.assets[id],i=indexAt(a,opts.time??this.env,opts.frame);
      const [l,t,r,b]=a.frames[i].ink,sx=width/(r-l),sy=height/(b-t);
      this.emit(id,i,[sx,0,0,sy,x-l*sx,y-t*sy],opts.alpha??1,opts.owner);
    }
    section(a,b,fn){
      const len=this.w.length;
      for(let lap=Math.floor((this.f.left-3)/len);lap<=Math.floor((this.f.right+3)/len);lap++){
        const from=lap*len+a,to=lap*len+b;
        if(to>this.f.left-.5 && from<this.f.right+.5)fn(from,to);
      }
    }
  }

  // Select an actual source window within the approved scenery. The sea
  // window omits the baked foreground jetties; the playable piers are units.
  function background(v,key,window,scroll,alpha){
    const [x,y,w,h]=window, f=v.f;
    const scale=Math.max(f.width/w,v.backBottom/h);
    const sw=Math.min(w,f.width/scale),sh=Math.min(h,v.backBottom/scale);
    const sx=x+(w-sw)*(.48+.38*Math.sin(scroll)),sy=y+h-sh;
    v.image(key,[sx,sy,sw,sh],[f.width/sw,0,0,v.backBottom/sh,0,0],alpha);
  }
  function backdrop(v){
    const {g,f,w}=v,d=w.wrap(v.o?v.o.p.x:g.player.distance);
    v.rect(0,0,f.width,f.height,"#e8e8e8");
    const orchard=alpha=>background(v,"bg.orchard",[0,0,1774,846],(v.o?v.o.p.x:d)*.015,alpha);
    const sea=alpha=>background(v,"bg.sea",[665,0,1080,639],d*.009,alpha);
    const port=alpha=>background(v,"bg.port",[0,0,1774,804],(d-g.port.merchant.position)*.006-.52,alpha);
    if(d<177){orchard(1);if(d>155)sea(smooth((d-155)/22));}
    else if(d<321){sea(1);if(d>300)port(smooth((d-300)/21));}
    else if(d<551){port(1);if(d>526)orchard(smooth((d-526)/25));}
    else orchard(1);
    if(g.cloudCover>.01){
      v.rect(0,0,f.width,f.height,"#343434",g.cloudCover*.30);
      const count=f.width<550?2:3;
      for(let i=0;i<count;i++){
        const u=clamp(f.width/960,.58,1.5)*(.72+.44*i),span=f.width+220*u;
        const x=mod((.09+i*.39)*span+v.env*(v.phase==="wind"?8:1.8)-v.centre*.12,span)-75*u;
        v.sprite("fx.cloud_bank",x,f.height*(.13+.08*hash(i+22)),u,{alpha:g.cloudCover*(.32+.04*i)});
      }
    }
  }

  // An unwrapped meadow before the race. Posts and soil occupy world metres;
  // the distant panorama travels at a fraction of the camera's world speed.
  function strollField(v){
    const {f,o,z}=v,first=v.ops.length,origin=o.origin,worldLeft=f.left+origin;
    const floor=v.y(0),u=Math.max((floor+12)/846,f.width/1530),width=1774*u;
    const scroll=worldLeft*z*.15;
    v.rect(0,0,f.width,f.height,"#eeeeee");
    for(let i=Math.floor(scroll/width);i*width-scroll<f.width;i++){
      const left=i*width-scroll,mirror=mod(i,2)===1;
      v.image("bg.orchard",[0,0,1774,846],[mirror?-u:u,0,0,u,left+(mirror?width:0),floor+12-846*u]);
    }
    v.rect(0,floor,f.width,f.height-floor,"#999999");
    const from=Math.floor(worldLeft/3.65)*3.65-origin;
    strip(v,"orchard.tile_earth",from,f.right+3.65,()=>0,3.65);
    const meadowTree=v.atlas.assets["orchard.tree_whole"];
    for(let i=Math.floor(worldLeft/43)-1;i*43<worldLeft+f.width/z+3;i++){
      const d=i*43+10+hash(i+17)*8-origin;
      if(v.visible(d,4)){
        const m=rootedTreeMatrix(v,v.x(d),floor,.56,meadowTree.frames[0].rootContact);
        v.emit("orchard.tree_whole",0,m,.82);
      }
    }
    for(let i=Math.floor(worldLeft/12)-1;i*12<worldLeft+f.width/z+3;i++){
      const d=i*12+2+hash(i)*3-origin;
      if(!v.visible(d,4))continue;
      const x=v.x(d),far=x+2.2*z;
      v.line([[x,floor-.52*z],[far,floor-.48*z]],Math.max(2,z*.075),"#747474");
      for(const post of [x,far]){
        v.rect(post-z*.055,floor-.74*z,z*.11,z*.74,"#595959");
        v.rect(post-z*.04,floor-.71*z,z*.037,z*.65,"#bcbcbc");
      }
    }
    for(let i=Math.floor(worldLeft/1.4);i*1.4<worldLeft+f.width/z+1.4;i++){
      const x=v.x(i*1.4-origin+hash(i+7)),y=floor+z*(.23+.6*hash(i+23));
      v.line([[x-z*.09,y],[x,y-z*.025],[x+z*.09,y]],Math.max(1,z*.035),"#777777");
    }
    if(o.close<1)for(let i=first;i<v.ops.length;i++)if(v.ops[i].alpha!==undefined)v.ops[i].alpha*=o.close;
  }

  // A strip's two joins land on the same endpoints as the physics surface.
  function strip(v,id,lo,hi,height,step=0,time=v.env){
    const a=v.atlas.assets[id],tile=step||3.7;
    const start=Math.max(0,Math.floor((v.f.left-lo-.1)/tile));
    for(let i=start;lo+i*tile<Math.min(hi,v.f.right+.12);i++){
      const d=lo+i*tile,e=Math.min(hi,d+tile),index=indexAt(a,time+i*.13);
      const j=a.anchors[index],l=j.join_left??[0,a.pivot[1]],r=j.join_right??[a.size[0],a.pivot[1]];
      const x=v.x(d),y=v.y(height(d)),sx=(v.x(e)-x+.35)/(r[0]-l[0]);
      const sy=v.z*.046,b=(v.y(height(e))-y-(r[1]-l[1])*sy)/(r[0]-l[0]);
      v.emit(id,index,[sx,b,0,sy,x-sx*l[0],y-b*l[0]-sy*l[1]]);
    }
  }
  function ground(v){
    const {w,f,g}=v,c=w.course,z=v.z;
    function bank(lo,hi,type){
      v.section(lo,hi,(a,b)=>{
        const l=Math.max(a,f.left-.04),r=Math.min(b,f.right+.04),edge=[];
        for(let x=l;x<r;x+=.48)edge.push([v.x(x),v.y(w.land(x))]);
        edge.push([v.x(r),v.y(w.land(r))]);
        v.poly([...edge,[v.x(r),f.height+1],[v.x(l),f.height+1]],gray(type==="port"?138-22*g.wetness:153-27*g.wetness));
        const material=v.atlas.assets[type==="port"?"port.tile_street":"orchard.tile_earth"].frames[0];
        for(let col=Math.floor((l-a)/4);a+4*col<r;col++){
          const d=Math.max(a,a+col*4),e=Math.min(b,d+4);
          if(e<=d)continue;
          const yy=v.y(w.land(d))+.14*z,slope=v.y(w.land(e))-v.y(w.land(d));
          const depth=(type==="port"?.68:1.17)*z;
          for(let row=0;yy+row*depth+Math.min(0,slope)<f.height;row++){
            const src=type==="port"?[material.rect[0]+2,material.rect[1]+18,60,15]:
              [material.rect[0]+2+Math.floor(hash(col+17*row)*5),material.rect[1]+13,54,16];
            v.image(material.page,src,[(e-d)*z/src[2],slope/src[2],0,(depth+.4)/src[3],v.x(d),yy+row*depth],
              .31,{material:type});
          }
        }
        strip(v,type==="port"?"port.tile_street":type==="slope"?"orchard.tile_slope":"orchard.tile_earth",a,b,w.land,3.65);
        // Small stone or earth marks in the exposed bank below the foot line.
        for(let n=Math.floor(l/1.65);n*1.65<r;n++){
          const d=n*1.65+hash(n)*.8;
          if(d<l||d>r)continue;
          for(let row=0;row<3;row++){
            const y=v.y(w.land(d))+z*(.55+row*.91+hash(n+row*11)*.38);
            v.rect(v.x(d),y,(.10+.18*hash(n+8))*z,Math.max(1,z*.03),gray(type==="port"?102:112),.65);
          }
        }
      });
    }
    bank(0,c.slope,"grass");bank(c.slope,c.nearPier,"slope");bank(c.yard,c.road,"port");bank(c.road,w.length,"grass");
    v.section(c.nearPier,c.yard,(a,b)=>{
      const x=Math.max(-1,v.x(a)),right=Math.min(f.width+1,v.x(b)),y=v.y(w.sea);
      v.rect(x,y,right-x,f.height-y+1,gray(v.phase==="storm"?109:143));
      strip(v,"sea.surface_flat",a,b,()=>w.sea,4.45);
      for(let i=Math.floor((v.f.left-.5)/2.2);i*2.2<Math.min(b,v.f.right);i++){
        const d=i*2.2+hash(i)*.95;if(d<a||d>b)continue;
        const depth=(.33+hash(i+14)*2.6)*z;
        v.rect(v.x(d),y+depth,z*(.22+hash(i+1)*.65),Math.max(1,z*.028),"#e1e1e1",.43);
      }
    });
    for(const [a,b,near] of [[c.nearPier,c.sea,true],[c.farPier,c.yard,false]]){
      v.section(a,b,(l,r)=>{
        const ends=2.8;
        strip(v,near?"sea.pier_near":"sea.pier_far",l,l+ends,()=>w.pier,ends);
        strip(v,"sea.pier_splice",l+ends,r-ends,()=>w.pier,3.1);
        strip(v,near?"sea.pier_far":"sea.pier_near",r-ends,r,()=>w.pier,ends);
      });
    }
    if(v.phase==="wind")for(const wave of g.waves.active){
      const d=v.near(wave.x);if(!v.visible(d,3))continue;
      const half=wave.wave.width*z,h=wave.wave.size*z;
      v.fit(wave.direction>0?"sea.surface_with":"sea.surface_against",v.x(d)-half,v.y(w.sea)-h,half*2,h+z*.08);
      v.sprite("fx.wave_push",v.x(d),v.y(w.sea)-h-z*.13,z*.024);
    }
    v.section(132,162,(a,b)=>{
      for(let x=a;x<b;x+=1){
        if(!v.visible(x,1))continue;
        const depth=g.course.poolDepth(x+.5),dry=v.phase==="wind"||v.phase==="after";
        const channel=depth>.65?"full":depth>.03?"front":g.course.ditchFill>.03?"film":"dry";
        const id="orchard.channel_"+(dry&&depth>.03?"retreat":channel);
        strip(v,id,x,x+1,d=>w.land(d)-.035,1);
        if(depth>.03)v.rect(v.x(x),v.y(w.land(x))-.14*z*depth,z+1,z*(.06+.12*depth),"#d9d9d9",.62*depth);
      }
    });
    const d=v.near(g.course.pebbleBank);
    if(v.visible(d))v.sprite("orchard.stonebed_"+(g.course.pebblesTaken?"empty":g.course.pebblesExposed?"exposed":"covered"),v.x(d),v.y(w.land(d)),z*.036);
  }

  function rootedTreeMatrix(v,x,ground,size,root){
    const unit=v.w.treePixel*size*v.z;
    return [unit,0,0,unit,x-root[0]*unit,ground+v.w.rootBury*v.z-root[1]*unit];
  }
  function orchard(v,front){
    const {w,g,z}=v;
    for(const tree of g.orchard.trees){
      const d=v.near(tree.position);if(!v.visible(d,7))continue;
      const x=v.x(d),y=v.y(w.land(d)),age=v.now-tree.ignitedAt;
      if(tree.condition==="fallen"){
        if(!front){
          const id="orchard.fallen_log",[l,t,r,b]=v.atlas.assets[id].frames[0].ink;
          const left=d+w.logLeft,right=left+w.logWidth,sx=w.logWidth*z/(r-l),sy=w.logHeight*z/(b-t);
          const grade=(v.y(w.land(right))-v.y(w.land(left)))/(r-l);
          v.emit(id,0,[sx,grade,0,sy,v.x(left)-l*sx,v.y(w.land(left))+Math.max(1,.055*z)-b*sy-l*grade]);
        }
        continue;
      }
      if(tree.condition==="falling"){
        if(!front){
          const id="orchard.tree_fall",a=v.atlas.assets[id],i=Math.floor(clamp((age-w.treeBurn)/w.treeFall)*(a.count-1));
          v.sprite(id,x,y+Math.max(1,.055*z),z*.052*w.treeSize(tree),{frame:i,pivot:a.frames[i].rootContact??a.pivot});
        }
        continue;
      }
      if(front && (!tree.landmark||tree.condition==="burning"))continue;
      const pose=w.treePose(tree,v.phase,v.env,v.now,v.atlas);
      const id=front?"orchard.tree_front":pose.id;
      const m=rootedTreeMatrix(v,x,y,w.treeSize(tree),pose.root);
      if(front && pose.id==="orchard.tree_wind"){
        // The crown already moves in the wind layer. Only the rooted front
        // section needs to pass in front of a runner crossing the landmark.
        const root=v.atlas.assets[id].frames[0].rootContact;
        const frontMatrix=rootedTreeMatrix(v,x,y,w.treeSize(tree),root);
        v.clip(x-4*z,y-1.15*w.treeSize(tree)*z,8*z,2*z);
        v.emit(id,0,frontMatrix);
        v.pop();
      }else v.emit(id,pose.index,m);
      if(tree.landmark && (front||tree.condition==="burning")){
        const at=point(m,pose.anchors.ribbon);
        v.sprite(v.phase==="wind"?"orchard.ribbon_wind":"orchard.ribbon_idle",...at,z*.047,{time:v.o?v.o.walkClock:v.env});
      }
      if(front)continue;
      if(tree.condition==="burning"){
        const fire=point(m,pose.anchors.fire_branch);
        v.sprite("fx.fire",...fire,z*.066,{time:age});v.sprite("fx.smoke",fire[0],fire[1]-.7*z,z*.06,{time:age});
      }
    }
  }
  function apples(v){
    const {w,z}=v;
    for(const tree of v.g.orchard.trees){
      for(const fruit of tree.fruits){
        const id={ripe:"ripe",bud:"bud",falling:"fall",ground:"ground"}[fruit.state];if(!id)continue;
        const fx=v.near(w.fruitX(tree,fruit));if(!v.visible(fx,1))continue;
        const x=v.x(fx),y=v.y(w.fruitY(tree,fruit)),radius=z*(id==="bud"?.10:id==="ground"?.18:.32);
        if(id==="ripe"||id==="fall"){
          const halo=radius+Math.max(1.5,z*.035);
          if(id==="ripe"){
            const socket=w.treeSocket(tree,fruit),bx=v.x(v.near(socket.x)),by=v.y(socket.y);
            v.line([[bx-z*.055,by-z*.23],[bx,by],[x,y]],Math.max(1,z*.035),"#373737");
          }
          v.poly([[-.6,-1],[.6,-1],[1,-.55],[1,.48],[.55,1],[-.55,1],[-1,.44],[-1,-.55]].map(([dx,dy])=>[x+dx*halo,y+dy*halo]),"#f8f8f8");
        }
        v.fit("item.apple."+id,x-radius,y-radius,radius*2,radius*2,{time:v.env});
      }
    }
  }

  function burrow(v,residents,x,y,scale,close=false){
    const u=scale*(close ? .045 : .036),clock=v.env,water=residents[0].water??0;
    v.sprite("orchard.hole_back",x,y,u);
    const stage=water<.012?"dry":water<.34?"low":water<.76?"mid":"full";
    v.sprite("orchard.hole_"+stage,x,y,u);
    if(water>.005){
      const level=y+u*(3-7*water);
      v.line([[x-u*32,y-u*5],[x-u*23,y-u*2],[x-u*17,y],[x-u*12,level]],Math.max(1,u*1.2),"#e4e4e4",.9);
      v.sprite("orchard.hole_inflow",x,y,u,{time:clock});
    }
    for(const a of residents){
      if(["spent","carried","sheltered","flooding"].includes(a.state))continue;
      const hare=a.species==="hare",id=hare?"rabbit":"hedgehog";
      if(a.state==="watching"&&hare){
        if(a.ears<=.01)continue;
        v.sprite(a.ears>.85?"orchard.rabbit_look":"orchard.rabbit_ears",x+a.direction*.20*scale,y,u*1.18,{time:clock-a.delay,frame:a.ears<.85?a.ears*3:undefined});
      }else if(a.state==="emerging"&&hare){
        v.sprite("orchard.rabbit_climb",x+((a.position-a.home)+a.direction*.20*(1-a.emergence))*scale,y,a.direction*u*1.18,{sy:u*1.18,frame:a.emergence*5});
      }else{
        v.sprite("animal."+id+(a.state==="dead"?".down":".run"),x+(a.position-a.home)*scale,y,(a.direction||1)*scale*.035,{sy:scale*.035,time:clock-a.delay});
      }
    }
    v.sprite("orchard.hole_lip",x,y,u,{alpha:.86});
  }
  function animals(v){
    for(const residents of v.g.course.burrows){
      const d=v.near(residents[0].home);if(v.visible(d,3))burrow(v,residents,v.x(d),v.y(v.w.land(d)),v.z);
    }
  }

  function boats(v){
    const {g,w,z}=v;
    for(const b of g.harbour.boats){
      const d=v.near(b.position);if(!v.visible(d,3.6))continue;
      const sinceSink=v.now-b.sunkAt;
      const state=!b.hp?(sinceSink<.85?"sink":"wreck"):b.burningAt!==null?"fire":b.hp===1?"damage":
        b.grounded?"grounded":b.driver?"row":"float";
      const id="sea.boat"+b.id+"_"+state,a=v.atlas.assets[id];
      const time=!b.hp?sinceSink:b.burningAt!==null?v.now-b.burningAt:b.driver?v.now:v.env;
      const i=indexAt(a,time),deck=a.anchors[i].deck;
      const y=v.y(w.deck+b.swell)+(b.grounded?.13*z:0)+(!b.hp?clamp(sinceSink/.85)*z*.62:0);
      const sx=2*w.hullHalf*z/69,sy=(w.deck-w.sea)*z/10;
      const {m}=v.sprite(id,v.x(d),y,sx,{sy,pivot:deck,frame:i});
      if(b.hp&&b.burningAt!==null){
        const fire=point(m,a.anchors[i].fire);
        v.sprite("fx.fire",...fire,z*.042,{time});v.sprite("fx.smoke",fire[0],fire[1]-.38*z,z*.035,{time});
      }
      if(b.hp && b.state==="moored"){
        const at=point(m,a.anchors[i].cleat);
        v.line([at,[at[0]-z*.32,at[1]+(b.grounded?.05:.14)*z],[at[0]-.73*z,at[1]+.02*z]],Math.max(1,z*.035),"#575757");
      }
      if(v.now-b.hitAt<.35)v.sprite("fx.boat_hit",v.x(d),y,z*.047,{time:v.now-b.hitAt});
      if(b.hp&&b.hp<2)v.sprite("ui.hull_"+b.hp,v.x(d),y-.8*z,clamp(z/43,.52,1.05));
    }
    const waterPulse=g.orchard.strikes.find(s=>s.position!==null&&s.waterHit&&v.env>=s.impact&&v.env<s.impact+.65);
    if(waterPulse)v.section(w.course.sea,w.course.farPier,(a,b)=>{
      const shock=v.env-waterPulse.impact;
      for(let d=Math.max(a,Math.floor(v.f.left/3)*3);d<Math.min(b,v.f.right+2);d+=3)
        v.sprite("fx.conduction",v.x(d),v.y(w.sea),z*.066,{time:shock,alpha:1-shock/.65});
    });
  }

  function houses(v){
    const {w,z}=v,origin=v.near(w.course.yard+90)-90;
    w.houses.forEach((h,i)=>{
      const l=origin+h.a,r=origin+h.b;
      if(r<v.f.left-.6||l>v.f.right+.6)return;
      const roof=d=>w.top(h,d-origin),eave=w.pier+h.eave;
      const bays=Math.round((r-l)/4.8),bay=(r-l)/bays,key="port."+STORE_IDS[i];
      for(let n=0;n<bays;n++){
        const d=l+n*bay,e=d+bay;
        if(e<v.f.left||d>v.f.right)continue;
        const floor=v.y(w.land((d+e)/2)),top=v.y(eave);
        v.fit(key+"_interior",v.x(d),top,bay*z+.7,Math.max(z*.8,floor-top+2));
      }
      // Tall gables sit behind the front roof walk. Their native proportions
      // survive the long bays; the continuous slate lip is the walkable edge.
      const mid=(l+r)/2;
      v.poly([[v.x(l),v.y(eave)],[v.x(mid),v.y(roof(mid))],[v.x(r),v.y(eave)],[v.x(r),v.y(eave)+2],[v.x(l),v.y(eave)+2]],"#747474");
      const roofAsset=v.atlas.assets[key+"_roof"],ink=roofAsset.frames[0].ink;
      for(const [place,span] of [[.20,.28],[.59,.40],[.87,.20]]){
        const d=mix(l,r,place),width=(r-l)*span*z;
        const height=width*(ink[3]-ink[1])/(ink[2]-ink[0])*.86;
        v.fit(key+"_roof",v.x(d)-width/2,v.y(roof(d))-height+z*.12,width,height);
      }
      const tile=v.atlas.assets["port.tile_roof"].frames[0],source=[tile.rect[0]+11,tile.rect[1]+8,40,7];
      for(const [start,end] of [[l,mid],[mid,r]]){
        for(let d=start;d<end-1e-6;d+=1.8){
          const e=Math.min(end,d+1.8);
          if(e<v.f.left||d>v.f.right)continue;
          const yy=v.y(roof(d));
          v.image(tile.page,source,[(v.x(e)-v.x(d)+.3)/40,(v.y(roof(e))-yy)/40,0,z*.025,v.x(d),yy],1,{asset:"port.tile_roof",index:0});
        }
        v.line([[v.x(start),v.y(roof(start))],[v.x(end),v.y(roof(end))]],Math.max(1,z*.042),"#454545");
      }
      strip(v,"port.tile_eave",l,r,()=>eave,3.1);
    });
    for(const s of [...w.platforms,...w.walls]){
      const a=origin+s.a,b=origin+s.b;if(b<v.f.left||a>v.f.right)continue;
      if(s.kind==="wall"){
        const base=v.y(w.land((a+b)/2)),top=v.y(w.top(s,s.a));
        v.fit("port.tile_low_wall",v.x(a),top,(b-a)*z,Math.max(1,base-top));
      }else strip(v,"port.tile_gallery",a,b,d=>w.top(s,d-origin),3);
    }
  }
  function crane(v){
    const {g,w,z}=v,cr=w.crane,d=v.near(cr.foot);if(!v.visible(d,8))return;
    const a=v.atlas.assets["port.crane_frame"],foot=a.pivot,anchors=a.anchors[0];
    const sx=(cr.foot-cr.tip)*z/(foot[0]-anchors.tip[0]),sy=cr.tipHeight*z/(foot[1]-anchors.tip[1]);
    const {m}=v.sprite("port.crane_frame",v.x(d),v.y(w.pier),sx,{sy});
    const axle=point(m,anchors.axle),tip=point(m,anchors.tip);
    v.sprite("port.treadwheel",...axle,sy*.80,{time:v.env});
    v.sprite("port.drum",...axle,sy*.58,{time:v.env});
    v.sprite("worker.tread",axle[0]+sy*5,axle[1]+sy*16,sy*.65,{time:v.now});
    const b=g.port.suspended,h=g.port.hoist,hx=v.x(v.near(h.x)),hy=v.y(h.bottom+b.height+.43);
    const end=b.attached&&b.brokenAt===null?v.y(b.base+b.height):hy;
    const charge=b.windCharge??0;
    const rid=b.attached?(charge>.55?"port.rope_wind":charge>0?"port.rope_sway":"port.rope_vertical"):"port.rope_unlatch";
    const rope=v.atlas.assets[rid],ri=b.attached&&charge>0?Math.round(charge*(rope.count-1)):indexAt(rope,b.dropProgress);
    const top=rope.anchors[ri].top,hook=rope.anchors[ri].hook;
    const dy=hook[1]-top[1],rx=z*.044,ry=(end-tip[1])/dy,skew=(hx-tip[0]-(hook[0]-top[0])*rx)/dy;
    v.emit(rid,ri,[rx,0,skew,ry,tip[0]-top[0]*rx-top[1]*skew,tip[1]-top[1]*ry]);
    v.sprite("port.hook",hx,end-z*.09,z*.020);
  }
  function cargo(v){
    const {g,w,z}=v;
    for(const b of g.port.crates){
      const d=v.near(b.position);
      if(!b.visible||!v.visible(d,2))continue;
      const x=v.x(d),floor=v.y(w.land(d));
      if(b.brokenAt!==null){
        const t=b.kind==="suspended"?(b.popAge??0):v.now-b.brokenAt;
        if(t<.55)v.sprite(b.kind==="suspended"?"port.crate_break":b.kind==="cache"?"port.cache_break":"port.normal_break",x,floor,z*.047,{time:t});
        else v.sprite("port.splinters",x,floor,z*.036,{frame:0});
        if(b.loot&&!b.taken){
          const loot={sling:"item.slingshot",shield:"item.shield",boost:"item.ration"}[b.loot];
          const lx=v.x(v.near(b.lootX??b.position+.38));
          v.sprite(loot,lx,v.y(b.lootZ)-z*(b.loot==="sling"?.24:.06),z*(b.loot==="sling"?.059:.039),
            {owner:"crate",angle:b.loot==="sling"&&!b.lootReady?.45*Math.sin(t*10):0});
        }
        continue;
      }
      let id="port.crate_sealed",i;
      if(b.kind==="suspended"){
        const charge=b.windCharge??0;
        id=!b.attached?"port.crate_fall":charge>.55?"port.crate_lean":charge>0?"port.crate_sway":"port.crate_hung";
        i=Math.round((b.attached?charge:b.dropProgress)*(v.atlas.assets[id].count-1));
      }else if(b.kind==="cache")id=b.breakable?"port.crate_cache_ready":"port.crate_push";
      else if(b.breakable)id="port.crate_wet";
      const clock=b.kind==="suspended"&&g.course.exposure.value>0?g.course.exposure.value:v.env;
      v.fit(id,x-.53*z,v.y(b.base+b.height),1.06*z,b.height*z,{time:clock,frame:i});
      if(v.now-b.bouncedAt<.22)v.sprite("fx.spark",x,v.y(b.base+b.height),z*.03,{time:v.now-b.bouncedAt});
    }
    if(!g.port.slingTaken&&g.port.slingExposed){
      const d=v.near(g.port.slingPosition);
      if(v.visible(d))v.sprite("item.slingshot",v.x(d),v.y(w.land(d)+.35),z*.047);
    }
  }

  function openingActor(v,r,player){
    const t=v.o.t;
    if(player){
      if(t<1.49)return ["black.proud_walk",v.o.walked*.92/1.44];
      if(t<1.65)return ["black.surprise",t-1.49];
      if(t<2.16)return ["black.pulled",t-1.65];
      if(t<5.91)return ["black.get_up",Math.max(0,t-5.53)];
      if(t<6.16)return ["black.missing_bag",t-5.91];
      if(t<6.40)return ["black.fist",t-6.16];
      if(t<6.79)return ["black.angry_start",t-6.40];
      return ["black.run_stone",r.x/6.35];
    }
    if(t<4.10)return ["white.peek",Math.max(0,t-3.83)];
    if(t<4.43)return ["white.scan",t-4.10];
    if(t<4.89)return ["white.emerge",t-4.43];
    if(t<5.85)return ["white.smirk",t-4.89];
    return ["white.escape_run",r.x/6.2];
  }
  function raceActor(v,r,player){
    const {g,w,now}=v,who=player?"black.":"white.";
    if(g.phase==="caught")return [player?"black.catch":"white.caught",v.options.resultAge??0];
    if(g.phase==="expired")return [player?"black.miss":"white.escape_win",v.options.resultAge??0];
    if(r.stunUntil>now)return [who+((r.stunCause==="water"||r.stunCause==="lightning")?"electric":player?"prone":"hit"),now];
    if(r.tripUntil>now){
      const t=.95-(r.tripUntil-now);
      return [who+(t<.24?"trip":t>.69?"get_up":player?"prone":"trip"),Math.max(0,t)];
    }
    if(r.guardFlashUntil>now && player)return ["black.shield_block",now-(r.guardFlashUntil-.75)];
    if(now-r.stunUntil<.19&&r.stunCause)return [player?"black.recover":"white.get_up",now-r.stunUntil];
    const hit=now-g.slowUntil+1.5;
    if(!player&&g.slowUntil>now&&hit<.16)return ["white.hit",Math.max(0,hit)];
    if(player&&g.port.playerSlingAim){
      const aim=g.port.playerSlingAim,left=aim.fireAt-now;
      if(left<=.055)return ["black.sling_fire",Math.max(0,.055-left)];
      const age=now-aim.started;
      return ["black.sling_aim",age<.34?age:.34+mod(age-.34,.68)];
    }
    const release=now-(player?g.lastThrowAt:r.firedAt);
    if(player&&g.lastUseKind==="sling"&&release<.465){
      return release<.170?["black.sling_fire",.055+release]:["black.sling_recover",release-.170];
    }
    if(release<.32){
      if(!player)return ["white."+(r.firedWeapon==="gun"?"stunner":"sling")+(release<.16?"_fire":"_recover"),release];
      if(g.lastUseKind==="gun")return [release<.12?"black.pulse_fire":"black.pulse_recoil",release];
      const animal=g.lastUseKind==="hare"?"rabbit_":g.lastUseKind==="hedgehog"?"hedgehog_":"";
      return ["black."+animal+"throw_"+(release<.14?"release":"recover"),release];
    }
    if(!player && (g.port.attacks.gun.aim||g.port.attacks.sling.aim))return ["white."+(g.port.attacks.gun.aim?"stunner":"sling")+"_aim",now];
    if(r.boat && r.height<.08)return [who+"row",now];
    const jumped=now-r.jumpedAt;
    if(r.height>.025||r.verticalSpeed>0){
      if(!player)return [r.platform?.kind==="roof"||w.terrain(r.distance)==="port"?"white.vault":"white.dodge_jump",jumped];
      if(r.surfUntil>now)return ["black.wave_jump",jumped];
      return ["black."+(jumped<.043?"jump_charge":jumped<.14?"jump_takeoff":Math.abs(r.verticalSpeed)<.78?"jump_apex":r.verticalSpeed>0?"jump_rise":"jump_fall"),jumped];
    }
    if(w.swimming(r))return [who+"swim",now];
    if(now-r.landedAt<.105)return [player?"black.land":"white.roof_land",now-r.landedAt];
    if(!player){
      if(r.obstacleEscape==="waiting"||r.travelSpeed<.01)return ["white.idle",now];
      const id={notice:"notice",duck:"duck",sprint:"burst"}[r.action]??"escape_run";
      return ["white."+id,r.distance/6.2];
    }
    const moving=r.travelSpeed>.01||now<=.01;
    if(r.crouch>.10){
      return moving?["black.crouch_move",r.distance/6.35]:["black.crouch_idle",r.crouch*.40];
    }
    if(!moving){
      const id={stone:"hold_stone",gun:"hold_stunner",animal:r.animals[0]?.species==="hare"?"carry_rabbit":"carry_hedgehog"}[g.heldItem]??"hold_empty";
      return [r.height>.12?"black.ledge":"black."+id,now];
    }
    if(w.terrain(r.distance)==="slope")return [g.course.poolDepth(r.distance)>.15?"black.wade":"black.slide",now];
    return [g.heldItem==="stone"?"black.run_stone":r.boostUntil>now?"black.sprint":"black.run",r.distance/6.35];
  }
  function figure(v,id,time,x,y,unit,opts){
    const a=v.atlas.assets[id],i=indexAt(a,Number.isFinite(time)?time:0),sockets=a.anchors[i];
    const m=matrix(x,y,unit,unit*(opts.squash??1),opts.angle??0,a.pivot);
    const layers=[],back=a.attachments?.[i]??[];
    for(const att of back){
      if(att.asset==="item.oar" || (att.asset==="item.moneybag"&&opts.bag) || att.asset===opts.held)layers.push(att);
    }
    if(opts.bag && !layers.some(p=>p.asset==="item.moneybag"))layers.push({asset:"item.moneybag",anchor:"back",offset:[-5,-1],z:"back"});
    if(opts.held && !layers.some(p=>p.asset===opts.held))layers.push({asset:opts.held,anchor:layers.some(p=>p.asset==="item.oar")?"offhand":"hand",offset:[0,0],z:"front"});
    function attached(att){
      const at=sockets[att.anchor];if(!at)return;
      const part=v.atlas.assets[att.asset],f=clamp(att.frame??0,0,part.count-1),offset=att.offset??[0,0];
      const local=matrix(at[0]+offset[0],at[1]+offset[1],att.flip_x?-1:1,1,-(att.angle_deg??0)*Math.PI/180,part.pivot);
      v.emit(att.asset,f,compose(m,local),1,opts.owner);
    }
    for(const att of layers)if(att.z==="back")attached(att);
    if(opts.legs){
      // Fire/aim own the torso and both hand sockets. Moving feet always
      // follow unwrapped distance, even if the mouse moves every frame.
      const legs=v.atlas.assets[opts.legs],j=indexAt(legs,opts.stride),cut=y-unit*(opts.low?4.5:6);
      const lm=matrix(x,y,unit,unit,0,legs.pivot);
      v.clip(x-60*unit,cut,120*unit,y+6*unit-cut);v.emit(opts.legs,j,lm,1,opts.owner);v.pop();
      v.clip(x-60*unit,y-70*unit,120*unit,cut-y+70*unit);v.emit(id,i,m,1,opts.owner);v.pop();
    }else v.emit(id,i,m,1,opts.owner);
    if(opts.age>0 && sockets.head){
      const at=point(m,sockets.head);
      v.sprite("actor.age_overlay",...at,unit,{alpha:opts.age,owner:opts.owner});
    }
    for(const att of layers)if(att.z!=="back")attached(att);
    return {m,i,sockets};
  }
  function activeItem(g,r,player){
    if(!player)return r.gunAmmo||g.port.attacks.gun.aim?"item.stunner":r.hasSling?"item.slingshot":null;
    if(g.heldItem==="sling"&&r.hasSling)return "item.slingshot";
    if(g.heldItem==="stone"&&r.pebbles)return "item.stone";
    if(g.heldItem==="gun"&&r.gunAmmo)return "item.stunner";
    if(g.heldItem==="animal"&&r.animals.length)return "animal."+(r.animals[0].species==="hare"?"rabbit":"hedgehog")+".carried";
    return null;
  }
  function runner(v,player){
    const {g,w,z,o}=v,r=player?g.player:g.target,p=o?(player?o.p:o.q):r;
    if(o&&!p.visible)return;
    const d=o?p.x:r.distance;if(!v.visible(d,3))return;
    const x=v.x(d),base=v.y(o?mix(w.land(d),0,o.close):w.support(r)),unit=z*ACTOR_PIXEL;
    const [id,time]=o?openingActor(v,p,player):raceActor(v,r,player);
    const bag=o?p.bag:(g.phase==="caught")===player;
    let held=o?(player&&o.t>=6.79?"item.stone":null):id.endsWith(".row")||id.endsWith(".swim")?null:activeItem(g,r,player);
    if(id.startsWith("black.sling_"))held="item.slingshot";
    if(id.startsWith("white.sling_"))held="item.slingshot";
    if(id.startsWith("white.stunner_")||id.startsWith("black.pulse_"))held="item.stunner";
    if(id.includes("throw_release")||id.includes("throw_recover"))held=null;
    const foot=base+(o?p.sink*z:-r.height*z);
    v.rect(x-z*.35,base,z*.70,Math.max(1,z*.045),"#343434",.27);
    if(o)v.clip(x-z*3,base-z*4,z*6,z*4+1);
    const upper=player&&!o&&(id.startsWith("black.sling_")||id.includes("throw_release")||id.includes("throw_recover")||
      id.startsWith("black.pulse_")||id==="black.shield_block"||id==="black.recover");
    const low=r.crouch>.10,legs=upper&&r.travelSpeed>.01&&!r.boat&&!w.swimming(r)&&r.height<.05?
      (low?"black.crouch_move":"black.run"):null;
    const squash=upper?w.bodyHeight(r)/1.9:1;
    const body=figure(v,id,time,x,foot,unit,{bag,held,legs,low,squash,stride:r.distance/6.35,owner:player?"player":"rival",
      age:player&&!o?smooth(v.now/g.duration):0,angle:o?p.tilt*.45:0});
    if(o)v.pop();
    if(o && player && o.hum){
      const at=point(body.m,body.sockets.mouth);
      v.rect(at[0]-unit*.5,at[1]-unit*.4,unit*1.25,unit*(.45+o.hum.strength),"#f0f0f0");
      v.sprite("fx.hum_bubble",at[0]+z*(.96+o.hum.age*.65),at[1]-z*1.13,unit*.55,{time:o.hum.age,alpha:o.hum.strength});
    }
    if(o)return;
    if(r.shield)v.sprite("ui.shield",x-z*.62,foot-z*1.45,clamp(z*.024,.6,1.25));
    if(r.stunUntil>v.now)v.sprite(r.waterShock?"fx.conduction":"fx.stun",x,foot-z*1.82,z*.042,{time:v.now});
    if(r.guardFlashUntil>v.now)v.sprite("fx.shield_break",x,foot-z,z*.060,{time:v.now-r.guardFlashUntil+.75});
    if(r.boostUntil>v.now)v.sprite("fx.fast",x-z*.60,foot-z*.65,z*.035,{time:v.now});
    const pickup=v.now-r.boostUntil+4;
    if(r.boostUntil>v.now && pickup>=0&&pickup<.40)
      v.sprite(r.boostSource==="fruit"?"feedback.pickup_apple":"feedback.pickup_boost",x,foot-z*1.62,z*.044,{time:pickup});
    if(!player&&g.slowUntil>v.now)v.sprite("fx.slow",x,foot-z*1.85,z*.033,{time:v.now});
    if(v.now-r.landedAt<.18)v.sprite(r.platform?"feedback.roof_land":"fx.landing",x,base,z*.039,{time:v.now-r.landedAt});
    if(player&&(r.streetBlock||r.blockedBy)&&r.height<.10)v.tag(r.blockedBy?"Jump the log":r.streetBlock.kind==="wall"?"Vault the wall":"Jump to the eaves",x,foot-z*2.15-8);
    if(!player&&v.now-r.foundSlingAt<1.35)v.tag("Slingshot found",x,foot-z*2.2-8);
    if(player&&g.phase==="caught"&&(v.options.resultAge??0)<.60)
      v.sprite("fx.money_recover",x,foot-z*1.65,z*.065,{time:v.options.resultAge??0});
  }

  function merchant(v){
    const {g,w,z}=v,m=g.port.merchant,d=v.near(m.position);
    if(!v.visible(d,8))return;
    const x=v.x(d),y=v.y(w.land(d)),px=x+w.poleOffset*z,cap=y-w.flagTop*z;
    const fw=w.flagWidth(z,v.f.flagPixels)*z;
    v.fit("port.shop_awning",x-1.48*z,y-2.36*z,2.42*z,.48*z);
    v.fit("port.shop_counter",x-1.08*z,y-.79*z,.86*z,.79*z);
    v.fit("port.shop_pole",px-.073*z,cap,.146*z,w.flagTop*z);
    v.fit(v.phase==="wind"?"port.flag_wind":"port.flag_calm",px,cap+3,fw,18);
    v.text("Armory",px+fw/2-1,cap+12,11,"center","#191919");
    const down=m.stunnedUntil>v.now,delta=v.now-(m.stunnedUntil-5);
    const slot=g.course.shopSlot,warning=slot?.mode==="rod"&&v.env>=slot.warning&&v.env<slot.impact;
    const seen=x>=0&&x<=v.f.width;
    const state=down?(delta<.32?"drop":"down"):m.stunnedUntil>0&&v.now-m.stunnedUntil<.32?"rise":
      !m.hasGun?"empty":warning?"alert":seen?"talk":"idle";
    figure(v,"merchant."+state,down?delta:v.now,x,y,z*.060,{owner:"merchant",held:m.hasGun&&!down?"item.stunner":null});
    if(down&&m.hasGun){
      const fall=clamp(delta/.36),sx=x+mix(.20,.35,fall)*z,sy=y-(1-fall*fall)*.84*z;
      v.sprite(fall<1?"item.stunner.drop":"item.stunner.ground",sx,sy,z*.049,{frame:Math.floor(fall*4),owner:"ground"});
    }
    if(!seen)return;
    if(down){v.tag(m.hasGun?"Stun gun · 2 shots":"Stunned",x,y-z*1.68-12);return;}
    if(!m.hasGun)return;
    const half=72,left=x-1.48*z-7-half,right=px+fw+7+half;
    const fits=left>=half+2||right+half<=v.f.width-2;
    const tx=left>=half+2?left:clamp(right,half+2,v.f.width-half-2);
    const ty=fits?y-2.15*z-29:cap-34;
    v.tag("Over my dead body.",tx,ty);v.tag("You can’t afford this gun.",tx,ty+19);
  }
  function hedge(v,front){
    const b=v.near(-4.35);if(!v.visible(b,3))return;
    const t=v.o?.t??0,stage=t<1.65?"idle":t<2.16?"pull":t<3.83?"scuffle":t<5.45?"settle":"idle";
    const time=stage==="idle"?(v.o?.walkClock??v.env):t-({pull:1.65,scuffle:2.16,settle:3.83}[stage]);
    const x=v.x(b)+(v.o?.scuffle??0)*.10*v.z,y=v.y(v.w.land(b));
    const id="opening.bush_"+(front?"front_":"back_")+stage;
    v.sprite(id,x,y,v.z*.041,{time});
    if(!front||!v.o)return;
    if(v.o.tug>.34&&v.o.tug<.985){
      const ease=(v.o.tug-.34)/.65;
      v.sprite("opening.last_foot",x+(-1.30+.47*ease)*v.z,y-.25*v.z,v.z*.057,{time:t-1.65});
      v.sprite("opening.last_tie",x+(-1.20+.46*ease)*v.z,y-.58*v.z,v.z*.050,{time:t-1.65});
    }
    for(const [i,beat] of [2.24,2.70,2.87,3.42].entries()){
      const dt=t-beat;if(dt<0||dt>.43)continue;
      v.sprite(i%2?"fx.star":"fx.burst",x+(i%2?.61:-.55)*v.z,y-1.7*v.z,v.z*.057,{time:dt});
      v.sprite("fx.leaves",x,y-1.10*v.z,v.z*.082,{time:dt});
      if(i!==2)v.text(["Ding!","Clink!","","Clatter!"][i],x+(i%2?.66:-.6)*v.z,y-v.z*(2.14+dt),clamp(v.z*.26,12,24),"center","#292929",1-dt/.47);
    }
  }
  function signs(v){
    for(const [pos,lines] of [[17,["Space to jump","Hold Shift to rewind"]],[39,["Click or tap to throw"]],[v.w.course.yard-6.9,["Roofs ↑","Arcade →"]]]){
      const d=v.near(pos);if(!v.visible(d,1.8))continue;
      const x=v.x(d),y=v.y(v.w.land(d)),top=y-Math.max(55,v.z*2.38);
      v.rect(x-1.4,top,2.8,y-top,"#656565");
      for(const [i,label] of lines.entries())v.tag(label,x,top+19*i,"center",false);
    }
  }
  function projectiles(v){
    const {g,z}=v;
    for(const s of g.stones){
      if(!v.visible(s.distance,2))continue;
      const id=s.animal?"animal."+(s.animal.species==="hare"?"rabbit":"hedgehog")+".air":"item.stone";
      const x=v.x(s.distance),y=v.y(s.height);
      v.sprite(s.animal?"fx.trail_animal":"fx.trail_stone",x-Math.sign(s.sideSpeed)*z*.3,y,z*.029,{time:s.age});
      v.sprite(id,x,y,z*(s.animal?.037:.045),{time:s.age,angle:s.age*4});
    }
    for(const [kind,owner] of [["sling",g.target],["gun",g.target],["sling",g.player]]){
      const points=g.port.warningPath(g,kind,owner);
      if(points.length>1 && points.some(p=>v.visible(p[0],1))){
        // Alternating light/dark dashes stay legible against the grey sea or slate.
        for(let i=1;i<points.length;i++)if(i%3!==0){
          v.line([[v.x(points[i-1][0]),v.y(points[i-1][1])],[v.x(points[i][0]),v.y(points[i][1])]],2,owner===g.player?"#f5f5f5":"#252525",.92);
        }
        if(owner===g.target){
          const x=clamp(v.x(owner.distance),50,v.f.width-50),y=v.y(v.w.support(owner)+owner.height+2.1)-25;
          v.tag(kind==="gun"?"Stun shot!":"Slingshot!",x,y);
        }
      }
    }
    for(const s of g.port.shots){
      if(!v.visible(s.x,2))continue;
      const pulse=s.kind==="gun",x=v.x(s.x),y=v.y(s.z);
      v.sprite(pulse?"fx.trail_pulse":"fx.trail_pellet",v.x(s.previousX),v.y(s.previousZ),z*.043,{time:s.age});
      v.sprite(pulse?"item.stun_pulse":"item.sling_pellet",x,y,z*.043,{time:s.age});
    }
  }
  function atmosphere(v){
    const {g,f,w,z}=v,storm=v.phase==="storm";
    if(v.phase==="rain"||storm){
      const u=clamp(z/34,.78,1.55),dx=(storm?58:87)*u,dy=(storm?56:81)*u;
      const motion=v.env*(storm?175:135)*u;
      const sheet=g.rewinding?"fx.rain_reverse":"fx.rain";
      for(let row=-1;row<Math.ceil(f.height/dy)+1;row++){
        const y=row*dy+mod(motion,dy);
        for(let col=-1;col<Math.ceil(f.width/dx)+1;col++){
          const x=col*dx+mod(row*31-v.centre*z*.16-v.env*24,dx);
          v.sprite(sheet,x,y,u,{time:(g.rewinding?-v.env:v.env)+.09*(row+col),alpha:storm?.75:.55});
        }
      }
      for(let i=Math.floor(f.left/2);i*2<f.right;i++){
        const d=i*2+hash(i+23);if(mod(v.env+i*.37,1.1)>.3)continue;
        v.sprite(w.terrain(d)==="sea"?"fx.ring":"fx.splash",v.x(d),v.y(w.surface(d)),z*.031,{time:mod(v.env+i*.37,1.1)});
      }
    }else if(v.phase==="wind"){
      for(let i=0;i<Math.ceil(f.width/68);i++){
        const x=mod(i*117+v.env*(56+hash(i)*32),f.width+95)-45;
        const y=f.height*(.27+.43*hash(i+12))+.14*z*Math.sin(v.env*1.6+i);
        v.sprite(i%3?"fx.wind":"fx.leaf_single",x,y,clamp(z*.035,.7,1.6),{time:v.env+i*.33,alpha:.84});
      }
    }
    for(const s of g.orchard.strikes){
      if(s.position===null)continue;
      const d=v.near(s.position);if(!v.visible(d,1.2))continue;
      const x=v.x(d),y=v.y(w.surface(d)),rod=s.mode==="rod",tip=rod?y-w.flagTop*z:y;
      if(v.env>=s.warning && v.env<s.impact){
        const age=v.env-s.warning,left=s.impact-v.env,size=clamp(z*.044,1.15,2);
        const ty=rod?tip-28:y-size*27-10;
        v.line([[x-1.35*z,y],[x+1.35*z,y]],3,"#bb2629",.82);
        v.sprite("fx.lightning_warn_red",x,y,size,{time:age});
        if(rod)v.line([[x,ty+9],[x,tip-2]],2,"#bb2629");
        v.tag((Math.ceil(left*10)/10).toFixed(1)+" s",clamp(x,22,f.width-22),ty);
      }else if(v.env>=s.impact && v.env<s.impact+.40){
        const age=v.env-s.impact;
        v.sprite("fx.bolt",x,tip,z*.045,{sy:Math.max(1,tip+4)/56,time:age,alpha:1-age/.40});
        v.sprite("fx.arc",x,tip,z*.066,{time:age});
      }
    }
  }
  function closeup(v){
    const box=v.f.inset;if(!box||box.alpha<=.015)return;
    const {x,y,width,height,scale}=box,alpha=box.alpha,start=v.ops.length;
    v.clip(x,y,width,height);
    v.rect(x,y,width,height,"#ededed");
    v.image("bg.orchard",[804,575,224,109],[width/224,0,0,height/109,x,y]);
    const ground=y+height*.67;
    v.rect(x,ground,width,height*.34,"#a4a4a4");v.line([[x,ground],[x+width,ground]],2,"#555555");
    burrow(v,v.g.course.rabbitBurrow,x+width*.5,ground,scale,true);
    v.line([[x+1,y+1],[x+width-1,y+1],[x+width-1,y+height-1],[x+1,y+height-1],[x+1,y+1]],2,"#5a5a5a");
    v.pop();
    if(alpha<1)for(let i=start;i<v.ops.length;i++)if(v.ops[i].alpha!==undefined)v.ops[i].alpha*=alpha;
  }
  function hud(v){
    const {g,f,options}=v,s=options.stage??(v.o?"intro":g.phase==="running"?"running":"result");
    if(s==="title"){
      const stacked=f.width<600,id=stacked?"opening.logo_stack":"opening.logo_wide";
      const a=v.atlas.assets[id],unit=Math.min(f.width*(stacked?.82:.76)/a.size[0],f.height*(stacked?.20:.15)/a.size[1]);
      v.sprite(id,f.width*.5,Math.max(18,f.height*.095),unit);
      return;
    }
    if(s!=="running")return;
    const ui=options.hud;
    if(ui?.dial){
      const [x,y,width,height]=ui.dial,u=Math.min(width,height)/65,cx=x+width*.5,cy=y+height*.5;
      v.sprite("ui.dial",cx,cy,u);
      for(const phase of ["clear","rain","storm","wind","after"])v.sprite("ui.sector_"+phase,cx,cy,u,{alpha:phase===v.phase?1:.60});
      v.sprite("ui.hand_weather",cx,cy,u,{angle:TAU*g.course.localTime(g.environmentTime)/g.course.sky.period});
      v.sprite("ui.hand_remaining",cx,cy,u,{angle:TAU*g.timeLeft/g.duration});
      v.sprite("ui.hub",cx,cy,u);
    }
    if(ui?.item){
      const [x,y,width,height]=ui.item;
      const slot={stone:"stone",animal:"animal",gun:"stunner",sling:"empty",empty:"empty"}[g.heldItem]??"empty";
      v.fit("ui.slot_"+slot,x,y,width,height);
      if(g.heldItem==="sling"){
        v.rect(x+width*.15,y+height*.16,width*.70,height*.66,"#dddddd");
        v.fit("item.slingshot",x+width*.25,y+height*.12,width*.50,height*.72,{frame:0});
      }
    }
    if(ui?.crouch&&ui.crouch[2]>0){
      const [x,y,width,height]=ui.crouch;
      v.fit(ui.touch?"ui.key_touch_crouch":"ui.key_ctrl",x,y,width,height,{frame:g.player.crouchHeld?1:0});
    }
    if(ui?.weather){
      const [x,y,width,height]=ui.weather;v.fit("ui.weather_"+v.phase,x,y,width,height);
    }
    if(g.rewinding&&ui?.dial){
      const [x,y,width,height]=ui.dial;
      v.fit("ui.rewind",x+width*.65,y+height*.64,width*.18,height*.16);
    }
    if(options.aim){
      const p=options.aim,sz=clamp(v.z*.54,15,27);
      v.fit("ui.crosshair",p.x*f.width-sz/2,p.y*f.height-sz/2,sz,sz);
    }
  }
  function buildFrame(game,frame,openingPose,atlas,options={}){
    const v=new Drawing(game,frame,openingPose,atlas,options);
    if(!v.o || v.o.close<1){backdrop(v);ground(v);}
    if(v.o?.close>0)strollField(v);
    if(!v.o?.isTitle){
      if(!v.o || v.o.close<1){houses(v);crane(v);animals(v);boats(v);cargo(v);merchant(v);signs(v);}
      orchard(v,false);hedge(v,false);
    }
    runner(v,false);runner(v,true);
    if(!v.o?.isTitle){hedge(v,true);orchard(v,true);apples(v);}
    if(!openingPose){projectiles(v);atmosphere(v);closeup(v);}
    const uiStart=v.ops.length;
    hud(v);
    if(!openingPose)for(let i=uiStart;i<v.ops.length;i++)v.ops[i].layer="hud";
    return v.ops;
  }
  return Object.freeze({buildFrame,indexAt,version:1});
})();
globalThis.RobberyArt=RobberyArt;
if(typeof module!=="undefined" && module.exports)module.exports=RobberyArt;
