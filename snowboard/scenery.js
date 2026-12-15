import * as T from './vendor/three.module.min.js';
import {at,tangent,clamp} from './geo.js';
import {surface} from './simulation.js';
import {air} from './terrain.js';

// Flat facets with preselected sun and shade colours keep even the village
// affordable. Batches use shared indexed triangles and byte vertex colours.
export function solidMaterial(atmos,scenery=false) {
  const mat=new T.ShaderMaterial({
    uniforms:atmos,
    side:T.DoubleSide,
    vertexShader:`
      attribute vec3 tint;
      varying vec3 vTint,worldPos;
      ${scenery?'attribute float suppress;':''}
      void main(){
        ${scenery?'if(suppress>.5){gl_Position=vec4(0.,0.,2.,1.); vTint=vec3(0.); worldPos=vec3(0.); return;}':''}
        vTint=tint;
        vec3 p=position;
        worldPos=(modelMatrix*vec4(p,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);
      }`,
    fragmentShader:`
      ${air}
      varying vec3 vTint;
      void main(){gl_FragColor=vec4(aerial(vTint),1.);}
    `
  });
  mat.userData.scenery=scenery;
  return mat;
}
export class Batch {
  pos=[]; color=[]; idx=[]; bounds=[];
  face(tint,...points) {
    const i=this.pos.length/3;
    for(const p of points) {
      this.pos.push(...p);
      this.color.push((tint>>16)&255,(tint>>8)&255,tint&255);
    }
    this.idx.push(i,i+1,i+2);
    if(points.length===4)this.idx.push(i+2,i+3,i);
  }
  block(x,y,z,w,h,d,yaw,base=0xa98d72,roof=0,floor=0) {
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const begin=this.pos.length/3;
    const corner=(a,b,t)=>[x+a*c-b*s,y+t,z+a*s+b*c];
    const a=corner(-w/2,-d/2,h),b=corner(w/2,-d/2,h),e=corner(w/2,d/2,h),f=corner(-w/2,d/2,h);
    const color=(x,z)=>{
      const light=clamp(.65+.38*(-x*.94+z*.31),.42,1.08);
      return (Math.min(255,(base>>16)*light)|0)<<16 |
        (Math.min(255,((base>>8)&255)*light+7)|0)<<8 | (Math.min(255,(base&255)*light+14)|0);
    };
    this.face(color(s,-c),a,b,corner(w/2,-d/2,floor),corner(-w/2,-d/2,floor));
    this.face(color(c,s),b,e,corner(w/2,d/2,floor),corner(w/2,-d/2,floor));
    this.face(color(-s,c),e,f,corner(-w/2,d/2,floor),corner(w/2,d/2,floor));
    this.face(color(-c,-s),f,a,corner(-w/2,-d/2,floor),corner(-w/2,d/2,floor));
    if(roof>0) {
      const u=corner(-w/2,0,h+roof),v=corner(w/2,0,h+roof);
      this.face(color(-c,-s),a,f,u);
      this.face(color(c,s),b,e,v);
      const sun=-s*.94-c*.31;
      this.face(sun>.2?0xf9f9ee:0xb3c6d9,a,b,v,u);
      this.face(sun<-.2?0xfcf9f0:0xc2d1df,u,v,e,f);
    }else this.face(base,a,b,e,f);
    this.bounds.push({begin,end:this.pos.length/3,x,z,c,s,w:w/2,d:d/2,carrier:this.carrier});
  }
  geometry(instanced=false) {
    const g=instanced?new T.InstancedBufferGeometry():new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('tint',new T.Uint8BufferAttribute(this.color,3,true));
    g.setIndex(this.idx);
    return g;
  }
  add(group,mat) {
    if(!this.idx.length)return;
    const mesh=new T.Mesh(this.geometry(),mat);
    if(mat.userData.scenery){
      mesh.geometry.setAttribute('suppress',new T.BufferAttribute(new Uint8Array(this.pos.length/3),1));
      mesh.userData.blocks=this.bounds;
    }
    mesh.matrixAutoUpdate=false;
    mesh.geometry.computeBoundingSphere();
    group.add(mesh);
    return mesh;
  }
}
export function bridges(scene,world,mat){
  for(const f of world.features.filter(f=>f.deck)){
    const bridge=new Batch();
    const a=f.start,b=f.end,w=f.width/2+.18;
    const len=Math.hypot(b.x-a.x,b.z-a.z);
    const dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
    const corner=(s,u,y)=>[a.x+dx*s-dz*u,a.y+(b.y-a.y)*s/len+y,a.z+dz*s+dx*u];
    bridge.face(0xe4edf7,corner(0,-w,0),corner(len,-w,0),corner(len,w,0),corner(0,w,0));
    for(const side of [-w,w]){
      for(const [lo,hi,color] of [[-.64,.07,0x596a76],[.5,.57,0x6a7579],[1.04,1.14,0x92745f]]){
        bridge.face(color,corner(0,side,lo),corner(len,side,lo),corner(len,side,hi),corner(0,side,hi));
      }
      const count=Math.ceil(len/3.5);
      for(let i=0;i<=count;i++){
        const [x,y,z]=corner(len*i/count,side,0);
        bridge.block(x,y,z,.11,1.15,.11,0,0x7d8f97,0,-.12);
      }
    }
    bridge.add(scene,solidMaterial(mat.uniforms)).renderOrder=-70;
  }
}

