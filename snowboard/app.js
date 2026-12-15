import {load,ready,failed,progress,nextFrame} from './load.js';
import {createView} from './view.js';
import {trails} from './trails.js';
import {router} from './router.js';
import {grades,clamp,HOTEL} from './geo.js';
import {labelLayer} from './labels.js';
import {Orbit,shot,compact} from './orbit.js';
import {landing,mapShell,planner,browser,browseRows,card,guide,filterBar,hotelCard} from './panels.js';
import {icon,metres} from './icons.js';
import {Player} from './player.js';
import {Tour} from './tour.js';
import {welcome,watchScroll} from './welcome.js';
import {MyDay} from './my-day.js';

const ui=document.getElementById('ui');
const byId=id=>document.getElementById(id);
const query=s=>ui.querySelector(s);
const portrait=()=>compact();
function rectFor(node) {
  const box=node?.getBoundingClientRect();
  return box?.width?box:null;
}

class App {
  state={mode:'home',panel:'',enabled:new Set([...grades,'other','lift','labels']),
    from:'Morzine',to:'Avoriaz',level:1,tab:'pistes',grade:'all',query:'',search:false};
  dirty=false;
  last=0;
  constructor(view){
    this.view=view;
    this.world=view.world;
    this.routes=router(view.world);
    this.lines=trails(view);
    this.labels=labelLayer(view);
    this.orbit=new Orbit(view,{
      active:()=>this.state.mode==='map'&&!this.welcome?.active,
      invalidate:()=>this.invalidate(),enabled:this.state.enabled,
      label:a=>{
        if(a.hotel)this.action('hotel');
        else if(a.feature)this.select(this.world.features[+a.feature]);
        else if(a.place)this.goPlace(this.world.labels[+a.place],2600);
      },
      tap:f=>{
        if(this.state.panel==='route')return;
        if(f)this.select(f);
        else if(this.state.panel)this.close();
      }
    });
    this.player=new Player(this);
    this.tour=new Tour(this);
    this.bind();
    this.home();
  }
  invalidate(){
    if(!this.dirty){
      this.dirty=true;
      requestAnimationFrame(now=>this.draw(now));
    }
  }
  draw(now){
    this.dirty=false;
    if(this.view.busy()){this.invalidate();return;}
    const state=this.state;
    // Keep playback on wall time when the GPU misses frames. The integrator
    // substeps the interval, and visibility changes pause playback explicitly.
    const dt=clamp((now-this.last)/1000,.001,state.mode==='map'?.32:5);
    this.last=now;
    let more=false;
    if(state.mode==='home')shot(this.view);
    else if(state.mode==='map'){
      more=this.orbit.update(dt);
      this.updateTools();
    }else if(state.mode==='day')more=this.day.update(dt);
    else if(state.mode==='tour')more=this.tour.update(dt);
    else more=this.player.update(dt);
    this.lines.render(state.mode,state.enabled,state.mode==='tour'?this.tour.distance:this.orbit.current.d,!!state.route);
    const areas=state.mode==='map'&&!state.route&&state.enabled;
    this.view.draw(state.mode,areas);
    if(state.mode==='map'||state.mode==='home')this.labels({...state,...this.screen,distance:this.orbit.current.d});
    if(more)this.invalidate();
  }
  updateTools(){
    const a=byId('needle');
    if(a)a.style.transform='rotate('+this.orbit.current.yaw+'rad)';
    const scale=byId('scale');
    if(scale){
      const ppm=innerHeight/(2*Math.tan(this.orbit.fov()*Math.PI/360)*this.orbit.current.d);
      const n=[5,10,20,50,100,200,500,1000,2000,5000].filter(n=>n*ppm<100).at(-1)||5;
      scale.style.width=(n*ppm)+'px';
      scale.textContent=n>=1000?(n/1000)+' km':metres(n);
    }
    const flat=query('[data-act=flat]');
    if(flat){
      const isFlat=this.orbit.goal.pitch>1.55;
      if(isFlat!==flat.classList.contains('active')){
        flat.classList.toggle('active',isFlat);
        flat.innerHTML=icon(isFlat?'mountain':'map');
        flat.dataset.tip=isFlat?'Tilt to 3D':'North-up map';
        flat.setAttribute('aria-label',flat.dataset.tip);
      }
    }
  }
  bounds() {
    const home=this.state.mode==='home';
    const sheet=rectFor(query('.sheet'));
    // A tall bottom sheet or landscape safe area can leave less space for
    // secondary map controls. Pinch and double tap always remain available.
    for(const node of ui.querySelectorAll('.mapMode,.zoom')){
      node.hidden=false;
      if(sheet && portrait() && node.getBoundingClientRect().bottom+7>sheet.top) node.hidden=true;
    }
    const exclusions=[...ui.querySelectorAll('.filters,.mapHead,.mapActions,.nav,.sheet,.homeHeader,.intro')].map(rectFor).filter(Boolean);
    const rect={left:10,top:10,right:innerWidth-10,bottom:innerHeight-10};
    this.screen={rect,exclusions};
    if(home)return;
    const slot={...rect};
    const filters=rectFor(query('.filters')),nav=rectFor(query('.nav')),head=rectFor(query('.mapHead'));
    const controls=rectFor(query('.mapActions'));
    if(sheet){
      if(portrait())slot.bottom=Math.max(150,sheet.top-12);
      else slot.left=sheet.right+20;
    }
    if(controls)slot.right=controls.left-10;
    if(filters)slot.top=filters.bottom+10;
    else if(head)slot.top=head.bottom+10;
    if(nav)slot.bottom=Math.min(slot.bottom,nav.top-8);
    if(portrait()&&sheet&&slot.bottom-slot.top<305)slot.top+=36;
    if(slot.bottom-slot.top<80)slot.top=30;
    this.slot=slot;
  }
  render(snap=false) {
    const s=this.state;
    if(s.mode==='home'){
      ui.innerHTML=landing();
      this.lines.select(null);
    }else if(s.mode==='map'){
      let panel='';
      if(s.panel==='selected')panel=card(s.selected,s.origin);
      if(s.panel==='browse')panel=browser(this.world,s);
      if(s.panel==='route')panel=planner(this.routes,s);
      if(s.panel==='guide')panel=guide(this.world,this.view.quality);
      if(s.panel==='hotel')panel=hotelCard(this.world);
      ui.innerHTML=mapShell(s,panel);
      this.highlight();
    }
    this.bounds();
    if(s.panel==='selected'||s.panel==='route'||s.panel==='hotel')this.fit(snap);
    watchScroll();
    this.invalidate();
  }
  highlight(){
    const s=this.state;
    let lines=null;
    if(s.selected)lines=[{path:s.selected.track,key:s.selected.key}];
    else if(s.panel==='hotel')lines=this.world.access.map(a=>({path:a.lift.track,key:'lift'}));
    else if(s.route)lines=s.route.steps.map(t=>({path:t.path,key:t.f?.key&&t.kind!=='walk'?t.f.key:t.kind}));
    this.lines.select(lines);
  }
  fit(snap=false) {
    const s=this.state;
    if(s.panel==='hotel'){
      const {top,bottom,left,right}=this.slot;
      const padX=Math.min(72,(right-left)*.20),padY=Math.min(64,(bottom-top)*.22);
      this.orbit.frame([this.world.hotel,...this.world.access.map(a=>a.lift.start)],
        {top:top+padY,bottom:bottom-padY,left:left+padX,right:right-padX},true,snap);
    }else if(s.selected)this.orbit.frame(s.selected.track,this.slot,false,snap);
    else if(s.route?.steps.length){
      const path=(s.focusStep?[s.focusStep]:s.route.steps).flatMap(t=>t.path);
      this.orbit.frame(path,this.slot,true,snap);
    }else if(s.panel==='route'){
      const path=[s.from,s.to].flatMap(k=>this.routes.places.get(k).map(e=>e.n.p));
      this.orbit.frame(path,this.slot,true,snap);
    }
  }
  clear(){
    Object.assign(this.state,{panel:'',route:null,selected:null,origin:null,focusStep:null,expanded:false});
  }
  home(){
    this.clear();
    this.state.mode='home';
    this.render();
  }
  show(panel='',reset=false) {
    const s=this.state,wasHome=s.mode==='home';
    this.clear();
    s.panel=panel;
    s.mode='map';
    if(reset||wasHome||((panel==='guide'||panel==='browse')&&compact()))this.orbit.reset(true);
    else this.orbit.set({dx:0,dy:0});
    if(panel==='route')s.route=this.routes.find(s.from,s.to,s.level);
    this.render(wasHome);
  }
  close(){
    const s=this.state;
    if(s.mode==='home')return;
    if(s.mode==='day'){this.day.back();return;}
    if(s.mode==='tour'){this.tour.exit();return;}
    if(s.mode!=='map'){this.player.exit();return;}
    if(!s.panel||(s.panel==='guide'&&s.returnHome))this.home();
    else this.show();
  }
  select(f,origin=null){
    const s=this.state;
    this.clear();
    s.mode='map';
    s.panel='selected';
    s.selected=f;
    s.origin=origin;
    s.enabled.add(f.key);
    this.render();
  }
  goPlace(p,d){
    this.show();
    this.orbit.focus(p,d);
  }
  plan(){
    const s=this.state;
    s.focusStep=null;
    s.route=this.routes.find(s.from,s.to,s.level);
    this.render();
  }
  notify(text){
    clearTimeout(this.timer);
    byId('notices').textContent=text;
    this.timer=setTimeout(()=>byId('notices').textContent='',3500);
  }
  action(act) {
    const s=this.state,o=this.orbit;
    if(act.startsWith('quality-')){
      const {quality}=this.view;
      quality.set(act.slice(8));
      for(const button of ui.querySelectorAll('.qualitySetting button')){
        button.setAttribute('aria-pressed',String(button.dataset.act==='quality-'+quality.mode));
      }
      this.view.resize();
      this.invalidate();
      return;
    }
    if(act==='help'){this.welcome.open();return;}
    if(s.mode==='day'){this.day.action(act);return;}
    if(s.mode==='tour'){this.tour.action(act);return;}
    if(s.mode!=='home'&&s.mode!=='map'){this.player.action(act);return;}
    switch(act){
      case 'day':(this.day??=new MyDay(this)).open();break;
      case 'home':this.home();break;
      case 'hotel':this.show('hotel');break;
      case 'morning':this.tour.begin('pleney');break;
      case 'hotelRoute':
        Object.assign(s,{from:HOTEL,to:'Avoriaz',level:1});
        this.show('route');break;
      case 'explore':this.show('',true);break;
      case 'route':this.show('route');break;
      case 'ride':case 'search':
        Object.assign(s,{tab:'pistes',query:'',grade:'all',search:act==='search'});
        this.show('browse');
        if(s.search)byId('query')?.focus();break;
      case 'book':s.returnHome=s.mode==='home';this.show('guide');break;
      case 'close':this.close();break;
      case 'backFeature':this.select(s.origin);break;
      case 'start':this.player.start(s.selected);break;
      case 'fly':this.player.fly(s.route);break;
      case 'fit':
        s.focusStep=null;
        query('.step.chosen')?.classList.remove('chosen');
        this.fit();break;
      case 'reset':if(s.route||s.selected||s.panel==='hotel')this.fit();else o.reset();break;
      case 'flat':o.north(o.goal.pitch<1.55);break;
      case 'north':o.north(o.goal.pitch>1.55);break;
      case 'in':o.zoom(.67);break;
      case 'out':o.zoom(1.5);break;
      case 'stretch':s.expanded=!s.expanded;this.render();break;
      case 'swap':[s.from,s.to]=[s.to,s.from];this.plan();break;
      case 'level1':case 'level2':s.level=Number(act.at(-1));this.plan();break;
    }
  }
  click(e){
    const el=e.target.closest('button,[data-place],[data-feature]');
    if(!el)return;
    const a=el.dataset,s=this.state;
    if(a.act)return this.action(a.act);
    if(a.feature)return this.select(this.world.features[+a.feature]);
    if(a.station)return this.select(this.world.features[+a.station],s.selected);
    if(a.ride)return this.player.start(this.world.features[+a.ride]);
    if(a.place)return this.goPlace(this.world.labels[+a.place],2600);
    if(a.sector)return this.goPlace(this.routes.places.get(a.sector)[0].n.p,2900);
    if(a.filter){
      if(s.enabled.has(a.filter))s.enabled.delete(a.filter);
      else s.enabled.add(a.filter);
      if(a.filter===s.selected?.key&&!s.enabled.has(a.filter)){this.show();return;}
      query('.filters').outerHTML=filterBar(s.enabled);
      this.invalidate();
    }
    if(a.tab){s.tab=a.tab;this.render();}
    if(a.grade){s.grade=a.grade;this.render();}
    if(a.level){s.level=+a.level;this.plan();}
    if(a.step){
      const step=s.route.steps[+a.step];
      s.focusStep=s.focusStep===step?null:step;
      query('.step.chosen')?.classList.remove('chosen');
      el.classList.toggle('chosen',!!s.focusStep);
      if(s.expanded){
        s.expanded=false;
        query('.mapShell').classList.remove('expanded');
        this.bounds();
      }
      this.fit();
    }
  }
  bind(){
    ui.addEventListener('click',e=>this.click(e));
    byId('labels').addEventListener('click',e=>{
      if(this.state.mode==='home')this.click(e);
      else if(e.detail===0&&e.target.closest('[data-hotel]'))this.action('hotel');
    });
    ui.addEventListener('change',e=>{
      if(e.target.matches('select')){
        this.state[e.target.name]=e.target.value;
        this.plan();
      }
    });
    ui.addEventListener('input',e=>{
      if(e.target.id!=='query')return;
      this.state.query=e.target.value;
      byId('browseOptions').hidden=!!this.state.query;
      byId('browseRows').innerHTML=browseRows(this.world,this.state);
      byId('browseRows').scrollTop=0;
      watchScroll();
    });
    window.addEventListener('keydown',e=>{
      if(this.welcome?.active)return;
      if(e.key==='Escape'){this.close();return;}
      if(e.target.matches('input,select,textarea')||e.ctrlKey||e.altKey||e.metaKey)return;
      if(this.state.mode==='day'){
        if(this.day.key(e.key,true,e.repeat))e.preventDefault();
        return;
      }
      if(this.state.mode==='tour'){
        if(!e.repeat&&(e.key==='p'||e.key===' ')){this.tour.togglePause();e.preventDefault();}
        return;
      }
      if(this.state.mode==='map'&&this.orbit.key(e.key))e.preventDefault();
      else if(this.state.mode==='home'&&e.key==='Enter'&&e.target===document.body)this.action('hotel');
      else if(this.player.key(e.key,true,e.repeat))e.preventDefault();
    });
    window.addEventListener('keyup',e=>this.state.mode==='day'?this.day.key(e.key,false):this.player.key(e.key,false));
    window.addEventListener('resize',()=>{
      this.view.resize();
      this.bounds();
      if(this.state.mode==='map')this.fit(true);
      this.invalidate();
    });
    this.view.canvas.addEventListener('webglcontextlost',e=>{
      e.preventDefault();
      this.notify('Graphics paused. Restoring the mountain…');
    });
    this.view.canvas.addEventListener('webglcontextrestored',()=>this.invalidate());
  }
}
async function boot(){
  const data=await load();
  const view=await createView(data);
  progress(95,'Connecting pistes');
  await nextFrame();
  const app=new App(view);
  if(location.hostname==='127.0.0.1'&&location.search.includes('qa'))window.qa=app;
  await document.fonts.ready;
  await nextFrame();
  app.bounds();
  app.invalidate();
  await nextFrame();
  ready();
  app.welcome=welcome(app);
}
boot().catch(failed);
