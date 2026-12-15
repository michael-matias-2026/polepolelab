import {at,tangent,dist,dist3,clamp,mix,liftSpeed,DX,DZ,W,H,nearest} from './geo.js';

// Piecewise interpolation matching the full resolution mesh's two triangles.
// Use the bilinear DEM for stats, but match the visible surface for board contact.
export function surface(height,x,z) {
  const a=Math.floor((x+W/2)/DX)*DX-W/2;
  const b=Math.floor((z+H/2)/DZ)*DZ-H/2;
  const u=(x-a)/DX,v=(z-b)/DZ;
  const h=(dx,dz)=>Math.round(height(a+dx,b+dz)*10)*.1;
  if(u+v<=1)return h(0,0)*(1-u-v)+h(DX,0)*u+h(0,DZ)*v;
  return h(DX,DZ)*(u+v-1)+h(0,DZ)*(1-u)+h(DX,0)*(1-v);
}

export function corridor(line,s,width,height,offset=0) {
  const p=at(line,s);
  const a=at(line,s-6),b=at(line,s+6);
  // Smooth the corners of sparse GPS traces, preserving the actual endpoints.
  const blend=.21*clamp(Math.min(s,line.at(-1).s-s)/7,0,1);
  p.x+=blend*(a.x+b.x-2*p.x);
  p.z+=blend*(a.z+b.z-2*p.z);
  const t=tangent(line,s,clamp(width*.5,5,14));
  p.x-=t.z*offset;
  p.z+=t.x*offset;
  p.y=surface(height,p.x,p.z);
  return p;
}
// The clock advances faster than wall time on downhill previews. Speed,
// drag and gravity always use model seconds. Elapsed is real playback time.
export const paceRates={Chill:.95,Normal:1.32,Fast:1.32*1.6};
export const speedLimit=80/3.6;
const cruise={
  green:[8.75,5.25], blue:[11.65,6.6], red:[12.3,9], black:[12.6,10], other:[9,7]
};
export class Run {
  s=0;elapsed=0;motion=0;offset=0;carve=0;speed=3.4;topSpeed=0;finished=false;guided=false;pace='Normal';
  constructor(feature,height,join=0) {
    this.f=feature;
    this.surfaceLift=!!feature.lift&&!feature.wire;
    this.height=feature.deckHeight||height;
    this.line=feature.track;
    this.total=this.line.at(-1).s;
    this.s=this.initial=clamp(join,0,this.total);
    this.vertical=join?Math.max(0,at(this.line,join).y-feature.end.y):feature.drop;
    this.width=feature.width||30;
    this.maxOffset=this.width*.46;
    if(feature.lift)this.speed=liftSpeed[feature.lift]||2.5;
    this.topSpeed=this.speed;
    this.slope=tangent(this.line,this.s,15).slope;
  }
  position() {
    if(this.f.lift){
      const p=at(this.line,this.s);
      if(this.surfaceLift)p.y=surface(this.height,p.x,p.z)+(this.f.lift==='magic_carpet' ? .16 : 0);
      return p;
    }
    // At a My Day junction the board must meet the chosen graph vertex.
    // Ease lateral freedom back in over the final metres, including manual.
    const align=this.journey?clamp((this.total-this.s)/18,0,1):1;
    return corridor(this.line,this.s,this.width,this.height,this.offset*align);
  }
  // The card integrates at a finer interval than the interactive path.
  get remaining(){return (1-this.s/this.total)*this.f.length;}
  advance(dt,steer=0,brake=false){
    // Substeps make drag and steering insensitive to variable browser frame rates.
    if(!Number.isFinite(dt)||dt<=0||this.finished)return;
    const rate=this.f.lift?1:paceRates[this.pace];
    for(let left=dt*rate;left>1e-8&&!this.finished;left-=1/60){
      const h=Math.min(left,1/60);
      this.elapsed+=h/rate;
      this.motion+=h;
      const t=tangent(this.line,this.s,12);
      this.slope=mix(this.slope,t.slope,1-Math.exp(-h*4));
      if(this.f.lift){
        this.s+=this.speed*h;
      }else{
        const limit=this.maxOffset;
        const u=this.offset/limit;
        // In Guided, trace gentle S-turns around the centre and straighten
        // before the finish. Manual input can take over at any point.
        let input=clamp(steer,-1,1);
        if(this.guided){
          const fade=clamp((this.total-this.s-8)/18,0,1);
          const amplitude=Math.min(2.4,limit*.28)*fade;
          const target=amplitude*Math.sin((this.s+5)/9);
          input=clamp((target-this.offset)/5,-.78,.78);
        }
        const guard=Math.sign(u)*Math.max(0,Math.abs(u)-.76)*4.7;
        this.carve=mix(this.carve,clamp(input-guard,-1,1),1-Math.exp(-h*4.8));
        const angle=this.carve*.74;
        const pitch=Math.atan(clamp(this.slope,-.7,1.35));
        const downhill=Math.sin(pitch)*Math.cos(angle);
        if(brake){
          this.speed=Math.max(1.2,this.speed-h*(9.6-2*downhill));
        }else if(this.pace==='Chill'){
          // Retain the original low-speed gravity and resistance model.
          const pacing=Math.max(0,this.speed-8)*1.6;
          const friction=.32*Math.cos(pitch)+Math.abs(this.carve)*1.24+pacing;
          const drag=(.012+.006*this.carve*this.carve)*this.speed*this.speed;
          this.speed=clamp(this.speed+(9.81*downhill-friction-drag)*h,2.65,13.2);
        }else{
          // A gentle push on flats and a slope-dependent terminal speed.
          // Smooth the response to the DEM and lose speed on a hard edge.
          const [flat,gain]=cruise[this.f.key];
          const target=Math.max(flat*.68,flat+gain*Math.tanh(4*downhill)-3.4*Math.abs(this.carve));
          this.speed=Math.min(speedLimit,mix(this.speed,target,1-Math.exp(-h*1.14)));
        }
        this.offset=clamp(this.offset+Math.sin(angle)*this.speed*h,-limit,limit);
        this.s+=Math.cos(angle)*this.speed*h;
        this.topSpeed=Math.max(this.speed,this.topSpeed);
      }
      if(this.s>=this.total){this.s=this.total;this.finished=true;if(this.guided&&!this.journey)this.offset=0;}
      this.onSnowStep?.(brake);
    }
  }
}

