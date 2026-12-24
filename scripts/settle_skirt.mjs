// Bake the two stationary seated contact states with Cannon. Coordinates are metres from the hips.
import * as C from 'cannon-es';
import {writeFileSync} from 'node:fs';
const sectors=48, rings=12;
function settle(desk){
  const world=new C.World({gravity:new C.Vec3(0,-9.81,0)});
  world.broadphase=new C.SAPBroadphase(world);
  world.solver.iterations=22;
  world.defaultContactMaterial.friction=.46;
  function collider(shape,x,y,z,yaw=0){
    const body=new C.Body({mass:0,shape,position:new C.Vec3(x,y,z),collisionFilterGroup:2,collisionFilterMask:1});
    body.quaternion.setFromEuler(0,yaw,0);
    world.addBody(body);
  }
  const cushion=desk?-.073:-.128;
  collider(new C.Box(new C.Vec3(desk?.274:.288,.055,desk?.258:.308)),desk?0:-.054,cushion-.055,desk?.01:-.11,desk?0:.35);
  // Thighs and knees form a continuous support under the front panels.
  for(const sign of [-1,1]){
    for(let i=0;i<=9;i++){
      const t=i/9;
      collider(new C.Sphere(.104-.044*t),sign*(.068+.055*t),-.051-.028*t,.325*t);
    }
    if(desk)collider(new C.Box(new C.Vec3(.037,.025,.134)),sign*.32,.09,.022);
  }
  // A multi-layer dress bridges the gap between thighs. Fit the contact envelope to
  // the measured skinned lap, lowering its upper edge as it passes over the knees.
  for(let i=0;i<=16;i++){
    const t=i/16;
    collider(new C.Box(new C.Vec3(.14+.021*t,.025,.016)),0,.015-.065*t*t,.34*t);
  }
  const particles=[];
  const laidOut=[];
  for(let j=0;j<=rings;j++){
    const t=j/rings;
    for(let i=0;i<sectors;i++){
      const angle=i/sectors*Math.PI*2, x=Math.sin(angle),z=Math.cos(angle);
      const fold=1+.055*t*Math.cos(12*angle+.5);
      const spread=Math.sin(Math.min(1,t/.84)*Math.PI/2);
      const square=a=>Math.sign(a)*Math.pow(Math.abs(a),.72);
      const px=.094*x+square(x)*.170*spread*fold;
      const pz=.081*z+square(z)*(z>0?.355:.114)*spread*fold;
      const y=.119+.050*Math.sin(t*Math.PI)-t*.067;
      const body=new C.Body({mass:j===0?0:.0012,shape:new C.Sphere(.009),position:new C.Vec3(px,y,pz),linearDamping:.68,collisionFilterGroup:1,collisionFilterMask:2});
      world.addBody(body);particles.push(body);
      laidOut.push([px,pz]);
    }
  }
  const at=(j,i)=>particles[j*sectors+(i+sectors)%sectors];
  function link(a,b,force){
    world.addConstraint(new C.DistanceConstraint(a,b,a.position.distanceTo(b.position),force));
  }
  for(let j=1;j<=rings;j++)for(let i=0;i<sectors;i++){
    link(at(j,i),at(j,i-1),45);
    link(at(j,i),at(j-1,i),70);
    link(at(j,i),at(j-1,i+1),42);
    link(at(j,i),at(j-1,i-1),42);
    if(j>1)link(at(j,i),at(j-2,i),.35);
  }
  for(let k=0;k<220;k++){
    // Static friction from the lining keeps laid-out pleats from sliding off both knees.
    for(let i=sectors;i<particles.length;i++){
      const p=particles[i], [x,z]=laidOut[i];
      p.force.x+=(x-p.position.x)*.40;
      p.force.z+=(z-p.position.z)*.46;
    }
    world.step(1/120);
  }
  return particles.flatMap((p,index)=>{
    const angle=(index%sectors)/sectors*Math.PI*2;
    const t=Math.floor(index/sectors)/rings;
    // The back panels fall vertically between the pelvis and the chair back.
    // Ease into the side seams so the front panels stay spread over the knees.
    const rear=Math.max(0,Math.min(1,(.48-Math.cos(angle))/.84));
    const tail=Math.max(0,(t-.40)/.60);
    const ease=tail*tail*(3-2*tail)*rear;
    const {x,y,z}=p.position;
    const hem=Math.max(cushion+.012,y-(desk?.095:.145)*ease);
    return [x*(1-.08*ease),hem,z*(1-.18*ease)].map(n=>Math.round(10000*n));
  });
}
writeFileSync(new URL('../src/seat-drape.json',import.meta.url),JSON.stringify({sectors,rings,sofa:settle(false),computer:settle(true)}));
