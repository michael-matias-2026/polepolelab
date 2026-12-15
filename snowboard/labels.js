import * as T from './vendor/three.module.min.js';
import {palette,clamp,HOTEL} from './geo.js';
import {icon,escape,metres} from './icons.js';
import {visibility} from './trails.js';
import {compact} from './orbit.js';

const mainTowns=['Morzine','Avoriaz','Les Gets'];
const important=['Les Hauts Forts','Pointe de Nyon','Le Pleney','Mont Chéry','Pointe de Réssachaux','Le Roc d\'Enfer','Pointe des Mossettes'];
const hamlets=['Ardent','Les Prodains','Les Lindarets','Les Chavannes'];
const mainLifts=['Super-Morzine','Pléney','Nyon','Prodains Express 3S','Chavannes','Mont Chéry','Ardent','Zore','Proclou','Lindarets'];
const avoid=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const display=name=>name==='Le Pleney'?'Le Pléney':name;
export function labelLayer(view) {
  const box=document.getElementById('labels');
  const {world,camera}=view;
  // Draw rulers between projected ground points. A draped trail here would
  // misleadingly look like a walking route over the river and buildings.
  box.innerHTML='<svg class="bearings" aria-hidden="true"><path/><path/></svg>';
  const rulers=box.firstElementChild;
  const project=p=>{
    vec.set(p.x,p.y+2,p.z).project(camera);
    if(vec.z<0||vec.z>1)return;
    return [(1+vec.x)*innerWidth/2,(1-vec.y)*innerHeight/2];
  };
  const pool=[];
  const vec=new T.Vector3();
  const measure=document.createElement('canvas').getContext('2d');
  measure.font='700 13px "DM Sans"';
  const labels=world.labels.map((p,id)=>{
    const priority=p.kind==='village'?(mainTowns.includes(p.name)?120:68)
      :p.kind==='hamlet'?(hamlets.includes(p.name)?88:25)
      :p.kind==='peak'?(important.includes(p.name)?86:49):0;
    return {p:{x:p.x,y:p.alt,z:p.z},id,priority,kind:p.kind,name:display(p.name),alt:p.ele||p.alt};
  }).filter(c=>c.priority);
  for(const f of world.features){
    if(f.lift && f.name)labels.push({kind:'lift',p:f.middle,f,name:f.name,priority:mainLifts.includes(f.name)?81:46});
    else if(f.name && f.length>170 && f.kind!=='connection')labels.push({kind:'piste',p:f.middle,f,name:f.name,priority:f.length>500?63:36});
  }
  labels.sort((a,b)=>b.priority-a.priority || (b.alt||0)-(a.alt||0));
  const home=labels.filter(l=>['Avoriaz','Morzine','Pointe de Nyon','Les Hauts Forts','Dents Blanches Occidentales','Le Pléney','Pointe de Réssachaux'].includes(l.name) && !l.f);
  function render({mode,enabled,selected,route,focusStep,rect,distance,exclusions=[],panel}){
    rulers.style.display=panel==='hotel'&&mode==='map'?'block':'none';
    if(panel==='hotel'&&mode==='map'){
      const start=project(world.hotel);
      const path=world.access.map(a=>{
        const end=project(a.lift.start);
        return start&&end?'M'+start+'L'+end:'';
      }).join('');
      for(const line of rulers.children)line.setAttribute('d',path);
    }
    let idx=0;
    const narrow=compact(),landing=mode==='home';
    const used=exclusions.slice();
    const seen=new Set();
    function place(p,name,kind,html,options={}){
      const {id,f,leader=0,w=100,priority=0,hotel=false}=options;
      if(seen.has(name))return;
      vec.set(p.x,p.y+2,p.z).project(camera);
      if(vec.z>1||vec.z<0||Math.abs(vec.x)>1.03||Math.abs(vec.y)>1.03)return;
      const x=Math.round((1+vec.x)*innerWidth/2),y=Math.round((1-vec.y)*innerHeight/2);
      const h=hotel?44:landing?37:30;
      const top=y-leader-(leader?h:h/2);
      let shift=priority<200?0:clamp(x+(options.bias||0),12+w/2,innerWidth-12-w/2)-x;
      const r={left:x+shift-w/2-5,right:x+shift+w/2+5,top:top-5,bottom:top+h+leader+(landing?1:6)};
      let below=false;
      if(priority<200){
        if(r.left<rect.left||r.right>rect.right||r.top<rect.top||r.bottom>rect.bottom)return;
        if(used.some(other=>avoid(r,other)))return;
        if(!visibility(camera,world.height,p,14))return;
      }else{
        // Keep the leader on the true endpoint even when the text needs to
        // move in from a screen edge. Try both sides of a short segment.
        if(x<8||x>innerWidth-8||y<8||y>innerHeight-8)return;
        // Make room for the house sign beside the compass / zoom controls.
        if(hotel)for(const other of used){
          if(!avoid(r,other))continue;
          const dx=other.left>x?other.left-r.right:other.right-r.left;
          if(Math.abs(shift+dx)>w/2-4||r.left+dx<4||r.right+dx>innerWidth-4)continue;
          shift+=dx;r.left+=dx;r.right+=dx;
        }
        if(r.top<4 || used.some(other=>avoid(r,other))){
          r.top=y-5;
          r.bottom=y+leader+h+6;
          if(r.bottom>innerHeight-5||used.some(other=>avoid(r,other)))return;
          below=true;
        }
      }
      used.push(r);
      seen.add(name);
      const interactive=!!f || id!==undefined;
      if(!pool[idx]){
        const el=document.createElement('div');
        box.appendChild(el);
        pool.push(el);
      }
      const el=pool[idx++];
      const cl='anchor '+kind+(landing?' heroPin':'')+(below?' below':'');
      if(el.className!==cl)el.className=cl;
      el.hidden=false;
      el.style.transform='translate3d('+x+'px,'+y+'px,0)';
      el.style.setProperty('--leader',leader+'px');
      el.style.setProperty('--shift',shift+'px');
      if(el._html!==html){
        el.innerHTML='<span>'+html+'</span>'+(leader?'<i></i>':'');
        el._html=html;
      }
      el.removeAttribute('data-place');
      el.removeAttribute('data-feature');
      el.removeAttribute('data-hotel');
      if(hotel)el.dataset.hotel='true';
      if(interactive){
        if(f)el.dataset.feature=f.id;
        else el.dataset.place=id;
      }
    }
    function endpoint(p,text,kind) {
      place(p,text,'end '+kind,escape(text),{w:Math.max(28,measure.measureText(text).width+18),leader:24,priority:210});
    }
    if(!landing&&mode!=='map'){
      for(const el of pool)el.hidden=true;
      return;
    }
    if(!landing&&!selected&&!route){
      place(world.hotel,HOTEL,'end hotelPin',`<button aria-label="${HOTEL}">${icon('home',18)}${HOTEL}</button>`,
        {hotel:true,priority:230,leader:27,w:186});
      if(panel==='hotel'||(!panel&&enabled.has('labels')&&enabled.has('lift'))){
        for(const {lift:f} of world.access){
          const bias=f.name==='Super-Morzine'?(panel==='hotel'&&narrow?-54:innerHeight<631?-32:0):0;
          place(f.start,f.name,'end basePin',icon('lift',16)+escape(f.name),
            {f,priority:215,bias,w:measure.measureText(f.name).width+44,leader:20});
        }
      }
    }
    if(selected){
      endpoint(selected.track[0],metres(selected.lift?selected.bottom:selected.top),'top');
      endpoint(selected.track.at(-1),metres(selected.lift?selected.top:selected.bottom),'finish');
      // Keep other names off the selected stroke.
      for(let i=0;i<selected.track.length;i+=Math.max(1,Math.floor(selected.track.length/30))){
        const a=vec.copy(selected.track[i]).project(camera);
        const x=(a.x+1)*innerWidth/2,y=(1-a.y)*innerHeight/2;
        used.push({left:x-9,right:x+9,top:y-8,bottom:y+8});
      }
    }
    if(route?.steps.length){
      const first=focusStep??route.steps[0],last=focusStep??route.steps.at(-1);
      const short=s=>s.split(' · ')[0];
      const origin=short(route.from),dest=short(route.to);
      const startLabel=!focusStep&&origin.length<17?'A · '+origin:'A';
      const endLabel=!focusStep&&dest.length<17?'B · '+dest:'B';
      endpoint(first.path[0],startLabel,'top');
      if(!seen.has(startLabel))endpoint(first.path[0],'A','top');
      endpoint(last.path.at(-1),endLabel,'finish');
      if(!seen.has(endLabel))endpoint(last.path.at(-1),'B','finish');
      seen.add(origin);seen.add(dest);
      if(!focusStep&&enabled.has('labels')){
        for(const step of route.steps){
          if(step.kind==='walk'||!step.f?.name||step.length<450||idx>=(narrow?5:12))continue;
          const p=step.path[Math.floor(step.path.length*.5)];
          const iconName=step.kind==='lift'?icon('lift',15):'<i class="dot" style="--ink:'+palette[step.f.key]+'"></i>';
          place(p,step.name,'leg '+step.kind,iconName+escape(step.name),
             {w:measure.measureText(step.name).width+41,leader:narrow?15:23});
        }
      }
    }
    if(landing||enabled.has('labels')&&panel!=='hotel'){
      const max=landing?(narrow?3:6):route||selected?(narrow?3:9):narrow?8:21;
      for(const l of (landing?home:labels)){
        if(idx>=max)break;
        const {id,f,kind,name,p,priority}=l;
        if(landing){
          if(narrow&&!['Morzine','Dents Blanches Occidentales'].includes(name))continue;
          if(!narrow&&['Dents Blanches Occidentales','Pointe de Réssachaux'].includes(name))continue;
          const village=kind==='village';
          const line=village?icon('pin',15)+escape(name):icon('mountain',16)+escape(name)+'<small>'+metres(l.alt)+'</small>';
          place(p,name,kind+(name==='Morzine'?' morzine':''),line,{id,w:measure.measureText(name).width+(village?48:102),leader:narrow?28:village?40:32});
          continue;
        }
        if(route&&(narrow||priority<115))continue;
        if((route||selected) && (f||priority<80))continue;
        if(f && (!enabled.has(f.key)||f===selected))continue;
        if(priority<35&&distance>1750 || priority<50&&distance>4050 || priority<80&&distance>7200)continue;
        if(kind==='piste' && distance>3600)continue;
        if(kind==='lift' && distance>13000)continue;
        const isTown=kind==='village'||priority===88;
        const symbol=kind==='lift'?icon('lift',15):kind==='peak'?icon('mountain',14):kind==='piste'?'<i class="dot" style="--ink:'+palette[f.key]+'"></i>':'';
        const alt=kind==='peak'&&distance<4800?'<small>'+metres(l.alt)+'</small>':'';
        place(p,name,kind+(isTown?' town':''),symbol+escape(name)+alt,{
          id,f,priority,w:measure.measureText(name).width+(symbol?39:28)+(alt?52:0),leader:isTown?17:0});
      }
    }
    for(let i=idx;i<pool.length;i++)pool[i].hidden=true;
  }
  return render;
}
