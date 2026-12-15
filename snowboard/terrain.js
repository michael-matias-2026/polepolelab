import * as T from './vendor/three.module.min.js';
import {winter} from './snow.js';
import {W,H,DX,DZ,grades,palette} from './geo.js';

// Shader colours here are display-referred, including the sun-baked winter raster.
export const air = `
uniform float haze;
uniform float edgeFade;
uniform float morning;
varying vec3 worldPos;
vec3 aerial(vec3 rgb) {
  vec3 ray=worldPos-cameraPosition;
  float d=length(ray);
  float nearClear=max(0.,cameraPosition.y-2600.)*.83;
  float fog=1.-exp(-pow(max(0.,d-nearClear-146.)*haze*1.35,1.29));
  vec3 sky=mix(vec3(.48,.641,.796),vec3(.844,.898,.958),smoothstep(1850.,11200.,d));
  // These colours are already display referred. A soft shoulder preserves
  // snow detail, and a cool toe keeps needles and dark timber out of black.
  float light=dot(rgb,vec3(.23,.66,.11));
  rgb=mix(vec3(light),rgb,1.025);
  rgb=(rgb-.48)*1.075+.458+vec3(.004,.016,.034)*(1.-light);
  rgb=mix(rgb,rgb*vec3(1.041,.991,.948)+vec3(.011,.005,.012),morning);
  vec3 high=max(vec3(.0),rgb-.81);
  rgb=max(vec3(.023,.042,.065),rgb-high*high/(high+.43));
  float edge=min(${W/2}-abs(worldPos.x),${H/2}-abs(worldPos.z));
  float fade=(1.-smoothstep(-2.,450.,edge))*smoothstep(500.,3600.,d)*edgeFade;
  vec3 rim=mix(vec3(.867,.918,.963),vec3(.803,.86,.89),smoothstep(.15,.83,-ray.y/d));
  return mix(mix(rgb,sky,fog),rim,fade*.66);
}`;

