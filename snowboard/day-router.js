import {dist, dist3, title, caps, category, HOTEL} from './geo.js';
import {Queue, eligible, sectors} from './router.js';

export const gap = e => !e.f && !e.access;
export const kind = e => e.access ? 'walk' : !e.f || e.f.kind==='connection' && e.f.grade==='other' ?
  'transfer' : e.f.lift ? 'lift' : 'ride';
export const permitted = e => !e.f || eligible(e.f,1);
export function edgeName(e) {
  if(e.access)return e.returning?HOTEL:e.base+' base';
  const f=e.f;
  if(!f)return 'On foot';
  if(f.name)return f.name;
  if(kind(e)==='transfer')return 'Walking link';
  if(!f.lift&&!f.deck&&(f.kind==='connection'||f.length<100))return 'Unnamed link';
  return title(f);
}
const grades = ['green','blue'];
const collator=new Intl.Collator('fr');
const byName = (a,b) => collator.compare(a.label,b.label);
const distance = edges => edges.reduce((d,e)=>d+e.length,0);
const checkpoint = (n,label,home=false) => ({from:n,to:n,label,required:[],home});
const follow = (edges,label,home=false) => ({
  from:edges[0].a,to:edges.at(-1).b,label,required:edges,home
});

// All geometry here is directed. Paths can be sliced in the middle of a
// feature, as well as ridden in reverse on the two valley gondolas.
export function points(e) {
  if(e.access)return e.path;
  if(!e.f)return [e.a.p,e.b.p];
  if(e.f.lift)return e.down ? e.f.track.slice().reverse() : e.f.track;
  return e.i<e.j ? e.f.path.slice(e.i,e.j+1) : e.f.path.slice(e.j,e.i+1).reverse();
}
export function lineFor(edges) {
  const line=[];
  for(const e of edges)for(const p of points(e)){
    const prev=line.at(-1);
    const d=prev?dist3(prev,p):0;
    if(prev&&d<.001)continue;
    line.push({x:p.x,y:p.y,z:p.z,s:(prev?.s||0)+d});
  }
  return line;
}

// Rank only beginner-compatible routes. These weights are for the game,
// separate from both the planner's time estimate and the simulated clock.
function weight(e) {
  if(e.access)return e.time;
  if(gap(e))return e.time+14;
  const f=e.f;
  if(f.lift)return e.time+(/platter|drag|t-bar|rope/.test(f.lift)?390:0);
  if(kind(e)==='transfer')return e.time;
  const grade=f.grade==='green'?.77:1.04;
  const steep=Math.max(0,f.steep-24)*.022;
  // Charge distance on shallow or rising stretches, even inside a blue run.
  let flat=0;
  for(let i=e.i;i<e.j;i++){
    const a=f.path[i],b=f.path[i+1],d=b.s-a.s;
    if(a.y-b.y<.035*d)flat+=d*.16;
  }
  const cover=f.name==='Piste G/Grizzli'?.85:1; // grizzli-trees
  return (e.time*(grade+steep)+flat)*cover;
}

