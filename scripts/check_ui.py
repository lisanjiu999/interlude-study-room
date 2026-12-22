"""Verify normal game entry points, media, two seats, responsive framing and persisted state."""
import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright
parser=argparse.ArgumentParser()
parser.add_argument("--url",default="http://127.0.0.1:4178")
parser.add_argument("--out",type=Path,required=True)
parser.add_argument("--browser",help="Optional Chromium executable")
args=parser.parse_args()
args.out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=args.browser,args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    page=browser.new_page(viewport={"width":1440,"height":900},device_scale_factor=1)
    errors=[]
    page.add_init_script("""
        window.playedClips = [];
        const play = HTMLMediaElement.prototype.play;
        const tracked = new WeakSet();
        HTMLMediaElement.prototype.play = function (...args) {
            if (this.src.includes('/voice/') && !tracked.has(this)) {
                tracked.add(this);
                this.addEventListener('ended', () => {
                    window.playedClips.push({url: this.currentSrc, seconds: this.currentTime});
                });
            }
            return play.apply(this, args);
        };
    """)
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.on("console",lambda m: print("console",m.text[:300]) if m.type=="error" else None)
    page.goto(args.url,wait_until="domcontentloaded")
    page.wait_for_selector("#stage[data-ready]",timeout=95000)
    assert page.locator("#stage").get_attribute("data-ready")=="true"
    def wake():
        page.mouse.move(28,35)
        page.mouse.move(40,40)
    def open_leaf(id):
        wake()
        page.locator("button[data-open="+id+"]:visible").last.click()
    def shot(name):
        page.screenshot(path=args.out/(name+".png"))
    wake();shot("sofa")
    wake();page.click("#swap");page.wait_for_selector("#stage[data-seat=computer]:not(.changing)")
    page.wait_for_timeout(450);wake();shot("computer")
    open_leaf("partner");page.click("[data-act=wave]");page.wait_for_timeout(1000);shot("wave")
    page.wait_for_function("playedClips.some(clip => clip.url.endsWith('/voice/hello.wav') && clip.seconds > 2.5)")
    open_leaf("timer");page.fill("#note","读完今天这一章");page.click("#toggle-session");page.wait_for_timeout(1100)
    open_leaf("timer");page.click("#toggle-session")
    page.wait_for_function("document.querySelector('#timer-state').textContent==='已暂停'")
    frozen=page.locator("#clock").inner_text()
    page.reload();page.wait_for_selector("#stage[data-ready=true]");open_leaf("timer")
    assert page.locator('#timer-state').inner_text()=='已暂停'
    assert frozen==page.locator("#clock").inner_text()
    page.click("#toggle-session");page.wait_for_selector("#sheet",state="hidden")
    open_leaf("timer");page.click("#stop-session")
    page.wait_for_selector("#stop-session",state="hidden")
    page.click("#close-sheet")
    open_leaf("journal");assert page.get_by_text("读完今天这一章").is_visible();page.keyboard.press("Escape")
    open_leaf("sound");page.click(".audio-toggle");page.wait_for_selector(".audio-toggle[title='暂停声景']")
    page.click("text=河畔晨读");assert page.locator("#level-stream").input_value()=="48"
    assert page.get_by_label("小深的声音",exact=True).input_value()=="74"
    shot("sound")
    page.get_by_text("唱片与本地音乐",exact=True).click()
    page.locator("#import-music").set_input_files(str(Path(__file__).resolve().parents[1]/"public/audio/wind.ogg"))
    page.wait_for_selector("button[title='选择 wind']")
    page.reload();page.wait_for_selector("#stage[data-ready=true]");open_leaf("sound")
    page.get_by_text("唱片与本地音乐",exact=True).click()
    page.click("button[title='移除 wind']");page.wait_for_selector("button[title='移除 wind']",state="detached")
    page.keyboard.press("Escape");page.keyboard.press("h")
    assert "hidden-hud" in page.locator("#stage").get_attribute("class")
    page.keyboard.press("h");page.set_viewport_size({"width":390,"height":844});wake();shot("mobile-computer")
    wake();page.click("#swap");page.wait_for_selector("#stage[data-seat=sofa]:not(.changing)");page.wait_for_timeout(450);wake();shot("mobile-sofa")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors,errors
    print("PASSED two seats, character replies, session persistence, journal, sound mix, local import/removal, hidden HUD and portrait layout.")
    browser.close()

