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
  const [near,far,land,pines,snow]=await Promise.all([unpack(t.near.image),unpack(t.far.image),unpack(t.land),unpack(t.pines,false),unpack(t.snow,false)]);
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
  return {height,cover,lo,mask,landW:land.w,landH:land.h,pines,snow};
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
    const bank=clamp((dist-1.52)/.8)*(.19+.047*sin(arc*.92)+.035*sin(arc*1.72));
    h=lerp(grade+.032*cos(dist*2.7)+bank,h,ease(clamp((dist-2.25)/5.8)));
    return [h,arc,offset,dist];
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
  return {L,at,frame,bed};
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
  draw(count=this.count){
    const gl=this.gl;gl.bindVertexArray(this.vao);
    if(this.elements)gl.drawElements(this.mode,count,this.type,0);else gl.drawArrays(this.mode,0,count);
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
  return vec3(dot(q,lightRight)/38.,dot(q,lightUp)/24.,-dot(q,lightDir)/104.);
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
  c.z-=.00048;
  float s=texture(depthTex,c);
  return mix(s,1.,smoothstep(.405,.495,edge));
}
vec3 fog(vec3 col,float d){
  float t=1.-exp(-d*mix(.000138,.000667,grey));
  vec3 veil=mix(vec3(.537,.683,.862),vec3(.785,.825,.85),grey);
  vec3 result=mix(col,veil,t);
  return mix(result,mix(vec3(.851,.895,.93),vec3(.872,.89,.906),grey),smoothstep(6600.,14300.,d));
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
uniform sampler2D snowTex;
void main(){
  vec3 ray=normalize(camFwd+camRight*uv.x/lens.x+camUp*uv.y/lens.y);
  float h=clamp(ray.y,0.,1.);
  vec3 horizon=vec3(.768,.874,.954);
  vec3 blue=mix(horizon,vec3(.134,.452,.782),1.-exp(-6.3*h));
  blue=mix(blue,vec3(.073,.242,.53),smoothstep(.15,.83,h));
  float angle=max(dot(ray,lightDir),0.);
  float halo=pow(angle,7.)*.27+pow(angle,80.)*.36+pow(angle,900.)*.55;
  blue+=halo*vec3(1.,.838,.595);
  vec2 p=ray.xz/(h+.09);
  vec3 overcast=mix(vec3(.87,.884,.896),vec3(.59,.648,.707),sqrt(h));
  overcast+=(texture(snowTex,p*.085).r-.5)*.11;
  vec3 col=mix(blue,overcast,grey);
  outPixel=vec4(col,1.);
}`;

const groundV=`
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 data;
out vec3 worldPos,N;
out vec4 info;
void main(){
  gl_Position=project(point);worldPos=point;N=normal;info=data;
}`;
const groundF=`
in vec3 N;
in vec4 info;
uniform sampler2D snowTex,coverTex;
uniform vec4 maskScale;
void main(){
  vec3 n=normalize(N);
  float d=distance(eye,worldPos);
  vec2 xz=worldPos.xz;
  vec2 st=(xz-maskScale.xy)*maskScale.zw;
  float cover=texture(coverTex,st).r*(step(0.,st.x)*step(st.x,1.)*step(0.,st.y)*step(st.y,1.));
  float grove=smoothstep(.58,.93,cover);
  float dist=info.z;
  float up=clamp(n.y,0.,1.);
  float landLight=info.w;
  float slopes=dot(n,lightDir);
  float occlusion=shadowAt(worldPos);
  float key=smoothstep(-.06,.41,slopes)*occlusion*landLight;
  float edge=texture(snowTex,xz*vec2(.127,.045)).r;
  float trail=(1.-smoothstep(1.63,2.1,dist+.38*(edge-.49)))*(1.-smoothstep(105.,230.,d));
  float shimmer=texture(snowTex,xz*vec2(.35,.082)).r;
  float marks=texture(snowTex,vec2(.5+info.y/6.,info.x/24.)).r;
  float grain=(shimmer-.49)*.23+(edge-.47)*.088;
  float mark=(marks-.51)*1.12-.083;
  float textureTone=mix(grain,mark+grain*.5,trail);
  float AO=1.-.135*(1.-smoothstep(.7,1.,up));
  vec3 shade=vec3(.435,.562,.765)*(.79+.23*up);
  vec3 lit=vec3(.966,.971,.976)*(.85+.147*sqrt(clamp(slopes*1.9,0.,1.)));
  vec3 snow=mix(shade,lit,key);
  snow=mix(snow,vec3(.763,.804,.843)*(.81+.2*up+slopes*.055),grey);
  snow=snow*AO+textureTone*vec3(.94,.97,.99);
  // A soft blue falloff beneath the conifers. Road / lake gaps stay open.
  float forest=grove*(1.-smoothstep(.0,.83,trail))*smoothstep(8.,65.,d);
  vec3 woodland=vec3(.14,.226,.261)+key*.123+textureTone*.5+grey*.075;
  vec3 col=mix(snow,woodland,forest*mix(.54,.91,smoothstep(50.,320.,d)));
  float stone=(1.-smoothstep(.56,.82,up+(shimmer-.5)*.35))*smoothstep(15.,70.,d);
  vec3 rock=vec3(.265,.33,.41)+key*vec3(.34,.284,.215)+textureTone*1.6;
  col=mix(col,rock,stone*(1.-trail));
  outPixel=vec4(fog(col,d),1.);
}`;

const objectV=`
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 colour;
layout(location=3) in vec3 parts;
#ifdef RIG
uniform mat4 joints[28];
#endif
out vec3 worldPos,N,base,original;
flat out int surface;
void main(){
#ifdef RIG
  mat4 transform=joints[int(parts.y)];
  worldPos=(transform*vec4(point,1.)).xyz;
  N=normalize(mat3(transform)*normal);
#else
  worldPos=point;
  N=normal;
#endif
  surface=int(parts.x);base=colour;original=point;
  gl_Position=project(worldPos);
}`;
const objectF=`
in vec3 N,base,original;
flat in int surface;
uniform int horseId;
uniform float localSun;
uniform sampler2D snowTex;
void main(){
  if(shadowPass){outPixel=vec4(1.);return;}
  vec3 n=normalize(N);
  vec3 view=normalize(eye-worldPos);
  float d=distance(eye,worldPos);
  if(dot(n,view)<-.15)n=-n;
  vec3 color=base;
  float shiny=.045;
  float specPower=19.;
  if(surface==1 || surface==2){
    // Cob markings use bind positions so patches stay on the moving body.
    vec3 p=original;
    vec2 uv=vec2(p.z+p.x*.39,p.y+p.x*.72);
    float har=noise(uv*vec2(36.,163.))-.5;
    float w=noise(uv*10.)*.042+noise(uv*47.)*.021+har*.006;
    float marking;
    if(horseId==0){
      marking=min(.46+.145*sin(p.x*6.+1.9)+.064*cos(p.y*8.)-p.z,
          p.z+.49-.14*sin(p.y*8.+p.x*4.)+.08*cos(p.x*9.));
      marking=min(marking,.21-abs(p.x+.09)+.15*cos(3.*p.z));
      marking=min(marking,max(-p.z-.81,.07+cos(p.y*5.)*.08));
      float flank=.216-length(vec2((p.x-.328)*1.32,(p.y-1.10)*.91));
      flank+=.029*sin(p.y*23.+p.x*16.)+.016*cos(p.z*31.);
      marking=max(marking,min(flank,p.z-.41));
    }else if(horseId==1){
      marking=min(.7+.11*sin(p.y*9.+p.x*2.)-p.z,p.z+.16+.16*cos(p.y*8.+p.x*6.));
      marking=max(marking,.28-abs(p.z+.675+.12*cos(p.y*7.)));
    }else{
      marking=min(.275+.13*sin(p.y*10.+2.*p.x)-p.z,p.z+.57+.135*cos(p.y*7.+p.x*5.));
    }
    if(surface==2)marking=p.y>1.17?.45:marking;
    float white=1.-smoothstep(-.015,.009,marking+w);
    vec3 dark=horseId==1?vec3(.10,.076,.086):horseId==2?vec3(.315,.161,.1):vec3(.182,.118,.10);
    color=mix(dark,vec3(.853,.823,.764),white);
    color*=.932+.09*clamp(n.y+.5,0.,1.)+har*.105;
    shiny=.084;
  }else if(surface==3){
    color*=.88+.20*noise(original.xz*210.+original.y*2.);
    shiny=.075;
  }else if(surface==4){
    color*=.948+.066*sin(original.y*83.+3.*sin(original.x*10.));
    shiny=.064;
  }else if(surface==5){
    vec2 p=original.zy*75.;
    color*=1.-.23*max(smoothstep(.89,.99,cos(p.x+p.y)),smoothstep(.89,.99,cos(p.x-p.y)));
  }else if(surface==6){
    shiny=.32;specPower=68.;
  }else if(surface==7){
    float boards=fract((worldPos.y-.1)*3.35);
    color*=.843+.112*noise(worldPos.xz*.87+worldPos.y*.8)+.064*boards-.19*step(.91,boards);
  }else if(surface==8){
    float glint=texture(snowTex,worldPos.xz*.041).r;
    color+=.15*(glint-.46);shiny=.23;
  }
  float sky=clamp(n.y*.5+.5,0.,1.);
  vec3 shade=vec3(.469,.569,.705)+sky*vec3(.256,.24,.211);
  float sun=shadowAt(worldPos+n*.035)*localSun;
  float diffuse=max(0.,(dot(n,lightDir)+.135)/1.135);
  vec3 hemi=mix(shade,vec3(.532,.574,.625)+sky*vec3(.39,.381,.36),grey);
  vec3 direct=vec3(.554,.425,.292)*sun*sqrt(diffuse)*(1.-grey);
  float spot=pow(max(0.,dot(n,normalize(view+lightDir))),specPower);
  vec3 spec=vec3(shiny*(spot*sun*(1.-grey)+.28*pow(1.-clamp(dot(n,view),0.,1.),3.)*sky));
  float ao=1.;
#ifdef RIG
  ao=.74+.26*smoothstep(-.1,.38,original.y);
#endif
  vec3 col=color*(hemi+direct)*ao+spec;
  outPixel=vec4(fog(col,d),1.);
}`;

const pineV=`
layout(location=0) in vec3 point;
layout(location=1) in vec2 uv;
layout(location=2) in vec4 tree;
layout(location=3) in vec3 variant;
out vec3 worldPos;
out vec2 tc;
out vec4 light;
void main(){
  float a=variant.x;
  vec3 pos=point;
  vec2 across=vec2(cos(a),sin(a));
  float f=variant.y;
  if(uv.x>0.0&&uv.x<.50){
    vec2 side=shadowPass?lightRight.xz:normalize(vec2(tree.z-eye.z,eye.x-tree.x));
    pos.xz=side*pos.x*(.84+.4*f);
  }else{
    pos.xz=mat2(across,vec2(-across.y,across.x))*pos.xz*(.73+.24*f);
  }
  worldPos=tree.xyz+pos*tree.w;
  gl_Position=project(worldPos);
  tc=uv;
  if(uv.x<0.)tc.x=-uv.x;
  float angular=dot(normalize(pos.xz+vec2(.001)),lightDir.xz);
  light=vec4(variant.z,clamp(f*.86+.28,0.,1.),angular,pos.y);
}`;
const pineF=`
in vec2 tc;
in vec4 light;
uniform sampler2D needles;
void main(){
  float mask=texture(needles,tc).r;
  if(mask<.157)discard;
  if(shadowPass){outPixel=vec4(1.);return;}
  float d=distance(eye,worldPos);
  float key=light.x*shadowAt(worldPos)*(.59+.41*light.z)*(1.-grey);
  float up=smoothstep(.05,.94,light.w);
  float frost=smoothstep(.40,.81,mask)*(.36+.77*light.y)*(.63+.45*up);
  vec3 pine=mix(vec3(.028,.05,.077),vec3(.266,.4,.338),mask)*(.64+.46*up);
  pine+=key*vec3(.21,.172,.095)*mask*(.46+.76*up);
  vec3 ice=vec3(.5,.62,.749)+key*vec3(.44,.34,.256)+grey*.08;
  vec3 col=mix(pine,ice,frost);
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


// Nested patches maintain centimetre-sized snow detail without a dense
// far-field mesh. Skirts join adjacent levels even on the steep valley walls.
function mountains(gl,field) {
  const N=16,width=N+1,unit=.5,patches=new Map(),index=[];
  const id=(i,j)=>j*width+i;
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const a=id(i,j);index.push(a,a+1,a+width+1,a,a+width+1,a+width);
  }
  const skirts=[];
  for(const [x,z,u,v] of [[0,0,1,0],[0,N,1,0],[0,0,0,1],[N,0,0,1]]){
    for(let i=0;i<=N;i++){
      const a=id(x+i*u,z+i*v),b=width*width+skirts.length;
      skirts.push(a);
      if(i<N)index.push(a,a+u+v*width,b,b,a+u+v*width,b+1);
    }
  }
  const elements=new Uint16Array(index),raw=new Float32Array((width*width+skirts.length)*10);
  const hh=new Float32Array((width+2)**2);
  let frame=0,scenePath=null;
  function build(x,z,cell,path){
    const k=width+2;
    for(let j=-1;j<=N+1;j++){
      const Z=z+j*cell;
      for(let i=-1;i<=N+1;i++){
        const X=x+i*cell, m=id(i,j)*10;
        const [h,arc,off,dist]=cell<=8?path.bed(X,Z):[field.height(X,Z),0,16,16];
        hh[(j+1)*k+i+1]=h;
        if(i<0||j<0||i>N||j>N)continue;
        raw[m]=X;raw[m+1]=h;raw[m+2]=Z;raw[m+6]=arc;raw[m+7]=off;raw[m+8]=dist;
        raw[m+9]=field.height(X,Z,true);
      }
    }
    for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
      const a=(j+1)*k+i+1,m=id(i,j)*10;
      raw[m+3]=(hh[a-1]-hh[a+1])/(2*cell);raw[m+4]=1;
      raw[m+5]=(hh[a-k]-hh[a+k])/(2*cell);
    }
    for(let i=0;i<skirts.length;i++){
      const a=skirts[i]*10,m=(width*width+i)*10;
      for(let j=0;j<10;j++)raw[m+j]=raw[a+j];
      raw[m+1]-=cell*1.25;
    }
    return new BufferMesh(gl,[3,3,4],raw,elements);
  }
  function draw(path,view){
    if(scenePath!==path){
      for(const m of patches.values())m.dispose();
      patches.clear();scenePath=path;
    }
    frame++;
    const [ex,,ez]=view.eye;
    const visible=[],g=field.lo;
    function descend(x,z,size){
      if(x>g.right||z>g.bottom||x+size<g.left||z+size<g.top)return;
      const half=size/2,dx=x+half-ex,dz=z+half-ez;
      const dist=sqrt(dx*dx+dz*dz);
      if(dist>13500||!view.visible(dx,dz,.74*size))return;
      if(size>N*unit && max(abs(dx),abs(dz))<size*(size>85?1.13:1.55)){
        descend(x,z,half);descend(x+half,z,half);
        descend(x,z+half,half);descend(x+half,z+half,half);
      }else{
        const key=size*1000000000+x*50000+z;
        let m=patches.get(key);
        if(!m){m=build(x,z,size/N,path);patches.set(key,m);}
        m.frame=frame;visible.push([dist,m]);
      }
    }
    for(let x=-10240;x<8192;x+=2048)for(let z=-4096;z<8192;z+=2048)descend(x,z,2048);
    visible.sort((a,b)=>a[0]-b[0]);for(const [,m] of visible)m.draw();
    if(patches.size>265)for(const [key,m] of patches)if(m.frame<frame-1){m.dispose();patches.delete(key);}
    return visible.length;
  }
  return draw;
}

