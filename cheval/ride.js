/* Winter ride. Metres in a right-handed local frame, east / up / south.
   No engine, no map service and no dependency on a clock while paused. */
(() => {
'use strict';
const PI=Math.PI, TAU=2*PI, {sin,cos,min,max,abs,hypot,floor,ceil,sqrt}=Math;
const clamp=(v,l=0,h=1)=>max(l,min(h,v)), lerp=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const norm=p=>mul(p,1/(hypot(...p)||1));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const Y=[0,1,0];
const seed=n=>()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
function rgb(s) {
  if(typeof s!=='string') return s;
  const n=parseInt(s.replace('#',''),16);return [(n>>16)/255,(n>>8&255)/255,(n&255)/255];
}

async function unpack(src,read=true){
  const img=new Image();
  img.src=src; await img.decode();
  if(!read)return img;
  const canvas=document.createElement('canvas'), w=canvas.width=img.width,h=canvas.height=img.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
  const a=ctx.getImageData(0,0,w,h).data;canvas.width=canvas.height=0;
  return {a,w,h};
}
async function decode(t){
  const [near,far,land,pines,snow,locks,nap,wind,peaks]=await Promise.all([unpack(t.near.image),unpack(t.far.image),unpack(t.land),unpack(t.pines,false),unpack(t.snow,false),unpack(t.locks,false),unpack(t.nap,false),unpack(t.wind,false),unpack(t.peaks.image,false)]);
  function grid(map,def) {
    const {w,h,a}=map, {x,z,dx,dz}=def;
    const elevation=new Float32Array(w*h), light=new Float32Array(w*h);
    for(let i=0;i<w*h;i++){elevation[i]=(a[4*i]*256+a[4*i+1])*.1;light[i]=a[4*i+2]/255;}
    return {get(X,Z,shade=false){
      const f=clamp((X-x)/dx,0,w-1.00001),g=clamp((Z-z)/dz,0,h-1.00001),i=floor(f),j=floor(g),u=f-i,v=g-j,k=i+j*w;
      const d=shade?light:elevation;
      return lerp(lerp(d[k],d[k+1],u),lerp(d[k+w],d[k+w+1],u),v);
    },left:x,top:z,right:x+dx*(w-1),bottom:z+dz*(h-1)};
  }
  const hi=grid(near,t.near),lo=grid(far,t.far);
  function height(x,z,shade=false) {
    const edge=min(x-hi.left,hi.right-x,z-hi.top,hi.bottom-z);
    if(edge>100)return hi.get(x,z,shade);
    if(edge<=0)return lo.get(x,z,shade);
    return lerp(lo.get(x,z,shade),hi.get(x,z,shade),ease(edge*.01));
  }
  const [bx,bz]=t.bounds;
  const mask=new Uint8Array(land.w*land.h);
  for(let i=0;i<mask.length;i++)mask[i]=land.a[4*i];
  function cover(x,z) {
    const i=Math.round((x-bx)*.5),j=Math.round((z-bz)*.5);
    return i<0||j<0||i>=land.w||j>=land.h?0:mask[j*land.w+i];
  }
  return {height,cover,lo,mask,landW:land.w,landH:land.h,pines,snow,locks,nap,wind,peaks};
}

// Distances refer to the unmodified node chain. The snowbed is banked into
// the slope with a small local average, so a horse doesn't traverse DEM steps.
function trace(route,world) {
  const p=route.points, d=[0], L=route.half;
  for(let i=1;i<p.length;i++)d.push(d[i-1]+hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]));
  const n=ceil(L), dx=L/n, coords=[],bins=new Map();
  let j=0;
  for(let i=0;i<=n;i++){
    const s=i*dx;while(j<p.length-2&&s>d[j+1])j++;
    const t=clamp((s-d[j])/(d[j+1]-d[j]||1));
    const x=lerp(p[j][0],p[j+1][0],t),z=lerp(p[j][1],p[j+1][1],t);
    coords.push([x,world.height(x,z),z]);
  }
  for(let i=0;i<=n;i++){
    let h=0;
    for(let k=-5;k<=5;k++)h+=coords[clamp(i+k,0,n)][1]*(6-abs(k));
    coords[i][3]=h/36;
  }
  // At a hairpin, a whole fan of points has the same nearest route
  // station. Blend to a world-aligned print field around such turns.
  const bends=new Float32Array(n+1);
  for(let i=0;i<=n;i++){
    const a=coords[max(0,i-2)],b=coords[i],c=coords[min(n,i+2)];
    const x=b[0]-a[0],z=b[2]-a[2],u=c[0]-b[0],v=c[2]-b[2];
    const bend=i===0||i===n?1:clamp((.967-(x*u+z*v)/(hypot(x,z)*hypot(u,v)||1))*3.6);
    if(bend>0)for(let k=max(i-8,0);k<=min(i+8,n);k++){
      bends[k]=max(bends[k],bend*ease(clamp((8-abs(i-k))/4.5)));
    }
  }
  const key=(x,z)=>floor(x/16)*2048+floor(z/16);
  for(let i=0;i<n;i++){
    const a=coords[i],b=coords[i+1];
    const x=b[0]-a[0],z=b[2]-a[2],len=hypot(x,z)||1;
    const segment={x:a[0],z:a[2],x1:x,z1:z,inv:1/(len*len),i,ux:-z/len,uz:x/len};
    for(let k=floor((a[0]-13)/16);k<=floor((a[0]+13)/16);k++){
      for(let m=floor((a[2]-13)/16);m<=floor((a[2]+13)/16);m++){
        const id=k*2048+m;
        if(!bins.has(id))bins.set(id,[]);
        bins.get(id).push(segment);
      }
    }
  }
  function bed(x,z){
    let h=world.height(x,z);
    const list=bins.get(key(x,z));
    if(!list)return [h,0,16,16];
    let best=12*12, chosen,t=0;
    for(const a of list){
      const u=x-a.x,v=z-a.z;
      const f=clamp((u*a.x1+v*a.z1)*a.inv);
      const du=u-f*a.x1,dv=v-f*a.z1,q=du*du+dv*dv;
      if(q<best){best=q;chosen=a;t=f;}
    }
    if(!chosen)return [h,0,16,16];
    const i=chosen.i,arc=(i+t)*dx;
    const dist=sqrt(best),side=(x-chosen.x)*chosen.ux+(z-chosen.z)*chosen.uz;
    const offset=dist*(side<0?-1:1);
    const grade=lerp(coords[i][3],coords[i+1][3],t);
    const verge=1.69+.135*sin(arc*.051)+.086*sin(arc*.164);
    const edge=dist-verge+.086*sin(arc*.69+offset*2.3)+.038*sin(arc*2.8+offset*4.3);
    const buildUp=.136+.062*sin(arc*.33+offset*.67)+.033*sin(arc*.971+offset*4.44);
    const bank=ease(clamp((edge+.297)*1.13))*buildUp+.073*max(0,1-abs(edge-.191)*1.74);
    const rill=.009*sin(arc*1.6+offset*4.7)+.006*sin(arc*.79+offset*9.61);
    const crown=.017+.024*clamp(dist*.62)+rill+.043*ease(clamp(edge+.7))*sin(x*2.46)*cos(z*2.137);
    h=lerp(grade+crown+bank,h,ease(clamp((dist-2.31)/5.52)));
    return [h,arc,offset,dist,lerp(bends[i],bends[i+1],t)];
  }
  function at(s){
    const t=clamp(s/dx,0,n),i=min(n-1,floor(t)),a=coords[i],b=coords[i+1];
    return [lerp(a[0],b[0],t-i),lerp(a[3],b[3],t-i)+.034,lerp(a[2],b[2],t-i)];
  }
  function frame(s,dir=1,span=2.1){
    const a=at(s-span),b=at(s+span),p=at(s);
    const f=norm(mul(sub(b,a),dir));
    const side=norm(cross(f,Y));
    const flat=[side[2],0,-side[0]];
    const yaw=Math.atan2(flat[0],-flat[2]);
    return {p,f,side,flat,yaw,grade:f[1]};
  }
  // The foot, pylon and loose snow all land on the rendered triangle.
  // Cache its vertices and use the exact same diagonal as the index mesh.
  const heights=new Map();
  function point(i,j){
    const key=i*26519+j;
    if(heights.has(key))return heights.get(key);
    const well=world.well?world.well(i/2,j/2,path):0;
    const y=path.bed(i/2,j/2)[0]+well*(.23-.61*well*well);
    if(heights.size>=4096)heights.clear();
    heights.set(key,y);return y;
  }
  function surface(x,z){
    const i=floor(x*2),j=floor(z*2),u=x*2-i,v=z*2-j;
    const low=point(i,j),high=point(i+1,j+1);
    return u>=v?(1-u)*low+v*high+(u-v)*point(i+1,j):(1-v)*low+u*high+(v-u)*point(i,j+1);
  }
  const path={L,at,frame,bed,surface,point};
  return path;
}

