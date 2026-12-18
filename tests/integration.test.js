import {test} from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import worker,{dispatchPush} from '../src/worker.js';import {match,validateRule,cardKey} from '../src/match.js';
const origin='https://example.com',DAY=86400000;
function setup(){let sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../migrations/0001.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../migrations/0002_events.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../migrations/0003_usage.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../migrations/0004_feedback.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../migrations/0005_usage_daily.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../migrations/0006_inventory_priority.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../migrations/0007_notifications.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../migrations/0008_event_consultations.sql',import.meta.url),'utf8'));sql.exec(readFileSync(new URL('../migrations/0009_matching_preferences.sql',import.meta.url),'utf8'));function prepare(q){return {bind(...args){return {async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){let r=sql.prepare(q).run(...args);return {meta:{changes:Number(r.changes)}}}}}}}let db={prepare,async batch(stmts){sql.exec('BEGIN');try{let out=[];for(let s of stmts)out.push(await s.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};let env={DB:db,PUBLIC_ORIGIN:origin,X_CLIENT_ID:'test',X_CLIENT_SECRET:'secret',OPERATOR_CONTACT:'test@example.com',OPEN_REGISTRATION:'yes',ASSETS:{fetch:async()=>new Response('{"series":[]}')}};return {sql,env}}
async function login(sql,id,handle){let token=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url'),h=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('base64url');sql.prepare('INSERT INTO users(id,x_id,handle,nickname,consent,created) VALUES(?,?,?,?,1,?)').run(id,id,handle,'交換ユーザー',Date.now());sql.prepare('INSERT INTO sessions VALUES(?,?,?)').run(h,id,Date.now()+DAY);return token}
async function call(env,t,path,data,originHeader=origin){let r=await worker.fetch(new Request(origin+'/api/'+path,{headers:{Cookie:'__Host-pm='+t,...(data===undefined?{}:{Origin:originHeader,'Content-Type':'application/json'})},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})}),env);return {status:r.status,body:await r.json(),headers:r.headers}}
const c=(member,qty=1)=>({group:'≒JOY',series:'衣装',member,type:'ヨリ',edition:'通常',qty}),post={kind:'post'},event={kind:'event',name:'公演',date:'2027-01-10'},r=(give,want,mode='any',methods=[post])=>({give,want,mode,methods});
const A=c('甲'),B=c('乙'),C=c('丙');
test('OR、AND、複数交換方法、枚数・会場日の厳密照合',()=>{assert.equal(match(validateRule(r([A],[B,C])),validateRule(r([B],[A]))).length,1);assert.equal(match(validateRule(r([A],[B,C],'all',[post,event])),validateRule(r([B,C],[A],'any',[event]))).length,1);assert.equal(match(validateRule(r([A],[B,C],'all')),validateRule(r([B],[A]))).length,0);assert.equal(match(validateRule(r([A],[B],'any',[event])),validateRule(r([B],[A],'any',[{...event,date:'2027-01-11'}]))).length,0);assert.throws(()=>validateRule(r([A],[c('乙',2)])));});
test('独立3ユーザー、相互承認、ID秘匿、権限、二重承認防止、退会',async()=>{let {sql,env}=setup();let a=await login(sql,'private-A','alpha_user'),b=await login(sql,'private-B','beta_user'),cToken=await login(sql,'private-C','gamma_user');let ar=await call(env,a,'rules',r([A],[B]));assert.equal(ar.status,200,JSON.stringify(ar.body));let br=await call(env,b,'rules',r([B],[A]));assert.equal(br.status,200);let cr=await call(env,cToken,'rules',r([B],[A]));assert.equal(cr.status,200);let m=await call(env,a,'matches');assert.equal(m.status,200);assert.equal(m.body.matches.length,2);assert(!JSON.stringify(m.body).includes('beta_user'));assert(!JSON.stringify(m.body).includes('private-B'));for(let z of m.body.matches){let result=await call(env,a,'apply',{a:z.a,b:z.b});assert.equal(result.status,200,JSON.stringify(result.body))}let before=await call(env,b,'requests');assert.equal(before.status,200);let request=before.body.requests[0];assert.equal(request.profile,null);assert(!JSON.stringify(before.body).includes('alpha_user'));assert(!JSON.stringify(before.body).includes('private-A'));assert.equal((await call(env,cToken,'request/action',{id:request.id,action:'accept'})).status,409);assert.equal((await call(env,b,'request/action',{id:request.id,action:'accept'},'https://evil.example')).status,403);let ok=await call(env,b,'request/action',{id:request.id,action:'accept'});assert.equal(ok.status,200,JSON.stringify(ok.body));let after=await call(env,a,'requests');assert.equal(after.body.requests.find(x=>x.status==='accepted').profile,'https://x.com/beta_user');assert.equal(after.body.requests.find(x=>x.status==='expired').profile,null);assert(!JSON.stringify(after.body).includes('gamma_user'));assert.equal((await call(env,a,'rules')).body.rules.length,0);let other=await call(env,cToken,'requests');assert.equal(other.body.requests[0].status,'expired');assert.equal((await call(env,cToken,'request/action',{id:other.body.requests[0].id,action:'accept'})).status,409);assert.equal((await call(env,b,'profile',{nickname:'ユーザーB',consent:false})).status,200);assert.equal((await call(env,a,'requests')).body.requests.find(x=>x.id===request.id).profile,null);assert.equal((await call(env,b,'account/delete',{confirm:'DELETE'})).status,200);assert.equal((await call(env,b,'me')).body.user,null);assert.equal((await call(env,a,'requests')).body.requests.length,1);});
test('募集の編集・ブロック・期限切れ・通報・未認証',async()=>{let {sql,env}=setup();let a=await login(sql,'a','alpha'),b=await login(sql,'b','beta');let x=(await call(env,a,'rules',r([A],[B]))).body.id;let y=(await call(env,b,'rules',r([B],[A]))).body.id;assert.equal((await call(env,'invalid','rules')).status,401);assert.equal((await call(env,b,'rules/delete',{id:x})).status,404);assert.equal((await call(env,a,'apply',{a:x,b:y})).status,200);let req=(await call(env,b,'requests')).body.requests[0];assert.equal((await call(env,b,'report',{request:req.id,reason:'不正・詐欺の疑い'})).status,200);assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM reports').get().n,1);let edited=await call(env,a,'rules',{...r([A],[B]),editId:x});assert.equal(edited.status,200,JSON.stringify(edited.body));assert.equal((await call(env,b,'requests')).body.requests[0].status,'expired');assert.equal((await call(env,b,'block',{request:req.id})).status,200);assert.equal((await call(env,a,'matches')).body.matches.length,0);assert.equal((await call(env,a,'apply',{a:edited.body.id,b:y})).status,409);sql.prepare('UPDATE rules SET expires=?').run(Date.now()-1);await worker.scheduled({},env);assert.equal((await call(env,a,'rules')).body.rules.length,0);});
test('公開停止の初期設定とOAuth未設定の拒否',async()=>{let {env}=setup();env.OPEN_REGISTRATION='no';assert.equal((await call(env,'','config')).body.open,false);let r=await worker.fetch(new Request(origin+'/auth/login'),env);assert.equal(r.status,503);});
test('OAuth PKCE、stateの再利用拒否、ログイン時のID発行（X APIはモック）',async()=>{let {env,sql}=setup();let start=await worker.fetch(new Request(origin+'/auth/login'),env);assert.equal(start.status,303);let redirect=new URL(start.headers.get('location')),state=redirect.searchParams.get('state');assert.equal(redirect.searchParams.get('code_challenge_method'),'S256');let orig=globalThis.fetch;globalThis.fetch=async(url,opts)=>{if(url.endsWith('/token')){assert.equal(opts.body.get('grant_type'),'authorization_code');let challenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(opts.body.get('code_verifier')))).toString('base64url');assert.equal(challenge,redirect.searchParams.get('code_challenge'));return Response.json({access_token:'mock'})}assert.equal(url,'https://api.x.com/2/users/me');return Response.json({data:{id:'123456789',username:'verified_mock'}})};try{let url=origin+'/auth/callback?code=mock&state='+state;let wrong=await worker.fetch(new Request(url,{headers:{Cookie:'__Host-pmstate=wrong'}}),env);assert.equal(wrong.status,400);let res=await worker.fetch(new Request(url,{headers:{Cookie:'__Host-pmstate='+state}}),env);assert.equal(res.status,303);let sid=res.headers.getSetCookie().find(x=>x.startsWith('__Host-pm=')).split(';')[0].split('=')[1];let me=await call(env,sid,'me');assert.equal(me.body.user.handle,'verified_mock');assert.equal(me.body.user.consent,false);assert.notEqual(me.body.user.id,'123456789');assert.equal((await worker.fetch(new Request(url,{headers:{Cookie:'__Host-pmstate='+state}}),env)).status,400);assert.equal(sql.prepare('SELECT count(*) AS n FROM users').get().n,1)}finally{globalThis.fetch=orig}});

