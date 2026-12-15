import * as T from './vendor/three.module.min.js';
import {clamp} from './geo.js';

// Union the projected limb silhouettes into a small single-channel shadow
// mask. The receiver follows the DEM, including across triangle boundaries.
// Using one coverage value prevents doubled darkness at bending joints.
export function silhouette(root){
  const n=112,width=5.8,px=n/width;
  const data=new Uint8Array(n*n);
  const texture=new T.DataTexture(data,n,n,T.RedFormat);
  texture.minFilter=texture.magFilter=T.LinearFilter;
  const geo=new T.PlaneGeometry(width,width,12,12);
  const receiver=new T.Mesh(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,
    uniforms:{shade:{value:texture}},
    vertexShader:`
      varying vec2 uv0;
      void main(){
        uv0=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 uv0;
      uniform sampler2D shade;
      void main(){
        float a=texture2D(shade,uv0).r;
        gl_FragColor=vec4(.132,.24,.374,a*.56);
      }`
  }));
  receiver.frustumCulled=false;
  receiver.renderOrder=7;
  root.add(receiver);
  const centre=new T.Vector3(),offset=new T.Vector3();
  let length;
  function start(ground,visible=true){
    receiver.visible=visible;
    if(!visible)return;
    data.fill(0);
    const {x,y,z}=root.position;
    length=1/clamp(.72+(ground(x+1.902,z-.616)-ground(x,z))*.5,.47,1.56);
    centre.set(x+length*.87,y,z-length*.28);
    const {position,uv}=geo.attributes;
    for(let i=0;i<position.count;i++){
      const a=centre.x+(uv.getX(i)-.5)*width,b=centre.z+(.5-uv.getY(i))*width;
      position.setXYZ(i,a,ground(a,b)+.009,b);
    }
    position.needsUpdate=true;
    texture.needsUpdate=true;
  }
  function project(p,contact){
    offset.copy(p).applyQuaternion(root.quaternion);
    const t=contact?0:Math.max(0,offset.y)*length;
    return [(root.position.x-centre.x+offset.x+.951*t)*px+n*.5,
      (centre.z-root.position.z-offset.z+.308*t)*px+n*.5];
  }
  function stroke(a,b,r,opacity=.59,blur=.083,contact=false){
    if(!receiver.visible)return;
    const [x,y]=project(a,contact),[u,v]=project(b,contact);
    const d=u-x,e=v-y,len=Math.max(1.e-5,d*d+e*e);
    const w=(r+blur)*px,aa=1/(blur*px*1.78);
    const top=Math.max(0,Math.floor(Math.min(y,v)-w)),bottom=Math.min(n,Math.ceil(Math.max(y,v)+w));
    const left=Math.max(0,Math.floor(Math.min(x,u)-w)),right=Math.min(n,Math.ceil(Math.max(x,u)+w));
    for(let i=top;i<bottom;i++)for(let j=left;j<right;j++){
      const dx=j+.5-x,dy=i+.5-y;
      const t=clamp((dx*d+dy*e)/len,0,1);
      const f=clamp((w-Math.sqrt((dx-d*t)**2+(dy-e*t)**2))*aa,0,1);
      const k=i*n+j;
      data[k]=Math.max(data[k],255*opacity*f*f*(3-2*f));
    }
  }
  return {start,stroke};
}
