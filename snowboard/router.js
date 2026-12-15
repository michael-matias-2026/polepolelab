import {dist, dist3, liftSpeed, grades, title, W, H, HOTEL, aboutMetres} from './geo.js';

// Sector names resolve to mapped access points. No road travel is inferred.
// The precise starting and finishing terminals are returned with the directions.
export const sectors = [
  ['Morzine',['Super-Morzine',0],['Pléney',0],['Crusaz',0],['Mas Verjus',0],['Bouchet',0]],
  ['Avoriaz',['Prodains Express 3S',1],['Trashers',0],['Dromonts 1',1],['Écoles 1',0]],
  ['Les Gets',['Chavannes',0],['Chavannes Express',0],['Mont Chéry',0],['Vieux Chêne',0]],
  ['Pléney',['Pléney',1]],
  ['Super Morzine',['Super-Morzine',1]],
  ['Nyon',['Nyon',1]],
  ['Chavannes',['Chavannes',1]],
  ['Mont Chéry',['Mont Chéry',1]],
  ['Ardent',['Ardent',0]],
  ['Les Lindarets',['Ardent',1],['Lindarets',0],['Prolays',0]],
  ['Les Prodains',['Prodains Express 3S',0],['Prodains',0]],
];

export function eligible(f,level) {
  if(f.lift) return f.lift!=='zip_line' && !f.clipped;
  if(f.area || f.kind==='snow_park') return false;
  if(f.grade==='other') return f.kind==='connection' ? f.drop<=18 : level===2;
  return level===2 || grades.indexOf(f.grade)<=level;
}
const isWalk=f=>!f || (f.kind==='connection' && f.grade==='other');
function rideTime(f,length) {
  if(!f) return length/1.1 + 12;
  if(f.lift) return length/(liftSpeed[f.lift]||2)+35;
  if(isWalk(f))return length/1.2;
  return length/({green:4.2,blue:5.4,red:6.5,black:6,other:4}[f.grade]);
}

