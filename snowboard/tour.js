import * as T from './vendor/three.module.min.js';
import {Run,Flight} from './simulation.js';
import {at,clamp,mix,tangent,aboutMetres,HOTEL} from './geo.js';
import {clearPath} from './scenery.js';
import {compact} from './orbit.js';
import {icon} from './icons.js';
import {button,help,dropOff} from './panels.js';
import {watchScroll} from './welcome.js';

const byId=id=>document.getElementById(id);
const ui=byId('ui');
const ease=x=>x*x*(3-2*x);
const point=p=>new T.Vector3().copy(p);
const label=(el,s)=>{if(el.textContent!==s)el.textContent=s;};

// A short film driven by the live scene. Only the two playback shots use the
// rider/cabin cameras. The overview moves independently of the ski graph.
export class Tour {
  constructor(app){
    this.app=app;
    this.view=app.view;
    this.player=app.player;
    this.zone=app.world.features.find(f=>f.ids.includes(286275380));
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&app.state.mode==='tour')this.togglePause(true);
    });
  }
  begin(way){
    this.resetScene();
    this.app.clear();
    this.app.state.mode='tour';
    this.app.labels({mode:'tour'});
    this.way=way;
    this.pleney=way==='pleney';
    this.access=this.app.world.access.find(a=>a.lift.name===(this.pleney?'Pléney':'Super-Morzine'));
    const name=this.access.lift.name;
    this.shots=[
      ['hotel',5,HOTEL],
      ['approach',8,name+' base'],
      ['gondola',15,name+' gondola'],
      ...(this.pleney?[['area',8,'Zone débutants'],['guided',30,'Zone débutants · Guided']]:
        [['links',22,'Toward Avoriaz']])
    ];
    this.duration=this.shots.reduce((s,[,time])=>s+time,0);
    this.elapsed=0;this.paused=this.done=false;
    this.distance=300;
    ui.innerHTML=`<div class="tour">
      <div class="tourBar floating">
        <b>${this.pleney?'First morning':'Super-Morzine'}</b>
        ${help}
        <button data-act="pause" id="tourPause" class="round" aria-label="Pause">${icon('pause')}</button>
        <button data-act="skip" class="skip">Skip</button>
        <button data-act="exit" class="round" aria-label="Exit tour">${icon('close')}</button>
        <div class="progressTrack"><div id="tourProgress"></div></div>
      </div>
      <div class="tourPin" id="tourPin" hidden></div>
      <div class="tourCaption" aria-live="polite" aria-atomic="true">
        <div class="kicker" id="tourTitle"></div>
        <p id="tourLine"></p>
      </div>
    </div>`;
    this.enter(0);
    this.frame(0);
    this.app.last=performance.now();
    this.app.invalidate();
  }
  resetScene(){
    if(this.player.run){
      this.player.cleanup();
      this.player.run=this.player.mode=null;
      clearPath(this.view.scene,null);
    }
    this.app.lines.select(null);
  }
  enter(i){
    this.resetScene();
    this.index=i;
    this.time=0;
    const [stage,duration,title]=this.shots[i];
    this.stage=stage;
    this.span=duration;
    this.distance=300;
    const {app,zone,access}=this;
    const {height}=app.world;
    const pin=byId('tourPin');
    pin.hidden=true;
    byId('tourTitle').textContent=(i+1)+' / '+this.shots.length+'  ·  '+title;
    if(stage==='gondola'){
      this.player.prepare('lift',new Run(access.lift,height));
    }else if(stage==='area'){
      app.lines.select([{path:zone.path,key:'green'}]);
      this.distance=1200;
    }else if(stage==='guided'){
      const run=new Run(zone,height);
      run.guided=true;
      this.player.prepare('ride',run);
    }else if(stage==='links'){
      const route=app.routes.find('Super Morzine','Avoriaz',1);
      this.flight=new Flight(route);
      app.lines.select(route.steps.map(s=>({path:s.path,key:s.kind==='walk'?'walk':s.f.key})));
      this.distance=1400;
    }
  }
  pin(p,name,type){
    const proj=point(p).project(this.view.camera);
    const x=(proj.x+1)*innerWidth/2,y=(1-proj.y)*innerHeight/2;
    const el=byId('tourPin');
    el.hidden=proj.z>1||proj.z<0||x<15||x>innerWidth-15||y<145||y>innerHeight-126;
    if(el.hidden)return;
    const html=icon(type,18)+name;
    if(el.dataset.type!==name){
      el.dataset.type=name;
      el.className='tourPin '+type;
      el.innerHTML=html;
    }
    const pad=el.offsetWidth/2+12;
    const dx=clamp(x,pad,innerWidth-pad)-x;
    el.style.setProperty('--pin-offset',-dx+'px');
    el.style.transform='translate3d('+(x+dx)+'px,'+y+'px,0) translate(-50%,calc(-100% - 24px))';
  }
  town(t){
    const {hotel,height}=this.app.world;
    const {lift,path}=this.access;
    const start=this.stage==='hotel';
    const p=start?hotel:at(path,ease(t)*path.at(-1).s);
    const a=Math.atan2(lift.start.x-hotel.x,lift.start.z-hotel.z);
    const b=Math.atan2(lift.end.x-lift.start.x,lift.end.z-lift.start.z);
    const turn=Math.atan2(Math.sin(b-a),Math.cos(b-a));
    const yaw=start?a-.53*(1-ease(t)):a+turn*ease(clamp((t-.72)/.28,0,1));
    const dir=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const back=start?mix(132,75,ease(t)):mix(75,42,ease(t));
    const eye=point(p).addScaledVector(dir,-back);
    eye.y=Math.max(p.y,height(eye.x,eye.z))+(start?mix(98,56,ease(t)):mix(56,40,ease(t)));
    const target=point(p).addScaledVector(dir,start?0:Math.sin(t*Math.PI)*92);
    target.y+=start?10:7;
    this.view.look(eye,target,compact()?61:52,1);
    if(start)this.pin({...p,y:p.y+12},HOTEL,'home');
    else this.pin({...lift.start,y:lift.start.y+7},lift.name+' gondola','lift');
    if(start)return 'We start at a hotel in Morzine.';
    return t<.5?'About '+aboutMetres(this.access.distance)+' as the crow flies.':dropOff;
  }
  area(t){
    // The gondola is by the finish, not the top of the green. Pull back to
    // show both ends before cutting to the actual start of the Guided run.
    const {zone}=this;
    const dir=tangent(zone.track,zone.length/2,zone.length);
    const forward=new T.Vector3(dir.x,0,dir.z);
    const focus=point(zone.middle).lerp(point(zone.start),.76*ease(clamp((t-.52)/.48,0,1)));
    const zoom=1-.55*ease(clamp((t-.54)/.46,0,1));
    const eye=focus.clone().addScaledVector(forward,850*zoom);
    eye.y+=820*zoom;
    this.view.look(eye,focus,compact()?58:49,2);
    this.pin(zone.start,'Zone débutants','ride');
    return t<.52?'The lift is near the green’s finish.':'Ask locally how to reach the start.';
  }
  links(t){
    const flight=this.flight;
    const s=flight.total*ease(t);
    const focus=at(flight.line,s);
    const eye=point(focus);
    // Keep east up as we travel, so bends in the pistes do not spin the view.
    eye.x-=735;eye.y+=970;eye.z+=290;
    this.view.look(eye,focus,compact()?60:52,2);
    const steps=flight.route.steps;
    const current=t<.36?'Zore':t<.57?'Séraussaix':t<.81?'Proclou':'Avoriaz';
    const feature=steps.find(s=>s.name===current)?.f;
    if(feature)this.pin(feature.middle,current,feature.lift?'lift':'ride');
    else this.pin(flight.line.at(-1),'Avoriaz','pin');
    return t<.36?'Look for Zore after the gondola.':t<.57?'Séraussaix is the green link.':
      t<.81?'Proclou climbs toward Avoriaz.':'Check the official map for the way back.';
  }
  frame(dt){
    const t=clamp(this.time/this.span,0,1);
    let caption;
    if(this.stage==='hotel'||this.stage==='approach')caption=this.town(t);
    else if(this.stage==='area')caption=this.area(t);
    else if(this.stage==='links')caption=this.links(t);
    else{
      const run=this.player.run;
      if(this.stage==='gondola'){
        const s=run.total*mix(t,ease(t),.46);
        run.advance(Math.max(0,s-run.s)/run.speed);
        caption=t<.5?'Ride the '+run.f.name+' gondola up.':
          this.pleney?'The beginner area is near the top.':'This side links toward Avoriaz.';
      }else{
        run.advance(dt*2.4);
        caption=t<.33?'Guided makes the turns for you.':t<.67?'Follow the green arrows downhill.':'Hold Brake to slow down on your ride.';
      }
      this.player.placeCamera(run.position(),dt);
    }
    label(byId('tourLine'),caption);
    byId('tourProgress').style.transform='scaleX('+this.elapsed/this.duration+')';
  }
  update(dt){
    if(this.done)return false;
    if(this.paused){this.frame(0);return false;}
    while(dt>1e-8&&!this.done){
      const step=Math.min(this.span-this.time,dt);
      this.time+=step;
      this.elapsed+=step;
      this.frame(step);
      dt-=step;
      if(this.time>=this.span-1e-8){
        if(this.index===this.shots.length-1)this.finish();
        else {this.enter(this.index+1);this.frame(0);}
      }
    }
    return !this.done;
  }
  togglePause(force){
    if(this.done)return;
    this.paused=force??!this.paused;
    this.app.last=performance.now();
    const el=byId('tourPause');
    el.innerHTML=icon(this.paused?'play':'pause');
    el.setAttribute('aria-label',this.paused?'Resume':'Pause');
    this.app.invalidate();
  }
  finish(skipped=false){
    this.done=true;
    ui.innerHTML=`<div class="summaryBackdrop"><section class="summary floating tourSummary">
      <div class="summaryHeader"><span class="kicker">${icon('mountain',18)}${this.pleney?'First morning':'Super-Morzine'}</span><div class="inline">${help}<button data-act="exit" class="round" aria-label="Back to the hotel">${icon('close')}</button></div></div>
      <h2>${this.pleney?'Zone débutants':'Toward Avoriaz'}</h2>
      <p>${this.pleney?'Try this green run at your own pace. Turn on Guided whenever you want.':'The route preview follows green and blue pistes. Check the return plan before you go.'}</p>
      <div class="stack">
        ${this.pleney?button('rideZone','ride','Ride it yourself')+button('super','lift','Try the Super-Morzine way','secondary'):
          button('hotelRoute','route','Find a route from here')+button('morning','play','Show my first morning','secondary')}
        ${button('exit','home','Back to the hotel','plain')}
      </div>
    </section></div>`;
    if(skipped)this.resetScene();
    watchScroll();
  }
  exit(){
    this.resetScene();
    this.app.show('hotel',true);
  }
  action(key){
    switch(key){
      case 'pause':this.togglePause();break;
      case 'skip':this.finish(true);break;
      case 'exit':this.exit();break;
      case 'super':this.begin('super');break;
      case 'morning':this.begin('pleney');break;
      case 'rideZone':this.resetScene();this.player.start(this.zone);break;
      case 'hotelRoute':this.exit();this.app.action('hotelRoute');break;
    }
  }
}
