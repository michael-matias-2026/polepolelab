import * as T from './vendor/three.module.min.js';
import {Batch,solidMaterial} from './scenery.js';

// The existing Pléney vehicle, in the same local metres and with the same
// hanger. Bevelled corners and seals catch the sky around the tinted panes.
function enclosedCabin(b,bar){
  const rubber=0x172b38,aluminium=0x8199a4;
  function ring(y,w,d,r){
    return [[w-r,d],[-w+r,d],[-w,d-r],[-w,-d+r],[-w+r,-d],[w-r,-d],[w,-d+r],[w,d-r]]
      .map(([x,z])=>[x,y,z]);
  }
  const shell=[
    [-3.94,1.08,.96,.29,0x263645],[-3.83,1.16,1.075,.28,0x0d2332],
    [-3.74,1.21,1.136,.23,0xba4b14],[-3.62,1.256,1.19,.224,0xed782e],
    [-3.17,1.265,1.19,.225,0xff963a],[-3.136,1.27,1.192,.229,0x852f14],
    [-3.106,1.266,1.19,.231,rubber],[-1.808,1.235,1.168,.205,0x526372],
    [-1.77,1.222,1.156,.193,0x162d3f],[-1.705,1.236,1.171,.207,0xeb762d],
    [-1.553,1.236,1.171,.207,0xffa55c],[-1.512,1.237,1.172,.208,rubber],
    [-1.463,1.209,1.144,.203,0xacbfcb],[-1.41,1.144,1.082,.182,0xe3ecf1],
    [-1.375,1.03,.96,.18,0xedf2f6]
  ];
  let last;
  for(const [y,w,d,r,color] of shell){
    const row=ring(y,w,d,r);
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      if(!last)b.face(rubber,row[i],row[j],[0,y,0]);
      else{
        const amount=[.97,1.09,.86,.81,.94,1.01,.71,.83][i];
        const shade=c=>Math.min(255,c*amount)|0;
        const tint=(shade(last.color>>16)<<16)|(shade((last.color>>8)&255)<<8)|shade(last.color&255);
        b.face(tint,last.row[i],last.row[j],row[j],row[i]);
      }
    }
    last={row,color};
  }
  for(let i=0;i<8;i++)b.face(0xe4eff1,last.row[i],last.row[(i+1)%8],[0,-1.375,0]);
  for(const sign of [-1,1]){
    // Ridge reflection continues across the frame of the two panes.
    for(const front of [true,false]){
      const pane=(u,y,o=0)=>{
        const t=(y+3.106)/1.298;
        const depth=front?1.19-.022*t:1.266-.031*t;
        return front?[u,y,sign*(depth+.009+o)]:[sign*(depth+.009+o),y,u];
      };
      const span=front?.971:.897;
      for(const side of [-1,1]){
        const a=.046*side,d=span*side;
        const band=(c,y,h,o=0)=>b.face(c,pane(a,y,o),pane(d,y,o),pane(d,y+h,o),pane(a,y+h,o));
        band(front?0x628ca3:0x436681,-3.009,1.117);
        band(front?0x8db4c5:0x6789a6,-2.14,.243,.002);
        band(front?0xc2d7de:0x91aec6,-2.14,.037,.005);
        for(let i=0;i<9;i++){
          const crest=j=>[a+(d-a)*j/9,-2.49-.094*Math.cos(j*.81)+.059*Math.sin(j*2.35)];
          const [u,h]=crest(i),[v,k]=crest(i+1);
          b.face(front?0x344c61:0x25394d,pane(u,-3.009,.004),pane(v,-3.009,.004),
            pane(v,k,.004),pane(u,h,.004));
          b.face(front?0x7094a8:0x4c6984,pane(u,h-.044,.009),pane(v,k-.09,.009),
            pane(v,k,.009),pane(u,h,.009));
        }
        band(rubber,-2.224,.022,.015);
        band(aluminium,-2.202,.028,.015);
        band(0x687d8c,-3.034,.029,.015);
      }
    }
    // Door meeting strip, running boards, bumpers and small ventilation slots.
    bar(1.269*sign,-3.682,0,.042,.56,.052,rubber);
    for(const s of [-1,1]){
      bar(1.271*sign,-3.46,.133*s,.04,.16,.039,0x394656);
      bar(1.275*sign,-3.652,.526*s,.05,.077,.889,0xece7d9);
      bar(.88*s,-3.785,sign*1.155,.187,.134,.072,rubber);
      bar(.913*s,-3.774,sign*1.195,.089,.092,.032,0xb8c3c0);
    }
    for(let i=0;i<5;i++)bar(0,-3.533+i*.044,sign*1.195,.48,.015,.029,0x98431e);
    bar(.708*sign,-4.004,0,.106,.129,1.66,0x263849);
    bar(0,-4.03,.714*sign,1.639,.113,.11,rubber);
  }
  for(let i=0;i<6;i++)bar(0,-3.961,i*.186-.47,1.222,.059,.084,0x455b67);
}


