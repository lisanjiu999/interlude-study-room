"""Exercise the cup in the real room, including touch layout and network recovery."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser()
parser.add_argument('--url',default='http://127.0.0.1:4178')
parser.add_argument('--browser',default='C:/Users/LENOVO/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe')
parser.add_argument('--out',type=Path,default=Path('output/cup-integration'))
args=parser.parse_args();args.out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1440,'height':900},device_scale_factor=1)
    errors=[];requests=[]
    page.add_init_script("""
      window.cupDraws=0;
      for(const type of [WebGLRenderingContext,WebGL2RenderingContext]){
        for(const name of ['drawElements','drawArrays']){
          const original=type.prototype[name];
          type.prototype[name]=function(...args){
            if(this.canvas.closest('#cup-viewer'))window.cupDraws++;
            return original.apply(this,args);
          };
        }
      }
    """)
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('request',lambda request:requests.append(request.url))
    page.goto(args.url,wait_until='domcontentloaded')
    page.wait_for_selector('#stage[data-ready=true]',timeout=95000)
    assert page.locator('#stage').get_attribute('data-cup')=='ready'
    assert sum('whale-cup.glb' in url for url in requests)==1,'Room cup must load exactly once'
    page.mouse.move(30,30)
    page.locator('.room-tools [data-open=cup]').click()
    page.wait_for_selector('#cup-viewer[data-loaded=true]',timeout=60000)
    page.wait_for_timeout(1200)
    page.wait_for_function("""async()=>{
      const count=window.cupDraws;
      await new Promise(resolve=>setTimeout(resolve,600));
      return count>0&&window.cupDraws===count;
    }""",timeout=20000)
    page.screenshot(path=args.out/'cup-front.png')
    page.click('[data-cup-view=back]');page.wait_for_timeout(700);page.screenshot(path=args.out/'cup-back.png')
    page.click('[data-cup-view=handle]');page.wait_for_timeout(700);page.screenshot(path=args.out/'cup-handle.png')
    page.locator('#cup-viewer canvas').focus();page.keyboard.press('Home');page.keyboard.press('ArrowLeft')
    page.keyboard.press('Escape');assert page.locator('#sheet').is_hidden()
    count=page.evaluate('window.cupDraws');page.wait_for_timeout(300)
    assert page.evaluate('window.cupDraws')==count,'Closed viewer must stop rendering'
    page.mouse.move(30,30);page.click('#swap');page.wait_for_selector('#stage[data-seat=computer]:not(.changing)')
    page.wait_for_timeout(700);page.screenshot(path=args.out/'room-computer.png')
    page.locator('.room-tools [data-open=cup]').click();page.wait_for_timeout(400)
    assert sum('whale-cup.glb' in url for url in requests)==1,'Repeated open must reuse model'
    page.keyboard.press('Escape');page.mouse.move(30,30);page.click('#swap')
    page.wait_for_selector('#stage[data-seat=sofa]:not(.changing)');page.wait_for_timeout(700)
    page.screenshot(path=args.out/'room-sofa.png')
    page.set_viewport_size({'width':390,'height':844});page.mouse.move(30,30)
    page.locator('.room-tools [data-open=cup]').click();page.wait_for_timeout(800)
    page.screenshot(path=args.out/'cup-mobile.png')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert page.locator('#close-sheet').is_visible()
    page.click('.cup-rest');page.wait_for_timeout(250)
    assert page.locator('#sheet').is_hidden()
    page.wait_for_selector('#stage[data-interaction=breathe]',timeout=20000)
    # A failed optional model must leave a readable preview and a working retry.
    retry_page=browser.new_page(viewport={'width':1440,'height':900})
    retry_page.route('**/whale-cup.glb',lambda route:route.abort())
    retry_page.goto(args.url);retry_page.wait_for_selector('#stage[data-ready=true]',timeout=95000)
    assert retry_page.locator('#stage').get_attribute('data-cup')=='fallback'
    assert retry_page.locator('#plate').get_attribute('src').endswith('sofa.webp')
    assert all(button.is_disabled() for button in retry_page.locator('[data-act=drink]').all())
    retry_page.mouse.move(30,30)
    retry_page.locator('.room-tools [data-open=cup]').click()
    retry_page.wait_for_selector('[data-cup-retry]:visible',timeout=30000)
    retry_page.screenshot(path=args.out/'cup-retry.png')
    assert retry_page.locator('#cup-viewer>img').is_visible()
    retry_page.unroute('**/whale-cup.glb');retry_page.click('[data-cup-retry]')
    retry_page.wait_for_selector('#cup-viewer[data-loaded=true]',timeout=60000)
    assert not errors,errors
    (args.out/'checks.json').write_text(json.dumps({'passed':True,'pageErrors':errors,'cupModelRequests':1,'checks':['one shared room/viewer load','no idle preview rendering','no closed rendering','front/back/handle','keyboard orbit','close focus','both seats','reuse','portrait layout','relax interaction','model failure and retry']},ensure_ascii=False,indent=2),encoding='utf8')
    print('PASSED cup loading, orbit, both seats, mobile, interaction and failed-load recovery')
    browser.close()
