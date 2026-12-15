import * as T from './vendor/three.module.min.js';

const ink=0x12212e,navy=0x203345,carbon=0x162632,slate=0x354c5d,twilight=0x293d53;
const cloth=0xf27621,saffron=0xff952b,seal=0xb44014,cream=0xfff3d9,teal=0x18878a;
const steel=0x96aab8,foam=0xd7e9e9,black=0x0b161f;
const clothMaterial=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,
  roughness:.74,metalness:.035,flatShading:true});
const colours=new Map();
const tau=Math.PI*2;
const v=(...p)=>new T.Vector3(...p);

// Build each moving piece once. Cloth panels, hems, seams and fasteners are
// vertex colours in the same mesh as the garment, without extra draw calls.
class Shape {
  points=[];colours=[];index=[];
  face(tint,...points){
    if(!colours.has(tint))colours.set(tint,new T.Color(tint).toArray());
    const c=colours.get(tint),start=this.points.length/3;
    for(const p of points){this.points.push(...p);this.colours.push(...c);}
    for(let i=2;i<points.length;i++)this.index.push(start,start+i-1,start+i);
  }
  // [elevation, width radius, depth radius, colour to next row, x, z]
  loft(rows,n=12){
    let prev,paint;
    for(const [y,w,d,col,x=0,z=0] of rows){
      const ring=[];
      for(let j=0;j<n;j++){
        const a=tau*j/n;
        ring.push([x+w*Math.sin(a),y,z+d*Math.cos(a)]);
      }
      if(prev)for(let j=0;j<n;j++){
        const k=(j+1)%n;
        this.face(typeof paint==='function'?paint(j):paint,prev[j],prev[k],ring[k],ring[j]);
      }
      prev=ring;paint=col;
    }
  }
  puff(col,[x,y,z],[w,h,d],n=10,bands=6){
    const rows=[];
    for(let j=0;j<=bands;j++){
      const a=Math.PI*(j/bands-.5);
      rows.push([y+h*Math.sin(a),w*Math.cos(a),d*Math.cos(a),col,x,z]);
    }
    this.loft(rows,n);
  }
  box(col,[x,y,z],[w,h,d]){
    const p=(a,b,c)=>[x+w*a*.5,y+h*b*.5,z+d*c*.5];
    for(const s of [-1,1]){
      this.face(col,p(-1,-1,s),p(1,-1,s),p(1,1,s),p(-1,1,s));
      this.face(col,p(s,-1,-1),p(s,-1,1),p(s,1,1),p(s,1,-1));
      this.face(col,p(-1,s,-1),p(-1,s,1),p(1,s,1),p(1,s,-1));
    }
  }
  piping(col,from,to,r,n=5){
    const a=v(...from),b=v(...to),axis=b.clone().sub(a).normalize();
    const u=v(0,0,1);
    if(Math.abs(axis.z)>.94)u.set(1,0,0);
    u.cross(axis).normalize();
    const w=axis.clone().cross(u);
    function point(p,j){
      const angle=tau*j/n;
      return p.clone().addScaledVector(u,r*Math.cos(angle)).addScaledVector(w,r*Math.sin(angle)).toArray();
    }
    for(let j=0;j<n;j++)this.face(col,point(a,j),point(a,j+1),point(b,j+1),point(b,j));
  }
  mesh(){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(this.points,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(this.colours,3));
    geo.setIndex(this.index);
    geo.computeVertexNormals();
    return new T.Mesh(geo,clothMaterial);
  }
}

function jacket(){
  const b=new Shape();
  const panel=j=>[2,3,8,9].includes(j)?0xe85a16:cloth;
  b.loft([
    [-.084,.15,.116,ink],[-.066,.225,.16,seal],[-.033,.247,.179,0xdb5415],
    [-.012,.253,.184,panel],[.048,.25,.185,panel],[.087,.235,.164,0xd95619],
    [.104,.246,.174,cloth],[.165,.228,.167,cloth],[.276,.24,.176,cloth],
    [.335,.251,.176,cream],[.345,.256,.18,navy],[.444,.275,.178,0x243b4c],
    [.492,.242,.164,saffron],[.537,.142,.136,seal],[.54,0,0]
  ]);
  // Baffled folded hood, insulated collar, front zip and pocket welts.
  b.puff(seal,[0,.44,.122],[.205,.108,.13],12);
  b.puff(0xe65c13,[0,.465,.128],[.207,.099,.138],12);
  b.loft([[.49,.157,.14,0xbf4212],[.533,.183,.16,cloth],[.59,.153,.143,navy],[.59,.11,.11]],12);
  b.loft([[.52,.111,.111,ink],[.683,.109,.106]]);
  b.piping(ink,[0,-.038,-.18],[0,.442,-.183],.009);
  b.piping(ink,[0,.442,-.183],[0,.58,-.147],.009);
  b.piping(cream,[.007,.395,-.186],[.007,.442,-.185],.005);
  for(const s of [-1,1]){
    b.piping(seal,[s*.175,.092,-.117],[s*.142,.23,-.145],.008);
    b.piping(cream,[s*.143,.194,-.148],[s*.14,.223,-.15],.004);
  }
  // The original double-peak patch stitched into the back.
  for(const [a,d] of [[[-.12,.19,.155],[-.046,.28,.181]],[[-.046,.28,.181],[.02,.198,.176]],
    [[.004,.2,.177],[.068,.26,.17]],[[.068,.26,.17],[.12,.198,.155]]]){
    b.piping(cream,a,d,.012);
  }
  b.piping(teal,[-.047,.17,.172],[.041,.17,.172],.007);
  return b.mesh();
}

