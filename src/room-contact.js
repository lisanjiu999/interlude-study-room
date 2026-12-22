import * as T from 'three';

export function roomContact(geometry){
  const cells=new Map(),step=.008;
  const position=geometry.attributes.position,index=geometry.index;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),normal=new T.Vector3();
  for(let i=0;i<index.count;i+=3){
    a.fromBufferAttribute(position,index.getX(i));b.fromBufferAttribute(position,index.getX(i+1));c.fromBufferAttribute(position,index.getX(i+2));
    const minY=Math.min(a.y,b.y,c.y),maxY=Math.max(a.y,b.y,c.y);
    if(minY<.45||maxY>.84)continue;
    normal.crossVectors(b.clone().sub(a),c.clone().sub(a));
    if(Math.abs(normal.y)<normal.length()*.85||Math.abs(normal.y)<1e-10)continue;
    const minX=Math.floor(Math.min(a.x,b.x,c.x)/step),maxX=Math.floor(Math.max(a.x,b.x,c.x)/step);
    const minZ=Math.floor(Math.min(a.z,b.z,c.z)/step),maxZ=Math.floor(Math.max(a.z,b.z,c.z)/step);
    const denominator=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z);
    for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++){
      const px=(x+.5)*step,pz=(z+.5)*step;
      const u=((b.z-c.z)*(px-c.x)+(c.x-b.x)*(pz-c.z))/denominator;
      const v=((c.z-a.z)*(px-c.x)+(a.x-c.x)*(pz-c.z))/denominator;
      if(u<-.04||v<-.04||u+v>1.04)continue;
      const y=a.y-(normal.x*(px-a.x)+normal.z*(pz-a.z))/normal.y;
      const key=x+','+z;
      cells.set(key,Math.max(cells.get(key)??-Infinity,y));
    }
  }
  return (point,margin=.0025)=>{
    const x=Math.floor(point.x/step),z=Math.floor(point.z/step);
    let surface=-Infinity;
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)surface=Math.max(surface,cells.get((x+dx)+','+(z+dz))??-Infinity);
    return point.y>surface-.12?Math.max(0,surface+margin-point.y):0;
  };
}
