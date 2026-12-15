import * as T from './vendor/three.module.min.js';
import {air} from './terrain.js';
import {population} from './instances.js';

// Instance shape.w is a zero-based footprint index, or -(terminal+1) for
// an existing lift station. They share the same draws and distance cutoffs.
// Template axes are half-width, ridge rise and half-depth. Offsets in metres
// give the snow, eaves, rails and chimney a consistent thickness on all lots.
function chalet(detail){
  const pos=[],extras=[],idx=[];
  function face(kind,...points){
    const first=pos.length/3;
    for(const [x,y,z,dx=0,dy=0,dz=0] of points){
      pos.push(x,y,z);
      extras.push(dx,dy,dz,kind);
    }
    idx.push(first,first+1,first+2);
    if(points.length===4)idx.push(first,first+2,first+3);
  }
  for(const s of [-1,1]){
    const wall=s>0?0:1,end=s>0?2:3;
    face(wall,[-1,-1,s],[1,-1,s],[1,0,s],[-1,0,s]);
    face(end,[s,-1,-1],[s,-1,1],[s,0,1],[s,0,-1]);
    face(end,[s,0,-1],[s,0,1],[s,1,0]);
    const e=(sign,h)=>[sign,0,s,sign*.68,h,s*.65];
    const r=(sign,h)=>[sign,1,0,sign*.68,h,0];
    face(s>0?4:5,e(-1,.03),e(1,.03),r(1,.31),r(-1,.31));
    if(detail===2)continue;
    face(6,e(-1,-.38),e(1,-.38),e(1,.03),e(-1,.03));
    face(7,e(-1,-.12),e(1,-.12),e(1,.03),e(-1,.03));
    for(const j of [-1,1]){
      face(6,e(j,-.38),r(j,-.11),r(j,.31),e(j,.03));
      face(7,e(j,-.16),r(j,.12),r(j,.31),e(j,.03));
    }
    if(detail)continue;
    face(6,e(-1,-.38),e(1,-.38),r(1,-.11),r(-1,-.11));
    // Align the top-floor balcony with the actual eaves, including on an
    // apartment block with more than two storeys. Small sheds have none.
    const edge=(x,h,d)=>[x*.89,0,s,0,h,s*d];
    for(const [k,h0,h1] of [[8,-.17,.06],[9,.06,.87],[8,.87,.96],[10,.96,1.025]]){
      face(k,edge(-1,h0,1.06),edge(1,h0,1.06),edge(1,h1,1.06),edge(-1,h1,1.06));
      for(const j of [-1,1])face(k,edge(j,h0,0),edge(j,h0,1.06),edge(j,h1,1.06),edge(j,h1,0));
    }
    face(8,edge(-1,.06,0),edge(1,.06,0),edge(1,.06,1.06),edge(-1,.06,1.06));
  }
  if(detail<2){
    // Chimney stack and cap.
    const corner=(a,b,h,r)=>[.53,1,.29,a*r,h,b*r];
    for(const [k,lo,hi,r] of [[11,-1.7,.96,.32],[12,.96,1.1,.42],[13,1.1,1.23,.43]]){
      for(const s of [-1,1]){
        face(k,corner(-1,s,lo,r),corner(1,s,lo,r),corner(1,s,hi,r),corner(-1,s,hi,r));
        face(k,corner(s,-1,lo,r),corner(s,1,lo,r),corner(s,1,hi,r),corner(s,-1,hi,r));
      }
    }
    face(13,...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z])=>corner(x,z,1.23,.43)));
  }
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('trim',new T.Float32BufferAttribute(extras,4));
  geo.setIndex(idx);
  return geo;
}