export class DayNetwork {
  constructor(world,routes){
    this.world=world;
    this.routes=routes;
    this.graph=routes.graph;
    this.hotel=routes.places.get(HOTEL)[0].n;
    this.extras=new Map();
    this.weights=new Map();
    this.stations=new Map();
    this.ways=new Map();
    this.cache=new Map();
    const add=(a,e)=>{
      if(!this.extras.has(a))this.extras.set(a,[]);
      this.extras.get(a).push(e);
    };
    for(const f of world.features){
      for(const way of f.ids)this.ways.set(way,f);
      if(!f.lift||!this.graph.links.has(f.id))continue;
      this.graph.links.get(f.id).forEach((n,side)=>this.stations.set(n,{f,side}));
    }
    // Never change the planner graph. These extra edges belong only to My
    // Day. Access is terminal-only and never a shortcut between gondolas.
    for(const {lift:f,distance:length,path} of world.access){
      const [base,top]=this.graph.links.get(f.id);
      const walk={access:true,base:f.name,length,time:length/1.2};
      add(this.hotel,{...walk,a:this.hotel,b:base,path});
      add(base,{...walk,a:base,b:this.hotel,path:path.slice().reverse(),returning:true});
      if(f.twoWay){
        const up=base.edges.find(e=>e.f===f);
        add(top,{...up,a:top,b:base,down:true});
      }
    }
    for(const n of [this.hotel,...this.graph.nodes]){
      for(const e of this.out(n))this.weights.set(e,weight(e));
    }
    this.destinations=this.makeDestinations();
  }
  out(n){
    const extra=this.extras.get(n);
    return extra ? [...n.edges,...extra] : n.edges;
  }
  // Recover the exact directed edges of a mapped feature. Stops along it
  // remain playable junctions, including when the piste itself is the goal.
  featureEdges(f,down=false){
    const pair=this.graph.links.get(f.id);
    if(!pair)return [];
    const result=[];
    let n=pair[+down],i=0;
    do{
      const e=this.out(n).find(e=>e.f===f && !!e.down===down && e.i===i && e.j>i);
      if(!e)return [];
      result.push(e);
      i=e.j;
      n=e.b;
    }while(n!==pair[+!down]&&result.length<f.path.length);
    return result;
  }
  // Dijkstra's state retains the incoming piste for the change penalty and
  // the last inferred gap. Never join two estimate-only walks in a row.
  path(from,to,lastGap=false,level=1){
    if(from===to)return [];
    if(from.isolated||to.isolated)return null;
    const queue=new Queue(),seen=new Map();
    const stride=this.world.features.length+2;
    const key=(n,g,e)=>n.id*stride+(g?1:e&&kind(e)==='ride'?e.f.id+2:0);
    const first={n:from,gap:lastGap,cost:0};
    seen.set(key(from,lastGap),first);
    queue.push(first);
    while(queue.list.length){
      const cur=queue.pop();
      if(seen.get(key(cur.n,cur.gap,cur.edge))!==cur)continue;
      if(cur.n===to){
        const path=[];
        for(let v=cur;v.edge;v=v.prev)path.push(v.edge);
        return path.reverse();
      }
      for(const e of this.out(cur.n)){
        const bridge=gap(e);
        if(bridge&&cur.gap || e.f&&!eligible(e.f,level) || e.b===this.hotel&&to!==this.hotel)continue;
        // On overlapping ways prefer keeping the same name to swapping
        // signs for a few metres of numerically identical centreline.
        const change=cur.edge?.f&&e.f&&cur.edge.f!==e.f&&kind(cur.edge)==='ride'&&kind(e)==='ride';
        const cost=cur.cost+this.weights.get(e)+(change?5:0);
        const k=key(e.b,bridge,e);
        if((seen.get(k)?.cost??Infinity)<=cost)continue;
        const next={n:e.b,cost,prev:cur,edge:e,gap:bridge};
        seen.set(k,next);
        queue.push(next);
      }
    }
    return null;
  }
  makeDestinations(){
    const items=[];
    for(const [name,entries] of this.routes.places){
      if(name===HOTEL)continue;
      items.push({label:name,group:name.includes(' · top')?'Lift tops':name.includes(' · base')?'Lift bases':'Places',
        targets:entries.map(x=>checkpoint(x.n,name))});
    }
    // Include named map points even when they are outside the ski graph.
    // As in the route finder, an isolated destination gets a gap explanation.
    for(const p of this.world.labels){
      if(!['peak','station'].includes(p.kind)||items.some(x=>x.label===p.name))continue;
      const label=p.name+(p.kind==='peak'?' · summit':' · station');
      if(items.some(x=>x.label===label))continue;
      let best,range=90;
      for(const n of this.graph.nodes){
        if(Math.abs(n.p.y-p.alt)>14)continue;
        const d=dist(n.p,p);
        if(d<range){best=n;range=d;}
      }
      items.push({label,group:'Places',targets:best?[checkpoint(best,label)]:[]});
    }
    for(const f of this.world.features){
      if(!f.name)continue;
      if(f.lift){
        // A truncated cable may have no upper station inside the extract.
        // Keep it searchable but do not manufacture a station at the edge.
        if(f.clipped&&f.lift!=='zip_line'){
          const label=f.name+' · top';
          if(!items.some(x=>x.label.startsWith(label)))items.push({label,group:'Lift tops',targets:[]});
        }
        continue;
      }
      const route=this.featureEdges(f);
      const label=f.name+' · '+caps(f.grade)+' · '+Math.round(f.length)+' m';
      items.push({label,group:'Pistes',feature:f,targets:route.length?[follow(route,f.name)]:[]});
    }
    const order=['Places','Lift tops','Pistes','Lift bases'];
    return items.sort((a,b)=>order.indexOf(a.group)-order.indexOf(b.group)||byName(a,b));
  }
  homeGoal(){return checkpoint(this.hotel,'Hotel',true);}
  objectives(id){
    const lift=(name,home=false,down=false)=>{
      const f=this.world.features.find(f=>f.lift&&f.name===name);
      const edges=f&&this.featureEdges(f,down);
      if(!edges?.length)throw Error('Missing lift link at '+name+'.');
      return follow(edges,name+(down?' down':''),home);
    };
    const trail=(way,label,home=false)=>{
      const f=this.ways.get(way),edges=f&&this.featureEdges(f);
      if(!edges?.length)throw Error('Missing piste link at '+label+'.');
      return follow(edges,label,home);
    };
    const home=this.homeGoal();
    const pleney=()=>lift('Pléney',true,true);
    const superM=()=>lift('Super-Morzine',true,true);
    switch(id){
      case 'first-morning':{
        const zone=this.ways.get(286275380);
        const finish=this.graph.links.get(zone.id)[1];
        // The gondola is beside the finish. Approach the Viking carpet on
        // the graph, then use its green spur for two genuine lower laps.
        return [lift('Pléney'),lift('Viking'),trail(1450694266,'Zone débutants · lap 1'),
          lift('Viking'),checkpoint(finish,'Zone débutants · lap 2'),pleney(),home];
      }
      case 'to-les-gets':
        return [lift('Pléney'),lift('Chavannes'),lift('Tapis Chavannes'),
          trail(1450691885,'Chavannes green'),lift('Croix',true),lift('Nauchets Express',true),
          lift('Fys',true),pleney(),home];
      case 'super-morzine-bowl':
        return [lift('Super-Morzine'),lift('Zore'),trail(1069028872,'Séraussaix'),
          lift('Séraussaix',true),superM(),home];
      case 'avoriaz-day':
        return [lift('Super-Morzine'),lift('Zore'),lift('Proclou'),
          checkpoint(this.routes.places.get('Dromonts 1 · top')[0].n,'Avoriaz'),
          lift('Séraussaix',true),superM(),home];
      default:throw Error('No matching day plan.');
    }
  }
  solve(from,targets,lastGap=false){
    const stages=[];
    let at=from;
    for(const target of targets){
      const access=this.path(at,target.from,lastGap);
      if(!access){
        const harder=this.path(at,target.from,lastGap,2);
        const blocked=harder?.find(e=>!permitted(e));
        const why=blocked?'The link needs '+edgeName(blocked)+' ('+blocked.f.grade+').':
          'The map has no connected green and blue path here.';
        return {gap:'Gap on the way to '+target.label+'. '+why};
      }
      const edges=[...access,...target.required];
      if(!edges.every(permitted))return {gap:target.label+' includes a harder or ungraded section.'};
      if(edges.length){
        stages.push({target,edges});
        lastGap=gap(edges.at(-1));
      }
      at=target.to;
    }
    const edges=stages.flatMap(s=>s.edges);
    return {stages,edges,length:distance(edges),cost:edges.reduce((t,e)=>t+this.weights.get(e),0)};
  }
  plan(id,selection=0){
    const key=id==='custom'?'custom-'+selection:id;
    if(this.cache.has(key))return this.cache.get(key);
    const custom=this.destinations[selection];
    const spec=id==='custom'?{id,title:custom.label,summary:'Choose a destination and practise the trip there and back.'}:
      this.world.day.plans.find(p=>p.id===id);
    let route;
    if(id==='custom'){
      const f=custom.feature;
      if(f&&!grades.includes(f.grade)){
        const grade=f.grade==='other'?'ungraded':f.grade;
        route={gap:edgeName({f})+' is '+grade+'. Day plans only recommend green and blue pistes.'};
      }
      else if(!custom.targets.length)route={gap:'No mapped ski connection to '+custom.label+'. Try another destination.'};
      else {
        const choices=custom.targets.map(t=>this.solve(this.hotel,[t,this.homeGoal()]));
        route=choices.filter(r=>!r.gap).sort((a,b)=>a.cost-b.cost)[0]||choices[0];
      }
    }else{
      try{route=this.solve(this.hotel,this.objectives(id));}
      catch(e){route={gap:e.message};}
    }
    const day={...spec,...route,selection};
    this.cache.set(key,day);
    return day;
  }
}

