import * as T from './vendor/three.module.min.js';
import {qualityControls} from './quality.js';
import {Run,Flight,nextRuns,surface} from './simulation.js';
import {clearPath} from './scenery.js';
import {liftVehicle} from './carrier.js';
import {createRider} from './rider.js';
import {chase} from './pose.js';
import {makeCourse,disposeGroup} from './course.js';
import {clamp,at,tangent,title,category,palette,mix} from './geo.js';
import {escape as esc,icon,metres,lengthText,timeText} from './icons.js';
import {compact,reduceMotion} from './orbit.js';
import {help} from './panels.js';
import {watchScroll} from './welcome.js';

const ui=document.getElementById('ui');
const id=x=>document.getElementById(x);
const text=(el,t)=>{if(el&&el.textContent!==String(t))el.textContent=t;};
const control=(key,image,label,cls='round')=>`<button data-act="${key}" aria-label="${label}" class="${cls}">${icon(image,22)}</button>`;
const flag=(name,label,on=false)=>`<button data-act="${name}" id="${name}" aria-pressed="${on}">${icon(name,18)}<span>${label}</span></button>`;
const change=(key,iconName,label)=>{const el=id(key);if(!el)return;el.innerHTML=icon(iconName,18)+'<span>'+label+'</span>';};
function summary(s,world){
  const flight=s instanceof Flight,f=s.f;
  const heading=flight?'Route complete':f.lift?'At the top':'Run complete';
  const options=flight?[]:nextRuns(world,f);
  const stats=flight?[[lengthText(s.route.distance),'Distance'],[s.route.time?'~'+Math.max(1,Math.round(s.route.time/60))+' min':'—',s.route.hotel?'On snow':'Route estimate'],[s.route.steps.filter(t=>t.kind==='lift').length,'Lifts']]:
    [[timeText(s.elapsed),'Time'],[metres(s.vertical),'Vertical'],[Math.round(s.topSpeed*3.6)+' km/h','Top speed']];
  return `<div class="summaryBackdrop"><section class="summary floating">
    <div class="summaryHeader"><span class="kicker">${icon('start',17)}${heading}</span><div class="inline">${help}${control('exit','close','Back to the map')}</div></div>
    <h2>${flight?esc(s.route.from+' to '+s.route.to):esc(title(f))}</h2>
    <div class="summaryStats">${stats.map(([value,label])=>`<div><b>${value}</b><small>${label}</small></div>`).join('')}</div>
    ${s.route?.road?'<p class="roadNotice">Arrange separate transport from Baron to Pléney. Check access locally.</p>':''}
    ${options.length?`<h3>Nearby options</h3>${options.map(o=>`<button class="browseRow" data-act="next-${o.f.id}-${o.join}">
      ${o.f.lift?icon('lift',17):'<i class="dot" style="--ink:'+palette[o.f.key]+'"></i>'}
      <span><b>${esc(title(o.f))}</b><small>${esc(category(o.f))} · ${o.join?'Join ':''}${metres(o.d)} away</small></span>${icon('play',17)}</button>`).join('')}`:
      (flight?'':'<p class="note">No nearby start in this part of the model. Choose another line on the map.</p>')}
    <div class="actionRow"><button class="pill secondary" data-act="again">${icon('reset',17)}Replay</button><button class="pill primary" data-act="exit">${icon('map',17)}${flight?'Route':'Map'}</button></div>
  </section></div>`;
}
export function speedLines(){
  // Only short edge strips animate, using compositor transforms.
  return '<div class="speedLines" id="speedLines" aria-hidden="true">'+[-1,1].map(side=>
    '<div style="transform:scaleX('+side+')">'+Array.from({length:13},(_,i)=>
      `<i style="top:${14+i*6.4}%;--angle:${-36+i*6}deg;--delay:-${(i*.117+(side>0?.25:0)).toFixed(3)}s;--duration:${.48+(i%5)*.064}s;width:${6+i%4*2.7}%"></i>`).join('')+'</div>').join('')+'</div>';
}
function hud(mode,run,rate,tiltPossible,quality){
  const flight=mode==='fly',ride=mode==='ride';
  const f=run.f;
  const color=flight?'var(--wada-nile)':palette[f.key];
  const main=flight?esc(run.route.from+' to '+run.route.to):esc(title(f));
  const hint=navigator.maxTouchPoints>0?'Tilt or drag left/right to turn · Hold Brake to slow · Guided rides it for you':
    '← → or A / D to turn · Hold Space or S to brake · Guided rides it for you';
  return `<div class="hud ${mode}" style="--route:${color}">
    ${ride?speedLines():''}
    <div class="rideTop">
      <div class="rideName">
        <div class="rideIdentity">
          <div class="kicker">${flight?icon('fly',14)+' Route preview':(ride?'<i class="dot"></i>':icon('lift',16))+esc(category(f))}</div>
          <h2>${main}</h2>
        </div>
        <div class="rideTopTools">
          ${help}
          ${ride?'':`<button class="round" data-act="rate" id="rate" aria-label="Change playback speed">${rate}×</button>`}
          ${control('pause','pause','Pause')}${control('exit','close','Exit to map')}
        </div>
      </div>
      <div class="progressTrack"><div id="rideProgress"></div></div>
      <div class="hudStats">
        ${flight?'<div class="flyStep"><small id="stepCount"></small><b id="stepName"></b></div>':
        '<div class="speed"><b id="speed">0</b><small>km/h</small></div>'}
        <div><small>Altitude</small><b id="alt"></b></div>
        <div><small>Left</small><b id="left"></b></div>
        ${flight?'':'<div><small>Gradient</small><b id="slope"></b></div>'}
      </div>
      ${ride?`<div class="pace" role="group" aria-label="Riding pace">${['Chill','Normal','Fast'].map(pace=>`<button data-act="pace-${pace}" aria-pressed="${run.pace===pace}">${pace}</button>`).join('')}</div>`:''}
    </div>
    <div id="rideInset" aria-hidden="true"><canvas id="mini" width="300" height="300"></canvas><span>N</span></div>
    ${ride?`<div class="rideHint" role="status">${hint}</div>
      <button class="steerZone steerL" data-steer="-1" aria-label="Steer left"><span>${icon('left',30)}</span></button>
      <button class="steerZone steerR" data-steer="1" aria-label="Steer right"><span>${icon('right',30)}</span></button>
      <button class="brake" data-steer="brake" aria-label="Hold to brake">Brake</button>
      <div class="rideControls floating">${flag('explore','Guided',run.guided)}${flag('camera','First person')}${tiltPossible?flag('tilt','Tilt'):''}</div>`:
      (flight?`<div class="rideControls floating"><button data-act="prev">${icon('left',17)}Previous</button><button data-act="nextStep">Next step${icon('right',17)}</button></div>`:
        `<div class="rideControls floating">${flag('camera','First person')}</div>`)}
    <div id="paused" hidden><div class="pauseSettings floating"><button data-act="pause" class="pill primary">${icon('play')}Resume</button>${qualityControls(quality)}</div></div>
  </div>`;
}
function miniMap(run){
  const canvas=id('mini');
  const g=canvas.getContext('2d');
  const line=run.line;
  const xmin=Math.min(...line.map(p=>p.x)),xmax=Math.max(...line.map(p=>p.x));
  const zmin=Math.min(...line.map(p=>p.z)),zmax=Math.max(...line.map(p=>p.z));
  const scale=231/Math.hypot(xmax-xmin,zmax-zmin);
  const x=p=>150+(p.x-(xmin+xmax)/2)*scale,z=p=>150+(p.z-(zmin+zmax)/2)*scale;
  function stroke(path,col,width){
    g.beginPath();
    for(const p of path)g.lineTo(x(p),z(p));
    g.strokeStyle=col;
    g.lineWidth=width;
    g.lineCap='round';
    g.lineJoin='round';
    g.stroke();
  }
  const dot=(p,r,fill)=>{g.fillStyle=fill;g.beginPath();g.arc(x(p),z(p),r,0,Math.PI*2);g.fill();};
  const image=document.createElement('canvas');
  image.width=image.height=300;
  if(run.route)for(const step of run.route.steps)stroke(step.path,palette[step.f?.key]||'#945414',8);
  else stroke(line,palette[run.f.key],8);
  dot(line[0],8,'#253122');dot(line.at(-1),8,'#253122');
  image.getContext('2d').drawImage(canvas,0,0);
  return p=>{
    if(compact())return;
    g.clearRect(0,0,300,300);
    g.drawImage(image,0,0);
    dot(p,17,'white');dot(p,12,'#253122');dot(p,5,'#bce4e5');
  };
}

