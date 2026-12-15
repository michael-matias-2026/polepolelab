import * as T from './vendor/three.module.min.js';

// A grid keeps far-away instances out of the CPU loop. Compact the visible
// cells into one stream per model, irrespective of how many tiles are visible.
// Geometry stays resident, and a change of quality only changes the cutoffs.
export function population(scene,models,columns,cellSize=192){
  const cells=new Map(),planes=new T.Frustum(),vp=new T.Matrix4();
  const levels=models.map(({geometry,material,capacity})=>{
    const mesh=new T.Mesh(geometry,material);
    mesh.frustumCulled=false;
    mesh.matrixAutoUpdate=false;
    scene.add(mesh);
    const attributes=Object.entries(columns).map(([name,size])=>{
      const a=new T.InstancedBufferAttribute(new Float32Array(size*capacity),size);
      geometry.setAttribute(name,a.setUsage(T.DynamicDrawUsage));
      return a;
    });
    return {mesh,attributes,capacity,count:0};
  });
  function add(x,y,z,values,extent=25){
    const i=Math.floor(x/cellSize),j=Math.floor(z/cellSize),key=i*1000+j;
    let cell=cells.get(key);
    if(!cell){
      cell={items:[],box:new T.Sphere(new T.Vector3((i+.5)*cellSize,y,(j+.5)*cellSize),0)};
      cells.set(key,cell);
    }
    const c=cell.box.center;
    cell.box.radius=Math.max(cell.box.radius,Math.hypot(x-c.x,y-c.y,z-c.z)+extent);
    cell.items.push({x,y,z,values});
  }
  function update(camera,limits,suppressed){
    planes.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const eye=camera.position,max=limits.at(-1),cuts=limits.map(r=>r*r);
    for(const level of levels)level.count=0;
    for(const {box,items} of cells.values()){
      if(eye.distanceToSquared(box.center)>(max+box.radius)**2||!planes.intersectsSphere(box))continue;
      for(const item of items){
        const {x,y,z,values}=item;
        const d2=(x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2;
        if(d2>=max*max||suppressed?.(values))continue;
        let k=0;
        // A very crowded cell can spill into the next, simpler mesh.
        while(k<levels.length&&(d2>=cuts[k]||levels[k].count===levels[k].capacity))k++;
        if(k===levels.length)continue;
        const level=levels[k],n=level.count++;
        let i=0;
        for(const a of level.attributes){
          const start=n*a.itemSize;
          for(let j=0;j<a.itemSize;j++)a.array[start+j]=values[i++];
        }
      }
    }
    for(const {mesh,count,attributes} of levels){
      mesh.geometry.instanceCount=count;
      mesh.visible=count>0;
      if(count)for(const a of attributes){
        a.clearUpdateRanges();
        a.addUpdateRange(0,count*a.itemSize);
        a.needsUpdate=true;
      }
    }
  }
  return {add,update,cells};
}

export function randomStream(seed){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}