function helmet(){
  const b=new Shape();
  b.puff(ink,[0,-.033,-.006],[.132,.152,.136],16,8);
  // A separate shell lip, strap keeper, ear cups and face covering.
  b.loft([
    [-.026,.155,.166,black],[-.004,.16,.173,navy],[.057,.162,.178,0x22394b],
    [.102,.154,.172,0x1d3244],[.151,.117,.127,twilight],[.177,.075,.082,twilight],
    [.184,.024,.027,navy],[.185,0,0]
  ],16);
  b.loft([[-.001,.164,.179,0xf2eee3],[.011,.166,.18,0xeee4c9],[.036,.166,.18,0xfffcf4],[.043,.164,.18]],16);
  b.box(ink,[0,.022,.18],[.071,.058,.022]);
  b.box(0x41586b,[0,.021,.194],[.042,.029,.006]);
  b.puff(carbon,[0,-.078,-.084],[.102,.08,.08]);
  for(const s of [-1,1]){
    b.puff(black,[s*.134,-.047,.013],[.032,.073,.064]);
    b.puff(twilight,[s*.153,-.048,.013],[.019,.051,.041]);
    b.piping(black,[s*.06,.162,.077],[s*.084,.144,.101],.009);
    b.piping(black,[s*.087,.146,-.075],[s*.115,.117,-.101],.009);
    b.box(seal,[s*.16,.024,-.027],[.012,.033,.031]);
    for(let j=0;j<3;j++)b.piping(slate,[s*.013,-.092+j*.011,-.163],[s*.055,-.083+j*.011,-.147],.0023);
  }
  // Wrapped mirrored lens, a reflected horizon and a cut-out at the nose.
  const bands=[[-.071,black],[-.058,0xae4711],[-.022,0xf27a14],[-.006,0xffb937],
    [.014,0xffdf82],[.021,0xe97a20],[.049,0xb04020],[.064,black],[.076,ink]];
  const lens=(j,i)=>{
    const a=j/6*1.22;
    const h=bands[i][0]+(i<2?.026*Math.max(0,1-Math.abs(j)*.81):0)-.014*a*a;
    return [.166*Math.sin(a),h,-.205*Math.cos(a)-.011];
  };
  for(let i=0;i<bands.length-1;i++)for(let j=-6;j<6;j++)
    b.face(bands[i][1],lens(j,i),lens(j+1,i),lens(j+1,i+1),lens(j,i+1));
  b.piping(cream,[-.099,.028,-.181],[-.06,.041,-.204],.004);
  b.puff(navy,[0,.079,-.139],[.142,.018,.076]);
  return b.mesh();
}

function glove(s){
  const b=new Shape();
  b.loft([[-.055,.073,.072,ink],[-.031,.076,.073,slate],[-.015,.075,.073,ink],
    [.053,.068,.071,carbon],[.099,.054,.064,black],[.127,.018,.048,black],[.13,0,0]]);
  b.puff(black,[-s*.052,.05,-.049],[.032,.061,.041]);
  b.puff(twilight,[s*.028,.045,.045],[.051,.045,.027]);
  return b.mesh();
}

// Limb templates have unit axial length and real transverse dimensions.
// A single transform stretches each piece between its two joint anchors.
function sleeve(upper){
  const b=new Shape();
  if(upper){
    b.loft([[-.33,0,0,navy],[-.18,.09,.092,navy],[.02,.117,.121,navy],
      [.185,.12,.124,cream],[.229,.12,.125,saffron],[.48,.11,.108,cloth],
      [.71,.101,.099,0xe46016],[.77,.093,.092,seal],[.827,.101,.102,cloth],
      [1,.098,.1,cloth],[1.22,.034,.045,cloth],[1.24,0,0]],10);
  }else{
    b.loft([[-.17,.053,.065,seal],[.015,.1,.1,cloth],[.25,.097,.099,cloth],
      [.345,.1,.1,cream],[.425,.098,.098,cloth],[.65,.094,.094,cloth],
      [.77,.078,.084,0xd04c0f],[.82,.085,.085,ink],[.925,.083,.086,navy],
      [.96,.074,.076,black],[1,.068,.072]],10);
  }
  return b.mesh();
}