// Distant conifers use a single alpha-tested crown. Nearby boughs occupy
// real radial tiers and cast their own silhouettes onto the snow.
function forest(gl,world,t){
  const grid=72,forestCells=new Map(),rnd=seed(9725);
  const [x0,z0,w,h]=t.bounds;
  const stride=8.5;
  for(let j=z0;j<z0+h;j+=stride){
    for(let i=x0;i<x0+w;i+=stride){
      const x=i+stride*rnd(),z=j+stride*rnd();
      if(world.cover(x,z)<200)continue;
      const alt=world.height(x,z);
      if(alt>2040||abs(x-900)>3250||z>1320)continue;
      const key=floor(x/grid)*1024+floor(z/grid);
      if(!forestCells.has(key))forestCells.set(key,[]);
      const scale=(.57+rnd()*.44)*(.88+.17*sin(x*.047)*cos(z*.057));
      forestCells.get(key).push([x,alt-.48,z,scale*(rnd()<.17?11:25),rnd()*TAU,rnd(),world.height(x,z,true)]);
    }
  }
  const close=[],flat=[];
  function generate(mesh,verts){
    for(const n of [0,1,2,2,3,0])mesh.push(...verts[n]);
  }
  const v=(x,y,z,u,q)=>[x,y,z,u,q];
  generate(flat,[v(-.219,0,0,.001,.999),v(.219,0,0,.499,.999),v(.219,1,0,.499,.001),v(-.219,1,0,.001,.001)]);
  const random=seed(113);
  for(let i=0;i<15;i++){
    const fraction=i/15;
    for(let j=0;j<5;j++){
      const a=j*TAU/5+i*2.39+random()*.46;
      const y=.237+.729*fraction+.038*random();
      const size=(.198-.164*fraction)*(.63+.5*random());
      const drop=(.4+random()*.27)*size;
      const breadth=(.265+random()*.155)*size;
      const p=(s,k,u,q)=>[cos(a)*s*size-sin(a)*k*breadth,y-s*drop-abs(k)*.018,s*sin(a)*size+cos(a)*k*breadth,u,q];
      generate(close,[p(0,-.52,.502,.997),p(0,.52,.998,.997),p(.99,.88,.998,.01),p(.99,-.88,.502,.01)]);
    }
  }
  // Fill the vertical spine, so the crown stays solid when viewed edge-on.
  for(const a of [0,PI/3,PI*2/3])for(let i=0;i<flat.length;i+=5){
    close.push(flat[i]*cos(a)*.83,flat[i+1],flat[i]*sin(a)*.83,-flat[i+3],flat[i+4]);
  }
  function instances(mesh,size){
    const m=new BufferMesh(gl,[3,2],mesh);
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
    if(!origin||abs(origin[0]-ex)+abs(origin[2]-ez)>6||abs(origin[1]-ey)>2)prepare(ex,ey,ez);
    near.clear();far.clear();
    for(const a of shadow?casters:candidates){
      const u=a[0]-ex,v=a[2]-ez,dd=u*u+v*v;
      if(!shadow&&!view.visible(u,v,8))continue;
      if(dd<108*108){
        const r=path.bed(a[0],a[2]);if(r[3]<4.5)continue;
        const y=r[0]-.62;
        if(dd<(shadow?24*24:35*35))near.push([a[0],y,...a.slice(2)]);
        else far.push([a[0],y,...a.slice(2)]);
      }else far.push(a);
    }
    near.draw();far.draw();
    return [near.count,far.count];
  };
}
// OSM outlines give locations, orientation and width. Roofs, shutters,
// cabins, pylons and the appearance of the reservoir are illustrative.
function structures(gl,world,t){
  const rnd=seed(91),items=[],blocks=new Map(),W=170;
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
    const wood=['75452f','67422e','694b3b','50433a','845a43'][floor(rnd()*5)];
    const base=.27*h;
    b.box(p(0,(base-3)*.5,0),[w,base+3,d],'b9b6aa',theta);
    b.material=7;b.box(p(0,(base+h)*.5,0),[w,h-base,d],wood,theta);
    const a=w/2+.63,c=d/2+.85,rise=min(4.6,c*.61);
    for(const k of [-1,1]){
      b.face(p(k*w/2,h,-d/2),p(k*w/2,h,d/2),p(k*w/2,h+rise,0),null,wood);
      b.material=0;
      const roof=(height,col)=>b.face(p(-a,h+height+rise,0),p(a,h+height+rise,0),p(a,h+height-.28,k*c),p(-a,h+height-.28,k*c),col);
      roof(.015,'493c32');roof(.26,'f8faff');
      b.box(p(0,h-.19,k*c),[2*a,.24,.14],'4c3b32',theta);
      for(const r of [-1,1])b.face(p(k*a,h+rise,0),p(k*a,h+rise+.26,0),p(k*a,h-.02,r*c),p(k*a,h-.28,r*c),'e0e6ea');
      const count=min(9,max(1,floor(w/3.6)));
      for(let j=0;j<count;j++){
        const u=(j+.5)*w/count-w*.5,v=(base+h)*.5,q=k*d*.5;
        b.box(p(u,v,q),[1.23,1.51,.12],'392c25',theta);
        b.box(p(u,v,q+k*.078),[1,1.21,.09],rnd()<.17?'c69861':'506774',theta);
        b.box(p(u,v,q+k*.14),[.075,1.24,.05],'362e28',theta);
        b.box(p(u,v-.61,q+k*.15),[1.4,.11,.25],'edf5ff',theta);
      }
      b.box(p(w*.5*k,1.1,0),[.12,3.8,max(1,d*.2)],'352b28',theta);
    }
    b.box(p(w*.19,h+rise,.23*c),[.74,2,.77],'8f8781',theta);
    b.box(p(w*.19,h+rise+1,.23*c),[.9,.2,.85],'423e3d',theta);
  }
  // Prepare building clusters on demand as a camera approaches.
  for(const block of blocks.values()){
    const b={x:block.x,z:block.z,r:W*.85,d:570};
    b.make=()=>{const group=new Sculpt();for(const args of block.items)chalet(group,...args);return group.mesh(gl);};
    items.push(b);
  }
  const reservoir=new Sculpt(),centre=t.lake.reduce(([x,z],p)=>[x+p[0]/t.lake.length,z+p[1]/t.lake.length],[0,0]);
  const level=world.height(...centre)+.41;
  for(let i=1;i<t.lake.length;i++){
    const [x1,z1]=t.lake[i-1],[x2,z2]=t.lake[i];
    reservoir.face([centre[0],level,centre[1]],[x1,level,z1],[x2,level,z2],null,'639bab',8);
    const far=(x,z)=>[x+(x-centre[0])*.065,level+.12,z+(z-centre[1])*.065];
    reservoir.face([x1,level,z1],far(x1,z1),far(x2,z2),[x2,level,z2],'d3e4eb');
  }
  items.push({x:centre[0],z:centre[1],r:44,d:1000,mesh:reservoir.mesh(gl)});
  const tower=(b,at,height)=>{
    // Four tapered, braced uprights with arms for the three-conductor line.
    for(let i=0;i<4;i++){
      const sign=i<2?1:-1,k=i%2?1:-1;
      const corner=(y,a=sign,j=k)=>{
        const radius=.32+1.23*(1-y/height)**2;
        return at(a*radius,y,j*radius);
      };
      b.bar(corner(-1),corner(height),.083,metal,4);
      for(let q=0;q<7;q++){
        const y=height*q/7,v=y+height/7;
        b.bar(corner(y),i%2===0?corner(v,-sign):corner(v,sign,-k),.046,metal,3);
        b.bar(corner(y),i%2===0?corner(y,-sign):corner(y,sign,-k),.046,metal,3);
      }
    }
    for(const [u,y] of [[-3.1,height-3],[3.1,height-3],[0,height]]){
      if(u!==0){b.bar(at(0,y,0),at(u,y,0),.12,metal,5);b.bar(at(0,y+1.08,0),at(u,y,0),.075,metal,4);}
      b.bar(at(u,y,0),at(u,y-.69,0),.119,'333e41');
    }
  };
  t.wires.forEach((list,lineType)=>{
    let prev=null;
    for(let i=0;i<list.length;i++){
      const [x,z,height]=list[i],[x0,z0]=list[max(0,i-1)],[x1,z1]=list[min(i+1,list.length-1)];
      const l=hypot(x0-x1,z0-z1),cx=(z1-z0)/l,cz=(x0-x1)/l;
      const y=world.height(x,z),station=!i||i===list.length-1;
      const h=!lineType?height:(station?5.8:lineType===1?17:13.8);
      const b=new Sculpt();
      const p=(u,v,q)=>[x+cx*u-cz*q,y+v,z+cz*u+cx*q];
      if(!lineType)tower(b,p,h);
      else{
        b.bar(p(0,-2,0),p(0,h-.24,0),.37,metal,10);
        b.bar(p(-3.33,h-.32,0),p(3.33,h-.32,0),.26,post,6);
        for(const sign of [-1,1]){
          b.bar(p(sign*2.7,h,-1.7),p(sign*2.7,h,1.7),.24,metal,6);
          b.bar(p(0,h-2.7,0),p(sign*2.5,h-.2,0),.185,metal,5);
        }
      }
      const offsets=lineType?[[-2.7,0],[2.7,0]]:[[-3.1,-3.69],[3.1,-3.69],[0,-.69]];
      const anchors=offsets.map(([u,f])=>p(u,h+f,0));
      let radius=7;
      if(prev){
        const span=hypot(...sub(anchors[0],prev[0]));
        radius=span;
        for(let cable=0;cable<anchors.length;cable++){
          const a=prev[cable],end=anchors[cable],points=[];
          for(let j=0;j<=12;j++){
            const t=j/12;
            const q=add(mul(a,1-t),mul(end,t));
            const sag=(lineType?.021:.03)*span*4*t*(1-t);
            q[1]=max(q[1]-sag,world.height(q[0],q[2])+(lineType?4.7:8));
            points.push(q);
          }
          b.tube(points,lineType?.054:.034,lineType?'46474a':'59616d',4);
          if(lineType&&span>54){
            const q=points[cable?8:4],theta=Math.atan2(cz,cx);
            b.bar(q,add(q,[0,-1.84,0]),.055,metal);
            if(lineType===1){
              b.box(add(q,[0,-2.36,0]),[1.91,1.31,1.78],'213544',theta);
              b.box(add(q,[0,-3.19,0]),[1.9,.55,1.75],'903839',theta);
              b.box(add(q,[0,-1.72,0]),[1.98,.12,1.83],'c7d3de',theta);
            }else{
              b.box(add(q,[0,-2.1,0]),[3.18,.16,.63],'47454a',theta);
              b.box(add(q,[0,-1.84,0]),[3.15,.59,.13],'33373b',theta);
            }
          }
        }
      }
      prev=anchors;
      items.push({x,z,r:radius,d:850,mesh:b.mesh(gl)});
    }
  });
  return function(view,shadow){
    const [x,,z]=view.eye;
    for(const item of items){
      const u=item.x-x,v=item.z-z;
      if(hypot(u,v)>item.r+(shadow?85:item.d)||(!shadow&&!view.visible(u,v,item.r)))continue;
      if(!item.mesh)item.mesh=item.make();
      item.mesh.draw();
    }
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
  tex(0);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,gl.RED,gl.UNSIGNED_BYTE,world.snow);params(true);
  tex(1);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,gl.RED,gl.UNSIGNED_BYTE,world.pines);params();
  tex(2);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,world.landW,world.landH,0,gl.RED,gl.UNSIGNED_BYTE,world.mask);params();
  const anis=gl.getExtension('EXT_texture_filter_anisotropic');
  if(anis){gl.activeTexture(gl.TEXTURE0);gl.texParameterf(gl.TEXTURE_2D,anis.TEXTURE_MAX_ANISOTROPY_EXT,min(2,gl.getParameter(anis.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));}
  function depth(size){
    const image=tex(3);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,size,size,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
    params(false,true);return image;
  }
  const empty=depth(1),size=896,shadow=depth(size);
  const target=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadow,0);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Depth buffer not available');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  return function pass(active){
    gl.activeTexture(gl.TEXTURE3);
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
window.createRideView=async function(canvas,atlas){
  const t=window.rideTerrain;
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  if(!gl)throw Error('WebGL 2 unavailable');
  const field=await decode(t);
  const useSky=program(gl,skyV,skyF),useGround=program(gl,groundV,groundF);
  const useObject=program(gl,objectV,objectF),useRider=program(gl,objectV,objectF,'#define RIG\n');
  const usePine=program(gl,pineV,pineF);
  const terrain=mountains(gl,field),trees=forest(gl,field,t),village=structures(gl,field,t);
  const cobs=window.makeCobs(gl,{Sculpt,add,sub,mul,norm,cross,clamp,lerp,seed,rgb});
  const pass=installTextures(gl,field);
  const paths=atlas.routes.map(route=>trace(route,field));
  const [a,b]=t.sun.map(x=>x*PI/180);
  const lightDir=[sin(b)*cos(a),sin(a),-cos(b)*cos(a)],lightRight=norm(cross(Y,lightDir)),lightUp=cross(lightDir,lightRight);
  const staticUniforms={snowTex:0,needles:1,coverTex:2,depthTex:3,lightDir,lightRight,lightUp,
    maskScale:[t.bounds[0],t.bounds[1],1/t.bounds[2],1/t.bounds[3]]};
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.depthFunc(gl.LEQUAL);
  const timings=[];
  let last=0,ratio=1,frames=0;
  const stats={frames:0,drawMs:0,trees:[],patches:0,scale:1};
  function render({route=1,metres=0,turn=0,grey=false,yaw=0,pitch=0,reduced=false,active=false,gait=1,forceRatio=0}={}){
    const now=performance.now(), elapsed=now-last;last=now;
    // Keep an upper bound on backing-store size even on a 3x phone.
    const width=canvas.clientWidth||390,height=canvas.clientHeight||460;
    if(active && elapsed<1000&&elapsed>0){
      timings.push(elapsed);
      if(timings.length===8){
        const typical=timings.sort((a,b)=>a-b)[3];
        if(typical>52)ratio=max(.58,ratio*(typical>96?.76:.87));else if(typical<22)ratio=min(1.,ratio*1.065);
        timings.length=0;
      }
    }
    const scale=forceRatio||min(max(active?1:1.55,window.devicePixelRatio||1),1.7,sqrt(1000000/width/height))*(active?ratio:1);
    const w=max(2,Math.round(width*scale)),h=max(2,Math.round(height*scale));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const aspect=w/h, fov=clamp(1.37-.231*aspect,.89,1.25);
    const zoom=1/Math.tan(fov*.5);
    const path=paths[route];
    const rider=place(path,metres,turn);
    const oscillate=reduced?0:gait,phase=TAU*metres/1.53;
    const eye=add(mul(rider.side,.09),add(add(rider.p,[0,2.4+oscillate*(sin(phase*2+.56)*.021+.004*cos(phase*4)),0]),
      mul(rider.side,.03*sin(phase)*oscillate)));
    const look=rider.yaw+yaw-.036+oscillate*.006*sin(phase-.9);
    const angle=clamp(-.137+pitch+.62*Math.asin(clamp(rider.grade,-.53,.53))+oscillate*.005*cos(phase*2),-1.19,1.12);
    const camFwd=[sin(look)*cos(angle),sin(angle),-cos(look)*cos(angle)];
    const horizontal=[sin(look),0,-cos(look)],level=[cos(look),0,sin(look)];
    const camRight=norm(add(level,mul(cross(level,camFwd),oscillate*.008*sin(phase))));
    const camUp=cross(camRight,camFwd);
    const alpha=min(PI/2-.01,Math.atan(aspect/zoom)+.13+.5*abs(angle)),ca=cos(alpha),sa=sin(alpha);
    const visible=(u,v,r)=>abs(u*level[0]+v*level[2])*ca-(u*horizontal[0]+v*horizontal[2])*sa<r+3;
    const view={eye,camFwd,camUp,camRight,visible,low:active&&ratio<.87,lens:[zoom/aspect,zoom],lightCentre:add(rider.p,mul(horizontal,9))};
    const sun=field.height(eye[0],eye[2],true);
    const common={...staticUniforms,...view,grey:grey?1:0,localSun:sun,shadowPass:false};
    const instances=cobs.pose(metres,(offset)=>place(path,metres+offset,turn,true),path,ease(gait));
    function scene(shadows){
      common.shadowPass=shadows;
      pass(shadows);
      if(!shadows){
        gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(null);useSky(common);gl.drawArrays(gl.TRIANGLES,0,3);
        gl.enable(gl.DEPTH_TEST);
        useGround(common);stats.patches=terrain(path,view);
      }
      useObject(common);village(view,shadows);
      let triangles=0;
      for(const ride of instances){
        useRider({...common,joints:ride.matrix,horseId:ride.id});
        // Only the neck and head can enter the normal forward view. The whole
        // rider and horse still cast a shadow. Use a simpler rig for shadows.
        const mesh=shadows||view.low?ride.simple:ride.full;
        const count=ride.id!==3||shadows?mesh.count:(abs(yaw)<.9&&pitch>-.38?mesh.head:mesh.horse);
        mesh.draw(count);
        triangles+=count/3;
      }
      stats[shadows?'shadowTriangles':'actorTriangles']=triangles;
      usePine(common);
      const counts=trees(path,view,shadows);if(!shadows)stats.trees=counts;
    }
    if(!grey)scene(true);
    scene(false);
    stats.drawMs=performance.now()-now;stats.scale=scale;stats.frames=++frames;
    stats.size=[w,h];if(grey)stats.shadowTriangles=0;
    return stats;
  }
  return {render,stats,gl};
};
})();
