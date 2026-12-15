import * as T from './vendor/three.module.min.js';
import {surface} from './simulation.js';
import {clamp} from './geo.js';
import {outfit} from './outfit.js';
import {boardFrame} from './pose.js';
import {powder} from './powder.js';
import {silhouette} from './silhouette.js';

const v=(...p)=>new T.Vector3(...p);
const up=v(0,1,0);
const on=(body,point)=>point.applyQuaternion(body.quaternion).add(body.position);

// Limbs are built along local +Y. Bend the joint towards a specified pole,
// in the plane perpendicular to the hip-to-ankle or shoulder-to-wrist axis.
function span(mesh,a,b){
  const axis=b.clone().sub(a);
  mesh.position.copy(a);
  mesh.scale.y=axis.length();
  mesh.quaternion.setFromUnitVectors(up,axis.normalize());
}
function joint(a,b,pole,len){
  const axis=b.clone().sub(a);
  const reach=Math.sqrt(Math.max(.001,len*len-axis.lengthSq()*.25));
  axis.normalize();
  pole.addScaledVector(axis,-axis.dot(pole)).normalize();
  return a.clone().lerp(b,.5).addScaledVector(pole,reach);
}

function avatar(view){
  const root=new T.Group();
  const {hips,head,board,torso,legs,arms}=outfit();
  const shade=silhouette(root);
  root.add(hips,board,torso);
  torso.add(head);
  head.position.set(0,.676,-.025);
  for(const {s,shin,thigh,boot,binding} of legs){
    root.add(shin,thigh,boot);
    board.add(binding);
    binding.position.set(0,.03,.287*s);
    binding.rotation.y=Math.PI/2+s*(s<0?.25:.14);
  }
  for(const {upper,lower,glove} of arms)root.add(upper,lower,glove);
  root.visible=false;
  view.scene.add(root);

  function body(ground,grounded,deck){
    shade.start(ground,grounded);
    const neck=on(torso,head.position.clone());
    shade.stroke(hips.position,on(torso,v(0,.41,0)),.216,.6,.112);
    shade.stroke(neck,on(torso,v(0,.49,0)),.145,.53,.112);
    shade.stroke(neck,neck,.174,.56,.117);
    const a=on(board,v(0,0,-.726)),b=on(board,v(0,0,.726));
    shade.stroke(a,b,.137,deck?.89:.48,deck?.059:.107);
    if(deck){
      // Soft contact directly below the base, on the low side of the roll.
      const edge=clamp(-board.rotation.z*6,-1,1)*.112;
      const tip=z=>on(board,v(edge,0,z));
      shade.stroke(tip(-.685),tip(.685),.137,.94,.081,true);
      shade.stroke(tip(-.638),tip(.638),.176,.58,.174,true);
    }
  }
  function leg({shin,thigh,boot},hip,pole){
    const ankle=on(boot,v(0,.158,.024));
    const knee=joint(hip,ankle,pole,.393);
    span(thigh,hip,knee);
    span(shin,knee,ankle);
    shade.stroke(hip,knee,.119);
    shade.stroke(knee,ankle,.11);
    shade.stroke(on(boot,v(0,0,-.108)),on(boot,v(0,0,.069)),.081,.87,.053);
  }
  function arm({s,upper,lower,glove},hand,pole){
    const start=on(torso,v(s*.227,.438,0));
    const delta=hand.clone().sub(start);
    if(delta.length()>.574)hand.copy(start).addScaledVector(delta,.574/delta.length());
    const elbow=joint(start,hand,pole,.302);
    span(upper,start,elbow);
    span(lower,elbow,hand);
    glove.position.copy(hand);
    glove.quaternion.copy(lower.quaternion);
    shade.stroke(start,elbow,.108);
    shade.stroke(elbow,hand,.097);
    shade.stroke(hand,on(glove,v(0,.088,0)),.078);
  }
  return {root,hips,head,board,torso,legs,arms,body,leg,arm};
}

