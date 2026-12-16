/* This file needs no host or HTTP APIs. The two large scene scripts and
   compressed terrain load on approach to the saddle, independently of the guide. */
(() => {
  'use strict';
  const $ = (s,p=document) => p.querySelector(s);
  const all = (s,p=document) => Array.from(p.querySelectorAll(s));
  const atlas=JSON.parse($('#atlas').textContent);
  const {sun,routes,labels}=atlas;
  const ui=labels['ui:controls'], ride=labels['art:ride'], solar=labels['calc:terrain'], units=labels['calc:metric'];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const clamp=(n,min=0,max=1)=>Math.min(max,Math.max(min,n));
  const pressed=(el,on)=>el.setAttribute('aria-pressed',String(on));
  const label=(el,s)=>{el.setAttribute('aria-label',s); el.title=s};
  const write=(el,t)=>{ if(el.textContent!==t)el.textContent=t };
  const make=(tag,cls,s='')=>{
    const el=document.createElement(tag);el.className=cls;el.textContent=s;return el;
  };
  const pad=n=>String(n).padStart(2,'0');
  const hm=t=>pad(Math.floor(t/60))+':'+pad(t%60);
  const clock=t=>(t>=3600?Math.floor(t/3600)+':':'')+hm(t%3600);
  const km=n=>(n/1000).toFixed(2)+' '+units.km;
  const high=h=>Math.round(h).toLocaleString('en-GB')+' '+units.m;
  const range=(el,position,caption)=>{
    el.style.setProperty('--position',(100*position)+'%');
    el.setAttribute('aria-valuetext',caption);
  };

  // In-page navigation also works if a source disclosure was still closed.
  const menu=$('.nav-mobile'),sections=$('#sections'),plan=$('.plan-nav');
  function openMenu(on) {
    menu.setAttribute('aria-expanded',String(on));
    menu.setAttribute('aria-label',on?ui.close:ui.open);
    sections.hidden=!on;
  }
  menu.addEventListener('click',()=>openMenu(sections.hidden));
  document.addEventListener('click',e=>{
    if(!menu.contains(e.target))openMenu(false);
    if(!e.target.closest('.plan-nav summary'))plan.open=false;
    const link=e.target.closest('a[href^="#"]');
    if(link){
      if(link.closest('.theatre.wide'))expand(false);
      reveal(link.hash);
    }
  });
  function reveal(hash) {
    const target=document.getElementById(hash.slice(1));
    if(!target)return;
    for(let p=target.closest('details');p;p=p.parentElement.closest('details'))p.open=true;
  }
  window.addEventListener('hashchange',()=>reveal(location.hash));
  reveal(location.hash);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      if(!sections.hidden){openMenu(false);menu.focus()}
      if(plan.open){plan.open=false;$('summary',plan).focus()}
    }
  });

  // One gallery, two original photographs. The cover has its own slide index.
  const gallery=$('#gallery'), photos=[$('#photo2'),$('#photo1')];
  let coverIndex=0, slide=0;
  function showPhoto(index){
    index=(index+photos.length)%photos.length;
    if(gallery.open){
      slide=index;
      const full=$('.large-photo img');
      full.src=photos[slide].src;full.alt=photos[slide].alt;
    }else{
      coverIndex=index;
      photos.forEach((photo,i)=>photo.hidden=i!==index);
    }
    write($('.photo-index',gallery.open?gallery:$('.photograph')),(index+1)+' / '+photos.length);
  }
  function changePhoto(step){showPhoto((gallery.open?slide:coverIndex)+step)}
  all('.photo-open').forEach(button=>button.onclick=()=>{
    gallery.showModal();
    showPhoto(button.dataset.index==null?coverIndex:Number(button.dataset.index));
  });
  $('[data-close]').onclick=()=>gallery.close();
  all('.previous-photo,.next-photo').forEach(b=>b.onclick=()=>changePhoto(b.matches('.previous-photo')?-1:1));
  gallery.addEventListener('keydown',e=>{
    if(e.key==='ArrowRight')changePhoto(1);
    if(e.key==='ArrowLeft')changePhoto(-1);
  });
  for (const el of [gallery,$('.photograph')]){
    let start;
    el.addEventListener('touchstart',e=>start=e.touches.length===1?e.touches[0]:null,{passive:true});
    el.addEventListener('touchend',e=>{
      if(!start)return;
      const touch=e.changedTouches[0],x=touch.clientX-start.clientX,y=touch.clientY-start.clientY;
      if(Math.abs(x)>Math.max(45,Math.abs(y)*1.5))changePhoto(x<0?1:-1);
      start=null;
    },{passive:true});
  }
  $('#copy').onclick=async()=>{
    const source=$('#french'),status=$('#copied');
    try{
      await navigator.clipboard.writeText(source.textContent);
      write(status,ui.copyOk);
    }catch{
      const selection=getSelection(),interval=document.createRange();
      interval.selectNodeContents(source);selection.removeAllRanges();selection.addRange(interval);
      let ok=false;
      try{ok=document.execCommand('copy')}catch{}
      if(ok)selection.removeAllRanges();
      write(status,ok?ui.copyOk:ui.copyManual);
    }
  };

  // These are precomputed visibility tests against the actual elevation grid.
  const hour=$('#sun-hour');
  let day=2, inspected=null;
  const intervals=spans=>spans.map(([a,b])=>hm(a)+'–'+hm(b)).join(' · ')||solar.shade;
  function showSample(strip,j){
    const i=+strip.dataset.track;
    const nodes=sun.tracks[i];
    j=clamp(j,0,nodes.length-1);
    inspected=strip;
    all('.light-strip .selected').forEach(el=>el.classList.remove('selected'));
    const mark=strip.children[j];
    mark.classList.add('selected');
    strip.setAttribute('aria-valuenow',j);
    strip.setAttribute('aria-valuetext',mark.title);
    write($('#sample-light'),routes[i].name+' · '+mark.title);
  }
  for(const strip of all('.light-strip')){
    function selectPoint(evt){
      const box=strip.getBoundingClientRect();
      showSample(strip,Math.floor((evt.clientX-box.left)*strip.children.length/box.width));
    }
    strip.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return;
      strip.setPointerCapture(e.pointerId);
      selectPoint(e);
    };
    strip.onpointermove=e=>{if(strip.hasPointerCapture(e.pointerId))selectPoint(e)};
    strip.onkeydown=e=>{
      const j=Number(strip.getAttribute('aria-valuenow'));
      const target=({ArrowRight:j+1,ArrowUp:j+1,ArrowLeft:j-1,ArrowDown:j-1,Home:0,End:strip.children.length-1})[e.key];
      if(target!=null){e.preventDefault();showSample(strip,target)}
    };
  }
  function updateTime(){
    const t=+hour.value;
    const f=(t-480)/540;
    range(hour,f,hm(t));write($('#tow'),hm(t));
    const {astro,angles}=sun.pin[day];
    const [alt,az]=angles[(t-480)/15];
    write($('#solar-position'),`${solar.angle} · ${alt.toFixed(1)}° ${solar.altitude} · ${az.toFixed(1)}° ${solar.azimuth}`);
    $('.now-mark').style.left=(100*f)+'%';
    const u=clamp((t-astro[0])/(astro[1]-astro[0]));
    $('#sun-dot').setAttribute('cx',6+124*u);
    $('#sun-dot').setAttribute('cy',57-198*u*(1-u));
    $('#sun-dot').style.opacity=t>=astro[0]&&t<astro[1]?1:.24;
    for(const strip of all('.light-strip')){
      const i=+strip.dataset.track;
      let lit=0;
      const marks=sun.tracks[i].map(([distance,index])=>{
        const spans=sun.observations[index][day];
        const on=spans.some(([a,b])=>a<=t&&t<b);
        if(on)lit++;
        const mark=make('span',on?'sunlit':'');
        mark.title=km(distance)+' · '+intervals(spans);
        return mark;
      });
      strip.replaceChildren(...marks);
      const which=+strip.getAttribute('aria-valuenow');
      strip.setAttribute('aria-valuetext',marks[which].title);
      if(inspected===strip)showSample(strip,which);
      write($('[data-lit="'+i+'"]'),`${lit} ${solar.of} ${marks.length} ${solar.sun}`);
    }
  }
  function setDay(i){
    day=i;
    all('[data-day]').forEach(el=>pressed(el,+el.dataset.day===i));
    all('[data-day-row]').forEach(el=>el.classList.toggle('current',+el.dataset.dayRow===day));
    write($('#sunrise'),hm(sun.pin[i].astro[0]));write($('#sunset'),hm(sun.pin[i].astro[1]));
    const chart=$('#lighting-bars');
    chart.replaceChildren();
    for(const key of ['pin','col']){
      const record=sun[key][i];
      const row=make('div','sun-hours'),title=make('div','title-bar'),band=make('div','interval');
      title.append(make('strong','',solar[key]),make('span','',intervals(record.sun)));
      function bandPart([a,b],cls){
        const part=make('i',cls);
        part.style.left=(a-480)/5.4+'%';part.style.width=(b-a)/5.4+'%';band.append(part);
      }
      bandPart(record.astro,'ambient');record.sun.forEach(pair=>bandPart(pair,'sunset'));
      row.append(title,band);chart.append(row);
    }
    updateTime();
  }
  all('[data-day]').forEach(b=>b.onclick=()=>setDay(+b.dataset.day));
  hour.oninput=updateTime;
  setDay(day);


  // Playback and both maps share a single measure along the OSM vertex chain.
  // Stops consume elapsed time but no distance. A return reverses the chain.
  const player=$('#player'), canvas=$('#saddle'), overview=$('.overview');
  const seek=$('#seek'), play=$('button.play'), speed=$('#speed'), select=$('#route-select');
  const profile=$('#profile'),maps=all('.chart-map');
  const [west,north,width,height]=atlas.bounds;
  const station=r=>r.half-Math.abs(r.half-metres);
  let index=1,r=routes[index],elapsed=0,metres=0,moving=0,pausedAt=null,resumeAt=0;
  let frames=0,dirty=true,playing=false,previous=0,onMap=false,inView=false;
  let distances=[],projected=[],lastMapDistance=-1,view=null,loading=false,failed=false;
  let yaw=0,pitch=0,grey=false,drag=null;
  function travel(){
    let t=elapsed;
    pausedAt=null;
    for(const [d,seconds] of r.stops){
      const secondsLeft=t-d/moving;
      if(secondsLeft<0)break;
      if(secondsLeft<seconds){
        pausedAt=d;
        resumeAt=elapsed+seconds-secondsLeft;
        return d;
      }
      t-=seconds;
    }
    return Math.min(t*moving,r.half*2);
  }
  function timeFor(d,tolerance=.02){
    let held=0;
    for(const [s,t] of r.stops){
      // A fingertip on the midpoint should land inside the turnaround,
      // including when the SVG pixel straddles the outbound/return boundary.
      if(Math.abs(d-s)<=tolerance)return s/moving+held+t*.5;
      if(s<d)held+=t;
    }
    return d/moving+held;
  }
  function elevation(s){
    const j=clamp(Math.floor(s/2),0,r.heights.length-2);
    return (r.heights[j]+(r.heights[j+1]-r.heights[j])*clamp((s-2*j)/Math.min(2,r.half-2*j)))/10;
  }
  function pointStyle(el,x,z){
    el.style.left=100*(x-west)/width+'%';el.style.top=100*(z-north)/height+'%';
  }
  function drawProfile(){
    const total=r.half*2;
    const min=Math.min(...r.heights)/10-5, max=Math.max(...r.heights)/10+5;
    const trace=[];
    for(let i=0;i<=640;i++){
      const s=(1-Math.abs(i/320-1))*r.half;
      trace.push(i+','+(94*(max-elevation(s))/(max-min)).toFixed(2));
    }
    const line='M'+trace.join('L');
    $('.stroke',profile).setAttribute('d',line);
    $('.fill',profile).setAttribute('d',line+'L640,94L0,94Z');
    write($('#profile-end'),km(total));
    write($('#profile-top'),units.high+' · '+high(r.high));
    profile.setAttribute('aria-valuemax',r.seconds);
  }
  function moveOnMap(force=false){
    if(!force&&Math.abs(metres-lastMapDistance)<.8)return;
    lastMapDistance=metres;
    const s=station(r);
    let j=1;
    while(j<r.points.length-1 && distances[j]<s)j++;
    const part=clamp((s-distances[j-1])/(distances[j]-distances[j-1]||1));
    const [x,z]=r.points[j-1].map((v,k)=>v+part*(r.points[j][k]-v));
    const run=projected.slice(0,j);
    run.push((x-west).toFixed(2)+','+(z-north).toFixed(2));
    const trail=run.join(' ');
    for(const map of maps){
      const dot=$('.position',map);
      pointStyle(dot,x,z);
      dot.dataset.start=s<7;
      $('.travelled',map).setAttribute('points',trail);
    }
    const cursor=$('#track-cursor'),cx=640*metres/(r.half*2);
    cursor.setAttribute('x1',cx);cursor.setAttribute('x2',cx);
  }
  function updateReadings(force){
    metres=travel();
    const t=Math.floor(elapsed),h=high(elevation(station(r)));
    const display=clock(t);
    if(force||+seek.value!==t){
      seek.value=t;range(seek,elapsed/r.seconds,display);
      write($('#elapsed'),display);
      profile.setAttribute('aria-valuenow',t);
      profile.setAttribute('aria-valuetext',display+' · '+km(metres)+' · '+h);
    }
    write($('#distance'),km(metres));
    write($('#elevation'),h);
    write($('#sample-at'),km(metres)+' · '+h);
    const stop=pausedAt!==null,atEnd=elapsed>=r.seconds;
    $('.skip-halt').hidden=!stop;
    if(stop)write($('.skip-halt time'),clock(Math.ceil(resumeAt-elapsed)));
    const next=r.markers.find(([d])=>d>=metres+(stop?-.2:.05));
    write($('#next-title'),stop?(Math.abs(pausedAt-r.half)<.1?ride.turn:ride.stop):atEnd?ride.end:ride.next);
    write($('#landmark'),next?next[1]:ride.start);
    moveOnMap(force||atEnd);
  }
  function draw(){
    if(!view||onMap||!inView||!dirty)return;
    try{
      const gait=Math.min(1,...r.stops.map(([d])=>Math.abs(d-metres)/1.3));
      view.render({route:index,metres,yaw,pitch,grey,reduced:reduced.matches,active:(playing&&pausedAt===null)||!!drag,gait});
      dirty=false;
      player.dataset.ready='webgl';
      $('.loading').hidden=true;
    } catch (error) { unavailable(error) }
  }
  function tick(now){
    frames=0;
    if(playing&&(onMap||view&&inView)){
      if(previous){
        const prev=metres,was=pausedAt;
        elapsed=Math.min(r.seconds,elapsed+(now-previous)*.001*Number(speed.value));
        updateReadings(false);
        if(metres!==prev||was!==pausedAt)dirty=true;
      }
      previous=now;
      if(elapsed>=r.seconds)setPlay(false);
    }
    draw();
    if(playing&&(onMap||view&&inView)&&!frames)frames=requestAnimationFrame(tick);
  }
  function redraw(){
    dirty=true;
    if(!frames)frames=requestAnimationFrame(tick);
  }
  function setPlay(on){
    if(on&&elapsed>=r.seconds){elapsed=0;updateReadings(true)}
    previous=0;
    playing=on;pressed(play,on);
    label(play,on?ui.pause:elapsed>=r.seconds?ui.replay:ui.play);
    if(on&&!onMap)loadScene();
    redraw();
  }
  function jumpTo(t,reset=true){
    elapsed=clamp(t,0,r.seconds);
    setPlay(false);
    if(reset)look(0,0);
    all('[data-view]').forEach(button=>button.removeAttribute('aria-current'));
    updateReadings(true);
  }
  function chooseRoute(number){
    r=routes[index=number];select.value=number;
    write($('#short-choice'),ride['short'+index]);
    moving=2*r.half/(r.seconds-r.stops.reduce((total,row)=>total+row[1],0));
    distances=[0];
    projected=r.points.map(([x,z],i)=>{
      if(i){
        const [px,pz]=r.points[i-1];
        distances.push(distances[i-1]+Math.hypot(x-px,z-pz));
      }
      return (x-west).toFixed(2)+','+(z-north).toFixed(2);
    });
    all('.route-choice').forEach(button=>pressed(button,+button.dataset.select===number));
    all('[data-summary]').forEach(summary=>summary.hidden=+summary.dataset.summary!==number);
    all('.line[data-route]').forEach(line=>line.classList.toggle('off',+line.dataset.route!==number));
    all('.turnspot').forEach(dot=>pointStyle(dot,...r.points[r.points.length-1]));
    seek.max=r.seconds;
    write($('#duration'),clock(r.seconds));
    drawProfile();jumpTo(0);
  }
  function showMap(on){
    onMap=on||failed;
    overview.hidden=!onMap; canvas.hidden=onMap;
    pressed($('#saddle-btn'),!onMap);pressed($('#map-btn'),onMap);
    if(!onMap)loadScene();
    $('.center-view').hidden=onMap||Math.abs(yaw)+Math.abs(pitch)<.02;
    write($('.player-note span'),onMap?ui.jump:ui.look);
    previous=0;redraw();
  }
  function unavailable(error){
    failed=true;view=null;
    player.dataset.ready='fallback';
    $('.loading').hidden=true;
    $('#saddle-btn').disabled=true;
    $('.fallback').hidden=false;
    showMap(true);
    console.warn('Saddle view unavailable',error.message);
  }
  function script(src){
    return new Promise((resolve,reject)=>{
      const s=document.createElement('script');
      s.src=src;s.onload=resolve;s.onerror=()=>reject(Error(src));
      document.head.append(s);
    });
  }
  async function loadScene(){
    if(view||loading||failed)return;
    loading=true;
    try{
      if(!window.rideTerrain)await Promise.all(['ride.js','horse.js','terrain.js'].map(script));
      view=await window.createRideView(canvas,atlas);
      // A diagnostic readout for local QA. No reporting or remote analytics.
      window.rideStats=view.stats;
      redraw();
    }catch(error){unavailable(error)}
    finally{loading=false}
  }
  const visibility=new IntersectionObserver(([entry])=>{
    inView=entry.isIntersecting;
    if(inView){
      if(!onMap)loadScene();
      if(dirty||playing)redraw();
    }else if(playing)setPlay(false);
  },{rootMargin:'90px 0px'});
  visibility.observe(player);
  new ResizeObserver(redraw).observe(canvas);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)setPlay(false)});
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();setPlay(false);unavailable(Error('WebGL context lost'));
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    failed=false;$('#saddle-btn').disabled=false;
    $('.fallback').hidden=true;showMap(false);
  });

  // User-controlled viewing direction. Vertical swipe scrolls the normal page.
  function look(x,y){
    yaw=x;pitch=clamp(y,-.8,.87);
    $('.center-view').hidden=onMap||Math.abs(yaw)+Math.abs(pitch)<.02;
    redraw();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return;
    drag={x:e.clientX,y:e.clientY,yaw,pitch,id:e.pointerId};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if(drag&&drag.id===e.pointerId){
      const rate=2.7/Math.max(300,canvas.clientWidth);
      look(drag.yaw+(drag.x-e.clientX)*rate,drag.pitch+(e.clientY-drag.y)*rate*.8);
    }
  });
  canvas.addEventListener('lostpointercapture',()=>{drag=null;redraw()});
  canvas.addEventListener('keydown',e=>{
    switch(e.key){
      case 'ArrowRight':look(yaw+.15,pitch);break;
      case 'ArrowLeft':look(yaw-.15,pitch);break;
      case 'ArrowUp':look(yaw,pitch+.1);break;
      case 'ArrowDown':look(yaw,pitch-.1);break;
      case 'Home':look(0,0);break;
      case ' ':setPlay(!playing);break;
      default:return;
    }
    e.preventDefault();
  });
  $('.center-view').onclick=()=>look(0,0);
  function expand(on){
    player.classList.toggle('wide',on);
    if(on){player.setAttribute('role','dialog');player.setAttribute('aria-modal','true')}
    else{player.removeAttribute('role');player.removeAttribute('aria-modal')}
    const wide=$('#wide');
    pressed(wide,on);label(wide,on?ui.shrink:ui.expand);
    wide.focus({preventScroll:true});
    redraw();
  }
  $('#wide').onclick=()=>expand(!player.classList.contains('wide'));
  document.addEventListener('keydown',e=>{
    if(!player.classList.contains('wide'))return;
    if(e.key==='Escape')expand(false);
    if(e.key==='Tab'){
      const els=all('button:not(:disabled),[tabindex="0"],a,select,input',player).filter(el=>el.getClientRects().length);
      const first=els[0],last=els[els.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
      if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
    }
  });
  play.onclick=()=>setPlay(!playing);
  $('.skip-halt').onclick=()=>{
    const wasPlaying=playing;
    jumpTo(resumeAt+.01);
    if(wasPlaying)setPlay(true);
    play.focus({preventScroll:true});
  };
  $('.rewind').onclick=()=>jumpTo(0);
  seek.oninput=()=>jumpTo(+seek.value);
  speed.onchange=()=>{previous=0};
  select.onchange=()=>chooseRoute(+select.value);
  $('#saddle-btn').onclick=()=>showMap(false);
  $('#map-btn').onclick=()=>showMap(true);
  all('[data-light]').forEach(button=>button.onclick=()=>{
    grey=button.dataset.light==='grey';
    all('[data-light]').forEach(el=>pressed(el,el===button));
    redraw();
  });
  all('.route-choice').forEach(button=>button.onclick=()=>chooseRoute(+button.dataset.select));
  function focusPlayer(){
    const pad=$('header').offsetHeight;
    const gap=clamp((innerHeight-pad-player.offsetHeight)/2,0,innerWidth<=740?16:32);
    window.scrollTo({top:window.scrollY+player.getBoundingClientRect().top-gap-pad,behavior:reduced.matches?'instant':'smooth'});
  }
  all('.main-cta,#follow-route').forEach(a=>a.onclick=e=>{
    e.preventDefault();
    showMap(false);
    focusPlayer();
    play.focus({preventScroll:true});
    if(!reduced.matches)setPlay(true);
  });
  const views={
    water:[1,39,-1.74,-.035], wire:[1,690,.21,.17], houses:[1,595,-.1,.045],
    pines:[2,3120,0,0], open:[1,2020,0,0], sky:[1,4150,-.045,.02]
  };
  all('[data-view]').forEach(button=>button.onclick=()=>{
    const [which,d,x,y]=views[button.dataset.view];
    if(which!==index)chooseRoute(which);
    jumpTo(timeFor(d));
    look(x,y);showMap(false);
    button.setAttribute('aria-current','true');
    focusPlayer();
  });
  profile.addEventListener('click',e=>{
    const rect=profile.getBoundingClientRect();
    jumpTo(timeFor(clamp((e.clientX-rect.left)/rect.width)*r.half*2,12*r.half/rect.width));
  });
  profile.addEventListener('keydown',e=>{
    const t=({ArrowLeft:elapsed-60,ArrowDown:elapsed-60,ArrowRight:elapsed+60,ArrowUp:elapsed+60,Home:0,End:r.seconds})[e.key];
    if(t!=null){e.preventDefault();jumpTo(t)}
  });
  for(const map of maps){
    map.addEventListener('click',e=>{
      if(e.target.closest('a'))return;
      const rect=map.getBoundingClientRect();
      const xx=west+(e.clientX-rect.left)*width/rect.width;
      const zz=north+(e.clientY-rect.top)*height/rect.height;
      let best=20*width/rect.width,d=null;
      for(let j=1;j<r.points.length;j++){
        const [x0,z0]=r.points[j-1],[x1,z1]=r.points[j],dx=x1-x0,dz=z1-z0;
        const u=clamp(((xx-x0)*dx+(zz-z0)*dz)/(dx*dx+dz*dz||1));
        const residual=Math.hypot(xx-x0-u*dx,zz-z0-u*dz);
        if(residual<best){
          best=residual;
          d=distances[j-1]+u*(distances[j]-distances[j-1]);
        }
      }
      if(d!==null)jumpTo(timeFor(metres>r.half?r.half*2-d:d,6*width/rect.width));
    });
  }
  chooseRoute(1);
  reduced.addEventListener('change',()=>{if(reduced.matches)setPlay(false);else redraw()});
})();

