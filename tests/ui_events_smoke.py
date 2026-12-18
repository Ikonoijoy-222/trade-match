"""Optional: browser smoke using a mocked API, no real user data or credentials."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from datetime import date, timedelta
import tempfile, json, os
root=Path(__file__).resolve().parents[1]/'public'
today=date.today().isoformat()
start=(date.today()+timedelta(days=3)).isoformat()
end=(date.today()+timedelta(days=4)).isoformat()
with sync_playwright() as p:
    browser=p.chromium.launch(**({'executable_path':os.environ['CHROMIUM_PATH']} if os.environ.get('CHROMIUM_PATH') else {}),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1)
    page.set_default_timeout(7000)
    errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
    user={'id':'only-my-id','nickname':'交換ユーザー','handle':'my_x','consent':True,'admin':True}
    saved=[];events=[]
    def serve(route):
        path=route.request.url.split('http://127.0.0.1:8765')[-1].split('?')[0]
        if path.startswith('/api/'):
            payload={'/api/config':{'open':True,'contact':'contact@example.com'},'/api/me':{'user':user},'/api/matches':{'matches':[],'more':False},'/api/requests':{'requests':[]},'/api/rules':{'rules':[]},'/api/events':{'events':[e for e in events if e['active']],'today':today},'/api/admin/events':{'events':events,'today':today}}.get(path,{'ok':True})
            if route.request.method=='POST':
                d=route.request.post_data_json
                if path=='/api/admin/events':
                    if d.get('id'):
                        row=next(e for e in events if e['id']==d['id']);row.update(group=d['group'],name=d['name'],venue=d['venue'],date=d['dates'][0])
                    else:
                        for i,day in enumerate(d['dates']):
                            events.append({'id':f'00000000-0000-4000-8000-{i:012d}','group':d['group'],'name':d['name'],'venue':d['venue'],'date':day,'active':True,'inUse':False})
                if path=='/api/admin/events/status':
                    next(e for e in events if e['id']==d['id'])['active']=d['active']
                if path=='/api/rules': saved.append(d)
                payload={'ok':True}
            route.fulfill(json=payload);return
        file=root/('index.html' if path=='/' else path.lstrip('/'))
        if file.exists() and file.is_file():route.fulfill(body=file.read_bytes(),content_type={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json'}[file.suffix])
        else: route.fulfill(status=404)
    page.route('http://127.0.0.1:8765/**',serve)
    page.goto('http://127.0.0.1:8765/')
    page.get_by_role('button',name='イベント管理',exact=True).click()
    page.locator('#event-admin-name').fill('テストコンサート')
    page.locator('#event-admin-venue').fill('テスト会場')
    page.locator('#event-admin-start').fill(start);page.locator('#event-admin-end').fill(end)
    page.get_by_role('button',name='＋ イベントを追加').click()
    page.get_by_text('受付中 2件 / 全2件').wait_for()
    assert len(events)==2
    page.get_by_role('button',name='編集',exact=True).first.click()
    page.locator('#event-admin-venue').fill('更新した会場')
    page.get_by_role('button',name='変更を保存').click()
    page.get_by_text('更新した会場',exact=True).wait_for()
    page.screenshot(path=os.environ.get('ADMIN_SCREENSHOT','/tmp/photo-match-v13-admin.png'),full_page=True)
    page.once('dialog',lambda d:d.accept())
    page.get_by_role('button',name='掲載停止',exact=True).first.click()
    page.get_by_text('受付中 1件 / 全2件').wait_for()
    page.locator('#admin-event-filter').select_option('closed')
    page.get_by_role('button',name='再掲載').click()
    page.get_by_text('受付中 2件 / 全2件').wait_for()
    page.get_by_role('button',name='譲・求登録').click()
    page.locator('#card-group').select_option('＝LOVE')
    page.locator('#catalog-select').select_option('equal-love/2026-december-2')
    page.locator('#item-select').select_option('noguchi-iori-hiki')
    page.get_by_role('button',name='＋ リストに追加').click()
    page.locator('#card-side').select_option('want')
    page.locator('#item-select').select_option('sasaki-maika-yori')
    page.get_by_role('button',name='＋ リストに追加').click()
    page.locator('#post').check()
    page.locator('#event-select').select_option(events[0]['id'])
    page.get_by_role('button',name='＋ 現地交換を追加').click()
    page.locator('#event-select').select_option(events[1]['id'])
    page.get_by_role('button',name='＋ 現地交換を追加').click()
    page.screenshot(path=os.environ.get('PICKER_SCREENSHOT','/tmp/photo-match-v13-picker.png'),full_page=True)
    page.get_by_role('button',name='募集を公開').click()
    page.get_by_text('募集を公開しました。').wait_for()
    assert saved and len(saved[0]['methods'])==3 and saved[0]['methods'][1]['eventId']==events[0]['id'],saved
    user['admin']=False
    page.reload();page.get_by_role('button',name='譲・求登録').wait_for();assert page.get_by_role('button',name='イベント管理',exact=True).count()==0
    assert not errors,errors
    browser.close();print('Mobile UI smoke PASS (mocked API)')
