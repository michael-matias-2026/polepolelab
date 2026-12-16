'use strict';
/* Metres, facing local -Z. Stride and contact use horizontal chainage.
   The same bind pose is used for all three mesh densities and for depth. */
window.makeCobs=function makeCobs(gl,{Sculpt,add,sub,mul,norm,cross,clamp,lerp,seed,rgb}){
const {cos,sin,atan2,PI,min,max,hypot,sqrt,floor,abs}=Math,T=2*PI;
const leather='37251c',metal='b5aba0',boot='201b1a',trouser='1a1e26';
const coats=['241918','141015','653220','3c241c'];
const stride=[1.49,1.56,1.52,1.53];
const cream='dfccab',pad='ab1827',X=[1,0,0],Z=[0,0,1];
const legs=[];
for(const s of [-1,1]){
  const x=s*.20;
  // Touchdown phases of the lateral sequence walk, LH → LF → RH → RF.
  legs.push({side:s,rear:true,phase:s===-1?0:.5,
    A:[x,1.124,.555],B:[x,.515,.726],C:[x,.11,.603],foot:.596});
  legs.push({side:s,rear:false,phase:s===-1?.25:.75,
    A:[x,1.044,-.516],B:[x,.525,-.567],C:[x,.11,-.547],foot:-.579});
}

// Cubic sections through the measured-in-model control rings. Only close
// silhouettes need intervening sections. Dimensions are illustrative.
function spline(points,t){
  const k=clamp(t,0,.999999)*(points.length-1),i=floor(k),u=k-i;
  const a=points[max(0,i-1)],b=points[i],c=points[i+1],d=points[min(points.length-1,i+2)];
  return b.map((x,j)=>x+.5*u*(c[j]-a[j]+u*(2*a[j]-5*x+4*c[j]-d[j]+u*(3*(x-c[j])+d[j]-a[j]))));
}
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)};
const blend=(joint,weight)=>joint+1+clamp(weight,0,.9999);