function cabinBody(kind,occupied){
  const b=new Batch();
  const bar=(x,y,z,w,h,d,color)=>b.block(x,y,z,w,h,d,0,color,0,-.01);
  const metal=0x516575,dark=0x172a36,trim=0xf0f0e9,glass=0x477793,amber=0xde7530;
  if(kind==='gondola'||kind==='cable_car'){
    bar(0,-.05,0,.2,.17,1.35,dark);
    bar(0,-1.34,0,.16,1.26,.22,metal);
    bar(0,-1.35,0,1.2,.12,1.32,metal);
    for(const s of [-1,1]){
      bar(.161*s,-.257,0,.104,.354,.354,dark);
      bar(.223*s,-.205,0,.046,.16,.239,0xb0bec5);
      bar(0,-1.379,.367*s,1.429,.088,.12,dark);
      bar(.36*s,-1.262,0,.119,.14,.705,0x7b8998);
      bar(.458*s,-1.237,0,.032,.092,.56,trim);
    }
    if(!occupied){
      enclosedCabin(b,bar);
      return b;
    }
    bar(0,-3.93,0,2.38,.26,2.29,dark);
    bar(0,-3.7,0,2.52,.09,2.38,amber);
    // Cutaway at the rear for the chase camera. Open the sight line
    // through the front, framed by the doors and corner pillars.
    for(const s of [-1,1]){
      for(const z of [-1.12,1.12])bar(1.165*s,-3.64,z,.116,1.93,.115,dark);
      bar(1.18*s,-3.67,0,.14,.56,2.34,amber);
      bar(.79*s,-3.43,-.63,.67,.23,.54,dark);
      bar(0,-1.85,s*1.14,2.4,.13,.08,dark);
    }
    bar(0,-3.26,-1.14,.074,1.35,.067,dark);
    bar(0,-2.83,-1.14,2.38,.05,.05,metal);
    // Grooved nonslip floor, padded side seats and the existing cutaway.
    bar(0,-3.69,0,2.35,.087,2.3,dark);
    for(let i=-6;i<=6;i++)bar(i*.167,-3.603,0,.117,.006,2.21,0x354956);
    for(const s of [-1,1]){
      bar(.806*s,-3.204,-.62,.61,.094,.515,0x455b67);
      bar(1.081*s,-3.14,-.61,.11,.41,.517,0x273b4a);
      bar(.97*s,-2.613,-1.089,.066,.646,.041,0xc0ccd3);
      bar(1.166*s,-3.604,1.19,.128,.597,.056,0xd36527);
    }
    bar(0,-3.66,-1.09,2.36,.51,.14,amber);
    bar(0,-3.67,1.12,2.4,.18,.11,amber);
    bar(0,-3.51,1.12,2.39,.055,.12,trim);
    bar(0,-1.73,0,2.53,.21,2.38,amber);
    bar(0,-1.52,0,2.48,.13,2.34,trim);
    for(const sign of [-1,1]){
      const z=1.179*sign;
      if(sign<0)bar(0,-2.15,z+.035*sign,2.21,.04,.021,trim);
      for(const k of [-.561,.561]){
        bar(sign*1.243,-2.91,k,.038,1.12,.984,glass);
        bar(sign*1.264,-2.37,k,.02,.4,.984,0x93afbb);
      }
      bar(1.266*sign,-3.54,0,.06,.10,2.18,trim);
    }
  }else if(kind==='chair_lift'){
    bar(0,-.10,0,.19,.18,.84,metal);
    bar(0,-1.89,0,.10,1.85,.13,metal);
    bar(0,-1.92,0,4,.09,.13,metal);
    bar(0,-2.69,.06,4.1,.88,.14,metal);
    bar(0,-2.09,.06,4.14,.11,.21,trim);
    bar(0,-2.72,.08,4.15,.095,.24,amber);
    for(const x of [-1.6,-.8,0,.8,1.6]){
      bar(x,-2.6,.02,.74,.70,.2,0x465b68);
      bar(x,-2.69,-.36,.74,.16,.71,dark);
      bar(x,-2.61,.14,.735,.46,.046,0x6889a2);
      bar(x,-2.35,.17,.535,.083,.05,0xc0d9e8);
    }
    for(const x of [-2,2])bar(x,-2.74,-.32,.08,.51,.73,metal);
    bar(0,-2.42,-.75,4.13,.098,.098,trim);
    if(occupied){
      for(const x of [-1.6,-.8,0,.8,1.6]){
        bar(x,-3.18,-.83,.56,.05,.28,metal);
        bar(x-.28,-3.18,-.75,.046,.83,.052,dark);
      }
    }
  }else if(kind==='platter'||kind==='drag_lift'||kind==='t-bar'||kind==='rope_tow'){
    bar(0,-2.05,0,.045,2.08,.045,metal);
    bar(0,-2.11,0,.57,.11,.21,amber);
  }
  return b;
}

export function liftVehicle(view,run){
  const group=new T.Group();
  const body=cabinBody(run.f.lift,run.journey);
  if(!body.idx.length)return;
  const carrier=body.add(group,solidMaterial(view.atmos));
  view.scene.add(group);
  const cable=!!run.f.wire;
  function update(p,f,first){
    // Offset to the uphill side of the twin cable. The other side carries
    // small reference cabins to make the separation and direction legible.
    const lane=cable?2.25:0;
    carrier.visible=!first;
    carrier.position.set(p.x-f.z*lane,p.y+(cable?0:3.1),p.z+f.x*lane);
    carrier.rotation.y=Math.atan2(-f.x,-f.z);
    carrier.rotation.z=run.journey?0:.013*Math.sin(run.elapsed*.75);
    carrier.matrixAutoUpdate=true;
  }
  return {group,update};
}
