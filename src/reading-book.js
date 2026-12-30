import * as T from 'three';
import {easeContact} from './drink-motion.js';

const width = .119;
const depth = .162;
const tilt = .17;
const paperY = .0152;
const spine = .0035;
const smooth = T.MathUtils.smoothstep;
const lerp = T.MathUtils.lerp;
const cornerU = .98;
const cornerV = .63;
export const pageTurn = {glance:0, lift:.56, release:1.22, land:1.70, settle:1.98, end:2.20};
export const readingDuration = spread => 9.2+(spread%3)*1.6;
const ease=(t,start,end)=>easeContact((t-start)/(end-start));

export function bookGesture(time,duration,lowering,start) {
  const progress=ease(time,lowering?.25:.47,duration-.62);
  const arc=4*progress*(1-progress);
  const relax=lowering?ease(progress,.76,.94):1-ease(progress,.04,.24);
  const look=ease(time,0,.24)*(1-ease(time,duration-.8,duration));
  return {rest:lerp(start,Number(lowering),progress),relax,look,arc,follow:arc*look};
}

function sample(u, v, progress, point, normal) {
  // Integrate the curled paper from spine to edge at a constant sheet width.
  const angle = lerp(Math.PI-tilt,tilt,progress);
  const flex = Math.sin(Math.PI*progress);
  const curl = .68*flex*(.72+.28*v);
  const halfBend = curl*u/2;
  const drift = .036*flex;
  const length = Math.sqrt(width*width-drift*drift)*u*(halfBend ? Math.sin(halfBend)/halfBend : 1);
  const middle = angle+curl/2-halfBend;
  point.set(paperY*Math.sin(tilt)*Math.cos(Math.PI*progress)+spine*Math.cos(angle)+length*Math.cos(middle),
    paperY*Math.cos(tilt)+spine*Math.sin(angle)+length*Math.sin(middle),
    (v-.5)*depth+drift*u);
  const tangent=middle-halfBend;
  normal?.set(Math.sin(tangent),-Math.cos(tangent),0);
}

export function readingPose(time, turnTime, duration) {
  const switchPage=duration*.45;
  const onRight=smooth(time,switchPage-.12,switchPage+.12);
  const scan=(elapsed,length,centre)=>{
    const row=T.MathUtils.clamp(elapsed/length*6,0,5.999);
    const fraction=row%1;
    const lineReturn=smooth(fraction,.84,1);
    const across=lerp(-.022,.022,smooth(fraction,.04,.76)-lineReturn);
    return new T.Vector3(centre-across,.025,.057-.019*(Math.floor(row)+lineReturn));
  };
  const gaze=scan(time,switchPage,.066).lerp(scan(time-switchPage,duration-switchPage,-.066),onRight);
  if(turnTime===null)return {progress:0,gripProgress:0,hand:0,pinch:0,withdraw:0,gazeLead:0,settle:0,gaze};

  const progress=ease(turnTime,pageTurn.lift,pageTurn.land);
  const gripProgress=ease(Math.min(turnTime,pageTurn.release),pageTurn.lift,pageTurn.land);
  // Eyes lead the hand: gaze reaches the page corner before the right hand begins lifting.
  const gazeLead=smooth(turnTime,pageTurn.glance,.20)*(1-ease(turnTime,1.42,1.84));
  const hand=ease(turnTime,.18,pageTurn.lift-.04)*(1-ease(turnTime,pageTurn.release,pageTurn.end-.12));
  const pinch=ease(turnTime,.36,pageTurn.lift)*(1-ease(turnTime,pageTurn.release-.07,pageTurn.release+.16));
  const withdraw=ease(turnTime,pageTurn.release,pageTurn.release+.24);
  // Paper settles gently onto the left stack slightly after the hand withdraws.
  const afterLand=turnTime>pageTurn.land && turnTime<pageTurn.end
    ? Math.sin(Math.PI*T.MathUtils.clamp((turnTime-pageTurn.land)/(pageTurn.settle-pageTurn.land),0,1))
      * Math.exp(-3.4*Math.max(0,turnTime-pageTurn.land))
    : 0;
  const turnGaze=new T.Vector3();
  sample(lerp(cornerU,.68,smooth(turnTime,pageTurn.lift,1.02)),cornerV,progress,turnGaze);
  gaze.lerp(turnGaze,gazeLead);
  gaze.lerp(turnGaze.set(.088,.025,.057),ease(turnTime,1.42,1.86));
  return {progress,gripProgress,hand,pinch,withdraw,gazeLead,settle:afterLand,gaze};
}

function createLinenCoverTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 340;
  const ctx = canvas.getContext('2d');
  // Rich warm botanical forest-sage cloth base
  const grad = ctx.createLinearGradient(0, 0, 256, 340);
  grad.addColorStop(0, '#3a5d52');
  grad.addColorStop(0.5, '#2f4e45');
  grad.addColorStop(1, '#264139');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 340);
  // Subtle woven linen grain
  ctx.strokeStyle = 'rgba(255, 248, 224, 0.045)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 340; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(12, 22, 18, 0.06)';
  for (let x = 0; x < 256; x += 4) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 340);
    ctx.stroke();
  }
  // Spine crease shading & warm embossed gold-foil frame
  const spineGrad = ctx.createLinearGradient(0, 0, 28, 0);
  spineGrad.addColorStop(0, 'rgba(10, 18, 15, 0.45)');
  spineGrad.addColorStop(1, 'rgba(10, 18, 15, 0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(0, 0, 28, 340);
  ctx.strokeStyle = 'rgba(214, 184, 118, 0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 22, 216, 296);
  ctx.strokeStyle = 'rgba(214, 184, 118, 0.32)';
  ctx.lineWidth = 1;
  ctx.strokeRect(27, 29, 202, 282);
  // Small coastal star emblem
  ctx.fillStyle = 'rgba(222, 194, 128, 0.72)';
  ctx.font = '18px serif';
  ctx.textAlign = 'center';
  ctx.fillText('✦', 128, 108);
  ctx.fillRect(88, 122, 80, 1.5);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createPageEdgeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#efe1bd';
  ctx.fillRect(0, 0, 128, 64);
  for (let y = 0; y < 64; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(148, 124, 86, 0.24)' : 'rgba(255, 250, 236, 0.35)';
    ctx.fillRect(0, y, 128, 1.5);
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export function readingBook() {
  const binding = new T.Group();
  const coverMap = createLinenCoverTexture();
  const edgeMap = createPageEdgeTexture();
  const cover = new T.MeshStandardMaterial({map: coverMap, color: 0xf4f1e8, roughness: .88, metalness: .04});
  const paper = new T.MeshStandardMaterial({map: edgeMap, color: 0xf6ebd0, roughness: .92});
  const foil = new T.MeshStandardMaterial({color: 0xcab072, roughness: .42, metalness: .55});
  const spineMat = new T.MeshStandardMaterial({color: 0x243c34, roughness: .86, metalness: .05});
  function panel(parent, size, material, position) {
    const mesh = new T.Mesh(new T.BoxGeometry(...size), material);
    mesh.position.set(...position);
    parent.add(mesh);
  }
  const halves = {};
  for (const side of [-1, 1]) {
    const half = new T.Group();
    half.rotation.z = side * tilt;
    panel(half, [.128,.009,.174], cover, [side*.064,0,0]);
    panel(half, [width,.012,depth], paper, [side*.063,.0095,0]);
    panel(half, [.105,.0016,.004], foil, [side*.064,-.0052,-.057]);
    panel(half, [.105,.0016,.004], foil, [side*.064,-.0052,.057]);
    halves[side] = half;
    binding.add(half);
  }
  // Central rounded cloth spine (added after halves so binding.children[0/1] indices stay intact)
  const spineMesh = new T.Mesh(new T.CylinderGeometry(.0075, .0075, .174, 12), spineMat);
  spineMesh.rotation.x = Math.PI / 2;
  spineMesh.position.set(0, -.0025, 0);
  binding.add(spineMesh);

  // The left and right leaves have mirrored UVs. Page numbers and line lengths
  // change on landing, including the back of the sheet as it turns.
  const maps = Array.from({length:8}, (_, number) => {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f3e5bc';
    ctx.fillRect(0,0,192,256);
    if (number % 2 === 1) {
      ctx.translate(192,0);
      ctx.scale(-1,1);
    }
    ctx.fillStyle = '#786c56';
    ctx.fillRect(24,34,48+(number*13)%43,4);
    for (let line=0; line<13; line++) {
      const end = line === 5 || line === 12;
      ctx.fillStyle = '#9b8e71';
      ctx.fillRect(24,54+line*12,end ? 48+(line*17+number*9)%64 : 134-(line*13+number*17)%19,2);
    }
    ctx.font = '12px serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(number+11),96,230);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  });
  const material = side => new T.MeshStandardMaterial({map:maps[0], side, roughness:.94, polygonOffset:true, polygonOffsetFactor:-1});
  const front = material(T.FrontSide);
  const back = material(T.BackSide);
  const right = new T.Mesh(new T.PlaneGeometry(width,depth),material(T.DoubleSide));
  const left = new T.Mesh(new T.PlaneGeometry(width,depth),material(T.DoubleSide));
  for (const [mesh,side] of [[right,-1],[left,1]]) {
    mesh.rotation.x = -Math.PI/2;
    // At rest use the same spine-to-edge UV convention as the moving sheet.
    const uv = mesh.geometry.attributes.uv;
    for (let i=0; i<uv.count; i++) {
      if(side<0)uv.setX(i,1-uv.getX(i));
      uv.setY(i,1-uv.getY(i));
    }
    mesh.position.set(side*(spine+width/2),paperY,0);
    halves[side].add(mesh);
  }
  const geometry = new T.PlaneGeometry(width,depth,20,10);
  const sheet = new T.Group();
  for (const mat of [front,back]) {
    const surface = new T.Mesh(geometry,mat);
    surface.frustumCulled = false;
    sheet.add(surface);
  }
  binding.add(sheet);
  let spread = -1;
  let previousProgress = -1;
  const turnPoint = new T.Vector3();
  const surfaceNormal = new T.Vector3();
  function update(page, progress) {
    if (spread !== page) {
      spread = page;
      left.material.map = maps[(page*2+1)%maps.length];
      front.map = maps[(page*2+2)%maps.length];
      back.map = maps[(page*2+3)%maps.length];
      right.material.map = maps[(page*2+2)%maps.length];
      previousProgress = -1;
    }
    sheet.visible = progress>0 && progress<1;
    left.material.map = maps[(spread*2+(progress>=1?3:1))%maps.length];
    right.material.map = maps[(spread*2+(progress>0?4:2))%maps.length];
    if (sheet.visible && previousProgress !== progress) {
      const positions=geometry.attributes.position;
      const uv=geometry.attributes.uv;
      for (let i=0; i<positions.count; i++) {
        sample(uv.getX(i),uv.getY(i),progress,turnPoint);
        positions.setXYZ(i,turnPoint.x,turnPoint.y,turnPoint.z);
      }
      positions.needsUpdate = true;
      geometry.computeVertexNormals();
      previousProgress = progress;
    }
  }
  function corner(progress) {
    sample(cornerU,cornerV,progress,turnPoint,surfaceNormal);
    return {
      point:binding.localToWorld(turnPoint.clone()),
      normal:surfaceNormal.clone().transformDirection(binding.matrixWorld),
    };
  }
  update(0,0);
  return {binding,update,corner};
}
