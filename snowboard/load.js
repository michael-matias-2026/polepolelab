import {files} from './files.js';
import {prepare,readDEM} from './geo.js';
import * as T from './vendor/three.module.min.js';

export function progress(n,description) {
  document.getElementById('progress').value=n;
  document.getElementById('percent').textContent=Math.round(n)+'%';
  if(description) document.getElementById('loadText').textContent=description;
}
export function ready(){
  const loader=document.getElementById('loader');
  progress(100,'Ready');
  loader.style.opacity=0;
  loader.style.pointerEvents='none';
  setTimeout(()=>loader.hidden=true,450);
}
export function failed(err) {
  console.error(err);
  const el=document.getElementById('loader');
  el.hidden=false;
  el.style.opacity=1;
  el.style.pointerEvents='auto';
  const retry=document.getElementById('retry');
  retry.hidden=false;
  retry.onclick=()=>location.reload();
  document.getElementById('loadText').textContent=err.message.includes('WebGL')?
    'This mountain needs WebGL 2. Try a browser with graphics acceleration.':
    'The mountain could not load. Check your connection and try again.';
  document.getElementById('progress').hidden=true;
  document.getElementById('percent').hidden=true;
}
export const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
export async function load() {
  const size=Object.values(files).reduce((a,b)=>a+b,0);
  let loaded=0;
  const bytes={};
  await Promise.all(Object.entries(files).map(async ([name,length])=>{
    const response=await fetch('./data/'+name);
    if(!response.ok)throw Error('Missing '+name);
    const reader=response.body.getReader();
    const data=new Uint8Array(length);
    let at=0;
    while(true) {
      const {done,value}=await reader.read();
      if(done)break;
      data.set(value,at);
      at+=value.length;
      loaded+=value.length;
      progress(loaded/size*76);
    }
    if(at!==length) throw Error('Incomplete file '+name);
    bytes[name]=data;
  }));
  progress(77,'Reading elevation');
  await nextFrame();
  const img=new Image();
  const url=URL.createObjectURL(new Blob([bytes['winter.jpg']],{type:'image/jpeg'}));
  img.src=url;
  const world=prepare(JSON.parse(new TextDecoder().decode(bytes['mountain.json'])),readDEM(bytes['height.bin']));
  world.day=JSON.parse(new TextDecoder().decode(bytes['day.json']));
  await img.decode();
  URL.revokeObjectURL(url);
  return {world,trees:bytes['trees.bin'].buffer,town:bytes['town.bin'].buffer,texture:new T.Texture(img)};
}