class BufferMesh {
  constructor(gl,layout,data,indices,mode=gl.TRIANGLES) {
    this.gl=gl;this.buffers=[];this.mode=mode;this.vao=gl.createVertexArray();gl.bindVertexArray(this.vao);
    this.add(layout,data);
    gl.bindVertexArray(this.vao);
    if(indices){
      this.elements=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.elements);
      const array=indices instanceof Uint16Array||indices instanceof Uint32Array?indices:
        data.length/layout.reduce((a,b)=>a+b,0)<65536?new Uint16Array(indices):new Uint32Array(indices);
      this.type=array instanceof Uint16Array?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT;
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,array,gl.STATIC_DRAW);this.count=array.length;
    }else this.count=data.length/layout.reduce((a,b)=>a+b,0);
    gl.bindVertexArray(null);
  }
  add(layout,data,start=0,instance=false) {
    const gl=this.gl,buffer=gl.createBuffer();this.buffers.push(buffer);
    gl.bindVertexArray(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    const stride=layout.reduce((a,b)=>a+b,0)*4;
    gl.bufferData(gl.ARRAY_BUFFER,data instanceof Float32Array?data:new Float32Array(data),instance?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
    let offset=0;
    layout.forEach((v,i)=>{gl.enableVertexAttribArray(i+start);gl.vertexAttribPointer(i+start,v,gl.FLOAT,false,stride,offset);
      if(instance)gl.vertexAttribDivisor(i+start,1);offset+=v*4;});
    gl.bindVertexArray(null);
    return buffer;
  }
  draw(count=this.count,first=0){
    const gl=this.gl;gl.bindVertexArray(this.vao);
    if(this.elements)gl.drawElements(this.mode,count,this.type,first*(this.type===gl.UNSIGNED_SHORT?2:4));else gl.drawArrays(this.mode,0,count);
  }
  dispose(){
    const gl=this.gl;for(const b of this.buffers)gl.deleteBuffer(b);
    if(this.elements)gl.deleteBuffer(this.elements);gl.deleteVertexArray(this.vao);
  }
}

// Parametric model primitives. Normal data is generated in bind space.
class Sculpt {
  constructor(detail=1){this.v=[];this.i=[];this.joint=0;this.material=0;this.detail=detail;}
  vertex(q,n,c,m=this.material,k=this.joint) {
    this.v.push(...q,...n,...rgb(c),m,k,0);
    return this.v.length/12-1;
  }
  tri(a,b,c){this.i.push(a,b,c);}
  quad(a,b,c,d){this.i.push(a,b,c,a,c,d);}
  face(a,b,c,d,col,mat=this.material) {
    const n=norm(cross(sub(b,a),sub(c,a)));
    const o=this.vertex(a,n,col,mat);
    this.vertex(b,n,col,mat);this.vertex(c,n,col,mat);
    if(d){this.vertex(d,n,col,mat);this.quad(o,o+1,o+2,o+3);}else this.tri(o,o+1,o+2);
  }
  box(origin,size,col,theta=0) {
    const [x,y,z]=origin,[w,h,d]=mul(size,.5),c=cos(theta),s=sin(theta);
    function p(i,j,k){return [x+i*w*c-k*d*s,y+j*h,z+i*w*s+k*d*c];}
    const a=p(-1,-1,-1),b=p(1,-1,-1),e=p(-1,1,-1),f=p(1,1,-1);
    const k=p(-1,-1,1),l=p(1,-1,1),m=p(-1,1,1),n=p(1,1,1);
    this.face(e,m,n,f,col);this.face(a,b,l,k,col);
    this.face(a,e,f,b,col);this.face(b,f,n,l,col);this.face(k,m,e,a,col);this.face(l,n,m,k,col);
  }
  loft(rings,col,count=12,axis='y',mat=this.material) {
    count=max(5,Math.round(count*this.detail));
    const start=this.v.length/12;
    const pos=(r,t)=>axis==='y'?[r[0]+r[3]*cos(t),r[1],r[2]+r[4]*sin(t)]:
      [r[0]+r[3]*cos(t),r[1]+r[4]*sin(t),r[2]];
    for(let j=0;j<rings.length;j++){
      const row=rings[j],before=rings[max(0,j-1)],after=rings[min(j+1,rings.length-1)];
      for(let i=0;i<count;i++){
        const t=TAU*i/count,q=pos(row,t);
        const slope=sub(pos(after,t),pos(before,t));
        const hoop=sub(pos(row,t+.015),pos(row,t-.015));
        let n=norm(cross(hoop,slope));
        if((q[0]-row[0])*n[0]+(axis==='y'?(q[2]-row[2])*n[2]:(q[1]-row[1])*n[1])<0)n=mul(n,-1);
        this.vertex(q,n,row[5]||col,mat);
        if(j){const a=start+(j-1)*count+i,b=start+(j-1)*count+(i+1)%count;this.quad(a,b,b+count,a+count);}
      }
    }
  }
  ball(p,r,c,steps=10,rings=7,mat=this.material){
    const [x,y,z]=p,[w,h,d]=r;
    if(this.detail<.6 && max(w,h,d)<.036)return;
    rings=max(3,Math.round(rings*this.detail));
    const a=[];
    for(let j=0;j<=rings;j++){
      const t=PI*(j/rings-.5)*.996;
      a.push([x,y+h*sin(t),z,w*cos(t),d*cos(t)]);
    }
    this.loft(a,c,steps,'y',mat);
  }
  tube(points,widths,c,n=6,mat=this.material) {
    if(this.detail<.6&&typeof widths==='number'&&widths<.013)return;
    n=max(3,Math.round(n*this.detail));
    const start=this.v.length/12;
    let u;
    for(let j=0;j<points.length;j++){
      const p=points[j],a=points[max(0,j-1)],b=points[min(points.length-1,j+1)];
      const axis=norm(sub(b,a)),r=Array.isArray(widths)?widths[j]:widths;
      if(!u)u=abs(axis[1])<.9?Y:[1,0,0];
      const v=norm(cross(axis,u));u=cross(v,axis);
      for(let i=0;i<n;i++){
        const angle=i*TAU/n;
        const normal=add(mul(u,cos(angle)),mul(v,sin(angle)));
        this.vertex(add(p,mul(normal,r)),normal,c,mat);
        if(j){const l=start+(j-1)*n+i,k=start+(j-1)*n+(i+1)%n;this.quad(l,k,k+n,l+n);}
      }
    }
  }
  bar(a,b,width,col,n=5){this.tube([a,b],width,col,n);}
  mesh(gl){return new BufferMesh(gl,[3,3,3,3],this.v,this.i);}
}

// All structural surfaces use the same local light space. Shadow filtering
// uses the hardware depth comparison sampler, with a bias in world metres.
const shadowSize=896,shadowWidth=49,shadowHeight=36;
// Fix the orthographic projection to texel centres in light space. With a
// moving camera the depth samples then move only in whole-pixel increments.
function shadowCentre(point,right,up,size=shadowSize){
  let p=point;
  for(const [axis,span] of [[right,shadowWidth],[up,shadowHeight]]){
    const step=span/size,u=dot(point,axis);
    p=add(p,mul(axis,Math.round(u/step)*step-u));
  }
  return p;
}
const version=`#version 300 es
precision highp float;
precision highp int;
`;
const matrices=`
uniform vec3 eye,camRight,camUp,camFwd,lightDir,lightRight,lightUp,lightCentre;
uniform vec2 lens;
uniform float grey;
uniform bool shadowPass;
vec3 ls(vec3 p){
  vec3 q=p-lightCentre;
  return vec3(dot(q,lightRight)/${(shadowWidth*.5).toFixed(1)},dot(q,lightUp)/${(shadowHeight*.5).toFixed(1)},-dot(q,lightDir)/104.);
}
vec4 project(vec3 p){
  if(shadowPass)return vec4(ls(p),1.);
  vec3 d=p-eye;
  float w=dot(d,camFwd);
  return vec4(dot(d,camRight)*lens.x,dot(d,camUp)*lens.y,1.000020*w-.250002,w);
}
`;
const fragment=`
in vec3 worldPos;
out vec4 outPixel;
uniform highp sampler2DShadow depthTex;
float shadowAt(vec3 p){
  if(grey>.99)return 1.;
  vec3 c=ls(p)*.5+.5;
  float edge=max(abs(c.x-.5),abs(c.y-.5));
  if(edge>.497)return 1.;
  float texel=1./float(textureSize(depthTex,0).x);
  c.z-=.00018+.119*texel;
#ifdef SOFT_SNOW
  float r=mix(.37,1.08,smoothstep(7.,28.,distance(p,eye)))*texel;
  vec3 u=vec3(r,.42*r,0.),v=vec3(-u.y,r,0.);
  float s=.25*(texture(depthTex,c+u)+texture(depthTex,c-u)+texture(depthTex,c+v)+texture(depthTex,c-v));
#else
  float s=texture(depthTex,c);
#endif
  return mix(s,1.,smoothstep(.405,.495,edge));
}
vec3 fog(vec3 col,float d){
  float t=1.-exp(-d*mix(.000121,.000329,grey));
  vec3 veil=mix(vec3(.368,.541,.795),vec3(.785,.825,.85),grey);
  vec3 result=mix(col,veil,t);
  return mix(result,mix(vec3(.851,.895,.93),vec3(.872,.89,.906),grey),smoothstep(8200.,15400.,d));
}
float hash(vec2 p){
  vec3 a=fract(vec3(p.xyx)*.1031);
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
`;
const skyV=`
out vec2 uv;
void main(){
  uv=vec2( (gl_VertexID==1)?3.:-1.,(gl_VertexID==2)?3.:-1. );
  gl_Position=vec4(uv,.99999,1.);
}`;
const skyF=`
in vec2 uv;
out vec4 outPixel;
uniform sampler2D windTex;
void main(){
  vec3 ray=normalize(camFwd+camRight*uv.x/lens.x+camUp*uv.y/lens.y);
  float h=clamp(ray.y,0.,1.);
  vec3 horizon=vec3(.693,.828,.941);
  vec3 blue=mix(horizon,vec3(.096,.371,.689),1.-exp(-6.3*h));
  blue=mix(blue,vec3(.033,.196,.471),smoothstep(.15,.83,h));
  float angle=max(dot(ray,lightDir),0.);
  // Thin, high trails of ice catch the low sun near the skyline.
  vec2 cirrus=ray.xz/(.08+h);
  float veil=texture(windTex,cirrus*vec2(.045,.012)).b;
  float haze=texture(windTex,cirrus*vec2(.016,.006)+.376).b;
  blue+=vec3(.074,.067,.057)*smoothstep(.497,.717,.42*veil+.58*haze)*(1.-smoothstep(.0,.37,h));
  float halo=pow(angle,11.)*.097+pow(angle,119.)*.148+pow(angle,2050.)*.307+smoothstep(.999972,.999994,angle)*.82;
  blue+=halo*vec3(1.,.838,.595);
  vec2 p=ray.xz/(h+.09);
  vec3 overcast=mix(vec3(.87,.884,.896),vec3(.59,.648,.707),sqrt(h));
  overcast+=(texture(windTex,p*vec2(.043,.079)).b-.5)*.088;
  overcast+=(texture(windTex,p*vec2(.016,.043)+.43).b-.5)*.11;
  vec3 col=mix(blue,overcast,grey);
  outPixel=vec4(col,1.);
}`;

const groundV=`
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 data;
out vec3 worldPos,N;
out vec4 info;
out vec2 deposition;
void main(){
  gl_Position=project(point);worldPos=point;N=vec3(normal.x,1.,normal.z);info=data;deposition=vec2(max(0.,normal.y),max(0.,-normal.y));
}`;
const groundF=`
in vec3 N;
in vec4 info;
in vec2 deposition;
uniform sampler2D snowTex,coverTex,windTex,peaksTex,imprintTex;
uniform float imprintStart;
uniform vec4 gridScale;
uniform vec4 maskScale,feet[16],barrels[4];
// Contact under the barrel persists in overcast light. The hoof oval
// spreads and falls away as the foot lifts from the packed surface.
float contact(vec2 p){
  float occlusion=0.;
  for(int j=0;j<4;j++){
    vec2 delta=p-barrels[j].xy;
    if(dot(delta,delta)>3.)continue;
    vec2 dir=barrels[j].zw;
    vec2 local=vec2(dot(delta,dir),dot(delta,vec2(dir.y,-dir.x)));
    occlusion+=.19*max(0.,1.-dot(local*vec2(1.23,.73),local*vec2(1.23,.73)));
    for(int k=0;k<4;k++){
      vec4 foot=feet[j*4+k];
      vec2 dp=p-foot.xz;
      float radius=dot(dp,dp);
      occlusion+=(1.-.91*foot.w)*(.43*(1.-smoothstep(.007,.036,radius))+.19*(1.-smoothstep(.01,.13,radius)));
    }
  }
  return 1.-min(.73,occlusion);
}
vec3 mountainside(vec2 xz,float up,float grove){
  vec2 uv=(xz-gridScale.xy)*gridScale.zw;
  vec2 relief=texture(peaksTex,uv,-1.03).rg;
  float lit=relief.r;
  float rough=texture(windTex,xz*vec2(.0046,.0023)).b-.5;
  float sun=smoothstep(.285,.899,lit);
  float ambient=smoothstep(.051,.429,lit);
  vec3 snowfield=vec3(.091,.165,.29)+ambient*vec3(.338,.387,.435)+sun*vec3(.572,.517,.457);
  // Narrow erosion lines descend across distinct ledges. Clamp them to
  // the exposed-slope mask. Rock never bleeds across a gentle snowfield.
  vec2 wall=vec2(xz.x+xz.y*.61,worldPos.y+xz.y*.126-xz.x*.093);
  vec3 ledge=texture(windTex,wall*vec2(.0041,.0129)).rgb-.5;
  vec3 cut=texture(windTex,wall*vec2(.0134,.0032)).rgb-.5;
  float rockiness=smoothstep(.38,.753,relief.g+cut.b*.23+ledge.b*.12);
  float ridge=smoothstep(.012,.139,-ledge.g+.21*cut.r);
  float ravine=smoothstep(.016,.143,cut.r+.51*ledge.g);
  rockiness*=.907-.22*ridge*step(.6,up);
  vec3 rock=vec3(.041,.085,.157)+lit*vec3(.252,.261,.28)+sun*vec3(.117,.103,.057);
  rock+=ledge.b*.148+cut.b*.093+.067*ridge-.043*ravine;
  vec3 alpine=mix(snowfield,rock,rockiness);
  vec3 cloudy=mix(vec3(.566,.618,.675),vec3(.157,.209,.266),rockiness)+lit*.202;
  alpine=mix(alpine,cloudy+(ridge-ravine)*.064,grey);
  alpine+=rough*.073+.066*(up-.59);
  alpine=mix(alpine,vec3(.063,.111,.123)+lit*vec3(.128,.155,.095)+rough*.36+grey*.075,grove*.96);
  // Fade a clipped edge of the source grid into its atmospheric veil.
  vec2 border=min(uv,1.-uv);
  float edge=smoothstep(.0,.034,min(border.x,border.y));
  return mix(vec3(.73,.829,.913),alpine,edge);
}
void main(){
  vec3 n=normalize(N);
  float d=distance(eye,worldPos);
  vec2 xz=worldPos.xz;
  vec2 st=(xz-maskScale.xy)*maskScale.zw;
  float cover=texture(coverTex,st).r*(step(0.,st.x)*step(st.x,1.)*step(0.,st.y)*step(st.y,1.));
  float grove=smoothstep(.58,.93,cover);
  float dist=info.z,arc=info.x,off=info.y;
  float up=clamp(n.y,0.,1.);
  if(d>590.){
    outPixel=vec4(fog(mountainside(xz,up,grove),d),1.);
    return;
  }
  float landLight=info.w;
  float slopes=dot(n,lightDir);
  float occlusion=shadowAt(worldPos);
  float key=smoothstep(-.075,.23,slopes)*occlusion*landLight;
  // Drifts are aligned to a common wind in world space. A finer layer
  // crosses the first one so there is no straight transition off-track.
  mat2 axis=mat2(.825,.565,-.565,.825);
  vec3 drift=texture(windTex,axis*xz*.113).rgb;
  vec3 crystals=texture(windTex,xz*.743).rgb;
  float width=1.69+.135*sin(arc*.051)+.086*sin(arc*.164);
  float verge=dist+.57*(drift.b-.5)+.22*(crystals.b-.5)-width;
  float trail=(1.-smoothstep(-.32,.49,verge))*(1.-smoothstep(66.,158.,d));
  float spill=1.-smoothstep(.0,.56,abs(verge));
  // Follow the bend of the route. Slowly vary lane separation, station
  // and lateral drift over different distances to break the atlas repeat.
  float shift=.119*sin(.135*arc)+.066*cos(.388*arc);
  float spread=1.+.093*sin(.084*arc+1.)+.052*sin(.279*arc);
  vec2 direction=vec2(off*spread+shift,arc+1.84*sin(.067*arc)+.43*sin(.341*arc));
  vec3 cup=texture(snowTex,vec2(.5+direction.x*.2,direction.y*.05),-.73).rgb;
  vec2 wind=transpose(axis)*(drift.rg-.502)*(.81+spill*.84)+(crystals.rg-.502)*.39;
  vec3 powder=normalize(n-vec3(wind.x,0.,wind.y));
  // Wear is patchy. A partly filled older pass crosses the ruts before
  // merging with them again. Avoid hard cuts in a screen-space derivative.
  float churn=1.014+.153*sin(arc*.084+4.)+.163*sin(arc*.197+off*1.73);
  float second=smoothstep(-.81,.96,cos(arc*.112+off*1.26)+.59*sin(arc*.211));
  vec2 older=vec2(.5+(1.25*off-.32*cos(arc*.304))*.2,arc*.0567+.26);
  vec3 old=texture(snowTex,older,-.25).rgb;
  vec2 grades=((cup.rg-.502)*(2.34-.38*second)+(old.rg-.502)*second*1.23)*churn;
  // Use the unwarped station for the newest marks left by this group.
  // Let the older, roughened surface show through compressed snow.
  vec4 fresh=texture(imprintTex,vec2(.5+off/3.,(arc-imprintStart)/12.));
  float weight=fresh.a*(1.-smoothstep(5.3,8.85,d))*(.922+.26*(crystals.b-.5));
  grades=mix(grades,grades*.49+(fresh.rg-.502)*2.04,weight);
  // A cotangent frame from the local route station and offset rotates the
  // slopes of every small depression into world space through each bend.
  vec3 X=dFdx(worldPos),Y=dFdy(worldPos);
  vec3 U=cross(Y,n),V=cross(n,X);
  vec2 du=dFdx(direction),dv=dFdy(direction);
  float det=dot(X,U);
  vec3 gradient=dot(du,grades)*U+dot(dv,grades)*V;
  float jacobian=abs(du.x*dv.y-du.y*dv.x)/max(.000001,abs(det));
  float bend=max(deposition.y,1.-smoothstep(.128,.557,jacobian)*(1.-smoothstep(1.81,3.54,jacobian)));
  weight*=1.-bend;
  vec3 tracked=sign(det)*gradient/max(abs(det),.0000001);
  // At switchbacks the nearest station may jump. Only in this small
  // area go over to world-space churn, instead of stretching long ruts.
  vec3 crossing=texture(snowTex,xz*vec2(.24,.062),-.36).rgb;
  vec3 crossTraffic=vec3(crossing.r-.502,0.,crossing.g-.502)*1.62;
  vec3 churned=normalize(n-mix(tracked,crossTraffic,bend));
  float compression=mix(mix(cup.b,old.b,second*.32),crossing.b,bend);
  float close=1.-smoothstep(24.,94.,d);
  vec3 micro=normalize(mix(n,mix(powder,churned,trail),close));
  float facing=dot(micro,lightDir);
  float microShade=smoothstep(-.31,.184,facing);
  float shadow=key*mix(.24,1.,microShade);
  // Neutral compressed snow, blue sky in the hollows, warmer bounce in sun.
  vec3 shade=vec3(.317,.458,.696)*(.79+.23*micro.y+.067*facing);
  vec3 lit=vec3(.949,.964,.989)*(.735+.267*sqrt(clamp(facing*1.84,0.,1.)));
  vec3 snow=mix(shade,lit,shadow);
  vec3 cloud=vec3(.786,.818,.859)*(.68+.304*micro.y+facing*.082);
  snow=mix(snow,cloud,grey);
  float grit=(compression-.751)*(.79+.184*churn);
  grit+=weight*((fresh.b-.65)*.45-.36*grit);
  float hollow=smoothstep(.03,.31,.726-compression);
  float patches=clamp(.24+.44*cos(arc*.163)+.57*sin(arc*.034+off*1.67),.0,1.);
  float dirt=hollow*patches*trail*close;
  float fine=(drift.b-.5)*.216+(crystals.b-.5)*.149;
  // Blue-grey hard pack settles in the wheel paths, with lighter,
  // soft-edged spill on the verge. Oblique sunlight picks out glazed cuts.
  snow+=(mix(fine,grit+.29*fine,trail)+.017*spill)*vec3(1.,.934,.816);
  snow=mix(snow,snow*vec3(.69,.61,.523)+vec3(.108,.083,.061),dirt*.394);
  snow*=1.-.171*(1.-smoothstep(.64,1.,up));
  // Sparse glints from fixed points on the snow. Half-vector dependence
  // makes them wink with changes of view and vanish entirely in shade.
  vec3 halfRay=normalize(lightDir+normalize(eye-worldPos));
  float sparkle=smoothstep(.66,.886,crystals.b)*smoothstep(.53,.969,dot(micro,halfRay));
  snow+=sparkle*.41*shadow*close*(1.-grey);
  // Sample the original DEM's illumination and steepness independently of
  // the mesh level. A distant pixel can therefore retain a gully or cliff
  // face much smaller than the triangle it falls on.
  float highland=smoothstep(104.,590.,d);
  float forest=grove*(1.-smoothstep(.0,.83,trail))*smoothstep(8.,65.,d);
  vec3 woodland=vec3(.14,.226,.261)+key*.123+fine*.5+grey*.075;
  vec3 col=mix(snow,woodland,forest*mix(.54,.91,smoothstep(50.,320.,d)));
  float stone=(1.-smoothstep(.56,.82,up+(drift.b-.5)*.35))*smoothstep(15.,70.,d);
  vec3 rock=vec3(.265,.33,.41)+key*vec3(.34,.284,.215)+fine*1.6;
  col=mix(col,rock,stone*(1.-trail));
  if(highland>0.)col=mix(col,mountainside(xz,up,grove),highland);
  if(d<20.)col*=contact(worldPos.xz);
  col*=1.-.56*deposition.x*deposition.x;
  outPixel=vec4(fog(col,d),1.);
}`;

const objectV=`
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 colour;
layout(location=3) in vec3 parts;
#ifdef RIG
layout(location=4) in vec3 groom;
uniform mat4 joints[28];
uniform float phase;
out vec3 fibre,localN;
#else
out float visibility;
#endif
out vec3 worldPos,N,base,original;
flat out int surface;
void main(){
  surface=int(parts.x);base=colour;original=point;
#ifdef RIG
  mat4 transform=joints[int(parts.y)];
  if(parts.z>0.){
    float w=fract(parts.z);
    transform=transform*(1.-w)+joints[int(parts.z)-1]*w;
  }
  vec3 p=point;
  fibre=groom;
  localN=normal;
  if((surface>=10&&surface<=12)||surface==25){
    float freeEnd=fract(groom.y*2.);
    float f=freeEnd*freeEnd;
    float wave=sin(phase*1.97+point.z*11.+point.y*5.-3.*freeEnd);
    if(surface==10||surface==25){
      // Leave the roots anchored to the poll. The tips lag by a fraction
      // of the nod and settle to the same place after a seek.
      p.x+=.017*f*wave;
      p.y+=.011*f*sin(phase*2.+point.z*3.-freeEnd);
      p.z+=.022*f*sin(phase*2.-2.7*freeEnd+point.z*4.);
    }else if(surface==11){
      p.x+=f*.031*wave;
      p.z+=f*.016*sin(phase*2.7+point.x*19.);
    }else{
      p.z+=f*.018*wave;
    }
  }
  worldPos=(transform*vec4(p,1.)).xyz;
  N=normalize(mat3(transform)*normal);
#else
  worldPos=point;
  N=normal;
  // Static geometry has no skeleton. Chalets use the joint slot for
  // their far visibility limit. Fade each building before it projects
  // to a tiny bright rectangle behind the snowy horizon.
  visibility=parts.y>0.?1.-smoothstep(.76*parts.y,parts.y,distance(eye,point)):1.;
#endif
  gl_Position=project(worldPos);
}`;
const objectF=`
in vec3 N,base,original;
flat in int surface;
uniform float localSun;
uniform sampler2D snowTex,windTex;
#ifdef RIG
in vec3 fibre,localN;
uniform int horseId;
uniform sampler2D locksTex,napTex;
uniform bool fringe;
vec3 paint(vec3 p,float hair){
  // Markings live in bind space. Irregular edges feather into the coat.
  vec2 uv=vec2(p.z+p.x*.47,p.y+p.x*.73);
  float spot=noise(uv*8.27)-.5;
  float w=spot*.088+(noise(uv*26.7)-.5)*.032+hair*.018;
  float marking;
  if(horseId==0){
    // Dark shoulder, broad white sweep across the quarters, splash on flank.
    marking=.498+.114*sin(p.y*8.2+p.x*4.)+.089*cos(p.x*7.)-p.z;
    marking=max(marking,.291-length(vec2((p.x-.328)*1.51,(p.y-1.078)*1.03))-.54*abs(p.z-.665));
    marking=max(marking,.135-length(vec2(p.x-.24,p.y-.96))-.49*abs(p.z-.793));
    marking=min(marking,p.z+.585+.071*sin(p.y*9.+p.x*5.));
    marking=max(marking,min(-p.z-.548,.101-.73*(p.y-1.2)+.066*cos(p.x*9.)));
    marking=max(marking,-p.z-1.004+.08*cos(p.y*7.));
    marking=max(marking,min(p.x-.183+.063*cos(p.z*11.),.641+.081*cos(p.y*11.)-p.z));
    marking=max(marking,min(.871-p.z+.046*sin(p.x*11.+p.y*5.),.202-length(vec2(p.x-.333,p.y-.933))));
    marking=min(marking,.527-abs(p.x-.015)+.076*sin(p.z*5.+p.y*4.));
    float belly=.794+.078*cos(p.z*8.6);
    marking=min(marking,max(p.y-belly,abs(p.z)-.628));
    marking=min(marking,abs(p.z+.351+.062*sin(p.y*8.+p.z*3.))-.088);
  }else if(horseId==1){
    marking=min(.712+.134*sin(p.y*9.+p.x*2.)-p.z,p.z+.26+.19*cos(p.y*8.+p.x*6.));
    marking=max(marking,.272-abs(p.z+.675+.12*cos(p.y*7.)));
    marking=max(marking,min(p.z-.623,.191-p.x+.07*sin(p.y*9.)));
    marking=max(marking,-.98-p.z);
  }else if(horseId==2){
    marking=min(.387+.171*sin(p.y*10.+2.*p.x)-p.z,p.z+.57+.135*cos(p.y*7.+p.x*5.));
    marking=max(marking,-p.z-.85+.098*sin(p.y*4.));
  }else{
    marking=.226+sin(p.z*4.4+p.y*5.2)*.112+p.x*.7;
  }
  if(p.y<.85){
    float sock=p.z>.0?.83:.55;
    if(horseId==0)sock=p.z>.0?.89:(p.x<.0?.58:.19);
    if(horseId==1)sock=p.z>.0&&p.x<.0?.24:.67;
    marking=mix(p.y-sock+.054*sin(p.x*13.+p.z*7.),marking,smoothstep(.63,.91,p.y));
  }
  if(surface==2){
    float blaze=.027+.029*cos(p.y*11.)+.011*sin(26.*p.y);
    marking=max(abs(p.x+.018*sin(p.y*7.))-blaze,p.z+1.23);
  }
  float white=1.-smoothstep(-.022,.022,marking+w);
  vec3 dark=horseId==1?vec3(.075,.067,.077):horseId==2?vec3(.37,.191,.113):
            horseId==0?vec3(.16,.102,.087):vec3(.235,.129,.087);
  vec3 warm=vec3(.795,.772,.731);
  float stain=(1.-smoothstep(.19,.86,p.y+.061*spot+.024*hair));
  warm-=vec3(.117,.173,.241)*stain;
  warm-=vec3(.045,.054,.072)*noise(uv*16.)*stain;
  warm-=vec3(.01,.027,.049)*(1.-smoothstep(.76,1.22,p.y));
  vec3 coat=mix(dark,warm,white);
  if(surface==2)coat=mix(vec3(.242,.185,.183),coat,smoothstep(1.23,1.357,p.y));
  return coat*(1.+spot*.061+hair*.23);
}
#else
in float visibility;
#endif
void main(){
  float alpha=1.;
#ifdef RIG
  bool hair=(surface>=10&&surface<=12)||surface==15;
  vec2 lock=vec2(1.,.5);
  if(hair){
    lock=texture(locksTex,fibre.xy,-.66).rg;
    vec2 unit=fract(fibre.xy*vec2(4.,2.));
    float edge=smoothstep(.015,.245,min(unit.x,1.-unit.x));
    alpha=smoothstep(.039,.958,lock.r)*edge*smoothstep(.016,.197,unit.y)*(1.-smoothstep(.678,.993,unit.y));
    if(surface==10)alpha*=horseId==3?.395:.69;
    if(surface==11)alpha*=.92;
    if(shadowPass){if(alpha<.52)discard;}
    else{
      bool dense=fibre.y<.5&&fibre.x<.5||fibre.y>.5&&fibre.x>.25&&fibre.x<.5;
      if(fringe?(alpha<.024||(dense&&alpha>=.96)):alpha<.96)discard;
    }
  }
#endif
  if(shadowPass){outPixel=vec4(1.);return;}
  vec3 n=normalize(N);
  vec3 view=normalize(eye-worldPos);
  float d=distance(eye,worldPos),nv=dot(n,view);
  vec3 color=base;
  float shiny=.049,specPower=37.,fuzz=.015,ao=1.;
#ifdef RIG
  vec3 p=original;
  ao=fibre.z*(.65+.35*smoothstep(-.02,.37,p.y));
  if(surface==1 || surface==2){
    // Blend in bind space to keep the direction of growth continuous
    // around a rounded rump and over the sides of each moving leg.
    vec3 w=abs(localN*localN*localN);
    w/=max(.001,dot(w,vec3(1.)));
    vec2 side=vec2(p.z+.23*p.y+.031*sin(11.*p.y),p.y-.27*p.z);
    vec2 top=vec2(p.x+.034*sin(9.*p.z),p.z);
    vec2 end=vec2(p.x+.024*sin(7.*p.y+3.*p.x),p.y);
    vec2 scale=vec2(1.91,1.21);
    float nap=dot(w,vec3(texture(napTex,side*scale,-.51).r,
                         texture(napTex,top*scale,-.51).r,
                         texture(napTex,end*scale,-.51).r))-.5;
    color=paint(p,nap);
    // Short, darker growth in the coat under the part. Keep the low
    // contrast texture on the actual curved neck, beneath the long hairs.
    if(horseId==0||horseId==3){
      float over=horseId==0?p.x:-p.x;
      float along=smoothstep(-1.151,-1.028,p.z)*(1.-smoothstep(-.539,-.343,p.z));
      float top=1.854-.652*pow(max(p.z+1.,0.),1.24);
      float part=along*smoothstep(-.086,.026,over+.014*nap)*smoothstep(top-.255,top-.052,p.y+.043*nap);
      vec3 growth=horseId==0?vec3(.576,.46,.332):vec3(.267,.148,.096);
      color=mix(color,growth*(1.+nap*.43),part*.76);
    }
    float tuft=texture(napTex,(p.xz+p.y*vec2(.673,.758))*vec2(7.7,5.6),-.46).r-.5;
    color*=1.+tuft*.132;
    n=normalize(n+vec3(nap*.063+tuft*.061,nap*.119,nap*.046));
    // Cool sky and snow bounce describe muscle planes even across
    // the dark patches. Warmth is confined to the low direct light.
    color+=vec3(.049,.041,.04)*smoothstep(.15,.83,localN.y);
    color*=1.-.103*noise(p.zy*18.+p.xy*14.);
    shiny=.134;specPower=17.;fuzz=.116;
  }else if(surface==25){
    // The fourth atlas column stores filament coverage in green. The
    // gradient across and along the card dies out before any mesh edge.
    vec2 cell=fract(fibre.xy*vec2(4.,2.));
    vec2 hairSample=texture(locksTex,fibre.xy,-.88).rg;
    float fade=smoothstep(.04,.205,min(cell.x,1.-cell.x))*smoothstep(.013,.109,cell.y);
    float coverage=hairSample.g*fade*(1.-smoothstep(.572,.957,cell.y));
    coverage*=fibre.y>.5?.53:(horseId==3?.844:.95);
    if(coverage<.012)discard;
    // N is the unit growth tangent here. A cylindrical highlight bends
    // with the hairs, independent of which face of a twisted card is up.
    float l=dot(n,lightDir);
    float h=dot(n,normalize(view+lightDir));
    float scatter=sqrt(max(0.,1.-l*l));
    float sheen=exp(-38.*h*h);
    float stripe=texture(napTex,cell*vec2(.112,.044),-1.05).r-.5;
    vec3 tint=color*(.589+.759*hairSample.r+.83*stripe);
    vec3 ambient=mix(vec3(.595,.647,.761),vec3(.821,.836,.852),grey);
    float key=(1.-grey)*localSun;
    vec3 lit=tint*(ambient+key*vec3(.482,.418,.319)*scatter);
    lit+=key*vec3(.054,.041,.027)*sheen*(.64+.72*hairSample.r);
    outPixel=vec4(lit*ao,coverage);return;
  }else if(surface==22){
    vec2 uv=vec2(fibre.x+.009*sin(fibre.y*9.+fibre.x*18.),fibre.y);
    float strand=texture(napTex,uv*vec2(4.5,.51)).r-.5;
    color*=.99+.49*strand+.067*sin(uv.x*229.);
    n=normalize(n+vec3(.11,.12,.19)*strand);
    shiny=.084;specPower=16.;fuzz=.063;
  }else if(surface==24){
    color*=.81+texture(napTex,p.xy*3.).r*.46;
    shiny=.23;
  }else if(hair){
    float thread=texture(napTex,fibre.xy*vec2(2.5,2.1),-.53).r;
    color*=.455+lock.g*.605+.251*thread;
    // Warm highlights run along each group of fibres. Keep enormous
    // changes in strand density out of the flat-light variant.
    float strand=fract(fibre.x*4.);
    float streak=texture(napTex,vec2(strand*.78,fibre.y*.68)).r-.5;
    color*=1.+.218*streak;
    if(surface==10||surface==11){
      // Soft backlight at the poll. Directional light is shared by
      // neighbouring strands, even where individual cards cross.
      float key=(1.-grey)*localSun;
      float scatter=.43+.53*max(0.,dot(n,lightDir));
      float sheen=pow(max(0.,dot(n,normalize(view+lightDir))),16.);
      vec3 ambient=mix(vec3(.64,.682,.767),vec3(.832,.821,.809),grey);
      vec3 col=(color*(ambient+key*vec3(.446,.344,.202)*scatter)+.066*sheen*key)*ao;
      outPixel=vec4(col,alpha);return;
    }
    shiny=.053;specPower=22.;fuzz=.065;
    if(surface==15){shiny=.043;fuzz=.08;}
    if(surface==12){
      float wet=1.-smoothstep(.028,.155,p.y);
      float ice=smoothstep(.645,.792,thread*.47+lock.g*.39+.155*noise(p.zy*79.)+.184*wet);
      color=mix(color*(1.-wet*.28),vec3(.796,.827,.883),ice*wet);
      ao*=.84+.16*smoothstep(.018,.138,p.y);
    }
  }else if(surface==14){
    float fur=texture(napTex,fibre.xy*vec2(1.27,.64)).r-.5;
    color*=.973+fur*1.06;
    color+=vec3(.105,.077,.055)*smoothstep(.68,.995,fibre.y)+vec3(.139,.099,.063)*pow(1.-abs(nv),4.);
    shiny=.061;specPower=21.;fuzz=.144;
  }else if(surface==13||surface==3){
    color*=.74+.45*texture(napTex,vec2(p.x+p.z*.61,p.y*.25)*3.1).r;
    if(surface==13&&horseId!=1){
      if(fringe)alpha=smoothstep(.372,.791,p.y);
      color=mix(color,vec3(.811,.73,.583),smoothstep(1.09,1.445,p.y));
      color*=.56+.44*smoothstep(.22,.92,p.y);
    }
    shiny=.064;fuzz=.052;
  }else if(surface==4||surface==26||surface==27){
    // Compression folds fan away from an elbow or a bent knee and
    // flatten out again on the taut outer sleeve and trouser front.
    float x=abs(p.x),y=p.y,z=p.z;
    vec2 uv=vec2(p.x+z*.37,y+.015*sin(p.x*14.+z*4.));
    float seam=sin(uv.y*77.+.46*sin(uv.x*12.+y*21.)+p.x*6.);
    float fold=noise(uv*vec2(23.,87.))-.5;
    float arc=y+.039*sin(x*11.+z*3.)+.17*z+.021*sin(14.*p.x+y*11.);
    float pressure=(1.-smoothstep(.043,.142,abs(y-1.664)))*smoothstep(.072,.186,x+abs(z));
    if(surface==26){
      pressure=1.-smoothstep(.054,.164,length(vec2(y-1.795,z+.046)));
      arc=y+.51*z+.019*sin(32.*z+5.*p.x)+.041*sin(13.*x-7.*y);
    }else if(surface==27){
      float knee=1.-smoothstep(.014,.092,abs(y-1.329));
      float hip=1.-smoothstep(.031,.114,abs(y-1.51));
      pressure=max(knee,hip)*smoothstep(.127,.252,x);
      arc=y+.021*sin(24.*x+11.*z)+.26*z+.021*sin(16.*y+15.*z);
    }
    float ripple=arc*118.+.81*sin(23.*z+33.*y)+.29*fold;
    float crease=sin(ripple);
    float band=1.-smoothstep(.48,1.,fwidth(ripple)*.43);
    pressure*=band*(.62+.27*sin(32.*x+24.*z+9.*y));
    color*=.932+.026*seam-.071*smoothstep(.86,1.,seam)+.147*texture(napTex,uv*3.).r;
    color*=.976+fold*.163+pressure*(.112*crease-.312*smoothstep(.13,.96,-crease));
    n=normalize(n+vec3(fold*.085,seam*.117+fold*.21,fold*.046)
      +vec3(.132*sign(p.x),.46,.163)*cos(ripple)*pressure);
    shiny=.051;specPower=25.;fuzz=.024;
  }else if(surface==5){
    vec2 st=p.zy*80.;
    float quilt=max(cos(st.x+st.y),cos(st.x-st.y));
    color*=1.-.235*smoothstep(.78,.998,quilt);
    shiny=.026;fuzz=.035;
  }else if(surface==6){
    shiny=.74;specPower=94.;color*=.7+.33*abs(n.y);fuzz=.12;
  }else if(surface==17){
    shiny=.63;specPower=112.;color+=vec3(.083,.12,.19)*smoothstep(.18,.95,n.y);
  }else if(surface==19){
    shiny=.28;specPower=73.;fuzz=.068;
  }else if(surface==18){
    float striation=texture(napTex,p.xz*1.7+.3*p.y).r;
    color*=.81+.191*striation+.033*sin(p.y*245.+striation*4.);
    float crust=1.-smoothstep(.012,.051,p.y+.043*(striation-.5));
    color=mix(color,vec3(.69,.75,.83),crust);
    shiny=.116;
  }else if(surface==0){
    // Oiled leather, finer and glossier than jacket cloth.
    color*=.88+.23*texture(napTex,p.xy*3.1+p.z).r;
    shiny=.147;specPower=56.;fuzz=.025;
  }
#else
  if(visibility<.004)discard;
  alpha=visibility;
  if(surface==9){
    // Use the same light response as the supporting snow. The dark skirt
    // of each clod sits within the packed bed and softens its contact.
    vec3 grain=texture(windTex,worldPos.xz*1.173).rgb;
    n=normalize(n+vec3(grain.r-.5,.067,grain.g-.5));
    float soft=shadowAt(worldPos)*localSun;
    float facing=dot(n,lightDir);
    float sun=soft*(.47+.53*smoothstep(-.36,.26,facing));
    float slope=.832+.173*n.y;
    vec3 shade=vec3(.317,.458,.696)*slope;
    vec3 lit=vec3(.949,.964,.989)*(.771+.221*sqrt(clamp(facing*1.84,0.,1.)));
    vec3 tuft=mix(mix(shade,lit,sun),vec3(.786,.818,.859)*slope,grey);
    outPixel=vec4(fog(tuft*color+vec3((grain.b-.5)*.49),d),1.);
    return;
  }
  if(nv<-.15)n=-n;
  if(surface==7){
    float h=(worldPos.y-.1)*5.7;
    float boards=fract(h);
    float lines=1.-smoothstep(.41,.94,fwidth(h));
    float timber=dot(worldPos.xz,vec2(-n.z,n.x));
    float saw=noise(vec2(timber*1.14,floor(h)))-.5;
    float grain=texture(windTex,vec2(timber*.023,worldPos.y*.397)).b-.5;
    color*=.933+saw*.23+grain*.36+lines*(.084*boards-.239*smoothstep(.834,.981,boards));
    shiny=.025;
  }else if(surface==20){
    float h=worldPos.y*3.556;
    float along=dot(worldPos.xz,vec2(-n.z,n.x));
    float x=along*1.6+hash(vec2(floor(h),.32))*2.;
    float stone=hash(floor(vec2(x,h)));
    float cut=max(smoothstep(.911,.987,fract(x)),smoothstep(.834,.994,fract(h)));
    float detail=1.-smoothstep(.13,.96,fwidth(h));
    color*=.837+.35*stone+.34*(texture(windTex,worldPos.xz*.18).b-.5)-.31*cut*detail;
    shiny=.012;
  }else if(surface==21){
    vec3 reflection=reflect(-view,n);
    color+=vec3(.043,.071,.091)*smoothstep(-.11,.417,reflection.y);
    color+=vec3(.068,.073,.077)*pow(1.-abs(nv),2.);
    shiny=.275;specPower=66.;
  }else if(surface==6){
    shiny=.57;specPower=93.;
  }
  if(surface==8){
    vec2 p=worldPos.xz;
    vec3 swell=texture(windTex,p*vec2(.036,.073)).rgb;
    float chop=texture(windTex,p*vec2(.068,.31)).b-.5;
    float eddy=texture(windTex,p*.014).b-.5;
    float edge=base.r+eddy*.239+(swell.b-.5)*.198+chop*.13;
    vec3 ref=reflect(-view,normalize(vec3((swell.r-.5)*.19,1.,(swell.g-.5)*.19)));
    float sky=smoothstep(.15,.31,ref.y+.038*sin(12.*ref.z));
    float shallow=smoothstep(.43,1.,edge);
    vec3 water=mix(vec3(.123,.281,.323),vec3(.236,.402,.431),shallow);
    vec3 reflection=mix(vec3(.083,.175,.257),vec3(.536,.697,.826),sky);
    water=mix(water,reflection,.613)+.088*chop+.083*eddy;
    float frost=smoothstep(.838,.931,edge)+.24*smoothstep(.135,.249,eddy-.27*chop);
    vec3 crust=mix(vec3(.374,.531,.644),vec3(.829,.887,.92),smoothstep(.793,1.08,edge));
    vec3 col=mix(water,crust+(swell.b-.5)*.27,clamp(frost,0.,1.));
    col=mix(col,col*.76+vec3(.148,.166,.171),grey);
    outPixel=vec4(fog(col,d),1.);
    return;
  }
  if(surface==23){
    float grain=texture(windTex,worldPos.xz*.34).b-.5;
    color+=grain*.153;
    shiny=.069;fuzz=.03;
  }

#endif
  float sky=clamp(n.y*.5+.5,0.,1.);
  vec3 shade=vec3(.359,.434,.572)+sky*vec3(.318,.355,.381);
  float sun=shadowAt(worldPos+n*.035)*localSun;
  float diffuse=max(0.,(dot(n,lightDir)+.092)/1.092);
  vec3 hemi=mix(shade,vec3(.438,.482,.552)+sky*vec3(.512,.49,.462),grey);
  vec3 direct=vec3(.611,.491,.341)*sun*sqrt(diffuse)*(1.-grey);
  float spot=pow(max(0.,dot(n,normalize(view+lightDir))),specPower);
  float rim=pow(1.-clamp(abs(nv),0.,1.),3.);
  vec3 spec=vec3(shiny*(spot*sun*(1.-grey)+.33*rim*sky));
  spec+=fuzz*rim*(.37*sky+sun*(1.-grey)*vec3(1.,.871,.689));
  vec3 col=(color*(hemi+direct)+spec)*ao;
#ifndef RIG
  // Preserve the shade on the pitched faces even in full sun.
  if(surface==23)col=min(col,vec3(.967,.979,.997));
#endif
  outPixel=vec4(fog(col,d),alpha);
}`;

const pineV=`
layout(location=0) in vec3 point;
layout(location=1) in vec3 card;
layout(location=2) in vec4 tree;
layout(location=3) in vec3 variant;
out vec3 worldPos;
out vec2 tc;
out vec4 light;
flat out int kind;
void main(){
  kind=int(card.z);
  float a=variant.x;
  vec3 pos=point;
  vec2 across=vec2(cos(a),sin(a));
  float f=variant.y;
  if(kind==0){
    vec2 side=shadowPass?lightRight.xz:normalize(vec2(tree.z-eye.z,eye.x-tree.x));
    pos.xz=side*pos.x;
  }else{
    pos.xz=mat2(across,vec2(-across.y,across.x))*pos.xz;
  }
  float width=.817+.46*fract(f*11.74)+(tree.w<6.?.216:0.);
  if(kind==1||kind==2){
    float angle=atan(point.z,point.x+.00001);
    pos.y+=.059*(1.-smoothstep(.0,.76,point.y))*sin(3.*angle+variant.x)*(.18+.82*f)*smoothstep(.0,.048,length(point.xz));
  }
  pos.xz*=width;
  float angular=dot(normalize(pos.xz+vec2(.0001)),lightDir.xz);
  // Bend away from the stem gradually. Both levels share the same tip.
  pos.xz+=across*(.009+.079*f*f)*pos.y*pos.y;
  worldPos=tree.xyz+pos*tree.w;
  gl_Position=project(worldPos);
  if(kind==0||kind==4)tc=(vec2(floor(fract(a*1.387)*4.)*256.+2.,2.)+card.xy*vec2(252.,636.))/1024.;
  else tc=(vec2(kind==2?517.:5.,644.)+card.xy*vec2(501.,375.))/1024.;
  light=vec4(variant.z,fract(f*8.46),angular,pos.y);
}`;
const pineF=`
in vec2 tc;
in vec4 light;
flat in int kind;
uniform sampler2D needles;
void main(){
  vec2 brush=texture(needles,tc,-.45).rg;
  float crown=kind==0?.23:.39;
  if(kind!=3&&brush.r<crown)discard;
  if(shadowPass){outPixel=vec4(1.);return;}
  float d=distance(eye,worldPos);
  float key=light.x*shadowAt(worldPos)*(.65+.35*light.z)*(1.-grey);
  float up=smoothstep(.04,.9,light.w);
  float tone=brush.g/max(.71,brush.r);
  float snow=smoothstep(.593,.823,tone)*(.28+.75*light.y)*(.74+.31*up);
  float value=clamp(tone*1.83,.08,1.);
  vec3 pine=mix(vec3(.022,.035,.043),vec3(.207,.287,.231),value)*(.52+.38*up+.15*light.y+.14*grey);
  pine+=key*vec3(.274,.189,.088)*value*(.49+.73*up);
  vec3 ice=vec3(.45,.568,.719)+key*vec3(.527,.387,.262)+grey*.146;
  vec3 col=mix(pine,ice,snow);
  if(kind==3){
    float bark=noise(worldPos.xz*19.+worldPos.y*.29);
    float mottling=noise(worldPos.xz*31.+worldPos.y*5.2);
    col=(vec3(.087,.071,.068)+vec3(.154,.161,.161)*bark+.069*mottling)*(.63+key*1.14);
    col*=.67+.33*smoothstep(.01,.132,light.w);
  }
  outPixel=vec4(fog(col,d),1.);
}`;

function program(gl,vertex,frag,defines=''){
  const p=gl.createProgram();
  for(const [type,body] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,frag]]){
    const sh=gl.createShader(type);
    const src=version+defines+matrices+(type===gl.FRAGMENT_SHADER&&frag!==skyF?fragment:'')+body;
    gl.shaderSource(sh,src);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(p,sh);gl.deleteShader(sh);
  }
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
  const uni={};
  for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
    const u=gl.getActiveUniform(p,i);uni[u.name.replace('[0]','')]=[u.type,gl.getUniformLocation(p,u.name)];
  }
  return (data={})=>{
    gl.useProgram(p);
    for(const k in data){
      if(!uni[k])continue;
      const [type,loc]=uni[k],v=data[k];
      switch(type){
        case gl.FLOAT_MAT4:gl.uniformMatrix4fv(loc,false,v);break;
        case gl.FLOAT_VEC4:gl.uniform4fv(loc,v);break;
        case gl.FLOAT_VEC3:gl.uniform3fv(loc,v);break;
        case gl.FLOAT_VEC2:gl.uniform2fv(loc,v);break;
        case gl.FLOAT:gl.uniform1f(loc,v);break;
        default:gl.uniform1i(loc,v);
      }
    }
  };
}


