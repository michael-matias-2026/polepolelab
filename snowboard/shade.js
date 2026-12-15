import * as T from './vendor/three.module.min.js';
import {clamp} from './geo.js';
import {randomStream} from './instances.js';

// Cast onto the existing terrain in plan view. Refresh only when the camera
// crosses a cell or changes course. The transparent perimeter blends back to
// the baked, lower-resolution IGN / forest lighting well before a cell change.
export function localShadows(world,scene,atmos){
  const c=document.createElement('canvas'),g=c.getContext('2d');
  c.width=c.height=512;
  const texture=new T.CanvasTexture(c);
  texture.flipY=false;
  texture.generateMipmaps=false;
  texture.minFilter=T.LinearFilter;
  const span=288,center=new T.Vector3(0,0,0);
  atmos.castField={value:texture};
  atmos.castOrigin={value:center};
  const stamps=[];
  const rand=randomStream(4145);
  for(let k=0;k<4;k++){
    const s=document.createElement('canvas');
    s.width=96;s.height=256;
    const brush=s.getContext('2d');
    brush.fillStyle='#dedede';
    brush.fillRect(46,8,4,248);
    for(let i=0;i<31;i++){
      const t=i/31,y=220-207*t,r=(1-t*.87)*(33+rand()*12);
      for(const sign of [-1,1]){
        brush.beginPath();brush.moveTo(48,y-28);
        for(let j=0;j<13;j++){
          const d=1-j/13;
          brush.lineTo(48+sign*d*r,y+rand()*13+d*17);
        }
        brush.closePath();brush.fill();
      }
    }
    stamps.push(s);
  }

  let prevPath,prevLow;
  return function update(camera,woods,low){
    const eye=camera.position;
    if(eye.y-world.height(eye.x,eye.z)>410){center.z=0;return;}
    const run=scene.userData.path;
    if(center.z && Math.abs(eye.x-center.x)<32 && Math.abs(eye.z-center.y)<32 &&
       prevPath===run&&prevLow===low)return;
    const x=Math.round(eye.x/48)*48,z=Math.round(eye.z/48)*48;
    center.set(x,z,1/span);
    prevPath=run;prevLow=low;
    const size=low?512:1024,k=size/span;
    if(c.width!==size){
      // Three allocates immutable WebGL texture storage at the first draw.
      texture.dispose();
      c.width=c.height=size;
    }
    g.setTransform(k,0,0,k,size/2-x*k,size/2-z*k);
    g.clearRect(x-span*.5-1,z-span*.5-1,span+2,span+2);
    const nearby=(a,b)=>Math.abs(a-x)<210&&Math.abs(b-z)<210;
    // Projection length changes with the receiver's aspect.
    const length=(a,b,y,h)=>{
      const slope=(world.height(a+11.4,b-3.66)-y)/12;
      return h/clamp(.72+slope,.39,1.56);
    };
    for(const trees of [woods.trees,woods.companions]){
      for(const cell of trees.cells.values()){
        const p=cell.box.center;
        if(Math.abs(p.x-x)>350||Math.abs(p.z-z)>350)continue;
        for(const {x:a,y,z:b,values} of cell.items){
          if(!nearby(a,b))continue;
          const h=values[3],w=h*.49;
          g.save();g.translate(a,b);g.rotate(1.261);
          g.globalAlpha=.73;
          g.drawImage(stamps[Math.floor(h*12)%4],-w/2,-length(a,b,y,h),w,length(a,b,y,h)+.4);
          g.globalAlpha=.46;
          g.fillStyle='white';g.beginPath();g.ellipse(0,-.8,w*.41,w*.43,0,0,Math.PI*2);g.fill();
          g.restore();
        }
      }
    }
    for(const house of scene.userData.buildings){
      const {x:a,y,z:b,c:cs,s,w,d,h,hidden}=house;
      if(hidden||!nearby(a,b))continue;
      const len=length(a,b,y,h+Math.min(2,d*.31));
      const pts=[];
      for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        const px=a+u*(w+.55)*cs-v*(d+.55)*s,pz=b+u*(w+.55)*s+v*(d+.55)*cs;
        pts.push([px,pz],[px+len*.951,pz-len*.308]);
      }
      g.globalAlpha=.74;g.fillStyle='white';g.beginPath();
      for(let i=0;i<8;i+=2){
        g.moveTo(...pts[i]);g.lineTo(...pts[i+1]);
        g.lineTo(...pts[(i+3)%8]);g.lineTo(...pts[(i+2)%8]);g.closePath();
      }
      g.fill();
      g.beginPath();for(let i=1;i<8;i+=2)g.lineTo(...pts[i]);g.closePath();g.fill();
      g.globalAlpha=.47;g.strokeStyle='white';g.lineWidth=1.6;
      g.beginPath();for(let i=0;i<8;i+=2)g.lineTo(...pts[i]);
      g.closePath();g.stroke();
    }
    g.strokeStyle='white';g.lineCap='round';
    for(const {x:a,z:b,y,h,r} of run?.casts||[]){
      if(!nearby(a,b))continue;
      const len=length(a,b,y,h);
      g.globalAlpha=r<.3?.57:.73;
      g.lineWidth=Math.max(.31,r);
      g.beginPath();g.moveTo(a,b);g.lineTo(a+len*.951,b-len*.308);g.stroke();
    }
    g.globalAlpha=1;
    texture.needsUpdate=true;
  };
}
