import {DayNetwork,placeAt} from './day-router.js';
import {Journey,modes} from './day.js';
import {DayScene} from './day-scene.js';
import {dayMap} from './day-map.js';
import {dayChooser,destinations,destinationRows,dayHUD,cardCopy,compass,paused,fullMap,daySummary} from './day-panels.js';
import {metres,lengthText} from './icons.js';
import {watchScroll} from './welcome.js';

const id=x=>document.getElementById(x);
const ui=id('ui');
const write=(el,t)=>{if(el.textContent!==String(t))el.textContent=t;};

export class MyDay {
  keys=new Set();
  mode=modes[0];
  facts=true;
  constructor(app){
    this.app=app;
    this.net=new DayNetwork(app.world,app.routes);
    this.scene=new DayScene(app);
    this.plan=this.net.plan('first-morning');
    ui.addEventListener('input',e=>{
      if(e.target.id!=='daySearch')return;
      id('destList').innerHTML=destinationRows(this.net,e.target.value);
      id('destList').scrollTop=0;
      watchScroll();
    });
    ui.addEventListener('toggle',e=>{
      if(e.target.classList.contains('otherJoins'))watchScroll();
    },true);
    window.addEventListener('blur',()=>this.keys.clear());
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&this.playing)this.togglePause(true);
    });
  }
  get playing(){return !!this.game&&!this.game.complete&&!this.paused;}
  wake(){
    this.app.last=performance.now();
    this.app.invalidate();
  }
  reset(){
    this.scene.clear();
    this.game=null;
    this.overlay=null;
    this.paused=false;
    this.keys.clear();
    this.map=null;
    this.revision=null;
  }
  open(){
    this.app.clear();
    this.app.state.mode='day';
    this.app.lines.select(null);
    this.app.labels({mode:'day'});
    this.showChooser();
  }
  showChooser(scroll=false){
    this.reset();
    this.picker=false;
    this.scene.hotel();
    ui.innerHTML=dayChooser(this.net,this.plan,this.mode);
    watchScroll();
    if(scroll)ui.querySelector('.picked').scrollIntoView({block:'nearest'});
    this.wake();
  }
  start(){
    if(this.plan.gap)return;
    this.reset();
    this.game=new Journey(this.net,this.plan,this.mode,this.facts);
    this.render();
    this.wake();
  }
  exit(){
    this.reset();
    this.app.home();
  }
  back(){
    if(this.overlay)this.togglePause(false);
    else if(this.picker)this.showChooser();
    else if(this.playing)this.togglePause(true);
    else this.exit();
  }
  togglePause(force){
    if(!this.game||this.game.complete)return;
    this.paused=force??!this.paused;
    this.overlay=this.paused?'pause':null;
    this.keys.clear();
    const p=this.app.player;
    p.paused=this.paused;
    p.pointers.clear();p.starts.clear();p.keys.clear();p.updateInput();
    this.render();
    this.wake();
  }
  render(){
    const game=this.game;
    this.revision=game.revision;
    this.shownCard=null;
    this.map=null;
    if(game.complete){
      ui.innerHTML=daySummary(game);
      dayMap(id('summaryMap'),this.app.view,game,'summary')();
    }else if(this.overlay){
      ui.innerHTML=this.overlay==='map'?fullMap(game):paused(game,this.app.view.quality);
      if(this.overlay==='map'){
        const p=game.position();
        dayMap(id('bigMap'),this.app.view,game,'full')(p,compass(game,p).dir);
      }
    }else{
      // Bind the new run before its controls become interactive. A touch
      // between choosing a sign and the next GPU frame must not be lost.
      this.scene.prepare(game);
      ui.innerHTML=dayHUD(game);
      this.map=dayMap(id('dayMap'),this.app.view,game);
      if(id('tilt'))id('tilt').setAttribute('aria-pressed',String(!!this.app.player.tilt));
      this.readouts();
    }
    watchScroll();
  }
  readouts(){
    const g=this.game;
    const {phase,run}=g;
    const p=g.position(),c=compass(g,p);
    this.map(p,c.dir);
    write(id('dayClock'),g.clock);
    write(id('dayPlace'),placeAt(this.net,p));
    id('dayCompass').style.transform='rotate('+c.angle+'deg)';
    write(id('goalDist'),lengthText(c.distance));
    id('dayProgress').style.transform='scaleX('+g.progress+')';
    if(id('dayStats')){
      const speed=phase==='ride'?Math.round(run.speed*3.6)+' km/h · ':'';
      write(id('dayStats'),speed+metres(p.y)+' alt · '+lengthText(g.leg.length*(1-g.progress))+' left');
    }
    if(g.guided&&g.atSigns){
      write(id('signTimer'),Math.max(1,Math.ceil(g.span-g.time))+' s');
      id('signCount').style.transform='scaleX('+(1-g.progress)+')';
    }
    if(g.atSigns){
      id('signWarning').hidden=!g.warning;
      write(id('signWarning'),g.warning||'');
    }
    id('dayReminder').hidden=!g.reminder;
    id('dayRecovery').hidden=!g.recovery||g.reminder;
    write(id('dayRecovery').firstElementChild,g.recovery?.hint||'');
    const card=g.cards.current;
    if(this.shownCard!==card){
      this.shownCard=card;
      id('dayFact').innerHTML=card?cardCopy(card):'';
    }
    id('dayFact').hidden=!card||!!g.recovery||!!g.reminder;
  }
  action(key){
    const game=this.game;
    if(key==='exit'){this.exit();return;}
    if(key==='choose'){this.showChooser();return;}
    if(key.startsWith('mode-')){
      this.mode=modes[+key.slice(5)];
      if(!game){this.showChooser(true);return;}
      game.setMode(this.mode);
      this.render();
    }
    if(!game){
      if(key==='plan-custom'){
        this.picker=true;
        ui.innerHTML=destinations(this.net);
        watchScroll();
        if(!navigator.maxTouchPoints)id('daySearch').focus();
      }else if(key.startsWith('plan-')||key.startsWith('dest-')){
        this.plan=key.startsWith('dest-')?this.net.plan('custom',+key.slice(5)):this.net.plan(key.slice(5));
        this.showChooser(true);
      }else if(key==='begin')this.start();
      return;
    }
    if(key==='again'){this.mode=modes[2];this.start();return;}
    if(game.complete)return;
    if(key==='pause'||key==='resume'){this.togglePause(key==='pause');return;}
    if(key==='homeward'&&this.paused){
      if(game.headForHotel())this.togglePause(false);
      else this.render();
      return;
    }
    if(key==='map'){
      this.togglePause(true);
      this.overlay='map';
      this.render();
      return;
    }
    if(this.paused)return;
    if(key.startsWith('sign-'))game.choose(game.options[+key.slice(5)]);
    if(key.startsWith('pace-')){
      game.setPace(key.slice(5));
      for(const b of ui.querySelectorAll('.pace button'))b.setAttribute('aria-pressed',String(b.dataset.act===key));
    }
    switch(key){
      case 'walk':game.walking=!game.walking;this.render();break;
      case 'skip':game.skip();break;
      case 'tilt':this.app.player.toggleTilt();break;
      case 'dismiss':game.reminder=false;break;
      case 'hideRecovery':game.recovery=null;break;
      case 'hideFact':game.cards.clear();break;
      case 'facts':
        game.cards.toggle();
        this.facts=game.cards.enabled;
        id('facts').setAttribute('aria-pressed',String(this.facts));
        break;
    }
    if(this.revision!==game.revision)this.render();
    else this.readouts();
    this.wake();
  }
  key(key,down,repeat=false){
    const game=this.game;
    if(!game||game.complete)return false;
    key=key.toLowerCase();
    if(key==='p'&&down&&!repeat){this.togglePause();return true;}
    if(this.paused)return false;
    if(game.phase==='walk'&&['w','s','a','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key)){
      if(down){this.keys.add(key);game.walking=false;}
      else this.keys.delete(key);
      if(!repeat)this.wake();
      return true;
    }
    if(game.phase==='ride'&&['a','s','d','arrowleft','arrowright','arrowdown',' '].includes(key)){
      return this.app.player.key(key,down,repeat);
    }
    if(game.atSigns&&down){
      const signs=[...ui.querySelectorAll('.daySign,.otherJoins summary')].filter(s=>s.offsetHeight);
      const index=signs.indexOf(document.activeElement);
      if(['arrowup','arrowdown'].includes(key)){
        const delta=key==='arrowup'?-1:1;
        signs[index<0?0:(index+delta+signs.length)%signs.length]?.focus();
        return true;
      }
    }
    return false;
  }
  update(dt){
    if(!this.game){this.scene.hotel();return false;}
    const g=this.game,p=this.app.player;
    if(this.playing){
      const held=(a,b)=>Number(this.keys.has(a)||this.keys.has(b));
      const forward=held('w','arrowup')-held('s','arrowdown');
      const steer=g.phase==='walk'?held('d','arrowright')-held('a','arrowleft'):p.manual||p.lean||0;
      g.advance(dt,{forward,steer,brake:p.brake});
      if(g.phase!=='walk')this.keys.clear();
    }
    if(this.revision!==g.revision)this.render();
    this.scene.update(g,dt);
    if(this.map)this.readouts();
    if(!this.playing)return false;
    const idle=g.atSigns&&!g.guided||g.phase==='walk'&&!g.autoWalk&&!this.keys.size;
    return !idle||!!g.cards.current||this.scene.easeTime<.65;
  }
}
