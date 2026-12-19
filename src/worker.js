import {RAFFLE_SERIES} from '../public/raffle-catalog.js';
import {validateRule,signature,wantEntries,wantSigs,match,common,text,norm,methodKey,cardKey,CATEGORIES,categoryOf,satisfies,priorityOf,GROUPS} from './match.js';
import {adminAllowed,eventInput,eventView,eventMethod,jstToday,usableMethods} from './events.js';
import {pushConfig,subscriptionInput,validatedEndpoint,sendPush} from './push.js';
const DAY=86400000, uuid=()=>crypto.randomUUID(), now=()=>Date.now();
const b64=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const hash=async s=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://my-ideals-ikonoijoy-prod.chocomonaka.dev https://s.butterfly.fan; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const json=(v,status=200,extra={})=>new Response(JSON.stringify(v),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8',...extra}});
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const cookie=(name,val,age)=>`${name}=${val}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const getCookie=(r,n)=>r.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(n+'='))?.slice(n.length+1)||'';
const redirect=(path,cookies=[])=>{let h=new Headers({...headers,Location:path});for(const c of cookies)h.append('Set-Cookie',c);return new Response(null,{status:303,headers:h})};
const p=(db,s,...args)=>db.prepare(s).bind(...args);
const one=(db,s,...args)=>p(db,s,...args).first(); const rows=async(db,s,...args)=>(await p(db,s,...args).all()).results;
const run=(db,s,...args)=>p(db,s,...args).run();
const changed=r=>r.meta.changes>0;
const blockSQL=(a,b)=>`NOT EXISTS (SELECT 1 FROM blocks bl WHERE (bl.owner=${a} AND bl.target=${b}) OR (bl.owner=${b} AND bl.target=${a}))`;
function decode(r){return {id:r.id,give:JSON.parse(r.give_json),want:JSON.parse(r.want_json),mode:r.mode,wantCount:r.mode==='choose'?r.want_count:r.mode==='any'?1:0,methods:JSON.parse(r.methods_json),active:!!r.active,expires:r.expires};}
async function body(req){if(!req.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON形式が必要です');const reader=req.body?.getReader();if(!reader)fail(400,'入力が必要です');let size=0,parts=[];while(true){let {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536){await reader.cancel();fail(413,'入力が大きすぎます');}parts.push(value);}try{let b=new Uint8Array(size),off=0;for(const v of parts){b.set(v,off);off+=v.length}return JSON.parse(new TextDecoder().decode(b))}catch{fail(400,'入力形式を確認してください')}}
async function rate(db,k,max,window=60000){let t=now(),r=await one(db,`INSERT INTO limits(k,n,expires) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN expires<=? THEN 1 ELSE n+1 END,expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING n`,k,t+window,t,t);if(r.n>max)fail(429,'操作が多すぎます。時間をおいて再試行してください。')}
async function session(req,db){let t=getCookie(req,'__Host-pm');if(!/^[\w-]{43}$/.test(t))return null;return one(db,'SELECT u.id,u.x_id,u.nickname,u.handle,u.consent,u.banned,u.last_seen,u.activity_day,u.favorites_json FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>?',await hash(t),now())}
const ready=e=>e.OPEN_REGISTRATION==='yes'&&e.X_CLIENT_ID&&!e.X_CLIENT_ID.startsWith('REPLACE')&&!!e.X_CLIENT_SECRET&&!!e.OPERATOR_CONTACT;
async function login(req,e){if(!ready(e))fail(503,'現在、登録受付を停止しています。');const db=e.DB;await rate(db,'oauth:'+await hash(req.headers.get('CF-Connecting-IP')||'unknown'),15,600000);const state=random(),verifier=random();await run(db,'INSERT INTO oauth VALUES(?,?,?)',state,verifier,now()+600000);const q=new URLSearchParams({response_type:'code',client_id:e.X_CLIENT_ID,redirect_uri:e.PUBLIC_ORIGIN+'/auth/callback',scope:'users.read',state,code_challenge:await hash(verifier),code_challenge_method:'S256'});return redirect('https://x.com/i/oauth2/authorize?'+q,[cookie('__Host-pmstate',state,600)]);}
async function callback(req,e,u){if(!ready(e))fail(503,'現在、登録受付を停止しています。');let state=u.searchParams.get('state'),code=u.searchParams.get('code');if(!state||state!==getCookie(req,'__Host-pmstate')||!code)fail(400,'認証をやり直してください。');let r=await one(e.DB,'DELETE FROM oauth WHERE state=? AND expires>? RETURNING verifier',state,now());if(!r)fail(400,'認証の有効期限が切れました。');let token=await fetch('https://api.x.com/2/oauth2/token',{method:'POST',headers:{Authorization:'Basic '+btoa(e.X_CLIENT_ID+':'+e.X_CLIENT_SECRET),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,grant_type:'authorization_code',redirect_uri:e.PUBLIC_ORIGIN+'/auth/callback',code_verifier:r.verifier})});if(!token.ok)fail(502,'X認証に失敗しました。設定またはAPI利用状況を確認してください。');let {access_token}=await token.json();if(!access_token)fail(502,'X認証に失敗しました。');let resp=await fetch('https://api.x.com/2/users/me',{headers:{Authorization:'Bearer '+access_token}});if(!resp.ok)fail(502,'Xアカウント情報を確認できませんでした。');let {data}=await resp.json();if(!data||!/^\d{1,30}$/.test(data.id)||!/^[A-Za-z0-9_]{1,15}$/.test(data.username))fail(502,'Xアカウント情報が無効です。');let user=await one(e.DB,`INSERT INTO users(id,x_id,handle,created) VALUES(?,?,?,?) ON CONFLICT(x_id) DO UPDATE SET handle=excluded.handle RETURNING id,banned`,uuid(),data.id,data.username,now());if(user.banned)fail(403,'利用が停止されています。');let sid=random();await run(e.DB,'INSERT INTO sessions VALUES(?,?,?)',await hash(sid),user.id,now()+14*DAY);return redirect('/',[cookie('__Host-pm',sid,14*86400),cookie('__Host-pmstate','',0)]);}
async function catalogData(e){let response=await e.ASSETS.fetch(new Request(e.PUBLIC_ORIGIN+'/catalog.json'));if(!response.ok)fail(503,'衣装データベースが読み込めません。');let data=await response.json();if(!Array.isArray(data.series))fail(503,'衣装データベースの形式を確認してください。');return data}
async function canonicalCatalog(e,r,data){if(categoryOf(r.give[0])==='other'){
 for(const c of [...r.give,...r.want]){
  const series=RAFFLE_SERIES.find(s=>s.id===c.seriesId&&s.group===c.group);
  const item=series?.items.find(i=>i.id===c.itemId);
  if(!item||c.edition!=='通常')fail(400,'ラッフルくじ・賞・メンバーの組み合わせを確認してください。');
  c.series=series.name;c.member=item.name;c.type='その他';
 }
 try{return validateRule(r)}catch(err){fail(400,err.message)}
 }if(categoryOf(r.give[0])!=='photo'){
 const items=[...r.give,...r.want].filter(c=>c.itemId);
 if(!items.length)return r; // preserve legacy manually entered offers
 const res=await e.ASSETS.fetch(new Request(e.PUBLIC_ORIGIN+'/extra-catalog.json'));
 if(!res.ok)fail(503,'商品カタログを読み込めません。');
 const extra=await res.json();if(!Array.isArray(extra.series))fail(503,'商品カタログの形式を確認してください。');
 for(const c of items){
  const series=extra.series.find(s=>s.id===c.seriesId&&s.category===categoryOf(c)&&s.group===c.group);
  const item=series?.items?.find(i=>i.id===c.itemId);
  if(!item)fail(400,'カテゴリ・グループ・商品・絵柄の組み合わせを確認してください。');
  c.series=series.name;c.member=item.name;c.type='その他';
 }
 try{return validateRule(r)}catch(err){fail(400,err.message)}
 }data=data||await catalogData(e);for(let c of [...r.give,...r.want]){let s=c.seriesId?data.series.find(x=>x.id===c.seriesId):data.series.find(x=>x.group===c.group&&norm(x.name)===norm(c.series));if(c.seriesId&&!s)fail(400,'衣装が見つかりません。');if(s?.items){let i=s.items.find(x=>x.id===c.itemId);if(s.group!==c.group||!i)fail(400,'衣装と生写真の組み合わせを選択してください。');c.seriesId=s.id;c.series=s.name;c.member=i.name;c.type='その他';}else if(s){if(c.itemId||s.group!==c.group||!s.members?.map(norm).includes(norm(c.member))||!s.poses?.includes(c.type))fail(400,'衣装・メンバー・ポーズの組み合わせを確認してください。');c.seriesId=s.id;c.series=s.name;}else if(c.itemId||data.series.some(x=>x.group===c.group&&Array.isArray(x.items)))fail(400,'衣装データベースから生写真を選択してください。');}try{return validateRule(r)}catch(err){fail(400,err.message)}}
async function expire(db){const t=now();await db.batch([p(db,"UPDATE requests SET status='expired' WHERE status IN ('pending','accepted') AND expires<=?",t),p(db,'UPDATE rules SET active=0 WHERE active=1 AND expires<=?',t)]);}
const expireOwn=(db,user,t)=>run(db,'UPDATE rules SET active=0 WHERE owner=? AND active=1 AND expires<=?',user.id,t);
const availableMethodSQL=`(json_extract(m.value,'$.kind')='post' OR (json_extract(m.value,'$.kind')='event' AND json_extract(m.value,'$.date')>=date('now','+9 hours') AND (json_extract(m.value,'$.eventId') IS NULL OR EXISTS(SELECT 1 FROM events e WHERE e.id=json_extract(m.value,'$.eventId') AND e.active=1 AND e.event_date>=date('now','+9 hours')))))`;
async function availableEvents(db,t=now()){return (await rows(db,'SELECT id,group_name,name,venue,event_date,active FROM events WHERE active=1 AND event_date>=? ORDER BY event_date,group_name,name,venue',jstToday(t))).map(eventView)}
async function eventMap(db,t=now()){return new Map((await availableEvents(db,t)).map(e=>[e.id,e]))}
async function canonicalMethods(db,methods,old,t){
 const available=await eventMap(db,t),legacy=old?JSON.parse(old.methods_json):[];
 return methods.map(m=>{if(m.kind==='post')return m;if(m.eventId){let event=available.get(m.eventId);if(!event)fail(409,'イベントが終了または掲載停止されました。交換方法を選び直してください。');return eventMethod(event)}
 if(m.date<jstToday(t)||!legacy.some(x=>x.kind==='event'&&!x.eventId&&methodKey(x)===methodKey(m)))fail(400,'現地交換はイベント一覧から選択してください。');return m});
}
// Record one date per authenticated user/day, not individual page views.
const ACTIVITY_INTERVAL=15*60*1000;
async function trackActivity(db,user,t){
 if(!user||user.banned)return;
 const day=jstToday(t);
 if(user.activity_day===day){
  if(user.last_seen!=null&&user.last_seen>t-ACTIVITY_INTERVAL)return;
  await run(db,'UPDATE users SET last_seen=? WHERE id=? AND banned=0 AND (last_seen IS NULL OR last_seen<=?)',t,user.id,t-ACTIVITY_INTERVAL);
  return;
 }
 // Atomic and idempotent on simultaneous requests; record at midnight even within 15 minutes.
 await db.batch([
  p(db,'INSERT OR IGNORE INTO activity_daily(day,user_id) SELECT ?,id FROM users WHERE id=? AND banned=0',day,user.id),
  p(db,"UPDATE users SET last_seen=MAX(COALESCE(last_seen,0),?),activity_day=MAX(COALESCE(activity_day,''),?) WHERE id=? AND banned=0",t,day,user.id),
  p(db,'INSERT OR IGNORE INTO activity_tracking(id,started_day) SELECT 1,? WHERE EXISTS(SELECT 1 FROM activity_daily WHERE day=? AND user_id=?)',day,day,user.id)
 ]);
}
async function manageStats(e,user,method,t){
 if(!adminAllowed(user,e))fail(403,'管理者のみ利用できます。');
 if(method!=='GET')fail(405,'許可されていない操作です。');
 await rate(e.DB,'admin-stats:'+user.id,12);
 const days=Array.from({length:30},(_,i)=>jstToday(t-(29-i)*DAY));
 const begin=Date.parse(days[0]+'T00:00:00+09:00');
 const [users,rules,requests,reports,registrations,activity,tracking]=await Promise.all([
  one(e.DB,`SELECT COUNT(*) AS registered,
   COUNT(CASE WHEN created>? THEN 1 END) AS new7d,
   COUNT(CASE WHEN consent=1 AND banned=0 THEN 1 END) AS eligible,
   COUNT(CASE WHEN banned=1 THEN 1 END) AS banned,
   COUNT(CASE WHEN banned=0 AND last_seen>? THEN 1 END) AS active24h,
   COUNT(CASE WHEN banned=0 AND last_seen>? THEN 1 END) AS active7d,
   COUNT(CASE WHEN banned=0 AND last_seen>? THEN 1 END) AS active30d
   FROM users`,t-7*DAY,t-DAY,t-7*DAY,t-30*DAY),
  one(e.DB,`SELECT COUNT(*) AS active, COUNT(DISTINCT r.owner) AS owners FROM rules r JOIN users u ON u.id=r.owner
   WHERE r.active=1 AND r.expires>? AND u.consent=1 AND u.banned=0
   AND EXISTS(SELECT 1 FROM json_each(r.methods_json) m WHERE ${availableMethodSQL})`,t),
  one(e.DB,`SELECT COUNT(CASE WHEN created>? THEN 1 END) AS created7d,
   COUNT(CASE WHEN accepted>? THEN 1 END) AS accepted7d,
   COUNT(CASE WHEN status='pending' AND expires>? AND EXISTS(SELECT 1 FROM json_each(requests.methods_json) m WHERE ${availableMethodSQL}) THEN 1 END) AS pending,
   COUNT(CASE WHEN created>? AND accepted IS NOT NULL THEN 1 END) AS approvedFromCreated7d
   FROM requests`,t-7*DAY,t-7*DAY,t,t-7*DAY),
  one(e.DB,'SELECT COUNT(*) AS unresolved FROM reports WHERE resolved=0'),
  rows(e.DB,"SELECT date(created/1000,'unixepoch','+9 hours') AS day,COUNT(*) AS n FROM users WHERE created>=? AND created<=? GROUP BY day",begin,t),
  rows(e.DB,'SELECT a.day,COUNT(*) AS n FROM activity_daily a JOIN users u ON u.id=a.user_id WHERE a.day BETWEEN ? AND ? AND u.banned=0 GROUP BY a.day',days[0],days[29]),
  one(e.DB,'SELECT started_day FROM activity_tracking WHERE id=1')
 ]);
 const registeredByDay=new Map(registrations.map(r=>[r.day,r.n])),activeByDay=new Map(activity.map(r=>[r.day,r.n]));
 const daily=days.map(day=>({day,newUsers:registeredByDay.get(day)||0,activeUsers:tracking&&day>=tracking.started_day?(activeByDay.get(day)||0):null}));
 // Same cohort in the numerator and denominator, not approvals from older applications.
 const approvalRate7d=requests.created7d?Math.round(1000*requests.approvedFromCreated7d/requests.created7d)/10:null;
 return json({asOf:t,users,rules,requests:{...requests,approvalRate7d},reports,daily,trackingStarted:tracking?.started_day??null});
}
const FEEDBACK_CATEGORIES=['要望','不具合','その他'];
function feedbackText(value,max,min=1){
 if(typeof value!=='string')fail(400,'入力内容を確認してください。');
 const v=value.replace(/\r\n?/g,'\n').trim();
 if(v.length<min||v.length>max||/[\p{Cc}\p{Cf}]/u.test(v.replace(/\n/g,'')))fail(400,'入力内容・文字数を確認してください。');
 return v;
}
async function sendFeedback(req,e,user,t){
 const d=await body(req);
 if(!d||!FEEDBACK_CATEGORIES.includes(d.category)||d.acknowledged!==true)fail(400,'分類と匿名投稿に関する注意事項を確認してください。');
 const message=feedbackText(d.message,1000);
 await rate(e.DB,'feedback:'+user.id,5,DAY);
 await run(e.DB,'INSERT INTO feedback(id,owner,category,message,created) VALUES(?,?,?,?,?)',uuid(),user.id,d.category,message,t);
 return json({ok:true});
}
async function readFeedback(db,user,u){
 const offset=Number(u.searchParams.get('offset')||0),scope=u.searchParams.get('scope')||'mine';
 if(!Number.isSafeInteger(offset)||offset<0||offset>5000||!['mine','public'].includes(scope))fail(400,'表示条件を確認してください。');
 // Public responses contain neither the original message nor the author's identifiers.
 const mine=scope==='mine';
 const list=await rows(db,mine?
  'SELECT id,category,message,created,answer,answer_scope AS answerScope,answered_at AS answeredAt,resolved FROM feedback WHERE owner=? ORDER BY created DESC,id DESC LIMIT 31 OFFSET ?':
  "SELECT category,answer,answered_at AS answeredAt FROM feedback WHERE answer_scope='public' AND answer IS NOT NULL ORDER BY answered_at DESC,id DESC LIMIT 31 OFFSET ?",...(mine?[user.id]:[]),offset);
 return json({items:list.slice(0,30),more:list.length>30,next:offset+30});
}
async function manageFeedback(req,e,user,path,method,t,u){
 if(!adminAllowed(user,e))fail(403,'管理者のみ利用できます。');
 const db=e.DB;
 if(path==='/api/admin/feedback'&&method==='GET'){
  await rate(db,'admin-feedback:'+user.id,20);
  const offset=Number(u.searchParams.get('offset')||0),filter=u.searchParams.get('filter')||'open';
  if(!Number.isSafeInteger(offset)||offset<0||offset>1000000||!['open','all','resolved'].includes(filter))fail(400,'表示条件を確認してください。');
  const list=await rows(db,`SELECT f.id,f.category,f.message,f.created,f.resolved,f.answer,f.answer_scope AS answerScope,f.answered_at AS answeredAt,
   (SELECT COUNT(*) FROM feedback_reveals a WHERE a.feedback_id=f.id) AS revealCount
   FROM feedback f WHERE (?='all' OR f.resolved=CASE WHEN ?='resolved' THEN 1 ELSE 0 END) ORDER BY f.created DESC,f.id DESC LIMIT 51 OFFSET ?`,filter,filter,offset);
  const counts=await one(db,'SELECT COUNT(*) AS total,COUNT(CASE WHEN resolved=0 THEN 1 END) AS unresolved FROM feedback');
  return json({items:list.slice(0,50),more:list.length>50,offset,counts});
 }
 if(path==='/api/admin/feedback/reply'&&method==='POST'){
  const d=await body(req);
  if(!d||typeof d.id!=='string'||!['public','private'].includes(d.scope))fail(400,'公開範囲を選択してください。');
  const answer=feedbackText(d.answer,1000);
  if(!changed(await run(db,"UPDATE feedback SET answer=?,answer_scope=?,answered_at=?,resolved=1 WHERE id=? AND (?='public' OR owner IS NOT NULL)",answer,d.scope,t,d.id,d.scope)))fail(404,'意見が見つかりません。または投稿者が退会済みです。');
  return json({ok:true});
 }
 if(path==='/api/admin/feedback/status'&&method==='POST'){
  const d=await body(req);
  if(!d||typeof d.id!=='string'||typeof d.resolved!=='boolean')fail(400,'入力を確認してください。');
  if(!changed(await run(db,'UPDATE feedback SET resolved=? WHERE id=?',+d.resolved,d.id)))fail(404,'意見が見つかりません。');
  return json({ok:true});
 }
 if(path==='/api/admin/feedback/reveal'&&method==='POST'){
  const d=await body(req);
  if(!d||typeof d.id!=='string'||d.confirm!==true)fail(400,'開示理由を確認してください。');
  const reason=feedbackText(d.reason,200,5);
  // Avoid disclosure if the author has withdrawn or the feedback was removed.
  const owner=await one(db,'SELECT u.id,u.handle FROM feedback f JOIN users u ON u.id=f.owner WHERE f.id=?',d.id);
  if(!owner)fail(404,'投稿者情報が存在しません（退会済みなど）。');
  await run(db,'INSERT INTO feedback_reveals(id,feedback_id,admin_id,reason,created) VALUES(?,?,?,?,?)',uuid(),d.id,user.id,reason,t);
  return json({author:{userId:owner.id,handle:owner.handle}});
 }
 fail(404,'ページが見つかりません。');
}
async function manageEvents(req,e,user,path,method,t){
 if(!adminAllowed(user,e))fail(403,'管理者のみ利用できます。');
 const db=e.DB;
 if(path==='/api/admin/events'&&method==='GET'){
  let items=await rows(db,`SELECT e.*,EXISTS(SELECT 1 FROM rules r,json_each(r.methods_json) m WHERE json_extract(m.value,'$.eventId')=e.id) AS in_use FROM events e ORDER BY CASE WHEN e.active=1 AND e.event_date>=? THEN 0 ELSE 1 END,e.event_date,e.group_name,e.name,e.venue`,jstToday(t));
  return json({events:items.map(eventView),today:jstToday(t)});
 }
 if(path==='/api/admin/events'&&method==='POST'){
  let d=await body(req),v;try{v=eventInput(d,t)}catch(err){fail(400,err.message)}
  if(d.id){if(typeof d.id!=='string'||v.dates.length!==1)fail(400,'編集対象または日付を確認してください。');
   let result=await run(db,'UPDATE events SET group_name=?,name=?,venue=?,event_date=?,updated=? WHERE id=?',v.group,v.name,v.venue,v.dates[0],t,d.id);if(!changed(result))fail(404,'イベントが見つかりません。');
  }else{
   let stm=v.dates.map(date=>p(db,'INSERT INTO events(id,group_name,name,venue,event_date,created,updated) VALUES(?,?,?,?,?,?,?)',uuid(),v.group,v.name,v.venue,date,t,t));
   await db.batch(stm);
  }
  return json({ok:true,count:v.dates.length});
 }
 if(path==='/api/admin/events/status'&&method==='POST'){
  let d=await body(req);if(typeof d.id!=='string'||typeof d.active!=='boolean')fail(400,'イベントの状態を確認してください。');
  let old=await one(db,'SELECT event_date FROM events WHERE id=?',d.id);if(!old)fail(404,'イベントが見つかりません。');if(d.active&&old.event_date<jstToday(t))fail(400,'終了したイベントは再掲載できません。');
  await run(db,'UPDATE events SET active=?,updated=? WHERE id=?',+d.active,t,d.id);return json({ok:true});
 }
 fail(404,'ページが見つかりません。');
}
// A new card can initialize its declared trading stock. Known stock is never increased implicitly.
const stockRows=cards=>cards.map(c=>({key:cardKey(c),card:{...c,qty:1},qty:c.qty}));
function initializeStock(db,user,cards){return p(db,`INSERT OR IGNORE INTO inventory(owner,card_key,card_json,qty)
 SELECT ?,json_extract(j.value,'$.key'),json_extract(j.value,'$.card'),json_extract(j.value,'$.qty') FROM json_each(?) j`,user.id,JSON.stringify(stockRows(cards)))}
function createRuleStatements(db,user,r,id,t,oldid=''){
 const sql=`INSERT INTO rules(id,owner,give_json,want_json,mode,methods_json,offer_sig,created,expires,stock_version,want_count) SELECT ?,?,?,?,?,?,?,?,?,2,?
 WHERE (SELECT COUNT(*) FROM rules WHERE owner=? AND active=1 AND expires>? AND id<>?)<50 AND (?='' OR EXISTS(SELECT 1 FROM rules WHERE id=? AND owner=? AND active=1 AND expires>?))`;
 const stm=[p(db,sql,id,user.id,JSON.stringify(r.give),JSON.stringify(r.want),r.mode,JSON.stringify(r.methods),signature(r.give),t,t+30*DAY,r.wantCount,user.id,t,oldid,oldid,oldid,user.id,t)];
 if(oldid)stm.push(p(db,'UPDATE rules SET active=0 WHERE id=? AND owner=? AND EXISTS(SELECT 1 FROM rules WHERE id=?)',oldid,user.id,id));
 // Unconditionally insert reservations. If the rule insert was blocked, the DB guard rolls back the whole batch.
 stm.push(p(db,`INSERT INTO rule_stock(rule_id,owner,card_key,qty) SELECT ?,?,json_extract(j.value,'$.key'),json_extract(j.value,'$.qty') FROM json_each(?) j`,id,user.id,JSON.stringify(stockRows(r.give))));
 stm.push(p(db,`INSERT INTO wants(rule_id,sig,priority) SELECT ?,json_extract(j.value,'$.sig'),json_extract(j.value,'$.priority') FROM json_each(?) j`,id,JSON.stringify(wantEntries(r))));
 stm.push(p(db,`INSERT INTO want_items(rule_id,card_key,qty,priority) SELECT ?,json_extract(j.value,'$.key'),json_extract(j.value,'$.qty'),json_extract(j.value,'$.priority') FROM json_each(?) j`,id,JSON.stringify(r.want.map(c=>({key:cardKey(c),qty:c.qty,priority:priorityOf(c)})))));
 return stm;
}
async function publishRules(req,e,user,t,bulk=false){
 const db=e.DB,d=await body(req);
 if(!user.consent)fail(400,'設定から連絡先公開への同意を行ってください。');
 let r;try{r=validateRule(d)}catch(err){fail(400,err.message)}
 if(['mini-photo','id-photo'].includes(categoryOf(r.give[0]))&&[...r.give,...r.want].some(c=>c.edition!=='通常'))fail(400,'ミニフォト・ID PHOTOは通常のみ新規登録できます。');
 r=await canonicalCatalog(e,r);
 if(bulk&&d.editId)fail(400,'一括登録では編集できません。');
 const old=d.editId?await one(db,'SELECT id,methods_json FROM rules WHERE id=? AND owner=? AND active=1 AND expires>?',String(d.editId),user.id,t):null;
 if(d.editId&&!old)fail(409,'編集対象が見つかりません。');
 r.methods=await canonicalMethods(db,r.methods,old,t);
 const count=r.give.reduce((n,c)=>n+c.qty,0);
 if(bulk&&count>10)fail(400,'一括公開は1回につき10件（譲10枚）までです。');
 const parts=bulk?r.give.flatMap(c=>Array.from({length:c.qty},()=>({...r,give:[{...c,qty:1}]}))):[r];
 // Close expired rules first so that their stock can be reused.
 await expireOwn(db,user,t);
 const existing=await one(db,'SELECT COUNT(*) AS n FROM rules WHERE owner=? AND active=1 AND expires>?',user.id,t);
 if(existing.n+parts.length-(old?1:0)>50)fail(409,'募集は50件までです。');
 const ids=parts.map(()=>uuid()),stm=[initializeStock(db,user,r.give)];
 for(let i=0;i<parts.length;i++)stm.push(...createRuleStatements(db,user,parts[i],ids[i],t,old?.id||''));
 await db.batch(stm);
 return json({ok:true,id:ids[0],count:ids.length});
}
async function manageInventory(req,e,user,path,method,t){
 const db=e.DB;
 if(path==='/api/inventory'&&method==='GET'){
  const url=new URL(req.url),after=url.searchParams.get('after')||'',category=categoryFilter(url);
  if(after.length>1024)fail(400,'表示条件を確認してください。');
  // Expired rules are excluded here; the write path also closes them before making reservations.
  const list=await rows(db,`SELECT i.card_key,i.card_json,i.qty,COALESCE((SELECT SUM(s.qty) FROM rule_stock s JOIN rules r ON r.id=s.rule_id WHERE s.owner=i.owner AND s.card_key=i.card_key AND r.active=1 AND r.expires>?),0) AS reserved FROM inventory i WHERE i.owner=? AND i.card_key>? AND (? IS NULL OR COALESCE(json_extract(i.card_json,'$.category'),'photo')=?) ORDER BY i.card_key LIMIT 101`,t,user.id,after,category,category);
  return json({items:list.slice(0,100).map(x=>({key:x.card_key,card:JSON.parse(x.card_json),qty:x.qty,reserved:x.reserved,available:x.qty-x.reserved})),more:list.length>100,next:list[99]?.card_key||''});
 }
 if(path==='/api/inventory/remove'&&method==='POST'){
  const d=await body(req);if(typeof d?.key!=='string'||d.key.length>1024)fail(400,'在庫を確認してください。');
  await expireOwn(db,user,t);
  if(!changed(await run(db,`DELETE FROM inventory WHERE owner=? AND card_key=? AND qty=0 AND NOT EXISTS(SELECT 1 FROM rule_stock s JOIN rules r ON r.id=s.rule_id WHERE s.owner=inventory.owner AND s.card_key=inventory.card_key AND r.active=1)`,user.id,d.key)))fail(409,'在庫が0枚の場合のみ削除できます。');
  return json({ok:true});
 }
 if(path==='/api/inventory/update'&&method==='POST'){
  const d=await body(req);if(!d||typeof d.key!=='string'||d.key.length>1024||!Number.isInteger(d.qty)||d.qty<0||d.qty>9999)fail(400,'在庫枚数を確認してください。');
  await expireOwn(db,user,t);
  if(!changed(await run(db,'UPDATE inventory SET qty=? WHERE owner=? AND card_key=?',d.qty,user.id,d.key)))fail(404,'在庫が見つかりません。');
  return json({ok:true});
 }
 if(path==='/api/inventory'&&method==='POST'){
  const d=await body(req);
  if(!Array.isArray(d?.cards)||!d.cards.length||d.cards.length>20)fail(400,'1回に1〜20種類の在庫を登録できます。');
  let r;try{r=validateRule({give:d.cards,want:[{...d.cards[0],qty:1}],mode:'any',methods:[{kind:'post'}]})}catch(err){fail(400,err.message)}
  if(['mini-photo','id-photo'].includes(categoryOf(r.give[0]))&&[...r.give,...r.want].some(c=>c.edition!=='通常'))fail(400,'ミニフォト・ID PHOTOは通常のみ新規登録できます。');
 r=await canonicalCatalog(e,r);
  await expireOwn(db,user,t);
  await run(db,`INSERT INTO inventory(owner,card_key,card_json,qty) SELECT ?,json_extract(j.value,'$.key'),json_extract(j.value,'$.card'),json_extract(j.value,'$.qty') FROM json_each(?) j WHERE 1
   ON CONFLICT(owner,card_key) DO UPDATE SET card_json=excluded.card_json,qty=excluded.qty`,user.id,JSON.stringify(stockRows(r.give)));
  return json({ok:true,count:r.give.length});
 }
 fail(404,'ページが見つかりません。');
}
function categoryFilter(u){
 const category=u.searchParams.get('category');
 if(category!==null&&!CATEGORIES.includes(category))fail(400,'カテゴリを確認してください。');
 return category;
}
const categorySQL=alias=>`COALESCE(json_extract(${alias}.give_json,'$[0].category'),'photo')`;
async function eventSummary(db,t,category){
 return (await rows(db,`SELECT e.id,e.group_name,e.name,e.venue,e.event_date,e.active,
  COUNT(DISTINCT r.id) AS ruleCount,COUNT(DISTINCT r.owner) AS userCount
  FROM events e LEFT JOIN rule_events re ON re.event_id=e.id LEFT JOIN rules r ON r.id=re.rule_id AND r.active=1 AND r.expires>? AND (? IS NULL OR ${categorySQL('r')}=?)
  AND EXISTS(SELECT 1 FROM users u WHERE u.id=r.owner AND u.consent=1 AND u.banned=0)
  WHERE e.active=1 AND e.event_date>=? GROUP BY e.id ORDER BY e.event_date,e.group_name,e.name,e.venue`,t,category,category,jstToday(t))).map(r=>({...eventView(r),ruleCount:r.ruleCount,userCount:r.userCount}));
}
async function notifyExpiry(db,t){
 await run(db,`INSERT OR IGNORE INTO notifications(owner,kind,subject_key,created)
 SELECT r.owner,'expiry',r.id,? FROM rules r JOIN users u ON u.id=r.owner WHERE r.active=1 AND r.expires>? AND r.expires<=? AND u.consent=1 AND u.banned=0`,t,t,t+DAY);
}
async function notificationApi(req,e,user,path,method,t){
 const db=e.DB;
 if(path==='/api/notifications'&&method==='GET'){
  const items=await rows(db,`SELECT n.id,n.kind,n.created,n.read_at AS readAt, CASE WHEN n.kind IN ('match','expiry') THEN (SELECT COALESCE(json_extract(r.give_json,'$[0].category'),'photo') FROM rules r WHERE r.id=n.subject_key) ELSE (SELECT COALESCE(json_extract(q.give_json,'$[0].category'),'photo') FROM requests q WHERE q.id=n.subject_key) END AS category FROM notifications n WHERE n.owner=? ORDER BY n.id DESC LIMIT 100`,user.id);
  const count=await one(db,'SELECT COUNT(*) AS n FROM notifications WHERE owner=? AND read_at IS NULL',user.id);
  return json({items,unread:count.n,pushAvailable:!!pushConfig(e)});
 }
 if(path==='/api/notifications/read'&&method==='POST'){
  const d=await body(req);if(!Number.isSafeInteger(d?.through)||d.through<1)fail(400,'通知を確認してください。');
  await run(db,'UPDATE notifications SET read_at=? WHERE owner=? AND id<=? AND read_at IS NULL',t,user.id,d.through);
  return json({ok:true});
 }
 if(path==='/api/push/config'&&method==='GET'){
  const config=pushConfig(e),sessionHash=await hash(getCookie(req,'__Host-pm'));
  const has=await one(db,'SELECT COUNT(*) AS n FROM push_subscriptions WHERE owner=? AND session_hash=?',user.id,sessionHash);
  return json({publicKey:config?.publicKey??null,enabled:!!has.n});
 }
 if(path==='/api/push/subscribe'&&method==='POST'){
  if(!pushConfig(e))fail(503,'プッシュ通知は現在準備中です。');
  if(!user.consent)fail(400,'利用規約への同意後に通知を設定してください。');
  let sub;try{sub=subscriptionInput(await body(req))}catch(err){fail(400,err.message)}
  const sessionHash=await hash(getCookie(req,'__Host-pm'));
  const existing=await one(db,'SELECT owner FROM push_subscriptions WHERE endpoint=?',sub.endpoint);
  if(existing&&existing.owner!==user.id)fail(409,'別アカウントの通知設定です。端末の通知を解除して再設定してください。');
  const result=await run(db,`INSERT INTO push_subscriptions(endpoint,owner,session_hash,client_key,auth_key,last_id,created)
   SELECT ?,?,?,?,?,COALESCE((SELECT MAX(id) FROM notifications WHERE owner=?),0),?
   WHERE (SELECT COUNT(*) FROM push_subscriptions WHERE owner=? AND endpoint<>?)<3
   ON CONFLICT(endpoint) DO UPDATE SET session_hash=excluded.session_hash,client_key=excluded.client_key,auth_key=excluded.auth_key,created=excluded.created,next_attempt=0
   WHERE push_subscriptions.owner=excluded.owner`,sub.endpoint,user.id,sessionHash,sub.clientKey,sub.authKey,user.id,t,user.id,sub.endpoint);
  if(!changed(result))fail(409,'通知端末は3台までです。');
  return json({ok:true});
 }
 if(path==='/api/push/unsubscribe'&&method==='POST'){
  const sessionHash=await hash(getCookie(req,'__Host-pm'));
  await run(db,'DELETE FROM push_subscriptions WHERE owner=? AND session_hash=?',user.id,sessionHash);
  return json({ok:true});
 }
 fail(404,'ページが見つかりません。');
}
export async function dispatchPush(e,t=now(),sender=sendPush){
 const config=pushConfig(e);if(!ready(e)||!config)return;
 const db=e.DB;
 // Bounded delivery batch; coalesce all unread notices for a device, with a claim to avoid overlap.
 const subs=await rows(db,`SELECT p.*,MAX(n.id) AS through FROM push_subscriptions p JOIN sessions s ON s.hash=p.session_hash AND s.user_id=p.owner AND s.expires>?
 JOIN users u ON u.id=p.owner AND u.consent=1 AND u.banned=0 JOIN notifications n ON n.owner=p.owner AND n.id>p.last_id AND n.read_at IS NULL
 WHERE p.next_attempt<=? GROUP BY p.endpoint ORDER BY p.next_attempt,p.endpoint LIMIT 12`,t,t);
 for(const sub of subs){
  const claim=await run(db,'UPDATE push_subscriptions SET next_attempt=? WHERE endpoint=? AND owner=? AND session_hash=? AND next_attempt<=?',t+60*60*1000,sub.endpoint,sub.owner,sub.session_hash,t);
  if(!changed(claim))continue;
  try{
   // Endpoint is rechecked by sendPush. Don't log URL, keys or payload.
   const status=await sender(config,sub);
   if(status>=200&&status<300)await run(db,'UPDATE push_subscriptions SET last_id=MAX(last_id,?),next_attempt=? WHERE endpoint=? AND owner=? AND session_hash=?',sub.through,t+5*60000,sub.endpoint,sub.owner,sub.session_hash);
   else if(status===404||status===410)await run(db,'DELETE FROM push_subscriptions WHERE endpoint=? AND owner=? AND session_hash=?',sub.endpoint,sub.owner,sub.session_hash);
  }catch{/* Retry next hour; no endpoint details in logs. */}
 }
}
// Classify full reciprocal agreement in SQL before pagination; one-way candidates are only consultation leads.
const satisfiesSQL=(a,b)=>`((${a}.mode<>'choose' AND EXISTS(SELECT 1 FROM wants w WHERE w.rule_id=${a}.id AND w.sig=${b}.offer_sig)) OR (${a}.mode='choose' AND (SELECT COUNT(*) FROM rule_stock st WHERE st.rule_id=${b}.id)=${a}.want_count AND NOT EXISTS(SELECT 1 FROM rule_stock st WHERE st.rule_id=${b}.id AND (st.qty<>1 OR NOT EXISTS(SELECT 1 FROM want_items wi WHERE wi.rule_id=${a}.id AND wi.card_key=st.card_key)))))`;
const mutualSQL=`(${satisfiesSQL('a','b')} AND ${satisfiesSQL('b','a')})`;
const commonSQL=`EXISTS(SELECT 1 FROM json_each(a.methods_json) m,json_each(b.methods_json) k WHERE ${availableMethodSQL} AND ((json_extract(m.value,'$.kind')='post' AND json_extract(k.value,'$.kind')='post') OR (json_extract(m.value,'$.kind')='event' AND json_extract(k.value,'$.kind')='event' AND ((json_extract(m.value,'$.eventId') IS NOT NULL AND json_extract(m.value,'$.eventId')=json_extract(k.value,'$.eventId')) OR (json_extract(m.value,'$.eventId') IS NULL AND json_extract(k.value,'$.eventId') IS NULL AND json_extract(m.value,'$.date')=json_extract(k.value,'$.date') AND json_extract(m.value,'$.name')=json_extract(k.value,'$.name'))))))`;
const candidateSQL=`SELECT a.id AS aid,b.id AS bid,b.give_json,b.want_json,b.mode,b.want_count,b.methods_json,b.owner,a.give_json AS agive,a.want_json AS awant,a.mode AS amode,a.want_count AS awantCount,a.methods_json AS amethods,u.nickname,u.favorites_json,CASE WHEN ${mutualSQL} THEN 1 ELSE 0 END AS mutual,MAX(wi.priority) AS priority FROM rules a JOIN want_items wi ON wi.rule_id=a.id JOIN rule_stock st ON st.card_key=wi.card_key JOIN rules b ON b.id=st.rule_id JOIN users u ON u.id=b.owner WHERE a.owner=? AND a.active=1 AND b.active=1 AND a.expires>? AND b.expires>? AND b.owner<>a.owner AND u.consent=1 AND u.banned=0 AND ${blockSQL('a.owner','b.owner')} AND ${commonSQL}`;
function candidate(r,available,t=now(),eventId=''){
 const a={give:JSON.parse(r.agive),want:JSON.parse(r.awant),mode:r.amode,wantCount:r.awantCount,methods:JSON.parse(r.amethods)},b=decode({...r,id:r.bid});
 const matching=b.give.filter(c=>a.want.some(w=>cardKey(w)===cardKey(c)));
 const mutual=satisfies(a,b.give)&&satisfies(b,a.give);
 const selectedMethods=usableMethods(common(a.methods,b.methods),available,t).filter(m=>!eventId||m.eventId===eventId);
 if(!matching.length||!selectedMethods.length)return null;
 let priorities=matching.map(c=>priorityOf(a.want.find(w=>cardKey(w)===cardKey(c))));
 return {a:r.aid,b:r.bid,nickname:r.nickname,give:a.give,take:b.give,matching,theirWant:b.want,theirMode:b.mode,theirWantCount:b.wantCount,favorites:JSON.parse(r.favorites_json||'[]'),methods:selectedMethods,priority:mutual?Math.min(...priorities):Math.max(...priorities),mutual,...(eventId?{eventId}:{})};
}
async function candidateByIds(db,user,d,t=now()){
 const eventId=typeof d.eventId==='string'?d.eventId:'',available=await eventMap(db,t);
 if(eventId&&!available.has(eventId))return null;
 const r=await one(db,candidateSQL+' AND a.id=? AND b.id=? GROUP BY a.id,b.id LIMIT 1',user.id,t,t,String(d.a),String(d.b));
 const m=r&&candidate(r,available,t,eventId);
 return m&&(m.mutual||eventId||d.consultation===true)?{r,m}:null;
}
const favoriteCard=(f,c)=>f.group===c.group&&(norm(c.member)===norm(f.member)||norm(c.member).startsWith(norm(f.member)+' '));
async function addSuggestions(db,user,results,available,t,category){
 if(!results.length)return [];
 const owners=[...new Set(results.map(x=>x.r.owner))];
 const rr=await rows(db,`SELECT id,owner,want_json,mode,want_count,methods_json,cat FROM (SELECT id,owner,want_json,mode,want_count,methods_json,${categorySQL('rules')} AS cat,ROW_NUMBER() OVER(PARTITION BY owner,${categorySQL('rules')} ORDER BY created DESC,id) AS rn FROM rules WHERE owner IN (SELECT value FROM json_each(?)) AND active=1 AND expires>? AND (? IS NULL OR ${categorySQL('rules')}=?)) WHERE rn<=16 ORDER BY rn`,JSON.stringify(owners),t,category,category);
 const mine=(await rows(db,'SELECT give_json FROM rules WHERE owner=? AND active=1 AND expires>?',user.id,t)).flatMap(r=>JSON.parse(r.give_json));
 const ownKeys=new Set(mine.map(cardKey)),byOwner=new Map();
 for(const r of rr){if(!byOwner.has(r.owner))byOwner.set(r.owner,[]);byOwner.get(r.owner).push({id:r.id,want:JSON.parse(r.want_json),mode:r.mode,wantCount:r.want_count,methods:JSON.parse(r.methods_json),category:r.cat});}
 return results.map(({r,m})=>{
  const cat=categoryOf(m.take[0]),current=new Set(m.theirWant.map(cardKey)),alt=new Map();
  for(const other of byOwner.get(r.owner)||[]){
   if(other.id===m.b||other.category!==cat||!usableMethods(common(m.methods,other.methods),available,t).length)continue;
   for(const c of other.want){const k=cardKey(c);if(!current.has(k)&&!alt.has(k))alt.set(k,{card:c,ownedOffer:ownKeys.has(k),mode:other.mode,wantCount:other.wantCount});}
  }
  m.alternatives=[...alt.values()].sort((a,b)=>Number(b.ownedOffer)-Number(a.ownedOffer)||priorityOf(b.card)-priorityOf(a.card)).slice(0,8);
  const seen=new Set();
  m.favoriteOffers=mine.filter(c=>{const k=cardKey(c);if(categoryOf(c)!==cat||seen.has(k)||!m.favorites.some(f=>favoriteCard(f,c)))return false;seen.add(k);return true}).slice(0,6);
  return m;
 });
}
// Member-only search uses indexed member keys; free search returns published rule data only.
async function browseCandidate(db,user,u,t){
 const rule=u.searchParams.get('rule')||'',eventId=u.searchParams.get('event')||'';
 if(!user.consent||!rule||rule.length>100)fail(400,'募集を確認してください。');
 const available=await eventMap(db,t);
 if(eventId&&!available.has(eventId))fail(409,'イベントが終了しました。');
 const filter=eventId?" AND EXISTS(SELECT 1 FROM rule_events re WHERE re.rule_id=a.id AND re.event_id=?) AND EXISTS(SELECT 1 FROM rule_events re WHERE re.rule_id=b.id AND re.event_id=?)":'';
 const rs=await rows(db,candidateSQL+' AND b.id=?'+filter+` AND NOT EXISTS(SELECT 1 FROM requests q WHERE q.pair_key=CASE WHEN a.id<b.id THEN a.id||':'||b.id ELSE b.id||':'||a.id END AND q.status IN ('pending','accepted','declined') AND q.expires>?) GROUP BY a.id,b.id ORDER BY mutual DESC,MAX(wi.priority) DESC,a.id LIMIT 10`,user.id,t,t,rule,...(eventId?[eventId,eventId]:[]),t);
 const list=rs.map(r=>({r,m:candidate(r,available,t,eventId)})).filter(x=>x.m);
 return json({match:list.length?list[0].m:null});
}
async function browseRules(db,user,u,t){
 const category=categoryFilter(u)||'photo',eventId=u.searchParams.get('event')||'',
 mode=u.searchParams.get('mode')||'all',sort=u.searchParams.get('sort')||'fit',offset=Number(u.searchParams.get('offset')||0);
 if(!['all','member'].includes(mode)||!['fit','recent','popular'].includes(sort)||!Number.isSafeInteger(offset)||offset<0||offset>5000)fail(400,'検索条件を確認してください。');
 const available=await eventMap(db,t);
 if(eventId&&!available.has(eventId))fail(409,'イベントが終了または掲載停止されました。');
 if(!user.consent)return json({items:[],more:false,next:0});
 const sql=`WITH my AS (
  SELECT DISTINCT m.group_name,m.member FROM rules a JOIN rule_members m ON m.rule_id=a.id AND m.side='want'
  WHERE a.owner=? AND a.active=1 AND a.expires>? AND m.category=?
 ), hits AS (
  SELECT m.rule_id,COUNT(*) AS fit FROM my JOIN rule_members m ON m.side='give' AND m.category=? AND m.group_name=my.group_name AND m.member=my.member GROUP BY m.rule_id
 ), owned AS (
  SELECT DISTINCT s.card_key FROM rules a JOIN rule_stock s ON s.rule_id=a.id WHERE a.owner=? AND a.active=1 AND a.expires>? AND ${categorySQL('a')}=?
 ), offer_hits AS (
  SELECT w.rule_id,COUNT(*) AS compatible FROM owned JOIN want_items w ON w.card_key=owned.card_key GROUP BY w.rule_id
 ), eligible AS (
  SELECT r.id,r.created,COALESCE(h.fit,0) AS fit,COALESCE(o.compatible,0) AS compatible,
  ${sort==='popular'?"(SELECT COUNT(*) FROM requests q WHERE q.b=r.id AND q.status IN ('pending','accepted') AND q.expires>?)":'0'} AS popularity
  FROM ${eventId?'rule_events re JOIN rules r ON r.id=re.rule_id':'rules r'} ${mode==='member'?'JOIN':'LEFT JOIN'} hits h ON h.rule_id=r.id LEFT JOIN offer_hits o ON o.rule_id=r.id JOIN users v ON v.id=r.owner
  WHERE ${categorySQL('r')}=? AND r.active=1 AND r.owner<>? AND r.expires>? AND v.consent=1 AND v.banned=0
  AND ${blockSQL('r.owner','?')} AND EXISTS(SELECT 1 FROM json_each(r.methods_json) m WHERE ${availableMethodSQL})
  ${eventId?'AND re.event_id=?':''}
  ORDER BY ${sort==='popular'?'popularity DESC,':sort==='fit'?'compatible DESC,fit DESC,':''} r.created DESC,r.id DESC LIMIT 31 OFFSET ?
 )
 SELECT r.*,v.nickname,x.fit,x.compatible,x.popularity FROM eligible x JOIN rules r ON r.id=x.id JOIN users v ON v.id=r.owner
 ORDER BY ${sort==='popular'?'x.popularity DESC,':sort==='fit'?'x.compatible DESC,x.fit DESC,':''} x.created DESC,x.id DESC`;
 const args=[user.id,t,category,category,user.id,t,category,...(sort==='popular'?[t]:[]),category,user.id,t,user.id,user.id,...(eventId?[eventId]:[]),offset];
 const data=await rows(db,sql,...args);
 return json({items:data.slice(0,30).map(r=>{const d=decode(r);return {id:d.id,nickname:r.nickname,give:d.give,want:d.want,mode:d.mode,wantCount:d.wantCount,methods:usableMethods(d.methods,available,t).filter(m=>!eventId||m.eventId===eventId),created:r.created,fit:r.fit,compatible:r.compatible,...(sort==='popular'?{applications:r.popularity}:{})}}),more:data.length>30,next:offset+30});
}
async function targetFor(db,user,d){if(d.browseRule&&typeof d.browseRule==='string'&&user.consent){const r=await one(db,`SELECT r.owner FROM rules r JOIN users u ON u.id=r.owner WHERE r.id=? AND r.active=1 AND r.expires>? AND u.consent=1 AND u.banned=0 AND r.owner<>? AND ${blockSQL('r.owner','?')} AND EXISTS(SELECT 1 FROM json_each(r.methods_json) m WHERE ${availableMethodSQL})`,d.browseRule,now(),user.id,user.id,user.id);return r?.owner||null}if(d.request){let r=await one(db,'SELECT sender,receiver FROM requests WHERE id=? AND (sender=? OR receiver=?)',String(d.request),user.id,user.id);return r&&(r.sender===user.id?r.receiver:r.sender)}if(d.rule&&d.ownRule){const result=await candidateByIds(db,user,{a:d.ownRule,b:d.rule,eventId:d.eventId,consultation:d.consultation});return result?.r.owner||null}return null;}
async function api(req,e,u){let db=e.DB,path=u.pathname,method=req.method,t=now();if(path==='/api/config'&&method==='GET')return json({open:!!ready(e),contact:e.OPERATOR_CONTACT||'',ads:false,inventoryPage:e.INVENTORY_PAGE==='yes'});let user=await session(req,db);if(path==='/api/me'&&method==='GET'){if(ready(e))await trackActivity(db,user,t);return json({user:user&&!user.banned?{id:user.id,nickname:user.nickname,handle:user.handle,consent:!!user.consent,admin:adminAllowed(user,e),favorites:JSON.parse(user.favorites_json||'[]')}:null});}if(!user||user.banned)fail(401,'ログインしてください。');if(!ready(e)&&path!='/api/logout'&&path!='/api/account/delete')fail(503,'現在、サービスを停止しています。');if(method!=='GET'){if(req.headers.get('Origin')!==e.PUBLIC_ORIGIN)fail(403,'不正なリクエストです。');await rate(db,'write:'+user.id,45);}else if(path==='/api/matches'||path.startsWith('/api/browse'))await rate(db,path+':'+user.id,20);
if(path.startsWith('/api/admin/')&&!adminAllowed(user,e))fail(403,'管理者のみ利用できます。');
if(ready(e)&&path!=='/api/logout'&&path!=='/api/account/delete')await trackActivity(db,user,t);
if(path==='/api/admin/stats')return manageStats(e,user,method,t);
if(path==='/api/admin/feedback'||path.startsWith('/api/admin/feedback/'))return manageFeedback(req,e,user,path,method,t,u);
if(path==='/api/feedback'&&method==='GET')return readFeedback(db,user,u);
if(path==='/api/feedback'&&method==='POST')return sendFeedback(req,e,user,t);
if(path.startsWith('/api/admin/'))return manageEvents(req,e,user,path,method,t);
if(path.startsWith('/api/notifications')||path.startsWith('/api/push/'))return notificationApi(req,e,user,path,method,t);
if(path==='/api/inventory'||path==='/api/inventory/update'||path==='/api/inventory/remove')return manageInventory(req,e,user,path,method,t);
if(path==='/api/events/summary'&&method==='GET')return json({events:await eventSummary(db,t,categoryFilter(u)),today:jstToday(t)});
if(path==='/api/events'&&method==='GET')return json({events:await availableEvents(db,t),today:jstToday(t)});
if(path==='/api/logout'&&method==='POST'){await run(db,'DELETE FROM sessions WHERE hash=?',await hash(getCookie(req,'__Host-pm')));return json({ok:true},200,{'Set-Cookie':cookie('__Host-pm','',0)})}
if(path==='/api/account/delete'&&method==='POST'){let d=await body(req);if(d.confirm!=='DELETE')fail(400,'確認が必要です。');await run(db,'DELETE FROM users WHERE id=?',user.id);return json({ok:true},200,{'Set-Cookie':cookie('__Host-pm','',0)})}
const favoriteMembers={'＝LOVE':['大谷映美里','大場花菜','音嶋莉沙','齋藤樹愛羅','佐々木舞香','髙松瞳','瀧脇笙古','野口衣織','諸橋沙夏','山本杏奈','齊藤なぎさ','佐竹のん乃'],'≠ME':['尾木波菜','落合希来里','蟹沢萌子','河口夏音','川中子奈月心','櫻井もも','菅波美玲','鈴木瞳美','谷崎早耶','冨田菜々風','永田詩央里','本田珠由記','吉野心春','林澪花','宮野陽菜'],'≒JOY':['逢田珠里依','天野香乃愛','市原愛弓','江角怜音','大信田美月','大西葵','小澤愛実','髙橋舞','藤沢莉子','村山結香','山田杏佳','山野愛月']};
if(path==='/api/profile'&&method==='POST'){let d=await body(req),n;try{n=text(d.nickname,24)}catch(e){fail(400,e.message)}if(/[@＠]|https?:|\bwww\.|\d{7,}/i.test(n))fail(400,'連絡先やURLはニックネームに入力できません。');if(typeof d.consent!=='boolean')fail(400,'同意欄を確認してください。');let favorites=JSON.parse(user.favorites_json||'[]');if(d.favorites!==undefined){if(!Array.isArray(d.favorites)||d.favorites.length>20||d.favorites.some(f=>!f||!GROUPS.includes(f.group)||!favoriteMembers[f.group].includes(f.member)))fail(400,'推しメン設定を確認してください。');favorites=[...new Map(d.favorites.map(f=>[f.group+'|'+f.member,{group:f.group,member:f.member}])).values()];}await run(db,'UPDATE users SET nickname=?,consent=?,favorites_json=? WHERE id=?',n,+d.consent,JSON.stringify(favorites),user.id);return json({ok:true})}
if(path==='/api/rules'&&method==='GET')return json({rules:(await rows(db,'SELECT * FROM rules WHERE owner=? AND active=1 AND expires>? ORDER BY created DESC LIMIT 50',user.id,t)).map(decode)});
if(path==='/api/rules'&&method==='POST')return publishRules(req,e,user,t);
if(path==='/api/rules/bulk'&&method==='POST')return publishRules(req,e,user,t,true);
if(path==='/api/rules/delete'&&method==='POST'){let d=await body(req);if(!changed(await run(db,'UPDATE rules SET active=0 WHERE id=? AND owner=? AND active=1',String(d.id),user.id)))fail(404,'募集が見つかりません。');return json({ok:true})}
if(path==='/api/browse/candidate'&&method==='GET')return browseCandidate(db,user,u,t);
if(path==='/api/browse'&&method==='GET')return browseRules(db,user,u,t);
if(path==='/api/matches'&&method==='GET'){
 if(!user.consent)return json({matches:[],more:false});
 let offset=Math.max(0,Math.min(5000,Number(u.searchParams.get('offset'))||0));
 if(!Number.isInteger(offset))fail(400,'ページ番号が無効です。');
 const available=await eventMap(db,t),eventId=u.searchParams.get('event')||'',category=categoryFilter(u);
 if(eventId&&!available.has(eventId))fail(409,'イベントが終了または掲載停止されました。');
 const eventFilter=eventId?` AND EXISTS(SELECT 1 FROM json_each(a.methods_json) m WHERE json_extract(m.value,'$.eventId')=?) AND EXISTS(SELECT 1 FROM json_each(b.methods_json) m WHERE json_extract(m.value,'$.eventId')=?)`:'';
 const scope=u.searchParams.get('scope')||(eventId?'all':'mutual');
 if(!['all','mutual','oneway'].includes(scope))fail(400,'検索条件が無効です。');
 const limit=30;
 const query=async kind=>{const scopeSQL=kind==='mutual'?` AND ${mutualSQL}`:kind==='oneway'?` AND NOT ${mutualSQL}`:'';
 return rows(db,candidateSQL+scopeSQL+eventFilter+(category?` AND ${categorySQL('a')}=?`:'')+` AND NOT EXISTS(SELECT 1 FROM requests q WHERE q.pair_key=CASE WHEN a.id<b.id THEN a.id||':'||b.id ELSE b.id||':'||a.id END AND q.status IN ('pending','accepted','declined') AND q.expires>?) GROUP BY a.id,b.id ORDER BY mutual DESC,CASE WHEN mutual=1 THEN MIN(wi.priority) ELSE MAX(wi.priority) END DESC,a.id,b.id LIMIT ? OFFSET ?`,user.id,t,t,...(eventId?[eventId,eventId]:[]),...(category?[category]:[]),t,limit+1,offset);};
 const pages=[await query(scope)];
 const results=pages.flatMap(rs=>rs.slice(0,limit)).map(r=>({r,m:candidate(r,available,t,eventId)})).filter(x=>x.m);
 return json({matches:await addSuggestions(db,user,results,available,t,category),more:pages.some(rs=>rs.length>limit),next:offset+limit});
}
if(path==='/api/apply'&&method==='POST'){let d=await body(req);if(!user.consent)fail(400,'連絡先公開への同意が必要です。');const found=await candidateByIds(db,user,d,t);if(!found)fail(409,'交換候補が変更されました。');const {r,m}=found,kind=m.mutual?'mutual':'event_consultation';let key=[m.a,m.b].sort().join(':');let sql=`INSERT INTO requests(id,sender,receiver,a,b,give_json,take_json,methods_json,pair_key,created,expires,kind) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM rules a JOIN rules b ON b.id=? JOIN users u ON u.id=b.owner JOIN users me ON me.id=a.owner WHERE a.id=? AND a.active=1 AND b.active=1 AND a.expires>? AND b.expires>? AND u.consent=1 AND me.consent=1 AND u.banned=0 AND me.banned=0 AND ${blockSQL('a.owner','b.owner')}) AND NOT EXISTS(SELECT 1 FROM requests WHERE pair_key=? AND status IN ('pending','accepted','declined') AND expires>?) AND (SELECT COUNT(*) FROM requests WHERE sender=? AND status='pending' AND expires>?)<50`;let out=await db.batch([p(db,"UPDATE requests SET status='expired' WHERE pair_key=? AND status IN ('pending','accepted') AND expires<=?",key,t),p(db,sql,uuid(),user.id,r.owner,m.a,m.b,JSON.stringify(m.give),JSON.stringify(m.take),JSON.stringify(m.methods),key,t,t+7*DAY,kind,m.b,m.a,t,t,key,t,user.id,t)]);if(!changed(out[1]))fail(409,'申請済み、上限到達、または条件変更です。');return json({ok:true})}
if(path==='/api/requests'&&method==='GET'){let rs=await rows(db,`SELECT q.*,v.nickname,v.handle,v.consent,v.banned FROM requests q JOIN users v ON v.id=CASE WHEN q.sender=? THEN q.receiver ELSE q.sender END WHERE (q.sender=? OR q.receiver=?) ORDER BY q.created DESC LIMIT 200`,user.id,user.id,user.id);let available=await eventMap(db,t);return json({requests:rs.map(r=>{let incoming=r.receiver===user.id,status=['pending','accepted'].includes(r.status)&&r.expires<=t?'expired':r.status,stored=JSON.parse(r.methods_json),methods=r.status==='pending'?usableMethods(stored,available,t):stored;if(status==='pending'&&!methods.length)status='expired';return {id:r.id,incoming,nickname:r.nickname,status,kind:r.kind,created:r.created,expires:r.expires,give:JSON.parse(incoming?r.take_json:r.give_json),take:JSON.parse(incoming?r.give_json:r.take_json),methods:methods.length?methods:stored,profile:status==='accepted'&&user.consent&&r.consent&&!r.banned?'https://x.com/'+r.handle:null}})})}
if(path==='/api/request/action'&&method==='POST'){let d=await body(req),id=String(d.id),a=d.action;let result;if(a==='accept')result=await run(db,`UPDATE requests SET status='accepted',accepted=?,expires=?,methods_json=(SELECT json_group_array(json(m.value)) FROM json_each(requests.methods_json) m WHERE ${availableMethodSQL}) WHERE id=? AND receiver=? AND status='pending' AND expires>? AND EXISTS(SELECT 1 FROM json_each(requests.methods_json) m WHERE ${availableMethodSQL}) AND EXISTS(SELECT 1 FROM rules ra JOIN rules rb ON rb.id=requests.b JOIN users ua ON ua.id=requests.sender JOIN users ub ON ub.id=requests.receiver WHERE ra.id=requests.a AND ra.active=1 AND rb.active=1 AND ra.expires>? AND rb.expires>? AND ua.consent=1 AND ub.consent=1 AND ua.banned=0 AND ub.banned=0 AND ${blockSQL('ua.id','ub.id')})`,t,t+30*DAY,id,user.id,t,t,t);else if(a==='decline')result=await run(db,"UPDATE requests SET status='declined' WHERE id=? AND receiver=? AND status='pending' AND expires>?",id,user.id,t);else if(a==='cancel')result=await run(db,"UPDATE requests SET status='cancelled' WHERE id=? AND sender=? AND status='pending'",id,user.id);else if(a==='close')result=await run(db,"UPDATE requests SET status='cancelled' WHERE id=? AND (sender=? OR receiver=?) AND status='accepted'",id,user.id,user.id);else fail(400,'操作が無効です。');if(!changed(result))fail(409,'申請の状態が変更されました。');return json({ok:true})}
if((path==='/api/report'||path==='/api/block')&&method==='POST'){let d=await body(req),target=await targetFor(db,user,d);if(!target||target===user.id)fail(404,'対象が見つかりません。');if(path.endsWith('report')){await rate(db,'report:'+user.id,5,DAY);if(!['なりすまし','不正・詐欺の疑い','迷惑行為','その他'].includes(d.reason))fail(400,'理由を選択してください。');await run(db,'INSERT INTO reports(id,reporter,target,reason,created) VALUES(?,?,?,?,?)',uuid(),user.id,target,d.reason,t)}else await run(db,'INSERT OR IGNORE INTO blocks VALUES(?,?)',user.id,target);return json({ok:true})}
fail(404,'ページが見つかりません。');}
export default {async fetch(req,e){try{let u=new URL(req.url);if(u.origin!==e.PUBLIC_ORIGIN&&e.PUBLIC_ORIGIN)fail(403,'正式URLからアクセスしてください。');if(u.pathname==='/auth/login'&&req.method==='GET')return await login(req,e);if(u.pathname==='/auth/callback'&&req.method==='GET')return await callback(req,e,u);if(u.pathname.startsWith('/api/'))return await api(req,e,u);if(!['GET','HEAD'].includes(req.method))fail(405,'許可されていない操作です。');let res=await e.ASSETS.fetch(req),h=new Headers(res.headers);for(let [k,v] of Object.entries(headers))h.set(k,v);return new Response(res.body,{status:res.status,headers:h});}catch(err){if(String(err.message).includes('INVENTORY_LIMIT'))return json({error:'在庫は2000種類までです。'},409);if(String(err.message).includes('STOCK_UPDATE_REQUIRED'))return json({error:'サービス更新中です。時間をおいて再試行してください。'},503);if(String(err.message).includes('STOCK_UNAVAILABLE'))return json({error:'在庫が不足しているか募集上限に達しました。在庫・登録数を確認してください。'},409);if(String(err.message).includes('STOCK_RESERVED'))return json({error:'募集中に確保している枚数未満には変更できません。先に募集を終了してください。'},409);if(String(err.message).includes('EVENT_IN_USE'))return json({error:'登録済みの募集で使用中です。掲載停止し、修正版を新規追加してください。'},409);if(String(err.message).includes('EVENT_UNAVAILABLE'))return json({error:'イベントの受付が終了しました。交換方法を確認してください。'},409);if(String(err.message).includes('events.group_name'))return json({error:'同じグループ・イベント名・会場・日付が登録済みです。'},409);let status=err.status|| (err.message?.includes('UNIQUE constraint')?409:500);return json({error:status===500?'処理に失敗しました。時間をおいて再試行してください。':status===409&&!err.status?'すでに申請されています。':err.message},status)}},async scheduled(controller,e){let t=now();await notifyExpiry(e.DB,t);if(controller?.cron==='*/5 * * * *'){await dispatchPush(e,t);return;}await expire(e.DB);await run(e.DB,`UPDATE requests SET status='expired' WHERE status='pending' AND NOT EXISTS(SELECT 1 FROM json_each(methods_json) m WHERE ${availableMethodSQL})`);await e.DB.batch([p(e.DB,'DELETE FROM sessions WHERE expires<=?',t),p(e.DB,'DELETE FROM oauth WHERE expires<=?',t),p(e.DB,'DELETE FROM limits WHERE expires<=?',t),p(e.DB,"DELETE FROM requests WHERE status NOT IN ('pending','accepted') AND expires<?",t-30*DAY),p(e.DB,'DELETE FROM rules WHERE active=0 AND expires<? AND NOT EXISTS(SELECT 1 FROM requests WHERE a=rules.id OR b=rules.id)',t-30*DAY),p(e.DB,'DELETE FROM reports WHERE resolved=1 AND created<?',t-180*DAY),p(e.DB,'DELETE FROM feedback WHERE created<?',t-180*DAY),p(e.DB,'DELETE FROM activity_daily WHERE day<?',jstToday(t-34*DAY)),p(e.DB,'DELETE FROM notifications WHERE created<?',t-35*DAY)]);}};
