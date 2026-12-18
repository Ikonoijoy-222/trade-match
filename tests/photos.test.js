import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PHOTO_ORIGIN,photoSource,photoIndex,photoUrl} from '../public/photos.js';
const catalog=JSON.parse(readFileSync(new URL('../public/catalog.json',import.meta.url),'utf8'));
const metadata=JSON.parse(readFileSync(new URL('../public/photo-sources.json',import.meta.url),'utf8'));
test('全3グループの既存写真IDを現行My Ideals画像URLへ一意に解決',()=>{
 const index=photoIndex(catalog.series,metadata);
 assert.equal(metadata.version,2);
 assert.equal(metadata.sources.length,3);
 assert.equal(index.size,catalog.series.length);
 let count=0,hashed=0,unhashed=0,seen=new Set();
 for(const s of catalog.series)for(const i of s.items){
  const src=photoUrl(index,s.id,i.id);
  const h=metadata.sources.find(x=>x.template===s.template).hashes[s.collectionId][i.id];
  assert.ok(src.startsWith(PHOTO_ORIGIN+'/images/'+s.template+'/'+s.collectionId+'/'));
  if(h===null){assert.ok(src.endsWith('/'+i.id+'.webp'));unhashed++;}
  else{assert.match(h,/^[0-9a-f]{16}$/);assert.ok(src.endsWith('/'+i.id+'.'+h+'.webp'));hashed++;}
  assert.ok(!src.includes('?rev='));
  assert.ok(!seen.has(src));seen.add(src);count++;
 }
 assert.equal(count,17676);assert.equal(hashed,17547);assert.equal(unhashed,129);
 // Verified by opening the real My Ideals page and the image URL in a browser.
 assert.equal(photoUrl(index,'equal-love/2026-december-2','otani-emiri-hiki'),PHOTO_ORIGIN+'/images/equal-love/2026-december-2/otani-emiri-hiki.eecd7d3025bf3c63.webp');
 assert.equal(photoUrl(index,'equal-love/2026-december-2','otani-emiri-chuu'),PHOTO_ORIGIN+'/images/equal-love/2026-december-2/otani-emiri-chuu.dff58bcf5e89b3b1.webp');
 assert.equal(photoUrl(index,'equal-love/2026-december-2','nonexistent'),'');
 assert.equal(photoUrl(index,undefined,undefined),'');
});
test('任意URL、パストラバーサル、未知ID・欠損データは画像なし',()=>{
 const template={id:'equal-love',imageResourceType:'baseUrl',imageBaseUrl:{root:PHOTO_ORIGIN+'/images/equal-love',format:'webp'},revision:34,collections:[{id:'a',items:[{id:'safe',imageHash:'eecd7d3025bf3c63'},{id:'nohash'},{id:'bad',imageHash:'../escape'},{id:'../escape'},{id:'a?user=x'},{id:'https://evil.example'}]}]};
 const source=photoSource(template);assert.equal(source.template,'equal-love');
 assert.equal(photoSource({...template,imageBaseUrl:{...template.imageBaseUrl,root:'https://example.com'}}),null);
 assert.equal(photoSource({...template,revision:'34'}),null);
 assert.equal(photoSource({...template,id:'unknown'}),null);
 const s={id:'equal-love/a',template:'equal-love',collectionId:'a',items:[{id:'safe'},{id:'nohash'},{id:'bad'},{id:'unknown'},{id:'../escape'},{id:'a?user=x'},{id:'https://evil.example'}]};
 const catalog=[s,{...s,id:'equal-love/..',collectionId:'..'},{...s,id:'other/a'}];
 const idx=photoIndex(catalog,{sources:[source]});
 assert.equal(idx.size,1);
 assert.equal(idx.get(s.id).size,2);
 assert.equal(photoUrl(idx,s.id,'safe'),PHOTO_ORIGIN+'/images/equal-love/a/safe.eecd7d3025bf3c63.webp');
 assert.equal(photoUrl(idx,s.id,'nohash'),PHOTO_ORIGIN+'/images/equal-love/a/nohash.webp');
 assert.equal(photoUrl(idx,s.id,'../escape'),'');
 assert.equal(photoUrl(idx,s.id,'bad'),'');
 assert.equal(photoUrl(idx,s.id,'unknown'),'');
 assert.equal(photoIndex(catalog,{sources:[{...source,root:'https://evil.example'}]}).size,0);
 assert.equal(photoIndex(catalog,null).size,0);
});
