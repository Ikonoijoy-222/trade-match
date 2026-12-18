# Optional: pip install playwright; Chromium installed at /usr/bin/chromium.
from playwright.sync_api import sync_playwright
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]/'public'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
    user={'id':'only-my-id','nickname':'交換ユーザー','handle':'my_x','consent':True}
    saved=[]
    def serve(route):
        url=route.request.url.split('http://127.0.0.1:8765')[-1]; path=url.split('?')[0]
        if path.startswith('/api/'):
            payload={'/api/config':{'open':True,'contact':'contact@example.com'},'/api/me':{'user':user},'/api/matches':{'matches':[],'more':False},'/api/requests':{'requests':[]},'/api/rules':{'rules':[]}}.get(path,{'ok':True})
            if path=='/api/rules' and route.request.method=='POST': saved.append(route.request.post_data_json); payload={'ok':True}
            route.fulfill(json=payload); return
        file=root/('index.html' if path=='/' else path.lstrip('/'))
        if file.exists(): route.fulfill(body=file.read_bytes(),content_type={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json'}[file.suffix])
        else: route.fulfill(status=404)
    page.route('http://127.0.0.1:8765/**',serve);page.goto('http://127.0.0.1:8765/')
    page.get_by_role('button',name='譲・求登録').click()
    page.locator('#card-group').select_option('＝LOVE')
    page.locator('#catalog-select').select_option('equal-love/2026-december-2')
    page.locator('#item-select').select_option('noguchi-iori-hiki')
    page.get_by_role('button',name='＋ リストに追加').click()
    page.locator('#card-side').select_option('want')
    page.locator('#card-group').select_option('≠ME')
    page.locator('#catalog-select').select_option('not-equal-me/2026-grand-concert')
    page.locator('#item-select').select_option('ogi-hana-yori')
    page.get_by_role('button',name='＋ リストに追加').click()
    page.locator('#card-group').select_option('≒JOY')
    page.locator('#catalog-select').select_option('nearly-equal-joy/2026-tour-final')
    page.locator('#item-select').select_option('takahashi-mai-yori')
    page.get_by_role('button',name='＋ リストに追加').click()
    page.locator('#card-mode').select_option('all');page.locator('#post').check();page.locator('#event-name').fill('公演');page.locator('#event-date').fill('2027-01-10');page.get_by_role('button',name='＋ 現地交換を追加').click();page.get_by_role('button',name='募集を公開').click();page.wait_for_timeout(300)
    assert saved and len(saved[0]['want'])==2 and len(saved[0]['methods'])==2 and saved[0]['mode']=='all',saved
    page.get_by_role('button',name='設定',exact=True).click();assert page.get_by_text('only-my-id').is_visible();assert not errors,errors
    page.screenshot(path='/mnt/data/photo-match-release-v12-ui.png',full_page=True)
    browser.close();print('UI smoke PASS')
