import * as T from './vendor/three.module.min.js';
import {palette,clamp,dist,dist3,mix,grades} from './geo.js';

// Expand in clip space. The lift and piste strokes retain a legible screen
// width on every device. A small depth bias keeps them draped over the LOD mesh.
function stroke(paths,key,active=false,dash=false) {
  const pos=[],tangent=[],edge=[],arc=[],index=[];
  for(const path of paths){
    let s=0;
    for(let i=0;i<path.length;i++){
      const p=path[i],a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)];
      const j=pos.length/3;
      if(i){
        s+=dist3(a,p);
        index.push(j-2,j-1,j,j,j-1,j+1);
      }
      pos.push(p.x,p.y+1.6,p.z,p.x,p.y+1.6,p.z);
      const n=1/(dist3(a,b)||1);
      const x=(b.x-a.x)*n,y=(b.y-a.y)*n,z=(b.z-a.z)*n;
      tangent.push(x,y,z,x,y,z);
      arc.push(s,s);
      edge.push(-1,1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('along',new T.Float32BufferAttribute(tangent,3));
  geo.setAttribute('edge',new T.Float32BufferAttribute(edge,1));
  geo.setAttribute('arc',new T.Float32BufferAttribute(arc,1));
  geo.setIndex(index);
  const c=new T.Color(palette[key] || '#b76a22').convertLinearToSRGB();
  const mat=new T.ShaderMaterial({
    uniforms:{
      viewport:{value:new T.Vector2(innerWidth,innerHeight)},
      width:{value:active?4.6:2.1},ink:{value:c},opacity:{value:1},dash:{value:dash?1:0},
      bold:{value:active?1:0},period:{value:42}
    },
    depthWrite:false,transparent:true,side:T.DoubleSide,
    vertexShader:`
      attribute float edge,arc;
      attribute vec3 along;
      uniform vec2 viewport;
      uniform float width,bold;
      varying float vEdge,vArc;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        vec4 clip=projectionMatrix*mv;
        vec4 farClip=projectionMatrix*(mv+modelViewMatrix*vec4(along,0.));
        vec2 dir=normalize((farClip.xy*clip.w-clip.xy*farClip.w)*viewport+vec2(.0001));
        clip.xy+=vec2(-dir.y,dir.x)*edge*2.*width/viewport*clip.w;
        float offset=clamp(-mv.z*.006+bold*3.,1.,45.);
        float pull=clamp(offset/max(.01,-mv.z),0.,.20);
        clip.z=(projectionMatrix*vec4(mv.xyz*(1.-pull),1.)).z/(1.-pull);
        gl_Position=clip;
        vEdge=edge;vArc=arc;
      }`,
    fragmentShader:`
      uniform vec3 ink;
      uniform float opacity,width,dash,period,bold;
      varying float vEdge,vArc;
      void main(){
        float e=abs(vEdge);
        float aa=min(.56,max(.05,.64/width));
        float a=(1.-smoothstep(1.-aa,1.,e))*opacity;
        if(dash>.5)a*=1.-smoothstep(.59,.68,fract(vArc/period));
        float edge=smoothstep(.57-aa*.34,.57+aa*.65,e);
        vec3 col=mix(ink,vec3(1.),edge);
        if(bold>.5)col=mix(col,vec3(.11,.18,.18),smoothstep(.8,.96,e)*.67);
        gl_FragColor=vec4(col,a);
      }`
  });
  mat.forceSinglePass=true;
  const mesh=new T.Mesh(geo,mat);
  mesh.renderOrder=active?30:key==='lift'?17:12;
  mesh.userData.key=key;
  return mesh;
}
export function trails(view) {
  const base=new T.Group(),highlight=new T.Group(),features=view.world.features;
  view.scene.add(base,highlight);
  for(const k of [...grades,'other','lift']) {
    const paths=features.filter(f=>f.key===k).map(f=>f.track);
    base.add(stroke(paths,k,false,k==='lift'||k==='other'));
  }
  function select(paths) {
    for(const child of highlight.children){
      child.geometry.dispose();
      child.material.dispose();
    }
    highlight.clear();
    if(paths)for(const {path,key} of paths)highlight.add(stroke([path],key,true,key==='walk'||key==='road'));
  }
  function render(mode,enabled,distance,route=false) {
    const map=mode==='map';
    view.wires.visible=!map||enabled.has('lift');
    base.visible=map&&!route;
    highlight.visible=map||mode==='fly'||mode==='tour';
    if(!base.visible&&!highlight.visible)return;
    const active=highlight.children.length>0;
    for(const mesh of [...base.children,...highlight.children]){
      const key=mesh.userData.key;
      const u=mesh.material.uniforms;
      const bold=u.bold.value;
      const zoom=clamp(3700/distance,.48,1.8);
      mesh.visible=!!(bold||enabled.has(key));
      u.viewport.value.set(innerWidth,innerHeight);
      u.width.value=bold?(route?5.7:5.1):((key==='lift'?1.65:key==='other'?1.45:1.9)+zoom*.55);
      u.opacity.value=bold?1:active?.37:key==='other'?.7:.97;
      u.period.value=clamp(distance/innerHeight*13,5,280);
    }
  }
  return {select,render,base,highlight};
}

// Projected hit tests ensure taps are equally forgiving at every zoom.
export function visibility(camera,height,p,clearance=6) {
  const c=camera.position;
  const count=clamp(Math.ceil(dist(c,p)/45),4,180);
  for(let i=1;i<count;i++){
    const t=i/count;
    if(height(mix(p.x,c.x,t),mix(p.z,c.z,t))>mix(p.y+clearance,c.y,t)+5)return false;
  }
  return true;
}
export function pick(view,x,y,enabled,touch=false) {
  const matrix=new T.Matrix4().multiplyMatrices(view.camera.projectionMatrix,view.camera.matrixWorldInverse).elements;
  const radius=touch?22:14;
  const hits=[];
  for(const f of view.world.features){
    if(!enabled.has(f.key))continue;
    let ax=0,ay=0,prev=null,score=radius,hit=null;
    for(const p of f.track){
      const w=matrix[3]*p.x+matrix[7]*p.y+matrix[11]*p.z+matrix[15];
      if(w<=0){prev=null;continue;}
      const bx=(1+(matrix[0]*p.x+matrix[4]*p.y+matrix[8]*p.z+matrix[12])/w)*innerWidth/2;
      const by=(1-(matrix[1]*p.x+matrix[5]*p.y+matrix[9]*p.z+matrix[13])/w)*innerHeight/2;
      if(prev && x>=Math.min(ax,bx)-radius && x<=Math.max(ax,bx)+radius &&
         y>=Math.min(ay,by)-radius && y<=Math.max(ay,by)+radius){
        const vx=bx-ax,vy=by-ay;
        const t=clamp(((x-ax)*vx+(y-ay)*vy)/(vx*vx+vy*vy||1),0,1);
        const d=Math.hypot(ax+t*vx-x,ay+t*vy-y);
        if(d<score){score=d;hit=t<.5?prev:p;}
      }
      ax=bx;ay=by;prev=p;
    }
    if(hit)hits.push({f,score,hit});
  }
  return hits.sort((a,b)=>a.score-b.score).find(h=>visibility(view.camera,view.world.height,h.hit,14))?.f;
}

export function pickArea(world,p,enabled){
  if(!p)return;
  const x=p.x*10,z=p.z*10;
  for(const a of world.areas){
    if(!enabled.has(a.grade))continue;
    let inside=false;
    for(const ring of a.rings){
      for(let i=2;i<ring.length;i+=2){
        const ax=ring[i-2],az=ring[i-1],bx=ring[i],bz=ring[i+1];
        if((az>z)!==(bz>z) && x<ax+(bx-ax)*(z-az)/(bz-az))inside=!inside;
      }
    }
    if(inside)return world.features[a.feature];
  }
}