test('My Ideals衣装・アイテムIDのサーバー検証と照合',async()=>{let {env,sql}=setup();let catalog=JSON.parse(readFileSync(new URL('../public/catalog.json',import.meta.url),'utf8'));env.ASSETS.fetch=async()=>Response.json(catalog);let a=await login(sql,'a','alpha'),b=await login(sql,'b','beta');let {catalogCard}=await import('../public/my-ideals.js');let s=catalog.series[0],s2=catalog.series[1],x=catalogCard(s,s.items[0]),y=catalogCard(s,s.items[1]),z=catalogCard(s2,s2.items[0]);assert.equal(x.itemId,z.itemId);assert.equal(match(r([x],[y]),r([y],[z])).length,0);assert.equal((await call(env,a,'rules',r([{...x,itemId:'invalid'}],[y]))).status,400);assert.equal((await call(env,a,'rules',r([x],[y]))).status,200);assert.equal((await call(env,b,'rules',r([y],[x]))).status,200);assert.equal((await call(env,a,'matches')).body.matches.length,1);});

test('3グループの実データで異種交換・他グループID偽装拒否',async()=>{const {env,sql}=setup();const catalog=JSON.parse(readFileSync(new URL('../public/catalog.json',import.meta.url),'utf8'));env.ASSETS.fetch=async()=>Response.json(catalog);const {catalogCard}=await import('../public/my-ideals.js');const cards=['equal-love','not-equal-me','nearly-equal-joy'].map(id=>{let s=catalog.series.find(s=>s.template===id);return catalogCard(s,s.items[0])});const [x,y,z]=cards;let a=await login(sql,'a','alpha'),b=await login(sql,'b','beta');assert.equal((await call(env,a,'rules',r([{...x,group:y.group}],[y]))).status,400);assert.equal((await call(env,a,'rules',r([x],[y,z],'all'))).status,200);assert.equal((await call(env,b,'rules',r([y,z],[x]))).status,200);const m=await call(env,a,'matches');assert.equal(m.body.matches.length,1);let q=m.body.matches[0];assert.equal((await call(env,a,'apply',{a:q.a,b:q.b})).status,200);const req=(await call(env,b,'requests')).body.requests[0];assert.equal(req.profile,null);assert.equal((await call(env,b,'request/action',{id:req.id,action:'accept'})).status,200);assert.equal((await call(env,a,'requests')).body.requests[0].profile,'https://x.com/beta')});

const dateAfter=n=>new Date(Date.now()+9*3600000+n*DAY).toISOString().slice(0,10);
test('イベント管理：数値X IDの管理者のみ、複数日、入力検証、重複防止',async()=>{
 const {sql,env}=setup();const a=await login(sql,'100001','manager'),b=await login(sql,'200002','other');env.ADMIN_X_IDS='100001';
 const dates=[dateAfter(1),dateAfter(2)],d={group:'＝LOVE',name:'テスト公演',venue:'テスト会場',dates};
 assert.equal((await call(env,a,'me')).body.user.admin,true);
 assert.equal((await call(env,b,'me')).body.user.admin,false);
 assert(!JSON.stringify((await call(env,a,'me')).body).includes('x_id'));
 assert.equal((await call(env,b,'admin/events')).status,403);
 assert.equal((await call(env,b,'admin/events',d)).status,403);
 assert.equal((await call(env,a,'admin/events',d,'https://evil.example')).status,403);
 assert.equal((await call(env,a,'admin/events',{...d,dates:[dateAfter(-1)]})).status,400);
 assert.equal((await call(env,a,'admin/events',{...d,dates:[dates[0],dates[0]]})).status,400);
 assert.equal((await call(env,a,'admin/events',d)).status,200);
 assert.equal((await call(env,a,'admin/events',d)).status,409);
 let [x,y]=(await call(env,b,'events')).body.events;
 assert.equal(x.date,dates[0]);assert.equal(y.date,dates[1]);assert.notEqual(x.id,y.id);
 assert.equal((await call(env,b,'admin/events/status',{id:x.id,active:false})).status,403);
 assert.equal((await call(env,a,'admin/events',{id:x.id,group:d.group,name:'修正済み',venue:d.venue,dates:[dates[0]]})).status,200);
 assert.equal((await call(env,b,'events')).body.events[0].name,'修正済み');
 sql.prepare('UPDATE users SET handle=? WHERE id=?').run('renamed','100001');assert.equal((await call(env,a,'me')).body.user.admin,true);
 // Expiration uses JST, not the browser or server local timezone.
 sql.prepare('UPDATE events SET event_date=? WHERE id=?').run(dateAfter(-1),y.id);assert.equal((await call(env,b,'events')).body.events.length,1);
 assert.equal((await call(env,a,'admin/events/status',{id:y.id,active:true})).status,400);
});
test('管理イベントのID厳密照合、改変防止、停止後の承認と再掲載',async()=>{
 const {sql,env}=setup();let a=await login(sql,'100001','manager'),b=await login(sql,'200002','other');env.ADMIN_X_IDS='100001';
 const d={group:'≒JOY',name:'テスト公演',venue:'テスト会場',dates:[dateAfter(1),dateAfter(2)]};
 assert.equal((await call(env,a,'admin/events',d)).status,200);
 const [x,y]=(await call(env,a,'events')).body.events;
 const mx={kind:'event',eventId:x.id,name:'偽装した会場',date:dateAfter(90),venue:'偽装'},my={kind:'event',eventId:y.id};
 assert.equal((await call(env,b,'rules',r([A],[B],'any',[{kind:'event',name:'自由入力',date:dateAfter(1)}]))).status,400);
 assert.equal((await call(env,b,'rules',r([A],[B],'any',[{kind:'event',eventId:'00000000-0000-4000-8000-000000000000'}]))).status,409);
 let ar=await call(env,a,'rules',r([A],[B],'any',[mx]));assert.equal(ar.status,200,JSON.stringify(ar.body));
 let row=(await call(env,a,'rules')).body.rules[0];assert.equal(row.methods[0].name,d.name);assert.equal(row.methods[0].venue,d.venue);assert.equal(row.methods[0].date,x.date);
 let br=await call(env,b,'rules',r([B],[A],'any',[my]));assert.equal(br.status,200,JSON.stringify(br.body));
 assert.equal((await call(env,a,'matches')).body.matches.length,0);
 br=await call(env,b,'rules',{...r([B],[A],'any',[mx]),editId:br.body.id});assert.equal(br.status,200,JSON.stringify(br.body));
 assert.equal((await call(env,a,'matches')).body.matches.length,1);
 assert.equal((await call(env,a,'admin/events',{id:x.id,group:d.group,name:'別イベント',venue:d.venue,dates:[x.date]})).status,409);
 assert.equal((await call(env,a,'apply',{a:ar.body.id,b:br.body.id})).status,200);
 const request=(await call(env,b,'requests')).body.requests[0];assert.equal(request.profile,null);
 assert.equal((await call(env,a,'admin/events/status',{id:x.id,active:false})).status,200);
 assert.equal((await call(env,b,'requests')).body.requests[0].status,'expired');
 assert.equal((await call(env,b,'request/action',{id:request.id,action:'accept'})).status,409);
 assert.equal((await call(env,a,'matches')).body.matches.length,0);
 assert.equal((await call(env,a,'admin/events/status',{id:x.id,active:true})).status,200);
 assert.equal((await call(env,a,'matches')).body.matches.length,1);
 assert.equal((await call(env,a,'apply',{a:ar.body.id,b:br.body.id})).status,200);
 const current=(await call(env,b,'requests')).body.requests.find(x=>x.status==='pending');
 assert.equal((await call(env,b,'request/action',{id:current.id,action:'accept'})).status,200);
 assert.equal((await call(env,a,'requests')).body.requests.find(x=>x.status==='accepted').profile,'https://x.com/other');
});
test('郵送と複数イベントを併用：掲載停止後も利用できる方法だけで承認',async()=>{
 const {env,sql}=setup();let a=await login(sql,'100001','manager'),b=await login(sql,'200002','other');env.ADMIN_X_IDS='100001';
 await call(env,a,'admin/events',{group:'合同・その他',name:'合同公演',venue:'会場',dates:[dateAfter(1),dateAfter(2)]});
 const [x,y]=(await call(env,a,'events')).body.events,methods=[post,{kind:'event',eventId:x.id},{kind:'event',eventId:y.id}];
 const ar=await call(env,a,'rules',r([A],[B],'any',methods)),br=await call(env,b,'rules',r([B],[A],'any',methods));
 assert.equal(ar.status,200);assert.equal(br.status,200);assert.equal((await call(env,a,'matches')).body.matches[0].methods.length,3);
 assert.equal((await call(env,a,'apply',{a:ar.body.id,b:br.body.id})).status,200);
 await call(env,a,'admin/events/status',{id:x.id,active:false});
 const req=(await call(env,b,'requests')).body.requests[0];assert.equal(req.status,'pending');assert.equal(req.methods.length,2);
 assert.equal((await call(env,b,'request/action',{id:req.id,action:'accept'})).status,200);
 const matched=(await call(env,a,'requests')).body.requests[0];assert.equal(matched.methods.length,2);assert(matched.methods.some(m=>m.kind==='post'));assert(!matched.methods.some(m=>m.eventId===x.id));
});
test('既存DBへの追加マイグレーションで募集・ユーザーを維持',()=>{
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../migrations/0001.sql',import.meta.url),'utf8'));
 sql.prepare('INSERT INTO users(id,x_id,handle,created) VALUES(?,?,?,?)').run('old-user','123','old',Date.now());
 sql.prepare('INSERT INTO rules(id,owner,give_json,want_json,mode,methods_json,offer_sig,created,expires) VALUES(?,?,?,?,?,?,?,?,?)').run('old-rule','old-user','[]','[]','any',JSON.stringify([post]),'old',Date.now(),Date.now()+DAY);
 sql.exec(readFileSync(new URL('../migrations/0002_events.sql',import.meta.url),'utf8'));assert.equal(sql.prepare('SELECT COUNT(*) n FROM users').get().n,1);assert.equal(sql.prepare('SELECT COUNT(*) n FROM rules').get().n,1);assert.equal(sql.prepare('SELECT COUNT(*) n FROM events').get().n,0);sql.close();
});