class Skin extends Sculpt {
  constructor(detail){
    super(detail);
    this.fibres=[];this.fringe=[];this.core=[];
    this.bind=null;this.shade=null;
  }
  vertex(p,n,c,m=this.material,k=this.joint,u=0,v=0,ao=1){
    const i=super.vertex(p,n,c,m,k);
    if(this.bind)this.v[i*12+11]=this.bind(p);
    this.fibres.push(u,v,ao*(this.shade?this.shade(p,n):1));
    return i;
  }
  form(rows,col,n,axis,mat){
    const rings=this.detail<.91?rows:Array.from({length:rows.length*2-1},(_,i)=>spline(rows,i/(rows.length*2-2)));
    this.loft(rings,col,n,axis,mat);
  }
  // Fragment coverage comes from hundreds of individually tapered strands.
  // Curve both the length and the normals across each bundle, so the lit
  // surface follows the underlying mass even at a glancing camera angle.
  lock(points,width,side,normal,tint,cell,mat,segments=7,occlusion=.62){
    const n=this.detail<.66?max(3,segments>>1):segments;
    let last;
    for(let i=0;i<=n;i++){
      const t=i/n;
      const p=spline(points,t);
      const across=typeof side==='function'?side(t):side;
      const up=typeof normal==='function'?normal(t):normal;
      const w=(typeof width==='function'?width(t):width)*(.25+.75*smooth(t*4.8))*(1-.63*smooth((t-.668)*3.02));
      const c=typeof tint==='function'?tint(t):tint;
      const v=(floor(cell/3)+.008+t*.984)*.5;
      const idx=this.v.length/12;
      for(const s of [-1,1]){
        const q=add(p,mul(across,s*w*.5));
        const sn=norm(add(up,mul(across,s*.28)));
        this.vertex(q,sn,c,mat,this.joint,(cell%3+.5+.486*s)/3,v,lerp(occlusion,1,smooth(t*2.35)));
      }
      if(i){
        this.fringe.push(last,last+1,idx+1,last,idx+1,idx);
        if(cell===0||cell===1||cell===4)this.core.push(last,last+1,idx+1,last,idx+1,idx);
      }
      last=idx;
    }
  }
  mesh(gl){
    // Only the dense locks need both a depth-writing core and a translucent
    // edge. The much finer guard and ear hairs go straight to blending.
    const solid=this.i.length;
    this.i.push(...this.fringe);
    const coreStart=this.i.length;
    this.i.push(...this.core);
    const depthStart=this.i.length;
    if(this.detail<.65){
      // Solid volumes, including the tail and pasterns, cast shadows.
      // Suppress sub-pixel fittings and stitches in the orthographic pass.
      for(let j=0;j<solid;j+=3){
        const m=this.i[j]*12,mat=this.v[m+9];
        if(mat===5||mat===6||mat===16||mat===17||mat===0&&this.v[m+10]===1)continue;
        this.i.push(this.i[j],this.i[j+1],this.i[j+2]);
      }
    }
    const mesh=super.mesh(gl);
    mesh.locks=this.fringe.length;mesh.core=this.core.length;
    mesh.coreStart=coreStart;mesh.depthStart=depthStart;mesh.depthCount=this.i.length-depthStart;
    mesh.add([3],this.fibres,4);
    mesh.solid=solid;
    return mesh;
  }
}
// Decode the three shared surface nets once. Blend each vertex between
// neighbouring parts of the rig in bind space. There are no independent
// limb shells cutting through the chest or rump as the legs flex.
const shapes=window.rideTerrain.cobs.map(({n,mesh})=>{
  const bytes=Uint8Array.from(atob(mesh),c=>c.charCodeAt(0));
  const points=new Int16Array(bytes.buffer,0,n*3),normals=new Int8Array(bytes.buffer,n*6,n*3);
  const index=new Uint16Array(bytes.buffer,n*10);
  const vertices=[],neck=[],body=[];
  for(let i=0;i<n;i++){
    const p=[points[3*i]*.001,points[3*i+1]*.001,points[3*i+2]*.001];
    const g=[normals[3*i]/127,normals[3*i+1]/127,normals[3*i+2]/127];
    const [x,y,z]=p;
    const k=5+(x>0?6:0)+(z<0?3:0);
    let primary=0,secondary=0;
    if(z<-.34&&y>1.015){
      const neckWeight=smooth(max((-z-.361)*1.54,(y-1.355)*2.65))*smooth((-z-.32)*3.7);
      secondary=blend(1,neckWeight);
    }else if(y<1.225&&abs(z)>.165){
      primary=k;
      const strength=smooth((abs(z)-.17)*5.8)*smooth((1.172-y)/.47)*smooth((abs(x)-.023)*11.8);
      secondary=y<.605?blend(k+1,1-smooth((y-.429)/.176)):blend(0,1-strength);
    }
    const tack=1-.39*smooth((.5-abs(z+.03))/.165)*smooth((y-1.)*7.)
        -.32*smooth((z-.8)*9)*smooth((.31-abs(x))*5)
        -.38*smooth((y-1.38)*3)*smooth((.205-abs(x))*7)*smooth((z+1.12)*6)*smooth((-z-.27)*6);
    vertices.push({p,g,primary,secondary,ao:bytes[9*n+i]/255*tack});
  }
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2];
    const [x,y,z]=vertices[a].p;
    (z<-.204&&y>.82?neck:body).push(a,b,c);
  }
  return {vertices,neck,body};
});
function hide(b,lod){
  const skin=shapes[b.detail<.65?2:lod?1:0];
  for(const {p,g,primary,secondary,ao} of skin.vertices){
    const i=b.vertex(p,g,cream,p[2]<-1.103?2:1,primary,0,0,ao);
    b.v[i*12+11]=secondary;
  }
  b.i.push(...skin.neck);
  return skin.body;
}
function saddle(b,id,lod){
  const n=lod?14:24;
  // Slightly cupped quilted numnah with piping following the contour of
  // the ribs. English saddle flaps, seat and rolled cantle fit over the pad.
  for(const s of [-1,1]){
    const q=(x,y,z)=>[x*s,y,z];
    const ring=[[0,1.459],[.14,1.438],[.28,1.368],[.359,1.292],[.401,1.204],[.418,1.092],[.413,1.025]];
    const ends=[],front=[],bottom=[];
    const start=b.v.length/12,cols=7;
    for(let i=0;i<ring.length;i++){
      const [x,y]=ring[i],f=i/(ring.length-1);
      const n=[s*sin(f*1.73),cos(f*1.73),0];
      for(let j=0;j<cols;j++){
        const a=j/(cols-1),v=2*a-1;
        const p=q(x+.016-.015*v*v*f+.004*a,y+.022+.044*v*v-.008*a,-.41+.771*a+.063*(1-2*a)*f**7);
        b.vertex(p,n,pad,5,0,0,0,.67+.33*f);
        if(i&&j){const k=start+i*cols+j;b.quad(k-cols-1,k-cols,k,k-1);}
        if(!j)front.push(p);
        if(j===cols-1)ends.push(p);
        if(i===ring.length-1)bottom.push(p);
      }
    }
    const edge=[...front,...bottom.slice(1),...ends.reverse().slice(1)];
    b.tube(edge,.013,'5c0d19',5);
    if(!lod)b.tube(edge.map(p=>add(p,[s*.009,.012,0])),.0036,'df9f78',4);
    b.loft([q(.42,1.12,-.136).concat([.015,.124]),q(.414,1.146,-.157).concat([.031,.197]),
      q(.388,1.272,-.128).concat([.043,.238]),q(.297,1.405,-.048).concat([.053,.237]),
      q(.201,1.45,-.03).concat([.083,.223])],'38211a',n*.68);
    b.tube([q(.355,1.274,-.283),q(.409,1.06,-.285),q(.377,.913,-.268),q(.275,.792,-.244),q(0,.69,-.21)],.043,'321e17',7);
    if(!lod){
      b.tube([q(.25,1.446,.189),q(.316,1.353,.14),q(.398,1.22,.079),q(.432,1.135,-.081)],.005,'865438',4);
      b.ball(q(.33,1.378,.173),[.012,.013,.013],metal,8,4,6);
    }
  }
  b.ball([0,1.479,.002],[.28,.071,.332],'2d1b14',16,6);
  b.tube([[-.268,1.405,.167],[-.209,1.5,.238],[-.102,1.555,.255],[0,1.564,.262],[.102,1.555,.255],[.209,1.5,.238],[.268,1.405,.167]],
    [.032,.042,.049,.048,.049,.042,.032],leather,9);
  b.ball([0,1.518,-.292],[.228,.065,.098],'493126',12,6);
}
const earRoot=s=>[.102*s,1.798,-1.09];
function ears(b,id,lod,rnd){
  const n=lod?8:id===3?22:14;
  for(const s of [-1,1]){
    b.joint=s<0?17:18;
    const colour=id===2?'53281d':'38241d';
    // Flared, rolled rim and a recessed, darker concha. The planes inside
    // the pinna only show as the horse swivels an ear towards its rider.
    function sample(t,a){
      t=clamp(t);
      const [x,y,z,rx,rz]=spline([[.094,1.766,-1.1,.033,.036],[.098,1.809,-1.094,.047,.046],
        [.106,1.855,-1.103,.054,.049],[.116,1.907,-1.119,.052,.045],[.132,1.967,-1.14,.033,.031],
        [.149,2.011,-1.163,.015,.014],[.15,2.029,-1.171,.002,.003]],t);
      const side=sin(a),inset=max(0,-side)**5*sin(t*PI)**1.4;
      const xx=rx*cos(a),zz=rz*side+inset*.046;
      return [s*(x+.93*xx-.37*zz),y+.009*cos(a)*sin(t*PI),z+.37*xx+.93*zz];
    }
    const start=b.v.length/12,rings=lod?6:id===3?15:10;
    for(let i=0;i<=rings;i++){
      const t=i/rings;
      for(let j=0;j<n;j++){
        const a=T*j/n,p=sample(t,a);
        const u=sub(sample(t,a+.03),sample(t,a-.03)),v=sub(sample(t+.02,a),sample(t-.02,a));
        const normal=mul(norm(cross(v,u)),s);
        const inside=sin(a)<-.58&&t>.22&&t<.87;
        const col=inside?'996e55':(sin(a)<.037?'1e1514':t>.86?'271c1a':sin(a)<.34?'654530':colour);
        b.vertex(p,normal,col,14,b.joint,(j/n)*1.3,1-t,.56+.52*smooth((t-.05)*2.1));
        if(i){const k=start+(i-1)*n+j,l=start+(i-1)*n+(j+1)%n;b.quad(k,l,l+n,k+n);}
      }
    }
    if(!lod||id===3){
      for(let j=0;j<(id===3?(lod?14:52):9);j++){
        const a=j%4===0?rnd()*T:(j%2===0?PI:0)+rnd()*.83-.39;
        const t=.14+.74*rnd(),p=sample(t,a),q=sample(t+.106,a);
        const out=norm([s*cos(a),.62,sin(a)]);
        const tip=add(q,mul(out,.009+rnd()*.018));
        b.lock([add(p,mul(out,-.008)),q,tip],.034,[.74,0,.68],out,j%5?'483026':'906d55',5,15,3,.83);
      }
    }
  }
  b.joint=1;
}
const crest=[[0,1.842,-1.107],[0,1.852,-.988],[0,1.832,-.858],
             [0,1.775,-.722],[0,1.688,-.576],[0,1.58,-.431],[0,1.516,-.339]];
