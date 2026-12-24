"""Check real-asset wrist alignment, reach and continuity at 60 Hz on the dev server."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser()
parser.add_argument('--url',default='http://127.0.0.1:4178/')
parser.add_argument('--browser',default='C:/Users/LENOVO/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe')
parser.add_argument('--out',type=Path,default=Path('output/wrist-study/verification.json'))
args=parser.parse_args()
args.out.parent.mkdir(parents=True,exist_ok=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=args.browser,headless=True,
        args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    page=browser.new_page(viewport={'width':640,'height':400})
    page.add_init_script('window.WebSocket=class{static OPEN=1;static CONNECTING=0;readyState=0;addEventListener(){}removeEventListener(){}send(){}close(){}}')
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    def observe(route):
        response=route.fetch()
        route.fulfill(response=response,body=response.text().replace(
            'debug:{inspect:', 'debug:{companion,renderer,inspect:'))
    page.route('**/src/scene.js*',observe)
    page.goto(args.url.rstrip('/')+'/?inspect',wait_until='domcontentloaded')
    page.wait_for_function('window.interludeInspect?.companion?.drink.ready',timeout=90000)
    report=page.evaluate('''async()=>{
      const {companion:c,renderer}=interludeInspect,b=c.bones;
      renderer.setAnimationLoop(null);
      const at=n=>b[n].getWorldPosition(c.group.position.clone()),runs=[];
      const measure=side=>{
        const shoulder=at(side+'Arm'),elbow=at(side+'ForeArm'),wrist=at(side+'Hand');
        const direction=at(side+'HandMiddle1').sub(wrist),forearm=wrist.clone().sub(elbow);
        return {angle:forearm.angleTo(direction)*180/Math.PI,upper:shoulder.distanceTo(elbow),lower:forearm.length(),elbow,wrist};
      };
      for(const seat of ['computer','sofa'])for(const cancelAt of [null,2.3,4.2,5.8,8.5]){
        c.drink.reset();c.setSeat(seat);c.state.time=0;c.state.start=-20;
        for(let i=0;i<228;i++)c.update(1/60);
        c.act('drink',99);
        const base={Left:measure('Left'),Right:measure('Right')};
        const row={seat,cancelAt,frames:0,maxAngle:{},maxReachAngle:null,maxSupportTransitionAngle:null,maxGripError:0,maxSupportError:0,maxRimError:0,maxBoneLengthError:0,maxJointStep:0};
        let previous={Left:measure('Left'),Right:measure('Right')};
        const duration=cancelAt===null?12.4:cancelAt+3.5;
        for(let i=1;i<=Math.ceil(duration*60);i++){
          if(cancelAt!==null&&i===Math.round(cancelAt*60))c.cancelInteraction();
          c.update(1/60);row.frames++;
          const phase=c.drink.phase;
          for(const side of ['Left','Right']){
            const m=measure(side),weight=phase[side==='Right'?'reach':'support'];
            if(seat==='sofa'&&side==='Right'&&c.drink.active&&weight>.002&&weight<.998){
              if(!row.maxReachAngle||m.angle>row.maxReachAngle.degrees)
                row.maxReachAngle={degrees:m.angle,time:i/60};
            }
            if(side==='Left'&&c.drink.active&&weight>.002&&weight<.998){
              if(!row.maxSupportTransitionAngle||m.angle>row.maxSupportTransitionAngle.degrees)
                row.maxSupportTransitionAngle={degrees:m.angle,time:i/60};
            }
            if(c.drink.active&&weight>.999){
              if(!row.maxAngle[side]||m.angle>row.maxAngle[side].degrees)
                row.maxAngle[side]={degrees:m.angle,time:i/60};
            }
            row.maxBoneLengthError=Math.max(row.maxBoneLengthError,Math.abs(m.upper-base[side].upper),Math.abs(m.lower-base[side].lower));
            const elbowStep=m.elbow.distanceTo(previous[side].elbow),wristStep=m.wrist.distanceTo(previous[side].wrist);
            if(Math.max(elbowStep,wristStep)>row.maxJointStep){
              row.maxJointStep=Math.max(elbowStep,wristStep);
              row.peakStep={side,time:i/60,joint:elbowStep>wristStep?'elbow':'wrist'};
            }
            previous[side]=m;
          }
          if(c.drink.active){
            const details=c.drink.inspect();
            if(phase.reach>.999&&phase.grip>.999)row.maxGripError=Math.max(row.maxGripError,details.gripError);
            if(phase.support>.999)row.maxSupportError=Math.max(row.maxSupportError,details.supportError);
            if(!c.drink.returning&&phase.sip>.999)row.maxRimError=Math.max(row.maxRimError,Math.hypot(...details.rim.map((v,j)=>v-details.lip[j])));
          }
        }
        row.returned=!c.drink.active&&c.drink.cup.position.distanceTo(c.drink.homePosition)<1e-8;
        runs.push(row);
      }
      return {method:'60 Hz real-asset skeleton. Wrist-to-middle-knuckle versus elbow-to-wrist at full contact and during sofa reach and support transitions.',runs};
    }''')
    browser.close()

report['pageErrors']=errors
args.out.write_text(json.dumps(report,indent=2),encoding='utf-8')
assert not errors,errors
for run in report['runs']:
    label=f"{run['seat']} cancel={run['cancelAt']}"
    for side,peak in run['maxAngle'].items():
        assert peak['degrees']<45,(label,side,'wrist folded',peak)
    if run['maxReachAngle']:
        assert run['maxReachAngle']['degrees']<55,(label,'wrist folded during reach',run['maxReachAngle'])
    if run['maxSupportTransitionAngle']:
        assert run['maxSupportTransitionAngle']['degrees']<45,(label,'wrist folded during support transition',run['maxSupportTransitionAngle'])
    assert run['maxGripError']<.0005,(label,'handle unreachable',run['maxGripError'])
    assert run['maxSupportError']<.0005,(label,'support unreachable',run['maxSupportError'])
    assert run['maxRimError']<.002,(label,'rim lost lip contact',run['maxRimError'])
    assert run['maxBoneLengthError']<.00001,(label,'arm stretched',run['maxBoneLengthError'])
    assert run['maxJointStep']<.04,(label,'joint discontinuity',run['maxJointStep'],run['peakStep'])
    assert run['returned'],(label,'cup did not return')
    print(label,{side:round(v['degrees'],2) for side,v in run['maxAngle'].items()},flush=True)
print('PASS:',sum(run['frames'] for run in report['runs']),'frames;',args.out,flush=True)