// Patches share one vertex pool and a compact 16-bit index stream. A coarse
// neighbour constrains the fine edge to its own samples. This avoids both
// the dark vertical skirts and the cracks at a change in resolution.
function mountains(gl,field) {
  const N=16,width=N+1,unit=.5,patches=new Map(),vertices=width*width;
  const capacity=224,edges=new Map(),slots=Array(capacity).fill(null);
  const elements=new Uint16Array(capacity*N*N*6);
  const batch=new BufferMesh(gl,[3,3,4],new Float32Array(capacity*vertices*10),elements);
  const key=(x,z,size)=>size*1000000000+x*50000+z;
  const hh=new Float32Array((width+2)**2);
  let frame=0,scenePath=null,previous='',count=0;
  function build(x,z,size,path){
    const k=width+2,raw=new Float32Array(vertices*10),cell=size/N;
    for(let j=-1;j<=N+1;j++){
      const Z=z+j*cell;
      for(let i=-1;i<=N+1;i++){
        const X=x+i*cell,m=(i+j*width)*10;
        // Shared vertices must have identical heights and route data
        // even at the last mesh level that still resolves the path.
        let [h,arc,off,dist,bend=0]=path.bed(X,Z);
        const well=field.well(X,Z,path);
        h+=well*(.23-.61*well*well);
        hh[(j+1)*k+i+1]=h;
        if(i<0||j<0||i>N||j>N)continue;
        raw[m+4]=dist<3.52&&bend>0?-bend:well;raw[m]=X;raw[m+1]=h;raw[m+2]=Z;raw[m+6]=arc;raw[m+7]=off;raw[m+8]=dist;
        raw[m+9]=field.height(X,Z,true);
      }
    }
    for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
      const a=(j+1)*k+i+1,m=(i+j*width)*10;
      if(cell>unit&&(i===0||i===N||j===0||j===N)){
        // The index stitch shares positions. Give these vertices the
        // same half-metre slope on either side of every patch seam too.
        const X=raw[m]*2,Z=raw[m+2]*2;
        raw[m+3]=Math.fround(path.point(X-1,Z))-Math.fround(path.point(X+1,Z));
        raw[m+5]=Math.fround(path.point(X,Z-1))-Math.fround(path.point(X,Z+1));
      }else{
        raw[m+3]=(hh[a-1]-hh[a+1])/(2*cell);
        raw[m+5]=(hh[a-k]-hh[a+k])/(2*cell);
      }
    }
    return {raw,x,z,size,slot:-1};
  }
  function stitch(tile){
    const {x,z,size}=tile;
    function step(u,v){
      for(let f=2;f<=4;f*=2){
        const s=size*f;
        const m=patches.get(key(floor((x+u)/s)*s,floor((z+v)/s)*s,s));
        if(m&&m.frame===frame)return f;
      }
      return 1;
    }
    const l=step(-1,1),r=step(size+1,1),t=step(1,-1),b=step(1,size+1);
    const kind=l*1000+r*100+t*10+b;
    if(edges.has(kind))return edges.get(kind);
    const idx=[];
    function point(i,j){
      const di=j===0?t:j===N?b:1,dj=i===0?l:i===N?r:1;
      return (i-i%di)+(j-j%dj)*width;
    }
    function triangle(a,b,c){if(a!==b&&b!==c&&c!==a)idx.push(a,b,c);}
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);
      triangle(a,b,c);triangle(a,c,d);
    }
    edges.set(kind,idx);
    return idx;
  }
  function submit(list,start,end){
    gl.bindVertexArray(batch.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,batch.buffers[0]);
    count=0;
    let next=0;
    for(let i=start;i<end;i++)list[i].protected=frame;
    for(let i=start;i<end;i++){
      const tile=list[i];
      if(tile.slot<0){
        while(slots[next]&&slots[next].protected===frame)next++;
        if(slots[next])slots[next].slot=-1;
        slots[next]=tile;tile.slot=next++;
        gl.bufferSubData(gl.ARRAY_BUFFER,tile.slot*tile.raw.byteLength,tile.raw);
      }
      const base=tile.slot*vertices,ix=stitch(tile);
      for(let j=0;j<ix.length;j++)elements[count++]=base+ix[j];
    }
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER,0,elements,0,count);
    batch.draw(count);
    for(let i=start;i<end;i++)list[i].protected=0;
  }
  return function draw(path,view){
    if(scenePath!==path){
      patches.clear();slots.fill(null);scenePath=path;previous='';
    }
    frame++;
    const [ex,ey,ez]=view.eye;
    const visible=[],g=field.lo;
    let signature='';
    function descend(x,z,size){
      if(x>g.right||z>g.bottom||x+size<g.left||z+size<g.top)return;
      const half=size/2,dx=x+half-ex,dz=z+half-ez;
      const dist=sqrt(dx*dx+dz*dz);
      if(dist>13500||!view.visible(dx,dz,.72*size))return;
      // Spend more samples at the skyline than on hidden valley floors.
      let refinement=size>85?(view.low?.95:1.13):(view.low?1.23:1.55);
      if(size>=512&&!view.low&&dist<size*2.63){
        const high=max(field.height(x,z),field.height(x+size,z),
          field.height(x,z+size),field.height(x+size,z+size),field.height(x+half,z+half));
        if(high>ey-70)refinement=high>ey+dist*.055?2.36:1.75;
      }
      if(size>N*unit && max(abs(dx),abs(dz))<size*refinement){
        descend(x,z,half);descend(x+half,z,half);
        descend(x,z+half,half);descend(x+half,z+half,half);
      }else{
        const id=key(x,z,size);
        let tile=patches.get(id);
        if(!tile){tile=build(x,z,size,path);patches.set(id,tile);}
        tile.frame=frame;tile.dist=dist;visible.push(tile);
        signature+=id+',';
      }
    }
    for(let x=-10240;x<8192;x+=2048)for(let z=-4096;z<8192;z+=2048)descend(x,z,2048);
    if(signature===previous&&!view.exact)batch.draw(count);
    else{
      visible.sort((a,b)=>a.dist-b.dist);
      for(let i=0;i<visible.length;i+=capacity)submit(visible,i,min(visible.length,i+capacity));
      previous=visible.length<=capacity?signature:'';
      if(patches.size>280)for(const [id,m] of patches)if(m.frame<frame-1){
        if(m.slot>=0)slots[m.slot]=null;
        patches.delete(id);
      }
    }
    return visible.length;
  };
}

