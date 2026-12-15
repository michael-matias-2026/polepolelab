import {clamp} from './geo.js';

// Fixed-size rings in world metres. Tracks contain pairs of vertices
// [x,y,z,side,birth,pressure]. Mirroring the ring once lets a wrapped strip
// use one continuous indexed draw, with no join across old and new segments.
export const trackCapacity=256,particleCapacity=480,trackLife=4.8;
export class SnowWake {
  strip=new Float32Array(2*trackCapacity*12);
  spray=new Float32Array(particleCapacity*10);
  constructor(){this.reset();}
  reset(){
    this.now=this.head=this.count=this.next=this.particles=this.remainder=0;
    this.last=null;
    this.serial=12345;
    this.emitted=0;
    this.strip.fill(0);
    this.spray.fill(0);
  }
  random(){
    this.serial=(Math.imul(this.serial,1664525)+1013904223)>>>0;
    return this.serial/4294967296;
  }
  get oldest(){return (this.head-this.count+trackCapacity)%trackCapacity;}
  point(x,y,z,vx,vy,vz,radius,life,opacity){
    const data=this.spray,i=this.next*10;
    data[i]=x;data[i+1]=y;data[i+2]=z;
    data[i+3]=vx;data[i+4]=vy;data[i+5]=vz;
    data[i+6]=this.now;data[i+7]=life;data[i+8]=radius;data[i+9]=opacity;
    this.next=(this.next+1)%particleCapacity;
    this.particles=Math.min(particleCapacity,this.particles+1);
    this.emitted++;
  }
  puff(time,p,power=1){
    this.now=time;
    for(let i=0;i<56;i++){
      const a=i*2.4,r=(.36+1.86*this.random())*power;
      const x=Math.cos(a),z=Math.sin(a),mist=i%3===0;
      this.point(p.x+x*.13,p.y+.065,p.z+z*.27,x*r,(.56+this.random()*1.34)*power,z*r,
        mist?.26:.022,.37+this.random()*.26,mist?.34:.95);
    }
  }
  // Sample the integrator's actual board positions, including between slow
  // GPU frames. Clear at discontinuities instead of drawing a chord on a skip.
  sample(time,p,frame,ground,speed,braking=false,low=false){
    if(!Number.isFinite(time+speed+p.x+p.y+p.z))return;
    if(time<this.now)this.reset();
    const {right:r,forward:f,pose}=frame;
    const turn=pose.turn,edge=.144*clamp(turn*4,-1,1)*Math.cos(pose.roll);
    const x=p.x+r.x*edge-f.x*.46,z=p.z+r.z*edge-f.z*.46;
    const intensity=clamp(.05+speed*.01+Math.abs(turn)*.89+(braking?.87:0),0,1.22);
    const dt=Math.min(.09,time-this.now);
    this.now=time;
    const dx=this.last?x-this.last.x:0,dz=this.last?z-this.last.z:0;
    const dist=Math.hypot(dx,dz);
    if(dist>3)this.count=0;
    while(this.count&&this.strip[this.oldest*12+4]<time-trackLife)this.count--;
    if(!this.count||dist>.118){
      const half=.149+intensity*.155;
      // Use the path tangent instead of yaw for the swept width. A sideways
      // skid can rotate farther than the actual curve traced by the edge.
      const rx=dist>.02&&this.count?-dz/dist:r.x,rz=dist>.02&&this.count?dx/dist:r.z;
      const i=this.head*12,data=this.strip;
      for(let j=0;j<2;j++){
        const side=j*2-1,k=i+j*6;
        const a=x+rx*side*half,b=z+rz*side*half;
        data[k]=a;data[k+1]=ground(a,b)+.019;data[k+2]=b;
        data[k+3]=side;data[k+4]=time;data[k+5]=intensity;
      }
      data.copyWithin(i+trackCapacity*12,i,i+12);
      this.head=(this.head+1)%trackCapacity;
      this.count=Math.min(trackCapacity,this.count+1);
      this.last={x,z};
    }
    const rush=clamp(speed/13,.04,1.42);
    const power=clamp((.228+Math.abs(turn)*1.165+(braking?1.27:0))*rush,.008,1.55);
    this.remainder+=dt*(35+power*(low?448:620));
    while(this.remainder>=1){
      this.remainder--;
      const outward=braking||Math.abs(turn)<.09?(this.random()<.5?1:-1):-Math.sign(turn);
      const lateral=outward*(.94+this.random()*4.38)*(.35+.91*power);
      const mist=this.random()<.49;
      const along=speed*(.07+this.random()*.58);
      const up=(.9+this.random()*3.05)*(.39+.76*power);
      const back=.02+this.random()*.29;
      this.point(x-f.x*back,p.y-f.y*(.46+back)+r.y*edge+.055,z-f.z*back,
        r.x*lateral+f.x*along,up+r.y*lateral+f.y*along,r.z*lateral+f.z*along,
        mist?.21+this.random()*.38:.007+this.random()*.025,
        .245+this.random()*.29+power*.051,(mist?.319:.91)*Math.min(1,.31+power));
    }
  }
}
