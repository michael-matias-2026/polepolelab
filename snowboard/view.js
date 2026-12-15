import * as T from './vendor/three.module.min.js';
import {sky,terrain,grainTexture} from './terrain.js';
import {bridges,solidMaterial,cables} from './scenery.js';
import {forest} from './woods.js';
import {chalets} from './chalets.js';
import {localShadows} from './shade.js';
import {aspects} from './snow.js';
import {qualitySetting} from './quality.js';
import {progress,nextFrame} from './load.js';

export async function createView({world,trees,town,texture}){
  const quality=await qualitySetting();
  const canvas=document.getElementById('terrain');
  const renderer=new T.WebGLRenderer({canvas,antialias:devicePixelRatio<1.6,alpha:false,powerPreference:'high-performance'});
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(44,1,6,35000);
  const atmos={detail:{value:1},haze:{value:.000086},edgeFade:{value:1},morning:{value:0}};
  const noise=grainTexture();
  atmos.aspectMap={value:aspects(world.height)};
  const shadows=localShadows(world,scene,atmos);
  sky(scene,noise,atmos.morning);
  progress(82,'Shaping the terrain');await nextFrame();
  const ground=terrain(scene,world,texture,noise,atmos);
  const solid=solidMaterial(atmos,true);
  progress(87,'Planting forests');await nextFrame();
  const woods=forest(scene,world,trees,atmos);
  progress(91,'Building villages');await nextFrame();
  const houses=chalets(scene,world,town,atmos,noise);
  bridges(scene,world,solid);
  const wires=cables(scene,world,solid);
  let low;
  function resize(){
    low=quality.level==='Low';
    atmos.detail.value=low?0:1;
    camera.aspect=innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(low?1.5:2,devicePixelRatio,Math.sqrt((low?1120000:2350000)/(innerWidth*innerHeight))));
    renderer.setSize(innerWidth,innerHeight,false);
  }
  resize();
  function look(position,target,fov=44,near=4,offsetX=0,offsetY=0){
    camera.position.copy(position);
    camera.near=near;
    camera.fov=fov;
    camera.lookAt(target.x,target.y,target.z);
    camera.setViewOffset(innerWidth,innerHeight,-offsetX,-offsetY,innerWidth,innerHeight);
    camera.updateMatrixWorld();
  }
  // Keep the command queue short on slow GPUs. Input remains responsive even
  // if the previous frame takes longer than one display refresh.
  const gl=renderer.getContext();
  let fence=null;
  function busy(){
    if(!fence)return false;
    if(gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED)return true;
    gl.deleteSync(fence);
    fence=null;
    return false;
  }
  canvas.addEventListener('webglcontextlost',()=>fence=null);
  function draw(mode='home',showAreas=false) {
    const home=mode==='home';
    const map=mode==='map';
    atmos.haze.value=home ? .000095 : map ? .000045 : .000107;
    atmos.edgeFade.value=home ? 1 : map ? 1.33 : .83;
    shadows(camera,woods,low);
    ground(camera,showAreas);
    woods.update(camera,low);
    houses.update(camera,low);
    renderer.render(scene,camera);
    fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    gl.flush();
  }
  return {busy,quality,woods,winter:texture,scene,renderer,canvas,camera,atmos,noise,wires,world,resize,look,draw};
}
