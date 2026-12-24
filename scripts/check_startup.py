"""Compare normal startup with directly opening an HTML file."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
out=root/'output/startup-fix'
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path='C:/Users/LENOVO/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe')
    for url in ('http://127.0.0.1:4178/','http://127.0.0.1:4179/',(root/'index.html').as_uri(),(root/'dist/index.html').as_uri()):
        page=browser.new_page(viewport={'width':1440,'height':900})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(url,wait_until='domcontentloaded')
        page.wait_for_selector('#stage[data-ready=true]',timeout=90000)
        report=page.evaluate("""()=>({url:location.href,ready:document.querySelector('#stage')?.dataset.ready,styles:document.styleSheets.length,plate:document.querySelector('#plate')?.naturalWidth,message:document.querySelector('#scene-msg')?.textContent})""")
        report['errors']=errors
        assert report['url'].startswith('http://127.0.0.1:') and report['plate']==1920,report
        assert not errors,errors
        name=('file-source' if '/dist/' not in url else 'file-build') if url.startswith('file:') else url.split(':')[-1].strip('/')
        page.screenshot(path=out/(name+'.png'))
        print(json.dumps(report,ensure_ascii=True))
        page.close()
    page=browser.new_page(viewport={'width':1440,'height':900})
    page.route('http://127.0.0.1:4178/**',lambda route:route.abort())
    page.goto((root/'index.html').as_uri())
    page.wait_for_function("document.querySelector('#local-entry [role=status]')?.textContent.includes('尚未启动')")
    assert page.locator('#stage').is_hidden()
    assert page.get_by_role('link',name='进入自习室').get_attribute('href')=='http://127.0.0.1:4178/'
    page.screenshot(path=out/'server-not-running.png')
    print('PASSED normal entry, direct source/build HTML redirects, and stopped-server guidance')
    browser.close()