test('利用状況：管理者権限、認証済み利用、15分の更新抑制、期間別の重複なし集計',async()=>{
 const {env,sql}=setup();
 const admin=await login(sql,'100001','private_manager'),a=await login(sql,'200002','private_active'),b=await login(sql,'200003','private_week'),c=await login(sql,'200004','private_month'),d=await login(sql,'200005','private_old'),unused=await login(sql,'200006','private_unused'),banned=await login(sql,'200007','private_banned');
 env.ADMIN_X_IDS='100001';
 const t=Date.now(),setSeen=sql.prepare('UPDATE users SET created=?,last_seen=? WHERE id=?');
 setSeen.run(t-40*DAY,t-2*DAY,'200003');setSeen.run(t-40*DAY,t-10*DAY,'200004');setSeen.run(t-40*DAY,t-31*DAY,'200005');setSeen.run(t-40*DAY,null,'200006');
 setSeen.run(t-40*DAY,t-1000,'200007');sql.prepare('UPDATE users SET banned=1 WHERE id=?').run('200007');
 assert.equal((await call(env,'invalid','admin/stats')).status,401);
 assert.equal((await call(env,a,'admin/stats')).status,403);
 assert.equal((await call(env,banned,'admin/stats')).status,401);
 assert.equal((await call(env,unused,'config')).status,200);
 assert.equal(sql.prepare('SELECT last_seen FROM users WHERE id=?').get('200006').last_seen,null);
 assert.equal((await call(env,a,'me')).status,200);
 const first=sql.prepare('SELECT last_seen FROM users WHERE id=?').get('200002').last_seen;
 assert(first>=t);
 await call(env,a,'rules');
 assert.equal(sql.prepare('SELECT last_seen FROM users WHERE id=?').get('200002').last_seen,first);
 sql.prepare('UPDATE users SET last_seen=? WHERE id=?').run(t-16*60000,'200002');
 await call(env,a,'rules');
 assert(sql.prepare('SELECT last_seen FROM users WHERE id=?').get('200002').last_seen>=first);
 const stats=await call(env,admin,'admin/stats');
 assert.equal(stats.status,200,JSON.stringify(stats.body));
 assert.deepEqual(stats.body.users,{registered:7,new7d:2,eligible:6,banned:1,active24h:2,active7d:3,active30d:4});
 assert.deepEqual(stats.body.rules,{active:0,owners:0});
 assert.deepEqual(stats.body.requests,{created7d:0,accepted7d:0,pending:0,approvedFromCreated7d:0,approvalRate7d:null});
 assert.deepEqual(stats.body.reports,{unresolved:0});
 assert.equal(stats.headers.get('cache-control'),'no-store');
 assert(!JSON.stringify(stats.body).includes('private_'));
 assert(!JSON.stringify(stats.body).includes('last_seen'));
 assert(!JSON.stringify(stats.body).includes('200002'));
 assert.equal((await call(env,admin,'admin/stats',{})).status,405);
 env.OPEN_REGISTRATION='no';assert.equal((await call(env,admin,'admin/stats')).status,503);
 await call(env,unused,'me');assert.equal(sql.prepare('SELECT last_seen FROM users WHERE id=?').get('200006').last_seen,null);
 env.OPEN_REGISTRATION='yes';
 assert.equal((await call(env,a,'account/delete',{confirm:'DELETE'})).status,200);
 const after=(await call(env,admin,'admin/stats')).body;
 assert.equal(after.users.registered,6);assert.equal(after.users.active24h,1);
});

