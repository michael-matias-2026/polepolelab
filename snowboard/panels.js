import {palette,grades,title,category,levels,caps,at,HOTEL,aboutMetres} from './geo.js';
import {escape as esc,icon,metres,lengthText,crest} from './icons.js';
import {qualityControls} from './quality.js';
import {sectors} from './router.js';

export const disclaimer='For fun and orientation only. Not for navigation. Follow the official piste map, signs and ski patrol. Pistes and lifts may differ this season.';
export const attribution='Elevation: IGN RGE ALTI, Licence Ouverte / Etalab 2.0. Pistes, lifts, forests, buildings: © OpenStreetMap contributors, ODbL.';
const close=`<button class="round close" aria-label="Close panel" data-act="close">${icon('close')}</button>`;
const dot=key=>`<i class="dot" style="--ink:${palette[key]}"></i>`;
const tools=[['explore','Explore'],['ride','Ride a piste'],['route','Find a route'],['book','Mountain guide']];
export const help='<button class="round help" data-act="help" aria-label="How this works" aria-haspopup="dialog">?</button>';
export const dropOff='Short walk, or ask reception about the hotel drop-off.';
export const button=(act,ic,text,cls='primary')=>`<button class="pill ${cls}" data-act="${act}">${icon(ic,21)}${text}</button>`;
const round=(act,ic,label)=>`<button class="round" data-act="${act}" data-tip="${label}" aria-label="${label}">${icon(ic,21)}</button>`;
const safe=f=>esc(title(f));
const gradeDot=f=>f.lift?icon('lift',17):dot(f.key);
export function landing() {
  return `<div class="landing">
    <div class="homeHeader">
      <div class="identity">${crest}<span>Portes du Soleil</span></div>
      ${help}
    </div>
    <div class="intro">
      <div class="eyebrow location"><i></i>Haute-Savoie, France</div>
      <h1>Morzine Mountain</h1>
      <div class="homeActions">${button('day','morning','My Day','dayButton')}${button('hotel','home','Start at the hotel','accent')}${tools.map(([key,text])=>button(key,key,text,'glass')).join('')}</div>
    </div>
  </div>`;
}
export function nav(panel) {
  return `<nav class="nav floating" aria-label="Mountain">
      ${tools.map(([key,text],i)=>`<button data-act="${key}" aria-label="${text}" ${(panel==='route'?2:panel==='browse'?1:panel==='guide'?3:0)===i?'aria-current="page"':''}>
        ${icon(key,20)}<span class="long">${text}</span><span class="short">${['Explore','Ride','Route','Guide'][i]}</span>
      </button>`).join('')}
  </nav>`;
}
export function filterBar(enabled) {
  return `<div class="filters floating" role="group" aria-label="Map layers">
    ${[...grades,'lift','labels'].map(k=>`<button aria-pressed="${enabled.has(k)}" data-filter="${k}">${k==='labels'?icon('label',15):k==='lift'?icon('lift',16):dot(k)}${k==='lift'?'Lifts':caps(k)}</button>`).join('')}
  </div>`;
}
export function mapShell(state,content) {
  const panel=state.panel;
  return `<div class="mapShell ${panel||'full'} ${state.expanded?'expanded':''}">
    <div class="mapHead floating">
      <button data-act="home" aria-label="Morzine Mountain home">${crest}<span>Morzine Mountain</span></button>
      ${help}
      <button aria-label="Search pistes, lifts and places" data-act="search">${icon('search')}</button>
    </div>
    ${panel==='route'?'':filterBar(state.enabled)}
    <div class="mapActions">
      <button class="round floating north" aria-label="Point north" data-act="north"><span id="needle"><b>N</b><svg viewBox="0 0 24 24" width="21" height="21"><path fill="var(--wada-sienna)" d="m12 0 7 12H5z"/><path fill="var(--wada-olive)" d="m12 24 7-12H5z"/></svg></span></button>
      <div class="floating mapMode">${round('flat','map','North-up map')}${round('reset','expand','Reset view')}</div>
      <div class="floating zoom">${round('in','plus','Zoom in')}${round('out','minus','Zoom out')}</div>
    </div>
    <div class="scale" id="scale"></div>
    ${nav(panel)}
    ${content||''}
  </div>`;
}
function profile(f) {
  const path=f.track;
  const end=(pos,value,i)=>{
    const station=f.stations?.[i];
    const caption='<span>'+pos+' <b>'+metres(value)+'</b></span>';
    if(!station)return caption;
    const label=esc(station.name+' '+station.side);
    return '<button data-station="'+station.id+'" aria-label="'+pos+' '+metres(value)+
      '. View '+label+', '+metres(station.distance)+' away">'+caption+'<small>'+icon('lift',13)+
      '<span>Near '+label+'</span></small></button>';
  };
  const min=Math.min(...path.map(p=>p.y)),max=Math.max(...path.map(p=>p.y));
  const dots=Array.from({length:89},(_,i)=>{
    const y=at(path,path.at(-1).s*i/88).y;
    return (300*i/88).toFixed(1)+','+(48-43*(y-min)/(max-min||1)).toFixed(1);
  }).join(' ');
  return `<div class="profile" style="--ink:${palette[f.key]}">
      <div>${end(f.lift?'Base':'Top',f.lift?f.bottom:f.top,0)}${end(f.lift?'Top':'Base',f.lift?f.top:f.bottom,1)}</div>
    <svg viewBox="0 0 300 54" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="tint" x1="0%" y1="0%" x2="0%" y2="100%"><stop stop-color="var(--ink)" stop-opacity=".24"/><stop offset="1" stop-color="var(--ink)" stop-opacity=".03"/></linearGradient></defs>
      <path d="M0 10h300M0 30h300M0 50h300" stroke="var(--wada-rule)" stroke-dasharray="3 3" fill="none"/>
      <polygon fill="url(#tint)" points="0,54 ${dots} 300,54"/>
      <polyline stroke="var(--ink)" stroke-linejoin="round" stroke-width="2.4" points="${dots}" fill="none"/>
    </svg>
  </div>`;
}
const pct=n=>n>0&&n<1?'&lt;1%':Math.round(n)+'%';
const vertical=n=>n>0&&n<1?'&lt;1 m':metres(n);
export function card(f,origin){
  const caption=[f.area?'Estimated line within a mapped area.':'',f.clipped?'Partial line at the map edge.':'',f.detail?caps(f.detail)+' terrain.':'',
    f.deck?'Bridge deck and width estimated.':f.bridge?'Includes a short bridge.':'',f.tunnel?'Tunnel shown at the surface.':''].filter(Boolean).join(' ');
  return `<section class="sheet featureSheet" aria-label="Feature details">
    <div class="sheetHeader">
      <div><div class="kicker grade" style="--ink:${palette[f.key]}">${gradeDot(f)}${esc(category(f))}</div>
        <h2>${safe(f)}</h2></div><div class="inline">${origin?round('backFeature','left','Back to '+safe(origin)):''}${close}</div>
    </div>
    ${caption?`<p class="caption">${caption}</p>`:''}
    ${profile(f)}
    <div class="statRow">${[['Length',lengthText(f.length)],[f.lift?'Rise':'Drop',vertical(f.drop)],['Average',pct(f.avg)],[f.short?'Steepest':'Peak 50 m',pct(f.steep)]].map(([label,value])=>`<div><span>${label}</span><strong>${value}</strong></div>`).join('')}</div>
    <div class="actionRow">${button('start',f.lift?'lift':'ride',f.lift?'Ride the lift up':'Ride down')}${round('fit','expand','Fit on map')}</div>
  </section>`;
}
const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[-’'/]/g,' ');
const featured=['Zone débutants','Piste B','Proclou 1re Glisse','Piste G/Grizzli','Séraussaix','Mas Verjus','Choucas','Dromonts','Tétras','Piste des Indiens','Piste C/Corbeau','Granges'];
function rank(f){
  const i=featured.indexOf(f.name);
  return f.lift||i<0||f.kind!=='downhill'||!['green','blue'].includes(f.grade)||f.length<145?999:i;
}
export function browseRows(world,state) {
  const {query='',tab='pistes',grade='all'}=state;
  const q=normalize(query.trim());
  const words=q.split(/\s+/);
  const matches=s=>words.every(w=>normalize(s).includes(w));
  const places=world.labels.map((f,i)=>({...f,id:i})).filter(f=>f.kind!=='station'&&matches(f.name));
  const context=new Map();
  const match=world.features.filter(f=>{
    if(!q)return tab==='lifts' ? !!f.lift : !f.lift&&(grade==='all'||f.key===grade);
    const text=title(f)+' '+category(f);
    if(matches(text))return true;
    const alias=f.aliases?.find(name=>matches(text+' '+name));
    const terminal=f.stations?.find(t=>t&&matches(text+' '+t.name));
    if(!alias&&!terminal)return false;
    context.set(f,alias||'Near '+terminal.name+' '+terminal.side);
    return true;
  });
  const byName=(a,b)=>a.name.localeCompare(b.name,'fr')||b.length-a.length;
  const bySize=(a,b)=>b.length-a.length;
  const byQuery=f=>context.has(f)?2:normalize(f.name).startsWith(q)?0:1;
  match.sort((a,b)=>q?byQuery(a)-byQuery(b)||bySize(a,b):tab==='lifts'?byName(a,b):rank(a)-rank(b)||bySize(a,b));
  const rows=[];
  if(q||tab==='places'){
    places.sort((a,b)=>Number(b.kind==='village')-Number(a.kind==='village')||byName(a,b));
    if(matches(HOTEL))rows.push(hotelLink);
    for(const f of places)if(f.kind!=='hotel')rows.push(`<button class="browseRow" data-place="${f.id}">${icon(f.kind==='peak'?'mountain':'pin',19)}<span><b>${esc(f.name)}</b><small>${caps(f.kind)} · ${metres(f.ele||f.alt)}</small></span>${icon('right',17)}</button>`);
  }
  if(q||tab!=='places')for(const f of match){
    const detail=context.has(f)?esc(context.get(f)):vertical(f.drop)+(f.lift?' rise':' drop');
    rows.push(`<div class="runRow"><button class="browseRow" data-feature="${f.id}">${gradeDot(f)}<span><b>${safe(f)}</b><small>${esc(category(f))} · ${lengthText(f.length)} · ${detail}</small></span></button>
      <button class="round quickRide" data-ride="${f.id}" aria-label="Ride ${safe(f)}">${icon('play',18)}</button></div>`);
  }
  return rows.length?rows.join(''):'<p class="empty">No matches here. Try a shorter name or another colour.</p>';
}
export function browser(world,state) {
  return `<section class="sheet browserSheet" aria-label="Mountain directory">
    <div class="sheetHeader"><h2>${state.search?'Search the mountain':'Ride a piste'}</h2>${close}</div>
    <label class="searchBox">${icon('search',19)}<input type="search" id="query" placeholder="Piste, lift or place" aria-label="Search the mountain" value="${esc(state.query)}" autocomplete="off"></label>
    <div id="browseOptions" ${state.query?'hidden':''}>
      <div class="segments">${['pistes','lifts','places'].map(k=>`<button data-tab="${k}" aria-pressed="${state.tab===k}">${caps(k)}</button>`).join('')}</div>
      ${state.tab==='pistes'?`<div class="browseFilters">${['all',...grades].map(k=>`<button data-grade="${k}" aria-pressed="${state.grade===k}">${k==='all'?'':dot(k)}${caps(k)}</button>`).join('')}</div>`:''}
    </div>
    <div class="rows" id="browseRows">${browseRows(world,state)}</div>
  </section>`;
}
function select(name,selected,places) {
  const choices=[...places.keys()].filter(k=>k!==HOTEL);
  const extra=choices.slice(sectors.length);
  const stations=extra.filter(s=>!places.get(s)[0].place).sort((a,b)=>a.localeCompare(b,'fr'));
  const other=extra.filter(s=>places.get(s)[0].place);
  const opt=s=>`<option value="${esc(s)}" ${s===selected?'selected':''}>${esc(s)}</option>`;
  return `<label class="picker"><span>${caps(name)}</span><select name="${name}" id="${name}">${opt(HOTEL)}<optgroup label="Sectors">${choices.slice(0,sectors.length).map(opt).join('')}</optgroup><optgroup label="Lift stations">${stations.map(opt).join('')}</optgroup><optgroup label="Villages and hamlets">${other.map(opt).join('')}</optgroup></select>${icon('down',16)}</label>`;
}
function stepContent(step,index,active) {
  const {name,kind,f,time,length}=step;
  const walk=kind==='walk',lift=kind==='lift';
  const road=kind==='road';
  const detail=step.access?(road?'Road shown for context · '+lengthText(length):
    (name.includes('back')?'About '+aboutMetres(length)+' as the crow flies':'As the crow flies')):
    (walk?(step.approx?'Estimated transfer':'Mapped link'):category(f))+' · '+lengthText(length);
  return `<button data-step="${index}" class="step ${active?'chosen':''}" style="--ink:${walk||road?'var(--wada-sienna-deep)':palette[f.key]}">
    <i>${icon(road?'route':walk?'walk':lift?'lift':'ride',16)}</i>
    <span><b>${esc(name)}</b><small>${esc(detail)}</small></span>
    ${step.access?'':'<em>'+(time<30?'&lt;1':Math.round(time/60))+' min</em>'}
  </button>`;
}
export function planner(routes,state) {
  const {route,from,to,level,focusStep}=state;
  const isolated=[from,to].find(name=>routes.places.get(name)[0].n.isolated);
  const next=route?-1:levels.findIndex((l,i)=>i>level&&routes.find(from,to,i));
  let content='';
  if(from===to||route?.steps.length===0)content='<p class="empty">These stops share an access point. Choose a different destination.</p>';
  else if(isolated)content=`<div class="empty" role="status"><strong>No mapped connection</strong><p>${esc(isolated)} has no piste or lift access within the model’s transfer range. Pick a nearby station.</p></div>`;
  else if(route){
    const liftCount=route.steps.filter(s=>s.kind==='lift').length;
    content=`<div class="routeHead">
      <button class="estimate" data-act="fit" aria-label="Show entire route"><strong>${route.time?'~'+Math.max(1,Math.round(route.time/60))+' min'+(route.hotel?' on snow':''):'In town'}</strong><small>${lengthText(route.distance)} · ${liftCount} ${liftCount===1?'lift':'lifts'}</small></button>
      ${button('fly','fly','Fly it')}
    </div>
    ${route.road?'<p class="roadNotice">Separate transport needed from Baron to Pléney. Check access locally.</p>':''}
    <div class="rows steps" tabindex="0" aria-label="Route steps">
      <div class="terminus"><b>A</b>${esc(route.start)}</div>
      ${route.steps.map((s,i)=>stepContent(s,i,s===focusStep)).join('')}
      <div class="terminus"><b>B</b>${esc(route.end)}</div>
      <p class="note">${route.hotel?dropOff+' Time excludes hotel access and any road transfer. ':''}Estimates exclude queues. Dashed transfers bridge nearby endpoints and may require walking. Check the official map.</p>
    </div><span class="moreCue" aria-hidden="true">More below ${icon('down',15)}</span>`;
  }else{
    content=`<div class="empty" role="status"><strong>No route at this level</strong><p>${next>=0?'A route appears at the next available level. Check its colours before choosing.':'The mapped links do not connect these stops in this direction. Try a nearby station or reverse the trip.'}</p>${next>=0?button('level'+next,'route','Try '+levels[next],'secondary'):''}</div>`;
  }
  return `<section class="sheet routeSheet" aria-label="Route finder">
    <div class="sheetHeader"><h2>Find a route</h2><div class="inline"><button class="round stretch" aria-label="${state.expanded?'Shrink':'Expand'} directions" data-act="stretch">${icon('expand',18)}</button>${close}</div></div>
    <div class="routeOptions">
      <div class="pickers">${select('from',from,routes.places)}${select('to',to,routes.places)}${round('swap','swap','Swap stops')}</div>
      <div class="segments level" role="group" aria-label="Piste level">${levels.map((text,i)=>`<button data-level="${i}" aria-pressed="${level===i}">${text}</button>`).join('')}</div>
    </div>${content}
  </section>`;
}
const guideSections=[
  ['Pléney','Morzine & Pléney','The Pléney gondola climbs southwest from Morzine. Look for the green Zone débutants above it and the Mas Verjus greens near the village.'],
  ['Nyon','Nyon','South of Morzine, the Nyon cable car reaches the plateau. Pré Favre links this side with the slopes below Pléney. Find the short green La Chouette beside Tapis de l’Aiglon.'],
  ['Chavannes','Les Gets & Chavannes','Chavannes rises east of Les Gets, on the same side as Pléney. The mapped blue connection from Pléney passes through Chardon Bleu and Bruyère. Zoom in around Tapis Chavannes for greens.'],
  ['Mont Chéry','Mont Chéry','Across Les Gets from Chavannes, the Mont Chéry gondola heads northwest. The model finds no green or blue descent all the way back to Les Gets from its top.'],
  ['Super Morzine','Super Morzine','Across Morzine from Pléney, Super-Morzine and Zore lead towards the green Séraussaix line. Proclou then climbs towards Avoriaz.'],
  ['Avoriaz','Avoriaz & Les Prodains','Avoriaz sits above Les Prodains, linked by Prodains Express 3S. Find the greens around Dromonts and the Écoles lifts, or follow Proclou 1re Glisse west.'],
  ['Les Lindarets','Ardent & Les Lindarets','Ardent climbs from the valley to the Lindarets lifts, north of Avoriaz. The Lindarets chair heads towards the top of Proclou. The green Barmettes is near the lift cluster.']
];
const hotelLink=`<button class="browseRow hotelLink" data-act="hotel">${icon('home',21)}<span><b>${HOTEL}</b><small>Getting to the slopes</small></span>${icon('right',17)}</button>`;

export function hotelCard(world){
  return `<section class="sheet hotelSheet" aria-label="${HOTEL}">
    <div class="sheetHeader"><h2><i>${icon('home',21)}</i>${HOTEL}</h2>${close}</div>
    <h3>Getting to the slopes</h3>
    ${world.access.map(({lift,distance})=>`<button class="hotelLift" data-feature="${lift.id}">
      ${icon('lift',21)}
      <span><b>${esc(lift.name)} gondola</b> · about ${aboutMetres(distance)} as the crow flies
        <small>→ up ${lift.name==='Pléney'?'to Pléney, where the gentle beginner area is':'toward Super-Morzine and Avoriaz'}</small>
      </span>${icon('right',17)}</button>`).join('')}
    <p class="hotelNote">${icon('walk',18)}${dropOff}</p>
    <div class="stack"><div class="hotelPlay">${button('day','morning','My Day','dayButton')}${button('morning','play','Show my first morning')}</div>${button('hotelRoute','route','Find a route from here','secondary')}</div>
  </section>`;
}
export function guide(world,quality) {
  const count=world.features.filter(f=>f.grade==='green'&&f.kind==='downhill').length;
  const carpets=world.features.filter(f=>f.lift==='magic_carpet');
  return `<section class="sheet guideSheet" aria-label="Mountain guide">
    <div class="sheetHeader"><h2>Mountain guide</h2>${close}</div>
    <div class="guideBody">
      ${hotelLink}
      <p class="safety">${disclaimer}</p>
      <h3>Start with green</h3>
      <p>This map includes ${count} green downhill lines and ${carpets.length} magic carpets. Some pistes have several sections. Tap a carpet to see its slopes.</p>
      <div class="carpets">${carpets.map(f=>`<button data-feature="${f.id}">${icon('lift',15)}${safe(f)}</button>`).join('')}</div>
      <h3>How the sectors connect</h3>
      ${guideSections.map(([key,name,detail])=>`<div class="sector"><button data-sector="${esc(key)}">${icon('pin',17)}${name}${icon('right',16)}</button><p>${detail}</p></div>`).join('')}
      <h3>Exploring in 3D</h3>
      <p>Drag to orbit. Pinch or scroll to zoom. Pan with two fingers or Shift and drag. Double tap a spot to move closer. Use the compass to face north or switch to the flat map.</p>
      <p>Arrow keys pan the map. Q and E rotate, Page Up and Page Down tilt, and + and − zoom. During a ride, steer with the left and right arrows or drag left or right. Hold Space or S to brake. P pauses and Esc goes back.</p>
      ${quality?qualityControls(quality):''}
      <h3>Reading the model</h3>
      <p>Grades come from OpenStreetMap. Brown links are ungraded. Gradients are vertical change divided by horizontal distance. Peak gradient uses a 50 m window or the full line if shorter. Cable spans, transfers, ride speeds and travel times are estimates.</p>
      <p>Tap the lift names on a piste profile to see nearby stations. Proximity does not guarantee a connection. Only uphill lift travel is modelled. Some pistes continue beyond the terrain boundary.</p>
      <p>Hotel distances are as the crow flies. The map has no walking directions through town. A return from Avoriaz needs separate transport in this model. The illustrated road is for context only. Check access locally.</p>
      <p class="source">${attribution}</p>
    </div>
  </section>`;
}
