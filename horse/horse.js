'use strict';
/* Parametric cob and rider. The animal faces local -Z, with the ground at Y=0.
   Body rings, tack and clothing bind once. A walk is solved in metres along
   the path rather than in frame counts, keeping contact through speed changes. */
window.makeCobs=function makeCobs(gl,{Sculpt,add,sub,mul,norm,cross,clamp,lerp,seed,rgb}){
const {cos,sin,atan2,PI,min,max,hypot,sqrt,floor}=Math,T=2*PI;
const dark='241a18',leather='37251c',metal='bfbbb1',boot='201b1a',trouser='20232b';
const coats=['201718','171214','693a2a','462b22'];
const stride=[1.49,1.56,1.52,1.53];
const cream='dfccab',black='261d1b',mane=['d8be90','382721','dcb689','cfa875'];
const pad='a92232';
const legs=[];
for(const s of [-1,1]){
  const x=s*.20;
  // Offset of each hoof fall in a stride. LH, LF, RH, RF, then repeat.
  legs.push({side:s,rear:true,phase:s===-1?0:.5,
    A:[x,1.124,.555],B:[x,.515,.726],C:[x,.11,.603],foot:.596});
  legs.push({side:s,rear:false,phase:s===-1?.25:.75,
    A:[x,1.044,-.516],B:[x,.525,-.567],C:[x,.11,-.547],foot:-.579});
}
function body(b,id,lod){
  const n=lod?12:18;
  // Breast, withers, barrel, tucked flank, croup.
  b.loft([
    [0,1.16,-.815,.075,.105],[0,1.143,-.748,.206,.284],[0,1.156,-.61,.297,.357],
    [0,1.151,-.47,.344,.369],[0,1.122,-.27,.365,.36],[0,1.091,-.04,.386,.362],
    [0,1.086,.16,.37,.354],[0,1.108,.32,.334,.33],[0,1.144,.49,.385,.348],
    [0,1.16,.629,.388,.351],[0,1.155,.76,.345,.328],[0,1.168,.864,.239,.23],
    [0,1.198,.927,.093,.083],[0,1.2,.932,.005,.005]
  ],cream,n,'z',1);
  for(const s of [-1,1]){
    b.ball([s*.179,1.155,.628],[.225,.343,.293],cream,n,lod?6:9,1);
    b.ball([s*.178,1.15,-.513],[.18,.316,.25],cream,n,lod?6:9,1);
  }
  // Layered quilted pad, dark binding and a raised English saddle.
  for(const s of [-1,1]){
    const q=(x,y,z)=>[x*s,y,z];
    const start=b.v.length/12;
    const ring=[[.041,1.46],[.18,1.435],[.292,1.36],[.364,1.271],[.391,1.175],[.407,1.065]];
    const ends=[];
    for(let i=0;i<ring.length;i++){
      const [x,y]=ring[i],f=i/(ring.length-1);
      const n=[s*sin(f*1.6),cos(f*1.6),0];
      const a=q(x,y+.017,-.407-.04*f),m=q(x+.015,y+.012,-.01),c=q(x,y+.014,.366-.053*f*f);
      b.vertex(a,n,pad,5);b.vertex(m,n,'cc2932',5);b.vertex(c,n,'b51c2a',5);
      if(i){const k=start+3*i-3;b.quad(k,k+1,k+4,k+3);b.quad(k+1,k+2,k+5,k+4);}
      ends.push(c);
    }
    b.tube([...ends,q(.408,1.071,.11),q(.408,1.072,-.412)],.01,'65212b');
    b.ball(q(.331,1.29,-.092),[.092,.214,.275],leather,12,8);
    b.tube([q(.356,1.244,-.294),q(.404,1.062,-.275),q(.344,.913,-.247),q(.2,.8,-.211),q(0,.733,-.18)],.037,leather,5);
  }
  b.ball([0,1.456,.029],[.3,.091,.357],'32221c',14,8);
  b.ball([0,1.507,.281],[.299,.093,.118],leather,14,7);
  b.ball([0,1.519,-.305],[.237,.087,.09],'463028',12,6);
}
function head(b,id,lod){
  b.joint=1;
  const n=lod?10:id===3?24:16;
  const darkCoat=coats[id];
  b.loft([
    [0,.987,-.54,.12,.17],[0,1.126,-.598,.218,.221],[0,1.27,-.621,.253,.227],
    [0,1.41,-.651,.233,.251],[0,1.565,-.74,.19,.227],[0,1.693,-.838,.161,.181],
    [0,1.774,-.937,.137,.14],[0,1.823,-1.013,.09,.082],[0,1.843,-1.027,.023,.013]
  ],darkCoat,n,'y',id===3?0:1);
  // Charcoal cheeks, pale blaze and a tapered muzzle.
  b.loft([
    [0,1.202,-1.297,.055,.062],[0,1.22,-1.315,.096,.112],
    [0,1.273,-1.311,.116,.126],[0,1.337,-1.286,.11,.128],
    [0,1.394,-1.235,.097,.128],[0,1.49,-1.173,.117,.156],
    [0,1.571,-1.112,.156,.198],[0,1.686,-1.083,.16,.17],
    [0,1.787,-1.035,.13,.16],[0,1.837,-1.011,.092,.098],[0,1.851,-1.023,.024,.021]
  ],darkCoat,n);
  b.ball([0,1.278,-1.333],[.114,.088,.12],'493736',12,7);
  b.tube([[0,1.78,-1.174],[.006,1.69,-1.244],[.003,1.57,-1.305],[.006,1.455,-1.346],[0,1.341,-1.404]],
    [.045,.034,.023,.019,.036],'e1d8c6',6);
  for(const s of [-1,1]){
    const q=(x,y,z)=>[s*x,y,z];
    b.ball(q(.119,1.648,-1.181),[.049,.039,.043],darkCoat,10,6);
    b.ball(q(.154,1.651,-1.199),[.02,.022,.031],'100c0b',10,7,6);
    b.ball(q(.079,1.291,-1.416),[.026,.018,.02],'1b120f',9,5);
    // Outer leather, pink-brown inner ear and dark edging.
    const tip=.134+(s>0?.014:0);
    b.loft([q(.09,1.764,-1.015).concat([.039,.042]),
      q(.101,1.836,-1.039).concat([.058,.061]),
      q(.117,1.915,-1.069).concat([.049,.048]),
      q(tip,1.984,-1.112).concat([.032,.023]),
      q(tip,2.025,-1.128).concat([.003,.003])],darkCoat,12);
    b.loft([q(.104,1.858,-1.047).concat([.02,.035]),
      q(.118,1.916,-1.089).concat([.034,.041]),
      q(tip,1.989,-1.119).concat([.009,.014])],'94665a',9);
    const cheek=[q(.134,1.8,-1.014),q(.16,1.669,-1.081),q(.151,1.564,-1.148),q(.107,1.393,-1.244),q(.109,1.337,-1.269)];
    b.tube(cheek,.0125,leather,6);
    b.tube([q(.126,1.777,-1.019),q(.085,1.855,-.988),q(0,1.865,-.98)],.014,'281c19',6);
    b.tube([q(.14,1.747,-1.053),q(.088,1.759,-1.176),q(0,1.75,-1.214)],.015,leather,6);
    b.tube([q(.099,1.36,-1.207),q(.119,1.351,-1.29),q(.088,1.361,-1.373),q(0,1.368,-1.403)],.015,leather,6);
    const ring=[];
    for(let i=0;i<=12;i++)ring.push(q(.12,1.333+.039*sin(i*T/12),-1.255+.039*cos(i*T/12)));
    b.tube(ring,.006,metal,4,6);
    b.ball(q(.165,1.676,-1.075),[.009,.018,.017],'c39c68',8,5,6);
    // Soft reins: low between hand and bit.
    b.tube([q(.123,1.335,-1.257),q(.169,1.372,-1.11),q(.198,1.441,-.91),q(.239,1.52,-.72),q(.2,1.705,-.347)],
      .009,'261715',5);
  }
  // A mane laid over the crest in separate, swept locks.
  const random=seed(id+10);
  const player=id===3;
  const count=b.detail<.65?(player?26:6):player?76:lod?12:25;
  const shades=id===1?['171313','352722','292120','1c1513']:player?['604931','b4946b','9e7649','886139','584233','c8ac89','896547']:['d9be89','eee1c5','a87d4d','e5c998'];
  for(let i=0;i<count;i++){
    const a=i/count,s=i%6===1?1:-1;
    const root=-.97+.54*a,y=1.838-.335*a+.042*sin(a*3.1)+.016*sin(a*53.);
    const shine=shades[floor(random()*shades.length)];
    const x=(random()-.5)*.126;
    const width=player?.005+random()*.014:.019+random()*.011;
    const curl=.06+random()*.17;
    b.tube([[x,y-.041,root],[x+.009*s,y+.034,root+.016],[x+.045*s,y+.022,root+.066],
      [x+.1*s,y-.029,root+.132],[x+.146*s,y-curl*.57,root+.148],[x+.188*s,y-curl-.021,root+.11]],
      [width*.8,width,width*1.08,width*.88,width*.61,.0024],shine,player?6:4,3);
  }
  if(player){
    for(let i=0;i<(b.detail<.65?9:48);i++){
      const x=(random()-.5)*.129;
      const endpoints=[[x,1.824,-1.01],[x*.93,1.874+random()*.043,-1.023],[x*1.14,1.843+random()*.038,-.941],[x*1.5,1.792,-.865]];
      b.tube(endpoints,[.005,.0046,.003,.0004],shades[i%shades.length],4,3);
    }
  }
}
function tail(b,id,lod){
  b.joint=2;
  const rnd=seed(928+id);
  const pale=id!==1;
  b.loft([[0,.19,.941,.026,.031],[0,.49,.972,.091,.088],[0,1.027,1.005,.116,.102],[0,1.305,.921,.102,.107],[0,1.426,.81,.07,.07]],
    pale?'a68a63':'22191a',10,'y',3);
  const n=b.detail<.65?6:lod?9:30;
  for(let i=0;i<n;i++){
    const a=i*T/n,x=cos(a)*(.096+rnd()*.038),z=sin(a)*.104;
    const tint=pale?['c6b591','c7b9a2','ad906b','9a7957','cfb892','bd9d71','8f7053'][i%7]:['291f21','1e1817','3b2b23'][i%3];
    const shade=i%12===1?'80644a':tint;
    const v=.09+rnd()*.246;
    const pts=[[x*.54,1.404,.811],[x*.92,1.368,.912+z*.66],[x,1.182,.984+z],[x*1.08,.923,1.008+z],
      [x*1.17,.66,.998+z*1.14],[x*1.08+.02,.392,.972+z*.99],[x*.93+.058+.025*sin(4*a),v,.982+z*.79]];
    b.tube(pts,[.016,.03,.032,.027,.026,.018,.004],shade,5,3);
    if(!lod)b.tube(pts.map(([x,y,z])=>[x*1.12,y-.04,z+.019]),[.005,.006,.008,.007,.006,.006,.001],tint,3,3);
  }
}

function limbs(b,id,lod){
  const n=lod?7:10,rand=seed(790+id);
  legs.forEach(({A,B,C,side,rear},i)=>{
    const x=A[0],k=5+i*3,base=coats[id];
    b.joint=k;
    if(rear){
      b.loft([[x,.485,.731,.079,.081],[x,.562,.697,.103,.119],
        [x,.696,.601,.128,.156],[x,.81,.528,.135,.185],
        [x,.946,.548,.172,.252],[x,1.08,.571,.187,.246],[x,1.22,.58,.122,.161],
        [x,1.3,.591,.05,.083]],cream,n,'y',1);
    }else{
      b.loft([[x,.497,-.569,.066,.079],[x,.577,-.566,.078,.078],[x,.73,-.543,.093,.122],
        [x,.864,-.5,.117,.148],[x,1.03,-.507,.13,.166],[x,1.176,-.514,.116,.147]],base,n,'y',1);
    }
    b.joint=k+1;
    const c=rear?'e2d4b8':base;
    b.tube([B,[x,.4,lerp(B[2],C[2],.24)],[x,.26,C[2]+.026],C],[.078,.056,.058,.071],c,n);
    b.ball(B,[.074,.089,.078],c,n,5);
    // Feathering thickens from the fetlock and separates over the hoof.
    const z=C[2];
    const hair=id===1&&i===0?'43332a':id===2?'a9784b':'dbc49b';
    b.loft([[x,.072,z-.002,.092,.105,'8e6e4a'],[x,.139,z+.011,.099,.098],
      [x,.24,z+.02,.076,.084],[x,.31,z+.029,.058,.058]],hair,n,'y',3);
    const tufts=b.detail<.65?2:lod?5:12;
    for(let j=0;j<tufts;j++){
      const angle=j*T/tufts,dx=cos(angle),dz=sin(angle);
      b.tube([[x+.054*dx,.269+rand()*.067,z+.03+dz*.06],[x+.075*dx,.173,z+.022+dz*.078],
        [x+.095*dx,.127,z+.015+dz*.093],[x+.108*dx,.046+rand()*.039,z+.023+dz*.109]],
        [.013,.024,.021,.002],j%4===0?'aa875c':hair,4,3);
    }
    b.joint=k+2;
    b.loft([[x,.008,z-.028,.091,.119],[x,.03,z-.028,.093,.119],
      [x,.1,z-.01,.072,.088],[x,.133,z+.006,.062,.07]],'534134',n);
    b.ball([x,.014,z-.026],[.09,.013,.112],'403833',n,4);
  });
}
function rider(b,id,lod){
  const jacket=['202b38','d09952','863538','243c4f'][id];
  const hood=['c62f27','a57039','67252b','1d3946'][id],helmet=id===0?'552f36':'1c212b';
  const skin='b97a5d';
  const n=lod?10:16;
  b.joint=3;
  // Seat and fitted legs, zipped boot, sole, heel, iron and leathers.
  b.ball([0,1.594,-.022],[.255,.158,.205],trouser,n,7);
  for(const s of [-1,1]){
    const q=(x,y,z)=>[x*s,y,z];
    b.tube([q(.129,1.602,.005),q(.232,1.527,-.102),q(.331,1.363,-.247),q(.367,1.254,-.342)],
      [.13,.123,.104,.083],trouser,n);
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
  b.joint=4;
  b.loft([[0,1.585,-.01,.209,.145],[0,1.611,-.023,.238,.163],
    [0,1.685,-.023,.222,.16],[0,1.76,-.028,.208,.148],[0,1.849,-.033,.209,.167],
    [0,1.946,-.048,.233,.184],[0,2.067,-.061,.239,.157],[0,2.114,-.065,.194,.137],
    [0,2.153,-.066,.141,.129],[0,2.17,-.07,.098,.104]],jacket,n,'y',4);
  if(id===0){
    const white='ede8dc';
    b.loft([[0,1.929,-.049,.239,.19],[0,1.977,-.053,.247,.184]],white,n);
    b.loft([[0,1.983,-.056,.243,.177],[0,2.047,-.059,.244,.173]],'303844',n);
  }
  // Arms follow the reins, with padded sleeves and gloves.
  for(const s of [-1,1]){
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
  b.ball([0,2.053,.081],[.209,.132,.122],hood,14,9,4);
  b.loft([[0,2.084,-.051,.175,.157],[0,2.14,-.055,.186,.17],[0,2.176,-.067,.151,.144]],id===0?'c9ced2':jacket,14);
  b.ball([0,2.242,-.084],[.104,.157,.117],skin,12,8);
  b.ball([0,2.276,-.027],[.12,.122,.113],'3b251f',12,7,3);
  b.ball([0,2.24,-.202],[.023,.034,.029],skin,8,6);
  for(const s of [-1,1]){
    b.tube([[s*.121,2.292,-.087],[s*.109,2.188,-.101],[s*.068,2.143,-.138],[0,2.134,-.153]],.012,'272127',5);
  }
  b.loft([[0,2.263,-.069,.128,.146],[0,2.283,-.072,.142,.159],[0,2.344,-.076,.143,.157],
    [0,2.42,-.082,.121,.137],[0,2.468,-.085,.077,.081],[0,2.485,-.083,.004,.004]],helmet,n,'y',6);
  b.loft([[0,2.26,-.072,.133,.146],[0,2.282,-.072,.145,.16]],'141820',n);
  b.ball([0,2.287,-.216],[.132,.014,.078],'191a20',11,5,6);
  b.ball([0,2.48,-.079],[.024,.012,.024],'2a2529',9,4);
  if(id===0){
    b.tube([[0,2.25,.04],[0,2.204,.082],[0,2.165,.134],[.006,2.106,.198],[.02,2.031,.205],[.022,1.951,.177],[.025,1.826,.151]],
        [.041,.043,.035,.038,.03,.021,.007],'73462a',7,3);
    for(let k=0;k<14;k++){
      const a=k/14;
      b.ball([.022*a+(k%2?-.009:.009),2.209-.378*a,.086+.121*clamp(a*3.25)-.06*clamp((a-.55)*2.1)],
        [.034-.016*a,.035,.028-.011*a],k%2?'77482e':'503121',7,4,3);
    }
    b.tube([[.023,1.88,.153],[.023,1.857,.154]],.026,'171a20',6);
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
  function skin(simple){
    const distant=id===1||id===2,lod=distant||simple;
    const m=new Sculpt(simple?(distant?.43:.57):(distant?.78:1));
    head(m,id,lod);
    const headCount=m.i.length;
    m.joint=0;
    body(m,id,lod);
    limbs(m,id,lod);
    tail(m,id,lod);
    const horseCount=m.i.length;
    if(id!==3||simple)rider(m,id,lod);
    const mesh=m.mesh(gl);
    mesh.head=headCount;
    mesh.horse=horseCount;
    return mesh;
  }
  animals.push({id,full:skin(false),simple:skin(true),matrix:new Float32Array(28*16)});
}
const offsets=[5.05,9.4,14.4,0];
const deviations=[-.57,.027,.275,.045];
function pose(distance,locate,trail,gait=1){
  for(const a of animals){
    const {id,matrix}=a;
    const frame=locate(offsets[id]);
    const d=distance+offsets[id],cycle=d/stride[id]+id*.218;
    const t=cycle*T,player=id===3;
    const lane=deviations[id]+(player?0:.095*sin(d*.19+id));
    const pos=add(frame.p,mul(frame.side,lane));
    const grade=Math.asin(clamp(frame.grade,-.52,.52));
    const root=pivot(rotation(0,frame.yaw),[0,0,0],pos);
    const set=(i,local)=>matrix.set(combine(root,local),i*16);
    const torso=pivot(rotation(grade*.86+.013*cos(2*t+.45),.013*sin(t+.7),.018*sin(t+.3)),
      [0,1.08,0],[.025*sin(t),1.08+.019*sin(2*t+.48)+.004*sin(4*t),0]);
    set(0,torso);
    const neck=pivot(rotation((player?-.292:-.018)+.047*sin(2*t+.84)+.012*cos(4*t-.15),(player?.041:0)+.033*sin(t-.76),-.015*sin(t)),[0,1.372,-.586]);
    set(1,combine(torso,neck));
    const swish=.137*sin(t-.92)+.14*sin(d*.21)*sin(d*.47)**6;
    set(2,combine(torso,pivot(rotation(-.025-.028*sin(2*t-.7),0,swish),[0,1.408,.82])));
    const seat=combine(torso,pivot(rotation(grade*-.52+.011*cos(2*t),-.011*sin(t),-.024*sin(t)),[0,1.505,-.05]));
    set(3,seat);
    set(4,combine(seat,pivot(rotation(-.26*grade+.019*sin(2*t-.66)-.032,.034*cos(t),-.026*sin(t-.31)),[0,1.61,-.028])));
    legs.forEach(({A,B,C,side,rear,phase,foot},i)=>{
      const k=5+i*3;
      const u=(cycle-phase+3)%1;
      const stance=.615, swing=clamp((u-stance)/(1-stance));
      const lift=gait*sin(PI*swing);
      // During stance the hoof moves backwards relative to the body by
      // exactly the distance travelled. The return swing has a soft apex.
      const offset=lerp(.055*side*(rear?-1:1),stride[id]*(u-.5*stance-(.5-.5*cos(swing*PI))),gait);
      const z=foot+offset;
      const x=side*(.205+.037*lift);
      const q=map(root,[x,0,z]);
      const ground=trail.bed(q[0],q[2])[0]-pos[1];
      const toe=.295*lift*sin(PI*2*swing)-.11*grade;
      const P=[x,.103+clamp(ground,-.52,.52)+.163*lift,z];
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
return {pose};
};
