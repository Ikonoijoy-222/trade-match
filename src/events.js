import {GROUPS,text} from './match.js';
export const EVENT_GROUPS=[...GROUPS,'合同・その他'];
export const jstToday=(t=Date.now())=>new Date(t+9*3600000).toISOString().slice(0,10);
export const dateValid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export const adminAllowed=(user,env)=>!!user&&!user.banned&&/^\d{1,30}$/.test(user.x_id)&&String(env.ADMIN_X_IDS||'').split(',').map(x=>x.trim()).includes(user.x_id);
export function eventInput(d,t=Date.now()){
 if(!d||!EVENT_GROUPS.includes(d.group))throw Error('グループを選択してください。');
 const name=text(d.name,100),venue=text(d.venue,100),dates=d.dates;
 if(!Array.isArray(dates)||dates.length<1||dates.length>31||new Set(dates).size!==dates.length||dates.some(x=>!dateValid(x)||x<jstToday(t)))throw Error('本日以降の日付を1〜31日分指定してください。');
 return {group:d.group,name,venue,dates:[...dates].sort()};
}
export const eventView=r=>({id:r.id,group:r.group_name,name:r.name,venue:r.venue,date:r.event_date,active:!!r.active,inUse:!!r.in_use});
export const eventMethod=e=>({kind:'event',eventId:e.id,group:e.group,name:e.name,venue:e.venue,date:e.date});
export const usableMethods=(methods,eventMap,t=Date.now())=>methods.filter(m=>m.kind==='post'||(m.kind==='event'&&m.date>=jstToday(t)&&(!m.eventId||eventMap.has(m.eventId))));
