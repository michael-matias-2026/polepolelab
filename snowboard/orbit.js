import * as T from './vendor/three.module.min.js';
import {W,H,clamp,mix} from './geo.js';
import {pick,pickArea} from './trails.js';

export const compact=()=>innerWidth<760 && innerHeight>innerWidth;
const point=(x,y,z)=>({x,y,z});
export function opening(){
  if(compact())return {pos:point(-2980,2580,-2670),target:point(140,1320,-275),fov:58};
  return {pos:point(-3120,2550,-2980),target:point(340,1430,-380),fov:innerWidth/innerHeight>2?38:45};
}
export function shot(view){
  const {pos,target,fov}=opening();
  view.look(pos,target,fov);
}
const radians=Math.PI/180;
function initial() {
  const narrow=compact();
  // North up, with the hotel and both valley stations near the centre.
  const short=innerHeight<631;
  return {x:-415,z:narrow||short?-670:-435,y:1090,yaw:0,pitch:54*radians,
    d:narrow?Math.max(2010,1050*innerHeight/innerWidth):short?Math.max(1450,innerHeight*4.55):3390,dx:0,dy:0};
}
export function groundAt(view,x,y) {
  const camera=view.camera;
  const from=camera.position;
  const ray=new T.Vector3(x/innerWidth*2-1,1-y/innerHeight*2,.5).unproject(camera).sub(from).normalize();
  const test=s=>{
    const a=from.x+s*ray.x,b=from.z+s*ray.z;
    return Math.abs(a)<W/2&&Math.abs(b)<H/2&&view.world.height(a,b)>from.y+s*ray.y;
  };
  let s=0;
  while(s<30000){
    const t=s+clamp(s*.025,10,75);
    if(test(t)){
      let hi=t,lo=s;
      for(let k=0;k<14;k++) {
        const mid=(hi+lo)/2;
        if(test(mid))hi=mid;else lo=mid;
      }
      const p=ray.multiplyScalar(hi).add(from);
      p.y=view.world.height(p.x,p.z);
      return p;
    }
    s=t;
  }
}
function shortest(d){return Math.atan2(Math.sin(d),Math.cos(d));}
export const reduceMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Orbit {
  constructor(view,events) {
    this.view=view;
    this.events=events;
    this.current=initial();
    this.goal={...this.current};
    this.bind();
  }
  set(state,snap=false){
    Object.assign(this.goal,state);
    const g=this.goal;
    g.x=clamp(g.x,-W*.5+25,W*.5-25);
    g.z=clamp(g.z,-H*.5+25,H*.5-25);
    g.d=clamp(g.d,140,compact()?27000:20500);
    g.pitch=clamp(g.pitch,.17,Math.PI*.4999);
    if(snap||reduceMotion()){
      this.current={...g};
      this.transition=null;
    }else if(!this.dragging){
      const size=Math.hypot(g.x-this.current.x,g.z-this.current.z,g.d-this.current.d);
      this.transition={start:performance.now(),from:{...this.current},duration:size>1200?630:310};
    }else this.transition=null;
    this.events.invalidate();
  }
  reset(snap=false){this.set(initial(),snap);}
  north(flat=false){this.set({yaw:0,pitch:flat?Math.PI*.4999:52*radians});}
  focus(p,d=1700) {
    this.set({x:p.x,z:p.z,y:p.y??p.alt??this.view.world.height(p.x,p.z),d,dx:0,dy:0,pitch:50*radians});
  }
  // Fit a track in the unobstructed part of the screen, including projected relief.
  frame(path,rect,route=false,snap=false) {
    if(!path.length)return;
    const min=new T.Vector3(Infinity,Infinity,Infinity),max=new T.Vector3(-Infinity,-Infinity,-Infinity);
    for(const p of path){min.min(p);max.max(p);}
    const center=min.clone().add(max).multiplyScalar(.5);
    const pitch=(route?62:51)*radians;
    const dx=(rect.left+rect.right-innerWidth)/2,dy=(rect.top+rect.bottom-innerHeight)/2;
    const pw=Math.max(40,(rect.right-rect.left)*.5),ph=Math.max(30,(rect.bottom-rect.top)*.5);
    let yaw=0;
    if(compact() && (max.x-min.x)>(max.z-min.z)*1.25) {
      // Fit long cross-valley routes diagonally across a portrait viewport.
      const first=path[0],last=path.at(-1);
      yaw=Math.atan2(first.x-last.x,first.z-last.z);
      if(Math.abs(yaw)>Math.PI*.5)yaw=shortest(yaw+Math.PI);
      yaw*=.74;
    }
    const scale=innerHeight/(2*Math.tan(this.fov()*radians*.5));
    let d=440;
    for(const p of path) {
      const x=p.x-center.x,y=p.y-center.y,z=p.z-center.z;
      const side=x*Math.cos(yaw)-z*Math.sin(yaw);
      const along=x*Math.sin(yaw)+z*Math.cos(yaw);
      const vertical=y*Math.cos(pitch)-along*Math.sin(pitch);
      const depth=y*Math.sin(pitch)+along*Math.cos(pitch);
      d=Math.max(d,depth+scale*Math.max(Math.abs(side)/pw,Math.abs(vertical)/ph)*1.18);
    }
    this.set({x:center.x,z:center.z,y:center.y,d,dx,dy,pitch,yaw},snap);
  }
  fov(){return compact()?52:43;}
  zoom(factor,x,y) {
    const g=this.goal,q={d:g.d*factor};
    if(x!==undefined){
      const p=groundAt(this.view,x,y);
      if(p)for(const k of ['x','y','z'])q[k]=mix(g[k],p[k],clamp(1-factor,-.42,.65));
    }else if(q.d<1800)q.y=this.view.world.height(g.x,g.z);
    this.set(q);
  }
  pan(dx,dy) {
    const g=this.goal;
    const k=2*g.d*Math.tan(this.fov()*radians*.5)/innerHeight;
    const c=Math.cos(g.yaw),s=Math.sin(g.yaw);
    const x=g.x-k*(dx*c+dy*s/Math.max(.4,Math.sin(g.pitch)));
    const z=g.z-k*(-dx*s+dy*c/Math.max(.4,Math.sin(g.pitch)));
    this.set({x,z,y:mix(this.view.world.height(x,z),1430,clamp((g.d-1000)/4500,0,1))});
  }
  update(dt) {
    const cur=this.current;
    let moving=false;
    const tr=this.transition;
    const alpha=tr?clamp((performance.now()-tr.start)/tr.duration,0,1):1;
    const t=tr?alpha*alpha*(3-2*alpha):1-Math.exp(-dt*30);
    for(const k of Object.keys(cur)) {
      const current=tr?tr.from[k]:cur[k];
      let delta=this.goal[k]-current;
      const angle=k==='yaw'||k==='pitch';
      if(k==='yaw')delta=shortest(delta);
      if(Math.abs(delta)<(angle ? .00015 : .12)||t>=.9999)cur[k]=this.goal[k];
      else {cur[k]=current+delta*t;moving=true;}
    }
    if(alpha>=1)this.transition=null;
    const distance=cur.d*Math.cos(cur.pitch);
    const x=cur.x+distance*Math.sin(cur.yaw),z=cur.z+distance*Math.cos(cur.yaw);
    const y=Math.max(cur.y+cur.d*Math.sin(cur.pitch),this.view.world.height(x,z)+36);
    this.view.look({x,y,z},cur,this.fov(),clamp(cur.d*.002,1,18),cur.dx,cur.dy);
    return moving;
  }
  bind() {
    const {view,events}=this,canvas=view.canvas;
    const fingers=new Map();
    let down,lastTap,timer,pan;
    const span=()=>{
      const [a,b]=[...fingers.values()];
      return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}:a;
    };
    const surfaces=[canvas,document.getElementById('labels')];
    // Capture on the canvas even if the drag began on a text label. The label
    // may disappear or change while the projection is updating.
    const start=e=>{
      if(!events.active())return;
      canvas.setPointerCapture(e.pointerId);
      this.dragging=true;
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      pan=e.button!==0||e.shiftKey;
      const label=e.target.closest('[data-feature],[data-place],[data-hotel]');
      down={x:e.clientX,y:e.clientY,label:label&&{...label.dataset},moved:fingers.size>1||pan};
      clearTimeout(timer);
    };
    canvas.addEventListener('pointermove',e=>{
      if(!fingers.has(e.pointerId)||!events.active())return;
      const a=span();
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      const b=span(),dx=b.x-a.x,dy=b.y-a.y;
      if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>5)down.moved=true;
      if(!down.moved)return;
      if(fingers.size>1){
        if(a.d>8&&b.d>8)this.zoom(a.d/b.d,b.x,b.y);
        this.pan(dx,dy);
      }else if(pan||this.goal.pitch>1.55)this.pan(dx,dy);
      else this.set({yaw:this.goal.yaw-dx*.006,pitch:this.goal.pitch+dy*.004});
    });
    const up=e=>{
      if(!fingers.delete(e.pointerId))return;
      this.dragging=fingers.size>0;
      if(e.type!=='pointerup'||down.moved||this.dragging||!events.active())return;
      const now=performance.now(),x=e.clientX,y=e.clientY;
      if(lastTap&&now-lastTap.when<280&&Math.hypot(lastTap.x-x,lastTap.y-y)<25) {
        clearTimeout(timer);
        lastTap=null;
        const p=groundAt(view,x,y);
        if(p)this.focus(p,this.goal.d*.45);
      }else {
        lastTap={x,y,when:now};
        const label=down.label;
        timer=setTimeout(()=>{
          lastTap=null;
          if(!events.active())return;
          if(label){events.label(label);return;}
          const line=pick(view,x,y,events.enabled,e.pointerType!=='mouse');
          events.tap(line||pickArea(view.world,groundAt(view,x,y),events.enabled),x,y);
        },280);
      }
    };
    for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,up);
    const wheel=e=>{
      if(!events.active())return;
      e.preventDefault();
      this.zoom(Math.exp(clamp(e.deltaY*(e.deltaMode===1 ? .022 : .0015),-.7,.7)),e.clientX,e.clientY);
    };
    for(const surface of surfaces){
      surface.addEventListener('contextmenu',e=>e.preventDefault());
      surface.addEventListener('pointerdown',start);
      surface.addEventListener('wheel',wheel,{passive:false});
    }
  }
  key(key){
    const g=this.goal;
    switch(key){
      case 'ArrowUp':case 'w':this.pan(0,65);break;
      case 'ArrowDown':case 's':this.pan(0,-65);break;
      case 'ArrowLeft':case 'a':this.pan(65,0);break;
      case 'ArrowRight':case 'd':this.pan(-65,0);break;
      case 'q':this.set({yaw:g.yaw+.18});break;
      case 'e':this.set({yaw:g.yaw-.18});break;
      case 'PageUp':this.set({pitch:g.pitch+.12});break;
      case 'PageDown':this.set({pitch:g.pitch-.12});break;
      case '=':case '+':this.zoom(.76);break;
      case '-':this.zoom(1.3);break;
      case 'Home':this.reset();break;
      default:return false;
    }
    return true;
  }
}