// A sign names a real feature. A short approach across an inferred gap is
// shown on that sign and walked before committing to the selected line.
// Keep one main blade per signed line. Separate walk-ins to other vertices
// on that line stay individually playable in the additional approaches.
function routesOut(net,n,wasGap,expected) {
  const signs=new Map(),choices=[];
  function add(way){
    const e=way.at(-1),first=way[0];
    const direct=way.length===1;
    const id=e.access?'hotel':gap(e)?'walk'+e.b.id:[e.f.id,!!e.down,e.i<e.j].join('/');
    const onPath=way.every((edge,i)=>expected[i]===edge);
    const option={id,way,e,direct,onPath};
    choices.push(option);
    const prev=signs.get(id);
    const replace=!prev || onPath || !prev.onPath && !prev.direct &&
      (direct||first.length<prev.way[0].length);
    if(replace)signs.set(id,option);
  }
  for(const e of net.out(n)){
    if(!gap(e))add([e]);
    else if(!wasGap){
      for(const next of net.out(e.b))if(!gap(next))add([e,next]);
      if(expected.length===1&&expected[0]===e)add([e]);
    }
  }
  for(const c of choices)c.alternate=signs.get(c.id)!==c;
  return choices;
}

const namedStation=(net,n)=>{
  const station=net.stations.get(n);
  return station?.f.name ? station.f.name+(station.side?' top':' base') : '';
};