function mane(b,id,lod,rnd){
  const player=id===3,low=b.detail<.65;
  const shades=[
    ['e8dcbd','ac916f','f5ebd1','d1ba98','b5966f','eee1c3','916d51'],
    ['282121','362825','191315','1e181a','564136','221a19','392923'],
    ['d79d61','f4daaf','bf8150','ecc895','ab7642','f2d89e','98582c'],
    ['61412e','825737','ac8057','805636','b38b61','674429','895e3e']
  ][id];
  // On the rider's own horse the part, not just the edge, is in view.
  // Start close to the skin and fan out over the left side in irregular
  // locks. Individual wisps curl back together above the withers.
  if(player){
    const layers=low?55:113;
    const dark=rgb('3c261b');
    b.bind=([x,y,z])=>blend(0,.66*smooth((z+.76)*2.73));
    for(let i=0;i<layers;i++){
      const layer=i/layers,t=(i*.618034+.18)%1,start=.046+.913*t;
      const side=i%14===0?1:-1;
      const crestWidth=.08+.093*start,spread=side===1?.71:.95;
      const fall=spread*(.17+.125*rnd()+.078*(1-start));
      const span=.11+.29*rnd(),root=.02+.026*(rnd()-.5);
      const points=[],phase=rnd()*T,curve=rnd()*.028;
      const cool=layer>.7,swept=side===1;
      const tint=rgb(shades[floor(rnd()*7)]);
      for(let j=0;j<=10;j++){
        const f=j/10;
        const [,y,z]=spline(crest,start+span*f);
        const across=smooth(f*1.13);
        const x=root+.018*sin(phase+f*7.7)*f+side*(crestWidth+.073+curve)*across*spread;
        const roll=(.046+.027*layer)*sin(PI*f*1.37);
        const long=fall*f*f*f;
        points.push([x,y-.025+roll+.011*sin(phase+f*10)-long,z+span*f*.32+.025*f+.016*sin(f*PI)]);
      }
      const w=(.047+.056*rnd())*(cool?.57:1)*(swept?.43:1);
      const normal=v=>norm([side*smooth(v*1.54),1-smooth(v*1.37),.46]);
      const tangent=v=>norm([.82*(1-v),-(.21+v*.45),-side*(.42+.5*v)]);
      const hue=v=>tint.map((c,k)=>lerp(dark[k],c,.31+.64*smooth(v*2.7)));
      b.lock(points,v=>w*(.44+.56*sin(v*PI)),tangent,normal,hue,
        swept?3:layer<.26?0:layer<.53?1:layer<.76?2:3,10,11,.48);
    }
    // Long, fine hairs follow the poll. Their lateral offsets and root
    // heights vary independently to avoid one broad specular stripe.
    for(let j=0,n=low?38:81;j<n;j++){
      const u=j/n,start=.016+.58*rnd(),reach=.272+.61*rnd(),pts=[];
      const root=.026+(rnd()-.5)*.117,drift=(rnd()-.834)*.275;
      const phase=rnd()*T,amp=.012+.015*rnd(),height=.044+.055*u;
      const shade=rgb(shades[floor(rnd()*7)]);
      for(let i=0;i<=12;i++){
        const f=i/12;
        const [,y,z]=spline(crest,start+reach*f);
        const width=root+drift*f+amp*sin(phase+f*6.37);
        const h=height*smooth(5.2*f)-.029+.011*sin(8.7*f+phase);
        const drape=.106*smooth((abs(width)-.057)*9.1);
        pts.push([width,y+h-drape-.075*f**3,z+.045*f+.087*max(0,start+reach*f-1)]);
      }
      const kind=u<.29?1:u<.6?2:3;
      b.lock(pts,v=>(.39+.61*sin(v*PI))*(.069-.049*u),[.96,.14,.15],
        v=>norm([drift*3,.891-v*.4,.47]),shade,kind,10,12,.51);
    }
    b.bind=null;
  }else{
    const count=lod?(low?15:27):76;
    // A single off-centre part. Locks first run *along* the crest, then
    // separate and roll over it. The underside is denser than the wisps.
    for(let i=0;i<count;i++){
      const layer=i/count;
      const t=(i*.618034)%1,down=clamp(.05+.92*t);
      const s=i%(id===0?4:9)===1?1:-1;
      const x=(rnd()-.55)*.043+.031;
      const curl=(.71+.51*rnd())*(s===1?.58:1)*1.27;
      const raised=.016+rnd()*.029+(layer>.72?.026:0);
      const flow=.058+.247*rnd();
      const spread=.075+.105*down+.019*rnd();
      const breeze=(rnd()-.53)*.06;
      const points=[];
      for(let k=0;k<=8;k++){
        const f=k/8;
        const [,y,z]=spline(crest,down+f*flow*.88);
        const drift=sin(f*PI)*breeze;
        const w=f*f;
        const u=x*(1-f)+s*((spread+.076)*smooth(f*1.1)+drift+.024*f);
        points.push([u,y+raised*sin(PI*f*1.61)-.034*Math.exp(-f*13)-curl*.341*w*w,z+f*flow*.48+.035*sin(f*PI)]);
      }
      const side=v=>norm([.73-.71*v,-(.18+t*.38),-s*(.24+.81*v)]);
      const normal=v=>norm([s*smooth(v*1.85),1-smooth(v*1.39),.37]);
      const length=(.04+rnd()*.052)*1.47;
      const colour=shades[floor(rnd()*shades.length)];
      b.lock(points,v=>length*(.55+.45*sin(v*PI)),side,normal,colour,
        layer<.21?0:layer<.52?1:layer<.8?2:3,10,8,.37);
    }
    // Soft streamers from the poll lie above the part and catch the light.
    const lengthwise=lod?5:21;
    for(let i=0;i<lengthwise;i++){
      const x=(rnd()-.5)*.117,drift=(rnd()-.72)*.259,layer=i/lengthwise;
      const start=rnd()*.39,reach=.38+rnd()*.49;
      const pts=[],wave=rnd()*T;
      for(let k=0;k<=8;k++){
        const t=k/8;
        const [,y,z]=spline(crest,start+t*reach);
        const width=x+drift*t+.023*sin(wave+t*6);
        const height=.071+.037*layer-.055*smooth((abs(width)-.056)*12);
        pts.push([width,y-.028+height*smooth(t*6)+.012*sin(t*9+wave)-.125*t**4,z+.042*t]);
      }
      b.lock(pts,v=>(.55+.45*sin(v*PI))*(.063-.027*layer),[.983,.06,.17],v=>norm([drift*4,1-v*.4,.47]),
        shades[floor(rnd()*shades.length)],i%4===0?1:layer<.55?2:3,10,7,.44);
    }
  }
  // Pale locks spill over the other side of the nearest cob's neck.
  // Vary the ends separately so they don't all fall to the same line.
  if(id===0&&!low){
    const n=lod?12:29;
    for(let i=0;i<n;i++){
      const start=.078+.69*((i*.618034+.07)%1),wave=rnd()*T;
      const fall=.207+.197*rnd(),spread=.166+.105*start+.026*rnd();
      const drift=.044+.082*rnd(),p=[];
      for(let j=0;j<=10;j++){
        const f=j*.1,[,y,z]=spline(crest,start+.071*f);
        const x=.011+spread*smooth(1.63*f)+.017*sin(8.7*f+wave)*f;
        const h=.085*sin(PI*f*1.27)-.035-f*f*fall;
        p.push([x,y+h+.009*sin(7.*f+wave),z+drift*f+.02*f*sin(9*f+wave)]);
      }
      const size=.064+.045*rnd();
      b.lock(p,t=>size*(.6+.4*sin(PI*t)),v=>norm([.27*(1-v),.12,.96]),
        v=>norm([.4+v,.7-v*.75,.24]),shades[i%7],i<n*.32?1:i<n*.72?2:3,10,10,.48);
    }
  }
  // Forelock over the browband, and shorter curls behind the ears.
  const fore=low?7:lod?11:player?31:35;
  for(let j=0;j<fore;j++){
    const dir=j%3===0?1:-1;
    const x=(rnd()-.5)*.138,y=1.85+.033*rnd();
    const tip=x+.084*(rnd()-.45);
    const p=dir<0?[[x,1.816,-1.064],[x-.01,y,-1.123],[x+.018,y-.01,-1.197],
      [x+.032,1.818,-1.286],[tip+.024,1.7,-1.377],[tip,1.49+rnd()*.15,-1.453]]:
      [[x,1.814,-1.105],[x-.013,y+.037,-1.085],[x+.014,y+.026,-1.02],[tip+.02,1.864+.04*rnd(),-.956+.045*rnd()],[tip+.048,1.858,-.864]];
    b.lock(p,.031+rnd()*.047, norm([1,1.24*(rnd()-.48),1.18*(rnd()-.45)]),t=>norm([.27,1-t,dir*(.21+t)]),shades[(j+3)%7],j<fore*.32?1:j%2?2:3,10,player?12:7,.55);
  }
  if(player||!lod){
    for(let i=0;i<(low?7:player?30:14);i++){
      const sign=i%4<1?1:-1,x=(rnd()-.5)*.12,twist=(rnd()-.67)*.085;
      const y=1.858+rnd()*.048;
      const points=[[x,1.827,-1.156],[x+twist*.31,y,-1.119],[x+twist*.55,y+.01,-1.051],
        [x+twist*.41,y-.01,-.96],[x+twist*.29,1.891,-.858],[x*.65+sign*.083,1.826,-.728],[x+sign*.136,1.68,-.6]];
      b.lock(points,.023+rnd()*.045,norm([.94,.37*(rnd()-.55),.45*sign]),[-.18,.85,.48],
        shades[i%7],i%4?3:2,10,12,.62);
    }
  }
  if(player&&!low){
    // Isolated flyaways break up the skyline between the ears.
    for(let i=0;i<40;i++){
      const sign=i%4?1:-1,x=(rnd()-.55)*.144;
      const start=rnd()*.62,span=.18+rnd()*.6,drift=.22*(rnd()-.74);
      const points=[],a=rnd()*T;
      for(let j=0;j<=7;j++){
        const f=j/7;
        const [,y,z]=spline(crest,start+span*f);
        const h=.066+.035*sin(PI*f)+.014*cos(6*f+a);
        points.push([x+.025*sin(6*f+a)+drift*f,y+h-.14*(1-smooth(f*4))-.075*f**3,z+.055*f]);
      }
      b.lock(points,.006+rnd()*.016,[.91,.37*sign,.14],[-.32,.68,.59],shades[i%7],3,10,9,.63);
    }
  }
}
function head(b,id,lod){
  const rnd=seed(619+id);
  b.joint=1;
  const darkCoat=coats[id];
  ears(b,id,lod,rnd);
  for(const s of [-1,1]){
    const q=(x,y,z)=>[x*s,y,z];
    if(id!==3){
      b.ball(q(.082,1.231,-1.546),[.047,.062,.066],'49383a',11,7,16);
      b.ball(q(.107,1.233,-1.575),[.023,.033,.03],'130f11',10,7);
      b.tube([q(.106,1.172,-1.448),q(.111,1.178,-1.516),q(.085,1.172,-1.574),q(0,1.16,-1.616)],.005,'160f13',4);
      // Eyelids, limbus and reflected sky.
      b.ball(q(.139,1.642,-1.292),[.038,.039,.049],darkCoat,11,7,2);
      b.ball(q(.163,1.64,-1.306),[.021,.021,.033],'140e0c',12,7,17);
      b.tube([q(.172,1.643,-1.274),q(.176,1.66,-1.294),q(.169,1.663,-1.319),q(.152,1.641,-1.339)],.007,'211816',5);
      if(!lod)b.ball(q(.182,1.649,-1.311),[.0035,.003,.006],'c0daed',6,4,6);
    }
    // Crownpiece, cheekpiece, throatlatch, brow and nose bands.
    b.tube([q(.136,1.792,-1.09),q(.169,1.683,-1.16),q(.174,1.558,-1.242),q(.123,1.411,-1.337),q(.115,1.284,-1.422)],.012,leather,6);
    b.tube([q(.139,1.75,-1.069),q(.179,1.578,-1.123),q(.146,1.45,-1.153),q(0,1.406,-1.164)],.009,'3b241b',6);
    b.tube([q(.151,1.754,-1.113),q(.127,1.816,-1.058),q(.078,1.856,-1.049),q(0,1.864,-1.051)],.015,'271914',7);
    b.tube([q(.154,1.766,-1.111),q(.143,1.757,-1.208),q(.102,1.752,-1.267),q(0,1.743,-1.319)],.014,leather,6);
    b.tube([q(.098,1.317,-1.35),q(.115,1.337,-1.431),q(.085,1.357,-1.492),q(0,1.39,-1.539)],.015,leather,7);
    const ring=[];
    for(let i=0;i<=12;i++)ring.push(q(.12,1.286+.041*sin(i*T/12),-1.414+.041*cos(i*T/12)));
    b.tube(ring,.0056,metal,4,6);
    b.ball(q(.171,1.686,-1.154),[.01,.018,.017],'c39c68',8,5,6);
    if(!lod){
      for(const [x,y,z] of [[.171,1.603,-1.215],[.126,1.362,-1.39],[.145,1.778,-1.103]]){
        b.tube([q(x,y-.018,z),q(x+.008,y-.018,z+.017),q(x+.008,y+.019,z+.024),q(x,y+.019,z-.005),q(x,y-.018,z)],.0035,metal,4,6);
      }
      b.tube([q(.13,1.804,-1.05),q(.079,1.86,-1.034),q(0,1.866,-1.035)],.0024,'b79069',4);
    }
    // A soft rein bends between the bit and the rider's low gloved hand.
    b.bind=([x,y,z])=>blend(4,smooth((z+1.4)/1.01));
    const rein=[q(.122,1.293,-1.409),q(.175,1.316,-1.237),q(.231,1.369,-1.045),
      q(.275,1.453,-.84),q(.273,1.562,-.637),q(.226,1.689,-.37)];
    b.tube(lod?rein:Array.from({length:16},(_,i)=>spline(rein,i/15)),.009,'291a13',6);
    b.bind=null;
  }
  mane(b,id,lod,rnd);
}
// The lowest look angle exposes both grips, cuffs and knees. Bind the
// grips to exactly the same transform as the hand end of each rein.
function ownHands(b,lod){
  b.joint=4;
  const wool='243747',glove='202329';
  // At full downward tilt the jacket is visible between the elbows.
  b.form([[0,1.595,.028,.161,.117],[0,1.665,.032,.205,.157],
    [0,1.78,.036,.189,.149],[0,1.934,.044,.222,.137],
    [0,2.035,.051,.251,.132],[0,2.093,.055,.228,.112],
    [0,2.113,.059,.139,.098],[0,2.133,.06,.053,.047],
    [0,2.137,.061,.001,.001]],wool,18,'y',4);
  for(const s of [-1,1]){
    const q=(x,y,z)=>[x*s,y,z];
    b.tube([q(.136,2.073,.056),q(.207,2.048,.053),q(.247,2.012,.052),q(.278,1.886,.059),
      q(.294,1.821,.029),q(.292,1.782,-.036),q(.258,1.751,-.141),
      q(.247,1.745,-.19),q(.243,1.742,-.213),q(.241,1.738,-.226),q(.238,1.735,-.233)],
      [.077,.092,.09,.092,.094,.09,.079,.084,.085,.078,.062],wool,16,4);
    b.tube([q(.243,1.737,-.207),q(.232,1.734,-.262),q(.219,1.725,-.299)],
      [.066,.066,.059],'191e27',16,4);
    b.ball(q(.216,1.72,-.323),[.053,.066,.079],glove,12,8);
    b.tube([q(.238,1.742,-.288),q(.216,1.753,-.324),q(.211,1.754,-.371),
      q(.202,1.733,-.392),q(.192,1.713,-.38)], [.034,.031,.023,.021,.014],'30333c',9);
    b.tube([q(.23,1.685,-.371),q(.212,1.718,-.384),q(.195,1.754,-.35),
      q(.182,1.74,-.314),q(.176,1.69,-.271),q(.175,1.58,-.217),q(.027,1.553,-.187)],.009,leather,7);
    if(!lod){
      for(let j=0;j<4;j++){
        const y=1.752-.026*j,t=.007*abs(j-1.6);
        b.tube([q(.255-t,y,-.317),q(.252-t,y-.003,-.355),q(.233-t,y-.004,-.384),
          q(.211-t,y-.01,-.387),q(.195-t,y-.016,-.366)],.0155,glove,6);
      }
      b.tube([q(.26,1.733,-.29),q(.26,1.75,-.319),q(.249,1.764,-.348)],.0024,'545057',4);
      b.tube([q(.236,1.735,-.243),q(.233,1.734,-.256)],.069,'474952',16);
    }
  }
}
function tail(b,id,lod){
  const rnd=seed(928+id),low=b.detail<.65;
  const dark=id===1;
  const shades=dark?['211b1a','342420','231b1c','43352d','292023','171518']:
    id===2?['ebcb91','b8834d','e5ccb1','e9c997','82532e','d19557']:
    ['dec9a3','b09262','9b7e55','efd9ab','eadcc2','ba995e'];
  // A flexible dock, a heavily shaded inner mass and successive, looser
  // layers. Roots turn from the croup before the hair falls under gravity.
  b.joint=2;
  b.bind=([x,y])=>blend(20,smooth((1.22-y)/.89));
  b.loft([[.023,.298,1.087,.005,.009],[.025,.42,1.093,.048,.05],[.008,.62,1.098,.089,.092],
    [0,.879,1.106,.094,.093],[0,1.125,1.078,.101,.091],[0,1.295,1.008,.105,.094],
    [0,1.388,.938,.102,.074],[0,1.431,.856,.076,.044],[0,1.421,.81,.04,.026]],dark?'251a19':'867050',lod?9:16,'y',13);
  const count=low?(lod?12:19):lod?23:61;
  for(let i=0;i<count;i++){
    const layer=i/count,a=i*2.39996;
    const wide=.092+layer*.072+rnd()*.016;
    const X=cos(a),Z=sin(a),x=X*wide,z=Z*wide;
    const bend=.019+rnd()*.043,drift=.077*(rnd()-.5);
    const v=-.126+rnd()*.199+(i%7===1?rnd()*.42:0);
    const pts=[[x*.36,1.391,.791],[x*.53,1.434+.03*Z+.05*rnd(),.878+z*.26],
      [x*.74,1.374+.04*Z+.026*rnd(),.959+z*.58],[x*.98,1.237,1.039+z*.84],
      [x,1.02,1.082+z*.92],[x*.96+.013,.781,1.117+z*.99],
      [x*1.03+.032,.552,1.123+z*1.12],[x*.94+bend,.34+v*.45,1.098+z],
      [x+bend+drift,v,1.063+z+bend]];
    const s=[-Z,0,X];
    const n=t=>norm([X,.79*(1-smooth(t*3)),Z+.09]);
    const wave=rnd()*T;
    for(let j=2;j<pts.length;j++){
      pts[j][0]+=layer*.022*sin(j*1.57+wave);
      pts[j][2]+=layer*.023*cos(j*1.49+wave);
    }
    const cell=layer<.29?0:layer<.57?1:layer<.82?2:3;
    const hue=rgb(shades[floor(rnd()*shades.length)]);
    const ends=rgb(dark?'151317':(X<-.37||i%5===0)?'985f2a':id===2?'86512a':'261d1b');
    const tint=t=>hue.map((v,k)=>lerp(v,ends[k],smooth((t-(X>.0?.173:.36))*1.78)*(.88+.1*Z)));
    b.lock(pts,t=>(.126+layer*.059)*(.64+.46*sin(t*PI)),s,n,tint,cell,11,low?11:lod?7:13,.55);
  }
  if(!lod){
    // Broken pale dock hairs crossing the dark central tail, not a straight seam.
    for(let j=0;j<27;j++){
      const x=.198*(rnd()-.5),a=rnd()*.88+.31,del=.093*(rnd()-.62);
      const n=norm([x*6,.33,1]);
      const p=[[x*.28,1.423,.69],[x*.69,1.477+rnd()*.073,.779],[x,1.437+rnd()*.078,.896],
        [x*1.52,1.387,.995+a*.051],[x*1.63+del,1.26,1.096+a*.076],[x*1.36+del,1.106,1.152+a*.071],
        [x*1.27+del,.714+.24*rnd(),1.183+a*.075]];
      b.lock(p,.042+rnd()*.085,norm([1,rnd()-.5,-x*6]),n,shades[j%6],j%4===0?1:j%2?2:3,11,10,.73);
    }
  }
  b.bind=null;
}
function limbs(b,id,lod){
  const n=lod?8:13,rnd=seed(790+id);
  legs.forEach(({A,B,C,side,rear},i)=>{
    const x=A[0],k=5+i*3;
    b.joint=k+1;
    const z=C[2];
    const pale=id===0?(rear||side<0):id===1?(rear&&side===1||!rear):side===-1||rear;
    const base=rgb(pale?'d8c49e':id===2?'8d5237':'37231b');
    const tip=rgb(pale?'995f2d':'51331e');
    // Long silky heel hair covers the pastern and spills over the hoof.
    // The lower fringe follows both the cannon and the rolling hoof.
    b.bind=([x,y])=>blend(k+2,smooth((.27-y)/.21)*.82);
    b.loft([[x,.089,z+.038,.087,.104],[x,.134,z+.034,.106,.133],
      [x,.202,z+.029,.096,.102],[x,.264,lerp(z,B[2],.32),.072,.081],[x,.34,lerp(z,B[2],.57),.048,.053]],base,n,'y',13);
    const tufts=b.detail<.64?(lod?5:9):lod?10:21;
    for(let j=0;j<tufts;j++){
      const a=j*2.4,dx=cos(a),dz=sin(a);
      const h=.368+.124*rnd(),v=-.072+.102*rnd();
      const sway=dz*.043,spread=.109+rnd()*.052;
      const p=[[x+.034*dx,h,lerp(z,B[2],.77)+.035*dz],[x+.071*dx,.301,lerp(z,B[2],.47)+.081*dz],
        [x+.096*dx,.202,z+.034+.113*dz],[x+spread*dx,.126,z+.04+.135*dz],
        [x+spread*1.17*dx+.023*sin(j),v,z+.027+.146*dz+sway]];
      const tint=.69+.52*rnd();
      const hue=t=>base.map((v,k)=>lerp(v,tip[k],smooth((t-.22)*1.46))*tint);
      b.lock(p,t=>.099+t*.109,[-dz,0,dx],[dx,.26,dz],hue,j>tufts*.59?2:4,12,7,.84);
    }
    if(!lod)for(let j=0;j<10;j++){
      const a=j*2.39,c=cos(a),s=sin(a);
      const p=[[x+.043*c,.426,lerp(z,B[2],.86)+.05*s],
        [x+.072*c,.347,lerp(z,B[2],.62)+.088*s],
        [x+.093*c,.246,lerp(z,B[2],.33)+.114*s],
        [x+.131*c,.131,z+.042+.165*s],[x+.164*c,.019+.076*rnd(),z+.033+.184*s]];
      b.lock(p,.095,[-s,0,c],[c,.15,s],t=>base.map((v,k)=>lerp(v,tip[k],t)),3,12,5,.85);
    }
    b.joint=k+2;
    b.bind=null;
    b.loft([[x,.001,z-.027,.071,.1],[x,.009,z-.029,.096,.122],
      [x,.038,z-.028,.098,.123],[x,.098,z-.007,.076,.09],[x,.15,z+.015,.061,.072]],'43302a',n,'y',18);
    b.ball([x,.011,z-.033],[.094,.012,.118],'342924',n,4,18);
  });
}
function rider(b,id,lod){
  const jacket=['151e2b','ac7943','702737','243c4f'][id];
  const hood=['c62f27','a57039','67252b','1d3946'][id],helmet=id===0?'4e303a':'1c212b';
  const skin='b97a5d';
  const n=b.detail<.65?10:lod?15:16;
  b.joint=3;
  // Seat and fitted legs, zipped boot, sole, heel, iron and leathers.
  b.ball([0,1.594,-.022],[.255,.158,.205],trouser,n,7,4);
  for(const s of [-1,1]){
    const q=(x,y,z)=>[x*s,y,z];
    b.tube([q(.129,1.602,.005),q(.232,1.527,-.102),q(.331,1.363,-.247),q(.367,1.254,-.342)],
      [.13,.123,.104,.083],trouser,n,4);
    b.ball(q(.368,1.264,-.34),[.082,.085,.092],trouser,9,6);
    b.tube([q(.37,1.255,-.342),q(.411,1.164,-.28),q(.447,1.048,-.218),q(.453,.912,-.183)],
      [.079,.082,.084,.057],boot,n);
    b.tube([q(.406,1.177,-.275),q(.42,1.142,-.255)],.086,'48372b',n);
    b.ball(q(.459,.88,-.243),[.075,.07,.155],boot,11,6);
    b.box(q(.455,.825,-.239),[.131,.039,.266],'1a1618');
    b.box(q(.455,.796,-.145),[.124,.043,.071],'252225');
    b.tube([q(.286,1.431,-.072),q(.357,1.186,-.197),q(.413,1.018,-.29)],.016,'533225',5);
    b.tube([q(.414,1.018,-.29),q(.385,.966,-.293),q(.382,.802,-.293),
      q(.534,.802,-.293),q(.538,.968,-.293),q(.456,1.018,-.29),q(.414,1.018,-.29)],.011,metal,5);
  }
  // Only the shadow needs the viewer's head and helmet.
  if(id===3){
    b.viewerEnd=b.i.length;
    if(!lod)return;
  }
  const jacketStart=b.v.length;
  b.joint=4;
  b.shade=([x,y,z])=>.81+.19*smooth((y-1.58)*8)-.25*smooth((y-1.88)*6)*smooth((z-.012)*12);
  b.form([[0,1.569,-.009,.187,.134],[0,1.585,-.01,.209,.145],[0,1.611,-.023,.233,.164],
    [0,1.685,-.023,.222,.16],[0,1.76,-.028,.208,.148],[0,1.849,-.033,.209,.167],
    [0,1.946,-.048,.233,.184],[0,2.067,-.061,.239,.157],[0,2.114,-.065,.194,.137],
    [0,2.153,-.066,.141,.129],[0,2.17,-.07,.098,.104]],jacket,n,'y',4);
  if(id===0){
    const white='ede8dc';
    b.loft([[0,1.929,-.049,.239,.19],[0,1.977,-.053,.247,.184]],white,n);
    b.loft([[0,1.983,-.056,.243,.177],[0,2.047,-.059,.244,.173]],'303844',n);
  }
  b.shade=null;
  if(!lod){
    for(const s of [-1,1]){
      const q=(x,y,z)=>[x*s,y,z];
      b.tube([q(.15,1.594,.112),q(.169,1.653,.094),q(.148,1.765,.082),q(.148,1.842,.09),q(.183,1.938,.088)],.004,'0c1421',4);
      b.tube([q(.128,1.609,-.144),q(.14,1.69,-.149),q(.142,1.75,-.147)],.005,'111823',5);
    }
    b.tube([[0,1.578,-.165],[0,1.678,-.184],[0,1.846,-.202],[0,1.95,-.238],[0,2.088,-.217]],.006,'14181a',5);
  }
  // Arms follow the reins, with padded sleeves and gloves.
  if(id!==3)for(const s of [-1,1]){
    const q=(x,y,z)=>[x*s,y,z];
    b.ball(q(.204,2.017,-.057),[.089,.115,.104],jacket,10,6,4);
    b.tube([q(.214,2.049,-.062),q(.242,1.974,-.043),q(.267,1.88,-.023),
        q(.28,1.79,-.025),q(.276,1.757,-.069),q(.254,1.735,-.163),q(.227,1.731,-.281)],
      [.085,.092,.09,.081,.087,.082,.062],jacket,10,4);
    if(id===0)b.tube([q(.247,1.98,-.052),q(.259,1.928,-.04)],.094,'f1edde',10);
    b.ball(q(.214,1.72,-.323),[.056,.071,.089],'191c23',9,6);
    b.ball(q(.192,1.755,-.355),[.038,.042,.044],'23232a',8,5);
    b.tube([q(.229,1.731,-.265),q(.225,1.728,-.285)],.067,'171e26',9);
  }
  // Folded hood with a raised cord seam.
  b.loft([[0,1.943,.121,.043,.027],[0,1.964,.121,.116,.053],[0,2.013,.115,.175,.094],
    [0,2.092,.078,.199,.116],[0,2.142,.042,.177,.105],[0,2.15,.016,.149,.081]],hood,16,'y',4);
  b.tube([[-.17,2.113,.09],[-.113,2.058,.175],[-.024,2.03,.208],[.063,2.043,.201],[.152,2.077,.152],[.175,2.12,.084]],
    .011,id===0?'92211e':hood,6,4);
  b.loft([[0,2.084,-.051,.175,.157],[0,2.14,-.055,.186,.17],[0,2.176,-.067,.151,.144]],id===0?'c9ced2':jacket,14);
  b.joint=19;
  b.ball([0,2.242,-.084],[.104,.157,.117],skin,12,8);
  b.ball([0,2.276,-.027],[.12,.122,.113],'3b251f',12,7,3);
  b.ball([0,2.24,-.195],[.018,.034,.027],skin,9,6);
  for(const s of [-1,1]){
    b.tube([[s*.121,2.292,-.087],[s*.109,2.188,-.101],[s*.068,2.143,-.138],[0,2.134,-.153]],.012,'272127',5);
  }
  // Wraparound winter glasses and a scarf below the helmet.
  for(const s of [-1,1]){
    b.ball([s*.048,2.256,-.183],[.055,.029,.022],'182332',11,6,17);
    b.tube([[s*.075,2.268,-.187],[s*.108,2.268,-.143],[s*.111,2.265,-.067]],.007,'221e20',4);
  }
  b.loft([[0,2.118,-.086,.164,.158],[0,2.158,-.101,.154,.146],
    [0,2.194,-.109,.147,.124],[0,2.215,-.097,.118,.121],[0,2.207,-.093,.079,.087]],
    id===0?'aeb4b6':'372b2c',n,'y',4);
  b.form([[0,2.263,-.069,.128,.146],[0,2.283,-.072,.142,.159],[0,2.344,-.076,.143,.157],
    [0,2.42,-.082,.121,.137],[0,2.468,-.085,.077,.081],[0,2.485,-.083,.004,.004]],helmet,n,'y',19);
  b.loft([[0,2.26,-.072,.133,.146],[0,2.282,-.072,.145,.16]],'141820',n);
  b.ball([0,2.287,-.216],[.132,.014,.078],'191a20',11,5,19);
  b.ball([0,2.48,-.079],[.024,.012,.024],'2a2529',9,4);
  if(!lod){
    for(const s of [-1,1]){
      b.tube([[s*.058,2.296,.071],[s*.06,2.351,.067],[s*.056,2.414,.043],[s*.043,2.453,.005],[s*.038,2.469,-.051]],.0048,'201c23',5);
      b.ball([s*.128,2.305,-.026],[.014,.016,.034],'1b171b',7,4);
    }
  }
  if(id===0){
    b.bind=([x,y])=>blend(4,1-smooth((y-1.967)*3.3));
    const braid=[[0,2.25,.04],[0,2.204,.082],[0,2.165,.134],[.006,2.106,.198],[.02,2.031,.212],[.022,1.951,.177],[.023,1.866,.154]];
    if(lod)b.tube(braid,[.041,.043,.035,.038,.03,.026,.021],'73462a',7,3);
    else for(let j=0;j<3;j++){
      const p=[],w=[];
      for(let k=0;k<=38;k++){
        const f=k/38,a=4.1*T*f+j*T/3,[x,y,z]=spline(braid,f),s=1-.48*f;
        p.push([x+.027*s*sin(a),y,z+.015*s*sin(2*a)]);
        w.push(.019*s);
      }
      b.tube(p,w,['915738','6d4526','543121'][j],5,3);
    }
    b.tube([[.023,1.88,.153],[.023,1.857,.154]],.026,'171a20',6);
    b.lock([[.023,1.878,.155],[.028,1.821,.174],[.046,1.772,.161]],.073,X,Z,'955b36',4,10,5);
    b.bind=null;
  }
  // Extend the torso above the waist while leaving the hands on the reins.
  for(let i=jacketStart;i<b.v.length;i+=12){
    const y=b.v[i+1],x=b.v[i],z=b.v[i+2];
    b.v[i+1]+=.092*smooth((y-1.715)*2.32);
    if(b.v[i+9]===4&&y<1.918&&y>1.615&&z>-.157&&abs(x)<.235){
      const wrinkle=.006*sin(91*y+3*sin(13*x)+z*3)+.004*sin(123*y+3*x);
      b.v[i]+=x*wrinkle*3.3;
      b.v[i+2]+=z*wrinkle*4.2;
    }
  }
}

