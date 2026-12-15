import * as T from './vendor/three.module.min.js';
import {palette,tangent,clamp} from './geo.js';
import {verge} from './verge.js';
import {winter,pisteSnow} from './snow.js';
import {air} from './terrain.js';
import {Batch,solidMaterial} from './scenery.js';
import {corridor,surface} from './simulation.js';

// The riding lane is a visual aid. It is generated around the mapped line,
// follows the DEM and is never part of the routing graph.
export function makeCourse(view,run){
  const group=new T.Group();
  const color=run.walk?'#b66216':palette[run.f.key];
  const tint=new T.Color(color).convertLinearToSRGB();
  const hex=Number.parseInt(color.slice(1),16);
  const height=run.height;
  const half=run.width/2;
  const posts=new Batch();
  const pos=[],uv=[],index=[];
  const rows=Math.ceil(run.total/2.5),cols=Math.max(2,Math.ceil(run.width/2.3));
  for(let i=0;i<=rows;i++){
    const s=i*run.total/rows;
    const c=corridor(run.line,s,run.width,height);
    const dir=tangent(run.line,s,clamp(half,5,14));
    for(let j=0;j<=cols;j++){
      const lateral=half*(2*j/cols-1);
      const x=c.x-dir.z*lateral,z=c.z+dir.x*lateral;
      pos.push(x,surface(height,x,z)+.017,z);
      uv.push(lateral,s);
      if(i&&j) {
        const k=i*(cols+1)+j;
        index.push(k-cols-2,k-1,k-cols-1,k-cols-1,k-1,k);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  const mat=new T.ShaderMaterial({
    uniforms:{...view.atmos,sideWidth:{value:half},extent:{value:run.total},noiseMap:{value:view.noise},ink:{value:tint},winterMap:{value:view.winter}},
    side:T.DoubleSide,transparent:false,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,
    vertexShader:`
      varying vec3 worldPos;
      varying vec2 track;
      void main(){
        worldPos=position;track=uv;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        float offset=clamp(.84-mv.z*.015,0.,3.5);
        float pull=clamp(offset/max(.1,-mv.z),0.,.26);
        gl_Position.z=(projectionMatrix*vec4(mv.xyz*(1.-pull),1.)).z/(1.-pull);
      }`,
    fragmentShader:`
      ${air}
      ${winter}
      ${pisteSnow}
      uniform float sideWidth,extent;
      uniform vec3 ink;
      varying vec2 track;
      void main(){
        float d=distance(worldPos,cameraPosition);
        if(d>460.)discard;
        float side=abs(track.x);
        vec2 st=worldPos.xz;
        vec3 base=texture2D(winterMap,groundUV(st)).rgb;
        vec3 ground=terrainColour(st,d,base);
        vec3 snow=${run.walk?'mix(ground,litSnow(solar(groundUV(st)),shadows(st))+drift(st,d)+crystals(st,d),.46)':'corduroy(st,track,d,sideWidth,base)'};
        float border=1.-smoothstep(.072,.145+min(.3,fwidth(side)),abs(side-sideWidth+.62));
        float band=smoothstep(.03,${run.walk?'1.05':'1.65'},sideWidth-side);
        vec3 rgb=mix(snow,ink,border*${run.walk?'.12':'.62'});
        // Spaced chevrons keep the downhill direction readable in first person.
        float period=mod(track.y+side*.68,${run.walk?'7.':'19.'});
        float arrow=(1.-smoothstep(.19,.28,abs(period-${run.walk?'3.5':'9.5'})))*(1.-smoothstep(${run.walk?'.52,.64':'1.05,1.18'},side));
        rgb=mix(rgb,ink,arrow*.82*smoothstep(3.,7.,d));
        float ends=smoothstep(0.,${run.walk?'4.5':'2.3'},min(track.y,extent-track.y));
        float alpha=band*ends*(1.-smoothstep(130.,460.,d));
        gl_FragColor=vec4(aerial(mix(ground,rgb,alpha)),1.);
      }`
  });
  mat.forceSinglePass=true;
  const lane=new T.Mesh(geo,mat);
  lane.renderOrder=-65;
  group.add(lane);
  if(!run.walk)verge(group,view,run,posts,hex);
  if(run.journey||run.walk){
    // Keep a continuous piste. There is no finish gantry at a fork.
    posts.add(group,solidMaterial(view.atmos));
    view.scene.add(group);
    return group;
  }
  const end=corridor(run.line,run.total,run.width,height);
  const dir=tangent(run.line,run.total,10);
  const yaw=Math.atan2(-dir.x,-dir.z);
  const span=Math.min(half*.78,6);
  for(const sign of [-1,1]){
    const x=end.x-dir.z*span*sign,z=end.z+dir.x*span*sign;
    posts.block(x,end.y,z,.23,4.7,.23,yaw,hex,0,-Math.max(3,span));
  }
  for(let i=0;i<24;i++){
    const d=(i/12-1)*span+span/24;
    const x=end.x-dir.z*d,z=end.z+dir.x*d;
    for(let j=0;j<2;j++)posts.block(x,end.y+3.75+j*.43,z,span/12+.01,.44,.12,yaw,(i+j)%2?0x253122:0xffffff);
  }
  posts.add(group,solidMaterial(view.atmos));
  view.scene.add(group);
  return group;
}
export function disposeGroup(group){
  if(!group)return;
  group.removeFromParent();
  group.traverse(mesh=>{
    mesh.geometry?.dispose();
    mesh.material?.dispose();
  });
}