// Distant conifers use a single alpha-tested crown. Nearby boughs occupy
// real radial tiers and cast their own silhouettes onto the snow.
function forest(gl,world,t){
  const grid=72,forestCells=new Map(),rnd=seed(9725),nursery=seed(4538);
  const [x0,z0,w,h]=t.bounds;
  const stride=8.5,roots=new Map();
  function addTree(x,z,alt,height,yaw,gene){
    const key=floor(x/grid)*1024+floor(z/grid);
    if(!forestCells.has(key))forestCells.set(key,[]);
    const a=[x,alt-.48,z,height,yaw,gene,world.height(x,z,true)];
    forestCells.get(key).push(a);
    // Insert the footprint once. A near terrain vertex only needs one lookup.
    const r=.69+.066*height;
    a.rr=r*r;
    for(let i=floor((x-r)/8);i<=floor((x+r)/8);i++)for(let j=floor((z-r)/8);j<=floor((z+r)/8);j++){
      const id=i*2048+j;
      if(!roots.has(id))roots.set(id,[]);
      roots.get(id).push(a);
    }
  }
  for(let j=z0;j<z0+h;j+=stride){
    for(let i=x0;i<x0+w;i+=stride){
      const x=i+stride*rnd(),z=j+stride*rnd();
      if(world.cover(x,z)<200)continue;
      const alt=world.height(x,z);
      if(alt>2040||abs(x-900)>3250||z>1320)continue;
      const scale=(.57+rnd()*.44)*(.88+.17*sin(x*.047)*cos(z*.057));
      addTree(x,z,alt,scale*(rnd()<.17?11:25),rnd()*TAU,rnd());
      if(nursery()<.73&&min(world.cover(x+11,z),world.cover(x-11,z),world.cover(x,z-11),world.cover(x,z+11))<128){
        for(let k=0;k<3;k++){
          const a=nursery()*TAU,r=2.7+nursery()*4.1,u=x+cos(a)*r,v=z+sin(a)*r;
          if(world.cover(u,v)>200)addTree(u,v,world.height(u,v),1.3+3.9*nursery(),nursery()*TAU,nursery());
        }
      }
    }
  }
  function plant(a,path){
    if(a.path!==path){
      a.path=path;
      const [h,,,dist]=path.bed(a[0],a[2]);
      a.planted=dist<(a[3]<6?2.75:4.48)?null:[a[0],h-(a[3]<6?.34:.53),...a.slice(2)];
    }
    return a.planted;
  }
  world.well=(x,z,path)=>{
    const bin=roots.get(floor(x/8)*2048+floor(z/8));
    let amount=0;
    if(bin)for(const a of bin){
      const u=x-a[0],v=z-a[2],q=(u*u+v*v)/a.rr;
      if(q<1&&plant(a,path))amount=max(amount,1-q);
    }
    return amount;
  };
  world.underTrees=([x,,z],path,start,end,visit)=>{
    for(let i=floor((x-18)/grid);i<=floor((x+18)/grid);i++)for(let j=floor((z-18)/grid);j<=floor((z+18)/grid);j++){
      const cell=forestCells.get(i*1024+j);
      if(!cell)continue;
      for(const a of cell){
        if(abs(a[0]-x)>17||abs(a[2]-z)>17||a[3]<5)continue;
        const [,s,,off]=path.bed(a[0],a[2]);
        if(s>=start&&s<end&&off<11.5&&plant(a,path))visit(a);
      }
    }
  };
  const close=[],flat=[];
  function generate(mesh,verts){
    for(const n of [0,1,2,2,3,0])mesh.push(...verts[n]);
  }
  const v=(x,y,z,u,q)=>[x,y,z,u,q,0];
  generate(flat,[v(-.211,0,0,0,1),v(.211,0,0,1,1),v(.211,1,0,1,0),v(-.211,1,0,0,0)]);
  const random=seed(113);
  // Bent radial boughs, each with a side profile and a splayed upper spray.
  for(let i=0;i<12;i++){
    const f=i/12,n=i%3===0?6:5;
    for(let j=0;j<n;j++){
      const a=j*TAU/n+i*2.39+random()*.65;
      const y=.212+.763*f+.046*random();
      const size=(.192-.174*f)*(.62+.52*random());
      const drop=(.19+random()*.31-.27*f)*size;
      const width=(.56+random()*.27)*size;
      const point=(s,v,kind)=>{
        const offset=(v-.45)*width;
        const u=s*size,lateral=kind===2?offset:.056*offset;
        const h=y-drop*s-size*.136*sin(PI*s)-(kind===1?offset:abs(offset)*.23);
        return [cos(a)*u-sin(a)*lateral,h,sin(a)*u+cos(a)*lateral,s,v,kind];
      };
      for(const kind of [1,2])for(const s of [0,.5]){
        generate(close,[point(s,0,kind),point(s,1,kind),point(s+.5,1,kind),point(s+.5,0,kind)]);
      }
    }
  }
  for(let i=0;i<7;i++){
    const p=(j,y)=>[cos(TAU*j/7)*(.011-.01*y),y,sin(TAU*j/7)*(.011-.01*y),0,0,3];
    generate(close,[p(i,0),p(i+1,0),p(i+1,.97),p(i,.97)]);
  }
  // Bare, broken lower branches. They disappear with the close tree.
  for(let i=0;i<9;i++){
    const a=2.39*i+.82*random(),h=.082+.145*random(),l=.02+.071*random();
    const p=(u,v)=>[cos(a)*l*u,h+u*(.012-.22*l)+v*.00243*(1-u*.86),sin(a)*l*u,0,0,3];
    generate(close,[p(0,-1),p(0,1),p(1,1),p(1,-1)]);
  }
  // Two narrow, intersecting sprays fill the centre up to the leader.
  for(const a of [0,PI/2])for(let i=0;i<flat.length;i+=6){
    close.push(flat[i]*cos(a)*.64,flat[i+1],flat[i]*sin(a)*.64,flat[i+3],flat[i+4],4);
  }
  function instances(mesh,size){
    const m=new BufferMesh(gl,[3,3],mesh);
    const buf=new Float32Array(size*7), gpu=m.add([4,3],buf,2,true);
    let count=0;
    return {
      clear(){count=0;},
      push(v){if(count<size)buf.set(v,7*count++);},
      get count(){return count;},
      draw(){
        if(!count)return;
        gl.bindVertexArray(m.vao);gl.bindBuffer(gl.ARRAY_BUFFER,gpu);
        gl.bufferSubData(gl.ARRAY_BUFFER,0,buf,0,7*count);
        gl.drawArraysInstanced(gl.TRIANGLES,0,m.count,count);
      }
    };
  }
  const near=instances(close,150),far=instances(flat,9000);
  // A tiny panoramic height buffer, refreshed every few metres. Compare
  // *tops*, not bases, against nearer ground and the opaque lower crown
  // of nearby trees. This removes thousands of hidden transparent cards.
  const sectors=512,step=16,limit=1070,mask=sectors-1;
  const rings=Array.from({length:ceil(limit/step)},()=>[]);
  const vx=Float32Array.from({length:sectors},(_,i)=>sin(i*TAU/sectors));
  const vz=Float32Array.from({length:sectors},(_,i)=>cos(i*TAU/sectors));
  let origin=null,candidates=[],casters=[];
  function prepare(ex,ey,ez){
    origin=[ex,ey,ez];
    candidates=[];casters=[];
    for(const ring of rings)ring.length=0;
    for(let k=floor((ex-limit)/grid);k<=floor((ex+limit)/grid);k++){
      for(let j=floor((ez-limit)/grid);j<=floor((ez+limit)/grid);j++){
        const tile=forestCells.get(k*1024+j);if(!tile)continue;
        for(const a of tile){
          const u=a[0]-ex,v=a[2]-ez,dd=u*u+v*v;
          if(dd>limit*limit)continue;
          if(dd<96*96)casters.push(a);
          if(dd>300*300&&a[3]<16.8)continue;
          rings[floor(sqrt(dd)/step)].push(a);
        }
      }
    }
    const horizon=new Float32Array(sectors).fill(-2);
    for(let i=0;i<rings.length;i++){
      const radius=i*step-6;
      if(radius>=25){
        for(let j=0;j<sectors;j++){
          const h=world.height(ex+vx[j]*radius,ez+vz[j]*radius);
          horizon[j]=max(horizon[j],(h-ey-3)/radius);
        }
      }
      for(const tree of rings[i]){
        const u=tree[0]-ex,v=tree[2]-ez,d=sqrt(u*u+v*v);
        const j=Math.round(Math.atan2(u,v)*sectors/TAU)&mask;
        const top=(tree[1]+tree[3]-ey+1.6)/d;
        if(d>78 && top<min(horizon[j],horizon[(j-1)&mask],horizon[(j+1)&mask]))continue;
        candidates.push(tree);
        if(d>44){
          const height=(tree[1]+tree[3]*.63-ey)/d;
          const half=floor(.135*tree[3]/d*sectors/TAU);
          for(let k=-half;k<=half;k++){
            const l=(j+k)&mask;
            horizon[l]=max(height,horizon[l]);
          }
        }
      }
    }
  }
  return function trees(path,view,shadow){
    const [ex,ey,ez]=view.eye;
    // Quantized origins make occlusion independent of the direction
    // of arrival. A seek and uninterrupted playback see the same trees.
    const x=4*Math.round(ex/4),z=4*Math.round(ez/4),y=2*Math.round(ey/2);
    if(!origin||origin[0]!==x||origin[2]!==z||origin[1]!==y)prepare(x,y,z);
    near.clear();far.clear();
    for(const a of shadow?casters:candidates){
      const u=a[0]-ex,v=a[2]-ez,dd=u*u+v*v;
      if(!shadow&&(dd>view.preset.range**2||!view.visible(u,v,8)))continue;
      if(dd<108*108){
        const tree=plant(a,path);if(!tree)continue;
        const limit=view.preset.boughs*(shadow?.59:1)*(a[3]<6?.52:1);
        if(dd<limit*limit)near.push(tree);
        else far.push(tree);
      }else far.push(a);
    }
    near.draw();far.draw();
    return [near.count,far.count];
  };
}
// Fixed in world space. Small kicked-up blocks settle into the actual
// triangles of the close (half-metre) grid, including its buried tree wells.
// Only rebuild the one newly exposed eight-metre strip at a cell crossing.
function snowDebris(gl,world){
  const sections=new Map(),length=8,assets=5;
  let previousPath=null;
  function make(path,id){
    const rnd=seed(71185+Math.imul(id,4439)),b=new Sculpt();
    const start=id*length,end=min(start+length,path.L);
    const surface=path.surface;
    const bank=[.974,.981,.988],snow=[.989,1,1];
    function lump(x,z,w,h,grit=false){
      const base=surface(x,z);
      const sides=w>.096?8:5,angle=rnd()*TAU;
      const c=grit?rnd()<.63?'675541':'8c806c':snow;
      const y=base+h*(.55+.45*rnd());
      const k=b.vertex([x+w*.21,y,z-w*.17],Y,c,grit?0:9);
      for(let j=0;j<sides;j++){
        const a=angle+TAU*j/sides,x0=cos(a),z0=sin(a);
        const s=w*(.71+.53*rnd());
        const u=x+x0*s,v=z+z0*s*.77;
        const n=norm([x0,1.08+.76*rnd(),z0]);
        const floor=surface(u,v)-.005;
        b.vertex([u,floor+(.09+.26*rnd())*h,v],n,grit?'483e39':bank,grit?0:9);
        b.vertex([u+x0*w*.53,floor-w*.117,v+z0*w*.42],Y,grit?'39302d':bank,grit?0:9);
        const a1=k+1+j*2,a2=k+1+((j+1)%sides)*2;
        b.tri(k,a1,a2);b.quad(a1,a1+1,a2+1,a2);
      }
    }
    // A fallen spray of spruce has a bent woody core with splayed ends.
    function spray(x,z){
      const a=TAU*rnd(),c=cos(a),s=sin(a),L=.23+.62*rnd();
      const p=(u,v,h=0)=>{
        const X=x+L*(c*u-s*v),Z=z+L*(s*u+c*v);
        return [X,surface(X,Z)+.029+.042*sin(PI*u)+h,Z];
      };
      b.tube([p(0,0,-.059),p(.41,.049),p(.8,.011),p(1,0)],[.016,.014,.009,.002],'584136',4);
      for(let k=0;k<8;k++){
        const t=.202+k*.08,sgn=k%2?-1:1;
        const from=p(t,.037),tip=p(t+.205,(.14+.088*rnd())*sgn,.027);
        b.tube([from,tip],[.007,.002],'534732',3);
        for(let i=0;i<5;i++){
          const mid=add(from,mul(sub(tip,from),i*.175));
          const end=add(mid,[(rnd()-.55)*.165,.033+rnd()*.047,(rnd()-.55)*.166]);
          b.face(mid,add(mid,[.022,.0,.028]),end,null,i%2?'273d32':'46533c');
        }
      }
    }
    for(let i=0;i<61;i++){
      const d=lerp(start,end,rnd()),t=path.frame(d),side=rnd()<.5?-1:1;
      const verge=1.69+.135*sin(d*.051)+.086*sin(d*.164);
      const spread=i<33?verge-.14+.54*rnd():rnd()*verge;
      const [x,,z]=add(t.p,mul(t.side,side*spread));
      const size=i<33?.028+.089*rnd()**2:.013+.053*rnd()**2;
      if(path.bed(x,z)[3]<.37&&size>.049)continue;
      lump(x,z,size,size*(.22+.256*rnd()),i>=33&&rnd()<.23);
      if(i<14){
        const w=size*(.35+.46*rnd());
        lump(x+size,z+.41*size,w,w*.54);
      }
    }
    const centre=path.at((start+end)*.5);
    world.underTrees(centre,path,start,end,a=>{
      const x=a[0],z=a[2];
      for(let i=0;i<8;i++){
        const d=rnd()*TAU,r=(.53+.67*rnd())*sqrt(a.rr),size=.072+.235*rnd();
        lump(x+r*cos(d),z+r*sin(d),size,size*(.41+.36*rnd()));
      }
      const d=TAU*rnd();
      spray(x+1.32*cos(d),z+1.32*sin(d));
    });
    return b.mesh(gl);
  }
  return function draw(path,d,low){
    const centre=floor(d/length),radius=(assets-1)/2;
    for(const [id,m] of sections)if(previousPath!==path||abs(id-centre)>radius){m.dispose();sections.delete(id);}
    previousPath=path;
    let count=0;
    for(let i=centre-radius;i<=centre+radius;i++){
      if(i<0||i*length>=path.L||low&&abs(i-centre)>1)continue;
      if(!sections.has(i))sections.set(i,make(path,i));
      const m=sections.get(i);m.draw();count+=m.count/3;
    }
    return count;
  };
}