// A narrow moving belt rather than an overhead wire for the novice lifts.
function conveyor(group,feature,height,atmos) {
  const line=feature.path,length=line.at(-1).s,segments=Math.ceil(length);
  const xyz=[],uv=[],idx=[];
  for(let i=0;i<=segments;i++){
    const s=i*length/segments;
    const p=at(line,s),dir=tangent(line,s,3);
    for(const side of [-.88,0,.88]){
      const x=p.x-dir.z*side,z=p.z+dir.x*side;
      xyz.push(x,surface(height,x,z)+.16,z);
      uv.push(side,s);
      if(i && side>-.88){
        const k=xyz.length/3-1;
        idx.push(k-4,k-1,k,k,k-3,k-4);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  const travel={value:0};
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{...atmos,travel},
    vertexShader:`
      varying vec3 worldPos;
      varying vec2 belt;
      void main(){
        worldPos=position;
        belt=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      ${air}
      varying vec2 belt;
      uniform float travel;
      void main(){
        float side=abs(belt.x),d=distance(cameraPosition,worldPos);
        float tread=(1.-smoothstep(5.,19.,d))*(.035*sin((belt.y-travel)*44.)+.02*sin(belt.x*125.));
        vec3 rubber=vec3(.21,.245,.28)+tread;
        vec3 trim=side>.77?vec3(.67,.745,.8):vec3(.94,.64,.19);
        gl_FragColor=vec4(aerial(side>.665?trim:rubber),1.);
      }`
  });
  group.add(new T.Mesh(geo,material));
  return travel;
}

export function cables(scene,world,mat) {
  const batch=new Batch(),lines=[];
  const group=new T.Group();
  group.userData.belts=new Map();
  scene.add(group);
  for(const f of world.features){
    if(!f.lift)continue;
    batch.carrier=undefined;
    const g=f.track, yaw=Math.atan2(f.end.z-f.start.z,f.end.x-f.start.x);
    if(f.lift==='magic_carpet'){
      group.userData.belts.set(f.id,conveyor(group,f,world.height,mat.uniforms));
      continue;
    }
    const span=f.span||10;
    batch.carrier=f.id;
    for(let i=0;i<g.length;i++){
      const p=g[i],ground=world.height(p.x,p.z);
      const y=f.wire?p.y:p.y+3.1;
      if(i && i<g.length-1 && i%span===0){
        const arm=f.wire?0:1.75,dx=-Math.sin(yaw)*arm,dz=Math.cos(yaw)*arm;
        const thickness=f.wire?.8:.27;
        batch.block(p.x+dx,ground,p.z+dz,thickness,y-ground,thickness,yaw,0x526170,0,-2);
        batch.block(p.x+dx*.5,y-(f.wire?.65:.17),p.z+dz*.5,.65,f.wire?.7:.22,f.wire?6:2.35,yaw,0x374658);
        if(f.wire){
          batch.block(p.x,y-.14,p.z,1.4,.15,5.84,yaw,0x8699a2);
          for(const k of [-2.25,2.25])batch.block(p.x+Math.sin(yaw)*k,y-.33,p.z-Math.cos(yaw)*k,2.9,.26,.45,yaw,0x293d4d);
        }
      }
      if(!i)continue;
      for(const side of f.wire?[-2.25,2.25]:[0]){
        const a=g[i-1], x=Math.sin(yaw)*side,z=-Math.cos(yaw)*side;
        lines.push(a.x+x,a.y+(f.wire?0:3.1),a.z+z,p.x+x,y,p.z+z);
      }
    }
    if(f.wire && f.lift!=='zip_line'){
      // Hide static reference vehicles on the return lane while it is in use.
      batch.carrier='return-'+f.id;
      for(let s=40;s<g.at(-1).s-25;s+=f.lift==='chair_lift'?50:150){
        const p=at(g,s),x=p.x+Math.sin(yaw)*2.25,z=p.z-Math.cos(yaw)*2.25;
        batch.block(x,p.y-2.6,z,.13,2.6,.13,yaw,0x445462);
        if(f.lift==='chair_lift'){
          batch.block(x,p.y-2.9,z,.8,.2,3.8,yaw,0x344055);
          batch.block(x-.4*Math.cos(yaw),p.y-2.7,z-.4*Math.sin(yaw),.18,.92,3.8,yaw,0x445468);
        }else{
          batch.block(x,p.y-4,z,2.34,.83,2.36,yaw,0xc35724);
          batch.block(x,p.y-3.18,z,2.31,1.27,2.34,yaw,0x496677);
          batch.block(x,p.y-1.91,z,2.35,.24,2.4,yaw,0xd87835,.17);
          batch.block(x,p.y-3.18,z,2.36,1.31,.1,yaw,0x243849);
          batch.block(x,p.y-3.18,z,.12,1.31,2.39,yaw,0x243849);
        }
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(lines,3));
  const line=new T.LineSegments(geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying float alpha;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        alpha=.86*(1.-smoothstep(200.,2850.,distance(cameraPosition,position)));
      }`,
    fragmentShader:`
      varying float alpha;
      void main(){gl_FragColor=vec4(.17,.21,.28,alpha);}`
  }));
  group.add(line);
  batch.add(group,mat);
  return group;
}

// A generic block can occupy a loading bay, bridge, or the end of a piste.
// Cut only intersecting boxes from the current playback, not from Explore.
export function clearPath(scene,run) {
  const index=new Map(),cell=64;
  if(run)for(const p of run.line) {
    const k=Math.floor(p.x/cell)*1000+Math.floor(p.z/cell);
    if(!index.has(k))index.set(k,[]);
    index.get(k).push(p);
  }
  function intersects(block){
    if(!run||run.f.lift && block.carrier===run.f.id)return false;
    if(block.carrier==='return-'+run.f.id)return !!run.f.down;
    const {x,z,c,s,w,d}=block;
    const pad=run.f.lift?7:Math.max(7,run.width*.48);
    const kernel=Math.ceil((pad+Math.hypot(w,d))/cell);
    const base=Math.floor(x/cell)*1000+Math.floor(z/cell);
    for(let i=-kernel;i<=kernel;i++)for(let j=-kernel;j<=kernel;j++){
      const points=index.get(base+i*1000+j);
      if(!points)continue;
      for(const p of points){
        const u=p.x-x,v=p.z-z;
        if(Math.abs(u*c+v*s)<w+pad && Math.abs(v*c-u*s)<d+pad)return true;
      }
    }
    return false;
  }
  for(const block of scene.userData.buildings)block.hidden=intersects(block);
  scene.userData.path=run;
  scene.traverse(obj=>{
    if(!obj.userData.blocks)return;
    const attr=obj.geometry.attributes.suppress;
    let dirty=false;
    for(const block of obj.userData.blocks){
      const value=Number(intersects(block));
      if(attr.array[block.begin]===value)continue;
      attr.array.fill(value,block.begin,block.end);
      dirty=true;
    }
    if(dirty)attr.needsUpdate=true;
  });
}
