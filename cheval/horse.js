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
        this.vertex(q,sn,c,mat,this.joint,(cell%3+.5+.486*s)/4,v,lerp(occlusion,1,smooth(t*2.35)));
      }
      if(i){
        this.fringe.push(last,last+1,idx+1,last,idx+1,idx);
        if(mat!==10&&mat!==11&&(cell===0||cell===1||cell===4))this.core.push(last,last+1,idx+1,last,idx+1,idx);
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
      // The shoulder and thigh flex, but do not stretch the ribcage
      // along with the elbow. Below the elbow all vertices move together.
      const end=z<0?-.51:.571;
      const limb=smooth((.363-abs(z-end))*6.8);
      const strength=lerp(1,limb,smooth((y-.625)*4.66))*smooth((1.2-y)/.48)*smooth((abs(x)-.016)*12);
      secondary=y<.605?blend(k+1,1-smooth((y-.429)/.176)):blend(0,1-strength);
    }
    const tack=1-.39*smooth((.465-abs(z+.03))/.165)*smooth((y-1.)*7.)
        -.32*smooth((z-.8)*9)*smooth((.31-abs(x))*5)
        -.38*smooth((y-1.38)*3)*smooth((.229-abs(x))*7)*smooth((z+1.12)*6)*smooth((-z-.27)*6);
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
// The neck skin is widest just below the poll and flares again at the
// shoulder. Interpolate its upper profile in bind space, in 5 cm sections.
const crestHeights=[1.853,1.863,1.858,1.854,1.849,1.83,1.816,1.797,1.769,
  1.737,1.713,1.677,1.64,1.589,1.57,1.548,1.535,1.525,1.509];