export class Player {
  constructor(app) {
    this.app=app;this.view=app.view;
    this.rider=createRider(this.view);
    this.pointers=new Map();
    this.starts=new Map();
    this.keys=new Set();
    this.bind();
  }
  start(feature,join=0) {
    this.begin(feature.lift?'lift':'ride',new Run(feature,this.app.world.height,join));
  }
  fly(route) {this.begin('fly',new Flight(route));}
  prepare(mode,run,keepTilt=false) {
    this.cleanup(keepTilt);
    this.mode=mode;this.run=run;
    this.paused=this.first=this.finished=false;

    this.rate=mode==='lift'?4:1;
    this.forward=null;
    this.reduced=reduceMotion();
    if(mode==='ride'){
      this.course=makeCourse(this.view,run);
      this.rider.root.visible=true;
      this.rider.fx.bind(run);
    }
    if(mode==='walk')this.course=makeCourse(this.view,run);
    if(mode==='lift'){
      this.vehicle=liftVehicle(this.view,run);
      this.rider.root.visible=run.surfaceLift;
    }
    clearPath(this.view.scene,mode==='fly'?null:run);
  }
  begin(mode,run) {
    this.prepare(mode,run);
    Object.assign(this.app.state,{mode,selected:run.f||null,route:run.route||null,focusStep:null});
    if(mode==='fly')this.app.highlight();
    else this.app.lines.select(null);
    this.app.labels({mode});
    ui.innerHTML=hud(mode,run,this.rate,navigator.maxTouchPoints>0||'DeviceOrientationEvent' in window,this.view.quality);
    this.lines=id('speedLines');
    const hint=ui.querySelector('.rideHint');
    if(hint)this.hintTimer=setTimeout(()=>hint.remove(),3000);
    this.mini=miniMap(run);
    this.placeCamera(run.position(),0);
    this.app.last=performance.now();
    this.app.invalidate();
  }
  cleanup(keepTilt=false){
    clearTimeout(this.hintTimer);
    this.keys.clear();this.pointers.clear();this.starts.clear();
    this.lines=null;
    this.manual=0;this.brake=false;
    if(!keepTilt)this.disableTilt();
    this.rider.root.visible=false;
    this.rider.fx.reset();
    this.view.woods.companions.cells.clear();
    disposeGroup(this.course);
    disposeGroup(this.vehicle?.group);
    this.vehicle=null;
    this.course=null;
  }
  exit() {
    this.cleanup();
    clearPath(this.view.scene,null);
    const run=this.run;
    this.run=null;
    this.mode=null;
    if(run.route)this.app.show('route');
    else this.app.select(run.f);
  }
  finish(){
    this.finished=true;
    this.disableTilt();
    this.keys.clear();this.pointers.clear();
    ui.innerHTML=summary(this.run,this.app.world);
    watchScroll();
  }
  togglePause(force) {
    if(this.finished)return;
    this.paused=force??!this.paused;
    this.app.last=performance.now();
    id('paused').hidden=!this.paused;
    const button=ui.querySelector('.rideTop [data-act="pause"]');
    button.innerHTML=icon(this.paused?'play':'pause',22);
    button.setAttribute('aria-label',this.paused?'Resume':'Pause');
    if(this.paused){this.keys.clear();this.pointers.clear();this.starts.clear();this.updateInput();}
    this.app.invalidate();
  }
  guided(on){
    if(this.mode!=='ride'||this.finished)return;
    this.run.guided=on;
    if(on)this.disableTilt();
    id('explore').setAttribute('aria-pressed',String(on));
  }
  action(key){
    if(key==='exit'){this.exit();return;}
    if(key==='again'){this.run.route?this.fly(this.run.route):this.start(this.run.f,this.run.initial);return;}
    if(key.startsWith('next-')){const [,id,start]=key.split('-');this.start(this.app.world.features[+id],+start);return;}
    if(this.finished)return;
    if(key.startsWith('pace-')){
      this.run.pace=key.slice(5);
      for(const b of ui.querySelectorAll('.pace button'))b.setAttribute('aria-pressed',String(b.dataset.act===key));
    }
    switch(key) {
      case 'pause':this.togglePause();break;
      case 'camera':
        this.first=!this.first;
        this.rider.root.visible=(this.mode==='ride'||this.run.surfaceLift)&&!this.first;
        id('camera').setAttribute('aria-pressed',String(this.first));
        change('camera','camera',this.first?'Chase cam':'First person');
        break;
      case 'rate':
        this.rate=this.rate===(this.mode==='lift'?16:4)?1:this.rate*2;
        text(id('rate'),this.rate+'×');break;
      case 'explore':this.guided(!this.run.guided);break;
      case 'tilt':this.toggleTilt();break;
      case 'prev':case 'nextStep':{
        const run=this.run;
        run.step=clamp(run.step+(key==='prev'?-1:1),0,run.stops.length-1);
        run.s=run.stops[run.step];
        this.forward=null;break;
      }
    }
    this.app.invalidate();
  }
  key(key,down,repeat=false){
    if(!this.run||this.finished)return false;
    key=key.toLowerCase();
    if(['arrowleft','arrowright','arrowdown','a','d','s',' '].includes(key)&&this.mode==='ride'){
      if(down&&!this.paused)this.keys.add(key);else this.keys.delete(key);
      this.updateInput();return true;
    }
    if(!down||repeat)return false;
    if(key===' '||key==='p')this.togglePause();
    else if(key==='v'&&this.mode!=='fly')this.action('camera');
    else if(key==='g'&&this.mode==='ride')this.action('explore');
    else return false;
    return true;
  }
  updateInput(){
    if(!this.run||this.finished)return;
    const inputs=[...this.pointers.values()];
    const left=inputs.includes('-1')||this.keys.has('arrowleft')||this.keys.has('a');
    const right=inputs.includes('1')||this.keys.has('arrowright')||this.keys.has('d');
    this.manual=Number(right)-Number(left);
    this.brake=inputs.includes('brake')||this.keys.has('arrowdown')||this.keys.has('s')||this.keys.has(' ')||(left&&right);
    if(this.manual&&this.app.state.mode!=='day')this.guided(false);
    for(const el of ui.querySelectorAll('[data-steer]')){
      const k=el.dataset.steer;
      el.classList.toggle('held',k==='brake'?this.brake:k==='-1'?left:right);
    }
  }
  disableTilt(){
    if(this.tilt)this.app.notify('');
    this.tilt=false;
    this.baseline=null;
    this.lean=0;
    clearTimeout(this.tiltTimer);
    id('tilt')?.setAttribute('aria-pressed','false');
    window.removeEventListener('deviceorientation',this.onTilt);
  }
  async toggleTilt(){
    if(this.tilt){this.disableTilt();return;}
    const run=this.run;
    try{
      const motion=window.DeviceOrientationEvent;
      if(!motion)throw Error('Missing sensor');
      if(typeof motion.requestPermission==='function'){
        const result=await motion.requestPermission();
        if(result!=='granted')throw Error('Permission not granted');
      }
      if(this.run!==run||this.finished)return;
      if(this.app.state.mode!=='day')this.guided(false);
      this.tilt=true;this.baseline=null;
      id('tilt')?.setAttribute('aria-pressed','true');
      window.addEventListener('deviceorientation',this.onTilt);
      this.tiltTimer=setTimeout(()=>{
        if(this.baseline===null){
          this.disableTilt();
          this.app.notify('No tilt signal. Hold the sides of the screen to steer.');
        }
      },3500);
    }catch{
      this.disableTilt();
      this.app.notify('Tilt unavailable. Hold the sides of the screen to steer.');
    }
  }
  onTilt=e=>{
    if(!this.tilt || e.gamma==null)return;
    const angle=(screen.orientation?.angle??window.orientation??0)*Math.PI/180;
    const value=e.gamma*Math.cos(angle)+e.beta*Math.sin(angle);
    if(this.baseline===null){this.baseline=value;this.app.notify('Tilt gently left or right to steer.');}
    const delta=clamp((value-this.baseline)/18,-1,1);
    this.lean=mix(this.lean,Math.abs(delta)<.11?0:delta,.42);
  };
  bind(){
    ui.addEventListener('pointerdown',e=>{
      const el=e.target.closest('[data-steer]');
      if(!el||this.paused||!this.run)return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId,el.dataset.steer);
      if(el.dataset.steer!=='brake')this.starts.set(e.pointerId,e.clientX);
      this.updateInput();
    });
    ui.addEventListener('pointermove',e=>{
      if(!this.starts.has(e.pointerId))return;
      const dx=e.clientX-this.starts.get(e.pointerId);
      if(Math.abs(dx)<12)return;
      this.starts.set(e.pointerId,e.clientX);
      this.pointers.set(e.pointerId,dx<0?'-1':'1');
      this.updateInput();
    });
    const up=e=>{this.starts.delete(e.pointerId);if(this.pointers.delete(e.pointerId))this.updateInput();};
    for(const k of ['pointerup','pointercancel','lostpointercapture'])ui.addEventListener(k,up);
    window.addEventListener('blur',()=>{this.keys.clear();this.pointers.clear();this.starts.clear();this.updateInput();});
    window.addEventListener('orientationchange',()=>this.baseline=null);
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&this.run&&!this.finished&&!['tour','day'].includes(this.app.state.mode))this.togglePause(true);
    });
  }
  placeCamera(p,dt) {
    const run=this.run,flight=this.mode==='fly',lift=this.mode==='lift';
    const span=flight?clamp(run.total*.055,28,185):lift?46:10;
    const raw=tangent(run.line,run.s+(flight?span*.36:lift?6:2),span);
    const dir=new T.Vector3(raw.x,0,raw.z);
    if(dir.length()<.01)dir.copy(this.forward||new T.Vector3(0,0,-1));
    if(!this.forward)this.forward=dir.normalize();
    else {
      this.forward.lerp(dir,1-Math.exp(-dt*(flight?3:6.4)));
      if(this.forward.length()<.01)this.forward.copy(dir);
      this.forward.normalize();
    }
    const f=this.forward,right=new T.Vector3(-f.z,0,f.x);
    const height=this.app.world.height;
    const narrow=compact();
    let eye=new T.Vector3(p.x,p.y,p.z),target=eye.clone(),angle=56,near=.18;
    if(flight){
      const size=clamp(run.total*.1,65,330);
      eye.addScaledVector(f,-size*1.05).addScaledVector(right,size*.17);
      eye.y=Math.max(eye.y+size*.87,height(eye.x,eye.z)+size*.44);
      const dest=at(run.line,run.s+size*.61);
      target.lerp(dest,.63);
      target.y+=size*.08;
      angle=narrow?64:52;near=1;
    }else if(run.surfaceLift){
      this.vehicle?.update(p,f,this.first);
      const belt=this.view.wires.userData.belts.get(run.f.id);
      if(belt)belt.value=run.s;
      else{
        // Keep the rider just to the side of the tow handle.
        eye.addScaledVector(right,-.42);
        eye.y=surface(height,eye.x,eye.z);
      }
      this.rider.update(run,eye,f);
      target.copy(eye);
      const pitch=clamp(-raw.slope,-.25,.78);
      if(this.first){
        eye.y+=1.46;
        target.addScaledVector(f,10);
        target.y+=.86+10*pitch;
        angle=69;
      }else{
        eye.addScaledVector(f,-5.7).addScaledVector(right,-1.45);
        eye.y=Math.max(eye.y+2.35-5.7*pitch,height(eye.x,eye.z)+1.85);
        target.addScaledVector(f,3.8);
        target.y+=.77+3.8*pitch;
        angle=58;
      }
    }else if(lift){
      this.vehicle?.update(p,f,this.first);
      // Follow the cable's pitch, so the approaching towers and ridgeline
      // remain in view even on the steep spans out of the valley.
      const pitch=clamp(-raw.slope,-.42,.84);
      const back=this.first ? 0 : 13.6;
      const ahead=this.first ? 18 : 5;
      eye.addScaledVector(f,-back).addScaledVector(right,this.first ? 2.25 : narrow ? 5.85 : 7.9);
      eye.y=Math.max(eye.y-back*pitch+(this.first ? -2.38 : 1.3),height(eye.x,eye.z)+(this.first ? 2.2 : 5));
      target.addScaledVector(f,ahead).addScaledVector(right,2.25);
      target.y+=ahead*pitch-(this.first ? 2.7 : 1.18);
      angle=this.first ? 69 : 61;
    }else{
      const slope=clamp(run.slope,-.25,.84);
      const rush=this.reduced?0:clamp((run.speed-4)/13,0,1);
      if(this.lines)this.lines.style.opacity=String(run.pace==='Chill'?0:clamp((rush-.47)*1.8,0,.92));
      this.rider.update(run,p,f);
      if(this.first){
        eye.y+=1.38;
        target.addScaledVector(f,16).addScaledVector(right,run.carve*3.2);
        target.y+=.4-16*slope;
        angle=(narrow?73:67)+rush*12;
      }else{
        const {back,height:rise,fov,shakeX,shakeY}=chase(run,narrow,this.reduced);
        // Follow a little of the weight shift in portrait so the leading
        // glove stays inside the narrow horizontal field during a full turn.
        const follow=(narrow?.31:.09)*run.carve;
        eye.addScaledVector(f,-back).addScaledVector(right,follow-run.carve*.64+shakeX);
        eye.y=Math.max(p.y+rise+back*slope,surface(height,eye.x,eye.z)+1.35)+shakeY;
        target.addScaledVector(f,3.8).addScaledVector(right,follow+run.carve*.56);
        target.y+=.22-3.8*slope;
        angle=fov;
      }
    }
    this.view.look(eye,target,angle,near);
  }
  update(dt) {
    if(!this.run||this.finished)return false;
    const run=this.run;
    if(!this.paused){
      run.advance(dt*this.rate,this.manual||this.lean||0,!!this.brake);
      if(run.finished){this.finish();return false;}
    }
    const p=run.position();
    this.placeCamera(p,dt);
    this.mini(p);
    id('rideProgress').style.transform='scaleX('+run.s/run.total+')';
    text(id('alt'),metres(this.mode==='lift'?this.app.world.height(p.x,p.z):p.y));
    text(id('left'),lengthText(run.remaining));
    if(this.mode==='fly'){
      const step=run.route.steps[run.step];
      text(id('stepCount'),'Step '+(run.step+1)+' of '+run.route.steps.length);
      text(id('stepName'),step.name);
    }else{
      text(id('speed'),Math.round(run.speed*3.6));
      text(id('slope'),Math.round((this.mode==='lift'?-1:1)*run.slope*100)+'%');
    }
    return !this.paused;
  }
}
