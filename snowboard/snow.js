import * as T from './vendor/three.module.min.js';
import {W,H,clamp} from './geo.js';

// Smooth illumination, separate from the height grid. Sampling the DEM on
// either side of a texel removes the facets along its triangle diagonals.
export function aspects(height){
  const w=850,h=500,data=new Uint8Array(w*h*2);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=((i+.5)/w-.5)*W,z=((j+.5)/h-.5)*H;
    const dx=height(x-11,z)-height(x+11,z);
    const dz=height(x,z-11)-height(x,z+11);
    const k=2*(j*w+i);
    data[k]=clamp(Math.round(128+dx*5),0,255);
    data[k+1]=clamp(Math.round(128+dz*5),0,255);
  }
  const tex=new T.DataTexture(data,w,h,T.RGFormat);
  tex.magFilter=tex.minFilter=T.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

// Terrain and course use identical, world-locked samples. The walk blends
// out across both ends as well as both sides, including the first footprint.
export const winter=`
  uniform sampler2D winterMap,noiseMap,aspectMap,castField;
  uniform vec3 castOrigin;
  uniform float detail;
  vec2 groundUV(vec2 p){return p/vec2(${W},${H})+.5;}
  float shadows(vec2 p){
    vec2 local=(p-castOrigin.xy)*castOrigin.z;
    float t=max(abs(local.x),abs(local.y));
    if(castOrigin.z==0.||t>=.50)return 0.;
    return texture2D(castField,local+.5).a*(1.-smoothstep(.31,.5,t));
  }
  float solar(vec2 uv){
    vec2 slant=(texture2D(aspectMap,uv).rg-.502)*2.32;
    vec3 n=normalize(vec3(slant.x,1.,slant.y));
    return smoothstep(-.075,.94,dot(n,vec3(-.79,.56,.25)));
  }
  vec3 litSnow(float light,float shadowMask){
    float sun=light*(1.-shadowMask*.89);
    return mix(vec3(.579,.692,.821),vec3(.982,.971,.935),sun)
      -vec3(.072,.054,.029)*shadowMask;
  }
  float drift(vec2 p,float d){
    vec2 q=mat2(.8,.6,-.6,.8)*p;
    float soft=texture2D(noiseMap,q*.00032).r-.5;
    float ripple=texture2D(noiseMap,p*.00142).r-.5;
    float wind=texture2D(noiseMap,q*vec2(.0046,.014)).r-.5;
    // Paired samples put a soft rim on the lit edge of wind-packed mounds.
    float roll=soft+.5-texture2D(noiseMap,(q+vec2(4.5,-1.45))*.00032).r;
    return .105*soft+.091*roll+.09*ripple+.053*wind;
  }
  float crystals(vec2 p,float d){
    vec2 q=mat2(.8,.6,-.6,.8)*p;
    float fleck=texture2D(noiseMap,q*.137).r;
    float grain=texture2D(noiseMap,p*.038).r;
    float spark=0.;
    if(d<15.){
      // A few glints pass the eye as the board moves. No time animation
      // or white noise in screen space while the camera is stationary.
      float shine=dot(normalize(worldPos-cameraPosition),vec3(.66,.34,.63));
      spark=smoothstep(.78,.97,fleck)*smoothstep(.51,.91,grain)
        *(.5+.5*sin(105.*shine))*(1.-smoothstep(4.,15.,d));
    }
    return (grain-.5)*.064+(fleck-.5)*.087+spark*.35;
  }
  vec3 terrainColour(vec2 p,float d,vec3 base){
    if(d>1450.)return base;
    float sun=solar(groundUV(p)),shadowMask=shadows(p);
    float open=smoothstep(.38,.81,base.r);
    float frost=smoothstep(.05,.81,base.r);
    // The raster includes a dark canopy colour. Below the canopy, resolve
    // individual trunks and their shadows over blue, snow-covered ground.
    float clearing=1.-smoothstep(48.,298.,d);
    float water=smoothstep(.129,.28,base.b-base.r)*smoothstep(.09,.24,base.g-base.r);
    vec3 snow=litSnow(sun,shadowMask);
    vec3 colour=mix(base,snow*(.87+.13*base.b),.47*open);
    colour=mix(colour,snow*(.82+.17*frost),clearing*(1.-water)*(.76-.25*open));
    colour-=shadowMask*vec3(.088,.063,.045);
    float grain=drift(p,d);
    if(d<195.)grain+=crystals(p,d)*(1.-smoothstep(82.,195.,d));
    return mix(base,colour+grain,1.-smoothstep(330.,1450.,d));
  }
`;

export const pisteSnow=`
  vec3 corduroy(vec2 pos,vec2 track,float d,float width,vec3 base){
    float sun=solar(groundUV(pos));
    float bounce=smoothstep(.50,1.,base.r);
    float shadowMask=shadows(pos);
    vec3 c=litSnow(sun*.77+bounce*.23,shadowMask);
    c+=drift(pos,d);
    // Each pass of the groomer leaves fine grooves and a slightly
    // darker overlap at each grooming pass. Filter both before aliasing.
    float bank=texture2D(noiseMap,pos*.00083).r-.5;
    vec2 lane=track+vec2(bank*.18,.12*bank);
    float line=lane.x*15.3+bank*.83;
    float seam=abs(fract(lane.x/4.32+.5)-.5);
    float feather=max(.002,.25*fwidth(lane.x));
    float edge=1.-smoothstep(.008,.018+feather,seam);
    float rib=(sin(6.283185*line)+.28*sin(12.56637*line))*
      (1.-smoothstep(.16,.55,fwidth(line)));
    float scrape=texture2D(noiseMap,lane*vec2(.059,.0046)).r-.5;
    float wear=texture2D(noiseMap,lane*vec2(.0064,.0012)).r;
    float rough=smoothstep(.34,.79,wear+.25*bank);
    float lines=(.032*rib+.087*scrape)*(1.-rough*.79)+.048*(wear-.5)-.031*edge;
    c+=lines*(1.-smoothstep(8.,51.,d));
    c+=crystals(pos,d);
    if(d<48.){
      // Shallow crossing scrapes break up the groomed ribs in worn patches.
      vec2 q=mat2(.89,-.46,.46,.89)*lane;
      float cuts=texture2D(noiseMap,q*vec2(.016,.094)).r-.5;
      float grain=texture2D(noiseMap,mat2(.96,.28,-.28,.96)*pos*vec2(.051,.032)).r-.5;
      c+=(cuts*.083+grain*.097)*(.34+rough)*(1.-smoothstep(26.,48.,d));
      if(detail>.5){
        float ridge=texture2D(noiseMap,vec2(lane.x+.45*sin(lane.y*.33+1.6*bank),lane.y)*vec2(.067,.0018)).r;
        c-=.065*rough*smoothstep(.67,.89,ridge)*(1.-smoothstep(10.,28.,d));
      }
    }
    c-=vec3(.093,.066,.038)*(1.-smoothstep(.0,2.7,width-abs(track.x)+bank));
    return c;
  }
`;
