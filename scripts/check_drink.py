"""Inspect deterministic full-rig contact frames, then exercise real queued playback."""
import json,math,argparse
from pathlib import Path
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser();parser.add_argument('--out',type=Path,default=Path('output/drink-interaction'));args=parser.parse_args();args.out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True,executable_path='C:/Users/LENOVO/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe',args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:4178/?inspect');page.wait_for_function('window.interludeInspect!==undefined',timeout=95000)
 assert page.locator('#stage').get_attribute('data-cup')=='ready'
 samples=[]
 for seat in ['sofa','computer']:
  if page.locator('#stage').get_attribute('data-seat')!=seat:
   page.mouse.move(30,30);page.click('#swap');page.wait_for_selector(f'#stage[data-seat={seat}]:not(.changing)')
  for time in [.8,2.7,3.25,4.2,5.8,7.3,8.5,9.3,11.75]:
   page.evaluate('t=>interludeInspect.seekDrink(t)',time);page.wait_for_timeout(100)
   data=page.evaluate('interludeInspect.inspect()');samples.append(data)
   page.screenshot(path=args.out/f'{seat}-{time:05.2f}.png')
   print(seat,time,'grip',round(data['gripError'],4),'support',round(data['supportError'],4),'rim',round(math.dist(data['lip'],data['rim']),4),'cup',data['position'])
  page.evaluate('interludeInspect.cancel();interludeInspect.resume()');page.wait_for_function('!interludeInspect.inspect().active',timeout=15000)
  data=page.evaluate('interludeInspect.inspect()');assert not data['active'] and math.dist(data['position'],data['home'])<.0001
 (args.out/'rig-samples.json').write_text(json.dumps(samples,indent=2),encoding='utf8')
 assert not errors,errors
 b.close()