// OSM outlines give locations, orientation and width. Roofs, shutters,
// cabins, pylons and the appearance of the reservoir are illustrative.
// Curves between unequal-height attachment points. The shape parameter
// controls tension. When terrain leaves too little room, re-tension the
// *whole span*, preserving both endpoints and a continuous second derivative.
function catenary(a,b,lift,ground){
  const [dx,dy,dz]=sub(b,a),L=hypot(dx,dz);
  const slices=clamp(ceil(L/7),12,64);
  let radius=L/(lift?.15:.213),points;
  for(let trial=0;trial<8;trial++){
    const low=L*.5-radius*Math.asinh(dy/(2*radius*Math.sinh(L*.5/radius)));
    const bias=Math.cosh(low/radius);
    points=[];
    let clearance=Infinity;
    for(let i=0;i<=slices;i++){
      const u=i/slices,x=a[0]+u*dx,z=a[2]+u*dz;
      const y=a[1]+radius*(Math.cosh((u*L-low)/radius)-bias);
      points.push([x,y,z]);
      clearance=min(clearance,y-ground(x,z));
    }
    if(clearance>(lift?3.9:7.5))break;
    radius*=1.8;
  }
  return points;
}
// Project the centreline and expand normal to its tangent in pixels. Coverage
// is analytic below a pixel, avoiding broken lines on a non-MSAA canvas.
const cableV=`
layout(location=0) in vec3 point;
layout(location=1) in vec3 tangent;
layout(location=2) in vec2 sideRadius;
uniform vec2 viewport;
out vec3 worldPos;
out vec2 widthPixels;
void main(){
  worldPos=point;
  vec4 a=project(point),b=project(point+tangent);
  vec2 slope=(b.xy*a.w-a.xy*b.w)*viewport;
  vec2 axis=normalize(vec2(-slope.y,slope.x)+vec2(.00001));
  float radius=sideRadius.y*.5*lens.y*viewport.y/max(.15,a.w);
  float side=sideRadius.x*(radius+1.12);
  gl_Position=a;
  gl_Position.xy+=axis*(side*2./viewport)*a.w;
  widthPixels=vec2(side,radius)*a.w;
}`;
const cableF=`
in vec2 widthPixels;
void main(){
  vec2 px=widthPixels*gl_FragCoord.w;
  float d=distance(eye,worldPos);
  float screen=max(.35,px.y);
  float alpha=(1.-smoothstep(screen-.63,screen+.63,abs(px.x)))*min(1.,.276+px.y*1.22);
  alpha*=1.-smoothstep(205.,565.,d);
  if(alpha<.008)discard;
  float glint=pow(max(0.,dot(normalize(worldPos-eye),lightDir)),4.)*(1.-grey);
  vec3 steel=mix(vec3(.191,.227,.259),vec3(.686,.744,.78),glint);
  outPixel=vec4(fog(steel,d),alpha);
}`;

