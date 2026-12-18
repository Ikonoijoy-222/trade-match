import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cardKey} from '../public/match.js';

test('Ver.1.6 UI：在庫選択・一括公開・順位、イベント別候補、通知一覧（DOM/APIモック）',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const original={fetch:globalThis.fetch,document:globalThis.document,confirm:globalThis.confirm,prompt:globalThis.prompt};
 const elements=new Map(),handlers=new Map();
 const values={'card-group':'≒JOY','card-series':'衣装','catalog-select':'','card-member':'乙','card-type':'ヨリ','card-edition':'通常','card-qty':'1','card-side':'want','card-mode':'any','event-select':'','event-group':'all','catalog-query':'','photo-query':'','item-select':''};
 const elem=id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',hidden:false,style:{},querySelectorAll:()=>[],value:values[id]??''});return elements.get(id)};
 globalThis.document={getElementById:elem,querySelectorAll:()=>[],addEventListener:(event,fn)=>handlers.set(event,fn)};
 globalThis.confirm=()=>true;globalThis.prompt=()=> '4';
 const a={group:'≒JOY',series:'衣装',seriesId:'',itemId:'',member:'甲',type:'ヨリ',edition:'通常',qty:1};
 const b={...a,member:'乙'};
 const event={id:'event-1',name:'テスト会場',date:'2027-01-20',group:'≒JOY',venue:'会場',active:true,ruleCount:6,userCount:4};
 const offers=[{key:cardKey(a),card:a,qty:2,reserved:0,available:2}];let bulk,read=false,matchPaths=[];
 globalThis.fetch=async(path,opts)=>{
  const p=String(path);
  if(p.startsWith('/api/matches?')){matchPaths.push(p);return Response.json({matches:p.includes('event=')?[{a:'a',b:'b',nickname:'相手',give:[a],take:[b],priority:3,methods:[{kind:'event',eventId:event.id,name:event.name,date:event.date,venue:event.venue}]}]:[],more:false,next:100})}
  if(p==='/api/rules/bulk'){bulk=JSON.parse(opts.body);return Response.json({ok:true,count:bulk.give.reduce((n,c)=>n+c.qty,0)})}
  if(p==='/api/notifications/read'){read=true;return Response.json({ok:true})}
  if(p==='/api/notifications')return Response.json({items:[{id:1,kind:'match',created:Date.now(),readAt:read?Date.now():null}],unread:read?0:1,pushAvailable:false});
  if(p==='/api/inventory?category=photo')return Response.json({items:offers,more:false});
  const payloads={'/api/config':{open:true,inventoryPage:true},'/api/me':{user:{id:'id',nickname:'ユーザー',handle:'owner',consent:true,admin:false}},'/catalog.json':{series:[]},'/photo-sources.json':{},'/api/rules':{rules:[]},'/api/requests':{requests:[]},'/api/events':{events:[event],today:'2026-12-19'},'/api/events/summary?category=photo':{events:[event],today:'2026-12-19'}};
  assert(p in payloads,p);return Response.json(payloads[p]);
 };
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const click=async dataset=>{handlers.get('click')({target:{closest:()=>({dataset})}});await settle();await settle()};
 try{
  await import('../public/app.js?v16-ui');await settle();await settle();
  assert.match(elem('nav').innerHTML,/在庫管理/);assert.match(elem('nav').innerHTML,/通知/);
  await click({tab:'inventory'});
  assert.match(elem('app').innerHTML,/利用可能/);assert.match(elem('app').innerHTML,/譲に追加/);
  await click({action:'inventory-add-give',index:'0'});
  assert.match(elem('app').innerHTML,/譲を1枚ずつ一括公開/);
  handlers.get('submit')({preventDefault(){},target:{id:'card-form'}});await settle();
  handlers.get('change')({target:{matches:s=>s==='[data-priority-index]',dataset:{priorityIndex:'0'},value:'3'}});
  handlers.get('change')({target:{matches:()=>false,id:'post',checked:true}});
  await click({action:'bulk-save'});
  assert.equal(bulk.give[0].member,'甲');assert.equal(bulk.want[0].member,'乙');assert.equal(bulk.want[0].priority,3);assert.equal(bulk.methods[0].kind,'post');
  await click({tab:'eventspace'});assert.match(elem('app').innerHTML,/募集ユーザー/);
  await click({action:'event-open',index:'0'});assert(matchPaths.some(p=>p.includes('event=event-1')));assert.match(elem('app').innerHTML,/最優先/);assert.match(elem('app').innerHTML,/交換希望を申請する/);
  await click({tab:'notifications'});assert.match(elem('app').innerHTML,/新しい交換候補があります/);assert.match(elem('app').innerHTML,/端末通知は準備中/);
  await click({action:'notices-read'});assert.equal(read,true);assert.match(elem('app').innerHTML,/未読 0件/);
 }finally{
  t.mock.timers.runAll();
  for(const [k,v] of Object.entries(original)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}
 }
});

