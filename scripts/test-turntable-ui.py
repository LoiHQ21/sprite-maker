"""Offline browser regression for AI refinement in a production build.

Run bun run build, then install Playwright for Python and Chromium with
python -m pip install playwright
python -m playwright install chromium
python scripts/test-turntable-ui.py "/path/to/Samples/Ranger AI"

Use the bundled Windows sample or the extracted Ranger-AI-sample.zip. Supply
--chromium /path/to/chromium to use a local browser. Optional --shots DIR
writes screenshots. No API key or live service is used. The app renders the
real Ranger image and model sheets in Chromium using simulated Tauri commands.
"""

import argparse
import base64
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


BRIDGE = """
(() => {
  const settings = {activeWorkspaceId:'project', theme:'dark'};
  const workspace = {id:'project',name:'Test project',path:'/project'};
  const tree = {id:'sketch',projectId:'project',kind:'character',name:'Scout',slug:'scout'};
  const assets = [];
  window.edits = [];
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {unregisterListener:()=>{}};
  window.__TAURI_INTERNALS__ = {
    transformCallback:()=>1,
    convertFileSrc:path=>path,
    invoke:async(cmd,args)=>{
      switch(cmd) {
        case 'get_setting':return settings[args.key] ?? null;
        case 'set_setting':settings[args.key] = args.value;return;
        case 'load_sidebar_state':return {workspaces:[workspace],worktrees:[tree],conversations:[]};
        case 'touch_workspace':return workspace;
        case 'scan_assets':case 'list_assets':return assets;
        case 'plugin:dialog|open':return 'C:/Ranger.png';
        case 'import_asset': {
          const hero = {id:'hero',workspaceId:workspace.id,name:'Ranger',width:22,height:29,
            relativePath:'Ranger.png',category:'characters',createdAt:'2026-01-01',
            path:'data:image/png;base64,' + await window.samplePng('front')};
          assets.push(hero);
          return hero;
        }
        case 'detect_providers':return [{id:'test',providerType:'openai-compatible',
          status:'ready',hasApiKey:true,configurable:true,name:'Simulated image API',
          kind:'image',baseUrl:'https://example.invalid/v1',model:'fixture',modes:[],capabilities:{}}];
        case 'ai_turntable_edit': {
          const step = args.input.prompt.includes('semantic clothing mask') ? 'masks' : 'views';
          window.edits.push(step);
          if (step === 'masks' && window.edits.length === 2) throw 'Simulated mask failure';
          return window.samplePng(step);
        }
        default:return [];
      }
    },
  };
})();
"""


def run(page, options):
    build = Path(__file__).resolve().parents[1] / "build"
    images = {"front": "Ranger.png", "views": "1-views.png", "masks": "2-masks.png"}
    samples = {k: base64.b64encode((options.sample / f).read_bytes()).decode() for k, f in images.items()}
    errors = []

    def serve(route):
        url = urlsplit(route.request.url)
        file = (build / (url.path.lstrip("/") or "index.html")).resolve()
        if url.hostname != "tauri.localhost" or not file.is_relative_to(build) or not file.is_file():
            route.abort()
        else:
            route.fulfill(path=str(file))

    def click(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def capture(filename):
        if options.shots:
            page.screenshot(path=options.shots / (filename + ".png"))

    def pixels():
        return page.locator(".clothes canvas").evaluate("el=>el.toDataURL()")

    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", serve)
    page.expose_function("samplePng", lambda name: samples[name])
    page.add_init_script(BRIDGE)
    page.goto("http://tauri.localhost/")
    click("Turntable")
    click("One image")
    click("Import PNG or WebP")
    click("AI refinement")
    click("Generate · 2 edits")
    expect(page.get_by_text("Simulated mask failure")).to_be_visible()
    expect(page.get_by_label("AI task")).to_have_value("masks")
    expect(page.get_by_text("Applied 7 views", exact=True)).to_be_visible()
    capture("mask-retry")
    click("Generate · 1 edit")
    expect(page.get_by_text("Applied 8 clothing masks", exact=True)).to_be_visible()
    assert page.evaluate("window.edits") == ["views", "masks", "masks"]
    print("PASS  Mask retry kept all seven views and sent one request")

    click("Edit NE · AI")
    page.get_by_role("checkbox", name="Only NE").check()
    original = pixels()
    click("Headwear")
    page.locator(".clothes canvas").click()
    expect(page.get_by_text("Hand painted", exact=True)).to_be_visible()
    painted = pixels()
    assert painted != original
    expect(page.locator(".refine .primary")).to_be_disabled()
    expect(page.get_by_role("button", name="Undo last pass")).to_be_disabled()
    click("Edit S · Original")
    click("Edit NE · AI")
    page.get_by_title("Undo mask edit").click()
    expect(page.get_by_text("AI mask", exact=True)).to_be_visible()
    expect(page.locator(".refine .primary")).to_be_enabled()
    assert pixels() == original
    capture("restored-mask")
    page.get_by_title("Redo mask edit").click()
    assert pixels() == painted
    print("PASS  Switching direction preserved Undo, Redo and label ownership")

    page.keyboard.press("Escape")
    expect(page.get_by_role("button", name="Keep editing")).to_be_visible()
    capture("discard-guard")
    click("Keep editing")
    click("Change image")
    click("Keep editing")
    assert pixels() == painted
    print("PASS  Escape and Change image kept the draft available")

    page.get_by_label("AI task").select_option("views")
    details = "Small silver belt buckle"
    page.get_by_label("Hidden details").fill(details)
    click("Preview walk")
    page.wait_for_function("document.querySelectorAll('.thumbs canvas').length === 8 && !document.querySelector('.building')")
    click("Home")
    click("Turntable")
    click("Gear")
    click("Edit clothing mask")
    click("AI refinement")
    click("Edit NE · AI")
    expect(page.get_by_label("Hidden details")).to_have_value(details)
    expect(page.get_by_text("Hand painted", exact=True)).to_be_visible()
    assert pixels() == painted
    capture("reopened")
    assert not errors, errors
    print("PASS  Reopening restored the edited mask, lock and current character notes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sample", type=Path)
    parser.add_argument("--chromium")
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, executable_path=args.chromium)
        run(browser.new_page(viewport={"width": 1440, "height": 900}), args)
        browser.close()