function structures(gl,world,t){
  const items=[],blocks=new Map(),W=104;
  const metal='59616b',post='4c5156';
  for(const entry of t.buildings){
    const [x,z]=entry;
    const i=floor(x/W),j=floor(z/W),key=i*1000+j;
    if(!blocks.has(key))blocks.set(key,{x:(i+.5)*W,z:(j+.5)*W,items:[]});
    blocks.get(key).items.push(entry);
  }
  function chalet(b,x,z,w,d,theta,h){
    const y=world.height(x,z),C=cos(theta),S=sin(theta);
    function p(u,v,q){return [x+u*C-q*S,y+v,z+u*S+q*C];}
    const rnd=seed(91+floor(x*832.19+z*9531.15));
    const wood=['885536','6a402b','7c5240','645041','86573b'][floor(rnd()*5)];
    const frame=['513325','452e23','3e2d24','473128'][floor(4*rnd())];
    const shutters=['3e4c40','6a3726','81513e','4d372c'][floor(4*rnd())];
    const big=w>5.1&&d>3;
    // A broadside snow load is visible for much further than the
    // timber below it. Use the same fade for the walls, gables and cap,
    // scaled by the footprint, independent of the 104 m draw blocks.
    b.joint=clamp(47*sqrt(w*d),178,445);
    const base=big&&h>4?1.54:.33;
    const a=w/2+.63,c=d/2+.81,rise=min(4.6,c*.604);
    let floorY=-1.85;
    for(const k of [-1,1])for(const s of [-1,1]){
      const foot=p(w/2*k,0,d/2*s);
      floorY=min(floorY,world.height(foot[0],foot[2])-y-.73);
    }
    // Long and gable faces, kept open underneath the terrain. Use the
    // same seeded facade at every distance, independent of visit order.
    function face(k,end){
      const breadth=end?w:d;
      return (u,v,offset=0)=>end?p(k*(breadth*.5+offset),v,u):p(u,v,k*(breadth*.5+offset));
    }
    for(const k of [-1,1]){
      const roof=(height,col,m)=>b.face(p(k*a,h+height+rise,0),p(-k*a,h+height+rise,0),
         p(-k*a,h+height-.28,k*c),p(k*a,h+height-.28,k*c),col,m);
      roof(.028,'44352b',0);roof(.252,'dfe8f3',23);
      b.face(p(-a,h-.284,k*c),p(a,h-.284,k*c),p(a,h-.028,k*c),p(-a,h-.028,k*c),'dbe3eb',23);
      for(const r of [-1,1])b.face(p(k*a,h+rise,0),p(k*a,h+rise+.25,0),p(k*a,h-.028,r*c),p(k*a,h-.28,r*c),'dae2e7',23);
      for(const end of [false,true]){
        const v=face(k,end),u=(end?d:w)*.5;
        b.face(v(-u,floorY),v(u,floorY),v(u,base),v(-u,base),'918576',20);
        b.face(v(-u,base),v(u,base),v(u,h+.015),v(-u,h+.015),wood,7);
        if(end)b.face(v(-u,h),v(u,h),v(0,h+rise),null,wood,7);
        const count=min(9,max(1,floor(2*u/3.5)));
        for(let j=0;j<count;j++){
          const centre=(j+.5)*2*u/count-u;
          const sill=(base+h)*.5-.69;
          b.face(v(centre-.64,sill,.035),v(centre+.64,sill,.035),v(centre+.64,sill+1.45,.035),v(centre-.64,sill+1.45,.035),'241c1a',0);
        }
      }
    }
    return function detail(b){
      function box(u,v,q,W,H,D,col,m=0){
        b.material=m;b.box(p(u,v,q),[W,H,D],col,theta);b.material=0;
      }
      for(const k of [-1,1]){
        box(0,h-.297,k*c,2*a,.199,.139,frame);
        for(const s of [-1,1]){
          b.bar(p(s*a,h-.264,k*c),p(s*a,h+rise,0),.115,frame,5);
          box(s*(w/2-.134),(.5*(base+h)),k*(d/2-.098),.263,h-base,.292,frame);
        }
        // Exposed rafter ends and log courses under the snowy eaves.
        const teeth=ceil(w/1.26);
        for(let j=0;j<teeth;j++){
          const u=(j+.5)*w/teeth-w*.5;
          b.bar(p(u,h-.05,k*(c-.9)),p(u,h-.376,k*(c+.038)),.104,frame,4);
        }
        for(const end of [false,true]){
          const v=face(k,end),size=end?d:w;
          const panel=(u0,y0,u1,y1,q,col,m=0)=>b.face(v(u0,y0,q),v(u1,y0,q),v(u1,y1,q),v(u0,y1,q),col,m);
          panel(-size/2,base-.024,size/2,base+.156,.053,frame);
          const count=min(9,max(1,floor(size/3.5)));
          function windowPane(u,y,hasShutters){
            const pane=rnd()<.14?'d4a669':'586d7d';
            panel(u-.52,y-.61,u+.52,y+.61,.073,pane,21);
            panel(u-.048,y-.65,u+.048,y+.65,.091,'382d26');
            panel(u-.56,y+.176,u+.56,y+.243,.094,'3a2c25');
            panel(u-.72,y+.69,u+.72,y+.8,.079,frame);
            panel(u-.761,y-.78,u+.761,y-.662,.164,'c9d3df',23);
            if(hasShutters)for(const s of [-1,1]){
              const x=u+s*.927;
              panel(x-.234,y-.67,x+.234,y+.693,.066,shutters,7);
              for(const f of [-.426,.407])panel(x-.249,y+f,x+.249,y+f+.059,.092,frame);
            }
          }
          for(let j=0;j<count;j++)windowPane((j+.5)*size/count-size*.5,(base+h)*.5+.03,big&&size/count>2.65);
          if(end&&big&&rise>1.91)windowPane(0,h+.89,false);
          if(big&&h>4){
            const door=end?0:-size*.28;
            const bottom=v(door,0);
            const ground=world.height(bottom[0],bottom[2])-y;
            if(ground<.67){
              panel(door-.721,ground-.75,door+.721,base-.04,.087,'352d29');
              panel(door-.584,ground-.51,door+.584,base-.187,.102,frame,7);
              panel(door+.329,base-1.11,door+.476,base-1.058,.145,'c19c64',6);
              for(const side of [-1,1]){
                const a=door+side*2.298;
                if(abs(a)+.41>size*.5)continue;
                panel(a-.414,base-1.07,a+.414,base-.496,.063,'3e3936');
                panel(a-.33,base-.977,a+.33,base-.577,.093,'65798a',21);
              }
            }
          }
        }
        if(big&&h>4&&k===1){
          // A shallow balcony facing one long side of the chalet.
          const q=k*(d*.5+.48),v=(h+base)*.5-.93,L=w*.72;
          box(0,v,q,L,.23,1.015,frame);
          box(0,v+.15,q,L,.087,1.031,'e5e9f1',23);
          box(0,v+.973,q+k*.42,L+.12,.133,.123,'60412f');
          box(0,v+1.08,q+k*.42,L+.13,.088,.137,'d6dee8',23);
          const count=min(47,ceil(L/.263));
          for(let j=0;j<=count;j++){
            const u=L*(j/count-.5);
            b.bar(p(u,v+.166,q+k*.42),p(u,v+.965,q+k*.42),j%5?.046:.075,frame,4);
          }
          for(const j of [-1,1])b.bar(p(j*L*.5,v+.984,q+k*.45),p(j*L*.5,v+.984,q-k*.47),.076,frame,4);
        }
      }
      if(big){
        box(w*.227,h+rise-.25,.26*c,.739,2.52,.766,'887970',20);
        box(w*.227,h+rise+1.06,.26*c,.913,.211,.92,'3d3a39');
        box(w*.227,h+rise+1.226,.26*c,.946,.132,.942,'e8ebee',23);
      }
    };
  }
  for(const block of blocks.values()){
    const b={x:block.x,z:block.z,r:W*.785,d:570};
    b.make=()=>{
      const group=new Sculpt(),parts=[];
      for(const args of block.items)parts.push(chalet(group,...args));
      b.complete=()=>{
        const mesh=new Sculpt();
        for(const make of parts){mesh.material=0;make(mesh);}
        return mesh.mesh(gl);
      };
      return group.mesh(gl);
    };
    items.push(b);
  }
  // Keep the mapped waterline, with a low, broken lip of snow blending
  // back down to the height grid. The surface state is an illustration.
  const reservoir=new Sculpt(),centre=t.lake.reduce(([x,z],p)=>[x+p[0]/t.lake.length,z+p[1]/t.lake.length],[0,0]);
  const level=world.height(...centre)+.41,banks=[],shore=seed(53678);
  const mid=reservoir.vertex([centre[0],level,centre[1]],Y,[0,0,0],8);
  for(let i=1;i<t.lake.length;i++){
    const [x1,z1]=t.lake[i-1],[x2,z2]=t.lake[i];
    const n=ceil(hypot(x1-x2,z1-z2)/1.23);
    for(let k=0;k<n;k++){
      const x=lerp(x1,x2,k/n),z=lerp(z1,z2,k/n);
      const u=x-centre[0],v=z-centre[1],l=hypot(u,v);
      const high=.33+.106*sin(x*1.25)+.097*cos(z*.75)+.092*shore();
      const p=(s,h)=>[x+s*u/l,level+h,z+s*v/l];
      const out=p(3.21,0);out[1]=world.height(out[0],out[2])-.27;
      const edge=reservoir.vertex(p(0,0),Y,[1,0,0],8);
      const a=reservoir.vertex(p(-.05,-.27),norm([-u/l,.48,-v/l]),'566372',23);
      reservoir.vertex(p(.21+.18*shore(),high*.59),norm([-u/l,.77,-v/l]),'b5bfc7',23);
      reservoir.vertex(p(.52+.49*shore(),high),Y,'f0f3f5',23);
      reservoir.vertex(p(1.71+shore()*.58,high*.84),Y,'eff1f4',23);
      reservoir.vertex(out,norm([u/l,.96,v/l]),'d5dce1',23);
      banks.push({edge,a});
    }
  }
  for(let i=0;i<banks.length;i++){
    const a=banks[i],b=banks[(i+1)%banks.length];
    reservoir.tri(mid,a.edge,b.edge);
    for(let j=0;j<4;j++)reservoir.quad(a.a+j,b.a+j,b.a+j+1,a.a+j+1);
  }
  items.push({x:centre[0],z:centre[1],r:44,d:1000,mesh:reservoir.mesh(gl),water:true});
  const ribbons=[],indices=[],spans=[];
  function hang(points,radius){
    for(let j=0;j<points.length;j++){
      const tangent=norm(sub(points[min(j+1,points.length-1)],points[max(j-1,0)]));
      const v=ribbons.length/8;
      for(const s of [-1,1])ribbons.push(...points[j],...tangent,s,radius);
      if(j)indices.push(v-2,v-1,v,v,v-1,v+1);
    }
  }
  function tower(b,at,height,ground){
    // Each leg starts below the local snowbed on its own corner of the
    // hillside. The lattice meets the uprights at shared section heights.
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
    const rings=Array.from({length:8},(_,j)=>{
      const v=j*height/7,r=.282+1.145*(1-j/7)**1.66;
      return corners.map(([s,k])=>at(s*r,v,k*r));
    });
    for(let i=0;i<4;i++){
      const foot=rings[0][i],base=ground(foot)-.08;
      foot[1]=base;
      b.box(add(foot,[0,-.165,0]),[.535,.66,.535],'777877');
      b.box(add(foot,[0,.15,0]),[.575,.062,.575],'c5cbd6');
      const next=(i+1)%4;
      for(let j=0;j<7;j++){
        const a=rings[j],c=rings[j+1];
        b.bar(a[i],c[i],.079-j*.005,metal,4);
        b.bar(a[i],c[next],.04,metal,3);
        b.bar(a[next],c[i],.037,metal,3);
        b.bar(c[i],c[next],.043,metal,3);
      }
    }
    for(const [u,y] of [[-3.1,height-3],[3.1,height-3],[0,height]]){
      if(u!==0){
        b.bar(at(0,y,0),at(u,y,0),.087,metal,5);
        b.bar(at(0,y+1.15,0),at(u,y,0),.078,metal,4);
        b.bar(at(u*.58,y,0),at(u*.44,y+.64,0),.046,metal,3);
      }
      b.bar(at(u,y,0),at(u,y-.69,0),.078,'33444c',6);
      for(let j=1;j<=4;j++)b.bar(at(u,y-.132*j,0),at(u,y-.132*j-.06,0),.143,'455b5d',6);
    }
  }
  t.wires.forEach((list,lineType)=>{
    let prev=null;
    for(let i=0;i<list.length;i++){
      const [x,z,height]=list[i],[x0,z0]=list[max(0,i-1)],[x1,z1]=list[min(i+1,list.length-1)];
      const l=hypot(x0-x1,z0-z1),cx=(z1-z0)/l,cz=(x0-x1)/l;
      const y=world.height(x,z),station=!i||i===list.length-1;
      const h=!lineType?height:(station?5.8:lineType===1?17:13.8);
      const p=(u,v,q)=>[x+cx*u-cz*q,y+v,z+cz*u+cx*q];
      const offsets=lineType?[[-2.7,0],[2.7,0]]:[[-3.1,-3.69],[3.1,-3.69],[0,-.69]];
      const anchors=offsets.map(([u,f])=>p(u,h+f,0));
      items.push({x,z,r:7,d:620,post:true,make:path=>{
        const b=new Sculpt();
        const ground=q=>path.surface(q[0],q[2]);
        if(!lineType)tower(b,p,h,ground);
        else{
          const base=ground(p(0,0,0))-y;
          b.box(p(0,base-.17,0),[1.32,.93,1.32],'89888a');
          b.box(p(0,base+.29,0),[1.4,.13,1.4],'e0e6ea');
          b.bar(p(0,base-.25,0),p(0,h-.24,0),.345,metal,10);
          b.bar(p(-3.33,h-.32,0),p(3.33,h-.32,0),.26,post,6);
          for(const sign of [-1,1]){
            b.bar(p(sign*2.7,h,-1.7),p(sign*2.7,h,1.7),.24,metal,6);
            b.bar(p(0,h-2.7,0),p(sign*2.5,h-.2,0),.185,metal,5);
          }
        }
        return b.mesh(gl);
      }});
      if(prev){
        const first=indices.length;
        for(let cable=0;cable<anchors.length;cable++){
          const a=prev[cable],end=anchors[cable];
          const points=catenary(a,end,lineType,world.height);
          hang(points,lineType?.022:.014);
          if(lineType&&hypot(...sub(end,a))>54){
            const q=points[Math.round((points.length-1)*(cable?2:1)/3)],theta=Math.atan2(cz,cx);
            const b=new Sculpt();
            b.bar(q,add(q,[0,-1.84,0]),.055,metal);
            if(lineType===1){
              b.box(add(q,[0,-2.36,0]),[1.91,1.31,1.78],'213544',theta);
              b.box(add(q,[0,-3.19,0]),[1.9,.55,1.75],'903839',theta);
              b.box(add(q,[0,-1.72,0]),[1.98,.12,1.83],'c7d3de',theta);
            }else{
              b.box(add(q,[0,-2.1,0]),[3.18,.16,.63],'47454a',theta);
              b.box(add(q,[0,-1.84,0]),[3.15,.59,.13],'33373b',theta);
            }
            items.push({x:q[0],z:q[2],r:3,d:405,mesh:b.mesh(gl)});
          }
        }
        const mid=mul(add(prev[0],anchors[0]),.5);
        spans.push({x:mid[0],z:mid[2],r:hypot(...sub(prev[0],anchors[0]))*.5+7,first,end:indices.length});
      }
      prev=anchors;
    }
  });
  const wire=new BufferMesh(gl,[3,3,2],ribbons,indices);
  // Coalesce consecutive visible spans. The full mountain network can be
  // several kilometres off camera and is never needed in the depth pass.
  function cables(view){
    const [x,,z]=view.eye;
    let first=-1,last=0;
    for(const a of spans){
      const u=a.x-x,v=a.z-z;
      if(u*u+v*v>(a.r+565)**2||!view.visible(u,v,a.r))continue;
      if(first>=0&&last!==a.first){wire.draw(last-first,first);first=-1;}
      if(first<0)first=a.first;
      last=a.end;
    }
    if(first>=0)wire.draw(last-first,first);
  }
  const lightPlane=[cos(t.sun[1]*PI/180),0,sin(t.sun[1]*PI/180)];
  const draw=(path,view,shadow)=>{
    const [x,,z]=view.eye;
    for(const item of items){
      const u=item.x-x,v=item.z-z;
      if(hypot(u,v)>item.r+(shadow?76:item.d)||(!shadow&&!view.visible(u,v,item.r)))continue;
      if(shadow){
        if(item.water)continue;
        const right=u*lightPlane[0]+v*lightPlane[2];
        if(abs(right)>shadowWidth*.5+item.r+7)continue;
      }
      if(item.post&&item.path!==path){
        if(item.mesh)item.mesh.dispose();
        item.mesh=null;item.path=path;
      }
      if(!item.mesh)item.mesh=item.make(path);
      item.mesh.draw();
      if(item.complete&&!shadow&&hypot(u,v)<item.r+(view.low?41:85)){
        if(!item.detail)item.detail=item.complete();
        item.detail.draw();
      }
    }
  };
  return {draw,cables};
}
// One small travelling patch for fresh hoof depressions. The much larger
// field underneath carries worn prints and boot treads along the route.
// Both use gradients in station/offset space and respond to the same sun.
function freshSnow(gl,cobs){
  const resolution=64,w=3*resolution,h=12*resolution;
  const data=new Uint8Array(4*w*h),rnd=seed(436095);
  const pixels=new Uint32Array(data.buffer);
  const clear=new Uint32Array(Uint8Array.of(128,128,128,0).buffer)[0];
  const stamps=[];
  // Precompute loose rims, the deep arc of the hoof wall and a shallower
  // cleft at the heel. Only opaque texels need copying on each touchdown.
  for(let i=0;i<32;i++){
    const r=4.37+1.67*rnd(),angle=rnd()*.55-.199;
    const pressure=.49+.67*rnd(),length=.96+.32*rnd();
    const ca=cos(angle),sa=sin(angle),jitter=rnd()*6.28;
    function height(x,y){
      const u=(x*ca+y*sa)/r,v=(y*ca-x*sa)/(r*length);
      const grain=.088*sin(x*2.7+y*5.2+jitter)+.047*sin(y+x*5.2);
      const broken=sin(x*1.68-y*.59+jitter)*sin(y*2.64+x*.44);
      const drag=ease(clamp((v+.31)*.99))*.147*sin(2.94*x+jitter);
      const dist=max(hypot(u*(1.-v*.084),v-drag),-v*1.34+.17*cos(5.1*u))+grain+broken*.118;
      const groove=Math.exp(-((dist-.763)**2)*49)*ease(clamp((v+.7)*3.2));
      const heel=ease(clamp((.143-v*.39-abs(u))*5))*ease(clamp((v+.74)*8));
      const pit=ease(clamp((1.1-dist)*3.66));
      const rim=Math.exp(-((dist-1.124)**2)*34)*(.27+grain*3.7+.187*broken);
      return pressure*(rim-(.89+.65*groove-.66*heel+grain*.93+.17*broken)*pit);
    }
    const stamp=[];
    for(let y=-11;y<=11;y++)for(let x=-11;x<=11;x++){
      const z=height(x,y);
      const dx=height(x+1,y)-height(x-1,y),dy=height(x,y+1)-height(x,y-1);
      const a=clamp((abs(z)+abs(dx)+abs(dy))*(.88+.77*rnd()));
      if(a>.02)stamp.push([x,y,dx*58,dy*58,clamp(.66+z*.268+.056*(rnd()-.5))*255,a*243]);
    }
    // Pack the mirrored footprints once. Replay then needs a single
    // native word per texel and no temporary arrays in the inner loop.
    const variants=[];
    for(const forward of [-1,1])for(const sign of [-1,1]){
      const shift=new Int32Array(stamp.length),rgba=new Uint8ClampedArray(stamp.length*4);
      for(let j=0;j<stamp.length;j++){
        const [x,y,nx,ny,l,alpha]=stamp[j];
        shift[j]=forward*y*w+sign*x;
        rgba[j*4]=128+sign*nx;rgba[j*4+1]=128+forward*ny;
        rgba[j*4+2]=l;rgba[j*4+3]=alpha;
      }
      variants.push({shift,rgba,words:new Uint32Array(rgba.buffer)});
    }
    stamps.push(variants);
  }
  gl.activeTexture(gl.TEXTURE0+8);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
  for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  let step=-1,start=0,last;
  return function imprint(path,metres){
    const now=cobs.beat(metres);
    if(step===now&&last===path)return start;
    step=now;last=path;
    start=floor(path.L-abs(now-path.L))-(now>path.L?9:2);
    pixels.fill(clear);
    cobs.imprints(now+1e-8,d=>place(path,d,0,true),([x,,z],flat,side,id,k)=>{
      const [,s,off]=path.bed(x,z);
      const u=floor((off+1.5)*resolution),v=floor((s-start)*resolution);
      if(u<13||v<13||u>=w-13||v>=h-13)return;
      const forward=dot(flat,path.frame(s).flat)>0?1:-1;
      const mirror=(forward===1?2:0)+(forward*side===1?1:0);
      const {shift,rgba,words}=stamps[(k*13+id*3+floor(k/7))%stamps.length][mirror],base=v*w+u;
      for(let j=0;j<shift.length;j++){
        const index=base+shift[j];
        if(rgba[4*j+3]>=data[4*index+3]*.54)pixels[index]=words[j];
      }
    });
    gl.activeTexture(gl.TEXTURE0+8);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
    return start;
  };
}
function installTextures(gl,world){
  // Nonlinear colour conversion is deliberately disabled for all numeric masks.
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  function tex(unit){
    const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);return t;
  }
  function params(repeat=false,depth=false){
    for(const dir of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,dir,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,depth?gl.LINEAR:gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    if(depth){
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
    }else gl.generateMipmap(gl.TEXTURE_2D);
  }
  tex(0);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB8,gl.RGB,gl.UNSIGNED_BYTE,world.snow);params(true);
  tex(1);gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,gl.RG,gl.UNSIGNED_BYTE,world.pines);params();
  // Trees use the full two-metre CPU mask. Four-metre averaged coverage
  // is sufficient on the GPU, where the woodland tint starts behind them.
  const w=world.landW>>1,h=ceil(world.landH/2),land=new Uint8Array(w*h),full=world.mask;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const a=2*(j*world.landW+i),b=j*2+1<world.landH?a+world.landW:a;
    land[j*w+i]=(full[a]+full[a+1]+full[b]+full[b+1]+2)>>2;
  }
  tex(2);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,w,h,0,gl.RED,gl.UNSIGNED_BYTE,land);params();
  tex(4);gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,gl.RG,gl.UNSIGNED_BYTE,world.locks);params();
  tex(5);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,gl.RED,gl.UNSIGNED_BYTE,world.nap);params(true);
  tex(6);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB8,gl.RGB,gl.UNSIGNED_BYTE,world.wind);params(true);
  tex(7);gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,gl.RG,gl.UNSIGNED_BYTE,world.peaks);params();
  const anis=gl.getExtension('EXT_texture_filter_anisotropic');
  if(anis){
    gl.activeTexture(gl.TEXTURE0);gl.texParameterf(gl.TEXTURE_2D,anis.TEXTURE_MAX_ANISOTROPY_EXT,min(2,gl.getParameter(anis.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));}
  function depth(size){
    const image=tex(3);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,size,size,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
    params(false,true);return image;
  }
  let size=shadowSize;
  const empty=depth(1),shadow=depth(size);
  const target=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadow,0);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Depth buffer not available');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  return function pass(active,requested){
    gl.activeTexture(gl.TEXTURE3);
    if(size!==requested){
      // Reuse a single depth attachment. Retaining four full targets
      // would make the lowest preset pay for all of the others.
      gl.bindTexture(gl.TEXTURE_2D,shadow);
      size=requested;
      gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,size,size,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
    }
    gl.bindTexture(gl.TEXTURE_2D,active?empty:shadow);
    gl.bindFramebuffer(gl.FRAMEBUFFER,active?target:null);
    gl.viewport(0,0,active?size:gl.drawingBufferWidth,active?size:gl.drawingBufferHeight);
    gl.clear(gl.DEPTH_BUFFER_BIT);
  };
}
function place(train,d,turn=0,member=false){
  const L=train.L, home=d>L || (Math.abs(d-L)<.001 && turn>=.5);
  const s=L-abs(d-L);
  const a=train.frame(max(s,0),home?-1:1,member?1.12:3.15);
  if(s<0){
    a.p=add(a.p,mul(a.flat,-s));
    a.p[1]=train.bed(a.p[0],a.p[2])[0];
  }
  const approaching=clamp((s-L+28)/18);
  if(approaching){
    const out=train.frame(min(s,L),1,1.9);
    const u=clamp((d-L+1.6)/3.2);
    const angle=Math.PI*ease(u);
    a.p=add(a.p,mul(out.side,-.91*approaching*cos(angle)));
    a.yaw=out.yaw+angle;
    a.flat=[sin(a.yaw),0,-cos(a.yaw)];
    a.side=[cos(a.yaw),0,sin(a.yaw)];
    a.grade=out.grade*cos(angle);
  }
  return a;
}
// Frame intervals include the driver and browser, not just JS submission.
// Start well below the still-image budget even on a high-DPR screen.
// Step down promptly. Three clean windows are required to step back up.
const presets=[
  {name:'eco',      dpr:.85,pixels:178000,depth:384,boughs:9, range:400},
  {name:'mobile',   dpr:1.2,pixels:345000,depth:512,boughs:16,range:640},
  {name:'balanced', dpr:1.5,pixels:625000,depth:704,boughs:21,range:850},
  {name:'fine',     dpr:1.7,pixels:1000000,depth:896,boughs:27,range:1070}
];
function governor(){
  let level=1,last=null,windows=0,stalls=0,samples=[];
  return (now,active)=>{
    if(!active||last===null){
      last=active?now:null;
      windows=0;stalls=0;samples.length=0;
      return active?level:3;
    }
    const dt=now-last;last=now;
    if(dt<=0)return level;
    samples.push(dt);
    stalls=dt>=55?stalls+1:0;
    if(stalls<3&&samples.length<12)return level;
    const slow=stalls>=3;
    samples.sort((a,b)=>a-b);
    const median=samples[samples.length>>1];
    // Tolerate an occasional patch upload or collector pause.
    if(slow||median>37||samples[9]>49){
      level=max(0,level-1);windows=0;
    }else if(median<24&&samples[9]<30){
      if(++windows===3){level=min(3,level+1);windows=0;}
    }else windows=0;
    samples.length=0;stalls=0;
    return level;
  };
}
window.createRideView=async function(canvas,atlas){
  const t=window.rideTerrain;
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  if(!gl)throw Error('WebGL 2 unavailable');
  const field=await decode(t);
  const useSky=program(gl,skyV,skyF),useGround=program(gl,groundV,groundF,'#define SOFT_SNOW\n');
  const useObject=program(gl,objectV,objectF),useRider=program(gl,objectV,objectF,'#define RIG\n');
  const usePine=program(gl,pineV,pineF),useCable=program(gl,cableV,cableF);
  const terrain=mountains(gl,field),trees=forest(gl,field,t),village=structures(gl,field,t);
  const debris=snowDebris(gl,field);
  const cobs=window.makeCobs(gl,{Sculpt,add,sub,mul,norm,cross,clamp,lerp,seed,rgb});
  const pass=installTextures(gl,field);
  const imprint=freshSnow(gl,cobs);
  const paths=atlas.routes.map(route=>trace(route,field));
  const [a,b]=t.sun.map(x=>x*PI/180);
  const lightDir=[sin(b)*cos(a),sin(a),-cos(b)*cos(a)],lightRight=norm(cross(Y,lightDir)),lightUp=cross(lightDir,lightRight);
  const staticUniforms={snowTex:0,needles:1,coverTex:2,depthTex:3,locksTex:4,napTex:5,windTex:6,peaksTex:7,imprintTex:8,lightDir,lightRight,lightUp,
    gridScale:[t.peaks.extent[0],t.peaks.extent[1],1/t.peaks.extent[2],1/t.peaks.extent[3]],
    maskScale:[t.bounds[0],t.bounds[1],1/t.bounds[2],1/t.bounds[3]]};
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.depthFunc(gl.LEQUAL);
  const adapt=governor();
  let frames=0;
  const stats={frames:0,drawMs:0,trees:[],patches:0,scale:1};
  function render({route=1,metres=0,turn=0,grey=false,yaw=0,pitch=0,reduced=false,active=false,gait=1,forceRatio=0,inspect=null,
      quality=null,exact=false,frameSize=null}={}){
    const now=performance.now();
    // Fixed dimensions are for deterministic offline captures. The player
    // uses layout size and the selected preset's pixel ceiling.
    const width=frameSize?.[0]||canvas.clientWidth||390,height=frameSize?.[1]||canvas.clientHeight||460;
    const level=quality===null?adapt(now,active):clamp(quality|0,0,3);
    const preset=presets[level];
    const scale=frameSize?1:forceRatio||min(max(active?1:1.55,window.devicePixelRatio||1),preset.dpr,sqrt(preset.pixels/width/height));
    stats.preset=preset.name;
    stats.shadowSize=grey?0:preset.depth;
    const w=max(2,Math.round(width*scale)),h=max(2,Math.round(height*scale));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const aspect=w/h, fov=clamp(1.37-.231*aspect,.89,1.25);
    let zoom=1/Math.tan(fov*.5);
    const path=paths[route];
    const rider=place(path,metres,turn);
    const oscillate=reduced?0:gait,phase=TAU*(metres/1.53+.654);
    let eye=add(mul(rider.side,.09),add(add(rider.p,[0,2.4+oscillate*(sin(phase*2+.56)*.021+.004*cos(phase*4)),0]),
      mul(rider.side,.03*sin(phase)*oscillate)));
    let look=rider.yaw+yaw-.036+oscillate*.006*sin(phase-.9);
    let angle=clamp(-.137+pitch+.62*Math.asin(clamp(rider.grade,-.53,.53))+oscillate*.005*cos(phase*2),-1.19,1.12);
    const instances=cobs.pose(metres,(offset)=>place(path,metres+offset,turn,true),path,ease(gait));
    // QA can place a witness camera in the nearest horse's local frame.
    // The player always uses the saddle camera above.
    if(inspect){
      const [x,y,z,lookY,lookZ,lens]=inspect,{centre,frame}=instances[0];
      const position=(u,v,q)=>add(add(centre,[0,v,0]),add(mul(frame.side,u),mul(frame.flat,-q)));
      eye=position(x,y,z);
      const dir=norm(sub(position(0,lookY,lookZ),eye));
      look=Math.atan2(dir[0],-dir[2]);angle=Math.asin(dir[1]);
      zoom=1/Math.tan(lens*.5);
    }
    const camFwd=[sin(look)*cos(angle),sin(angle),-cos(look)*cos(angle)];
    const horizontal=[sin(look),0,-cos(look)],rightAxis=[cos(look),0,sin(look)];
    const camRight=norm(add(rightAxis,mul(cross(rightAxis,camFwd),oscillate*.008*sin(phase))));
    const camUp=cross(camRight,camFwd);
    const alpha=min(PI/2-.01,Math.atan(aspect/zoom)+.13+.5*abs(angle)),ca=cos(alpha),sa=sin(alpha);
    const visible=(u,v,r)=>abs(u*rightAxis[0]+v*rightAxis[2])*ca-(u*horizontal[0]+v*horizontal[2])*sa<r+3;
    const view={eye,camFwd,camUp,camRight,visible,exact,preset,low:level<2,lens:[zoom/aspect,zoom],lightCentre:shadowCentre(add(rider.p,mul(horizontal,6.35)),lightRight,lightUp,preset.depth)};
    const planes=[camFwd];
    for(const sign of [-1,1]){
      planes.push(add(camFwd,mul(camRight,sign*view.lens[0])));
      planes.push(add(camFwd,mul(camUp,sign*view.lens[1])));
    }
    function inFrame(a,head){
      const f=a.frame,delta=sub(a.centre,eye);
      delta[1]+=head?1.52:1.291;
      if(head)for(let k=0;k<3;k++)delta[k]+=.94*f.flat[k];
      for(const n of planes){
        const reach=(head?.52:.716)*abs(dot(n,f.side))+(head?.96:1.96)*abs(dot(n,f.flat))+
          (head?.796:1.47)*abs(n[1]);
        if(dot(n,delta)+reach<-.08)return false;
      }
      return true;
    }
    const sun=field.height(eye[0],eye[2],true);
    const common={...staticUniforms,...view,grey:grey?1:0,localSun:sun,shadowPass:false};

    common.imprintStart=imprint(path,metres);
    common.feet=instances.flatMap(a=>a.contacts.flat());
    common.barrels=instances.flatMap(a=>[a.centre[0],a.centre[2],a.frame.side[0],a.frame.side[2]]);
    function scene(shadows){
      common.shadowPass=shadows;
      pass(shadows,preset.depth);
      if(!shadows){
        gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(null);useSky(common);gl.drawArrays(gl.TRIANGLES,0,3);
        gl.enable(gl.DEPTH_TEST);
        useGround(common);stats.patches=terrain(path,view);
      }
      useObject(common);
      if(!shadows){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);}
      village.draw(path,view,shadows);
      if(!shadows)gl.disable(gl.BLEND);
      if(!shadows)stats.debris=debris(path,path.L-abs(metres-path.L),view.low);
      let triangles=0;
      const actors=[];
      for(const ride of instances){
        const {id,matrix,centre,phase}=ride;
        const head=id===3&&!shadows&&!inspect&&abs(yaw)<1.17&&angle-fov*.5>-.83;
        if(!shadows&&(!inFrame(ride,head)||(id===3&&!inspect&&abs(yaw)>1.36&&angle-fov*.5>-.629)))continue;
        const far=hypot(centre[0]-eye[0],centre[2]-eye[2])>12;
        // The simple meshes keep a solid mane and tail. The nearest
        // cob keeps its middle skin and more locks on the mobile preset.
        const mesh=shadows||far||level===0?ride.simple:
          level===1?(ride.walking||ride.simple):level===2&&id===0?ride.walking:ride.full;
        const rig={...common,joints:matrix,horseId:id,phase,fringe:false};
        useRider(rig);
        if(shadows){
          mesh.draw(mesh.depthCount,mesh.depthStart);
          triangles+=mesh.depthCount/3;
          continue;
        }
        const count=head?mesh.head:id===3?mesh.horse:mesh.solid;
        const locks=head?mesh.headLocks:mesh.locks;
        const dense=head?mesh.headCore:mesh.core;
        mesh.draw(count);
        mesh.draw(dense,mesh.coreStart);
        triangles+=(count+dense)/3;
        if(level>0||id===0||id===3)actors.push({mesh,locks,rig});
      }
      stats[shadows?'shadowTriangles':'actorTriangles']=triangles;
      usePine(common);
      const counts=trees(path,view,shadows);if(!shadows)stats.trees=counts;
      // Preserve coverage of subpixel strands. Opaque interiors have already
      // written depth. Only the translucent fringe is drawn over the scene.
      if(!shadows){
        gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
        // Deliberately omit subpixel lines from the much coarser depth map.
        useCable({...common,viewport:[w,h]});village.cables(view);
        for(const {mesh,locks,rig} of actors){
          useRider({...rig,fringe:true});
          mesh.draw(locks,mesh.solid);
          stats.actorTriangles+=locks/3;
        }
        gl.depthMask(true);gl.disable(gl.BLEND);
      }
    }
    if(!grey)scene(true);
    scene(false);
    stats.drawMs=performance.now()-now;stats.scale=scale;stats.frames=++frames;
    stats.size=[w,h];stats.reducedDetail=view.low;if(grey)stats.shadowTriangles=0;
    return stats;
  }
  return {render,stats,gl,presets};
};
})();
