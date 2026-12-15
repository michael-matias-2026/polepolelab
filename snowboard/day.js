// The state machine has no dependency on the DOM or WebGL. The browser and
// the offline journey tests both drive advance() and choose() on this class.
import {at, clamp, mix, tangent} from './geo.js';
import {Run, surface} from './simulation.js';
import {gap, edgeName, signpost, placeAt, reasonFor, makeLeg, permitted} from './day-router.js';

export const modes=['Guided','Recommended','On my own'];
export const practice='Practice only. On the mountain, follow the real signs, the piste map and your instructor.';
export const headHome="Time to think about heading home. Check today's last-lift times on the piste map.";
export const liftTip=lift=>lift==='chair_lift'?'chairlift':
  lift==='gondola'||lift==='cable_car'?'gondola':lift==='magic_carpet'?null:'draglift';

export class Cards {
  constructor(data,enabled=true){
    this.data=data;
    this.enabled=enabled;
    this.seen=new Set();
    this.counts=new Map();
  }
  clear(){this.current=null;this.left=0;}
  toggle(){this.enabled=!this.enabled;this.clear();}
  advance(dt){if(this.current&&(this.left-=dt)<=0)this.clear();}
  show(item){
    if(!this.enabled||!item||this.current)return;
    this.current=item;
    this.left=8;
    this.seen.add(item.id);
    return item;
  }
  fact(anchor){
    const choices=this.data.facts.filter(x=>!this.seen.has(x.id));
    return this.show(choices.find(x=>x.anchor===anchor)||choices.find(x=>x.anchor==='any'));
  }
  tip(when,repeat=false){
    const choices=this.data.tips.filter(x=>x.when===when);
    const count=this.counts.get(when)||0;
    if(!choices.length||!repeat&&count>=choices.length)return;
    const item=this.show(choices[count%choices.length]);
    if(item)this.counts.set(when,count+1);
    return item;
  }
}

export function summary(legs,decisions){
  const lifts=[],pistes=[];
  let metres=0,vertical=0,prev;
  for(const leg of legs){
    if(leg.kind==='lift')lifts.push({name:leg.name,down:leg.down,length:leg.length});
    if(leg.kind==='ride'){
      metres+=leg.length;
      vertical+=leg.vertical;
      // Meeting another line splits a ride in the graph, not in the log.
      if(prev?.kind!=='ride'||prev.f.name!==leg.f.name||prev.f.grade!==leg.f.grade||
        !leg.f.name&&prev.f!==leg.f)pistes.push({name:leg.name,grade:leg.f.grade,length:0});
      pistes.at(-1).length+=leg.length;
    }
    prev=leg;
  }
  const choices=decisions.filter(x=>x.options>1);
  return {lifts,pistes,metres,vertical,junctions:choices.length,matched:choices.filter(x=>x.onPath).length,
    manual:choices.filter(x=>x.manual).length,manualMatched:choices.filter(x=>x.manual&&x.onPath).length};
}

export function clockText(seconds){
  const two=n=>String(n).padStart(2,'0');
  return two((9+Math.floor(seconds/3600))%24)+':'+two(Math.floor(seconds/60)%60);
}

function runFor(leg,height){
  const {f,line,down}=leg;
  const piece={...f,path:line,track:line,length:leg.length,start:leg.from.p,end:leg.to.p,
    drop:f.lift?f.drop:leg.vertical,down};
  const run=new Run(piece,height);
  run.journey=true;
  return run;
}

function walkFor(leg,height){
  return {f:{},line:leg.line,width:5,height,walk:true,s:0,total:leg.line.at(-1).s,offset:0,
    speed:0,carve:0,elapsed:0,motion:0};
}

const ground=(height,p)=>({x:p.x,z:p.z,y:surface(height,p.x,p.z)});
const lerp=(a,b,t)=>({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t)});
const smooth=t=>t*t*(3-2*t);
const direction=(run,s)=>tangent(run.line,s,run.f.lift?38:9);

