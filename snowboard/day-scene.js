import * as T from './vendor/three.module.min.js';
import {clearPath} from './scenery.js';
import {createTraveller} from './rider.js';
import {clamp, mix, tangent} from './geo.js';
import {surface} from './simulation.js';
import {compact,reduceMotion} from './orbit.js';

const vector=p=>new T.Vector3(p.x,p.y,p.z);
const up=new T.Vector3(0,1,0);

// The normal piste view, course and vehicle are owned by Player. Keep the
// same scene at a decision, just stop the board and make space for the signs.
export class DayScene {
  constructor(app){
    this.view=app.view;
    this.player=app.player;
    this.traveller=createTraveller(this.view);
    this.rest={height:app.world.height,carve:0,speed:0,s:0,motion:0,stationary:true};
  }
  clear(){
    this.traveller.root.visible=false;
    this.player.cleanup();
    this.player.run=this.player.mode=null;
    this.view.atmos.morning.value=0;
    this.run=null;
    this.shot=null;
    this.lastLook=null;
    clearPath(this.view.scene,null);
  }
  hotel(){
    const {hotel,access,height}=this.view.world;
    this.view.atmos.morning.value=1;
    const goal=access.find(a=>a.lift.name==='Pléney').lift.start;
    const heading=vector(goal).sub(vector(hotel)).setY(0).normalize();
    const eye=vector(hotel).addScaledVector(heading,-102);
    eye.y=Math.max(eye.y,height(eye.x,eye.z))+74;
    const target=vector(hotel).addScaledVector(heading,47);
    target.y+=12;
    this.view.look(eye,target,compact()?60:51,1,compact()?0:-innerWidth*.15,compact()?-innerHeight*.19:0);
    const tag=document.getElementById('dayHomePin');
    if(tag){
      const point=vector(hotel).addScaledVector(up,10).project(this.view.camera);
      tag.style.transform='translate('+((1+point.x)*innerWidth/2)+'px,'+((1-point.y)*innerHeight/2)+'px) translate(-50%,calc(-100% - 24px))';
    }
  }
  prepare({run,leg}){
    if(run===this.run)return;
    this.run=run;
    this.player.prepare(run.walk?'walk':leg.kind,run,true);
    this.easeTime=0;
    this.fromLook=this.lastLook;
  }
  update(game,dt){
    const {run,leg,phase}=game;
    const {player,view,traveller}=this;
    view.atmos.morning.value=clamp(1-game.seconds/3800,0,1);
    this.prepare(game);
    if(game.complete&&player.tilt)player.disableTilt();
    player.lines=document.getElementById('speedLines');
    const sight=phase==='junction'||phase==='strap';
    const inLift=['board','lift','unload'].includes(phase);
    const riding=phase==='ride'||phase==='lift'&&run.surfaceLift;
    const shot=riding?'ride':inLift?'carrier':phase;
    if(this.shot!==shot){
      this.shot=shot;
      this.easeTime=0;
      this.fromLook=this.lastLook;
    }
    if(player.vehicle)player.vehicle.group.visible=inLift;
    traveller.root.visible=false;
    player.rider.root.visible=riding;
    const p=game.position(),narrow=compact();
    let dir=game.facing;
    if(!sight&&!game.complete)dir=tangent(run.line,run.s,run.f.lift?38:9);
    const forward=new T.Vector3(dir.x,0,dir.z).normalize();
    const right=forward.clone().cross(up);
    const point=vector(p);
    if(riding){
      player.placeCamera(p,dt);
    }else{
      player.rider.fx.contact(game,p);
      const chair=run.f.lift==='chair_lift';
      const boarding=phase==='board'?game.progress:phase==='unload'?1-game.progress:1;
      const strapping=phase==='strap';
      const onBoard=phase==='junction'&&!run.walk&&!(leg.kind==='lift'&&leg.down);
      const walking=phase==='walk'||phase==='transfer';
      let pitch=clamp(dir.slope||0,-.4,.42);
      if(inLift){
        player.vehicle?.update(run.position(),forward,false);
        pitch=0;
      }
      if(onBoard){
        player.rider.root.visible=true;
        player.rider.update(this.rest,p,forward);
      }else{
        traveller.update(p,dir,{
          motion:walking?run.motion:game.time,
          speed:walking&&run.speed?1:inLift&&phase!=='lift'?.52:0,
          chair:inLift&&chair?boarding:0,strap:strapping?game.progress:0,
          pitch:walking?pitch:0,grounded:!inLift||phase==='unload'&&boarding<.13
        });
      }
      // A three-quarter view from in front of a chair shows the seated
      // rider, footrest and valley, clear of the row of backrests.
      const back=inLift?(chair?-6.1:narrow?8.6:8.1):sight&&narrow?9.8:sight?7.3:narrow?5.2:4.15;
      const side=inLift?(chair?3.05:1.75):sight?0:-.43;
      const eye=point.clone().addScaledVector(forward,-back).addScaledVector(right,side);
      const target=point.clone().addScaledVector(forward,inLift?0:sight?1.3:2.55);
      eye.y+=inLift?(chair?2.12:1.55):sight?2.7:2.12+back*pitch;
      eye.y=Math.max(eye.y,surface(view.world.height,eye.x,eye.z)+1.55);
      target.y+=inLift?(chair?1.3:1.48):sight?1.05:.86-2.55*pitch;
      const offsetX=game.atSigns&&!narrow?-innerWidth*.145:0;
      const offsetY=narrow?-innerHeight*(game.atSigns?.095:walking?.022:0):0;
      view.look(eye,target,inLift?(narrow?66:54):narrow?61:54,.12,offsetX,offsetY);
    }
    // Interpolate offsets, not positions. The rider keeps moving during a
    // change of camera and remains the centre of rotation on a hairpin.
    const camera=view.camera;
    const offset=camera.position.clone().sub(point);
    const yaw=Math.atan2(offset.x,offset.z);
    const radius=Math.hypot(offset.x,offset.z);
    const look={yaw,radius,height:offset.y,rotation:camera.quaternion.clone(),fov:camera.fov,
      x:camera.view.offsetX,y:camera.view.offsetY};
    this.easeTime+=dt;
    if(this.fromLook&&this.easeTime<.62&&!reduceMotion()){
      const start=this.fromLook;
      const f=clamp(this.easeTime/.62,0,1),t=f*f*(3-2*f);
      const angle=Math.atan2(Math.sin(yaw-start.yaw),Math.cos(yaw-start.yaw));
      const heading=start.yaw+angle*t,d=mix(start.radius,radius,t);
      camera.position.set(p.x+d*Math.sin(heading),p.y+mix(start.height,offset.y,t),p.z+d*Math.cos(heading));
      camera.position.y=Math.max(camera.position.y,view.world.height(camera.position.x,camera.position.z)+1.3);
      camera.quaternion.slerpQuaternions(start.rotation,look.rotation,t);
      camera.fov=mix(start.fov,look.fov,t);
      camera.setViewOffset(innerWidth,innerHeight,mix(start.x,look.x,t),mix(start.y,look.y,t),innerWidth,innerHeight);
      camera.updateMatrixWorld();
    }
    this.lastLook=look;
  }
}
