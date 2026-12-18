import {readFileSync,writeFileSync} from 'node:fs';
import {photoSource} from '../public/photos.js';
const groups={'equal-love':'＝LOVE','not-equal-me':'≠ME','nearly-equal-joy':'≒JOY'};
const series=[], sources=[], photos=[], seen=new Set();
for(const path of process.argv.slice(2)){
 const t=JSON.parse(readFileSync(path,'utf8'));if(t.magic!=='my-ideals-template'||!groups[t.id]||!Array.isArray(t.collections)||seen.has(t.id))throw Error('未対応または重複テンプレート: '+path);seen.add(t.id);
 sources.push({template:t.id,author:t.author,link:t.link,revision:t.revision});
 const image=photoSource(t);if(image)photos.push(image);else console.warn(t.id+': 対応する画像URLがないため画像なしで表示します。');
 const collections=new Set();for(const c of t.collections){if(collections.has(c.id))throw Error('衣装ID重複');collections.add(c.id);const ids=new Set();const items=c.items.map(i=>{if(ids.has(i.id))throw Error('アイテムID重複');ids.add(i.id);return {id:i.id,name:i.name,memberIds:Array.isArray(i.member)?i.member:[i.member]}});series.push({id:t.id+'/'+c.id,template:t.id,collectionId:c.id,group:groups[t.id],name:c.name,searchTerms:c.searchTerms||[],items});}
}
if(!sources.length)throw Error('node tools/convert-my-ideals.mjs equal-love.json [その他.json]');writeFileSync(new URL('../public/catalog.json',import.meta.url),JSON.stringify({version:2,sources,series}));writeFileSync(new URL('../public/photo-sources.json',import.meta.url),JSON.stringify({version:2,sources:photos})+'\n');console.log(series.length+' collections, '+series.reduce((n,s)=>n+s.items.length,0)+' items');
