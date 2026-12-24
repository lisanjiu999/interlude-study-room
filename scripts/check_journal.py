"""Exercise journal imports and simultaneous timer operations in isolated tabs."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--url', default='http://127.0.0.1:4178/')
parser.add_argument('--out', type=Path, default=Path('output/journal-check'))
parser.add_argument('--browser')
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)
errors = []


def click(page, selector):
    page.eval_on_selector(selector, 'el => el.click()')


def upload(page, records):
    data = json.dumps(records, ensure_ascii=False).encode()
    page.set_input_files('#import-journal', dict(name='journal.json', mimeType='application/json', buffer=data))


def hold():
    a.evaluate("""() => { navigator.locks.request('interlude.session',
        () => new Promise(resolve => window.unlock = resolve)) }""")
    a.wait_for_function("!!window.unlock")


def release():
    a.wait_for_function("async () => (await navigator.locks.query()).pending.filter(l=>l.name==='interlude.session').length>=2")
    a.evaluate("unlock(); window.unlock=null")


def disk():
    return a.evaluate("JSON.parse(localStorage['interlude.session'])")


def shot(name):
    a.wait_for_timeout(600)
    assert a.eval_on_selector('#sheet', 'el=>el.scrollWidth<=el.clientWidth')
    a.screenshot(path=args.out / (name+'.png'))


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=args.browser, headless=True,
                                 args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    context = browser.new_context(timezone_id='Asia/Shanghai', viewport=dict(width=1440,height=900))
    context.add_init_script("""
        const RealDate=Date;
        window.now=new RealDate('2026-12-13T23:58:00+08:00').valueOf();
        window.Date=class extends RealDate{
            constructor(...args){super(...(args.length?args:[window.now]))}
            static now(){return window.now}
        };
        const save=Storage.prototype.setItem;
        Storage.prototype.setItem=function(k,v){
            if(window.noSpace && k==='interlude.session')throw new DOMException('full','QuotaExceededError');
            save.call(this,k,v);
        };
        localStorage.setItem('interlude.preferences',JSON.stringify({focus:3,break:5,autoBreak:true,companion:'quiet'}));
    """)
    a, b = context.new_page(), context.new_page()
    # Keep one full 3D scene for screenshots and a lightweight second writer.
    b.route('**/src/scene.js*', lambda route: route.fulfill(content_type='text/javascript',
            body='export function startScene(){return {setMotion(){}, setView(){}}}'))
    for page in [a,b]:
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.set_default_timeout(45000)
        page.goto(args.url,wait_until='domcontentloaded')
        page.wait_for_function("!!document.querySelector('#toggle-session').onclick")
        assert page.evaluate('!!navigator.locks')
        click(page,'#clock-open')
    start = a.evaluate('now')
    hold()
    for page,text in [(a,'读完这一章'),(b,'整理书摘')]:
        page.fill('#checklist-input',text)
        page.eval_on_selector('#checklist-form','form=>form.requestSubmit()')
    release()
    a.wait_for_timeout(300)
    for page in [a,b]:
        page.wait_for_function("document.querySelectorAll('#checklist-items li').length===2",timeout=15000,polling=100)
    hold()
    for page in [a,b]:
        page.fill('#note','雨夜读书')
        click(page,'#toggle-session')
    release()
    for page in [a,b]:
        page.wait_for_function("document.querySelector('#timer-state').textContent==='专注中'")
        click(page,'#close-sheet')
        click(page,'.room-tools [data-open=journal]')
    active = disk()['active']
    assert len(active['tasks']) == 2 and 'draftTasks' not in disk()
    record = dict(id='a',kind='free',started=start-1800000,ended=start-600000,ms=1200000,note='窗边摘录')
    other = dict(record,id='b',note='复习')
    hold()
    upload(a,[record,record,None,dict(record,id=active['id'])])
    upload(b,[other])
    release()
    for page in [a,b]:
        page.wait_for_function("document.querySelectorAll('.record').length===2",timeout=12000)
        page.wait_for_function("!document.querySelector('#import-journal').disabled")
    assert disk()['active']==active and {r['id'] for r in disk()['history']}=={'a','b'}
    assert '重复 2 条' in a.inner_text('#import-result') and '无效 1 条' in a.inner_text('#import-result')
    for i in range(4):
        hold()
        upload(a,[dict(record,id='left-'+str(i))])
        upload(b,[dict(record,id='right-'+str(i))])
        release()
        expected=4+2*i
        for page in [a,b]:
            page.wait_for_function('(count)=>document.querySelectorAll(".record").length>=count',arg=expected,timeout=12000)
            page.wait_for_function("!document.querySelector('#import-journal').disabled")
        assert len(disk()['history'])==expected
    hold()
    for page in [a,b]:
        page.evaluate("now+=8*3600000; window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))")
    release()
    for page in [a,b]:
        page.wait_for_function("document.querySelectorAll('.record').length===12")
        assert page.inner_text('#today-min')=='3' and page.inner_text('#today-count')=='1'
        assert page.locator('.night').count()==1
    history = disk()['history']
    assert not disk()['active'] and [r['ended']-start for r in history[:2]]==[480000,180000]
    assert len({r['id'] for r in history})==12
    a.bring_to_front()
    a.wait_for_selector('#stage[data-ready=true]',timeout=120000)
    a.mouse.move(800,430)
    click(a,'.calendar-day[aria-current=date]')
    shot('desktop')
    a.set_viewport_size(dict(width=390,height=844))
    shot('mobile')
    a.set_viewport_size(dict(width=320,height=660))
    shot('narrow')
    a.set_viewport_size(dict(width=390,height=844))
    a.evaluate("window.noSpace=true")
    upload(a,[dict(record,id='blocked')])
    a.wait_for_function("document.querySelector('#import-result').innerText.includes('空间不足')")
    assert disk()['history']==history
    shot('blocked')
    click(a,'#close-sheet')
    click(a,'#clock-open')
    click(a,'[data-mode=free]')
    click(a,'#toggle-session')
    a.wait_for_selector('#save-state',state='visible')
    a.evaluate('now+=70000')
    click(a,'#clock-open')
    click(a,'#stop-session')
    a.wait_for_function("document.querySelector('#stop-session').hidden")
    assert '已保存' not in a.inner_text('#toast')
    click(a,'#close-sheet')
    click(a,'#save-state')
    assert a.inner_text('#today-min')=='4'
    assert disk()['history']==history
    shot('unsaved')
    a.evaluate('window.noSpace=false')
    click(a,'#retry-save')
    a.wait_for_selector('#storage-note',state='hidden')
    assert len(disk()['history'])==len(history)+1 and not disk()['active']
    assert all(r['id']!='blocked' for r in disk()['history'])
    click(a,'#clear-journal-day')
    upload(a,[dict(record,id=str(i)) for i in range(35)])
    a.wait_for_selector('#more-records',state='visible')
    assert a.locator('.record').count()==30
    click(a,'#more-records')
    assert a.locator('.record').count()==len(history)+36
    assert not errors, errors
    print('PASS concurrent tasks/start/import/wake, midnight totals, quota rollback/retry and pagination')
    browser.close()