function leadsTo(net,e){
  if(e.access)return e.returning?'Hotel':e.base;
  const f=e.f;
  if(f?.lift){
    if(e.down)return 'Morzine';
    if(f.name==='Chavannes'||f.name==='Chavannes Express')return 'Chavannes · Les Gets';
    return edgeName(e)+' top';
  }
  const end=f?net.graph.links.get(f.id)[Number(e.i<e.j)]:e.b;
  const station=namedStation(net,end);
  if(station)return station;
  // A named next run or a lift at the end of the actual line is preferable
  // to a village across the ridge. Follow only the directed graph.
  const visited=new Set(),queue=[end];
  while(queue.length&&visited.size<12){
    const node=queue.shift();
    if(visited.has(node))continue;
    visited.add(node);
    const exits=net.out(node).filter(x=>x.f!==f);
    const lift=exits.find(x=>x.f?.lift)||exits.filter(gap)
      .map(x=>net.out(x.b).find(y=>y.f?.lift)).find(Boolean);
    if(lift)return edgeName(lift)+(lift.down?' top':' base');
    const next=exits.find(x=>x.f?.name&&x.f.name!==f?.name);
    if(next)return next.f.name;
    for(const x of exits)if(x.f&&!x.f.lift)queue.push(x.b);
  }
  const onward=net.out(end).find(x=>x.f?.name);
  if(onward)return edgeName(onward)+(onward.f.grade?' · '+onward.f.grade:'');
  return (f?.clipped?'map edge near ':'end near ')+placeAt(net,end.p);
}

export function placeAt(net,p) {
  let name='Morzine',min=Infinity;
  for(const [area] of sectors){
    for(const {n} of net.routes.places.get(area)){
      const d=dist(n.p,p)+Math.abs(n.p.y-p.y)*.55;
      if(d<min){name=area;min=d;}
    }
  }
  return name==='Super Morzine'?'Super-Morzine':name;
}

function junction(net,edge){
  const n=edge.b;
  if(n.station)return true;
  if(n.sources.size>1){
    // Two named runs sometimes share exactly the same vertices for a
    // stretch. Stop where they meet and diverge, not at every survey point.
    const shared=edge.a.edges.filter(e=>e.b===n&&e.f).map(e=>e.f);
    const exits=n.edges.filter(e=>e.f);
    if(n.sources.size!==shared.length||exits.length!==shared.length ||
      exits.some(e=>!shared.includes(e.f)||e.b!==exits[0].b))return true;
  }
  // An endpoint can meet the interior of a piste via a short walk. Include
  // the other pistes here as well as stations. Ignore repeat approaches to
  // the same exit when the previous vertex was already closer.
  return n.edges.some(e=>gap(e)&&net.out(e.b).some(x=>x.f&&x.f!==edge.f||x.access)&&
    !edge.a.edges.some(before=>before.b===e.b&&before.length<=e.length));
}

export function makeLeg(edges){
  const first=edges[0],last=edges.at(-1);
  const type=kind(first),f=first.f;
  const line=lineFor(edges);
  // Densify inferred transfers for terrain clearance and collision removal.
  if(gap(first)&&line.length===2){
    const [a,b]=line;
    const count=Math.ceil(b.s/4);
    for(let i=1;i<count;i++){
      const r=i/count;
      line.splice(i,0,{x:a.x+(b.x-a.x)*r,y:a.y+(b.y-a.y)*r,z:a.z+(b.z-a.z)*r,s:b.s*r});
    }
  }
  return {edges,kind:type,f,from:first.a,to:last.b,line,name:edgeName(first),down:!!first.down,
    returning:!!first.returning,estimated:gap(first),length:distance(edges),
    vertical:type==='ride'?Math.max(0,first.a.p.y-last.b.p.y):0,
    time:edges.reduce((t,e)=>t+e.time,0)};
}