export class Journey {
  constructor(net,plan,mode=modes[0],facts=true){
    if(plan.gap||!plan.stages.length)throw Error(plan.gap||'No journey');
    this.net=net;
    this.plan=plan;
    this.height=net.world.height;
    this.mode=mode;
    this.cards=new Cards(net.world.day,facts);
    this.stages=plan.stages.map(({target,edges})=>({target,edges:edges.slice()}));
    this.legs=[];
    this.decisions=[];
    this.node=net.hotel;
    this.seconds=0;
    this.elapsed=0;
    this.revision=0;
    this.pace='Normal';
    this.pending=[];
    this.arrived=new Set();
    this.transition();
  }
  get guided(){return this.mode===modes[0];}
  get stage(){return this.stages[0];}
  get goal(){
    const target=(this.offRoute?this.offRoute.stages[0]:this.stage)?.target;
    if(!target)return this.net.homeGoal();
    if(this.phase==='walk'&&!this.leg.returning&&!this.earlyReturn)
      return {...target,to:this.leg.to,label:this.leg.name,home:false};
    const e=target.required[0];
    if(e?.f?.lift&&this.leg?.edges[0]!==e){
      return {...target,to:e.a,label:e.f.name+(e.down?' down':' base')};
    }
    return target;
  }
  // Show the detour and its new return immediately, including any walk to
  // the chosen piste. The old plan remains intact until the choice is ridden.
  get remaining(){
    return this.offRoute?[...this.leg.edges,...this.pending.flatMap(l=>l.edges),...this.offRoute.edges]:
      this.stages.flatMap(s=>s.edges);
  }
  get travelling(){
    return !this.complete&&!this.atSigns&&this.phase!=='strap';
  }
  get canHeadHome(){
    return !this.complete&&!this.leg.returning&&!this.leg.down&&!this.earlyReturn;
  }
  headForHotel(){
    if(!this.canHeadHome)return false;
    // Finish the current run or lift, including a sign's short approach.
    // Reroute from the next decision point without moving the character.
    const last=this.travelling?this.pending.at(-1)||this.leg:this.legs.at(-1);
    const route=this.net.solve(last.to,[this.net.homeGoal()],gap(last.edges.at(-1)));
    if(route.gap||!route.edges.length){
      this.homeGap=route.gap||'No connected return at the next junction.';
      return false;
    }
    this.homeGap=null;
    this.earlyReturn=true;
    this.reminder=false;
    this.recovery=null;
    if(this.travelling)this.offRoute=route;
    else{
      this.stages=route.stages;
      if(this.atSigns)this.signs();
    }
    this.revision++;
    return true;
  }
  get clock(){return clockText(this.seconds);}
  get result(){return summary(this.legs,this.decisions);}
  get recommended(){return this.mode===modes[2]?null:this.best;}
  get reason(){return reasonFor(this.recommended,this.stage,this.stages[1]);}
  get complete(){return this.phase==='summary';}
  get atSigns(){return this.phase==='junction';}
  get autoWalk(){return this.guided||this.walking||this.phase==='transfer';}
  get progress(){
    if(this.phase==='walk'||this.phase==='transfer'||this.phase==='ride'||this.phase==='lift')return this.run.s/this.run.total;
    return clamp(this.time/(this.span||1),0,1);
  }
  get anchor(){
    const f=this.leg?.f;
    if(f?.name==='Piste B')return 'Piste B';
    if(f?.name==='Piste G/Grizzli')return 'Grizzli';
    if(f?.name==='Super-Morzine'||f?.name==='Zore')return 'Super-Morzine';
    if(f?.name==='Pléney'||f?.name==='Zone débutants')return 'Pléney';
    if(f?.name==='Chavannes'||f?.name==='Tapis Chavannes')return 'Chavannes';
    return this.place;
  }
  setPhase(phase,span=0){
    this.phase=phase;
    this.span=span;
    this.time=0;
    this.revision++;
    this.warning=null;
    this.cards.clear();
  }
  setMode(mode){
    if(!modes.includes(mode))return;
    this.mode=mode;
    this.walking=false;
    if(this.run)this.run.guided=this.guided;
    if(this.atSigns)this.time=0;
    this.revision++;
  }
  setPace(pace){
    if(!['Chill','Normal','Fast'].includes(pace))return;
    this.pace=pace;
    if(this.run)this.run.pace=pace;
  }
  transition(){
    if(this.pending.length){this.begin(this.pending.shift());return;}
    if(this.offRoute){
      this.stages=this.offRoute.stages;
      this.offRoute=null;
    }
    while(this.stage&&!this.stage.edges.length)this.stages.shift();
    this.place=placeAt(this.net,this.node.p);
    if(!this.stage){
      if(this.node!==this.net.hotel)throw Error('Disconnected return');
      this.setPhase('summary');
      return;
    }
    const expected=this.stage.edges;
    const first=expected[0];
    if(first.a!==this.node)throw Error('Disconnected leg at '+this.node.id);
    if(first.access||this.leg?.kind==='walk'&&!this.leg.returning&&first.f?.lift){
      this.begin(makeLeg([first]));
      return;
    }
    if(this.leg?.kind==='lift'&&!this.leg.down){
      this.setPhase('strap',2.8);
      return;
    }
    this.signs();
  }
  signs(){
    const previous=this.legs.at(-1)?.edges.at(-1);
    this.options=signpost(this.net,this.node,previous&&gap(previous),this.stage.edges,this.facing);
    this.best=this.options.find(c=>c.onPath&&permitted(c.e));
    if(!this.best)throw Error('No beginner sign at '+this.node.id);
    this.setPhase('junction',this.options.length>1?5:3.2);
    this.cards.tip('junction');
    if(!this.cards.current&&!this.arrived.has(this.place)){
      this.arrived.add(this.place);
      if(this.net.world.day.facts.some(f=>f.anchor===this.place))this.cards.fact(this.place);
    }
  }
  // Compute a real way back before moving. An unreachable spur stays visible
  // on the signpost with an explicit gap message, never a hidden reset.
  recover(choice){
    const leg=choice.legs.at(-1),end=leg.to;
    const targets=this.stages.map(s=>s.target);
    if(leg.down||end===this.net.hotel)targets.splice(0,targets.length,this.net.homeGoal());
    else if(end===targets[0].to)targets.shift();
    const bridge=gap(leg.edges.at(-1));
    let route=this.net.solve(end,targets,bridge);
    let home=false;
    if(route.gap){
      home=true;
      route=this.net.solve(end,[this.net.homeGoal()],bridge);
    }
    if(route.gap)return {gap:'No green and blue way back from '+choice.name+' in this map. Choose another sign.'};
    const back=route.stages[0]?.edges||[];
    const via=back.find(x=>x.f?.lift&&x.f.name)||back.find(x=>x.f?.name)||back[0];
    const name=choice.name.startsWith('Unnamed')?'This '+choice.color+' link':choice.name;
    let hint=leg.down?'Heading back to Morzine.':name+' takes you off the plan.';
    if(home)hint+=' Only the return home connects here.';
    const first=back.find(x=>x.f?.name);
    if(via?.access)hint+=' Walk from '+via.base+' back to the hotel.';
    else if(via?.f?.lift&&first&&first!==via)hint+=' Take '+first.f.name+' toward the '+via.f.name+' lift.';
    else if(via?.f?.lift)hint+=' Look for the '+via.f.name+' lift '+(via.down?'down':'to get back on track')+'.';
    else if(via)hint+=' Rejoin via '+edgeName(via)+'.';
    return {...route,via,hint,home};
  }
  choose(choice,manual=true){
    if(!this.atSigns||!this.options.includes(choice))return false;
    if(!choice.onPath){
      const route=this.recover(choice);
      if(route.gap){this.warning=route.gap;this.time=0;return false;}
      if(route.home||choice.e.down&&!this.stage.target.home)this.earlyReturn=true;
      this.offRoute=route;
      this.recovery=route;
    }else{
      this.recovery=null;
    }
    this.decisions.push({node:this.node.id,options:this.options.length,name:choice.name,
      onPath:choice.onPath,manual,mode:this.mode});
    this.pending=choice.legs.slice();
    this.begin(this.pending.shift());
    return true;
  }
  begin(leg){
    this.leg=leg;
    this.homeGap=null;
    this.walking=false;
    this.place=placeAt(this.net,leg.from.p);
    const walking=leg.kind==='walk'||leg.kind==='transfer';
    const run=this.run=walking?walkFor(leg,this.height):runFor(leg,this.height);
    this.facing=direction(run,0);
    run.pace=this.pace;
    run.guided=this.guided;
    if(leg.kind==='lift'){
      this.setPhase('board',1.8);
      // Fast-forward long cables. Leave time to read a tip on short lifts.
      this.rate=clamp(run.total/run.speed/21,1,24);
    }else if(walking){
      this.setPhase(leg.kind);
      this.rate=leg.kind==='walk'?16:clamp(run.total/5.5,1.5,8)/1.2;
      if(leg.kind==='walk'&&!leg.returning)this.cards.fact('Morzine');
    }else{
      this.setPhase('ride');
      if(['Grizzli','Piste B'].includes(this.anchor)&&leg.f.grade==='blue'&&!this.arrived.has(this.anchor)&&leg.length>125){
        this.cards.fact(this.anchor);
        this.arrived.add(this.anchor);
      }else if(leg.length>55)this.cards.tip('ride_start');
    }
  }
  finishLeg(){
    const leg=this.leg;
    this.node=leg.to;
    this.legs.push(leg);
    if(!this.offRoute){
      for(const edge of leg.edges)if(this.stage.edges.shift()!==edge)throw Error('Route left its graph edge');
    }
    this.facing=direction(this.run,this.run.total);
    this.transition();
  }
  get cabin(){
    const run=this.run,p=run.position(),t=direction(run,run.s);
    if(run.surfaceLift)return p;
    // The carrier follows one of the twin cables. Measure the traveller at
    // floor / boot height, not at the overhead grip of the vehicle.
    const chair=run.f.lift==='chair_lift',lane=chair?3.05:2.25;
    const seat=chair?.32:0;
    return {x:p.x-t.z*lane+t.x*seat,z:p.z+t.x*lane+t.z*seat,y:p.y-(chair?3.22:3.61)};
  }
  position(){
    const run=this.run;
    if(this.phase==='walk'||this.phase==='transfer'){
      const p=at(run.line,run.s),t=direction(run,run.s);
      const offset=run.offset*clamp(Math.min(run.s,run.total-run.s)/10,0,1);
      return ground(this.height,{x:p.x-t.z*offset,z:p.z+t.x*offset});
    }
    if(this.phase==='ride')return run.position();
    if(this.phase==='lift')return this.cabin;
    if(this.phase==='board')return lerp(ground(this.height,this.leg.from.p),this.cabin,smooth(this.progress));
    if(this.phase==='unload')return lerp(this.cabin,ground(this.height,this.leg.to.p),smooth(this.progress));
    return ground(this.height,this.node.p);
  }
  walk(dt,input){
    const run=this.run;
    const manual=!this.autoWalk;
    const forward=manual?(input.forward||0):1;
    const lateral=this.phase==='walk'?input.steer||0:0;
    const speed=this.rate*1.2;
    run.speed=forward||lateral?1.2:0;
    run.s=clamp(run.s+forward*speed*dt,0,run.total);
    run.offset=clamp(run.offset+lateral*dt*4,-3.6,3.6);
    run.elapsed+=dt;
    if(run.speed){run.motion+=dt;this.seconds+=dt*this.rate;}
    if(run.s>=run.total)this.finishLeg();
  }
  skip(){
    if(!['walk','lift'].includes(this.phase))return;
    const run=this.run;
    this.seconds+=(run.total-run.s)/(this.phase==='lift'?run.speed:1.2);
    run.s=run.total;
    if(this.phase==='lift'){
      run.finished=true;
      this.setPhase('unload',1.65);
    }else this.finishLeg();
    this.checkTime();
  }
  checkTime(){
    if(this.seconds>=6*3600&&!this.reminded){this.reminded=true;this.reminder=true;}
  }
  tick(dt,input){
    const run=this.run;
    this.time+=dt;
    this.elapsed+=dt;
    this.cards.advance(dt);
    switch(this.phase){
      case 'walk':case 'transfer':this.walk(dt,input);break;
      case 'board':
        this.seconds+=dt*35/this.span;
        if(this.time>=this.span-1e-8){
          this.setPhase('lift');
          if(!this.cards.tip(liftTip(run.f.lift),true))this.cards.fact(this.anchor);
        }
        break;
      case 'lift':{
        const before=run.elapsed;
        run.advance(dt*this.rate);
        this.seconds+=run.elapsed-before;
        if(run.finished)this.setPhase('unload',1.65);
        else if(this.time<15&&!this.cards.current)this.cards.fact(this.anchor);
        break;
      }
      case 'unload':if(this.time>=this.span-1e-8)this.finishLeg();break;
      case 'strap':if(this.time>=this.span-1e-8)this.signs();break;
      case 'junction':
        if(this.guided&&this.time>=this.span-1e-8)this.choose(this.best,false);
        break;
      case 'ride':{
        const before=run.motion;
        run.guided=this.guided&&!input.steer;
        run.advance(dt,input.steer||0,input.brake||false);
        this.seconds+=run.motion-before;
        if(run.finished)this.finishLeg();
        else if(!this.cards.current&&run.remaining>65){
          if(run.slope>.22)this.cards.tip('steep');
          if(Math.abs(run.carve)>.42)this.cards.tip('turn');
          if(this.time>23)this.cards.tip('any');
        }
        break;
      }
    }
    this.checkTime();
  }
  advance(dt,input={}){
    if(!Number.isFinite(dt)||dt<=0)return;
    // Keep caption boundaries, boarding, physics and card lifetimes stable
    // across frame rates. Never assume that someone accepted a manual sign.
    while(dt>1e-8&&!this.complete){
      const step=Math.min(dt,1/30);
      this.tick(step,input);
      dt-=step;
    }
  }
}