test('利用状況：募集・申請・承認・通報を集計し、期限切れは現在件数に含めない',async()=>{
 const {sql,env}=setup();const a=await login(sql,'100001','manager'),b=await login(sql,'200002','other');env.ADMIN_X_IDS='100001';
 const ar=await call(env,a,'rules',r([A],[B])),br=await call(env,b,'rules',r([B],[A]));
 const expired=await call(env,a,'rules',r([C],[B]));assert.equal(expired.status,200);sql.prepare('UPDATE rules SET expires=? WHERE id=?').run(Date.now()-1,expired.body.id);
 assert.equal((await call(env,a,'apply',{a:ar.body.id,b:br.body.id})).status,200);
 const q=(await call(env,b,'requests')).body.requests[0];
 assert.equal((await call(env,b,'report',{request:q.id,reason:'その他'})).status,200);
 let s=(await call(env,a,'admin/stats')).body;
 assert.deepEqual(s.rules,{active:2,owners:2});assert.deepEqual(s.requests,{created7d:1,accepted7d:0,pending:1,approvedFromCreated7d:0,approvalRate7d:0});assert.equal(s.reports.unresolved,1);
 assert.equal((await call(env,b,'request/action',{id:q.id,action:'accept'})).status,200);
 s=(await call(env,a,'admin/stats')).body;
 assert.deepEqual(s.rules,{active:0,owners:0});assert.deepEqual(s.requests,{created7d:1,accepted7d:1,pending:0,approvedFromCreated7d:1,approvalRate7d:100});
 sql.prepare('UPDATE requests SET expires=? WHERE id=?').run(Date.now()-1,q.id);
 s=(await call(env,a,'admin/stats')).body;
 assert.deepEqual(s.requests,{created7d:1,accepted7d:1,pending:0,approvedFromCreated7d:1,approvalRate7d:100});
 // An approval can occur during this week even if its application predates the window.
 sql.prepare('UPDATE requests SET created=? WHERE id=?').run(Date.now()-8*DAY,q.id);
 s=(await call(env,a,'admin/stats')).body;
 assert.deepEqual(s.requests,{created7d:0,accepted7d:1,pending:0,approvedFromCreated7d:0,approvalRate7d:null});
});

test('利用状況の追加マイグレーション：既存のユーザーと募集を保持し利用日時は未記録',()=>{
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001.sql','0002_events.sql'])sql.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 sql.prepare('INSERT INTO users(id,x_id,handle,created) VALUES(?,?,?,?)').run('old-user','123','old',Date.now());
 sql.prepare('INSERT INTO rules(id,owner,give_json,want_json,mode,methods_json,offer_sig,created,expires) VALUES(?,?,?,?,?,?,?,?,?)').run('old-rule','old-user','[]','[]','any',JSON.stringify([post]),'old',Date.now(),Date.now()+DAY);
 sql.exec(readFileSync(new URL('../migrations/0003_usage.sql',import.meta.url),'utf8'));
 assert.equal(sql.prepare('SELECT last_seen FROM users WHERE id=?').get('old-user').last_seen,null);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM rules').get().n,1);
 sql.close();
});

test('意見箱：匿名表示、管理者だけの理由付き確認、監査記録、退会後の紐付け解除と期限削除',async()=>{
 const {env,sql}=setup();const admin=await login(sql,'100001','private_manager'),author=await login(sql,'200002','private_author'),other=await login(sql,'200003','private_other');env.ADMIN_X_IDS='100001';
 const d={category:'要望',message:'写真の選択を改善してほしいです。\nよろしくお願いします。',acknowledged:true,owner:'100001'};
 assert.equal((await call(env,'invalid','feedback',d)).status,401);
 assert.equal((await call(env,author,'feedback',{...d,acknowledged:false})).status,400);
 assert.equal((await call(env,author,'feedback',{...d,category:'不明'})).status,400);
 assert.equal((await call(env,author,'feedback',{...d,message:'a'.repeat(1001)})).status,400);
 assert.equal((await call(env,author,'feedback',d,'https://evil.example')).status,403);
 const result=await call(env,author,'feedback',d);assert.equal(result.status,200);assert.deepEqual(result.body,{ok:true});
 assert.equal(sql.prepare('SELECT owner FROM feedback').get().owner,'200002');
 assert.equal((await call(env,other,'admin/feedback')).status,403);
 assert.equal((await call(env,other,'feedback')).status,404);
 const list=await call(env,admin,'admin/feedback');
 assert.equal(list.status,200);assert.equal(list.body.counts.unresolved,1);
 const f=list.body.items[0];assert.equal(f.message,d.message);assert.equal(f.revealCount,0);
 assert.deepEqual(Object.keys(f).sort(),['category','created','id','message','resolved','revealCount'].sort());
 assert(!JSON.stringify(list.body).includes('private_author'));assert(!JSON.stringify(list.body).includes('200002'));
 const reveal={id:f.id,reason:'誹謗中傷に関する不正対策のため',confirm:true};
 assert.equal((await call(env,other,'admin/feedback/reveal',reveal)).status,403);
 assert.equal((await call(env,admin,'admin/feedback/reveal',{...reveal,confirm:false})).status,400);
 assert.equal((await call(env,admin,'admin/feedback/reveal',{...reveal,reason:'abc'})).status,400);
 assert.equal((await call(env,admin,'admin/feedback/reveal',reveal,'https://evil.example')).status,403);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM feedback_reveals').get().n,0);
 const confirmed=await call(env,admin,'admin/feedback/reveal',reveal);
 assert.equal(confirmed.status,200);assert.deepEqual(confirmed.body,{author:{userId:'200002',handle:'private_author'}});
 assert.equal(confirmed.headers.get('cache-control'),'no-store');
 const audit=sql.prepare('SELECT * FROM feedback_reveals').get();
 assert.equal(audit.feedback_id,f.id);assert.equal(audit.admin_id,'100001');assert.equal(audit.reason,reveal.reason);
 assert.equal((await call(env,other,'admin/feedback/status',{id:f.id,resolved:true})).status,403);
 assert.equal((await call(env,admin,'admin/feedback/status',{id:f.id,resolved:true})).status,200);
 assert.deepEqual((await call(env,admin,'admin/feedback')).body.items,[]);
 let all=(await call(env,admin,'admin/feedback?filter=all')).body;
 assert.equal(all.items[0].revealCount,1);assert(!JSON.stringify(all).includes('private_author'));
 assert.equal((await call(env,author,'account/delete',{confirm:'DELETE'})).status,200);
 assert.equal(sql.prepare('SELECT owner FROM feedback').get().owner,null);
 assert.equal((await call(env,admin,'admin/feedback/reveal',reveal)).status,404);
 sql.prepare('UPDATE feedback SET created=?').run(Date.now()-181*DAY);
 await worker.scheduled({},env);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM feedback').get().n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM feedback_reveals').get().n,0);
});

test('意見箱：1ユーザー1日5件、管理画面のフィルタとページング',async()=>{
 const {env,sql}=setup();const a=await login(sql,'100001','manager'),b=await login(sql,'200002','other');env.ADMIN_X_IDS='100001';
 const d={category:'その他',message:'テスト',acknowledged:true};
 for(let i=0;i<5;i++)assert.equal((await call(env,b,'feedback',d)).status,200);
 assert.equal((await call(env,b,'feedback',d)).status,429);
 assert.equal((await call(env,a,'feedback',d)).status,200);
 const stmt=sql.prepare('INSERT INTO feedback(id,owner,category,message,created) VALUES(?,?,?,?,?)');
 for(let i=0;i<50;i++)stmt.run('test-'+i,'100001','要望','テスト',Date.now());
 const page=(await call(env,a,'admin/feedback')).body;
 assert.equal(page.items.length,50);assert.equal(page.more,true);assert.equal(page.counts.total,56);
 const next=(await call(env,a,'admin/feedback?offset=50')).body;
 assert.equal(next.items.length,6);assert.equal(next.more,false);
 assert.equal((await call(env,a,'admin/feedback?offset=-1')).status,400);
 assert.equal((await call(env,a,'admin/feedback?filter=invalid')).status,400);
});

