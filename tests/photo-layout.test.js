import {test} from 'node:test';
import assert from 'node:assert/strict';
import {photoLayout,photoPage} from '../public/photo-layout.js';
const items=Array.from({length:90},(_,n)=>({id:String(n),search:'カード '+n,variant:n%5===0?'rare':'normal'}));
test('Ver.2.1 生写真とIDフォトは9列・最大36枚、ミニフォトは12列・最大84枚',()=>{
 assert.deepEqual(photoLayout('photo'),{columns:9,pageSize:36});
 assert.deepEqual(photoLayout('id-photo'),{columns:9,pageSize:36});
 assert.deepEqual(photoLayout('mini-photo'),{columns:12,pageSize:84});
 for(const category of ['photo','id-photo','mini-photo']){
  const first=photoPage(items,category);
  const pages=Array.from({length:first.pages},(_,page)=>photoPage(items,category,{page}));
  assert.equal(first.visible.length,first.pageSize);
  assert.deepEqual(pages.flatMap(p=>p.visible),items);
  assert.equal(photoPage(items,category,{page:100}).page,first.pages-1);
  assert.equal(photoPage(items,category,{page:-1}).page,0);
 }
});
test('Ver.2.1 フィルタ後のページ計算、選択した写真へ移動、絞り込み0件',()=>{
 const result=photoPage(items,'mini-photo',{variant:'rare',page:1});
 assert.equal(result.page,0);assert.equal(result.pages,1);assert.equal(result.total,18);
 assert(result.visible.every(i=>i.variant==='rare'));
 const search=photoPage(items,'photo',{query:'カード ７４',page:1});
 assert.equal(search.total,1);assert.equal(search.visible[0].id,'74');
 assert.equal(photoPage(items,'mini-photo',{revealId:'84'}).page,1);
 assert.equal(photoPage(items,'photo',{revealId:'74'}).page,2);
 const empty=photoPage(items,'mini-photo',{query:'なし',page:2});
 assert.equal(empty.total,0);assert.equal(empty.page,0);assert.equal(empty.start,0);assert.equal(empty.end,0);
});

test('Ver.2.1 75枚の商品を1ページに表示する',()=>{const p=photoPage(items.slice(0,75),'mini-photo');assert.equal(p.pages,1);assert.equal(p.visible.length,75);assert.equal(p.columns,12);});