export function sky(scene,noise,morning) {
  const mesh=new T.Mesh(new T.SphereGeometry(29000,32,16),new T.ShaderMaterial({
    side:T.BackSide,depthTest:false,depthWrite:false,uniforms:{noiseMap:{value:noise},morning},
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      }`,
    fragmentShader:`
      varying vec3 direction;
      uniform sampler2D noiseMap;
      uniform float morning;
      void main(){
        vec3 dir=normalize(direction);
        float h=dir.y;
        vec3 sun=normalize(mix(vec3(-.79,.56,.25),vec3(-.83,.275,.55),morning));
        float glare=pow(max(0.,dot(dir,sun)),6.);
        vec3 horizon=vec3(.88,.923,.97)+vec3(.09,.009,-.092)*exp(-abs(h+.03)*8.);
        horizon=mix(horizon,vec3(1.,.817,.67),morning*.62);
        vec3 blue=mix(vec3(.225,.494,.74),vec3(.075,.225,.465),smoothstep(.0,.83,h));
        vec3 c=mix(horizon,blue,1.-exp(-max(0.,h+.051)*6.8));
        vec2 st=(dir.xz/(max(.03,h)+.03))*vec2(.006,.009);
        float mist=texture2D(noiseMap,st).r*.52+texture2D(noiseMap,st*3.).r*.27+
                   texture2D(noiseMap,st*7.2).r*.13+texture2D(noiseMap,st*18.).r*.08;
        c=mix(c,vec3(1.,.992,.96),.72*smoothstep(.46,.69,mist)*smoothstep(.006,.145,h));
        c+=vec3(.22,.15,.07)*glare+vec3(.5,.4,.34)*pow(max(0.,dot(dir,sun)),250.);
        c+=vec3(.28,.11,.015)*morning*pow(max(0.,dot(dir,sun)),15.);
        c=mix(c,vec3(.803,.86,.89),smoothstep(.02,.85,-h));
        gl_FragColor=vec4(c,1.);
      }`
  }));
  mesh.frustumCulled=false;
  mesh.renderOrder=-100;
  scene.add(mesh);
}

export function grainTexture(){
  let seed=1809;
  const bytes=new Uint8Array(256*256);
  for(let i=0;i<bytes.length;i++) {
    seed=Math.imul(seed,1664525)+1013904223|0;
    bytes[i]=seed>>>24;
  }
  const tex=new T.DataTexture(bytes,256,256,T.RedFormat);
  tex.magFilter=T.LinearFilter;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.anisotropy=4;
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  return tex;
}

// A common grid and index buffers are shared by all tiles. Keep the entire
// perimeter at full resolution so neighbouring LODs meet without skirts.
const N=100;
const indexOf=(x,z)=>z*(N+1)+x;
function gridIndices(step) {
  const idx=[];
  for(let j=0;j<N;j+=step)for(let i=0;i<N;i+=step) {
    const a=indexOf(i,j),b=indexOf(i+step,j),c=indexOf(i+step,j+step),d=indexOf(i,j+step);
    if(step===1 || (i>0&&i+step<N&&j>0&&j+step<N)) {
      idx.push(a,d,b,b,d,c);
    }else{
      const k=step>>1, mid=indexOf(i+k,j+k);
      const edge=(x,y,n,delta)=>{
        for(let l=0;l<n;l++)idx.push(mid,x+l*delta,l+1===n?y:x+(l+1)*delta);
      };
      edge(a,d,i===0?step:1,N+1);
      edge(d,c,j+step===N?step:1,1);
      edge(c,b,i+step===N?step:1,-N-1);
      edge(b,a,j===0?step:1,-1);
    }
  }
  return new T.Uint16BufferAttribute(idx,1);
}

function areaMap(areas){
  const c=document.createElement('canvas');
  c.width=2048; c.height=1208;
  const ctx=c.getContext('2d');
  const tex=new T.CanvasTexture(c);
  tex.flipY=false;
  tex.generateMipmaps=false;
  tex.minFilter=T.LinearFilter;
  let key='';
  function refresh(enabled) {
    const next=grades.map(k=>+enabled.has(k)).join('');
    if(next===key)return;
    key=next;
    ctx.clearRect(0,0,c.width,c.height);
    for(const a of areas){
      if(!enabled.has(a.grade))continue;
      ctx.fillStyle=palette[a.grade];
      ctx.beginPath();
      for(const ring of a.rings) {
        for(let j=0;j<ring.length;j+=2){
          const x=(ring[j]/10/W+.5)*c.width,z=(ring[j+1]/10/H+.5)*c.height;
          if(!j)ctx.moveTo(x,z);else ctx.lineTo(x,z);
        }
        ctx.closePath();
      }
      ctx.fill('evenodd');
    }
    tex.needsUpdate=true;
  }
  return {tex,refresh};
}
export function terrain(scene,world,texture,noise,atmos) {
  texture.flipY=false;
  texture.anisotropy=4;
  texture.needsUpdate=true;
  const mask=areaMap(world.areas);
  const uniforms={...atmos,winterMap:{value:texture},noiseMap:{value:noise},areas:{value:mask.tex},showAreas:{value:0}};
  const mat=new T.ShaderMaterial({
    uniforms,
    vertexShader:`
      attribute float elevation;
      varying vec3 worldPos;
      void main(){
        worldPos=(modelMatrix*vec4(position.x,elevation*.1,position.z,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);
      }`,
    fragmentShader:`
      ${air}
      ${winter}
      uniform sampler2D areas;
      uniform float showAreas;
      void main(){
        vec2 uv=worldPos.xz/vec2(${W},${H})+.5;
        vec3 c=terrainColour(worldPos.xz,length(worldPos-cameraPosition),texture2D(winterMap,uv).rgb);
        if(showAreas>.01){
          vec4 tint=texture2D(areas,uv);
          c=mix(c,tint.rgb,tint.a*showAreas);
        }
        gl_FragColor=vec4(aerial(c),1.);
      }`
  });
  const position=new Float32Array((N+1)*(N+1)*3);
  for(let z=0;z<=N;z++)for(let x=0;x<=N;x++) {
    const j=indexOf(x,z)*3;
    position[j]=x*DX;
    position[j+2]=z*DZ;
  }
  const attr=new T.BufferAttribute(position,3);
  const levels=[1,2,4,5,10].map(gridIndices);
  const tiles=[];
  for(let row=0;row<10;row++)for(let col=0;col<17;col++){
    const x0=col*N*DX-W/2,z0=row*N*DZ-H/2;
    const heights=new Uint16Array((N+1)**2);
    let lo=Infinity,hi=-Infinity;
    for(let j=0;j<=N;j++)for(let i=0;i<=N;i++) {
      const y=world.height(x0+i*DX,z0+j*DZ);
      heights[indexOf(i,j)]=Math.round(y*10);
      lo=Math.min(lo,y);hi=Math.max(hi,y);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',attr);
    geo.setAttribute('elevation',new T.BufferAttribute(heights,1));
    geo.setIndex(levels[2]);
    geo.boundingSphere=new T.Sphere(new T.Vector3(DX*N*.5,(lo+hi)*.5,DZ*N*.5),Math.hypot(DX*N,DZ*N,hi-lo)*.5+2);
    const mesh=new T.Mesh(geo,mat);
    mesh.position.set(x0,0,z0);
    mesh.matrixAutoUpdate=false;
    mesh.updateMatrix();
    mesh.renderOrder=-90;
    scene.add(mesh);
    tiles.push({geo,center:mesh.position.clone().add(geo.boundingSphere.center)});
  }
  return function update(camera,areas) {
    if(areas)mask.refresh(areas);
    uniforms.showAreas.value=areas ? .18 : 0;
    for(const {geo,center} of tiles){
      const d=camera.position.distanceTo(center);
      const index=levels[d<1450?0:d<3150?1:d<5400?2:d<9600?3:4];
      if(index!==geo.index)geo.setIndex(index);
    }
  };
}
