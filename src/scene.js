import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildCompanion} from './companion.js';
import {riverSurface} from './river.js';
import {roomCup,seatReflections} from './room-cup.js';
import {roomLight} from './room-light.js';
import {actionDurations} from './director.js';
import {acceleratedRaycast,MeshBVH} from 'three-mesh-bvh';
import {validateLayout} from './room-furnishing.js';
import {furnishingModels} from './furnishing-models.js';

async function get(url) {
  const response=await fetch(url);
  if(!response.ok)throw new Error(url);
  return response;
}
async function depthMesh(){
  const buf=await (await get('/scene/room.geometry')).arrayBuffer();
  const counts=new Uint32Array(buf,0,2);
  const coords=Float32Array.from(new Int16Array(buf,8,counts[0]*3),n=>n*.001);
  const index=new Uint32Array(buf.slice(8+counts[0]*6));
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(coords,3));geo.setIndex(new T.BufferAttribute(index,1));
  const mat=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide});
  const o=new T.Mesh(geo,mat);o.renderOrder=-5;return o;
}
export async function startScene(stage, onTouch, mouth=()=>0, onCup=()=>{},layoutOptions={}) {
  const {initial=[],move=()=>{},place=()=>{},select=()=>{},assetError=()=>{}}=layoutOptions;
  const canvas=stage.querySelector('canvas'),plate=stage.querySelector('#plate');
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'});
  renderer.setClearColor(0x000000,0);renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
  const scene=new T.Scene();
  const [seats,room,asset,coefficients]=await Promise.all([get('/scene/seats.json').then(r=>r.json()),depthMesh(),new GLTFLoader().loadAsync('/scene/companion.glb'),
    get('/scene/seat-light.json').then(r=>r.json()).catch(()=>null)]);
  scene.add(room);
  const camera=new T.PerspectiveCamera();
  const reference=new T.Matrix4();
  const placements=seats.cupPlacements??{sofa:{position:[-.62,.568,-1.25],rotation:Math.PI},computer:{position:[.085,.7834,-5.005],rotation:0}};
  const companion=buildCompanion(asset.scene,seats.keyboard,placements,room.geometry);scene.add(companion.group);
  const daylight=roomLight(renderer,scene,room.geometry,companion,coefficients);
  let cup=null;
  try{
    cup=await roomCup(renderer);
    await Promise.all(['sofa','computer'].map(seat=>{const image=new Image();image.src='/scene/'+seat+'-empty.webp';return image.decode()}));
    scene.add(cup.cup,cup.shadow);companion.drink.attach(cup.cup);stage.dataset.cup='ready';
  }catch(error){cup?.dispose();cup=null;console.warn('Room cup',error);stage.dataset.cup='fallback'}
  const reflections=seatReflections(companion,cup);
  const readingLight=new T.SpotLight(0xffe4ad,1.25,2.4,.46,.77,2);
  readingLight.position.fromArray(seats.readingLamp.origin);
  readingLight.target.position.fromArray(seats.readingLamp.target);
  scene.add(readingLight,readingLight.target);
  let river=null;
  let view='sofa',width=1,height=1,lastFrame=0,previous=0,editingLayout=false;
  let composition=null,pan=null;
  const furnishings=new Map();
  const models=furnishingModels();
  const contactGeometry=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const contactMaterial=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 vUv; void main(){float edge=clamp(1.-length(vUv*2.-1.),0.,1.);gl_FragColor=vec4(.13,.09,.055,edge*edge*.46);}'
  });
  const contactBounds=new T.Box3(),contactSize=new T.Vector3();
  const outline=new T.Box3Helper(new T.Box3(),0xf3d99f);
  outline.visible=false;outline.material.depthTest=false;outline.renderOrder=20;
  scene.add(outline);
  let selected=null,placing=false;
  const marker=new T.Mesh(new T.RingGeometry(.025,.032,32),new T.MeshBasicMaterial({color:0xf3d99f,side:T.DoubleSide}));
  marker.rotation.x=-Math.PI/2;marker.visible=false;scene.add(marker);
  const anchors={sofa:{seat:[.22,1.34,-4.50],journal:[-.59,.63,-1.02],cup:seats.cup?.sofa??[-.790,.617,-.909]},computer:{seat:[-.53,.94,-1.74],journal:[.6,.82,-5.12],cup:seats.cup?.computer??[-.920,.8324,-5.430]}};
  function resize(){
    width=stage.clientWidth;height=stage.clientHeight;
    if(!width||!height)return;
    renderer.setSize(width,height,false);
    const w=Math.max(width,height*1.6),h=w/1.6;
    const center=composition??seats[view].center;
    const left=T.MathUtils.clamp(width/2-center*w,width-w,0),top=(height-h)/2;
    river?.update(view,w,h,left,top,width,height);
    Object.assign(plate.style,{width:w+'px',height:h+'px',left:left+'px',top:top+'px'});
    const clip=new T.Matrix4().set(w/width,0,0,2*(left+w/2)/width-1,0,h/height,0,1-2*(top+h/2)/height,0,0,1,0,0,0,0,1);
    camera.projectionMatrix.multiplyMatrices(clip,reference);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    for(const [id,xyz] of Object.entries(anchors[view])){
      const pos=new T.Vector3(...xyz).project(camera),el=document.getElementById('world-'+id);
      const x=(pos.x+1)*50,y=(1-pos.y)*50;
      el.hidden=x<7||x>93||y<14||y>83||pos.z>1;
      el.style.left=x+'%';el.style.top=y+'%';
    }
  }
  function setView(v){
    // A shadow pass can mark geometry as uploaded for the next render counter.
    // Invalidate that cache before switching the seated contact geometry.
    renderer.info.render.frame++;
    view=v;composition=null;pan=null;
    daylight.setSeat(v);new T.Matrix4().fromArray(seats[v].cameraWorld).decompose(camera.position,camera.quaternion,camera.scale);
    camera.updateMatrixWorld(true);reference.fromArray(seats[v].projection);companion.setSeat(v);resize();
    reflections.setSeat(v);
    if(cup){cup.setHome(placements[v].position,v);plate.src='/scene/'+v+'-empty.webp'}
    companion.update(0);
    cup?.update();
  }
  function setLayout(items){
    const layout=validateLayout(items),keep=new Set(layout.map(item=>item.id));
    for(const [id,group] of furnishings){
      if(keep.has(id))continue;
      scene.remove(group);furnishings.delete(id);
    }
    for(const item of layout){
      let group=furnishings.get(item.id);
      if(!group){
        group=new T.Group();
        group.userData.furnishingId=item.id;
        furnishings.set(item.id,group);scene.add(group);
        const target=group;
        models.load(item.type).then(model=>{
          if(furnishings.get(item.id)!==target)return;
          const prop=model.clone(true);
          contactBounds.setFromObject(prop).getSize(contactSize);
          const contact=new T.Mesh(contactGeometry,contactMaterial);
          contact.scale.set(contactSize.x*1.13,1,contactSize.z*1.13);
          contact.position.y=.0006;
          contact.raycast=()=>{};
          target.add(prop,contact);
          daylight.refresh();
        },()=>{
          if(furnishings.get(item.id)!==target)return;
          furnishings.delete(item.id);scene.remove(target);assetError(item.type);
        });
      }
      group.position.set(item.x,item.y,item.z);group.rotation.y=item.rotation;group.scale.setScalar(item.scale);
    }
  }
  setLayout(initial);
  setView('sofa');
  let disposed=false;
  riverSurface().then(effect=>{
    if(disposed){effect.dispose();return}
    river=effect;scene.add(river.mesh);resize();stage.dataset.river='ready';
  }).catch(error=>{stage.dataset.river='still';console.warn('Window motion',error)});
  const observer=new ResizeObserver(resize);observer.observe(stage);
  const ray=new T.Raycaster();
  const surfaceRay=new T.Raycaster();
  surfaceRay.firstHitOnly=true;
  let dragging=null;
  function rayFor(e){
    const r=canvas.getBoundingClientRect();ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);
  }
  function pickedFurnishing(e){
    rayFor(e);
    const hit=ray.intersectObjects([...furnishings.values()],true)[0];
    if(hit&&ray.intersectObject(room)[0]?.distance<hit.distance-.005)return null;
    let group=hit?.object;
    while(group&&!group.userData.furnishingId)group=group.parent;
    return group??null;
  }
  function surfaceAt(e){
    rayFor(e);
    surfaceRay.ray.copy(ray.ray);
    const hit=surfaceRay.intersectObject(room,false)[0];
    if(!hit||hit.face.normal.y<.88)return null;
    const vessel=cup&&surfaceRay.intersectObject(cup.cup,true)[0];
    if(vessel&&vessel.distance<hit.distance)return null;
    return hit.point.add(new T.Vector3(0,.002,0));
  }
  function moveDrag(e){
    if(pan?.pointerId===e.pointerId){
      const dx=e.clientX-pan.x;
      if(Math.abs(dx)>5||pan.moved){
        pan.moved=true;
        const plateWidth=height*1.6,edge=width/(2*plateWidth);
        composition=T.MathUtils.clamp(pan.center-dx/plateWidth,edge,1-edge);
        resize();
      }
      return;
    }
    if(!editingLayout||(!placing&&e.pointerId!==dragging?.pointerId))return;
    const point=surfaceAt(e);
    marker.visible=placing&&!!point;
    if(!point)return;
    if(placing){marker.position.copy(point);return}
    dragging.group.position.copy(point);
  }
  function startDrag(e){
    if(!editingLayout||e.button!==0||dragging||pan)return;
    const group=placing?null:pickedFurnishing(e);
    if(!group){
      if(width<height*1.6){
        const edge=width/(2*height*1.6);
        pan={pointerId:e.pointerId,x:e.clientX,center:T.MathUtils.clamp(composition??seats[view].center,edge,1-edge),moved:false};
        canvas.setPointerCapture(e.pointerId);
      }
      return;
    }
    e.preventDefault();canvas.setPointerCapture(e.pointerId);
    const start=group.position.clone();
    dragging={group,start,pointerId:e.pointerId};
    select(group.userData.furnishingId);
  }
  function endDrag(e){
    if(pan?.pointerId===e.pointerId)pan=null;
    if(e.pointerId!==dragging?.pointerId)return;
    const {group,start}=dragging;
    dragging=null;
    if(e.type!=='pointerup'){group.position.copy(start);return}
    const point=surfaceAt(e);
    if(!point||group.position.distanceToSquared(start)<=1e-8){group.position.copy(start);return}
    move(group.userData.furnishingId,point);
  }
  function pick(e){
    if(editingLayout){
      const panned=pan?.pointerId===e.pointerId&&pan.moved;
      if(pan?.pointerId===e.pointerId)pan=null;
      if(panned)return;
      if(placing&&e.button===0){const point=surfaceAt(e);if(point)place(point)}
      else endDrag(e);
      return;
    }
    rayFor(e);
    const body=ray.intersectObject(companion.model,true).find(hit=>hit.object.material?.visible!==false);
    const vessel=cup&&!companion.drink.active?ray.intersectObject(cup.cup,true)[0]:null;
    if(!vessel&&!body)return;
    const wall=ray.intersectObject(room)[0]?.distance??Infinity;
    if(vessel&&vessel.distance<=Math.min(wall+.002,body?.distance??Infinity)){onCup();return}
    if(body&&wall>=body.distance-.02)onTouch();
  }
  canvas.addEventListener('pointerdown',startDrag);
  canvas.addEventListener('pointermove',moveDrag);
  canvas.addEventListener('pointerup',pick);
  canvas.addEventListener('pointercancel',endDrag);
  canvas.addEventListener('lostpointercapture',endDrag);
  let manual=false;
  renderer.setAnimationLoop(now=>{
    if(document.hidden || !width || !height){previous=0;return;}
    const state=companion.state;
    const interacting=companion.drink.active||state.type!=='drink'&&state.time-state.start<(actionDurations[state.type]??0);
    if(previous && !interacting && !companion.turningPage && !manual && stage.classList.contains('show-sheet') &&
      stage.querySelector('#wave-camera-preview').checkVisibility())return;
    const interval=interacting||companion.turningPage?1000/60:state.motion?1000/30:1000/15;
    if(now-lastFrame<interval-.6)return;
    const dt=previous?Math.min((now-previous)/1000,.1):1/30;
    lastFrame=previous=now;companion.update(manual?0:dt,mouth());cup?.update();
    stage.classList.toggle('drinking',companion.drink.active);
    daylight.update(now,interacting,state.motion);
    const chosen=editingLayout?furnishings.get(selected):null;
    outline.visible=!!chosen?.children.length;
    if(outline.visible)outline.box.setFromObject(chosen).expandByScalar(.004);
    river?.tick(now,state.motion);renderer.render(scene,camera);
  });
  return {
    act:(name,priority)=>companion.act(name,priority),
    perform:name=>companion.perform(name),
    whenSettled:()=>companion.whenSettled(),
    holdForSeat:value=>companion.holdForSeat(value),
    cancelInteraction:()=>companion.cancelInteraction(),
    setMotion(value){companion.state.motion=value},
    setView,
    canDrink:!!cup,
    setLayout,
    setLayoutEditing(value){
      if(value===editingLayout)return;
      if(value&&!room.geometry.boundsTree){
        room.geometry.boundsTree=new MeshBVH(room.geometry,{indirect:true});
        room.raycast=acceleratedRaycast;
        ray.firstHitOnly=true;
      }
      if(dragging)dragging.group.position.copy(dragging.start);
      editingLayout=value;dragging=null;pan=null;composition=null;
      stage.classList.toggle('furnishing-edit',value);resize();
    },
    setPlacing(value){placing=value;marker.visible=false},
    loadFurnishing:models.load,
    selectLayout(id){selected=id},
    get bookDown(){return companion.bookDown},
    debug:{inspect:()=>companion.inspect(),seekDrink(time){manual=true;companion.seekDrink(time);cup?.update();daylight.refresh();renderer.render(scene,camera)},resume(){manual=false},cancel:()=>companion.cancelInteraction(),
      showCharacter(value){companion.group.visible=value;daylight.refresh();renderer.render(scene,camera)},
      project(xyz){return new T.Vector3(...xyz).project(camera).toArray()},
      furnishings:()=>[...furnishings.values()].map(group=>({id:group.userData.furnishingId,position:group.position.toArray(),
        rotation:group.rotation.y,scale:group.scale.x,meshes:Number(group.children.length>0)}))},
    dispose(){disposed=true;canvas.removeEventListener('pointerdown',startDrag);canvas.removeEventListener('pointermove',moveDrag);
      canvas.removeEventListener('pointerup',pick);canvas.removeEventListener('pointercancel',endDrag);
      canvas.removeEventListener('lostpointercapture',endDrag);observer.disconnect();setLayout([]);outline.dispose();
      marker.geometry.dispose();marker.material.dispose();models.dispose();
      contactGeometry.dispose();contactMaterial.dispose();
      river?.dispose();reflections.dispose();cup?.dispose();daylight.dispose();renderer.setAnimationLoop(null);renderer.dispose()}
  };
}

