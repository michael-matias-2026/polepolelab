import {icon} from './icons.js';
import {palette} from './geo.js';

const key='morzine.welcome.v2';
const cards=[
  ['Meet the mountain','This is the real Morzine, Les Gets and Avoriaz, built from real elevation and piste maps. Drag to look around, pinch or scroll to zoom.'],
  ['Choose a line',"Tap any coloured line: green, blue, red, black pistes, and grey lifts. You'll see how long and steep it is, and can ride it."],
  ['Hotel in Morzine','Start at a hotel in Morzine to see how to get onto the slopes.']
];

// The same illustrated ridge changes with each instruction. The lines here
// are a colour key, separate from the projected OSM strokes on the map.
function ridge(i){
  const pine=(x,y,k)=>`<g transform="translate(${x} ${y}) scale(${k})"><path fill="#285254" d="M0 -43l-10 18h4l-9 13h6L-19 0h38L9-12h6L6-25h4Z"/><path fill="#eaf5f5" d="M0-43l-7 13 7-3 6 3Z"/></g>`;
  const lines=['green','blue','red','black'].map((k,j)=>`<path d="M209 54 Q${166+j*27} 85 ${127+j*44} 104 T${44+j*90} 167" fill="none" stroke="${palette[k]}" stroke-width="4" stroke-linecap="round"/>`).join('');
  return `<svg class="ridge" viewBox="0 0 420 166" aria-hidden="true">
    <rect width="420" height="166" fill="#bce4e5"/>
    <circle cx="305" cy="56" r="26" fill="#f3a445"/>
    <path d="M0 113 86 55l43 28 91-50 67 61 46-20 87 36v56H0Z" fill="#6c9caa"/>
    <path d="M0 109 88 47l67 69 47-51 26 20 24-19 66 66 102-34v68H0Z" fill="#eaf5f5"/>
    <path d="M0 155 108 78l27 9 67-63 63 64 18-9 53 51 84 15v21H0Z" fill="#fffdf7"/>
    <path d="M202 24l-41 75 29-20-23 45 68-58 30 22Z" fill="#d2e7ec"/>
    <path d="M0 112q107 7 221 54H0ZM420 109l-42-17-55 44-81 30h178Z" fill="#62949b"/>
    ${i===1?lines:''}
    <path d="M0 136 Q74 120 162 166H0ZM420 131Q348 126 263 166H420Z" fill="#f6faf8"/>
    ${pine(16,155,1.42)}${pine(53,142,.76)}${pine(79,165,.97)}${pine(403,165,1.86)}${pine(358,148,.84)}${pine(333,162,.64)}
    ${i===2?`<path d="M125 126 189 82 245 115v52H125" fill="#945414"/><path fill="#bb7125" d="m189 82 77 13 45 36v36h-74v-51Z"/>
      <path d="m189 81 77 12 47 39-77-9Z" fill="#faf7f2"/>
      <path d="m119 126 70-45 54 44" fill="none" stroke="#253122" stroke-width="7" stroke-linejoin="round"/>
      <path d="M143 131h21v19h-21zm60 0h19v19h-19zm51 4h16v16h-16zm27 0h16v16h-16z" fill="#ffe2a8"/>
      <path d="M174 127h18v39h-18Z" fill="#253122"/>${pine(104,160,1.1)}`:
      `<path d="M-5 117 430 13" stroke="${palette.lift}" stroke-width="3" stroke-dasharray="${i===1?'7 4':'none'}"/>
      <g transform="translate(${i===0?135:296} ${i===0?84:45})"><path d="M-10 2 10-2M0 0v15" fill="none" stroke="#253122" stroke-width="4"/>
      <rect x="-20" y="12" rx="8" width="40" height="31" fill="#c4671b"/>
      <path d="M-16 17h14v14h-14zm18 0h14v14H2z" fill="#253f49"/><path d="M-18 37h36" stroke="white" stroke-width="2"/></g>`}
  </svg>`;
}

export function welcome(app){
  const dialog=document.createElement('dialog');
  dialog.className='welcome';
  dialog.setAttribute('aria-labelledby','welcomeTitle');
  document.body.append(dialog);
  let page=0,resume=false;
  function show(){
    const [title,copy]=cards[page];
    dialog.innerHTML=`<div class="welcomeArt">${ridge(page)}
        <div class="welcomeNav">${page?`<button class="round" data-w="back" aria-label="Previous card">${icon('left')}</button>`:''}
        <button data-w="skip">Skip</button></div></div>
      <div class="welcomeBody">
        <div class="welcomeCount"><span class="kicker">How this works · ${page+1} of 3</span>
        ${cards.map((_,i)=>`<i class="${i===page?'here':''}"></i>`).join('')}</div>
        <h2 tabindex="-1" id="welcomeTitle">${title}</h2><p>${copy}</p>
        <div class="stack">${page===2?
          `<button class="pill primary" data-w="hotel">${icon('home')}Start at the hotel</button>
           <button class="pill secondary" data-w="explore">Just explore</button>`:
          `<button data-w="next" class="pill primary">Next ${icon('next')}</button>`}
        </div>
      </div>`;
    if(!dialog.open)dialog.showModal();
    dialog.querySelector('h2').focus({preventScroll:true});
    dialog.scrollTop=0;
    watchScroll();
  }
  function open(){
    resume=app.state.mode==='day'?app.day.playing:
      app.state.mode==='tour'?!app.tour.paused&&!app.tour.done:
      !!app.player.run&&!app.player.paused&&!app.player.finished;
    if(resume)(app.state.mode==='day'?app.day:app.state.mode==='tour'?app.tour:app.player).togglePause(true);
    page=0;
    show();
  }
  function dismiss(action){
    try{localStorage.setItem(key,'1');}catch{/* Private browsing may disable storage. */}
    dialog.close();
    if(action==='hotel'||action==='explore'){
      if(app.state.mode==='day')app.day.exit();
      else if(app.state.mode==='tour')app.tour.exit();
      else if(app.player.run)app.player.exit();
      app.action(action);
    }else if(resume)(app.state.mode==='day'?app.day:app.state.mode==='tour'?app.tour:app.player).togglePause(false);
  }
  dialog.addEventListener('click',e=>{
    const action=e.target.closest('button')?.dataset.w;
    if(!action)return;
    if(action==='next'){page++;show();}
    else if(action==='back'){page--;show();}
    else dismiss(action);
  });
  dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss('skip');});
  let seen=false;
  try{seen=localStorage.getItem(key)==='1';}catch{}
  if(!seen)open();
  return {open,get active(){return dialog.open;}};
}

function scrollCue(el){
  const bottom=el.scrollHeight-el.scrollTop-el.clientHeight;
  const scrollable=getComputedStyle(el).overflowY!=='visible';
  el.classList.toggle('more',scrollable&&bottom>2);
  el.classList.toggle('past',scrollable&&el.scrollTop>2);
}
const observer=new ResizeObserver(entries=>entries.forEach(({target})=>scrollCue(target)));
export function watchScroll(){
  // Rendering a new sheet replaces its nodes. Release old, potentially long
  // directory lists instead of retaining them as observation targets.
  observer.disconnect();
  const items=document.querySelectorAll('.sheet,.rows,.guideBody,.summary,.welcome[open],.dayScroll');
  for(const el of items){
    if(!el.dataset.watched){
      el.dataset.watched='1';
      el.addEventListener('scroll',()=>scrollCue(el),{passive:true});
    }
    observer.observe(el);
    scrollCue(el);
  }
}
