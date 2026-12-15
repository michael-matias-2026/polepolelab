import {escape as esc,icon,metres,lengthText} from './icons.js';
import {aboutMetres,palette,category,HOTEL,dist,tangent} from './geo.js';
import {help,dropOff,button} from './panels.js';
import {modes,practice,headHome} from './day.js';
import {gap,kind,edgeName,turnAngle} from './day-router.js';
import {qualityControls} from './quality.js';
import {speedLines} from './player.js';

const action=(act,symbol,label,extra='')=>`<button data-act="${act}" aria-label="${label}" title="${label}" class="round" ${extra}>${icon(symbol,21)}</button>`;
const close=action('exit','close','Exit My Day');
const cue=`<span class="dayCue">More below ${icon('down',14)}</span>`;
const source=s=>`<small class="daySource">Source: ${esc(s)}</small>`;
const guideText=[
  'Sit back. See why each turn is chosen, or take over.',
  'You steer and choose. Look for the highlighted sign.',
  'Follow the compass and signs. No highlighted route.'
];
const guideModes=mode=>`<div class="guideModes" role="group" aria-label="Guidance">
  ${modes.map((m,i)=>`<button data-act="mode-${i}" aria-pressed="${mode===m}">${m}</button>`).join('')}
  </div><p class="guideText">${guideText[modes.indexOf(mode)]}</p>`;
const introIcons=['morning','mountain','lift','start'];
const note={
  'first-morning':'Two green laps via Viking, with short blue links. Check the estimated walks at Pléney.',
  'to-les-gets':'Long loop via Choucas and Fys. Part of Piste B is tagged red, so we take the gondola down.',
  'super-morzine-bowl':'Return via Séraussaix and a blue link to Super-Morzine. Confirm gondola descent locally.',
  'avoriaz-day':'Turn back at Dromonts 1. Confirm the Super-Morzine gondola descent locally.'
};

export function dayChooser(net,plan,mode){
  const cards=[...net.world.day.plans,{id:'custom',title:'Choose my own destination'}];
  const estimate=plan.gap?'':lengthText(plan.edges.filter(e=>kind(e)==='ride').reduce((a,e)=>a+e.length,0))+' on board · from the map data';
  return `<div class="dayLobby"><div id="dayHomePin" class="tourPin home">${icon('home',18)}${HOTEL}</div><section class="dayBox" aria-label="Plan My Day">
    <div class="dayHeading"><i>${icon('morning',28)}</i><div><h2>My Day</h2><p>${HOTEL} · 09:00</p></div>${help}${close}</div>
    <div class="scrollWrap"><div class="dayScroll dayPlans">
      <h3>Choose a day</h3>
      ${cards.map((item,i)=>{
        const chosen=plan.id===item.id;
        const custom=item.id==='custom';
        return `<div class="planChoice ${chosen?'picked':''}">
          <button data-act="plan-${item.id}" aria-pressed="${chosen}">${icon(introIcons[i]||'search',19)}
            <b>${esc(item.title)}</b>${icon(custom?'right':chosen?'check':'',18)}</button>
          ${chosen?`<div class="planCopy">${custom?`<b>${esc(plan.title)}</b>`:`<p>${esc(plan.summary)}</p>`}
            ${plan.gap?`<p class="dayGap">${esc(plan.gap)}</p>`:`<p class="routeNote">${esc(note[plan.id]||'Short walking links are estimates. Check access locally.')}</p>`}
            <div class="planCredit">${plan.source?source(plan.source):''}<small>${estimate}</small></div></div>`:''}
        </div>`;
      }).join('')}
    </div>${cue}</div>
    <div class="chooseFoot"><h3>How much help?</h3>${guideModes(mode)}
      <p class="practice">${icon('info',17)}${practice}</p>
      ${plan.gap?button('plan-custom','search','Choose another destination'):
        button('begin','play','Start My Day')}
    </div>
  </section></div>`;
}