function legsFor(net,choice,expected){
  const {way,e,onPath}=choice;
  const edges=[e];
  let at=e;
  if(e.f&&!e.f.lift){
    // End at the first actual decision or meeting, even inside one merged
    // OSM feature. Stop earlier when the plan needs to leave the line.
    while(!junction(net,at)){
      const next=at.b.edges.find(x=>x.f===at.f&&x.i===at.j&&x.b!==at.a);
      if(!next||onPath&&expected[way.length-1+edges.length]!==next)break;
      edges.push(next);
      at=next;
    }
  }
  const leg=makeLeg(edges);
  return way.length===1?[leg]:[makeLeg([way[0]]),leg];
}

export const metresText=m=>m>=1000?(m/1000).toFixed(2)+' km':Math.round(m)+' m';
export function turnAngle(facing,dx,dz){
  return Math.atan2(facing.x*dz-facing.z*dx,facing.x*dx+facing.z*dz)*180/Math.PI;
}
export function turnText(angle){
  const a=Math.abs(angle);
  return a<23?'Ahead':a>155?'Turn back':(a<54?'Bear ':'Turn ')+(angle<0?'left':'right');
}
export function signpost(net,n,wasGap,expected,facing){
  return routesOut(net,n,wasGap,expected).map(c=>{
    const {e}=c,f=e.f;
    const legs=legsFor(net,c,expected);
    const line=legs[0].line,aim=line.find(p=>p.s>=16)||line.at(-1);
    const angle=turnAngle(facing,aim.x-n.p.x,aim.z-n.p.z);
    const remaining=f&&!f.lift ? (e.i<e.j?f.path.at(-1).s-f.path[e.i].s:f.path[e.i].s) : e.length;
    const color=kind(e)==='ride'?f.grade:kind(e)==='lift'?'lift':'walk';
    const name=gap(e)?'Walk to '+(namedStation(net,e.b)||placeAt(net,e.b.p)):edgeName(e);
    const ref=f?.ref||(f?.cairn?'CAIRN '+f.cairn:f?.roadRef?'Road '+f.roadRef:'');
    const type=kind(e)==='ride'?(f.grade==='other'?'Ungraded':caps(f.grade)):
      f?.lift?category(f)+(e.down?' down':' up'):'Walk';
    return {...c,legs,angle,name,ref,type,color,length:remaining,lead:leadsTo(net,e),
      approach:legs.length>1?legs[0].length:0,turn:turnText(angle)};
  });
}

// Short, map-specific reasoning for the choice at hand. Distinguish the
// portion the player will ride from the entire length printed on a sign.
export function reasonFor(choice,stage,nextStage) {
  if(!choice||!stage)return '';
  const leg=choice.legs.at(-1),e=choice.e;
  const taken=choice.legs.reduce((k,l)=>k+l.edges.length,0);
  const rest=stage.edges.slice(taken).concat(nextStage?.edges||[]);
  const after=rest[0];
  const change=rest.find(x=>x.f?.name&&x.f.name!==e.f?.name);
  const target=change?.f.name||stage.target.label;
  const approach=choice.approach?'Walk '+metresText(choice.approach)+', then ':'';
  const length=metresText(leg.length);
  if(e.access)return 'Walk '+metresText(e.length)+' back to the hotel.';
  if(e.down)return 'Gondola down to Morzine for the walk back to the hotel.';
  if(e.f?.lift){
    if(e.f.name==='Viking')return approach+(approach?'take':'Take')+' Viking for the green lap.';
    const type=category(e.f).toLowerCase();
    return approach+(approach?'take':'Take')+' the '+type+' '+metresText(e.f.drop)+' up for '+target+'.';
  }
  if(leg.kind==='transfer')return 'Walk '+length+' toward '+target+'.';
  const color=choice.color;
  if(approach)return approach+'take '+length+' of '+color+' toward '+target+'.';
  if(e.f.name==='Piste B'&&choice.lead.endsWith('red')&&after?.f!==e.f)
    return 'Leave the blue after '+length+' for '+target+', before the red section.';
  const go=choice.turn==='Ahead'?'Continue':choice.turn;
  const start=go+' on '+color+' for '+length;
  if(after&&gap(after)&&rest[1]?.f?.name)
    return start+', then walk '+metresText(after.length)+' to '+rest[1].f.name+'.';
  if(after===change)return start+' to '+(after.f.lift?'reach ':'join ')+target+'.';
  return start+' toward '+target+'.';
}