test('日別利用：日本時間の午前0時をまたぐ重複排除、計測前は未計測、退会と保存期限',async t=>{
 let clock=Date.parse('2026-12-19T23:59:00+09:00');
 t.mock.method(Date,'now',()=>clock);
 const {sql,env}=setup();
 const a=await login(sql,'100001','manager'),b=await login(sql,'200002','regular'),c=await login(sql,'200003','banned'),d=await login(sql,'200004','inactive');
 env.ADMIN_X_IDS='100001';
 sql.prepare('UPDATE users SET banned=1 WHERE id=?').run('200003');
 // Existing 1.5 last_seen does not suppress the first 1.5.1 daily record.
 sql.prepare('UPDATE users SET last_seen=? WHERE id=?').run(clock-60*1000,'200002');
 const calls=await Promise.all([call(env,b,'me'),call(env,b,'me'),call(env,b,'rules')]);
 assert(calls.every(r=>r.status===200));
 await call(env,d,'config');await call(env,c,'me');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM activity_daily').get().n,1);
 let stats=(await call(env,a,'admin/stats')).body;
 assert.equal(stats.trackingStarted,'2026-12-19');assert.equal(stats.daily.length,30);
 assert.deepEqual(stats.daily.at(-1),{day:'2026-12-19',newUsers:4,activeUsers:2});
 assert.deepEqual(stats.daily.at(-2),{day:'2026-12-18',newUsers:0,activeUsers:null});
 clock+=2*60*1000;
 await call(env,b,'me');await call(env,b,'rules');
 stats=(await call(env,a,'admin/stats')).body;
 assert.deepEqual(stats.daily.at(-1),{day:'2026-12-20',newUsers:0,activeUsers:2});
 assert.equal(stats.daily.at(-2).activeUsers,2);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM activity_daily').get().n,4);
 assert.equal(sql.prepare('SELECT activity_day FROM users WHERE id=?').get('200002').activity_day,'2026-12-20');
 await call(env,b,'account/delete',{confirm:'DELETE'});
 stats=(await call(env,a,'admin/stats')).body;
 assert.equal(stats.daily.at(-2).newUsers,3);
 assert.equal(stats.daily.at(-2).activeUsers,1);
 assert.equal(stats.daily.at(-1).activeUsers,1);
 sql.prepare('INSERT INTO activity_daily(day,user_id) VALUES(?,?)').run('2026-11-01','100001');
 await worker.scheduled({},env);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM activity_daily WHERE day='2026-11-01'").get().n,0);
});

test('日別利用マイグレーション：Ver.1.5の既存情報と最終利用日時を保持',()=>{
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001.sql','0002_events.sql','0003_usage.sql','0004_feedback.sql'])sql.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const ts=Date.now();
 sql.prepare('INSERT INTO users(id,x_id,handle,created,last_seen) VALUES(?,?,?,?,?)').run('old-user','123','old',ts,ts);
 sql.prepare('INSERT INTO feedback(id,owner,category,message,created) VALUES(?,?,?,?,?)').run('f','old-user','要望','既存の意見',ts);
 sql.exec(readFileSync(new URL('../migrations/0005_usage_daily.sql',import.meta.url),'utf8'));
 assert.deepEqual({...sql.prepare('SELECT last_seen,activity_day FROM users WHERE id=?').get('old-user')},{last_seen:ts,activity_day:null});
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM feedback').get().n,1);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM activity_daily').get().n,0);
 sql.close();
});

test('在庫・一括公開：確保上限、原子的な失敗、募集終了と相互承認時の在庫差し引き',async()=>{
 const {env,sql}=setup();const a=await login(sql,'100001','alpha'),b=await login(sql,'200002','beta');
 const key=cardKey(A);
 assert.equal((await call(env,a,'inventory',{cards:[{...A,qty:3}]})).status,200);
 const bulk=await call(env,a,'rules/bulk',r([{...A,qty:2}],[B]));
 assert.equal(bulk.status,200,JSON.stringify(bulk.body));assert.equal(bulk.body.count,2);
 let inv=(await call(env,a,'inventory')).body.items[0];
 assert.deepEqual([inv.qty,inv.reserved,inv.available],[3,2,1]);
 assert.equal((await call(env,a,'rules',r([{...A,qty:2}],[B]))).status,409);
 assert.equal((await call(env,a,'inventory/update',{key,qty:1})).status,409);
 assert.equal((await call(env,b,'inventory/update',{key,qty:99})).status,404);
 // When the last part fails, all prior statements in a bulk operation roll back.
 const rejected=await call(env,a,'rules/bulk',r([C,{...A,qty:2}],[B]));
 assert.equal(rejected.status,409,JSON.stringify(rejected.body));
 assert.equal((await call(env,a,'rules')).body.rules.length,2);
 assert.equal((await call(env,a,'inventory')).body.items.length,1);
 const br=await call(env,b,'rules',r([B],[A]));assert.equal(br.status,200);
 const matches=(await call(env,a,'matches')).body.matches;assert.equal(matches.length,2);
 const selected=matches[0];
 assert.equal((await call(env,a,'apply',{a:selected.a,b:selected.b})).status,200);
 const req=(await call(env,b,'requests')).body.requests[0];
 assert.equal((await call(env,b,'request/action',{id:req.id,action:'accept'})).status,200);
 inv=(await call(env,a,'inventory')).body.items[0];assert.deepEqual([inv.qty,inv.reserved,inv.available],[2,1,1]);
 const other=(await call(env,a,'rules')).body.rules[0];
 assert.equal((await call(env,a,'rules/delete',{id:other.id})).status,200);
 inv=(await call(env,a,'inventory')).body.items[0];assert.deepEqual([inv.qty,inv.reserved,inv.available],[2,0,2]);
 assert.equal((await call(env,a,'inventory/update',{key,qty:0})).status,200);
 assert.equal((await call(env,a,'inventory/remove',{key})).status,200);
 assert.equal((await call(env,a,'inventory')).body.items.length,0);
 assert.equal((await call(env,b,'request/action',{id:req.id,action:'accept'})).status,409);
 assert.equal((await call(env,b,'inventory')).body.items[0].qty,0);
});

test('在庫編集：同じ在庫の確保を引き継ぎ、不足時は既存募集も取り消さない',async()=>{
 const {env,sql}=setup();const a=await login(sql,'100001','alpha');
 const first=await call(env,a,'rules',r([A],[B]));assert.equal(first.status,200);
 const failed=await call(env,a,'rules',{...r([{...A,qty:2}],[B]),editId:first.body.id});
 assert.equal(failed.status,409);
 assert.equal((await call(env,a,'rules')).body.rules[0].id,first.body.id);
 assert.equal((await call(env,a,'inventory')).body.items[0].reserved,1);
 const edited=await call(env,a,'rules',{...r([A],[C]),editId:first.body.id});assert.equal(edited.status,200);
 assert.equal((await call(env,a,'rules')).body.rules[0].id,edited.body.id);
 assert.equal((await call(env,a,'inventory')).body.items[0].reserved,1);
 sql.prepare('UPDATE rules SET expires=? WHERE id=?').run(Date.now()-1,edited.body.id);
 assert.equal((await call(env,a,'inventory')).body.items[0].available,1);
 assert.equal((await call(env,a,'rules',r([A],[B]))).status,200);
 assert.equal((await call(env,a,'account/delete',{confirm:'DELETE'})).status,200);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM inventory').get().n,0);
});

test('希望優先順位：署名を変えず、高→中→低の順、無効値の拒否',async()=>{
 const {env,sql}=setup();const a=await login(sql,'100001','alpha'),b=await login(sql,'200002','beta'),c=await login(sql,'200003','gamma');
 assert.equal((await call(env,a,'rules',r([A],[{...B,priority:4}]))).status,400);
 const ar=await call(env,a,'rules',r([A],[{...B,priority:1},{...C,priority:3}]));assert.equal(ar.status,200);
 assert.equal((await call(env,b,'rules',r([B],[A]))).status,200);
 assert.equal((await call(env,c,'rules',r([C],[A]))).status,200);
 const matches=(await call(env,a,'matches')).body.matches;
 assert.deepEqual(matches.map(m=>[m.take[0].member,m.priority]),[[C.member,3],[B.member,1]]);
 assert.deepEqual((await call(env,a,'rules')).body.rules[0].want.map(c=>c.priority),[1,3]);
 assert.equal((await call(env,a,'apply',{a:matches[0].a,b:matches[0].b})).status,200);
});

