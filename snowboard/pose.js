import {clamp,tangent} from './geo.js';

// Looking along the board from tail to nose, +X is right and -Z is forward.
// Right foot forward (the original model) faces left. A positive carve always
// turns right, and therefore loads the heel on goofy and the toe on regular.
export const defaultStance='goofy';
export function ridePose(run,stance=defaultStance){
  const standing=!!(run.stationary||run.surfaceLift);
  const toes=stance==='regular'?1:-1;
  const turn=standing?0:clamp(run.carve,-1,1);
  const strength=Math.abs(turn);
  const speed=standing?0:clamp(run.speed/18,0,1);
  const heel=Math.max(0,-toes*turn),toe=Math.max(0,toes*turn);
  const roll=-turn*(.33+.36*speed);
  const lean=turn*(.27+.38*speed);
  const bounce=(.008+.009*speed)*Math.sin(run.s*.69)*(1-strength*.8);
  const waist=standing?.885:.823-.112*speed-.089*heel-.036*toe+bounce;
  const height=.144*Math.abs(Math.sin(roll));
  const hipX=-toes*(.067+.053*heel)+Math.sin(lean)*.87;
  const hipY=waist*Math.cos(lean)+height;
  const pitch=standing?.045:.123+.116*speed+.042*heel-.075*toe;
  // Face along the line with the front shoulder, let the hips finish the
  // turn underneath. Heelside sits deeper, toeside drives the shins forward.
  const twist=-toes*(standing?1.12:1.04+.095*speed)+.29*turn;
  const bodyRoll=-lean*(.779+.121*toe-.058*heel);
  return {toes,turn,heel,toe,strength,speed,standing,roll,lean,twist,bodyRoll,pitch,
    edge:turn===0?'flat':heel?'heel':'toe',height,hipX,hipY,
    yaw:standing?(run.surfaceLift?0:-.37*toes):.72*turn-.196*toes*(1-strength*strength)};
}

// Board basis projected onto the DEM normal. Used by the mesh and the mark
// left by its loaded edge. It is independent of chase-camera lag and FOV.
export function boardFrame(run,p,ground,heading){
  const dir=heading||tangent(run.line,run.s+2,10);
  const f=Math.hypot(dir.x,dir.z)>.001?dir:{x:0,z:-1};
  const pose=ridePose(run,run.stance);
  const nx=ground(p.x-.5,p.z)-ground(p.x+.5,p.z);
  const nz=ground(p.x,p.z-.5)-ground(p.x,p.z+.5);
  const n=Math.hypot(nx,1,nz),c=Math.cos(pose.yaw),s=Math.sin(pose.yaw);
  const dx=f.x*c-f.z*s,dz=f.z*c+f.x*s;
  const dy=-nx*dx-nz*dz;
  const len=Math.hypot(dx,dy,dz)||1;
  const forward={x:dx/len,y:dy/len,z:dz/len};
  const up={x:nx/n,y:1/n,z:nz/n};
  const right={x:forward.y*up.z-forward.z*up.y,
    y:forward.z*up.x-forward.x*up.z,z:forward.x*up.y-forward.y*up.x};
  return {pose,up,right,forward};
}

export function chase(run,narrow,reduced){
  const calm=run.pace==='Chill'||reduced;
  const fast=run.pace==='Fast';
  const rush=calm?0:clamp((run.speed-4)/15,0,1);
  const zoom=rush*(fast?10.3:7.3);
  const vibration=fast&&!reduced?clamp((run.speed-14.2)/5.5,0,1)**2:0;
  const t=run.motion;
  return {back:(narrow?3.92:3.64)+(calm?.14:0),height:(narrow?1.72:1.68)+(calm?.14:0),
    fov:(narrow?61:57)+zoom,
    shakeX:vibration*(.006*Math.sin(t*23.2)+.004*Math.sin(t*33.1)),
    shakeY:vibration*(.007*Math.sin(t*21.4)+.003*Math.cos(t*39.7))};
}
