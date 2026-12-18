# Optional: pip install playwright; Chromium installed at /usr/bin/chromium.
from playwright.sync_api import sync_playwright
from pathlib import Path
from datetime import date,timedelta
import json,os
root=Path(__file__).resolve().parents[1]/'public'
with sync_playwright() as p:
    browser=p.chromium.launch(**({'executable_path':os.environ['CHROMIUM_PATH']} if os.environ.get('CHROMIUM_PATH') else {}),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
    user={'id':'only-my-id','nickname':'交換ユーザー','handle':'my_x','consent':True}
    saved=[]
    today=date.today().isoformat(); day=(date.today()+timedelta(days=2)).isoformat(); event={'id':'00000000-0000-4000-8000-000000000001','group':'＝LOVE','name':'公演','venue':'会場','date':day,'active':True}
    def serve(route):
        url=route.request.url.split('http://127.0.0.1:8765')[-1]; path=url.split('?')[0]
        if path.startswith('/api/'):
            payload={'/api/config':{'open':True,'contact':'contact@example.com'},'/api/me':{'user':user},'/api/matches':{'matches':[],'more':False},'/api/requests':{'requests':[]},'/api/rules':{'rules':[]},'/api/events':{'events':[event],'today':today}}.get(path,{'ok':True})
            if path=='/api/rules' and route.request.method=='POST': saved.append(route.request.post_data_json); payload={'ok':True}
            route.fulfill(json=payload); return
        file=root/('index.html' if path=='/' else path.lstrip('/'))
        if file.exists(): route.fulfill(body=file.read_bytes(),content_type={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json'}[file.suffix])
        else: route.fulfill(status=404)
    page.route('http://127.0.0.1:8765/**',serve)
    # Deliberate image failure: text selection must remain usable.
    page.route('https://my-ideals-ikonoijoy-prod.chocomonaka.dev/**', lambda route:route.fulfill(status=404))
    page.goto('http://127.0.0.1:8765/')
    page.get_by_role('button',name='譲・求登録').click()
    page.locator('#card-group').select_option('＝LOVE')
    page.locator('#catalog-select').select_option('equal-love/2026-december-2')
    page.locator('#photo-query').fill('野口衣織')
    target=page.locator('button[data-item="noguchi-iori-hiki"]')
    assert target.is_visible() and not page.locator('button[data-item="otani-emiri-hiki"]').is_visible()
    target.click()
    assert target.get_attribute('aria-pressed')=='true' and page.locator('#item-select').input_value()=='noguchi-iori-hiki'
    img=target.locator('img')
    assert img.get_attribute('referrerpolicy')=='no-referrer'
    assert img.get_attribute('src').endswith('/2026-december-2/noguchi-iori-hiki.83aa4b89e159c5fe.webp')
    page.wait_for_function("""document.querySelector('button[data-item="noguchi-iori-hiki"] .photo-frame')?.classList.contains('unavailable')""")
    page.get_by_role('button',name='＋ リストに追加').click()
    assert page.locator('.photo-cardline img[src*="noguchi-iori-hiki"]').count()==1
    page.locator('#card-side').select_option('want')
    page.locator('#card-group').select_option('≠ME')
    page.locator('#catalog-select').select_option('not-equal-me/2026-grand-concert')
    page.locator('#item-select').select_option('ogi-hana-yori')
    page.get_by_role('button',name='＋ リストに追加').click()
    page.locator('#card-group').select_option('≒JOY')
    page.locator('#catalog-select').select_option('nearly-equal-joy/2026-tour-final')
    page.locator('#item-select').select_option('takahashi-mai-yori')
    page.get_by_role('button',name='＋ リストに追加').click()
    page.locator('#card-mode').select_option('all');page.locator('#post').check();page.locator('#event-select').select_option(event['id']);page.get_by_role('button',name='＋ 現地交換を追加').click();page.get_by_role('button',name='募集を公開').click();page.wait_for_timeout(300)
    assert saved and len(saved[0]['want'])==2 and len(saved[0]['methods'])==2 and saved[0]['mode']=='all',saved
    page.get_by_role('button',name='設定',exact=True).click();assert page.get_by_text('only-my-id').is_visible();assert not errors,errors
    page.screenshot(path=os.environ.get('UI_SCREENSHOT','/tmp/photo-match-release-v13-ui.png'),full_page=True)
    browser.close();print('UI smoke PASS')