test('イベント専用ページ：募集の匿名集計、同一会場・日付だけの検索',async()=>{
 const {env,sql}=setup();let a=await login(sql,'100001','alpha'),b=await login(sql,'200002','beta'),c=await login(sql,'200003','gamma');env.ADMIN_X_IDS='100001';
 const event={group:'＝LOVE',name:'イベント',venue:'会場',dates:[dateAfter(1),dateAfter(2)]};
 await call(env,a,'admin/events',event);
 const [e1,e2]=(await call(env,a,'events')).body.events;
 const m1={kind:'event',eventId:e1.id},m2={kind:'event',eventId:e2.id};
 assert.equal((await call(env,a,'rules',r([A],[B],'any',[m1,m2]))).status,200);
 assert.equal((await call(env,b,'rules',r([B],[A],'any',[m1]))).status,200);
 assert.equal((await call(env,c,'rules',r([B],[A],'any',[m2]))).status,200);
 const summary=(await call(env,a,'events/summary')).body.events;
 assert.deepEqual(summary.map(x=>[x.userCount,x.ruleCount]),[[2,2],[2,2]]);
 assert(!JSON.stringify(summary).includes('100001'));assert(!JSON.stringify(summary).includes('alpha'));
 assert.deepEqual((await call(env,a,'matches?event='+e1.id)).body.matches.map(x=>x.nickname),['交換ユーザー']);
 assert.equal((await call(env,a,'matches?event='+e2.id)).body.matches[0].methods[0].eventId,e2.id);
 assert.equal((await call(env,a,'matches?event=invalid')).status,409);
 await call(env,a,'admin/events/status',{id:e2.id,active:false});
 assert.equal((await call(env,a,'events/summary')).body.events.length,1);
 assert.equal((await call(env,a,'matches?event='+e2.id)).status,409);
});

test('新着通知：相互マッチ・申請・承認・期限、個人情報の非公開と既読権限',async()=>{
 const {env,sql}=setup();let a=await login(sql,'100001','private_alpha'),b=await login(sql,'200002','private_beta'),c=await login(sql,'200003','private_gamma');
 const ar=await call(env,a,'rules',r([A],[B]));assert.equal(ar.status,200);
 assert.equal((await call(env,a,'notifications')).body.unread,0);
 const br=await call(env,b,'rules',r([B],[A]));assert.equal(br.status,200);
 assert.equal((await call(env,c,'notifications')).body.unread,0);
 let na=(await call(env,a,'notifications')).body,nb=(await call(env,b,'notifications')).body;
 assert.deepEqual(na.items.map(x=>x.kind),['match']);assert.deepEqual(nb.items.map(x=>x.kind),['match']);
 assert(!JSON.stringify(na).includes('private_'));assert(!JSON.stringify(na).includes('200002'));assert(!('subject_key' in na.items[0]));
 await call(env,c,'notifications/read',{through:na.items[0].id});assert.equal((await call(env,a,'notifications')).body.unread,1);
 await call(env,a,'notifications/read',{through:na.items[0].id});assert.equal((await call(env,a,'notifications')).body.unread,0);
 assert.equal((await call(env,a,'apply',{a:ar.body.id,b:br.body.id})).status,200);
 nb=(await call(env,b,'notifications')).body;assert.deepEqual(nb.items.map(x=>x.kind),['request','match']);
 const q=(await call(env,b,'requests')).body.requests[0];await call(env,b,'request/action',{id:q.id,action:'accept'});
 na=(await call(env,a,'notifications')).body;assert.deepEqual(na.items.map(x=>x.kind),['accepted','match']);assert.equal(na.unread,1);
 const cr=await call(env,c,'rules',r([C],[B]));assert.equal(cr.status,200);
 sql.prepare('UPDATE rules SET expires=? WHERE id=?').run(Date.now()+60*60000,cr.body.id);
 await worker.scheduled({cron:'*/5 * * * *'},env);await worker.scheduled({cron:'*/5 * * * *'},env);
 assert.deepEqual((await call(env,c,'notifications')).body.items.map(x=>x.kind),['expiry']);
});

test('新着プッシュ：任意設定・安全なURL・未読のみ・重複抑制・失効端末の削除',async()=>{
 const {env,sql}=setup();const a=await login(sql,'100001','alpha'),b=await login(sql,'200002','beta');
 const vapid=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 env.PUSH_VAPID_PRIVATE_JWK=JSON.stringify(await crypto.subtle.exportKey('jwk',vapid.privateKey));
 const ecdh=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const key=Buffer.from(await crypto.subtle.exportKey('raw',ecdh.publicKey)).toString('base64url'),auth=Buffer.alloc(16,1).toString('base64url');
 const sub={endpoint:'https://fcm.googleapis.com/fcm/send/token-a',keys:{p256dh:key,auth}};
 assert.equal((await call(env,a,'push/config')).body.enabled,false);
 assert.equal((await call(env,a,'push/subscribe',{...sub,endpoint:'https://127.0.0.1/a'})).status,400);
 assert.equal((await call(env,a,'push/subscribe',sub)).status,200);
 assert.equal((await call(env,b,'push/subscribe',sub)).status,409);
 assert.equal((await call(env,a,'push/config')).body.enabled,true);
 const insert=sql.prepare("INSERT INTO notifications(owner,kind,subject_key,created) VALUES(?,?,?,?)");
 insert.run('200002','request','other',Date.now());insert.run('100001','request','mine',Date.now());insert.run('100001','match','mine2',Date.now());
 let sends=[];
 await dispatchPush(env,Date.now(),async(config,row)=>{sends.push(row);return 201});
 assert.equal(sends.length,1);assert.equal(sends[0].owner,'100001');assert.equal(sends[0].endpoint,sub.endpoint);
 await dispatchPush(env,Date.now(),async()=>{assert.fail('duplicate push')});
 insert.run('100001','request','mine3',Date.now());
 sql.prepare('UPDATE push_subscriptions SET next_attempt=0').run();
 await dispatchPush(env,Date.now(),async()=>410);assert.equal(sql.prepare('SELECT COUNT(*) n FROM push_subscriptions').get().n,0);
 assert.equal((await call(env,a,'push/subscribe',sub)).status,200);
 assert.equal((await call(env,a,'logout',{})).status,200);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM push_subscriptions').get().n,0);
});

test('在庫追加マイグレーション：旧募集の確保枚数と既定優先順位を保持',()=>{
 const sql=new DatabaseSync(':memory:');for(const file of ['0001.sql','0002_events.sql','0003_usage.sql','0004_feedback.sql','0005_usage_daily.sql'])sql.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const ts=Date.now();sql.prepare('INSERT INTO users(id,x_id,handle,created) VALUES(?,?,?,?)').run('old','123','old',ts);
 const item={...A,seriesId:'template/series',itemId:'member-yori',qty:2};
 sql.prepare('INSERT INTO rules(id,owner,give_json,want_json,mode,methods_json,offer_sig,created,expires) VALUES(?,?,?,?,?,?,?,?,?)').run('r1','old',JSON.stringify([item]),JSON.stringify([B]),'any',JSON.stringify([post]),'old',ts,ts+DAY);
 sql.prepare('INSERT INTO wants(rule_id,sig) VALUES(?,?)').run('r1','sig');
 sql.exec(readFileSync(new URL('../migrations/0006_inventory_priority.sql',import.meta.url),'utf8'));
 const inv=sql.prepare('SELECT * FROM inventory').get();assert.equal(inv.card_key,cardKey(item));assert.equal(inv.qty,2);
 assert.equal(sql.prepare('SELECT qty FROM rule_stock').get().qty,2);
 assert.equal(sql.prepare('SELECT priority FROM wants').get().priority,2);
 assert.throws(()=>sql.prepare('INSERT INTO rules(id,owner,give_json,want_json,mode,methods_json,offer_sig,created,expires) VALUES(?,?,?,?,?,?,?,?,?)').run('outdated-worker','old',JSON.stringify([item]),JSON.stringify([B]),'any',JSON.stringify([post]),'old',ts,ts+DAY),/STOCK_UPDATE_REQUIRED/);
 sql.close();
});

