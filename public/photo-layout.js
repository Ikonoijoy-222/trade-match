// Fixed contact-sheet layouts; pagination happens after filtering, not before.
export function photoLayout(category){
 return category==='mini-photo'?{columns:12,pageSize:84}:{columns:9,pageSize:36};
}
export function photoPage(items,category,{query='',variant='all',page=0,revealId=''}={}){
 const {columns,pageSize}=photoLayout(category);
 const q=String(query).normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
 const filtered=items.filter(i=>(!q||i.search.includes(q))&&(category!=='mini-photo'||variant==='all'||i.variant===variant));
 const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
 let current=Math.min(pages-1,Math.max(0,Number.isInteger(page)?page:0));
 if(revealId){const index=filtered.findIndex(i=>i.id===revealId);if(index!==-1)current=Math.floor(index/pageSize);}
 const start=current*pageSize,end=Math.min(start+pageSize,filtered.length);
 return {columns,pageSize,page:current,pages,total:filtered.length,start,end,visible:filtered.slice(start,end)};
}
