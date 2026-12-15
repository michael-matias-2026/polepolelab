import * as T from './vendor/three.module.min.js';
import {corridor,surface} from './simulation.js';
import {tangent,clamp,dist} from './geo.js';
import {air} from './terrain.js';
import {randomStream} from './instances.js';

// Everything here is scenery. Clearance is measured against every nearby
// sampled line, including other runs meeting this one, and actual stations.
function surroundings(view){
  const lanes=new Map(),terminals=[];
  const cell=(x,z)=>Math.floor(x/64)*1000+Math.floor(z/64);
  for(const f of view.world.features){
    for(const p of f.path){
      const key=cell(p.x,p.z);
      if(!lanes.has(key))lanes.set(key,[]);
      lanes.get(key).push({x:p.x,z:p.z,r:f.lift?6:(f.width||30)*.5,id:f.id});
    }
    if(f.lift&&f.lift!=='zip_line'&&!f.clipped)terminals.push(f.start,f.end);
  }
  function occupied(x,z,r,except){
    const base=cell(x,z);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const group=lanes.get(base+i*1000+j);
      if(!group)continue;
      for(const p of group){
        if(p.id!==except&&(p.x-x)**2+(p.z-z)**2<(r+p.r)**2)return true;
      }
    }
    return false;
  }
  function woodland(x,z){
    const base=Math.floor(x/192)*1000+Math.floor(z/192);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const cell=view.woods.trees.cells.get(base+i*1000+j);
      if(!cell)continue;
      for(const p of cell.items){
        if((p.x-x)**2+(p.z-z)**2<14**2)return true;
      }
    }
    return false;
  }
  return {occupied,woodland,terminals};
}

function rock(batch,p,r,rand){
  const dark=[0x495968,0x697582,0x718496,0x647585,0x565e68];
  const n=7,ring=[];
  for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n,u=Math.sin(a)*r*(.8+rand()*.41),v=Math.cos(a)*r;
    const h=(.38+rand()*.23)*r;
    ring.push([[p.x+u,p.y-r,p.z+v],[p.x+u*.88,p.y+h,p.z+.86*v],[p.x+u*.67,p.y+h+.19*r,p.z+v*.66]]);
  }
  for(let i=0;i<n;i++){
    const [a,b,c]=ring[i],[d,e,f]=ring[(i+1)%n];
    batch.face(dark[Math.floor(rand()*5)],a,b,e,d);
    batch.face(i>3?0xd4e0ed:0x9caec2,b,c,f,e);
    batch.face(i>3?0xf0f3f5:0xceddec,c,f,[p.x,p.y+r*.96,p.z]);
  }
}

