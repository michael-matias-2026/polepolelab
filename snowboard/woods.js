import * as T from './vendor/three.module.min.js';
import {clamp} from './geo.js';
import {air} from './terrain.js';
import {population,randomStream} from './instances.js';

// Four deterministic studies of a whole fir, a bough viewed from above and
// its hanging tips viewed from the side. Cut-outs leave air between shoots.
// The close trees fold these sprays over a 3D skeleton, not a row of cones.
function foliage(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const g=canvas.getContext('2d'),rand=randomStream(32517),crumb=randomStream(78231);
  const stroke=(x,y,u,v,w,color)=>{
    g.strokeStyle=color;g.lineWidth=w;
    g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
  };
  const needles=['#203939','#284744','#2c4a44','#345650','#395a52','#46665b','#527066'];
  const ice=['#78929e','#9baeb7','#c3d2d7','#e8f1ee','#fcfcf6'];
  const pick=a=>a[Math.floor(rand()*a.length)];
  g.lineCap='round';
  // A spray of needles, with broken cushions of snow on the sunward face.
  function shoot(x,y,dx,dy,w,snow){
    const len=Math.max(1,Math.hypot(dx,dy));
    const a=dx/len,b=dy/len;
    stroke(x,y,x+dx,y+dy,w*.56,needles[1]);
    for(let i=0;i<14;i++){
      const t=rand(),s=i%2?1:-1;
      const d=(.25+rand()*.63)*(1-t*.4)*w*s;
      const u=x+t*dx,v=y+t*dy;
      stroke(u,v,u+a*w*.67-b*d,v+b*w*.67+a*d,w*(.1+rand()*.25),pick(needles));
    }
    if(!snow)return;
    const end=.55+rand()*.4;
    for(let i=0;i<6;i++){
      const t=i*.16*end;
      const u=x+dx*t,v=y+dy*t-w*(.1+rand()*.21);
      const r=w*(.5+rand()*.29)*(1-t*.53);
      stroke(u,v,u+dx*.17,v+dy*.17,r*1.34,ice[0]);
      stroke(u,v-r*.34,u+dx*.17,v+dy*.17-r*.38,r,ice[2+(i%2)]);
      if(rand()>.15)stroke(u,v-r*.6,u+dx*.1,v+dy*.09-r*.6,r*.47,ice[3+Math.floor(rand()*2)]);
    }
  }
  for(let k=0;k<4;k++){
    const frost=[.27,.53,.73,.39][k];
    g.save();g.translate(k*256,0);
    // Seen from tens to thousands of metres away.
    stroke(128,502,128,16,6,'#534942');
    for(let row=0;row<25;row++){
      const y=428-row*16.5;
      const w=(y/440)**.86*(91+rand()*19);
      for(const s of [-1,1]){
        const len=w*(.7+rand()*.33),fall=(.4+rand()*.45)*len;
        const top=y-8+rand()*15;
        stroke(128,top,128+len*s,top+fall,4,needles[0]);
        for(let i=0;i<11;i++){
          const t=i/11,lt=len*(.12+rand()*.21)+2.5;
          const x=128+s*len*t,h=top+fall*(.72*t+.28*t*t);
          const shade=t>.24&&rand()<frost*(s<0?.94:1.13);
          shoot(x,h,s*lt*.45,lt*(1.1-t*.62),1+len*.052,shade);
        }
      }
      for(let j=0;j<7;j++){
        const s=(rand()-.5)*1.1;
        shoot(128+w*.62*s,y+rand()*12,s*w*.31,w*(.23+rand()*.42),2+w*.068,rand()<frost*.67);
      }
    }
    shoot(128,39,0,-32,4,true);
    g.translate(0,512);
    stroke(5,128,244,128,7,'#374138');
    for(let j=0;j<40;j++){
      const u=j/40,wave=Math.sin(Math.PI*(.1+u*.88));
      for(const s of [-1,1]){
        const reach=(.46+.47*rand())*wave*(1.2-.55*u);
        const x=5+212*u,y=128+5*Math.sin(20*u);
        const dx=(33+65*reach)*(1-.59*u),dy=105*s*reach;
        stroke(x,y,x+dx,y+dy,5,needles[1]);
        const cap=rand()<frost;
        for(let n=0;n<6;n++){
          const t=n/6;
          shoot(x+dx*t,y+dy*t,13+rand()*10,dy*.16+s*rand()*13,5+rand()*8,cap&&rand()>.21);
        }
      }
    }
    shoot(209,128,31,0,9,rand()<frost);
    // Cushions straddle twig junctions. Their dark lower rims keep snow
    // distinct even on boughs seen against a white hillside.
    function pillow(x,y,dx,dy,w){
      stroke(x,y,x+dx,y+dy,w*1.36,'#506c77');
      stroke(x,y-2,x+dx,y+dy-2,w*1.12,'#9bafba');
      for(let j=0;j<7;j++){
        const t=j/7;
        const u=x+t*dx+(crumb()-.5)*w*.36,v=y+t*dy-4+(crumb()-.54)*w*.34;
        const size=w*(.62+crumb()*.46)*(1-t*.37);
        stroke(u,v,u+dx*.21,v+dy*.21,size,'#cbdce2');
        stroke(u,v-size*.24,u+dx*.17,v+dy*.15-size*.22,size*.64,'#e1e9e9');
        if(crumb()>.28)stroke(u,v-size*.4,u+dx*.13,v+dy*.09-size*.4,size*.30,'#f6fcf5');
      }
    }
    for(let i=0;i<8+k*3;i++){
      const t=rand(),s=i%2?1:-1;
      const x=38+151*t,y=128+s*rand()*(40-15*t);
      const dx=16+rand()*22,dy=s*(19+rand()*23)*(1-.66*t);
      if(rand()<frost+.20)pillow(x,y,dx,dy,13+rand()*16);
    }
    for(let i=0;i<4;i++)pillow(37+39*i,128+rand()*11,22+rand()*30,rand()*8-4,10+rand()*18);
    g.translate(0,256);
    // Secondary sprays hanging from the spine. They break up the silhouette
    // when the eye is level with a branch and the upper texture is edge-on.
    for(let j=0;j<48;j++){
      const t=j/48,x=6+222*t,y=18+12*Math.sin(8*t);
      const len=(.45+rand()*.55)*(216-153*t);
      stroke(x,y,x+.11*len,y+len,8,needles[1]);
      for(let n=0;n<9;n++){
        const u=n/9;
        shoot(x+len*.11*u,y+u*len,(rand()-.24)*24,14+rand()*20,6+rand()*9,n<3&&rand()<frost);
      }
    }
    for(let i=0;i<15;i++){
      const x=17+i*14;
      if(rand()<frost+.25)pillow(x,23+rand()*18,16,5+rand()*13,13+rand()*16);
    }
    g.restore();
  }
  const map=new T.CanvasTexture(canvas);
  map.flipY=false;map.premultiplyAlpha=true;
  return map;
}

