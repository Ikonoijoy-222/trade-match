import {test} from 'node:test';
import assert from 'node:assert/strict';

test('利用状況UI：管理者タブ・集計表示・更新・通信失敗・一般ユーザー非表示（DOM/APIモック）',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const originalFetch=globalThis.fetch;
 const originalDocument=globalThis.document;
 let elements=new Map(),handlers=new Map(),admin=true,statsCalls=0,failStats=false;
 const element=id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',style:{},hidden:false});return elements.get(id)};
 globalThis.document={getElementById:element,querySelectorAll:()=>[],addEventListener:(event,fn)=>handlers.set(event,fn)};
 const mockUser=()=>({id:'private-id',handle:'private-handle',nickname:'test',consent:true,admin});
 globalThis.fetch=async path=>{
  const p=String(path);
  const payloads={'/api/config':{open:true},'/api/me':{user:mockUser()},'/catalog.json':{series:[]},'/photo-sources.json':{},'/api/rules':{rules:[]},'/api/requests':{requests:[]},'/api/matches?offset=0&category=photo&scope=all&split=1':{matches:[],more:false},'/api/notifications':{items:[],unread:0,pushAvailable:false},'/api/events':{events:[],today:'2026-12-19'}};
  if(p==='/api/admin/stats'){
   statsCalls++;
   if(failStats)return Response.json({error:'通信エラー'},{status:500});
   return Response.json({asOf:Date.now(),users:{registered:100+statsCalls,new7d:7,eligible:90,banned:1,active24h:12,active7d:25,active30d:60},rules:{active:33,owners:20},requests:{created7d:10,accepted7d:3,pending:2,approvedFromCreated7d:3,approvalRate7d:30},reports:{unresolved:1},daily:[{day:'2026-12-18',newUsers:5,activeUsers:null},{day:'2026-12-19',newUsers:2,activeUsers:12}],trackingStarted:'2026-12-19'});
  }
  assert(p in payloads,p);
  return Response.json(payloads[p]);
 };
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const click=async dataset=>{handlers.get('click')({target:{closest:()=>({dataset})}});await settle();};
 try{
  await import('../public/app.js?admin-test');await settle();
  assert.match(element('nav').innerHTML,/data-tab="adminstats".*利用状況/);
  await click({tab:'adminstats'});
  assert.match(element('app').innerHTML,/現在の登録者数/);
  assert.match(element('app').innerHTML,/101/);
  assert.match(element('app').innerHTML,/直近24時間/);
  assert.match(element('app').innerHTML,/日別の利用推移/);
  assert.match(element('app').innerHTML,/30.0%/);
  assert.match(element('app').innerHTML,/未計測/);
  assert.doesNotMatch(element('app').innerHTML,/連絡先公開中/);
  assert.match(element('app').innerHTML,/2026-12-19：12人/);
  assert.equal(statsCalls,1);
  await click({action:'stats-reload'});
  assert.match(element('app').innerHTML,/102/);
  assert.equal(statsCalls,2);
  // Failure must not display stale numbers nor false zero counts.
  failStats=true;
  await click({action:'stats-reload'});
  assert.match(element('app').innerHTML,/利用状況を取得できていません/);
  assert.doesNotMatch(element('app').innerHTML,/102/);
  admin=false;elements.clear();handlers.clear();
  await import('../public/app.js?regular-test');await settle();
  assert.doesNotMatch(element('nav').innerHTML,/adminstats|利用状況/);
  assert.equal(statsCalls,3);
 }finally{
  t.mock.timers.runAll();
  globalThis.fetch=originalFetch;
  if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;
 }
});

test('意見箱UI：投稿・匿名表示・安全な本文表示・理由付き確認・閉じる・一般ユーザー非表示（DOM/APIモック）',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const original={fetch:globalThis.fetch,document:globalThis.document,prompt:globalThis.prompt,confirm:globalThis.confirm};
 let elements=new Map(),handlers=new Map(),admin=true,posted=[],revealCalls=0;
 const element=id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',style:{},hidden:false});return elements.get(id)};
 globalThis.document={getElementById:element,querySelectorAll:()=>[],addEventListener:(event,fn)=>handlers.set(event,fn)};
 globalThis.prompt=()=> '迷惑行為に関する確認のため';
 globalThis.confirm=()=>true;
 const item={id:'feedback-1',category:'要望',message:'<img src=x onerror=alert(1)>',created:Date.now(),resolved:0,revealCount:0};
 globalThis.fetch=async(path,opts)=>{
  const p=String(path);
  if(p==='/api/feedback'){posted.push(JSON.parse(opts.body));return Response.json({ok:true})}
  if(p.startsWith('/api/admin/feedback?'))return Response.json({items:[item],counts:{total:1,unresolved:1},more:false});
  if(p==='/api/admin/feedback/reveal'){revealCalls++;assert.equal(JSON.parse(opts.body).confirm,true);return Response.json({author:{userId:'secret-id',handle:'secret-handle'}})}
  const payloads={'/api/config':{open:true},'/api/me':{user:{id:'my-id',handle:'test',nickname:'test',consent:true,admin}},'/catalog.json':{series:[]},'/photo-sources.json':{},'/api/rules':{rules:[]},'/api/requests':{requests:[]},'/api/matches?offset=0&category=photo&scope=all&split=1':{matches:[],more:false},'/api/notifications':{items:[],unread:0,pushAvailable:false},'/api/events':{events:[],today:'2026-12-19'}};
  assert(p in payloads,p);
  return Response.json(payloads[p]);
 };
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const click=async dataset=>{handlers.get('click')({target:{closest:()=>({dataset})}});await settle();};
 try{
  await import('../public/app.js?feedback-admin-test');await settle();
  await click({tab:'feedback'});
  assert.match(element('app').innerHTML,/匿名で送信する/);
  assert.match(element('app').innerHTML,/完全匿名ではありません/);
  element('feedback-category').value='不具合';element('feedback-message').value='テスト';element('feedback-ack').checked=true;
  handlers.get('submit')({preventDefault(){},target:{id:'feedback-form'}});await settle();
  assert.deepEqual(posted,[{category:'不具合',message:'テスト',acknowledged:true}]);
  await click({tab:'adminfeedback'});
  assert.match(element('app').innerHTML,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(element('app').innerHTML,/secret-handle|<img src=x/);
  await click({action:'feedback-reveal',index:'0'});
  assert.match(element('app').innerHTML,/@secret-handle/);assert.equal(revealCalls,1);
  await click({action:'feedback-hide'});
  assert.doesNotMatch(element('app').innerHTML,/secret-handle/);
  admin=false;elements.clear();handlers.clear();
  await import('../public/app.js?feedback-regular-test');await settle();
  assert.match(element('nav').innerHTML,/意見箱/);
  assert.doesNotMatch(element('nav').innerHTML,/意見箱管理/);
 }finally{
  t.mock.timers.runAll();
  for(const [key,value] of Object.entries(original)){if(value===undefined)delete globalThis[key];else globalThis[key]=value}
 }
});