function fencing(group,atmos,spans){
  if(!spans.length)return;
  const pos=[],uv=[],idx=[];
  for(const [a,b] of spans){
    const length=dist(a,b);
    for(let k=0;k<=4;k++){
      const t=k*.25,h=.15*Math.sin(t*Math.PI);
      const x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t,z=a.z+(b.z-a.z)*t;
      const i=pos.length/3;
      pos.push(x,y+.27-h,z,x,y+1.4-h,z);
      uv.push(length*t,0,length*t,1.);
      if(k)idx.push(i-2,i-1,i,i,i-1,i+1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  const mat=new T.ShaderMaterial({
    uniforms:atmos,transparent:true,side:T.DoubleSide,depthWrite:false,
    vertexShader:`
      varying vec3 worldPos;
      varying vec2 net;
      void main(){
        net=uv;worldPos=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      ${air}
      varying vec2 net;
      void main(){
        vec2 mesh=net*vec2(8.,10.);
        vec2 f=abs(fract(mesh)-.5);
        float rope=max(f.x,f.y);
        float edge=smoothstep(.43,.45,abs(net.y-.5));
        float strands=mix(smoothstep(.417,.47,rope),.38,smoothstep(.12,.46,length(fwidth(mesh))));
        gl_FragColor=vec4(aerial(vec3(.94,.277,.121)),max(edge,.08+.87*strands));
      }`
  });
  mat.forceSinglePass=true;
  group.add(new T.Mesh(geo,mat));
}

export function verge(group,view,run,posts,ink){
  const {height,line,width,total,f}=run;
  const half=width*.5,rand=randomStream(5343+f.id);
  const {occupied,woodland,terminals}=view.verge??=surroundings(view);
  const casts=run.casts=[],spans=[];
  const graded=['green','blue','red','black'].includes(f.grade);
  const natural=graded&&f.kind==='downhill'&&!f.deck&&!f.area&&width>=12;
  const point=(s,lateral)=>corridor(line,s,width,height,lateral);
  for(const side of [-1,1]){
    // Reflective collars can be read from either direction. A broader padded
    // top replaces the old occasional square marker. No invented numbers.
    for(let s=6,j=0;s<total;s+=graded?19:28,j++){
      const p=point(s,side*(half+.3)),{x,y,z}=p;
      const h=2.19+.23*rand();
      posts.block(x,y,z,.114,h,.114,0,ink,0,-.52);
      posts.block(x,y+h-.59,z,.129,.19,.129,0,0xf1f4ef);
      posts.block(x,y+h-.28,z,.14,.23,.14,0,ink);
      posts.block(x,y+h-.05,z,.137,.075,.137,0,0xf9fcf6);
      if(j%3===0){
        const dir=tangent(line,s,12);
        posts.block(x,y+h-.45,z,.304,.42,.14,Math.atan2(-dir.x,-dir.z),ink);
      }
      casts.push({...p,r:.122,h});
    }
    if(!natural)continue;
    let last=null,fence=null;
    for(let s=4;s<total-4;s+=3.8){
      const p=point(s,side*(half+1.5));
      const terminal=terminals.some(t=>Math.abs(p.y-t.y)<25&&(p.x-t.x)**2+(p.z-t.z)**2<59**2);
      const free=!occupied(p.x,p.z,1,f.id);
      if(terminal&&free){
        if(fence&&dist(p,fence)<5){
          spans.push([fence,p]);
          for(const q of [fence,p]){
            if(q.pole)continue;
            posts.block(q.x,q.y,q.z,.125,1.71,.125,0,0xef5623,0,-.42);
            posts.block(q.x,q.y+1.63,q.z,.132,.095,.132,0,0xfffcf4);
            casts.push({...q,r:.124,h:1.75});
            q.pole=true;
          }
        }
        fence=p;
      }else fence=null;
      // Soft-packed berms outside the riding surface. Split the strip at
      // crossings and switchbacks so it cannot make a barrier over a piste.
      const rise=free&&!terminal?.14+rand()*.55:-.32;
      const lip=point(s,side*(half+.12+rand()*.39));
      const out=point(s,side*(half+3+rand()*1.5));
      const ridge=[[lip.x,lip.y-.17,lip.z],[p.x,p.y+rise,p.z],[out.x,out.y-.2,out.z]];
      if(last&&Math.hypot(last[1][0]-p.x,last[1][2]-p.z)<6){
        const sun=(p.x-lip.x)-.32*(p.z-lip.z);
        const top=sun>0?0xe9eff5:0xbacde0;
        posts.face(top,last[0],last[1],ridge[1],ridge[0]);
        posts.face(sun>0?0xc1cfde:0xe9eef4,last[1],last[2],ridge[2],ridge[1]);
      }
      last=ridge;
      if(terminal||!free)continue;
      const a=point(s+rand()*2,side*(half+4.4+rand()*9.7));
      const wooded=woodland(a.x,a.z);
      if(wooded && rand()<.62 && !occupied(a.x,a.z,3)){
        const h=4.8+rand()*8.9;
        view.woods.companions.add(a.x,a.y,a.z,[a.x,a.y-.22,a.z,h]);
      }
      if(rand()<(wooded?.29:.12)&&!occupied(out.x,out.z,1.9)){
        const r=.49+rand()*1.12;
        rock(posts,out,r,rand);
        casts.push({...out,h:r,r:r*1.7});
        if(rand()<.7){
          const x=out.x+r,z=out.z+.34*r;
          rock(posts,{x,z,y:surface(height,x,z)},r*.54,rand);
        }
      }
    }
  }
  fencing(group,view.atmos,spans);
}
