"""Verify the live drink, window layer and production controls through the normal buttons."""
import argparse
import io
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--url',default='http://127.0.0.1:4179/')
parser.add_argument('--browser',default='C:/Users/LENOVO/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe')
parser.add_argument('--out',type=Path,default=Path('output/woodland/production'))
parser.add_argument('--width',type=int,default=1152)
parser.add_argument('--height',type=int,default=720)
parser.add_argument('--timeout',type=int,default=65000)
args = parser.parse_args()
args.out.mkdir(parents=True,exist_ok=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=args.browser,headless=True,
        args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    page = browser.new_page(viewport={'width':args.width,'height':args.height})
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda msg: errors.append(msg.text) if msg.type=='error' else None)
    page.goto(args.url,wait_until='domcontentloaded')
    page.wait_for_selector('#stage[data-river=ready][data-cup=ready][data-ready=true]',timeout=90000)
    def open_sheet(name):
        page.mouse.move(20,30)
        page.mouse.move(32,34)
        page.locator(f'.room-tools [data-open={name}]').click()
    def gesture(name):
        open_sheet('partner')
        page.locator(f'#partner [data-act={name}]').click()
    def expect(active):
        page.wait_for_selector('#stage[data-interaction='+active+']',timeout=args.timeout)
    def picture(name):
        return Image.open(io.BytesIO(page.screenshot(path=args.out/(name+'.png')))).convert('RGB')
    # A quiet corner of the glass, away from the character, UI, water and window frame.
    page.keyboard.press('h')
    one=picture('sofa')
    page.wait_for_timeout(1450)
    two=picture('sofa-wind')
    tree_box=tuple(round(n*(args.width/1152 if i%2==0 else args.height/720)) for i,n in enumerate((14,48,180,158)))
    change=np.abs(np.array(one.crop(tree_box),int)-np.array(two.crop(tree_box),int))
    assert (change.max(axis=2)>3).mean()>.02,'The visible foliage did not move'
    page.keyboard.press('h')
    gesture('drink')
    expect('drink')
    page.wait_for_selector('#stage.drinking')
    gesture('drink')
    assert page.locator('#stage').get_attribute('data-queued')=='0'
    gesture('wave')
    assert page.locator('#stage').get_attribute('data-queued')=='1'
    expect('wave')
    assert not page.locator('#stage.drinking').count()
    expect('idle')

    page.keyboard.press('c')
    page.wait_for_selector('#stage[data-seat=computer]:not(.changing)')
    expect('idle')
    open_sheet('cup')
    page.locator('#cup [data-act=drink]').click()
    expect('drink')
    page.wait_for_timeout(4300)
    open_sheet('partner')
    page.locator('#cancel-interaction').click()
    page.locator('#partner [data-act=cheer]').click()
    expect('cheer')
    page.wait_for_selector('#stage:not(.drinking)',timeout=30000)
    expect('idle')
    # A user-requested sip still completes when ambient motion is switched off.
    open_sheet('partner')
    toggle=page.locator('#motion')
    if not toggle.count():
        raise AssertionError('Motion control missing')
    if toggle.is_checked():toggle.uncheck()
    page.locator('#partner [data-act=drink]').click()
    expect('drink')
    page.wait_for_selector('#stage.drinking')
    expect('idle')
    assert not page.locator('#stage.drinking').count()
    picture('computer')
    assert not errors,errors
    print('PASS: foliage moved, duplicate cup request merged, wave waited, cancellation recovered, reduced-motion drink completed')
    browser.close()