export function nextRuns(world,f) {
  const options=[];
  for(const other of world.features){
    if(f===other || other.clipped || other.lift==='zip_line' || !other.name || other.kind==='connection'||other.length<65)continue;
    let d=dist(f.end,other.start),join=0;
    // A named run may end at a junction in the middle of the next one.
    // Always board a lift at its base. Only offer a downhill remainder.
    if(!other.lift&&d>35&&other.kind==='downhill'){
      const {distance,point}=nearest(other.path,f.end);
      if(distance<35 && Math.abs(f.end.y-point.y)<11 && point.y>other.end.y+2 &&
         point.s>30 && other.path.at(-1).s-point.s>65){
        d=distance;
        join=point.s;
      }
    }
    if(!join&&(Math.abs(f.end.y-other.start.y)>32 || d>300))continue;
    const difficulty={green:0,blue:16,red:95,black:180,other:205}[other.grade]||0;
    options.push({f:other,d,join,score:d+difficulty+(!f.lift&&other.lift?-20:0)});
  }
  options.sort((a,b)=>a.score-b.score);
  const unique=new Set();
  return options.filter(o=>{
    if(unique.has(o.f.name))return false;
    unique.add(o.f.name);return true;
  }).slice(0,3);
}

export class Flight {
  s=0;elapsed=0;finished=false;step=0;
  constructor(route) {
    this.route=route;
    this.line=[];
    this.stops=[];
    let s=0;
    for(const step of route.steps){
      this.stops.push(s);
      for(const p of step.path){
        const prev=this.line.at(-1);
        if(prev){
          const d=dist3(prev,p);
          if(d<.01)continue;
          s+=d;
        }
        this.line.push({x:p.x,y:p.y,z:p.z,s});
      }
    }
    this.total=s;
    this.speed=clamp(s/52,18,145);
  }
  position(){return at(this.line,this.s);}
  // Camera moves from ground to cable height do not add travel distance.
  get remaining(){return (1-this.s/this.total)*this.route.distance;}
  advance(dt) {
    this.elapsed+=dt;
    this.s=clamp(this.s+this.speed*dt,0,this.total);
    while(this.step+1<this.stops.length&&this.stops[this.step+1]<=this.s)this.step++;
    this.finished=this.s===this.total;
  }
}