// Rigid transforms in column-major order, with a pivot for each joint.
const I=()=>[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
function map(m,p,w=1){
  return [m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12]*w,
    m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13]*w,
    m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]*w];
}
function combine(a,b){
  const m=I();
  for(let i=0;i<16;i+=4){
    const v=map(a,[b[i],b[i+1],b[i+2]],i===12?1:0);
    m[i]=v[0];m[i+1]=v[1];m[i+2]=v[2];
  }
  return m;
}
function pivot(m,origin,to=origin){
  const d=sub(to,map(m,origin,0));
  m[12]=d[0];m[13]=d[1];m[14]=d[2];return m;
}
function rotation(pitch,yaw=0,roll=0){
  const a=cos(pitch),b=sin(pitch),c=cos(yaw),d=sin(yaw),e=cos(roll),f=sin(roll);
  return [c*e-d*b*f,a*f,d*e+c*b*f,0,-c*f-d*b*e,a*e,-d*f+c*b*e,0,-d*a,-b,c*a,0,0,0,0,1];
}
function bone(a,b,A,B){
  const [x,y,z]=sub(b,a),[u,v,w]=sub(B,A);
  const ang=atan2(w,v)-atan2(z,y);
  const m=rotation(ang);
  const correction=sub([u,v,w],map(m,[x,y,z],0)),den=x*x+y*y+z*z;
  for(let i=0;i<3;i++){m[i]+=x*correction[i]/den;m[i+4]+=y*correction[i]/den;m[i+8]+=z*correction[i]/den;}
  return pivot(m,a,A);
}
const animals=[];
for(let id=0;id<4;id++){
  function skin(simple,middle=false){
    const distant=id===1||id===2,lod=distant||simple||middle;
    const m=new Skin(simple?(distant?.39:.53):(distant||middle?.73:1));
    const body=hide(m,lod);
    head(m,id,lod);
    const headCount=m.i.length,headLocks=m.fringe.length,headCore=m.core.length;
    if(id===3)ownHands(m,lod);
    m.joint=0;
    m.i.push(...body);
    saddle(m,id,lod);
    limbs(m,id,lod);
    tail(m,id,lod);
    const horseCount=m.i.length;
    rider(m,id,lod);
    const mesh=m.mesh(gl);
    mesh.head=headCount;mesh.headLocks=headLocks;mesh.headCore=headCore;
    mesh.horse=m.viewerEnd||horseCount;
    return mesh;
  }
  const simple=skin(true),full=skin(false);
  animals.push({id,full,simple,walking:id===0?skin(false,true):null,matrix:new Float32Array(28*16)});
}
const offsets=[5.05,9.4,14.4,0];
const deviations=[-.57,.027,.275,.045];
const stance=.615,phaseStep=.218;
const laneOf=(id,d)=>deviations[id]+(id===3?0:.095*sin(d*.19+id));
const hoofZ=(z,toe)=>z-.109*sin(toe)-.029*cos(toe);
const lastStep=(id,d)=>floor(4*(d/stride[id]+id*phaseStep));
function beat(distance){
  let latest=0;
  for(let id=0;id<4;id++){
    const k=lastStep(id,distance+offsets[id]);
    latest=max(latest,(k*.25-id*phaseStep)*stride[id]-offsets[id]);
  }
  return latest;
}
// Reconstruct landed steps by chainage so scrubbing, accelerated playback
// and the return all give the same footprints. No history buffer or clock.
function imprints(distance,locate,visit){
  for(const id of [2,1,0,3]){
    const last=lastStep(id,distance+offsets[id]);
    const first=max(0,lastStep(id,distance-4.1));
    for(let k=first;k<=last;k++){
      const d=(.25*k-id*phaseStep)*stride[id];
      if(d<0||d<distance-4.1||d>distance+10.1)continue;
      const {side,foot}=legs[k%4],f=locate(d);
      const grade=Math.asin(clamp(f.grade,-.52,.52));
      const x=laneOf(id,d)+side*.205,z=hoofZ(foot-stride[id]*stance*.5,grade);
      const centre=add(add(f.p,mul(f.side,x)),mul(f.flat,-z));
      visit(centre,f.flat,side,id,k);
    }
  }
}
function pose(distance,locate,trail,gait=1){
  for(const a of animals){
    const {id,matrix}=a;
    const frame=locate(offsets[id]);
    const d=distance+offsets[id],cycle=d/stride[id]+id*phaseStep;
    const t=cycle*T,player=id===3;
    const lane=laneOf(id,d);
    const pos=add(frame.p,mul(frame.side,lane));
    a.centre=pos;a.frame=frame;a.phase=t;
    const grade=Math.asin(clamp(frame.grade,-.52,.52));
    const root=pivot(rotation(0,frame.yaw),[0,0,0],pos);
    const set=(i,local)=>matrix.set(combine(root,local),i*16);
    const torso=pivot(rotation(grade*.86+.013*cos(2*t+.45),.013*sin(t+.7),.018*sin(t+.3)),
      [0,1.08,0],[.025*sin(t),1.08+.019*sin(2*t+.48)+.004*sin(4*t),0]);
    set(0,torso);
    // The poll dips twice per stride as weight transfers to alternate
    // forefeet. Each ear can flick back separately from the head nod.
    const nod=gait*(.055*sin(2*t+.84)+.008*cos(4*t-.15));
    const neck=pivot(rotation((player?-.268:-.007)+nod,(player?.026:0)+.036*sin(t-.76),-.017*sin(t)),[0,1.372,-.586]);
    const pollFrame=combine(torso,neck);
    set(1,pollFrame);
    for(const s of [-1,1]){
      const listen=smooth((sin(.91*d+s*2.35+id)-.67)*3.1);
      const ear=pivot(rotation(.038*sin(t+s)-listen*.24,s*(listen*1.72+.122*cos(.67*d+s)),s*(-.063+.081*sin(.57*d+s*1.2)-listen*.23)),earRoot(s));
      set(s===-1?17:18,combine(pollFrame,ear));
    }
    const swish=.065*sin(t-.92)+.159*sin(d*.21)*sin(d*.47)**6;
    const dock=combine(torso,pivot(rotation(-.014-.028*sin(2*t-.7),0,swish),[0,1.408,.82]));
    set(2,dock);
    set(20,combine(dock,pivot(rotation(.073*cos(2*t-1.58),.135*sin(t-1.71),.184*sin(t-1.67)+.37*sin(d*.71)*sin(d*.47)**8),[0,1.05,1.04])));
    const seat=combine(torso,pivot(rotation(grade*-.52+.011*cos(2*t),-.011*sin(t),-.024*sin(t)),[0,1.505,-.05]));
    set(3,seat);
    const glance=.88*smooth((sin(d*.238+id)-.8)*5)*sin(.105*d+id*3);
    const chest=combine(seat,pivot(rotation(-.26*grade+.018*sin(2*t-.66)-.036,.039*cos(t)+.14*glance,-.03*sin(t-.31)),[0,1.61,-.028]));
    set(4,chest);
    set(19,combine(chest,pivot(rotation(.023*cos(t*2+.57)-.075*abs(glance),glance+.05*sin(.768*d),.026*sin(t+.35)),[0,2.256,-.062])));
    a.contacts=[];
    legs.forEach(({A,B,C,side,rear,phase,foot},i)=>{
      const k=5+i*3;
      const u=(cycle-phase+3)%1;
      const swing=clamp((u-stance)/(1-stance));
      const lift=gait*sin(PI*swing);
      // During stance the hoof moves backwards relative to the body by
      // exactly the distance travelled. The return swing has a soft apex.
      const offset=lerp(.055*side*(rear?-1:1),stride[id]*(u-.5*stance-(.5-.5*cos(swing*PI))),gait);
      const z=foot+offset;
      const x=side*(.205+.037*lift);
      // Project the rolled sole rather than the fetlock. Sampling the
      // latter can put a foot on the other side of a bank at a hairpin.
      const toe=grade+.43*lift*sin(PI*2*swing);
      const q=map(root,[x,0,hoofZ(z,toe)]);
      const ground=trail.surface(q[0],q[2]);
      const ankle=.109*cos(toe)-.029*sin(toe);
      const P=[x,ground-pos[1]+ankle-.022+.186*lift,z];
      a.contacts.push([q[0],ground,q[2],lift]);
      const H=map(torso,A);
      const span=sub(P,H);
      const len=hypot(span[1],span[2])||.01;
      const leg1=rear?.643:.538,leg2=rear?.462:.451;
      const f=clamp((leg1**2-leg2**2+len*len)/(2*len*len),.27,.78);
      const bend=(rear?1:-1)*min(rear?.218:.17,sqrt(max(.0004,leg1**2-(f*len)**2)));
      const K=add(add(H,mul(span,f)),[0,span[2]/len*bend,-span[1]/len*bend]);
      set(k,bone(A,B,H,K));set(k+1,bone(B,C,K,P));set(k+2,pivot(rotation(toe),C,P));
    });
  }
  return animals;
}
return {pose,beat,imprints};
};
