// Public, read-only thumbnail URLs. Only known My Ideals image templates are allowed.
export const PHOTO_ORIGIN='https://my-ideals-ikonoijoy-prod.chocomonaka.dev';
const templates=new Set(['equal-love','not-equal-me','nearly-equal-joy','equal-love-mini-photo','not-equal-me-mini-photo','nearly-equal-joy-mini-photo','equal-love-id-photo']);
const segment=x=>typeof x==='string'&&/^[A-Za-z0-9_-]+$/.test(x);
const hash=x=>typeof x==='string'&&/^[0-9a-f]{16}$/.test(x);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export function photoSource(template){
 if(!template||!templates.has(template.id)||template.imageResourceType!=='baseUrl')return null;
 const root=PHOTO_ORIGIN+'/images/'+template.id;
 if(template.imageBaseUrl?.root!==root||template.imageBaseUrl?.format!=='webp'||!Number.isSafeInteger(template.revision)||template.revision<0)return null;
 const hashes=Object.create(null);
 for(const c of Array.isArray(template.collections)?template.collections:[]){
  if(!segment(c.id)||!Array.isArray(c.items))continue;
  const items=Object.create(null);
  for(const i of c.items){
   if(!segment(i.id))continue;
   // Only the template-provided hashes are accepted, never user-supplied URLs.
   if(i.imageHash==null||i.imageHash==='')items[i.id]=null;
   else if(hash(i.imageHash))items[i.id]=i.imageHash;
  }
  hashes[c.id]=items;
 }
 return {template:template.id,root,format:'webp',revision:template.revision,hashes};
}
export function photoIndex(catalog,metadata){
 const sources=new Map(),index=new Map();
 for(const s of Array.isArray(metadata?.sources)?metadata.sources:[]){
  if(!s||!templates.has(s.template)||s.root!==PHOTO_ORIGIN+'/images/'+s.template||s.format!=='webp'||!Number.isSafeInteger(s.revision)||s.revision<0||!object(s.hashes))continue;
  sources.set(s.template,s);
 }
 for(const series of Array.isArray(catalog)?catalog:[]){
  const s=sources.get(series.template);
  if(!s||!segment(series.collectionId)||series.id!==series.template+'/'+series.collectionId||!Array.isArray(series.items))continue;
  const items=new Map();
  const hashes=Object.hasOwn(s.hashes,series.collectionId)?s.hashes[series.collectionId]:null;
  for(const i of series.items){
   if(!segment(i.id)||!object(hashes)||!Object.hasOwn(hashes,i.id))continue;
   const h=hashes[i.id];
   // My Ideals current URL format: itemId.imageHash.webp, or itemId.webp when no hash.
   if(h!==null&&!hash(h))continue;
   items.set(i.id,s.root+'/'+series.collectionId+'/'+i.id+(h===null?'':'.'+h)+'.webp');
  }
  index.set(series.id,items);
 }
 return index;
}
export function photoUrl(index,seriesId,itemId){
 return index.get(seriesId)?.get(itemId)||'';
}