export class Queue {
  list=[];
  push(item) {
    const list=this.list;
    let i=list.length;
    while(i>0) {
      const j=(i-1)>>1;
      if(list[j].cost<=item.cost) break;
      list[i]=list[j]; i=j;
    }
    list[i]=item;
  }
  pop() {
    const list=this.list,first=list[0],last=list.pop();
    if(list.length) {
      let i=0;
      while(i*2+1<list.length) {
        let j=i*2+1;
        if(j+1<list.length && list[j+1].cost<list[j].cost) j++;
        if(list[j].cost>=last.cost) break;
        list[i]=list[j]; i=j;
      }
      list[i]=last;
    }
    return first;
  }
}
function makeGraph(world) {
  const nodes=[], exact=new Map(), buckets=new Map(), ends=[], links=new Map();
  const cell=p=>Math.floor(p.x/100)*1000+Math.floor(p.z/100);
  function node(p) {
    const key=Math.round(p.x*10)*200000+Math.round(p.z*10);
    if(exact.has(key)) return exact.get(key);
    const n={p,id:nodes.length,edges:[],sources:new Set()};
    nodes.push(n);
    exact.set(key,n);
    const k=cell(p);
    if(!buckets.has(k)) buckets.set(k,[]);
    buckets.get(k).push(n);
    return n;
  }
  function edge(a,b,f,i,j,length) {
    if(a===b)return;
    const time=rideTime(f,length);
    a.edges.push({a,b,f,i,j,length,time});
  }
  const eligibleFeatures=world.features.filter(f=>eligible(f,2));
  for (const f of eligibleFeatures) {
    const stop=f.path.length-1;
    let prev=-1;
    for(let i=0;i<=stop;i++) {
      const p=f.path[i];
      if(i!==0 && i!==stop && (f.lift || !p.vertex)) continue;
      const n=node(p);
      n.sources.add(f);
      if(i===0 || i===stop) {
        if(!n.end)ends.push(n);
        n.end=true;
        if(f.lift)n.station=true;
      }
      if(prev!==-1) {
        const a=node(f.path[prev]);
        const length=f.lift?f.length:p.s-f.path[prev].s;
        edge(a,n,f,prev,i,length);
        if(isWalk(f)) edge(n,a,f,i,prev,length);
      }
      prev=i;
    }
    links.set(f.id,[node(f.start),node(f.end)]);
  }
  // An endpoint can meet the interior of a piste. Make gaps explicit, never
  // connect to the middle of a cable, and reject large vertical jumps.
  const connected=new Set();
  for(const a of ends) {
    const k=cell(a.p);
    const closest=new Map();
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++) {
      for(const b of buckets.get(k+1000*i+j)||[]) {
        if(a===b)continue;
        const d=dist(a.p,b.p);
        if(d> (a.station||b.station ? 90 : b.end ? 43 : 24))continue;
        if(Math.abs(a.p.y-b.p.y)>Math.min(14,3+d*.23))continue;
        for(const f of b.sources) {
          if(a.sources.has(f)) continue;
          if(!closest.has(f) || closest.get(f).d>d) closest.set(f,{b,d});
        }
      }
    }
    for (const {b} of closest.values()) {
      const id=Math.min(a.id,b.id)*nodes.length+Math.max(a.id,b.id);
      if(connected.has(id)) continue;
      const length=dist3(a.p,b.p);
      connected.add(id);
      edge(a,b,null,0,1,length);
      edge(b,a,null,0,1,length);
    }
  }
  return {nodes,links};
}
function stations(world,graph) {
  const lifts=world.features.filter(f=>f.lift && graph.links.has(f.id));
  const places=new Map();
  for(const [name,...anchors] of sectors) {
    const entries=[];
    for(const [lift,side] of anchors) {
      const f=lifts.find(f=>f.name===lift);
      entries.push({n:graph.links.get(f.id)[side],label:lift+(side?' top':' base')});
    }
    places.set(name,entries);
  }
  for(const f of lifts.sort((a,b)=>a.name.localeCompare(b.name,'fr'))) {
    for(const [i,n] of graph.links.get(f.id).entries()) {
      let label=f.name+(i?' · top':' · base');
      if(lifts.filter(l=>l.name===f.name).length>1) label+=' · '+Math.round(n.p.y)+' m';
      if(places.has(label)) places.get(label).push({n,label});
      else places.set(label,[{n,label}]);
    }
  }
  // Additional named places are search targets, not new through-routes. If no
  // mapped vertex is nearby, preserve the true location for the no-route view.
  let isolated=-1;
  function access(p,label,radius) {
    let n=null,best=radius;
    for(const node of graph.nodes){
      if(Math.abs(node.p.x-p.x)>best||Math.abs(node.p.y-p.y)>14)continue;
      const d=dist(node.p,p);
      if(d<best){n=node;best=d;}
    }
    if(!n)n={id:isolated--,edges:[],p,isolated:true};
    return [{n,label}];
  }
  for(const f of world.features.filter(f=>f.lift&&f.clipped&&f.lift!=='zip_line')){
    for(const [side,p] of [f.start,f.end].entries()){
      if(Math.abs(p.x)>W/2-1||Math.abs(p.z)>H/2-1)continue;
      const label=f.name+(side?' · top':' · base')+' · '+Math.round(p.y)+' m';
      places.set(label,access(p,label,90));
    }
  }
  const other=world.labels.filter(p=>p.kind==='village'||p.kind==='hamlet')
    .sort((a,b)=>a.name.localeCompare(b.name,'fr'));
  for(const p of other){
    if(sectors.some(s=>s[0]===p.name))continue;
    const label=other.filter(q=>q.name===p.name).length>1?p.name+' · '+p.alt+' m':p.name;
    const entry=access({x:p.x,y:p.alt,z:p.z},label,90);
    entry[0].place=true;
    places.set(label,entry);
  }
  places.set(HOTEL,[{n:{id:isolated,edges:[],p:world.hotel},label:HOTEL,place:true}]);
  return places;
}
function makeSteps(edges) {
  const steps=[];
  for(const e of edges) {
    if(e.access){
      steps.push({kind:e.access,name:e.name,path:e.path,length:e.length,time:0,approx:true,access:true});
      continue;
    }
    const f=e.f;
    const walk=isWalk(f);
    const kind=walk?'walk':f.lift?'lift':'piste';
    const name=walk?'Transfer':title(f);
    let path;
    if(!f)path=[e.a.p,e.b.p];
    else if(f.lift)path=f.track;
    else if(e.j>e.i)path=f.path.slice(e.i,e.j+1);
    else path=f.path.slice(e.j,e.i+1).reverse();
    let step=steps.at(-1);
    if(!step || step.access || step.kind!==kind || step.name!==name || (!walk && f.key!==step.f.key)) {
      step={name,kind,f,path:[],length:0,time:0,approx:false};
      steps.push(step);
    }
    step.approx||=!f;
    step.path.push(...path.slice(step.path.length?1:0));
    step.length+=e.length;
    step.time+=e.time;
  }
  return steps;
}
export function router(world) {
  const graph=makeGraph(world);
  const places=stations(world,graph);
  function onMountain(from,to,level) {
    const goals=new Map(places.get(to).map(e=>[e.n.id,e.label]));
    const queue=new Queue();
    const seen=new Map();
    // A transfer cannot be followed by another inferred gap. This prevents
    // "routes" made by walking a chain of unrelated nearby piste ends.
    for(const source of places.get(from)) {
      const entry={cost:0,n:source.n,from:source.label,gap:false};
      queue.push(entry);
      seen.set(source.n.id*2,entry);
    }
    while(queue.list.length) {
      const item=queue.pop();
      if(seen.get(item.n.id*2+Number(item.gap))!==item)continue;
      if(goals.has(item.n.id)) {
        const edges=[];
        for(let curr=item;curr.edge;curr=curr.prev) edges.push(curr.edge);
        edges.reverse();
        return {from,to,level,start:item.from,end:goals.get(item.n.id),steps:makeSteps(edges),edges,time:item.cost,
          distance:edges.reduce((a,e)=>a+e.length,0)};
      }
      for(const edge of item.n.edges) {
        const gap=!edge.f;
        if(gap && item.gap || !gap && !eligible(edge.f,level))continue;
        const cost=item.cost+edge.time;
        const k=edge.b.id*2+Number(gap);
        if(seen.has(k) && seen.get(k).cost<=cost)continue;
        const next={n:edge.b,cost,prev:item,edge,gap,from:item.from};
        seen.set(k,next);
        queue.push(next);
      }
    }
    return null;
  }
  // The hotel is an endpoint only. Never let it become a shortcut between
  // unrelated runs, or treat a long straight bearing as a skiable transfer.
  function find(from,to,level=1) {
    if(from===to || !places.has(from)||!places.has(to))return null;
    const outbound=from===HOTEL;
    if(!outbound&&to!==HOTEL)return onMountain(from,to,level);
    const home=places.get(HOTEL)[0].n;
    const options=[];
    function connect(access,road=false){
      const {lift,distance,path}=access;
      const base=lift.name+' · base';
      const target=road?'Baron · base':base;
      const route=outbound?onMountain(base,to,level):onMountain(from,target,level);
      if(!route)return;
      const station=places.get(base)[0].n;
      const walk={access:'walk',a:outbound?home:station,b:outbound?station:home,
        name:outbound?'Walk or hotel drop-off to '+lift.name+' gondola (about '+aboutMetres(distance)+')':
          'Walk or hotel pick-up back to the hotel',
        path:outbound?path:path.slice().reverse(),length:distance,time:0};
      const edges=route.edges.slice();
      if(road){
        const a=places.get(target)[0].n, b=station;
        const path=[a.p,...world.returnRoad,b.p];
        const length=path.reduce((sum,p,i)=>i?sum+dist(p,path[i-1]):0,0);
        edges.push({access:'road',a,b,path,length,time:0,name:'Arrange separate transport from Baron to Pléney base'});
      }
      if(outbound)edges.unshift(walk);
      else edges.push(walk);
      options.push({from,to,level,edges,steps:makeSteps(edges),start:outbound?HOTEL:route.start,
        end:outbound?route.end:HOTEL,road,hotel:true,time:route.time,
        distance:edges.reduce((sum,e)=>sum+e.length,0),walkDistance:distance});
    }
    for(const access of world.access)connect(access);
    // No lift downloads. If the ski network ends on the Avoriaz side, keep
    // the separate road transfer explicit and untimed, outside the ski graph.
    if(!outbound&&!options.length)connect(world.access.find(a=>a.lift.name==='Pléney'),true);
    return options.sort((a,b)=>a.time+a.walkDistance/1.2-b.time-b.walkDistance/1.2)[0]||null;
  }
  return {places,find,graph};
}
