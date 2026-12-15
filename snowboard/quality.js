// The setting is a display preference. Device characteristics are only
// consulted in memory. An explicit choice takes priority across rotations.
export function automatic({width,height,cores,memory,coarse,saveData}){
  const short=Math.min(width,height);
  return short<=540||coarse&&short<=820||cores<=4||memory<=4||saveData?'Low':'High';
}

function device(){
  return {width:innerWidth,height:innerHeight,coarse:matchMedia('(pointer:coarse)').matches,
    cores:navigator.hardwareConcurrency,memory:navigator.deviceMemory,saveData:navigator.connection?.saveData};
}

const choices=['Auto','Low','High'];
// Keep the v2 welcome flag and v3 storage contract intact. A private Cache
// Storage entry contains just the graphics choice. put/match never fetch.
const bucket='morzine.graphics.v4';
const key='./index.html';
export async function qualitySetting(getDevice=device,storage=()=>globalThis.caches){
  let mode='Auto',pending=Promise.resolve();
  try{
    const cache=storage();
    if(await cache.has(bucket)){
      const answer=await (await cache.open(bucket)).match(key);
      const value=await answer?.text();
      if(choices.includes(value))mode=value;
    }
  }catch{/* Storage may be unavailable in private browsing. */}
  return {
    get mode(){return mode;},
    get level(){return mode==='Auto'?automatic(getDevice()):mode;},
    set(choice){
      if(!choices.includes(choice))return pending;
      mode=choice;
      // Serialise quick successive taps. Rendering changes synchronously.
      pending=pending.then(async()=>{
        const cache=await storage().open(bucket);
        if(choice==='Auto')await cache.delete(key);
        else await cache.put(key,new Response(choice));
      }).catch(()=>{});
      return pending;
    }
  };
}

export function qualityControls(quality={mode:'Auto'}){
  return `<div class="qualitySetting" role="group" aria-label="Graphics quality">
    <strong>Graphics</strong>
    <div>${choices.map(level=>`<button data-act="quality-${level}" aria-pressed="${quality.mode===level}">${level}</button>`).join('')}</div>
  </div>`;
}