function timber(atmos,noise){
  return new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{...atmos,noiseMap:{value:noise}},
    vertexShader:`
      attribute vec4 house,shape,trim;
      varying vec3 worldPos,wallPos;
      varying vec4 size;
      varying vec3 facade;
      void main(){
        float w=shape.x,d=shape.y,h=shape.z,kind=trim.w;
        bool station=shape.w<0.;
        float rise=station?h*(1.2/7.):min(4.5,d*.51);
        float floorHt=h/max(1.,floor(h/3.+.5));
        float bottom=station?-6.:-min(16.,max(w,d)*.82);
        vec3 p=vec3(position.x*w,position.y<0.?bottom:h+position.y*rise,position.z*d);
        p+=trim.xyz*(station?h/7.:1.);
        if(kind>7.5&&kind<10.5){
          p.y-=floorHt;
          if(w<3.||h<5.||d<2.)p=vec3(0.);
        }
        if(station&&kind>7.5)p=vec3(0.);
        float c=cos(house.w),s=sin(house.w);
        vec2 axis=vec2(c,s),side=vec2(-s,c);
        vec2 sun=vec2(-.951,.308);
        float light=dot(side,sun);
        if(kind==1.||kind==5.)light=-light;
        if(kind==2.||kind==3.)light=dot(axis,sun)*(kind==2.?1.:-1.);
        if(kind>5.5)light=dot(normalize(p.xz+vec2(.01)),vec2(dot(axis,sun),dot(side,sun)));
        facade=vec3(kind,light,station?-1.:fract(shape.w*.61803));
        size=vec4(w,d,h,floorHt);
        wallPos=p;
        p.xz=mat2(axis,side)*p.xz;
        worldPos=house.xyz+p;
        gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);
      }`,
    fragmentShader:`
      ${air}
      varying vec3 wallPos,facade;
      varying vec4 size;
      uniform sampler2D noiseMap;
      float hash(float x){return fract(sin(x*42.148)*732.29);}
      float box(vec2 point,vec2 span,float edge){
        vec2 a=abs(point)-span;
        return 1.-smoothstep(-edge,edge,max(a.x,a.y));
      }
      // Cladding and steel-framed panes on the existing terminal boxes.
      // Keep the amber fascia and broad dark roofline used on the map.
      vec3 terminal(vec2 p,bool end,float d){
        vec3 steel=vec3(.185,.241,.287);
        vec3 trim=vec3(.425,.525,.57);
        vec3 ink=vec3(.083,.138,.179);
        float w=end?5.:9.;
        float x=p.x,y=p.y;
        vec3 c=mix(vec3(.412,.408,.387),steel,smoothstep(.15,.43,y));
        float aa=clamp(fwidth(x)+fwidth(y),.018,.39)*.5;
        float bay=end?4.1:2.765;
        float post=abs(fract(x/bay+.5)-.5)*bay;
        if(abs(x)<w-.44 && y>.44 && y<5.12){
          if(end){
            // Two recessed bays at the ends, aligned with the cable.
            c=mix(ink,steel,.14+.32*smoothstep(.75,2.,y));
            if(post<.28)c=trim;
            if(y>4.5)c=steel;
            if(y>4.77)c=ink;
          }else{
            float centre=abs(mod(x,bay)-bay*.5);
            vec2 pane=vec2(centre,y-3.13);
            float light=smoothstep(-1.3,1.52,pane.y);
            vec3 glass=mix(vec3(.145,.213,.274),vec3(.607,.743,.825),light);
            glass+=.06*step(-.13,abs(x)*.079-.32-pane.y);
            c=mix(c,glass,box(pane,vec2(bay*.5-.104,1.596),aa));
            if(centre<.046||abs(pane.y)<.064)c=ink;
            if(abs(y-1.42)<.067)c=vec3(.795,.843,.883);
            if(post<.093)c=trim;
          }
        }
        if(y>4.99&&y<5.82)c=mix(vec3(.758,.35,.12),vec3(.96,.647,.282),smoothstep(5.,5.63,y));
        if(y>5.82&&y<6.){
          c=vec3(.81,.825,.833);
        }else if(y>6.){
          c=mix(steel,ink,smoothstep(6.32,7.19,y));
          if(fract(x*2.)<.08&&d<160.)c*=.75;
        }
        if(abs(x)>w-.24)c=trim*.7;
        return c;
      }
      void main(){
        float kind=facade.x,face=facade.y,key=facade.z;
        float d=distance(cameraPosition,worldPos),v=wallPos.y;
        float sun=smoothstep(-.4,.91,face);
        vec3 shade=mix(vec3(.66,.723,.836),vec3(1.02,.985,.942),sun);
        vec3 wood=mix(vec3(.32,.213,.16),vec3(.60,.417,.312),max(0.,key));
        vec3 beam=wood*.55+vec3(.035,.024,.021);
        vec3 c=beam;
        if(kind<3.5&&key<0.){
          c=terminal(vec2(kind>1.5?wallPos.z:wallPos.x,v)*7./size.z,kind>1.5,d);
        }else if(kind<3.5){
          float span=kind<1.5?size.x:size.y;
          float u=kind<1.5?wallPos.x:wallPos.z;
          float h=size.z,story=size.w;
          float width=span*2./max(1.,floor(span*2./3.45));
          float aa=clamp(fwidth(u)+fwidth(v),.008,.34)*.56;
          float level=floor((v+.002)/story);
          float ground=1.-step(story-.13,v);
          vec3 stone=mix(vec3(.58,.54,.50),vec3(.92,.865,.77),fract(key*13.));
          c=mix(wood,stone,ground);
          if(d<575.){
            vec2 planks=vec2(u*.35,v*5.2);
            float seam=fract(planks.y);
            float grain=texture2D(noiseMap,planks*vec2(.011,.005)).r;
            vec3 siding=wood*(.82+.24*grain+.13*seam);
            siding*=1.-.24*(1.-smoothstep(.0,.13,seam))*(1.-smoothstep(.04,.18,aa));
            vec2 block=vec2(u*1.72+floor(v*3.2)*.5,v*3.2);
            float mortar=step(min(fract(block.x),fract(block.y)),.08);
            stone*=.96+.11*hash(dot(floor(block),vec2(1.,23.)))-.15*mortar*(1.-smoothstep(.03,.13,aa));
            c=mix(siding,stone,ground);
            // Corner timbers, tie beams, roof and balcony occlusion.
            c=mix(c,beam,max(step(span-.205,abs(u)),step(story-.16,mod(v,story))));
            c*=1.-.38*(1.-smoothstep(0.,.85,abs(v-h-(kind>1.5?min(4.5,size.y*.51)*(1.-abs(u)/span):0.))));
            c*=.77+.23*smoothstep(-.8,1.15,v);
            vec2 cell=vec2((u+span)/width,v/story);
            vec2 p=(fract(cell)-.5)*vec2(width,story);
            float room=hash(key+floor(cell.x)*.225+level+kind*4.);
            bool door=ground>.5 && abs(u)<width*.51 && kind<1.5 && v>=0.;
            bool attic=v>h && kind>1.5;
            if(attic)p=vec2(u,v-h-.84);
            if(door)p.y=v-1.11;
            if(v>=0.&&(!attic||min(4.5,size.y*.51)>1.86)){
              vec2 frame=attic?vec2(.46,.43):door?vec2(.67,1.13):vec2(min(.72,width*.235),.79);
              float shutter=(1.-step(.52,fract(key*8.)))*box(p,frame+vec2(.39,.0),aa);
              c=mix(c,mix(wood*.65,vec3(.19,.35,.32),step(.51,key)),shutter);
              c=mix(c,beam*.65,box(p,frame,aa));
              vec3 pane=room<.22?vec3(1.,.79,.46):mix(vec3(.165,.228,.273),vec3(.51,.68,.77),smoothstep(-.45,.52,p.y));
              float mullion=step(.044,min(abs(p.x),abs(p.y-.05)));
              if(door&&p.y<.0)pane=wood*.76;
              c=mix(c,pane,box(p,frame-.103,aa)*(.32+.68*mullion));
              if(!door)c=mix(c,vec3(.87,.899,.91),box(p+vec2(0.,frame.y),vec2(frame.x+.12,.057),aa));
            }
          }else if(v>0.&&v<h&&d<1210.){
            vec2 p=fract(vec2((u+span)/width,v/story))-.5;
            float pane=box(p,vec2(.214,.245),.09);
            c=mix(c,vec3(.18,.235,.273),pane*(1.-smoothstep(740.,1210.,d)));
          }
        }else if(kind<5.5||abs(kind-7.)<.1||abs(kind-10.)<.1||kind>12.5){
          // Broad pools of skylight on a thick, slightly uneven cap.
          float grain=texture2D(noiseMap,worldPos.xz*.0033).r-.5;
          c=mix(vec3(.64,.733,.834),vec3(.973,.969,.914),smoothstep(-.89,.43,face));
          c+=grain*.058;
          shade=vec3(1.);
        }else if(abs(kind-9.)<.1){
          if(fract((wallPos.x+wallPos.z)*5.)<.31)discard;
          c=wood*.78;
        }else if(kind>10.5&&kind<11.5)c=vec3(.44,.366,.32);
        gl_FragColor=vec4(aerial(c*shade),1.);
      }`
  });
}

