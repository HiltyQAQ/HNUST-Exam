'use strict';
require('./common.cjs')(async({p,click,back,assert,layout,shot})=>{
 const sel=s=>p.locator(s).first();
 await click('seq');await click('grid');await click('range:1');await click('jump:105');
 assert.match(await sel('.counter').textContent(),/^106 /);
 await click('grid');assert.equal(await sel('.grid .now').textContent(),'106');await click('range:-1');await click('jump:0');
 await click('note:new');await p.fill('#noteText','测试异步笔记');
 // 模拟原子提交失败，既不关闭编辑器，也不错误提示成功。
 await p.evaluate(()=>{
  const save=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(...args){
   IDBObjectStore.prototype.put=save;
   this.transaction.abort();
   throw new DOMException('测试','QuotaExceededError');
  };
 });
 await click('note:save');await p.waitForFunction(()=>document.querySelector('.noteError').textContent.includes('空间不足'));
 assert.equal(await sel('#noteText').inputValue(),'测试异步笔记');
 await click('note:save');await p.waitForSelector('#noteText',{state:'detached'});
 await p.evaluate(()=>{
  const a=k=>document.querySelector('[data-a="'+k+'"]').click();
  a('choose:A');a('next');a('choose:B');
 });
 await p.waitForTimeout(180);
 assert.equal(await p.locator('.noteItem').count(),0,'late note rendered on another question');
 await click('prev');await p.waitForSelector('.noteCopy');
 await click('again');await click('choose:C');
 await p.evaluate(()=>document.querySelector('[data-a="again"]').click());
 await p.waitForTimeout(120);assert.equal(await p.locator('.noteItem').count(),0);
 await click('settings');await click('theme:2');await click('size:3');await click('focusPref:1');await back();
 await click('choose:A');await p.waitForSelector('.noteCopy');
 await click('note:new');
 await p.fill('#noteText','在不同屏幕下继续写，换行和缩进要保留。\n    printf("%d", x);');
 for(const [width,height] of [[320,568],[360,320],[412,410],[844,390],[640,245],[1024,768]]){
  await p.setViewportSize({width,height});await layout(width+'x'+height);
  await p.waitForTimeout(100);
  const b=await sel('[data-a="note:save"]').boundingBox();
  assert(b.y>=0&&b.y+b.height<=height+1,'button outside '+width+'x'+height);
  if(width===844)await shot('noteWide');
 }
 await p.setViewportSize({width:390,height:844});
 await back();await click('note:discard');await back();
 await click('exam');await click('number:0');await click('begin');await click('choose:B');await click('hand');
 const record=()=>p.evaluate(()=>({...localStorage}));
 const saved=await record();
 await p.evaluate(()=>{
  const original=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){
   if(k.endsWith('.results')){Storage.prototype.setItem=original;throw new DOMException('测试','QuotaExceededError')}
   return original.call(this,k,v);
  }
 });
 await click('send');
 const after=await record();
 assert.equal(saved['hnust.mobile.1.examc'],after['hnust.mobile.1.examc']);
 assert.equal(saved['hnust.mobile.1.results'],after['hnust.mobile.1.results']);
 assert.equal(await p.locator('.report').count(),0);
 await click('hand');await click('send');await p.waitForSelector('.report');
 await back();await click('exam');await click('begin');await click('note:new');await p.fill('#noteText','自动交卷时正在编辑');
 await p.evaluate(()=>{const t=Date.now();Date.now=()=>t+7200000});
 await p.waitForSelector('.report');await click('note:save');await p.waitForSelector('#noteText',{state:'detached'});
 await click('review:0');await p.waitForSelector('.noteCopy');assert.equal(await sel('.noteCopy').textContent(),'自动交卷时正在编辑');
 console.log('PASS write failures, same-turn switching, ranges, settings, dark mode, small screens and exam retry');
});
