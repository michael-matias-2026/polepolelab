import {W,H,palette,dist} from './geo.js';
import {points} from './day-router.js';

// North-up orthographic crop of the same offline terrain texture used in 3D.
// Redraw the static layers only at a change of leg, not on every frame.
export function dayMap(canvas,view,game,layout='mini'){
  const mini=layout==='mini',summary=layout==='summary',solo=game.mode==='On my own';
  const w=canvas.width,h=canvas.height;
  const paper=document.createElement('canvas');
  paper.width=w;paper.height=h;
  const g=paper.getContext('2d'),out=canvas.getContext('2d');
  const goal=game.goal.to.p;
  const taken=game.legs.slice();
  const here=game.position();
  const approach=game.remaining;
  const stop=approach.findIndex(e=>e.b===game.goal.to);
  const future=summary||solo?[]:mini?approach.slice(0,stop<0?undefined:stop+1):approach;
  // On the expanded map split the active trace at the rider. The smaller
  // map keeps a fixed crop for the duration of a leg, even on a hairpin.
  const route=[];
  if(!mini&&game.travelling){
    const {leg,run}=game;
    taken.push({...leg,line:[...leg.line.filter(p=>p.s<run.s),here]});
    if(!solo){
      route.push(here,...leg.line.filter(p=>p.s>run.s));
      future.splice(0,leg.edges.length);
    }
  }
  for(const e of future)route.push(...points(e));
  const focus=mini?[here,goal,...route,...(game.travelling?game.leg.line:[])]:
    [...taken.flatMap(l=>l.line),...route,here,goal];
  let west=Infinity,east=-Infinity,north=Infinity,south=-Infinity;
  for(const p of focus){
    west=Math.min(west,p.x);east=Math.max(east,p.x);
    north=Math.min(north,p.z);south=Math.max(south,p.z);
  }
  const pad=mini?44:80;
  const scale=Math.min((w-pad*2)/Math.max(300,east-west),(h-pad*2)/Math.max(300,south-north));
  const x=p=>w*.5+(p.x-(west+east)/2)*scale,z=p=>h*.5+(p.z-(north+south)/2)*scale;
  const topLeft={x:-W/2,z:-H/2};
  g.fillStyle='#dae5e7';g.fillRect(0,0,w,h);
  g.globalAlpha=mini?.69:.79;
  g.drawImage(view.winter.image,x(topLeft),z(topLeft),W*scale,H*scale);
  g.globalAlpha=1;
  g.lineJoin=g.lineCap='round';
  function stroke(line,col,width,dash=[]){
    g.beginPath();
    for(const p of line)g.lineTo(x(p),z(p));
    g.setLineDash(dash);g.strokeStyle=col;g.lineWidth=width;g.stroke();
    g.setLineDash([]);
  }
  function dot(ctx,p,r,color){
    ctx.fillStyle=color;
    ctx.beginPath();ctx.arc(x(p),z(p),r,0,Math.PI*2);ctx.fill();
  }
  g.globalAlpha=mini?.38:.46;
  for(const f of view.world.features){
    if(f.area||f.lift==='zip_line')continue;
    if(!f.path.some(p=>x(p)>-24&&z(p)>-24&&x(p)<w+24&&z(p)<h+24))continue;
    stroke(f.path,palette[f.key],f.lift?3.3:2,f.lift?[5,6]:[]);
  }
  g.globalAlpha=1;
  for(const l of taken)stroke(l.line,'#ffffff',mini?11:13);
  for(const l of taken)stroke(l.line,palette[l.f?.key]||'#97551d',mini?6:8,l.kind==='transfer'||l.kind==='walk'?[7,7]:[]);
  if(route.length){
    stroke(route,'#fff',mini?13:15);
    stroke(route,'#124344',mini?8:9,[13,9]);
  }
  if(!mini){
    const labels=[{left:0,right:60,top:0,bottom:55},{left:0,right:152,top:h-64,bottom:h}];
    if(!summary)for(const p of [here,goal]){
      labels.push({left:x(p)-34,right:x(p)+34,top:z(p)-34,bottom:z(p)+34});
    }
    function tag(p,text,color){
      if(labels.some(l=>l.text===text)||x(p)<0||x(p)>w||z(p)<0||z(p)>h)return;
      g.font='700 28px "DM Sans", sans-serif';
      const width=g.measureText(text).width+28;
      const offsets=[[-width/2,-69],[-width/2,24],[-width/2,-89],[-width/2,44],
        [48,-23],[-width-48,-23],[-width/2,-142],[-width/2,97]];
      for(const [dx,dz] of offsets){
        const left=Math.max(8,Math.min(w-width-8,x(p)+dx)),top=z(p)+dz;
        if(top<8||top+45>h-8||labels.some(l=>l.left<left+width+6&&l.right>left-6&&l.top<top+51&&l.bottom>top-6))continue;
        labels.push({left,right:left+width,top,bottom:top+45,text});
        g.lineWidth=3;g.strokeStyle=color;g.beginPath();g.moveTo(x(p),z(p));
        g.lineTo(Math.max(left+12,Math.min(left+width-12,x(p))),top+22);g.stroke();
        dot(g,p,7,'white');dot(g,p,5,color);
        g.fillStyle=color;g.beginPath();g.roundRect(left,top,width,45,11);g.fill();
        g.fillStyle='#fff';g.fillText(text,left+14,top+32);
        break;
      }
    }
    tag(view.world.hotel,'Hotel','#834919');
    if(!summary)tag(goal,game.goal.label,'#804410');
    for(const leg of game.legs)if(leg.kind==='lift'&&!leg.down)tag(leg.to.p,leg.name,'#263b3b');
    for(const name of ['Les Gets','Avoriaz','Morzine']){
      const town=view.world.labels.find(p=>p.name===name);
      if(town&&dist(town,view.world.hotel)>300)tag(town,name,'#294c49');
    }
    const units=[10,20,50,100,200,500,1000,2000].filter(n=>n*scale<115).at(-1)||10;
    g.font='700 21px "DM Sans", sans-serif';
    g.lineWidth=5;g.strokeStyle='white';g.fillStyle='#233932';
    g.strokeText(units+' m',22,h-31);g.fillText(units+' m',22,h-31);
    g.strokeRect(22,h-23,units*scale,5);g.fillRect(22,h-23,units*scale,5);
  }
  if(!summary){
    dot(g,goal,19,'white');dot(g,goal,15,'#af5114');
    g.fillStyle='#fff';
    g.fillRect(x(goal)-5,z(goal)-8,3,18);g.fillRect(x(goal)-4,z(goal)-8,12,9);
  }
  g.fillStyle='#163332';g.font='700 '+(mini?28:25)+'px "DM Sans", sans-serif';
  g.strokeStyle='white';g.lineWidth=6;
  g.strokeText('N',17,39);g.fillText('N',17,39);
  return (p,dir)=>{
    out.drawImage(paper,0,0);
    if(summary)return;
    const r=mini?13:15;
    out.save();out.translate(x(p),z(p));out.rotate(Math.atan2(dir.x,-dir.z));
    out.beginPath();out.moveTo(0,-2.14*r);out.lineTo(r,.1*r);out.lineTo(-r,.1*r);out.closePath();
    out.lineWidth=5;out.strokeStyle='#fff';out.stroke();out.fillStyle='#122f38';out.fill();out.restore();
    dot(out,p,r+4,'#fff');dot(out,p,r,'#122f38');dot(out,p,r*.57,'#95f2fb');
  };
}
