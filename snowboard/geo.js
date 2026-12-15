// Equirectangular about the centre of the IGN request. Plan coordinates are
// east/north metres. Three.js uses east, elevation, -north in metres.
const DEG = 6371008.8 * Math.PI / 180;
const EAST = DEG * Math.cos(46.175 * Math.PI / 180);
export const NX = 1700, NZ = 1000;
export const W = EAST * .22, H = DEG * .09, DX = W/NX, DZ = H/NZ;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const mix = (a,b,t) => a+(b-a)*t;
export const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export const dist3 = (a,b) => Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y);
export const project = (lat,lon) => ({east:(lon-6.71)*EAST, north:(lat-46.175)*DEG});
export const unproject = ({east,north}) => ({lat:north/DEG+46.175, lon:east/EAST+6.71});
export function toScene(lat,lon,height) {
  const {east,north}=project(lat,lon);
  return {x:east,y:height(east,-north),z:-north};
}

export function readDEM(bytes) {
  const grid=new Uint16Array(NX*NZ);
  let y=0, j=0;
  for(let i=0;i<grid.length;i++) {
    const code=bytes[j++];
    y=code===255 ? bytes[j++] | (bytes[j++]<<8) : y+code-127;
    grid[i]=y;
  }
  if(j!==bytes.length) throw Error('Incomplete elevation data');
  return function height(x,z) {
    const u=clamp(x/DX+NX/2-.5,0,NX-1.00001);
    const v=clamp(z/DZ+NZ/2-.5,0,NZ-1.00001);
    const i=u|0,k=v|0,a=k*NX+i;
    return mix(mix(grid[a],grid[a+1],u-i),mix(grid[a+NX],grid[a+NX+1],u-i),v-k)*.1;
  };
}

export const palette = {green:'#079953',blue:'#0667d9',red:'#dd3637',black:'#191e26',lift:'#505e70',other:'#98602c',road:'#945414'};
export const HOTEL='Hotel in Morzine';
export const aboutMetres=m=>Math.round(m/10)*10+' m';
export const grades = ['green','blue','red','black'];
export const levels = ['Green only','Green and Blue','All'];
export const caps = s => s[0].toUpperCase()+s.slice(1).replaceAll('_',' ');
export const liftNames={chair_lift:'Chairlift',magic_carpet:'Magic carpet',t_bar:'T-bar',rope_tow:'Rope tow',zip_line:'Zip line'};
export const liftSpeed={chair_lift:3.4,gondola:5.2,cable_car:6,magic_carpet:.65,platter:2.2,drag_lift:2.4,'t-bar':2.4,rope_tow:1,zip_line:8};
export const title=f=>f.name || (f.deck?'Footbridge':f.kind==='connection'?'Piste link':f.kind==='snow_park'?'Snow park':f.lift?'Lift':'Unnamed piste');
export function category(f) {
  if(f.lift) return liftNames[f.lift]||caps(f.lift);
  const type=f.kind==='connection'?'link':f.kind==='snow_park'?'snow park':'piste';
  return (f.grade==='other'?'Ungraded':caps(f.grade))+' '+type;
}
export function lineFromPacked(p,height,step=6) {
  const line=[];
  let s=0;
  for(let i=0;i<p.length;i+=2) {
    const x=p[i]*.1,z=p[i+1]*.1, prev=line.at(-1);
    const count=prev ? Math.max(1,Math.ceil(Math.hypot(x-prev.x,z-prev.z)/step)):1;
    for(let k=1;k<=count;k++) {
      const px=k===count ? x:mix(prev.x,x,k/count),pz=k===count ? z:mix(prev.z,z,k/count);
      const q={x:px,z:pz,y:height(px,pz),vertex:k===count};
      if(line.length) s+=dist3(q,line.at(-1));
      q.s=s;
      line.push(q);
    }
  }
  return line;
}
export function prepare(data,height) {
  const {features,labels,areas}=data;
  for (const [id,f] of features.entries()) {
    f.id=id;
    f.key=f.lift?'lift':f.grade;
    if(f.deck){
      const [x0,z0,x1,z1]=f.p.map(v=>v*.1);
      const a=height(x0,z0),b=height(x1,z1),dx=x1-x0,dz=z1-z0;
      f.deckHeight=(x,z)=>mix(a,b,((x-x0)*dx+(z-z0)*dz)/(dx*dx+dz*dz));
    }
    f.path=lineFromPacked(f.p,f.deckHeight||height);
    f.start=f.path[0];
    f.end=f.path.at(-1);
    if(f.cable) {
      f.wire=[];
      for(let i=0;i<f.cable.length;i+=3) {
        const p={x:f.cable[i]/10,y:f.cable[i+1]/10,z:f.cable[i+2]/10};
        const prev=f.wire.at(-1);
        p.s=prev?prev.s+dist3(p,prev):0;
        f.wire.push(p);
      }
    }
    f.track=f.wire||f.path;
    f.middle=at(f.track,f.track.at(-1).s*.5);
  }
  // A local landmark is helpful when two sections have the same trail name.
  // These are proximity labels only. The router builds its own access edges.
  const terminals=features.filter(f=>f.lift&&!f.clipped&&f.lift!=='zip_line')
    .flatMap(f=>[f.start,f.end].map((p,i)=>({id:f.id,name:f.name,side:i?'top':'base',p})));
  function closest(p,range){
    let best;
    for(const t of terminals){
      const d=dist(t.p,p);
      if(d>range||Math.abs(t.p.y-p.y)>14)continue;
      best={id:t.id,name:t.name,side:t.side,distance:d};
      range=d;
    }
    return best;
  }
  for(const f of features)if(!f.lift)f.stations=[closest(f.start,90),closest(f.end,90)];
  for(const station of labels.filter(p=>p.kind==='station')){
    const near=closest({...station,y:station.alt},10);
    if(!near||near.name===station.name)continue;
    const lift=features[near.id];
    (lift.aliases??=[]).push(station.name);
  }
  const building=labels.find(p=>p.kind==='hotel');
  const hotel={...building,y:height(building.x,building.z)};
  const access=[53165460,30752181].map(way=>{
    const lift=features.find(f=>f.ids.includes(way));
    const distance=dist(hotel,lift.start);
    // Sample along the straight bearing for drawing and camera clearance only.
    // This is a horizontal distance, not a reconstruction of footpaths.
    const path=lineFromPacked([hotel.x*10,hotel.z*10,...lift.p.slice(0,2)],height);
    return {lift,distance,path};
  });
  const returnRoad=lineFromPacked(data.returnRoad,height,15);
  return {features,labels,areas,height,hotel,access,returnRoad};
}

export function at(line,s) {
  let a=0,b=line.length-1;
  if(s<=0) return {...line[0]};
  if(s>=line[b].s) return {...line[b]};
  while(b-a>1) {
    const m=(a+b)>>1;
    if(line[m].s>s) b=m;
    else a=m;
  }
  const p=line[a],q=line[b],t=(s-p.s)/(q.s-p.s||1);
  return {x:mix(p.x,q.x,t),y:mix(p.y,q.y,t),z:mix(p.z,q.z,t),s};
}
export function tangent(line,s,span=12) {
  const a=at(line,s-span),b=at(line,s+span),len=dist(a,b)||1;
  return {x:(b.x-a.x)/len,z:(b.z-a.z)/len,slope:(a.y-b.y)/len};
}
export function nearest(line,p) {
  let best=Infinity, point;
  for(const q of line) {
    const d=dist(q,p);
    if(d<best){point=q;best=d;}
  }
  return {point,distance:best};
}