function crest(z){
  const u=clamp((z+1.15)*20,0,crestHeights.length-1.00001),j=floor(u);
  return lerp(crestHeights[j],crestHeights[j+1],u-j);
}
function mane(b,id,lod,rnd){
  const player=id===3,near=player||id===0,low=b.detail<.65;
  const side=id===0||id===2?1:-1;
  const palette=[
    ['93765b','d6bd95','eedbb7','bca079','f3e7c9','c4ad89','e7cfac'],
    ['161117','2b1f1b','392c28','21191b','4a3830','261e1d','352825'],
    ['895333','d4955b','e9c08c','af7142','f2ce9c','ca8846','e4ad73'],
    ['41261b','67412d','72472d','593623','895734','5f3823','784829']
  ][id].map(rgb);
  const rand=(a,b)=>a+(b-a)*rnd();
  const segments=near?(low?7:lod?10:14):(low?5:7);
  const groups=near?(low?33:lod?43:53):(low?14:23);
  const layers=near?(low?3:lod?5:6):2;
  b.bind=([x,y,z])=>blend(0,.84*smooth((z+.76)*2.65));

  // Distant cobs do not always get a fringe pass. Keep a small rounded
  // cap on those distant silhouettes. The visible manes of
  // both close cobs consist exclusively of the strands below.
  if(!near){
    const steps=6,rings=16,first=b.v.length/12;
    for(let i=0;i<=rings;i++){
      const u=i/rings,root=-1.108+.714*u;
      const edge=smooth(u*12)*smooth((1-u)*7);
      for(let j=0;j<=steps;j++){
        const v=j/steps,z=root+.044*v;
        const x=side*lerp(-.041,.13+.064*u,smooth(v))*edge;
        const y=crest(z)-.055+.083*sin(v*PI)-.12*v*v*v-.087*(1-edge);
        const n=norm([side*sin((v-.236)*2.1),cos((v-.236)*2.),.49*u]);
        b.vertex([x,y,z],n,palette[0],22,1,u,v,.91);
        if(i&&j){const q=first+i*(steps+1)+j;b.quad(q-steps-2,q-steps-1,q,q-1);}
      }
    }
  }

  // Transport the card around the centreline. Its narrow root opens into
  // a comb of individual alpha strands, twists, then tapers almost to zero.
  // Attribute 1 carries the growth tangent for anisotropic highlights.
  function card(path,width,hue,loose,axis=Z,n=segments){
    const roll=rand(-.76,.76),twist=rand(-1.07,1.07),sway=rand(-.42,.42);
    const flip=rnd()>.5?1:-1;
    const offset=b.v.length/12;
    const line=Array.from({length:n+1},(_,i)=>path(i/n));
    for(let i=0;i<=n;i++){
      const t=i/n,p=line[i],tangent=norm(sub(line[min(i+1,n)],line[max(i-1,0)]));
      const v=norm(cross(tangent,axis)),u=cross(v,tangent);
      const angle=roll+twist*t+sway*sin(t*PI);
      const across=add(mul(u,cos(angle)),mul(v,sin(angle)));
      const w=width*(.19+.81*smooth(t*4.25))*(1-.956*smooth((t-.52)*2.085));
      const c=hue.map((value,k)=>lerp(palette[0][k],value,.2+.8*smooth(t*3.1)));
      for(const s of [-1,1]){
        const q=add(p,mul(across,s*w*.5));
        b.vertex(q,tangent,c,25,1,(3.5+flip*s*.482)/4,
          ((loose?1:0)+.009+t*.981)*.5,.69+.31*smooth(t*3.8));
      }
      if(i){
        const j=offset+2*i;
        b.fringe.push(j-2,j-1,j+1,j-2,j+1,j);
      }
    }
  }
  // Neighbours share a bend rather than hanging in parallel. Work from
  // the short, dense inside out to the thinner locks lifted by the walk.
  const comb=Array.from({length:groups},(_,i)=>{
    const u=(i+rand(.12,.88))/groups;
    return {
      u, phase:rand(0,T), root:-1.106+u*.704, curl:rand(.005,.023),
      lean:rand(.054,.114)+.023*sin(u*19)+(player?.301:0),
      drop:rand(.471,.607)+.074*sin(u*15.3)-.136*u,
      tone:1+floor(rnd()*6)
    };
  });
  for(let layer=0;layer<layers;layer++){
    const depth=layer/(layers-1);
    for(const tuft of comb){
      const {u,phase,curl}=tuft;
      const fly=layer===layers-1 && rnd()<.76;
      const root=tuft.root+rand(-.014,.016);
      const start=rand(-.047,.017)-.016*depth+.015*sin(35*u+phase*.28);
      const run=tuft.lean*(1-.56*u)+rand(-.036,.039);
      const drop=tuft.drop*rand(.83,1.19)*(fly?rand(.56,1.08):1);
      const rise=rand(.066,.09)+.014*depth+(fly?rand(.003,.019):0);
      const drift=rand(-.018,.017),bend=rand(-.021,.026);
      const hue=palette[rnd()<.64?tuft.tone:1+floor(rnd()*6)];
      const shade=hue.map(v=>v*(.8+.22*depth+rand(-.035,.035)));
      const w=rand(.0098,.022)*(fly?.38:1)*(low?1.55:lod?1.23:1)*(player?1:near?1.34:1.62);
      card(t=>{
        const wave=sin(phase+6.6*t),part=sin(t*PI);
        const z=root+run*t+curl*wave*t+bend*part+.014*sin(u*40+t*6)*t;
        const shoulder=smooth((z+1.097)*1.6);
        const radius=.172+.133*shoulder+.036*depth+.012*u+(player?0:.029);
        const over=1-(1-t)**(2.42+.4*cos(phase));
        const x=lerp(start,radius,over**1.69)+(.009*wave+drift+curl*cos(phase+9*t))*t;
        const y=crest(z)-.029+rise*(1-(1-t)**7.55)-drop*t**2.22+
          part*(.009*wave+.004*sin(15*t+u*57)+bend*.28);
        return [side*x,y,z];
      },w,shade,fly);
    }
  }
  // A second growth direction fans out of the poll. Roots are staggered
  // between the ears and the tips cross the part into the heavier side.
  const wisps=near?(low?21:lod?42:72):(low?6:11);
  for(let i=0;i<wisps;i++){
    const x0=rand(-.058,.061),z0=rand(-1.154,-.879);
    const length=rand(.174,.54),reach=rand(.067,.234);
    const phase=rand(0,T),lift=rand(.084,.128),fall=rand(.069,.145);
    const width=rand(.0033,player?.0074:.0103)*(low?1.46:1);
    card(t=>{
      const z=z0+length*t+.011*sin(phase+7*t)*t;
      const x=x0+reach*t**1.28+.016*sin(phase+t*8)*t;
      const y=crest(z)-.028+lift*(1-(1-t)**5)-fall*t**2.58+.008*cos(phase+11*t);
      return [side*x,y,z];
    },width,palette[1+i%6].map(v=>player?v*.901:v),i%3!==0,X);
  }
  // Shorter, newly growing hair follows the part before joining the
  // longer locks. Some curls grow out on the opposite side.
  if(near){
    const hairs=low?31:lod?65:118;
    for(let i=0;i<hairs;i++){
      const u=(i+rnd())/hairs,root=-1.111+u*.635;
      const start=rand(-.055,.046),lift=rand(.051,.095);
      const reach=i%5===0?rand(-.102,-.043):rand(.065,.19);
      const run=rand(.124,.401),phase=rand(0,T),drift=rand(-.037,.03);
      const hue=palette[i%6].map(v=>v*rand(.74,player?.949:1.04));
      card(t=>{
        const z=root+run*t,curve=sin(t*PI);
        const x=start+reach*t+drift*curve+.007*sin(phase+t*5.2);
        const y=crest(z)-.026+lift*(1-(1-t)**6)-.068*t**3+.009*curve*cos(5.4*t+phase);
        return [side*x,y,z];
      },rand(.003,.0098),hue,i%4>=2,X,low?5:lod?7:10);
    }
  }
  b.bind=null;
  if(player)return;
  // Shorter forelock follows the skull over the browband.
  const fore=near?(low?13:lod?23:44):9;
  for(let j=0;j<fore;j++){
    const x=rand(-.061,.061),tip=x+rand(-.061,.071),h=rand(-.002,.027);
    const p=[[x,1.821,-1.064],[x-.011,1.869+h,-1.123],[x+.018,1.845+h,-1.197],
      [x+.032,1.781,-1.264],[tip+.024,1.671,-1.341],[tip,rand(1.48,1.656),-1.453]];
    card(t=>spline(p,t),rand(.013,.029),palette[1+j%6],j%4===0,X,min(10,segments));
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
    b.bind=([x,y,z])=>blend(21,smooth((z+1.4)/1.03));
    const rein=[q(.122,1.293,-1.409),q(.175,1.316,-1.237),q(.231,1.369,-1.045),
      q(.276,1.458,-.84),q(.25,1.54,-.635),id===3?q(.21,1.612,-.48):q(.18,1.598,-.459),
      id===3?q(.182,1.671,-.367):q(.076,1.646,-.323)];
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
    // The viewer's two hands close in a little over the withers.
    b.bind=([x,y,z])=>blend(21,smooth((-z-.042)*5.35)*smooth((1.93-y)*6));
    const q=(x,y,z)=>{
      const reach=smooth((-z-.08)*5.15);
      return [(x-.044*reach)*s,y-.032*reach,z];
    };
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
  b.bind=null;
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
  const dock=b.i.length;
  b.loft([[.023,.387,1.087,.005,.009],[.025,.465,1.093,.048,.05],[.008,.62,1.098,.089,.092],
    [0,.879,1.106,.094,.093],[0,1.125,1.078,.101,.091],[0,1.295,1.008,.105,.094],
    [0,1.376,.938,.095,.072],[0,1.407,.856,.071,.044],[0,1.396,.81,.04,.026]],dark?'251a19':'867050',lod?9:16,'y',13);
  // Fade the shaded inner mass into separate hairs at the near tail tip.
  // The simple shadow mesh retains the closed silhouette.
  if(id===0&&!low)b.fringe.push(...b.i.splice(dock));
  const count=low?16:lod?27:44;
  for(let i=0;i<count;i++){
    const layer=i/count,a=i*2.39996;
    const wide=.092+layer*.072+rnd()*.016;
    const X=cos(a),Z=sin(a),x=X*wide,z=Z*wide;
    const bend=.019+rnd()*.043,drift=.077*(rnd()-.5);
    const v=-.161+rnd()*.214+(i%7===1?rnd()*.42:0);
    const pts=[[x*.33,1.389,.703],[x*.58,1.425+.024*Z+.044*rnd(),.843+z*.26],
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
    b.lock(pts,t=>(.129+layer*.041)*(.64+.46*sin(t*PI)),s,n,tint,cell,11,low?11:lod?8:16,.55);
  }
  if(id===0){
    // Broken pale dock hairs crossing the dark central tail, not a straight seam.
    for(let j=0;j<(low?11:lod?21:34);j++){
      const x=.223*(rnd()-.5),a=rnd()*.88+.31,del=.093*(rnd()-.62);
      const n=norm([x*6,.33,1]);
      const p=[[x*.27,1.409,.584],[x*.7,1.476+rnd()*.042,.712],[x*.92,1.485+rnd()*.049,.797],
        [x,1.443+rnd()*.051,.903],
        [x*1.52,1.37,.996+a*.051],[x*1.63+del,1.26,1.096+a*.076],[x*1.36+del,1.106,1.152+a*.071],
        [x*1.27+del,.714+.24*rnd(),1.183+a*.075]];
      b.lock(p,.024+rnd()*.049,norm([1,rnd()-.5,-x*6]),n,t=>rgb(shades[j%6]).map(
        (v,k)=>lerp(rgb('e5d9bb')[k],v,smooth(t*2.2))),j%3===0?2:3,11,lod?10:16,.96);
    }
  }
  b.bind=null;
}
function limbs(b,id,lod){
  const n=lod?8:14,rnd=seed(790+id);
  legs.forEach(({A,B,C,side,rear},i)=>{
    const x=A[0],k=5+i*3;
    b.joint=k+1;
    const z=C[2];
    const pale=id===0?(rear||side<0):id===1?(rear&&side===1||!rear):side===-1||rear;
    const base=rgb(pale?'d8c49e':id===2?'8d5237':'37231b');
    const tip=rgb(pale?'995f2d':'51331e');
    // Heel and outer fetlock carry the long feather. Leave the leading
    // edge of the cannon, toe and ankle readable between the straggling
    // damp curls. The back edge of each bundle trails the planted leg.
    b.bind=([x,y])=>blend(k+2,smooth((.244-y)/.181)*.84);
    const low=b.detail<.64;
    const tufts=low?12:lod?17:33;
    const ankle=rear?.66:-.502;
    for(let j=0;j<tufts;j++){
      const a=j*2.4+.31*rnd(),dx=cos(a),dz=sin(a);
      const aft=.5+.5*dz;
      const h=.244+.051*rnd()+aft*(.052+.123*rnd());
      const drop=.116+.109*rnd()+aft*.093+(j%8===1?.061:0);
      const tipY=clamp(.238-drop,-.034,.126);
      const spread=.069+rnd()*.044+.014*aft;
      const drift=.031*(rnd()-.37),curl=.031*(rnd()-.5);
      const heel=.027+.113*aft*aft;
      const p=[
        [x+.029*dx,h,lerp(ankle,B[2],(h-.222)/.315)+.04*dz],
        [x+.064*dx,.267+.022*aft,lerp(ankle,B[2],.18)+.069*dz],
        [x+.076*dx,.204,ankle+.078*dz],
        [x+(.078+drift)*dx,.158+.37*tipY,z+.048+.093*dz+heel*.18],
        [x+spread*dx+curl,.085+.62*tipY,z+.006+.116*dz+heel*.64],
        [x+(spread+drift)*dx+curl*1.65,tipY,z-.028+.155*dz+heel]];
      const tint=.76+.374*rnd();
      const hue=t=>base.map((v,k)=>lerp(v,tip[k],smooth((t-.24)*1.47))*tint);
      const w=(.059+.067*rnd())*(low?1.36:lod?1.17:1);
      b.lock(p,t=>w*(.59+.47*sin(PI*t)),norm([-dz,.22*sin(a*.5),dx]),[dx,.2,dz],hue,
        j<tufts*.34?1:j<tufts*.71?4:j<tufts*.92?2:3,12,8,.79);
      // The occasional bits of compressed snow hang from individual
      // curls rather than forming a bright, continuous cuff.
      if(j%6===i&&(!lod||j<10)){
        const crumb=p[4],r=.005+rnd()*.009;
        b.loft([[crumb[0],crumb[1]-.96*r,crumb[2],r*.25,r*.35],
          [crumb[0]+r*.13,crumb[1],crumb[2],r*.85,r],
          [crumb[0],crumb[1]+r*1.25,crumb[2],r*.13,r*.16]],'b3c2cd',5,'y',24);
      }
    }
    b.joint=k+2;
    b.bind=null;
    b.loft([[x,.001,z-.027,.071,.1],[x,.009,z-.029,.084,.109],
      [x,.038,z-.028,.085,.109],[x,.098,z-.007,.076,.09],[x,.15,z+.015,.061,.072]],'43302a',n,'y',18);
    b.ball([x,.011,z-.033],[.083,.012,.108],'342924',n,4,18);
  });
}
const statures=[.066,.017,.138,.101];
function rider(b,id,lod){
  const jacket=['141d2a','bb8544','3b5062','243c4f'][id];
  const hood=['bd2324','986537','a83825','1d3946'][id],helmet=id===0?'4e303a':'1c212b';
  const skin='b97a5d';
  const n=b.detail<.65?10:lod?15:16;
  b.joint=3;
  // Seat and fitted legs, zipped boot, sole, heel, iron and leathers.
  b.ball([0,1.593,.006],[.245,.143,.193],trouser,n,7,4);
  for(const s of [-1,1]){
    const q=(x,y,z)=>[x*s,y,z];
    // Short, fuller rings just above the knee and where the bent
    // thigh meets the hip. The creases in the cloth follow these rings.
    b.tube([q(.129,1.595,.031),q(.203,1.544,-.045),q(.225,1.528,-.073),
      q(.24,1.508,-.09),q(.254,1.489,-.106),q(.302,1.396,-.185),
      q(.324,1.358,-.216),q(.334,1.333,-.239),q(.344,1.32,-.254),
      q(.351,1.302,-.268),q(.368,1.26,-.311)],
      [.136,.128,.116,.13,.115,.104,.102,.107,.095,.103,.08],trouser,n,27);
    b.ball(q(.369,1.265,-.308),[.084,.086,.093],trouser,10,7,27);
    b.tube([q(.37,1.255,-.313),q(.411,1.164,-.227),q(.448,1.043,-.146),q(.454,.898,-.111)],
      [.079,.082,.084,.057],boot,n);
    b.tube([q(.406,1.177,-.24),q(.42,1.142,-.219)],.086,'48372b',n);
    b.loft([q(.46,.79,-.172).concat([.061,.14]),q(.46,.813,-.181).concat([.077,.158]),
      q(.46,.852,-.187).concat([.074,.146]),q(.459,.873,-.138).concat([.071,.096]),
      q(.455,.923,-.117).concat([.062,.062])],boot,n);
    b.loft([q(.457,.768,-.18).concat([.061,.144]),q(.458,.785,-.181).concat([.076,.158]),
      q(.459,.801,-.181).concat([.072,.152])],'191619',12);
    b.loft([q(.454,.733,-.094).concat([.047,.048]),q(.456,.745,-.094).concat([.064,.054]),
      q(.458,.791,-.096).concat([.066,.054])],'252124',10);
    b.tube([q(.286,1.431,-.072),q(.357,1.186,-.197),q(.413,.987,-.245)],.016,'533225',5);
    b.tube([q(.414,.987,-.245),q(.385,.935,-.247),q(.382,.768,-.247),
      q(.534,.768,-.247),q(.538,.935,-.247),q(.456,.987,-.245),q(.414,.987,-.245)],.011,metal,5);
  }
  // Only the shadow needs the viewer's head and helmet.
  if(id===3){
    b.viewerEnd=b.i.length;
    if(!lod)return;
  }
  const jacketStart=b.v.length;
  b.joint=4;
  b.shade=([x,y,z])=>.81+.19*smooth((y-1.58)*8)-.25*smooth((y-1.88)*6)*smooth((z-.012)*12);
  b.form([[0,1.543,-.009,.201,.137],[0,1.581,-.012,.224,.162],[0,1.615,-.019,.237,.172],
    [0,1.636,-.021,.222,.152],[0,1.657,-.022,.236,.166],[0,1.698,-.024,.216,.154],
    [0,1.723,-.026,.226,.159],[0,1.76,-.028,.208,.148],[0,1.849,-.033,.209,.167],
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
  // From shoulder to elbow the sleeve follows the chest. Flex the forearm
  // towards the reins and use exactly the same joint at the grip and bit end.
  if(id!==3)for(const s of [-1,1]){
    const q=(x,y,z)=>[x*s,y,z];
    const e=.023*s-.012*id;
    b.bind=([x,y,z])=>blend(21,smooth((-z-.038)*4.48)*smooth((1.92-y)*6.9));
    const arm=[q(.177,2.053,-.053),q(.214,2.042,-.059),q(.236,2.01,-.052),
      q(.246,1.968,-.044),q(.254,1.925,-.024+e*.49),q(.263,1.874,-.008+e),
      q(.263,1.851,.005+e),q(.267,1.831,.018+e),q(.268,1.804,.019+e),
      q(.268,1.771,.005+e),q(.258,1.748,-.031+e),q(.247,1.739,-.064+e),
      q(.234,1.727,-.097+e*.81),q(.216,1.714,-.134+e*.68),q(.181,1.686,-.192),
      q(.154,1.671,-.226),q(.136,1.663,-.249)];
    b.tube(arm,[.079,.089,.092,.087,.081,.088,.076,.083,.086,.086,.078,.084,.076,
      .081,.077,.081,.062],jacket,14,26);
    if(id===0)b.tube([q(.245,1.977,-.044),q(.258,1.927,-.024+e*.49)],.093,'efede6',14,4);
    if(!lod)b.tube([q(.297,1.987,.008),q(.324,1.9,.016+e),q(.351,1.814,.021+e),
      q(.327,1.753,-.052+e),q(.278,1.721,-.131+e*.58)],.0037,'29303a',4,4);
    b.bind=null;
    b.joint=21;
    // Relax the wrist into the line of the forearm. The rein passes
    // between curved fingers under the thumb and loops back to the pommel.
    b.tube([q(.155,1.675,-.227),q(.132,1.661,-.251),q(.102,1.649,-.285)],
      [.062,.066,.049],'1c2432',11,4);
    b.ball(q(.083,1.643,-.312),[.051,.059,.069],'1b1d22',12,7);
    b.tube([q(.097,1.676,-.287),q(.079,1.686,-.322),q(.06,1.674,-.35),
      q(.053,1.656,-.347)],[.028,.024,.021,.012],'34343b',8);
    if(!lod)for(let f=0;f<3;f++){
      const y=1.656-f*.021;
      b.tube([q(.128,y,-.319),q(.116,y-.002,-.356),q(.089,y-.005,-.378),
        q(.066,y-.012,-.366)],.013,'25262b',5);
    }
    b.tube([q(.095,1.635,-.365),q(.074,1.658,-.322),q(.076,1.61,-.273),
      q(.105,1.568,-.223),q(.067,1.549,-.18),q(0,1.546,-.185)],.008,'322119',5);
    b.joint=4;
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
    for(let j=0;j<3;j++){
      const p=[],w=[];
      const plaits=lod?20:38;
      for(let k=0;k<=plaits;k++){
        const f=k/plaits,a=4.1*T*f+j*T/3,[x,y,z]=spline(braid,f),s=1-.48*f;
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
    const extend=smooth((y-1.716)*2.37);
    b.v[i+1]+=statures[id]*extend;
    const torso=smooth((y-1.555)*4.7);
    b.v[i]*=1+torso*[-.028,.051,-.045,0][id];
    b.v[i+2]+=.031*(1-smooth((y-1.55)*3.1))*smooth((z+.27)*9);
    if(b.v[i+9]===4&&y>1.91&&z>0){
      b.v[i]+=.01*sin(32*y+z*2.1);
      b.v[i+2]+=.006*sin(56*y+19*x);
    }
    if(b.v[i+9]===4&&y<1.918&&y>1.615&&z>-.157&&abs(x)<.235){
      const wrinkle=.012*sin(79*y+2.8*sin(13*x)+z*3)+.009*sin(115*y+3*x);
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
  animals.push({id,full,simple,walking:id===0||id===3?skin(false,true):null,matrix:new Float32Array(28*16)});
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
    // The pelvis follows the saddle. The chest absorbs the horse's roll
    // and catches up a little later. A glance begins at the neck and only
    // slightly rotates the shoulders. Wrists stay together over the crest.
    const lag=.53+.117*id+.059*cos(d*.217+id),bodyPhase=t-lag;
    const seat=combine(torso,pivot(rotation(-.54*grade+.019*cos(2*bodyPhase),-.019*sin(t),-.028*sin(bodyPhase)),
      [0,1.522,-.015],[.006*sin(t),1.522,.007*cos(2*bodyPhase)-.015]));
    set(3,seat);
    const glance=.91*smooth((sin(d*(.269-.014*id)+id*2.7+.35)-.667)*3)*sin(.103*d+id*3+.4);
    const shift=.009*sin(bodyPhase-.43)+.004*sin(d*.91+id);
    const chest=combine(seat,pivot(rotation(-.32*grade+.036*sin(2*bodyPhase-.46)-.054+.013*id,
      .061*cos(bodyPhase)+.153*glance,-.048*sin(bodyPhase-.62)+.017*cos(d*.54+id)),
      [0,1.61,-.028],[shift,1.61-.008*sin(2*bodyPhase+.57),-.026+.007*cos(bodyPhase)]));
    set(4,chest);
    const follow=bodyPhase-.31;
    const hand=pivot(rotation(-.27*grade+.051*sin(2*follow+.7),.033*sin(follow),-.049*sin(follow+.2)),
      [0,1.645,-.32],[.013*cos(follow),1.645+.012*sin(2*follow+.8),-.32-.023*sin(2*t+.09-id*.15)]);
    set(21,combine(seat,hand));
    set(19,combine(chest,pivot(rotation(.024*cos(t*2-.25)-.056*abs(glance)+.039,glance+.06*sin(.768*d),
      .027*sin(t+.35)),[0,2.18+statures[id],-.062])));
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
      const leg1=rear?.636:.536,leg2=rear?.472:.456;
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