export function createRider(view){
  const rig=avatar(view);
  const {root,hips,head,board,torso,legs,arms}=rig;
  const fx=powder(view,root);
  const sun=new T.DirectionalLight(0xffefd7,2.38);
  sun.position.set(-7.9,5.6,2.5);
  view.scene.add(sun,new T.HemisphereLight(0xf4f9ff,0xd3e7ff,1.97));

  function update(run,p,dir){
    const ground=(x,z)=>surface(run.height,x,z);
    const frame=boardFrame(run,p,ground,run.surfaceLift||run.stationary?dir:null);
    const {pose,right,forward}=frame;
    const {toes,turn,heel,toe,roll,height,hipX,hipY,twist,bodyRoll,pitch,standing,speed}=pose;
    root.position.set(p.x,p.y+.008,p.z);
    root.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(
      v().copy(right),v().copy(frame.up),v().copy(forward).negate()));
    board.rotation.z=roll;
    board.position.y=height;
    hips.position.set(hipX,hipY,standing?0:-.044-speed*.022);
    hips.rotation.set(0,.24*turn,-.27*pose.lean,'ZYX');
    torso.position.copy(hips.position);
    torso.rotation.set(-pitch,twist,bodyRoll,'ZYX');
    head.rotation.set(.058,-twist-.126*turn-.15*toes,-bodyRoll*.34,'XYZ');
    rig.body(ground,true,true);
    for(const a of legs){
      const {s,binding,boot}=a;
      binding.rotation.y=-toes*(Math.PI/2+s*(s<0?.25:.14));
      boot.position.copy(on(board,v(0,.065,s*.287)));
      boot.quaternion.multiplyQuaternions(board.quaternion,binding.quaternion);
      const hip=on(hips,v(0,-.013,s*.115));
      rig.leg(a,hip,v(toes,0,s*.26-.08));
    }
    for(const a of arms){
      // The leading arm reaches down the line. The trailing arm sits a
      // little farther uphill, opening on the loaded edge for balance.
      const along=a.s*toes;
      const front=along<0;
      const swing=standing?0:.027*Math.sin(run.s*.37+along);
      const reach=standing?.38:front?.56+heel*.148:.47+toe*.193;
      const palm=standing?toes*.16:front?-toes*.098+turn*.196:toes*(.382+.56*toe)-turn*.105;
      const hand=v(hipX+palm,hipY+(standing?-.045:front?.035-.163*toe+.131*heel:
        .032+.058*heel+.052*toe)+swing,hips.position.z+along*reach);
      rig.arm(a,hand,v(-toes*.45,.09,along));
    }
    if(!standing)fx.draw(run.motion);
  }
  return {root,update,fx,rig};
}

// Reuse the same jacket, helmet and board when walking and on a lift. The
// board transfers from under the arm to the footrest or bindings as needed.
export function createTraveller(view){
  const rig=avatar(view);
  const {root,hips,head,board,torso,legs,arms}=rig;
  const ground=(x,z)=>surface(view.world.height,x,z);
  function update(p,dir,{motion=0,speed=0,chair=0,strap=0,grounded=true,pitch=0}={}){
    root.visible=true;
    root.position.set(p.x,p.y+.008,p.z);
    root.rotation.y=Math.atan2(-dir.x,-dir.z);
    const stride=Math.sin(motion*7.4)*speed;
    const settle=clamp(strap*1.78,0,1);
    const bend=Math.sin(strap*Math.PI);
    const carry=1-Math.max(chair,settle);
    const waist=.917-.041*stride*stride-.174*chair-.382*bend;
    hips.position.set(.03*stride+.142*bend,waist,0);
    hips.rotation.y=.095*stride+1.37*settle;
    torso.position.copy(hips.position);
    torso.rotation.set(-.055-.096*speed-1.024*bend,.12*stride+1.07*settle,-.038*stride,'YXZ');
    head.rotation.set(-.267*bend,-.115*stride-.736*settle+.1*chair,0);
    board.position.set(.358*carry,.023+.044*chair+carry*(.887-.03*stride*stride),-.045*carry-.506*chair);
    board.rotation.set(.167*carry+.057*stride,-1.368*chair,-1.62*carry,'YXZ');
    rig.body(ground,grounded,settle===1);
    for(const a of legs){
      const {s,boot}=a,step=s*stride;
      // Right foot stays in the lead binding on a chair. The free back
      // boot is on the textured stomp pad, just ahead of its binding.
      const station=s<0?-.287:.105;
      const z=.287*step+(-.506+Math.cos(1.368)*station)*chair+s*.287*settle;
      const lift=Math.max(0,Math.cos(motion*7.4)*s)*.158*speed;
      boot.position.set(-s*.115*carry-Math.sin(1.368)*station*chair,.006+lift+z*Math.tan(pitch)+
        (s<0?.126:.106)*chair+.082*settle,z);
      boot.rotation.set(-pitch+.22*lift,s*.08*carry+(s<0?-.047:.135)*chair+a.binding.rotation.y*settle,0);
      rig.leg(a,on(hips,v(-s*.114,-.01,0)),v(-.96*settle,0,-1+settle*.84));
    }
    for(const a of arms){
      const s=a.s,carrying=s===1?carry:0;
      const hand=v(s*(.29+.117*carrying)-.38*bend,waist-.041+.014*s*stride,
        -.137-.245*s*stride*(1-carrying));
      hand.y+=.057*carrying+.189*chair-.326*bend;
      hand.z-=.339*chair+.036*carrying+.18*s*settle;
      if(settle){
        const glove=s<0?v(-.118,.23,.287):v(-.217,.285,-.294);
        const reach=clamp(bend*1.17,0,1);
        hand.lerp(glove,reach*reach);
      }
      rig.arm(a,hand,v(s*.521,0,1));
    }
  }
  return {root,update,rig};
}
