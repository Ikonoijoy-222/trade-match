// Convert a catalog item into a canonical exchange card. No image access.
export function catalogCard(s,i,edition='通常',qty=1){return {group:s.group,series:s.name,seriesId:s.id,itemId:i.id,member:i.name,type:'その他',edition,qty,...(s.category&&s.category!=='photo'?{category:s.category}:{})};}
export async function decodeTradeRecord(value,catalog){
 const raw=String(value).replace(/\s/g,'');if(!raw||raw.length>200000||! /^[A-Za-z0-9+/]+={0,2}$/.test(raw))throw Error('Base64データの形式またはサイズを確認してください。');
 let bytes;try{bytes=Uint8Array.from(atob(raw),c=>c.charCodeAt(0));}catch{throw Error('Base64を復元できません。');}
 let parts=[],len=0;try{const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();while(true){const {value,done}=await reader.read();if(done)break;len+=value.length;if(len>1000000){await reader.cancel();throw Error('サイズ超過');}parts.push(value);}}catch{throw Error('GZIPデータを復元できないか、サイズ上限を超えています。');}
 let record;try{record=JSON.parse(await new Blob(parts).text());}catch{throw Error('JSON形式を確認してください。');}
 const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 if(!object(record)||record.magic!=='trade-record-v1'||typeof record.template!=='string'||!object(record.data))throw Error('trade-record-v1 形式ではありません。');
 const cols=new Map(catalog.filter(s=>s.template===record.template||s.normalTemplate===record.template).map(s=>[s.collectionId,s]));if(!cols.size)throw Error('未対応のテンプレートです。');
 let rows=[],unknown=[];for(const [cid,items] of Object.entries(record.data)){if(!object(items))throw Error('衣装データの形式が不正です。');const s=cols.get(cid),idx=new Map((s?.items||[]).filter(i=>s.normalTemplate!==record.template||s.normalItemIds?.includes(i.id)).map(i=>[i.id,i]));for(const [iid,q] of Object.entries(items)){if(!Array.isArray(q)||q.length!==2||!q.every(v=>Number.isInteger(v)&&v>=0&&v<=99))throw Error('枚数は0〜99の整数で指定してください。');if(!q[0]&&!q[1])continue;const i=idx.get(iid);if(!i){unknown.push(cid+'/'+iid);continue;}for(const [n,side] of [[0,'give'],[1,'want']])if(q[n])rows.push({side,card:catalogCard(s,i,'通常',q[n])});if(rows.length>20000)throw Error('アイテム数が多すぎます。');}}
 return {rows,unknown};
}
