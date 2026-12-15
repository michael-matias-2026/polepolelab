import * as T from './vendor/three.module.min.js';
import {surface} from './simulation.js';
import {SnowWake,trackCapacity,trackLife} from './wake.js';
import {boardFrame} from './pose.js';

function stream(values,stride,fields){
  const g=new T.BufferGeometry();
  const data=new T.InterleavedBuffer(values,stride).setUsage(T.DynamicDrawUsage);
  let offset=0;
  for(const [name,n] of Object.entries(fields)){
    g.setAttribute(name,new T.InterleavedBufferAttribute(data,n,offset));
    offset+=n;
  }
  g.setDrawRange(0,0);
  return g;
}

export function powder(view,root){
  const wake=new SnowWake();
  const group=new T.Group();
  group.visible=false;
  view.scene.add(group);
  const uniforms={time:{value:0},resolution:{value:0},noiseMap:{value:view.noise}};
  const strip=stream(wake.strip,6,{position:3,track:3});
  const idx=[];
  for(let i=0;i<trackCapacity*4-2;i+=2)idx.push(i,i+1,i+2,i+1,i+2,i+3);
  strip.setIndex(idx);
  const trace=new T.Mesh(strip,new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,uniforms,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`
      attribute vec3 track;
      varying vec3 edge;
      varying vec2 uvSnow;
      void main(){
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        edge=track;
        uvSnow=position.xz;
      }`,
    fragmentShader:`
      varying vec3 edge;
      varying vec2 uvSnow;
      uniform float time;
      uniform sampler2D noiseMap;
      void main(){
        float fade=1.-smoothstep(.65,${trackLife},time-edge.y);
        float granules=texture2D(noiseMap,uvSnow*.084).r;
        float scrape=texture2D(noiseMap,uvSnow*.026).r;
        float x=edge.x+.183*(scrape-.5)+.155*(granules-.5);
        float trench=1.-smoothstep(.04,.31,abs(x));
        float packed=1.-smoothstep(.23,.94,abs(x));
        float lip=smoothstep(.19,.39,abs(x))*(1.-smoothstep(.40,.84,abs(x)));
        vec3 col=mix(vec3(.536,.674,.806),vec3(.29,.437,.602),trench);
        col-=.081*(1.-smoothstep(.0,.08,abs(x+.115)))*packed;
        col=mix(col,vec3(.988,1.,1.),lip);
        float alpha=(.21*packed+.31*trench+.55*lip)*(.64+.59*edge.z);
        gl_FragColor=vec4(col,alpha*fade*(.65+.55*granules));
      }`
  }));
  trace.material.forceSinglePass=true;
  const particles=stream(wake.spray,10,{position:3,velocity:3,life:4});
  const snow=new T.Points(particles,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      uniform float time,resolution;
      attribute vec3 velocity;
      attribute vec4 life;
      varying vec3 tint;
      void main(){
        float age=time-life.x;
        float t=age/max(.01,life.y);
        if(t<0.||t>=1.){
          gl_Position=vec4(0.,0.,2.,1.);gl_PointSize=1.;tint=vec3(0.);return;
        }
        float mist=step(.10,life.z);
        vec3 p=position+velocity*age*(1.-.27*t);
        p.y-=4.9*age*age*(1.-.73*mist);
        vec4 mv=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(life.z*(1.+mist*t*2.7)*resolution*projectionMatrix[1][1]/max(.5,-mv.z),1.2,178.);
        tint=vec3(life.w*(1.-t)*(1.-t*.71),mist,fract(float(gl_VertexID)*.748));
      }`,
    fragmentShader:`
      varying vec3 tint;
      uniform sampler2D noiseMap;
      void main(){
        vec2 st=gl_PointCoord;
        float fleck=texture2D(noiseMap,st*.059+tint.z).r;
        float clump=texture2D(noiseMap,st*.016+tint.z).r;
        vec2 q=st-.5;
        q.y+=q.x*(tint.z-.5)*.8;
        float r=length(q)+.115*(.5-clump)+.071*(.5-fleck);
        float edge=1.-smoothstep(mix(.21,.02,tint.y),.49,r);
        vec3 shadow=vec3(.647,.763,.923);
        vec3 col=mix(shadow,vec3(1.),smoothstep(-.12,.54,clump*.58+fleck*.55-q.y*.61));
        gl_FragColor=vec4(col,tint.x*edge*(.47+clump*.62+fleck*.49));
      }`
  }));
  trace.renderOrder=5;snow.renderOrder=9;
  trace.frustumCulled=snow.frustumCulled=false;
  group.add(trace,snow);
  let active,lastContact;
  function reset(){
    if(active)active.onSnowStep=null;
    active=null;lastContact=null;
    group.add(snow);
    group.visible=false;
    wake.reset();
  }
  function bind(run){
    reset();
    active=run;
    root.add(snow);
    const ground=(x,z)=>surface(run.height,x,z);
    let pitch=run.slope,previous=0;
    run.onSnowStep=braking=>{
      const p=run.position(),frame=boardFrame(run,p,ground);
      wake.sample(run.motion,p,frame,ground,run.speed,braking,!view.atmos.detail.value);
      // The physics stays grounded. On a sharp compression at speed, show
      // the board reloading the snow rather than inventing airtime.
      if(run.speed>10 && pitch-run.slope>.185 && run.motion-previous>1.3){
        wake.puff(run.motion,p,.85);
        previous=run.motion;
      }
      pitch+=.04*(run.slope-pitch);
    };
  }
  function draw(time){
    uniforms.time.value=time;
    uniforms.resolution.value=.5*view.canvas.height;
    strip.setDrawRange(wake.oldest*6,Math.max(0,wake.count-1)*6);
    particles.setDrawRange(0,wake.particles);
    particles.attributes.position.data.needsUpdate=true;
    strip.attributes.position.data.needsUpdate=true;
    group.visible=true;
  }
  // A separate playback clock for contact events while the board is off.
  function contact(game,p){
    if(active){
      // Keep marks at a stopped junction, let loose snow settle.
      if(game.atSigns)draw(active.motion+game.time);
      return;
    }
    const {phase,elapsed,progress}=game;
    const landing=phase==='unload'&&progress>=.86;
    const strap=phase==='strap'&&progress>=.62;
    if((landing||strap)&&lastContact!==phase){
      wake.puff(elapsed,p,landing?.91:.73);
      lastContact=phase;
    }
    if(phase==='strap'&&lastContact===null){
      wake.puff(elapsed,p,.83);
      lastContact='unload';
    }
    if(lastContact&&elapsed-wake.now<.67)draw(elapsed);
    else group.visible=false;
  }
  return {bind,reset,contact,draw,group,wake};
}