test('Ver.1.7 カテゴリ別画面と在庫管理の一時非表示',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const original={fetch:globalThis.fetch,document:globalThis.document,confirm:globalThis.confirm};
 const elements=new Map(),handlers=new Map();
 const elem=id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',hidden:false,style:{},querySelectorAll:()=>[],value:''});return elements.get(id)};
 globalThis.document={getElementById:elem,querySelectorAll:()=>[],addEventListener:(event,fn)=>handlers.set(event,fn)};
 globalThis.confirm=()=>true;
 const photo={group:'≒JOY',series:'生写真だけの商品',member:'甲',type:'ヨリ',edition:'通常',qty:1};
 const mini={...photo,series:'ミニフォトだけの商品',category:'mini-photo'};
 const id={...photo,series:'IDだけの商品',category:'id-photo'};
 const rule=(c)=>({id:c.series,give:[c],want:[c],methods:[{kind:'post'}],mode:'any',expires:Date.now()+1000});
 const calls=[];
 globalThis.fetch=async(path,opts)=>{
  const p=String(path);calls.push(p);
  if(p.startsWith('/api/matches?'))return Response.json({matches:[],more:false});
  const payloads={'/api/config':{open:true,inventoryPage:false},'/api/me':{user:{id:'id',nickname:'ユーザー',handle:'owner',consent:true,admin:false}},'/catalog.json':{series:[]},'/photo-sources.json':{},'/api/rules':{rules:[rule(photo),rule(mini),rule(id)]},'/api/requests':{requests:[]},'/api/events':{events:[]},'/api/notifications':{items:[],unread:0,pushAvailable:false}};
  assert(p in payloads,p);return Response.json(payloads[p]);
 };
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const click=async dataset=>{handlers.get('click')({target:{closest:()=>({dataset})}});await settle();await settle()};
 try{
  await import('../public/app.js?v17-ui');await settle();await settle();
  assert.match(elem('category-nav').innerHTML,/生写真.*ミニフォト.*ID PHOTO/);
  assert.doesNotMatch(elem('nav').innerHTML,/在庫管理/);
  await click({tab:'inventory'});assert(!calls.some(p=>p.startsWith('/api/inventory')));
  await click({tab:'cards'});assert.match(elem('app').innerHTML,/My Ideals/);assert.match(elem('app').innerHTML,/生写真だけの商品/);assert.doesNotMatch(elem('app').innerHTML,/ミニフォトだけの商品|IDだけの商品/);
  await click({action:'category-switch',category:'mini-photo'});assert.match(elem('app').innerHTML,/ミニフォトの交換相手/);assert(calls.some(p=>p.includes('category=mini-photo')));
  await click({tab:'cards'});assert.match(elem('app').innerHTML,/商品・シリーズ名/);assert.match(elem('app').innerHTML,/ミニフォトだけの商品/);assert.match(elem('app').innerHTML,/My Ideals/);assert.doesNotMatch(elem('app').innerHTML,/生写真だけの商品|IDだけの商品/);
  await click({action:'category-switch',category:'id-photo'});await click({tab:'cards'});assert.match(elem('app').innerHTML,/IDだけの商品/);assert.doesNotMatch(elem('app').innerHTML,/ミニフォトだけの商品/);
 }finally{t.mock.timers.runAll();for(const [k,v] of Object.entries(original)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}
});