function pant(upper){
  const b=new Shape();
  if(upper){
    b.loft([[-.21,.04,.05,ink],[-.1,.125,.132,navy],[.16,.135,.14,navy],[.49,.124,.125,navy],
      [.54,.129,.125,twilight],[.6,.123,.123,navy],[.83,.112,.115,ink],
      [.945,.118,.123,carbon],[1.09,.106,.112,navy],[1.211,.064,.082,navy],[1.24,0,0]],10);
  }else{
    b.loft([[-.19,.041,.045,carbon],[-.04,.111,.118,navy],[.19,.104,.104,navy],
      [.25,.112,.116,twilight],[.48,.106,.103,navy],[.69,.097,.099,carbon],[.74,.11,.106,navy],
      [.82,.113,.109,twilight],[.856,.106,.108,navy],[.922,.108,.111,ink],[.985,.106,.106]],10);
  }
  return b.mesh();
}

function boot(){
  const b=new Shape();
  b.loft([[.002,.067,.135,black,0,-.022],[.012,.081,.162,foam,0,-.019],
    [.029,.083,.16,ink,0,-.018],[.063,.083,.156,black,0,-.018],
    [.101,.079,.135,carbon,0,-.011],[.14,.078,.102,navy,0,.006],
    [.191,.084,.093,ink,0,.031],[.261,.09,.09,black,0,.027],[.265,0,0]],12);
  b.box(slate,[0,.092,-.105],[.146,.017,.043]);
  b.box(ink,[0,.133,-.064],[.16,.027,.039]);
  return b.mesh();
}

function snowboard(){
  const b=new Shape();
  const rows=[[-.832,.011,.11],[-.827,.065,.103],[-.808,.111,.088],[-.785,.138,.066],[-.74,.153,.034],[-.665,.154,.008],[-.586,.151,.002],[-.46,.144,0],[-.3,.136,.004],[0,.129,.01],
    [.3,.136,.004],[.46,.144,0],[.586,.151,.002],[.665,.154,.008],[.74,.153,.034],[.785,.138,.066],[.808,.111,.088],[.827,.065,.103],[.832,.011,.11]];
  const at=([z,w,y],s,h)=>[s*w,y+h,z];
  for(let j=0;j<rows.length-1;j++){
    const a=rows[j],d=rows[j+1];
    const colour=j<4||j>13?teal:j===5||j===12?saffron:j===6||j===11?cream:ink;
    b.face(colour,at(a,-1,.026),at(a,1,.026),at(d,1,.026),at(d,-1,.026));
    b.face(j<5||j>12?cloth:ink,at(a,-1,0),at(a,1,0),at(d,1,0),at(d,-1,0));
    for(const s of [-1,1]){
      b.face(steel,at(a,s,0),at(a,s,.008),at(d,s,.008),at(d,s,0));
      b.face(0x102536,at(a,s,.008),at(a,s,.026),at(d,s,.026),at(d,s,.008));
    }
  }
  b.box(slate,[0,.034,.105],[.174,.009,.155]);
  for(let i=0;i<5;i++)b.box(black,[0,.04,.045+i*.03],[.158,.006,.012]);
  for(const s of [-1,1]){
    b.face(teal,[-.129,.032,s*.415],[.142,.03,s*.45],[.132,.032,s*.391]);
    b.face(ink,[-.146,.031,s*.487],[.032,.028,s*.512],[.145,.03,s*.488]);
    b.face(foam,[-.098,.077,s*.75],[0,.052,s*.692],[.069,.074,s*.747],[0,.069,s*.728]);
  }
  return b.mesh();
}

function binding(){
  const b=new Shape();
  b.box(ink,[0,.021,0],[.182,.035,.275]);
  b.box(slate,[0,.082,.127],[.163,.146,.039]);
  b.box(black,[0,.165,.119],[.143,.128,.03]);
  b.box(teal,[0,.195,.134],[.124,.026,.008]);
  for(const side of [-1,1]){
    b.box(navy,[side*.084,.054,0],[.026,.056,.235]);
    b.piping(black,[side*.087,.07,-.118],[side*.062,.126,-.118],.019);
    b.piping(carbon,[side*.084,.062,.047],[side*.062,.182,-.056],.022);
    b.box(steel,[side*.088,.127,-.02],[.025,.036,.049]);
  }
  b.box(black,[0,.13,-.118],[.146,.034,.046]);
  b.box(slate,[0,.177,-.06],[.156,.04,.047]);
  return b.mesh();
}

export function outfit(){
  const hips=new Shape();
  hips.puff(navy,[0,0,0],[.191,.148,.221],12);
  const legs=[-1,1].map(s=>({s,shin:pant(false),thigh:pant(true),boot:boot(),binding:binding()}));
  const arms=[-1,1].map(s=>({s,upper:sleeve(true),lower:sleeve(false),glove:glove(s)}));
  return {hips:hips.mesh(),torso:jacket(),head:helmet(),board:snowboard(),legs,arms};
}