test('Ver.1.7 カテゴリの独立照合、旧在庫キー互換、イベント集計、通知',async()=>{
 const {sql,env}=setup();const a=await login(sql,'100001','alpha'),b=await login(sql,'200002','beta');env.ADMIN_X_IDS='100001';
 assert.equal((await call(env,a,'config')).body.inventoryPage,false);
 env.INVENTORY_PAGE='yes';assert.equal((await call(env,a,'config')).body.inventoryPage,true);
 await call(env,a,'admin/events',{group:'＝LOVE',name:'カテゴリテスト',venue:'会場',dates:[dateAfter(1)]});
 const event=(await call(env,a,'events')).body.events[0], method={kind:'event',eventId:event.id};
 const card=(c,category)=>({...c,category});
 assert.equal(cardKey(A),cardKey(card(A,'photo')));
 assert.notEqual(cardKey(A),cardKey(card(A,'mini-photo')));
 assert.notEqual(cardKey(card(A,'mini-photo')),cardKey(card(A,'id-photo')));
 for(const cat of ['photo','mini-photo','id-photo']){
   for(const [token,g,w] of [[a,A,B],[b,B,A]]){
    const result=await call(env,token,'rules',r([card(g,cat)],[card(w,cat)],'any',[method]));
    assert.equal(result.status,200,JSON.stringify(result.body));
   }
   const result=await call(env,a,'matches?category='+cat+'&event='+event.id);assert.equal(result.status,200,JSON.stringify(result.body));
   assert.equal(result.body.matches.length,1);assert.equal(result.body.matches[0].give[0].category??'photo',cat);
   assert.equal((await call(env,a,'events/summary?category='+cat)).body.events[0].ruleCount,2);
   assert.equal((await call(env,a,'inventory?category='+cat)).body.items.length,1);
 }
 assert.equal((await call(env,a,'matches')).body.matches.length,3);
 assert.equal((await call(env,a,'matches?category=invalid')).status,400);
 assert.equal((await call(env,a,'rules',r([card(A,'mini-photo')],[card(B,'id-photo')]))).status,400);
 assert.equal((await call(env,a,'rules',r([card(A,'bad')],[card(B,'bad')]))).status,400);
 assert.equal((await call(env,a,'rules',r([{...card(A,'mini-photo'),seriesId:'fake'}],[card(B,'mini-photo')]))).status,400);
 const m=(await call(env,a,'matches?category=id-photo')).body.matches[0];
 assert.equal((await call(env,a,'apply',{a:m.a,b:m.b})).status,200);
 assert.equal((await call(env,b,'notifications')).body.items[0].category,'id-photo');
 const req=(await call(env,b,'requests')).body.requests[0];assert.equal(req.give[0].category,'id-photo');
 assert.equal((await call(env,b,'request/action',{id:req.id,action:'accept'})).status,200);
 assert.equal((await call(env,a,'inventory?category=id-photo')).body.items[0].qty,0);
 assert.equal((await call(env,a,'inventory?category=photo')).body.items[0].qty,1);
});

test('Ver.1.8 新カテゴリのカタログID検証・同一カード照合・旧手入力の維持',async()=>{
 const {env,sql}=setup(); const a=await login(sql,'catA','alpha'),b=await login(sql,'catB','beta');
 const data=JSON.parse(readFileSync(new URL('../public/extra-catalog.json',import.meta.url),'utf8'));
 env.ASSETS={fetch:async req=>new URL(req.url).pathname==='/extra-catalog.json'?Response.json(data):Response.json({series:[]})};
 const series=data.series.find(s=>s.template==='equal-love-mini-photo'),other=data.series.find(s=>s.template==='equal-love-id-photo');
 const toCard=(s,i)=>({group:s.group,category:s.category,series:s.name,seriesId:s.id,itemId:i.id,member:'表示名偽装',type:'その他',edition:'通常',qty:1});
 const ca=toCard(series,series.items[0]),cb=toCard(series,series.items[1]);
 assert.equal((await call(env,a,'rules',r([ca],[cb]))).status,200);
 assert.equal((await call(env,b,'rules',r([cb],[ca]))).status,200);
 let matches=(await call(env,a,'matches?category=mini-photo')).body.matches;assert.equal(matches.length,1);assert.equal(matches[0].give[0].member,series.items[0].name);
 assert.equal(matches[0].give[0].itemId,ca.itemId);
 assert.equal((await call(env,a,'rules',r([{...ca,group:'≠ME'}],[cb]))).status,400);
 assert.equal((await call(env,a,'rules',r([{...ca,itemId:'fake'}],[cb]))).status,400);
 assert.equal((await call(env,a,'rules',r([{...ca,category:'id-photo'}],[{...cb,category:'id-photo'}]))).status,400);
 const idA=toCard(other,other.items[0]),idB=toCard(other,other.items[1]);
 assert.equal((await call(env,a,'rules',r([idA],[idB]))).status,200);
 assert.equal((await call(env,b,'rules',r([idB],[idA]))).status,200);
 assert.equal((await call(env,a,'matches?category=id-photo')).body.matches.length,1);
 const manual={...A,category:'mini-photo'};
 assert.equal((await call(env,a,'rules',r([manual],[{...B,category:'mini-photo'}]))).status,200);
 assert.notEqual(cardKey(manual),cardKey(ca));
});

test('Ver.1.9 イベントは自分の求だけ一致・相互一致は通常検索のまま・相談承認は在庫非減算',async()=>{
 const {env,sql}=setup();const a=await login(sql,'100001','alpha'),b=await login(sql,'200002','beta'),c=await login(sql,'300003','gamma'),d=await login(sql,'400004','delta');env.ADMIN_X_IDS='100001';
 await call(env,a,'admin/events',{group:'＝LOVE',name:'会場テスト',venue:'会場',dates:[dateAfter(1),dateAfter(2)]});
 const [e1,e2]=(await call(env,a,'events')).body.events;
 const m1={kind:'event',eventId:e1.id},m2={kind:'event',eventId:e2.id};
 const ar=(await call(env,a,'rules',r([A],[{...B,priority:3}],'any',[m1,post]))).body.id;
 const br=(await call(env,b,'rules',r([B],[C],'any',[m1,post]))).body.id;
 const cr=(await call(env,c,'rules',r([B],[A],'any',[m1,post]))).body.id;
 const dr=(await call(env,d,'rules',r([B],[C],'any',[m2,post]))).body.id;
 assert(ar&&br&&cr&&dr);
 const normal=(await call(env,a,'matches')).body.matches;
 assert.deepEqual(normal.map(m=>m.b),[cr]);
 const ev=(await call(env,a,'matches?event='+e1.id+'&category=photo')).body.matches;
 assert.equal(ev.length,2);const one=ev.find(m=>m.b===br),both=ev.find(m=>m.b===cr);assert(one&&both);
 assert.equal(one.mutual,false);assert.equal(both.mutual,true);assert.equal(one.priority,3);assert.equal(one.theirWant[0].member,C.member);assert.deepEqual(one.methods.map(m=>m.eventId),[e1.id]);
 assert.equal((await call(env,a,'apply',{a:ar,b:br})).status,409);
 assert.equal((await call(env,a,'apply',{a:ar,b:br,eventId:e2.id})).status,409);
 assert.equal((await call(env,a,'report',{rule:br,ownRule:ar,eventId:e1.id,reason:'その他'})).status,200);
 assert.equal((await call(env,a,'apply',{a:ar,b:br,eventId:e1.id})).status,200);
 const q=(await call(env,b,'requests')).body.requests[0];assert.equal(q.kind,'event_consultation');assert.equal(q.profile,null);
 assert.equal((await call(env,c,'request/action',{id:q.id,action:'accept'})).status,409);
 assert.equal((await call(env,b,'request/action',{id:q.id,action:'accept'})).status,200);
 assert.equal((await call(env,a,'requests')).body.requests[0].profile,'https://x.com/beta');
 assert.equal(sql.prepare('SELECT active FROM rules WHERE id=?').get(ar).active,1);
 assert.equal(sql.prepare('SELECT active FROM rules WHERE id=?').get(br).active,1);
 assert.equal((await call(env,a,'inventory')).body.items[0].qty,1);
 assert.equal((await call(env,b,'inventory')).body.items[0].qty,1);
 assert.equal((await call(env,a,'apply',{a:ar,b:cr,eventId:e1.id})).status,200);
 const mutual=(await call(env,c,'requests')).body.requests[0];assert.equal(mutual.kind,'mutual');
 assert.equal((await call(env,c,'request/action',{id:mutual.id,action:'accept'})).status,200);
 assert.equal(sql.prepare('SELECT active FROM rules WHERE id=?').get(ar).active,0);
 assert.equal((await call(env,a,'inventory')).body.items[0].qty,0);
 assert.equal(sql.prepare('SELECT active FROM rules WHERE id=?').get(br).active,1);
});

