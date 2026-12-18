// Convert user-supplied My Ideals templates to one category-aware catalog (no network).
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.argv[2];if(!dir)throw Error('Usage: node tools/convert-extra-catalog.mjs <template-directory>');
const specs=[['equal-love-mini-photo','＝LOVE','mini-photo'],['not-equal-me-mini-photo','≠ME','mini-photo'],['nearly-equal-joy-mini-photo','≒JOY','mini-photo'],['equal-love-id-photo','＝LOVE','id-photo']];
const origin='https://my-ideals-ikonoijoy-prod.chocomonaka.dev',seg=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]+$/.test(x);
const read=id=>JSON.parse(readFileSync(join(dir,id+'.json'),'utf8'));
const series=[],sources=[];
for(const [id,group,category] of specs){
 const d=read(id);if(d.magic!=='my-ideals-template'||d.id!==id||d.imageResourceType!=='baseUrl'||d.imageBaseUrl?.root!==origin+'/images/'+id||d.imageBaseUrl?.format!=='webp'||!Number.isSafeInteger(d.revision))throw Error('Invalid template: '+id);
 const normalId=['not-equal-me-mini-photo','nearly-equal-joy-mini-photo'].includes(id)?id+'-normal':null;
 const normal=normalId?read(normalId):null;
 if(normal&&(normal.id!==normalId||normal.magic!=='my-ideals-template'||normal.imageBaseUrl?.root!==d.imageBaseUrl.root))throw Error('Invalid normal template');
 const byCollection=new Map((normal?.collections||[]).map(c=>[c.id,c]));
 const hashes=Object.create(null),collectionIds=new Set();
 for(const c of d.collections){
  if(!seg(c.id)||collectionIds.has(c.id)||typeof c.name!=='string')throw Error('Invalid collection');
  collectionIds.add(c.id);
  const known=new Map(c.items.map(i=>[i.id,i]));if(known.size!==c.items.length)throw Error('Duplicate item');
  const normalItems=byCollection.get(c.id)?.items||[];
  for(const n of normalItems){const full=known.get(n.id);if(!full||full.name!==n.name||full.member!==n.member||full.imageHash!==n.imageHash)throw Error('Normal/full mismatch: '+id+'/'+c.id+'/'+n.id);}
  const normalSet=new Set(normalItems.map(i=>i.id));
  const items=c.items.map(i=>{
   if(!seg(i.id)||typeof i.name!=='string'||typeof i.member!=='string')throw Error('Invalid item');
   const rare=category==='mini-photo'&&(normal? !normalSet.has(i.id):/rare/i.test(i.id)||i.name.includes('レア'));
   return {id:i.id,name:i.name,member:i.member,variant:rare?'rare':'normal'};
  });
  // Do not guess image URLs for items without a supplied hash.
  hashes[c.id]=Object.fromEntries(c.items.filter(i=>typeof i.imageHash==='string'&&/^[a-f0-9]{16}$/.test(i.imageHash)).map(i=>[i.id,i.imageHash]));
  series.push({id:id+'/'+c.id,template:id,collectionId:c.id,group,category,name:c.name,items,searchTerms:[c.id],...(normalId?{normalTemplate:normalId,normalItemIds:[...normalSet]}:{})});
 }
 for(const c of byCollection.keys())if(!collectionIds.has(c))throw Error('Normal-only collection: '+c);
 sources.push({template:id,root:d.imageBaseUrl.root,format:'webp',revision:d.revision,hashes,author:d.author,link:d.link});
}
writeFileSync(new URL('../public/extra-catalog.json',import.meta.url),JSON.stringify({version:1,series,sources})+'\n');
console.log('collections:',series.length,'items:',series.reduce((n,s)=>n+s.items.length,0));