test('Ver.1.8 ミニフォト・ID PHOTOの実カタログ選択と譲求登録UI',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {readFileSync}=await import('node:fs');
 const extra=JSON.parse(readFileSync(new URL('../public/extra-catalog.json',import.meta.url),'utf8'));
 const original={fetch:globalThis.fetch,document:globalThis.document,confirm:globalThis.confirm};
 const elements=new Map(),handlers=new Map();
 const values={'card-group':'≒JOY','card-side':'give','card-edition':'通常','card-qty':'1','card-mode':'any','card-type':'通常'};
 const elem=id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',hidden:false,style:{},querySelectorAll:()=>[],value:values[id]??''});return elements.get(id)};
 globalThis.document={getElementById:elem,querySelectorAll:()=>[],addEventListener:(event,fn)=>handlers.set(event,fn)};
 globalThis.confirm=()=>true;let posted;
 globalThis.fetch=async(path,opts)=>{
  const p=String(path);
  if(p.startsWith('/api/matches?'))return Response.json({matches:[],more:false});
  if(p==='/api/rules'&&opts?.body){posted=JSON.parse(opts.body);return Response.json({ok:true})}
  const payloads={'/api/config':{open:true,inventoryPage:false},'/api/me':{user:{id:'id',nickname:'ユーザー',handle:'owner',consent:true,admin:false}},'/extra-catalog.json':extra,'/catalog.json':{series:[]},'/photo-sources.json':{},'/api/rules':{rules:[]},'/api/requests':{requests:[]},'/api/events':{events:[]},'/api/notifications':{items:[],unread:0,pushAvailable:false}};
  assert(p in payloads,p);return Response.json(payloads[p]);
 };
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const click=async dataset=>{handlers.get('click')({target:{closest:()=>({dataset})}});await settle();await settle()};
 const change=id=>handlers.get('change')({target:{id,matches:()=>false,value:elem(id).value,checked:true}});
 const submit=()=>handlers.get('submit')({preventDefault(){},target:{id:'card-form'}});
 try{
  await import('../public/app.js?v18-ui');await settle();await settle();
  await click({action:'category-switch',category:'mini-photo'});await click({tab:'cards'});
  const s=extra.series.find(s=>s.template==='nearly-equal-joy-mini-photo');
  assert.match(elem('app').innerHTML,/商品データベース/);assert(elem('app').innerHTML.includes(s.id));
  elem('catalog-select').value=s.id;change('catalog-select');
  assert.match(elem('app').innerHTML,/ノーマル/);assert.match(elem('app').innerHTML,/レア/);
  assert.match(elem('app').innerHTML,/my-ideals-ikonoijoy-prod\.chocomonaka\.dev\/images\/nearly-equal-joy-mini-photo/);
  elem('card-series').value=s.name;
  await click({action:'choose-photo',item:s.items[0].id});submit();await settle();
  elem('card-side').value='want';await click({action:'choose-photo',item:s.items[1].id});submit();await settle();
  change('post');await click({action:'save'});assert(posted);assert.equal(posted.give[0].category,'mini-photo');assert.equal(posted.give[0].itemId,s.items[0].id);assert.equal(posted.want[0].itemId,s.items[1].id);
  await click({action:'category-switch',category:'id-photo'});await click({tab:'cards'});
  const id=extra.series.find(s=>s.category==='id-photo');
  assert(elem('app').innerHTML.includes(id.id));assert.doesNotMatch(elem('app').innerHTML,/nearly-equal-joy-mini-photo\//);
 }finally{t.mock.timers.runAll();for(const [k,v] of Object.entries(original)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}
});

test('Ver.2.0 UI：相互一致と求一致の区分、推しメン・別募集表示、指定枚数の公開、相談申請',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const original={fetch:globalThis.fetch,document:globalThis.document,confirm:globalThis.confirm};
 const elements=new Map(),handlers=new Map();
 const values={'card-group':'≒JOY','card-series':'衣装','catalog-select':'','card-member':'乙','card-type':'ヨリ','card-edition':'通常','card-qty':'1','card-side':'want','card-mode':'any','event-select':'','event-group':'all','catalog-query':'','photo-query':'','item-select':''};
 const elem=id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',hidden:false,style:{},querySelectorAll:()=>[],value:values[id]??''});return elements.get(id)};
 const favorite={group:'≒JOY',member:'山田杏佳'};
 globalThis.document={getElementById:elem,querySelectorAll:s=>s==='[data-favorite]:checked'?[{dataset:favorite}]:[],addEventListener:(event,fn)=>handlers.set(event,fn)};
 globalThis.confirm=()=>true;
 const a={group:'≒JOY',series:'衣装',seriesId:'',itemId:'',member:'甲',type:'ヨリ',edition:'通常',qty:1},b={...a,member:'乙'},c={...a,member:'丙'};
 const one={a:'a',b:'one',nickname:'求一致のユーザー',give:[a],take:[b],matching:[b],theirWant:[c],theirMode:'any',mutual:false,priority:2,methods:[{kind:'post'}],favorites:[favorite],alternatives:[{card:c,ownedOffer:true,mode:'any'}],favoriteOffers:[{...a,member:favorite.member}]};
 const mutual={...one,b:'both',nickname:'相互一致のユーザー',mutual:true};
 let applied,posted,profile;
 globalThis.fetch=async(path,opts)=>{
  const p=String(path);
  if(p.startsWith('/api/matches?'))return Response.json({matches:[one,mutual],more:false,next:50});
  if(p==='/api/apply'){applied=JSON.parse(opts.body);return Response.json({ok:true})}
  if(p==='/api/rules'&&opts?.body){posted=JSON.parse(opts.body);return Response.json({ok:true})}
  if(p==='/api/profile'){profile=JSON.parse(opts.body);return Response.json({ok:true})}
  const payloads={'/api/config':{open:true},'/api/me':{user:{id:'id',nickname:'ユーザー',handle:'owner',consent:true,admin:false,favorites:[favorite]}},'/catalog.json':{series:[]},'/photo-sources.json':{},'/api/rules':{rules:[]},'/api/requests':{requests:[]},'/api/events':{events:[]},'/api/notifications':{items:[],unread:0,pushAvailable:false}};
  assert(p in payloads,p);return Response.json(payloads[p]);
 };
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const click=async dataset=>{handlers.get('click')({target:{closest:()=>({dataset})}});await settle();await settle()};
 const submit=id=>handlers.get('submit')({preventDefault(){},target:{id}});
 try{
  await import('../public/app.js?v20-ui');await settle();await settle();
  const html=elem('app').innerHTML;
  assert(html.indexOf('相互一致のユーザー')<html.indexOf('求一致のユーザー'));
  assert.match(html,/相手の推しメン/);assert.match(html,/山田杏佳/);assert.match(html,/相手が別の募集で求めているもの/);assert.match(html,/あなたの譲に登録あり/);
  await click({action:'apply',index:'0'});assert.equal(applied.consultation,true);
  await click({tab:'profile'});assert.match(elem('app').innerHTML,/推しメン設定/);elem('nickname').value='テスト';elem('consent').checked=true;submit('profile-form');await settle();await settle();assert.deepEqual(profile.favorites,[favorite]);
  await click({tab:'cards'});
  elem('card-side').value='give';elem('card-member').value='甲';submit('card-form');
  elem('card-side').value='want';elem('card-member').value='乙';submit('card-form');
  elem('card-member').value='丙';submit('card-form');
  elem('card-member').value='丁';submit('card-form');
  assert.match(elem('app').innerHTML,/候補から2枚/);assert.match(elem('app').innerHTML,/候補から3枚/);
  elem('card-mode').value='choose:2';handlers.get('change')({target:{id:'card-mode',matches:()=>false}});
  assert.match(elem('app').innerHTML,/求 2枚/);
  handlers.get('change')({target:{id:'post',matches:()=>false,checked:true}});
  await click({action:'save'});assert.equal(posted.mode,'choose');assert.equal(posted.wantCount,2);assert.equal(posted.want.length,3);
 }finally{t.mock.timers.runAll();for(const [k,v] of Object.entries(original)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}
});

test('Ver.2.1 UI：12列84枚の写真一覧、ページをまたぐ複数選択・絞り込み・拡大（DOMモック）',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {readFileSync}=await import('node:fs');
 const original={fetch:globalThis.fetch,document:globalThis.document,confirm:globalThis.confirm};
 const data=JSON.parse(readFileSync(new URL('../public/extra-catalog.json',import.meta.url),'utf8'));
 const series=data.series.find(s=>s.category==='mini-photo'&&s.group==='≒JOY'&&s.items.length===75);
 assert(series);
 const extended={...series,id:series.id+'-test',name:series.name+'（90枚テスト）',items:[...series.items,...Array.from({length:15},(_,i)=>({...series.items[i],id:'test-item-'+i}))]};
 data.series.push(extended);
 const els=new Map(),handlers=new Map();let photoButtons=[],zoomed=false;
 const elem=id=>{
  if(!els.has(id)){
   let html='';const el={textContent:'',hidden:false,style:{},value:'',querySelectorAll:()=>id==='photo-grid'?photoButtons:[],classList:{toggle:(name,active)=>{if(name==='photo-grid--zoom')zoomed=active}},setAttribute(){},scrollIntoView(){}};
   Object.defineProperty(el,'innerHTML',{get:()=>html,set:v=>{html=v;if(id==='app'){
    photoButtons=[...v.matchAll(/<button type="button" class="photo-option"[^>]+>/g)].map(([tag])=>{const attr=n=>tag.match(new RegExp(n+'="([^"]*)"'))?.[1]||'';return {dataset:{item:attr('data-item'),search:attr('data-search'),variant:attr('data-variant')},hidden:/ hidden>/.test(tag),pressed:attr('aria-pressed')==='true',setAttribute(n,v){if(n==='aria-pressed')this.pressed=v==='true'}}});
   }}});els.set(id,el);
  }
  return els.get(id);
 };
 globalThis.document={getElementById:elem,querySelectorAll:()=>[],addEventListener:(event,fn)=>handlers.set(event,fn)};
 globalThis.confirm=()=>true;
 globalThis.fetch=async path=>{
  const p=String(path);
  if(p.startsWith('/api/matches?'))return Response.json({matches:[],more:false});
  const payloads={'/api/config':{open:true,inventoryPage:false},'/api/me':{user:{id:'id',nickname:'ユーザー',handle:'owner',consent:true,admin:false}},'/catalog.json':{series:[]},'/photo-sources.json':{},'/extra-catalog.json':data,'/api/rules':{rules:[]},'/api/requests':{requests:[]},'/api/events':{events:[]},'/api/notifications':{items:[],unread:0,pushAvailable:false}};
  assert(p in payloads,p);return Response.json(payloads[p]);
 };
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const click=async dataset=>{handlers.get('click')({target:{closest:()=>({dataset})}});await settle();await settle()};
 const change=id=>handlers.get('change')({target:{id,matches:()=>false,value:elem(id).value}});
 const shown=()=>photoButtons.filter(b=>!b.hidden);
 try{
  await import('../public/app.js?v21-ui');await settle();await settle();
  await click({action:'category-switch',category:'mini-photo'});await click({tab:'cards'});
  elem('card-group').value=series.group;elem('catalog-select').value=series.id;elem('card-mode').value='any';
  elem('card-series').value=series.name;elem('card-side').value='give';elem('card-qty').value='1';
  change('catalog-select');
  assert.match(elem('app').innerHTML,/photo-grid--12/);assert.equal(shown().length,75);assert.equal(elem('photo-page-buttons-top').hidden,true);
  elem('catalog-select').value=extended.id;change('catalog-select');assert.equal(shown().length,84);
  await click({action:'photo-multi-toggle'});
  const selected=shown()[0].dataset.item;await click({action:'choose-photo',item:selected});assert.equal(shown()[0].pressed,true);
  await click({action:'photo-next'});assert.equal(shown().length,6);assert.match(elem('photo-status-top').textContent,/85–90 \/ 90枚/);
  await click({action:'choose-photo',item:shown()[0].dataset.item});assert.match(elem('photo-multi-count').textContent,/2種類/);
  await click({action:'photo-prev'});assert.equal(shown().length,84);assert.equal(shown()[0].dataset.item,selected);assert.equal(shown()[0].pressed,true);
  elem('variant-filter').value='rare';change('variant-filter');assert(shown().every(b=>b.dataset.variant==='rare'));assert(shown().length<84);
  await click({action:'photo-zoom'});assert(zoomed);assert.equal(elem('photo-zoom').textContent,'全体表示');await click({action:'photo-zoom'});assert(!zoomed);
 }finally{t.mock.timers.runAll();for(const [k,v] of Object.entries(original)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}
});
