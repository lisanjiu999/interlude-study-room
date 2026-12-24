import * as T from 'three';
import {cloneCupAsset} from './cup-asset.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

// Loaded only when the cup is opened. Render only while the orbit is settling.
export function createCupViewer(host){
  const canvas=host.querySelector('canvas'),status=host.querySelector('[role=status]');
  const retry=host.querySelector('[data-cup-retry]'),buttons=[...host.querySelectorAll('[data-cup-view]')];
  const camera=new T.PerspectiveCamera(35,1,.001,3);
  const scene=new T.Scene();
  let renderer,controls,environment,model,loading=null,active=false,disposed=false,frame=0;
  const target=new T.Vector3(0,.049,0),start=new T.Vector3(.14,.105,.255);
  function request(){
    if(!active||disposed||document.hidden||!renderer)return;
    if(!frame)frame=requestAnimationFrame(draw);
  }
  function draw(){
    frame=0;
    if(!active||disposed||document.hidden)return;
    controls.update();renderer.render(scene,camera);
  }
  function resize(){
    if(!renderer||!active)return;
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width||!height)return;
    renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();request();
  }
  function view(name){
    if(!controls)return;
    const p=name==='back'?new T.Vector3(-.12,.105,-.26):name==='handle'?new T.Vector3(.28,.10,0):start;
    camera.position.copy(p);controls.target.copy(target);controls.update();request();
    buttons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.cupView===name)));
  }
  async function load(){
    if(model)return;
    if(loading)return loading;
    status.hidden=false;status.textContent='正在拿近杯子…';retry.hidden=true;
    const task=(async()=>{
      try{
        if(!renderer){
          renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
          renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
          renderer.setClearColor(0,0);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.93;
          const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment();
          environment=pmrem.fromScene(room,.04);scene.environment=environment.texture;scene.environmentIntensity=.60;
          room.dispose();pmrem.dispose();
          scene.add(new T.HemisphereLight(0xfff4df,0x5a667b,.85));
          const key=new T.DirectionalLight(0xfff5e3,1.6);key.position.set(-1,2,2);scene.add(key);
          controls=new OrbitControls(camera,canvas);controls.enableDamping=true;controls.dampingFactor=.12;
          controls.enablePan=false;controls.minDistance=.14;controls.maxDistance=.48;
          controls.minPolarAngle=.18;controls.maxPolarAngle=Math.PI*.84;
          controls.addEventListener('change',request);
          view('front');resize();
        }
        const asset=await cloneCupAsset();
        if(disposed){disposeModel(asset);return}
        const anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
        asset.traverse(object=>{
          for(const material of [].concat(object.material??[])){
            if(material.map){material.map.anisotropy=anisotropy;material.map.needsUpdate=true}
          }
        });
        model=asset;scene.add(model);status.hidden=true;
        host.dataset.loaded='true';buttons.forEach(b=>b.disabled=false);resize();request();
      }catch(error){
        console.warn('Cup viewer',error);status.textContent='杯子暂时没拿过来，请再试一次。';retry.hidden=false;
      }
    })();
    loading=task;
    try{await task}finally{if(loading===task)loading=null}
  }
  function visible(){if(document.hidden){cancelAnimationFrame(frame);frame=0}else request()}
  function keydown(event){
    if(!controls||!['ArrowLeft','ArrowRight','Home'].includes(event.key))return;
    event.preventDefault();
    if(event.key==='Home'){view('front');return}
    const offset=camera.position.clone().sub(controls.target);
    offset.applyAxisAngle(new T.Vector3(0,1,0),event.key==='ArrowLeft'?-.24:.24);
    camera.position.copy(controls.target).add(offset);controls.update();request();
  }
  function disposeModel(root){
    // Buffers and maps belong to the shared room asset; only cloned materials are owned here.
    const materials=new Set();
    root.traverse(o=>{for(const m of [].concat(o.material??[]))materials.add(m)});
    materials.forEach(m=>m.dispose());
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas);
  canvas.addEventListener('keydown',keydown);document.addEventListener('visibilitychange',visible);
  buttons.forEach(button=>{button.disabled=true;button.onclick=()=>view(button.dataset.cupView)});
  retry.onclick=()=>load();
  return {
    setActive(value){active=value;if(value){load();resize();request()}else{cancelAnimationFrame(frame);frame=0}},
    dispose(){disposed=true;active=false;cancelAnimationFrame(frame);observer.disconnect();
      document.removeEventListener('visibilitychange',visible);canvas.removeEventListener('keydown',keydown);
      controls?.dispose();if(model)disposeModel(model);environment?.dispose();renderer?.dispose();}
  };
}