const normal=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[-/’']/g,' ');
export function destinationRows(net,query=''){
  const tokens=normal(query.trim()).split(/\s+/);
  const rows=[];
  let last;
  net.destinations.forEach(({label,group,feature:f},i)=>{
    const text=normal(label+' '+group);
    if(!tokens.every(t=>text.includes(t)))return;
    if(last!==group){rows.push('<h3>'+group+'</h3>');last=group;}
    rows.push(`<button data-act="dest-${i}">${f?`<i class="dot" style="--ink:${palette[f.key]}"></i>`:icon(group==='Places'?'pin':'lift',17)}
      <span>${esc(label)}</span>${icon('right',16)}</button>`);
  });
  return rows.join('')||'<p>No matching names on this map.</p>';
}
export function destinations(net){
  return `<div class="dayLobby"><section class="dayBox customPicker" aria-label="Choose my own destination">
    <div class="dayHeading">${action('choose','left','Back to plans')}<h2>Choose a destination</h2>${close}</div>
    <label class="destSearch">${icon('search')}<input type="search" id="daySearch" placeholder="Find a place, lift or piste" aria-label="Find a place, lift or piste" autocomplete="off"></label>
    <p>Pick a name to check for a green and blue round trip.</p>
    <div class="scrollWrap"><div class="dayScroll" id="destList">${destinationRows(net)}</div>${cue}</div>
  </section></div>`;
}

const phaseText={walk:'Walking',board:'Boarding',lift:'On the lift',unload:'Getting off',strap:'At the top',
  junction:'Junction',ride:'Riding',transfer:'On foot'};
function nameOf(game){
  const {leg,phase}=game;
  if(phase==='walk')return leg.returning?HOTEL:leg.edges[0].base+' gondola';
  if(phase==='transfer')return 'To '+(game.pending[0]?.name||game.goal.label);
  if(phase==='junction'&&game.net.stations.has(game.node)){
    const {f,side}=game.net.stations.get(game.node);
    return f.name+(side?' top':' base');
  }
  return leg.name+(leg.down?' ↓':'');
}
function sign(c,index,preferred){
  const color={green:'#087345',blue:'#0757b7',red:'#ba252b',black:'#191e26',other:'#784720',walk:'#76502c',lift:'#344c60'}[c.color];
  const detail=[c.type,lengthText(c.length),c.ref].filter(Boolean).join(' · ');
  return `<button class="daySign ${preferred?'recommended':''}" data-act="sign-${index}" data-color="${c.color}"
    style="--sign:${color};--bearing:${Math.round(c.angle)}deg" ${preferred?'aria-current="true"':''}>
    <span class="turnArrow">${icon('next',28)}</span>
    <span class="signCopy"><strong>${esc(c.name)}</strong><small>${esc(detail)}</small>
    <small>Leads to ${esc(c.lead)}${c.approach?' · '+metres(c.approach)+' walk':''}</small></span>
    <span class="signTurn">${preferred?icon('check',18):''}${esc(c.turn)}</span></button>`;
}
function signPanel(game){
  const best=game.recommended;
  const ordered=game.options.map((c,i)=>({c,i})).sort((a,b)=>Number(b.c===best)-Number(a.c===best)||a.c.angle-b.c.angle);
  const main=ordered.filter(x=>!x.c.alternate);
  const others=ordered.filter(x=>x.c.alternate);
  return `<section class="signPanel" aria-label="Junction signpost">
    <div class="postHead">
      <div>${icon('signpost',21)}<b>${best?game.mode+' · '+esc(best.name):'Read the signs'}</b>
      <span id="signTimer">${main.length} ${main.length>1?'ways':'way'}</span></div>
      <p class="signReason">${esc(game.reason||'Choose your direction. Follow the goal compass.')}</p>
      <p id="signWarning" role="status" hidden></p>
      ${game.guided?'<i id="signCount"></i>':''}
    </div>
    <div class="scrollWrap"><div class="dayScroll daySigns">
      ${main.map(({c,i})=>sign(c,i,c===best)).join('')}
      ${others.length?`<details class="otherJoins">
        <summary>Other approaches · ${others.length}</summary>
        <p>These estimated walks join the same lines at different points. Check access locally.</p>
        ${others.map(({c,i})=>sign(c,i,false)).join('')}
      </details>`:''}
      <p class="signFoot">Distances from the map data · Walks estimated</p>
    </div>${cue}</div>
  </section>`;
}
function controls(game){
  const {phase,leg}=game;
  if(phase==='junction')return signPanel(game);
  if(phase==='ride')return `
    <button class="steerZone steerL" data-steer="-1" aria-label="Steer left"><span>${icon('left',30)}</span></button>
    <button class="steerZone steerR" data-steer="1" aria-label="Steer right"><span>${icon('right',30)}</span></button>
    <button class="brake" data-steer="brake" aria-label="Hold to brake">Brake</button>
    <div class="dayRideControls">
      <div class="pace" role="group" aria-label="Riding pace">${['Chill','Normal','Fast'].map(p=>
        `<button data-act="pace-${p}" aria-pressed="${game.pace===p}">${p}</button>`).join('')}</div>
      ${navigator.maxTouchPoints?`<button id="tilt" data-act="tilt" aria-pressed="false">${icon('tilt',18)}Tilt</button>`:''}
    </div>`;
  let title='',note='',buttons='';
  if(phase==='walk'){
    title=leg.returning?'Back to the hotel':'From '+HOTEL;
    note='About '+aboutMetres(leg.length)+' as the crow flies. '+(leg.returning?'Straight line only. Check the streets locally.':dropOff);
    buttons=(game.guided?'':button('walk','walk',game.walking?'Stop walking':'Tap to walk'))+
      button('skip','next',leg.returning?'Skip to hotel':'Skip to the lift',game.guided?'accent':'glass');
  }
  if(phase==='transfer'){
    title='Walk '+metres(leg.length)+' to '+(game.pending[0]?.name||game.goal.label);
    note=leg.estimated?'Estimated connection · Check access locally.':'Follow the walking link.';
  }
  if(phase==='board'){
    title='Board '+leg.name+(leg.down?' going down':'');
    note=leg.f.lift==='gondola'?'Carry your board.':category(leg.f);
  }
  if(phase==='lift'){
    title=leg.name+(leg.down?' down':' up')+' · '+game.rate.toFixed(1)+'×';
    note=lengthText(leg.length)+' · '+metres(leg.f.drop)+(leg.down?' down':' climb')+' from the map data';
    buttons=button('skip','next','Skip lift','accent');
  }
  if(phase==='unload')title=leg.down?'Back in Morzine':'Get off at '+leg.name;
  if(phase==='strap'){
    title='Strap in and read the signs';
    note=leg.name+' top · '+metres(game.node.p.y)+' from the map data';
  }
  return `<section class="dayCaption"><h3>${esc(title)}</h3>
    ${note?'<p>'+esc(note)+'</p>':''}${buttons?'<div>'+buttons+'</div>':''}</section>`;
}

export function dayHUD(game){
  const {phase,leg}=game;
  const color=palette[leg.f?.key]||'#97551d';
  const place=game.place;
  return `<div class="dayHUD is-${phase}" data-mode="${game.mode}" style="--route:${color}">
    ${phase==='ride'?speedLines():''}
    <div class="dayHead">
      <div class="dayIdentity">
        <p><i class="dot" style="--ink:${color}"></i><span id="dayPlace">${esc(place)}</span> · ${phaseText[phase]}</p>
        <h2>${esc(nameOf(game))}</h2>
        <div class="goalRow"><i id="dayCompass">${icon('compass',18)}</i>
          <b>${game.goal.home?'Home':'Goal'} · ${esc(game.goal.label)}</b><span id="goalDist"></span>
        </div><div class="progressTrack"><div id="dayProgress"></div></div>
      </div>
      <button id="dayMini" data-act="map" aria-label="Expand route map">
        <canvas id="dayMap" width="320" height="320"></canvas><i>${icon('expand',15)}</i>
      </button>
      <div class="dayTools">
        <div class="dayClock">${icon('clock',18)}<b id="dayClock">${game.clock}</b><span>${game.mode}</span></div>
        <button id="facts" data-act="facts" aria-pressed="${game.cards.enabled}" aria-label="Facts and tips" title="Facts and tips">${icon('bulb',18)}<span>Facts</span></button>
        ${help}${action('pause','pause','Pause My Day')}${close}
      </div>
      <div class="dayNotes" role="status">
        <div id="dayReminder" hidden>${headHome}${action('dismiss','close','Dismiss time reminder')}</div>
        <div id="dayRecovery" hidden><span></span>${action('hideRecovery','close','Dismiss recovery hint')}</div>
        <div id="dayFact" hidden></div>
      </div>
    </div>
    ${['ride','walk','lift','transfer'].includes(phase)?'<div id="dayStats"></div>':''}
    ${controls(game)}
  </div>`;
}

export function cardCopy(item){
  return `<div>${icon(item.when?'ride':'bulb',18)}<b>${item.when?'Riding tip':item.anchor==='any'?'Did you know?':esc(item.anchor)}</b>
    ${action('hideFact','close','Dismiss card')}</div>
    <p>${esc(item.text)}</p>${source(item.source)}`;
}

export function compass(game,p){
  const {run,goal}=game;
  const dir=game.atSigns?game.facing:tangent(run.line,run.s,run.f.lift?38:9);
  return {dir,angle:turnAngle(dir,goal.to.p.x-p.x,goal.to.p.z-p.z),distance:dist(goal.to.p,p)};
}

export function paused(game,quality){
  return `<div class="dayOverlay"><section class="dayBox dayPause">
    <div class="dayHeading">${icon('pause',21)}<h2>Day paused</h2>${help}</div>
    <div class="scrollWrap"><div class="dayScroll">
    <h3>Guidance</h3>${guideModes(game.mode)}
    ${qualityControls(quality)}
    <p class="keyHelp">${navigator.maxTouchPoints?'Tap to walk. Hold either side or drag to steer. Hold Brake to slow down.':'Walk with WASD or the arrow keys. Steer with A / D or ← →. Hold Space or S to brake. P pauses and resumes.'}</p>
    <div class="stack">${button('resume','play','Resume')}
      ${game.canHeadHome?button('homeward','home','Head back to the hotel','secondary'):''}
      ${game.homeGap?'<p class="dayGap">'+esc(game.homeGap)+'</p>':''}
      ${button('choose','reset','Choose another day','secondary')}${button('exit','close','Exit My Day','plain')}</div>
    </div>${cue}</div>
  </section></div>`;
}

const badge=(color,name)=>`<span class="logItem"><i class="dot" style="--ink:${color}"></i>${esc(name)}</span>`;
export function fullMap(game){
  const solo=game.mode==='On my own';
  const upcoming=[];
  let last;
  let travelled=game.travelling?game.leg.length*game.run.s/game.run.total:0;
  if(!solo)for(const e of game.remaining){
    const length=e.length-Math.min(travelled,e.length);
    travelled=Math.max(0,travelled-e.length);
    if(length<.01)continue;
    if(last&&e.f&&last.f===e.f&&last.down===e.down)last.length+=length;
    else{last={f:e.f,name:edgeName(e),length,estimated:gap(e),down:e.down};upcoming.push(last);}
  }
  return `<div class="dayOverlay"><section class="dayBox mapPanel">
    <div class="dayHeading">${icon('map',22)}<h2>My Day · ${game.clock}</h2>${action('resume','close','Close map')}</div>
    <canvas id="bigMap" width="960" height="750" aria-label="Map of this journey"></canvas>
    <div class="mapLegend"><span>● You are here</span><span>⚑ Goal</span>${solo?'':'<span>┄ Planned</span>'}</div>
    <h3>Goal · ${esc(game.goal.label)}</h3>
    <div class="scrollWrap"><div class="dayScroll mapList">
      ${solo?'<p>Use your compass and the signs. The map shows where you’ve been.</p>':
        upcoming.map(s=>`<div>${badge(palette[s.f?.key]||'#96571a',s.name+(s.down?' down':'')+(s.estimated?' · estimated':''))}<small>${lengthText(s.length)}</small></div>`).join('')}
      <p>Distances from the map data. Walks are estimates.</p>
    </div>${cue}</div>
    ${button('resume','play','Back to the mountain')}
  </section></div>`;
}

export function daySummary(game){
  const {lifts,pistes,metres:total,vertical,junctions,matched,manual,manualMatched}=game.result;
  return `<div class="dayOverlay"><section class="dayBox daySummary">
    <div class="dayHeading"><i>${icon('home',24)}</i><div><small>Back at the hotel · ${game.clock}</small><h2>End of day</h2></div>${help}${close}</div>
    <div class="scrollWrap"><div class="dayScroll logScroll">
      <h3>${esc(game.plan.title)}</h3>
      ${game.earlyReturn?'<p>You chose to head home early.</p>':''}
      <canvas id="summaryMap" width="960" height="485" aria-label="Map of your route back to the hotel"></canvas>
      <div class="dayTotals">
        <div><b>${(total/1000).toFixed(2)}</b><small>km ridden</small></div>
        <div><b>${metres(vertical)}</b><small>Vertical down</small></div>
        <div><b>${matched}/${junctions}</b><small>On plan</small></div>
      </div>
      <p>${manual?'You chose the recommended way at '+manualMatched+' of '+manual+' junctions.':'Guided chose the recommended way at '+matched+' junctions.'}</p>
      <h3>Lifts ridden · ${lifts.length}</h3>
      <div class="logItems">${lifts.map(l=>badge(palette.lift,l.name+(l.down?' ↓':' ↑'))).join('')||'None'}</div>
      <h3>Pistes ridden · ${pistes.length}</h3>
      <div class="logItems">${pistes.map(l=>badge(palette[l.grade],l.name+' · '+l.grade+' · '+lengthText(l.length))).join('')||'None'}</div>
      <p>Distances and vertical from the map data. Lifts and walks are excluded from riding totals.</p>
    </div>${cue}</div>
    <div class="stack">${button('again','reset','Play again On my own')}${button('choose','morning','Choose another day','secondary')}</div>
  </section></div>`;
}