test('Ver.2.0 枚数指定の相互一致、片側・一部一致、通知、別募集・推しメン、相談で在庫非減算',async()=>{
 const {env,sql}=setup();
 const a=await login(sql,'pref-a','pref_alpha'),b=await login(sql,'pref-b','pref_beta'),z=await login(sql,'pref-z','pref_zeta'),q=await login(sql,'pref-q','pref_theta');
 const D=c('丁'),E=c('山田杏佳'),F=c('戊'),favorite={group:'≒JOY',member:'山田杏佳'};
 assert.equal((await call(env,b,'profile',{nickname:'推しメンあり',consent:true,favorites:[favorite]})).status,200);
 assert.deepEqual((await call(env,b,'me')).body.user.favorites,[favorite]);
 assert.equal((await call(env,b,'profile',{nickname:'推しメンあり',consent:true,favorites:[{group:'≒JOY',member:'https://example.com'}]})).status,400);
 assert.equal((await call(env,a,'rules',{...r([A],[B,C,D],'choose'),wantCount:4})).status,400);
 assert.equal((await call(env,a,'rules',{...r([A],[B,{...C,qty:2},D],'choose'),wantCount:2})).status,400);
 const ar=(await call(env,a,'rules',{...r([A],[B,C,D],'choose'),wantCount:2})).body.id;
 assert(ar);
 assert.equal((await call(env,a,'rules')).body.rules[0].wantCount,2);
 assert.equal((await call(env,a,'rules',r([E],[F]))).status,200);
 const br=(await call(env,b,'rules',r([B,C],[A]))).body.id;assert(br);
 assert.equal((await call(env,b,'rules',r([F],[E]))).status,200);
 const zr=(await call(env,z,'rules',r([B],[A]))).body.id;assert(zr);
 const qr=(await call(env,q,'rules',r([B,D],[E]))).body.id;assert(qr);
 const result=await call(env,a,'matches?category=photo&scope=all&split=1');
 assert.equal(result.status,200,JSON.stringify(result.body));
 const list=result.body.matches,mutual=list.find(m=>m.b===br),partial=list.find(m=>m.b===zr),one=list.find(m=>m.b===qr);
 assert(mutual?.mutual);assert.equal(partial?.mutual,false);assert.equal(one?.mutual,false);
 assert(list.indexOf(mutual)<list.indexOf(partial));assert.deepEqual(mutual.favorites,[favorite]);
 assert(mutual.alternatives.some(x=>x.card.member===E.member&&x.ownedOffer));
 assert(mutual.favoriteOffers.some(x=>x.member===E.member));
 assert(!JSON.stringify(list).includes('pref_beta'));assert(!JSON.stringify(list).includes('pref-b'));
 assert.equal((await call(env,a,'matches?scope=mutual')).body.matches.filter(m=>m.a===ar).length,1);
 assert.equal((await call(env,a,'matches?scope=oneway')).body.matches.filter(m=>m.a===ar).length,2);
 assert(sql.prepare("SELECT 1 FROM notifications WHERE owner='pref-a' AND kind='match' AND subject_key=?").get(br));
 assert.equal((await call(env,a,'apply',{a:ar,b:zr})).status,409);
 assert.equal((await call(env,a,'apply',{a:ar,b:zr,consultation:true})).status,200);
 const req=(await call(env,z,'requests')).body.requests[0];assert.equal(req.kind,'event_consultation');
 assert.equal((await call(env,z,'request/action',{id:req.id,action:'accept'})).status,200);
 assert.equal(sql.prepare('SELECT active FROM rules WHERE id=?').get(ar).active,1);
 assert.equal(sql.prepare('SELECT active FROM rules WHERE id=?').get(zr).active,1);
 assert.equal((await call(env,a,'inventory')).body.items.find(x=>x.card.member===A.member).qty,1);
 assert.equal((await call(env,a,'apply',{a:ar,b:br})).status,200);
 const req2=(await call(env,b,'requests')).body.requests[0];assert.equal(req2.kind,'mutual');
 assert.equal((await call(env,b,'request/action',{id:req2.id,action:'accept'})).status,200);
 assert.equal((await call(env,a,'inventory')).body.items.find(x=>x.card.member===A.member).qty,0);
 assert.equal((await call(env,b,'inventory')).body.items.find(x=>x.card.member===B.member).qty,0);
});
test('Ver.2.0 choose募集の後発登録も相互通知、全候補の組み合わせを展開しない',async()=>{
 const {env,sql}=setup();const a=await login(sql,'choose-a','choice_a'),b=await login(sql,'choose-b','choice_b');
 const want=Array.from({length:20},(_,i)=>c('候補'+i));
 assert.equal((await call(env,b,'rules',r(want.slice(0,10),[A]))).status,200);
 const res=await call(env,a,'rules',{...r([A],want,'choose'),wantCount:10});assert.equal(res.status,200);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM wants WHERE rule_id=?').get(res.body.id).n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM want_items WHERE rule_id=?').get(res.body.id).n,20);
 assert.equal((await call(env,a,'matches')).body.matches.length,1);
 assert(sql.prepare("SELECT 1 FROM notifications WHERE owner='choose-b' AND kind='match' AND subject_key=?").get(res.body.id));
});
test('Ver.2.0 既存の生写真・ミニフォト・ID PHOTO募集を移行し旧Workerの未索引登録を拒否',()=>{
 const sql=new DatabaseSync(':memory:');
 for(const f of ['0001.sql','0002_events.sql','0003_usage.sql','0004_feedback.sql','0005_usage_daily.sql','0006_inventory_priority.sql','0007_notifications.sql','0008_event_consultations.sql'])sql.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 const t=Date.now();sql.prepare('INSERT INTO users(id,x_id,handle,nickname,consent,created) VALUES(?,?,?,?,1,?)').run('legacy','legacy','legacy','旧ユーザー',t);
 const insert=sql.prepare('INSERT INTO rules(id,owner,give_json,want_json,mode,methods_json,offer_sig,created,expires,stock_version) VALUES(?,?,?,?,?,?,?,?,?,1)');
 const wants=[B,{...B,category:'mini-photo',seriesId:'series',itemId:'item'},{...C,category:'id-photo'}];
 for(let i=0;i<wants.length;i++)insert.run('legacy'+i,'legacy',JSON.stringify([A]),JSON.stringify([wants[i]]),'any',JSON.stringify([post]),'old'+i,t,t+DAY);
 sql.exec(readFileSync(new URL('../migrations/0009_matching_preferences.sql',import.meta.url),'utf8'));
 for(let i=0;i<wants.length;i++)assert.equal(sql.prepare('SELECT card_key FROM want_items WHERE rule_id=?').get('legacy'+i).card_key,cardKey(wants[i]));
 assert.equal(sql.prepare("SELECT favorites_json FROM users WHERE id='legacy'").get().favorites_json,'[]');
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM rules WHERE mode='any'").get().n,3);
 assert.throws(()=>insert.run('old-worker','legacy',JSON.stringify([A]),JSON.stringify([B]),'any',JSON.stringify([post]),'old',t,t+DAY),/STOCK_UPDATE_REQUIRED/);
});
