'use strict';
require('./common.cjs')(async({p,click,layout,back,shot,assert})=>{
 const read=k=>p.evaluate(k=>JSON.parse(localStorage.getItem('hnust.mobile.1.'+k)),k);
 const txt=sel=>p.locator(sel).first().textContent();
 const wait=sel=>p.locator(sel).first().waitFor();
 const offset=async d=>p.evaluate(d=>{
  Date.now=()=>new Date(2026,11,29+d,12).getTime();
  document.dispatchEvent(new Event('visibilitychange'));
 },d);
 await offset(0);
 await shot('home140');
 await click('goal');await layout('每日目标');await click('target:5');
 assert.equal(await read('targetc'),5);
 await click('lang:py');assert.match(await txt('.goalInfo'),/0 \/ 20/);await click('lang:c');
 await click('today');assert.match(await txt('.counter'),/1 \/ 5/);await back();
 await click('seq');await click('choose:A');
 const id=(await read('posc')).id,r=async()=>(await read('results'))[id];
 assert.equal((await r()).due,'2026-12-30');
 await click('note:new');await p.fill('#noteText','ABC 指针入门');await click('note:save');await wait('.noteCopy');
 await click('grid');await click('finish');await click('retryWrong');
 assert.match(await txt('.counter'),/1 \/ 1/);assert.equal(await p.locator('.noteCopy').count(),0);
 await click('choose:A');await wait('.noteCopy');await back();
 assert.equal((await r()).mistakes,2);
 assert.match(await txt('.goalInfo'),/1 \/ 5/);
 await click('tab:3');await layout('练习统计');
 await shot('study140');
 assert.match(await txt('.repeat'),/1 题/);assert.match(await txt('.due'),/0 题/);
 const sizes=await p.locator('.tiers small').allTextContents();
 assert.equal(sizes.reduce((n,t)=>n+parseInt(t),0),1153);
 await click('list:repeat');assert.match(await txt('.record'),/错 2 次/);await back();
 await click('notebook');await wait('#bookQuery');
 await p.fill('#bookQuery','abc');await wait('[data-a="noted:0"]');
 await p.fill('#bookQuery','未找到的词');await wait('#noteResults .empty');
 await p.fill('#bookQuery','以下叙述正确的是');await wait('[data-a="noted:0"]');
 await p.fill('#bookQuery','指针入门');await click('noted:0');await back();await wait('#bookQuery');
 assert.equal(await p.inputValue('#bookQuery'),'指针入门');await back();await back();
 // 在模拟时钟中跨过年末，过早重做不跳过间隔。
 for(const [d,stage,date] of [[1,1,'2026-12-31'],[2,2,'2027-01-03'],[5,3,'2027-01-10'],[12,undefined,undefined]]){
  await offset(d);assert.match(await txt('.goalInfo'),/待复习 1 题/);
  await click('today');assert.match(await txt('.stem'),/以下叙述正确的是/);
  await click('choose:C');if(d===2){await click('again');await click('choose:C')}
  await back();
  assert.equal((await r()).stage,stage);assert.equal((await r()).due,date);
  assert.match(await txt('.goalInfo'),/1 \/ 5/);
 }
 await click('type:4');await click('reveal');await click('grade:0');await click('grade:1');await back();
 const edited=Object.entries(await read('results')).find(([k])=>k!==id)[1];
 assert.equal(edited.mistakes,0);assert.equal(edited.tries,1);assert.equal(edited.due,undefined);
 await click('exam');await click('number:0');await click('begin');
 const exam=await read('examc');
 const choice=await p.evaluate(id=>BANK.questions.find(q=>q.id===id).answer,exam.ids[0]);
 await click('choose:'+choice);await click('hand');await click('send');
 assert.match(await txt('[data-a="retryWrong"]'),/9 题/);
 await click('retryWrong');assert.match(await txt('.counter'),/1 \/ 9/);await back();
 assert.match(await txt('.goalInfo'),/3 \/ 5/);
 await click('tab:3');
 await p.setViewportSize({width:320,height:568});await p.emulateMedia({colorScheme:'dark'});
 await layout('我的窄屏');await click('goal');await layout('统计窄屏');await shot('goal320');await back();
 await click('list:high');await layout('高难度');await click('fromList:0');
 assert.equal(await txt('.difficulty'),'较难');await back();await back();
 // 旧版仅有最后一次作答，不能捏造累计错题数或打卡数据。
 await p.evaluate(id=>{
  const prefix='hnust.mobile.1.';
  localStorage.setItem(prefix+'results',JSON.stringify({[id]:{at:1,tries:38,ok:false}}));
  localStorage.removeItem(prefix+'daily');
 },id);
 await p.reload();await click('tab:3');
 assert.match(await txt('.due'),/1 题/);assert.match(await txt('.repeat'),/0 题/);
 assert.match(await txt('.weekTitle'),/0 天 · 0 题/);
 // 后台模考交卷更新同题结果后，先前练习的自评不能覆盖较新的作答次数。
 await back();await offset(20);
 await p.evaluate(()=>{Math.random=()=>0.999999});
 await click('exam');await click('number:0');await click('begin');
 const shared=(await read('examc')).ids[0];
 await back();await click('leave');
 const index=await p.evaluate(id=>BANK.questions.filter(q=>q.lang==='c').findIndex(q=>q.id===id),shared);
 await click('search');
 while(await p.locator('[data-a="fromList:'+index+'"]').count()===0)await click('more');
 await click('fromList:'+index);
 assert.equal((await read('lastc')).ids[index],shared);
 await click('reveal');await click('grade:0');
 const before=(await read('results'))[shared];
 await offset(21);
 const after=(await read('results'))[shared];
 assert.equal(after.tries,before.tries+1);
 await click('grade:1');assert.deepEqual((await read('results'))[shared],after);
 assert.match(await txt('#toast'),/模考记录/);
 console.log('PASS daily, intervals, retry, mock, notebook filters, legacy records and narrow screens');
});