function fir(level){
  const pos=[],uv=[],light=[],index=[],rand=randomStream(1876);
  function vertex(x,y,z,u,v,kind,lit){
    pos.push(x,y,z);uv.push(u,v);light.push(kind,lit);
    return pos.length/3-1;
  }
  const quad=(i,j,k,l)=>index.push(i,j,k,i,k,l);
  const tau=Math.PI*2;
  if(level<2){
    // A fluted trunk, buried at the feet and tapering inside the crown.
    for(let i=0;i<8;i++){
      const rim=(j,t)=>{
        const a=tau*j/8,r=t?.004:.014+(j%2)*.002;
        return vertex(Math.cos(a)*r,t?1.005:-.14,Math.sin(a)*r,0,0,-1,.74+rand()*.42);
      };
      quad(rim(i,0),rim(i+1,0),rim(i+1,1),rim(i,1));
    }
    const count=level?13:18;
    for(let row=0;row<count;row++){
      const u=row/(count-1),t=u*(1.32-.32*u),y=.205+.799*t;
      const n=Math.floor((level?9:12)-t*5);
      for(let j=0;j<n;j++){
        const a=tau*(j+rand()*.46)/n+row*2.39,c=Math.cos(a),s=Math.sin(a);
        const x0=(rand()-.5)*.014*(1-.83*t),root=y+(rand()-.5)*(.043-.029*t*t);
        const r=(.216+rand()*.064)*Math.pow(1-t*.941,.774);
        const w=r*(.418+.23*rand()),sag=r*(.325+rand()*.39);
        const roll=(rand()-.5)*.58,column=Math.floor(rand()*4);
        const brightness=.82+rand()*.23;
        const point=(u,v,hanging=false)=>{
          const length=r*u;
          const side=hanging?0:v*w;
          const drop=sag*(.21*u+.79*Math.sin(u*1.83));
          const h=root-drop+(hanging?-v*r*.37:(roll*v-v*v)*w*.46);
          return vertex(length*c-side*s+x0,h,length*s+side*c,
            (column+.008+u*.984)/4,(hanging?.75:.50)+.002+(hanging?v:v*.5+.5)*.246,
            hanging?1:0,brightness*(.48+.55*u)*(hanging?.76:1));
        };
        let row0;
        const sections=level?2:3;
        for(let l=0;l<=sections;l++){
          const u=l/sections;
          const verts=[point(u,-1),point(u,0),point(u,1),point(u,0,true),point(u,1,true)];
          if(row0)for(const m of [0,1,3])quad(row0[m],verts[m],verts[m+1],row0[m+1]);
          row0=verts;
        }
      }
    }
  }else{
    const sheets=level===2?3:1;
    for(let i=0;i<sheets;i++){
      const a=i*Math.PI/sheets,c=Math.cos(a),s=Math.sin(a);
      const point=(side,h)=>vertex(side*.262*c,h,side*.262*s,
        (side+1)*.49+.01,(1-h)*.49+.005,2,1);
      quad(point(-1,0),point(1,0),point(1,1),point(-1,1));
    }
  }
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('light',new T.Float32BufferAttribute(light,2));
  g.setIndex(index);
  return g;
}

