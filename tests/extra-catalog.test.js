import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {catalogCard,decodeTradeRecord} from '../public/my-ideals.js';
import {photoIndex,photoUrl} from '../public/photos.js';
import {cardKey} from '../public/match.js';
const data=JSON.parse(readFileSync(new URL('../public/extra-catalog.json',import.meta.url),'utf8'));
test('新カテゴリ：54コレクション2699種類、ノーマル重複排除、見本URL',()=>{
 assert.equal(data.series.length,54);assert.equal(data.series.reduce((n,s)=>n+s.items.length,0),2699);
 assert.equal(new Set(data.series.map(s=>s.id)).size,54);
 for(const category of ['mini-photo','id-photo'])assert(data.series.some(s=>s.category===category));
 const index=photoIndex(data.series,data);
 for(const s of data.series)for(const i of s.items){
  const source=data.sources.find(x=>x.template===s.template),hash=source.hashes[s.collectionId][i.id];
  if(hash)assert.equal(photoUrl(index,s.id,i.id),source.root+'/'+s.collectionId+'/'+i.id+'.'+hash+'.webp');
  else assert.equal(photoUrl(index,s.id,i.id),'');
 }
});
test('My Ideals：ノーマル専用と通常テンプレートが同一ID、レア混入拒否、ID PHOTO取り込み',async()=>{
 const record=(template,cid,items)=>gzipSync(JSON.stringify({magic:'trade-record-v1',template,data:{[cid]:items}})).toString('base64');
 for(const s of data.series.filter(s=>s.normalTemplate)){
  const normal=s.items.find(i=>i.variant==='normal'),rare=s.items.find(i=>i.variant==='rare');
  const a=await decodeTradeRecord(record(s.template,s.collectionId,{[normal.id]:[2,0]}),data.series);
  const b=await decodeTradeRecord(record(s.normalTemplate,s.collectionId,{[normal.id]:[2,0],...(rare?{[rare.id]:[1,0]}:{})}),data.series);
  assert.equal(a.rows.length,1);assert.equal(b.rows.length,1);assert.equal(cardKey(a.rows[0].card),cardKey(b.rows[0].card));assert.equal(b.unknown.length,rare?1:0);
 }
 const s=data.series.find(s=>s.category==='id-photo'),i=s.items[0];
 assert.equal((await decodeTradeRecord(record(s.template,s.collectionId,{[i.id]:[1,0]}),data.series)).rows[0].card.category,'id-photo');
 assert.equal(catalogCard(s,i).seriesId,s.id);
});