export function chalets(scene,world,bytes,atmos,noise){
  const data=new DataView(bytes),material=timber(atmos,noise);
  const lifts=world.features.filter(f=>f.lift);
  const houses=population(scene,[320,1350,data.byteLength/10+2*lifts.length].map((capacity,i)=>({
    capacity,material,geometry:chalet(i)
  })),{house:4,shape:4});
  const blocks=[];
  for(let i=0;i<data.byteLength;i+=10){
    const x=data.getInt16(i,true)*.5,z=data.getInt16(i+2,true)*.5;
    const w=data.getUint16(i+4,true)*.05,d=data.getUint16(i+6,true)*.05;
    const h=data.getUint8(i+8)*.25,yaw=data.getUint8(i+9)*Math.PI/255;
    const y=world.height(x,z);
    houses.add(x,y,z,[x,y,z,yaw,w,d,h,blocks.length],Math.hypot(w,d,h)+7);
    blocks.push({x,y,z,w,d,h,c:Math.cos(yaw),s:Math.sin(yaw),hidden:false});
  }
  // Match v3's terminal origins, local axes, footprint and height. These
  // are separate from town.bin and never create a new station or route.
  const stations=[];
  for(const f of lifts){
    const yaw=Math.atan2(f.end.z-f.start.z,f.end.x-f.start.x);
    const scale=f.wire?1:f.lift==='magic_carpet'?.18:.52;
    const w=9*scale,d=5*scale,h=7*scale;
    for(const {x,y,z} of [f.start,f.end]){
      stations.push({x,y,z,w,d,h,c:Math.cos(yaw),s:Math.sin(yaw),hidden:false});
      houses.add(x,y,z,[x,y,z,yaw,w,d,h,-stations.length],Math.hypot(w,d,h)+7);
    }
  }
  // The same footprint is suppressed across all LODs and its shadow.
  scene.userData.houses=blocks;
  scene.userData.buildings=blocks.concat(stations);
  const suppressed=values=>{
    const i=values[7];
    return (i<0?stations[-i-1]:blocks[i]).hidden;
  };
  return {blocks,update:(camera,low)=>houses.update(camera,low?[134,307,6200]:[226,480,8100],suppressed)};
}