function leafMaterial(atmos,map,far){
  return new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{...atmos,needles:{value:map}},
    vertexShader:`
      attribute vec4 tree;
      attribute vec2 light;
      varying vec3 worldPos,shade;
      varying vec2 leaf;
      varying float part,frost;
      void main(){
        float rnd=fract(tree.w*21.391);
        float seed=fract(tree.x*.373+tree.z*.79);
        vec3 p=position;
        part=light.x;
        leaf=uv;
        float tall=smoothstep(1440.,2080.,tree.y);
        float a=rnd*6.283;
        vec2 axis=vec2(cos(a),sin(a));
        vec2 ortho=vec2(-axis.y,axis.x);
        if(part>1.5){
          leaf.x=(uv.x+floor(seed*4.))*.25;
        }else if(part>-.5){
          leaf.x=fract(uv.x+.25*floor(seed*4.));
          // Separate individual sprays even between neighbours of equal height.
          float j=sin(28.*position.y+12.*seed);
          p.y+=.072*j*length(p.xz);
        }
        p.xz*=.79+.41*seed;
        ${far?`
          vec3 ray=normalize(cameraPosition-tree.xyz);
          vec2 right=normalize(vec2(ray.z,-ray.x)+.0001);
          p.xz=p.x*right;
          // Foreshorten into a small crown in the overhead map.
          p.xz+=ray.xz*(.09*p.y);
          p.xz-=vec2(-right.y,right.x)*(.37*(p.y-.50)*smoothstep(.75,1.,ray.y));
        `:`p.xz=mat2(axis,ortho)*p.xz;`}
        p.xz+=ortho*(rnd-.5)*.127*p.y*p.y;
        float sun=dot(normalize(p.xz+vec2(.0001)),vec2(-.951,.308));
        float dir=part>1.5?.91+.14*sun:.995+.24*sun;
        float lit=dir*light.y*mix(.921,1.13,smoothstep(.04,.77,p.y));
        shade=vec3(.88+seed*.19,.93+fract(seed*7.)*.14,1.05-.12*seed)*lit;
        frost=.76+tall*.15+rnd*.19;
        worldPos=tree.xyz+p*tree.w;
        gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);
      }`,
    fragmentShader:`
      ${air}
      varying vec3 shade;
      varying vec2 leaf;
      varying float part,frost;
      uniform sampler2D needles;
      void main(){
        vec4 sampleLeaf=texture2D(needles,leaf);
        vec3 c;
        if(part<-.5){
          float bark=sin(worldPos.x*41.+worldPos.z*85.+sin(worldPos.y*3.));
          c=vec3(.35,.265,.215)+.042*bark;
        }else{
          if(sampleLeaf.a<.32)discard;
          c=sampleLeaf.rgb/max(.25,sampleLeaf.a);
          float snow=smoothstep(.41,.78,c.r);
          // Snow collects on top. Keep the undersides of exposed sprays dark.
          float under=part<.5 && gl_FrontFacing ? .32:0.;
          c=mix(c*vec3(.91,.97,.99),c*vec3(.96,.99,1.04)*frost,snow);
          c=mix(c,vec3(.12,.225,.23),under*snow);
          if(part<1.5){
            // Fine broken light between snow clumps, especially on the
            // near boughs where a silhouette is many pixels across.
            float fleck=sin(31.*worldPos.x+61.*worldPos.z+sin(worldPos.y*37.));
            c+=snow*vec3(.208,.216,.239)+.043*fleck;
          }
        }
        c=c*shade+vec3(.022,.033,.052);
        gl_FragColor=vec4(aerial(c),1.);
      }`
  });
}

export function forest(scene,world,bytes,atmos){
  const atlas=foliage(),material=leafMaterial(atmos,atlas,false);
  const coords=new Int16Array(bytes),size=coords.length/2;
  const models=[120,310,3800,size].map((capacity,i)=>({
    geometry:fir(i),material:i===3?leafMaterial(atmos,atlas,true):material,capacity
  }));
  const trees=population(scene,models,{tree:4});
  const rand=randomStream(4268);
  for(let i=0;i<coords.length;i+=2){
    const x=coords[i]*.5,z=coords[i+1]*.5,y=world.height(x,z);
    const h=(10.2+rand()*12.6)*clamp((2220-y)/490,.5,1);
    trees.add(x,y,z,[x,y-.31,z,h]);
  }
  // Companion saplings are scoped to a course and excluded from its width.
  const companions=population(scene,models.slice(1,3).map((m,i)=>({
    geometry:fir(i+1),material,capacity:i?1400:90
  })),{tree:4});
  function update(camera,low){
    trees.update(camera,low?[68,132,410,5900]:[112,214,650,6800]);
    companions.update(camera,low?[60,245]:[110,385]);
  }
  return {update,trees,companions};
}
