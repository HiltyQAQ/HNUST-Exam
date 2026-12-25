require('./common.cjs')(async({p,c,click,shot,layout,back,assert})=>{
 const txt=loc=>p.locator(loc).first().textContent();
 const val=loc=>p.locator(loc).first().inputValue();
 await click('seq');await click('choose:A');await click('star');
 assert.match(await txt('#feedback'),/回答错误/);
 await click('next');await click('prev');
 assert.match(await txt('#feedback'),/回答错误/);await back();
 await p.reload();await click('seq');assert.match(await txt('.counter'),/^2 /);await back();
 await click('list:wrong');assert.match(await txt('#found'),/共 1 题/);
 await click('fromList:0');await click('choose:C');assert.match(await txt('#feedback'),/回答正确/);await back();
 assert.match(await txt('#found'),/暂时没有错题/);await back();
 await click('list:stars');assert.match(await txt('#found'),/共 1 题/);await back();
 await click('type:2');await p.fill('[data-field="0"]','函');await back();await p.reload();await click('resume');
 assert.equal(await val('[data-field="0"]'),'函');
 await p.fill('[data-field="0"]','函数');await click('submit');
 assert.match(await txt('#feedback'),/回答正确/);await back();
 await click('type:3');
 const blanks=await p.evaluate(()=>BANK.questions.find(q=>q.type==='程序填空').blanks);
 for(let i=0;i<blanks.length;i++)await p.fill('[data-field="'+i+'"]',blanks[i][0]);
 await p.fill('#stdin','50');
 await click('run');await p.waitForFunction(()=>!document.querySelector('[data-a="run"]').disabled);
 console.log('C program output',await txt('#output'));
 await click('submit');assert.match(await txt('#feedback'),/回答正确/);await back();
 await click('type:4');await click('reveal');await click('grade:1');await back();
 await click('type:5');await click('expand');await back();
 await p.fill('#source','int main() {return 0;}');await click('submit');await click('grade:0');
 await click('grid');await click('jump:3');await click('prev');await back();
 await click('lang:py');await click('exam');await click('number:0');await click('begin');await click('choose:A');await click('next');
 assert.equal(await p.locator('#feedback').count(),0);
 await back();await click('leave');await p.reload();await click('exam');assert.match(await txt('.counter'),/^2 /);await click('prev');
 assert.equal(await p.locator('.selected').count(),1);
 await click('hand');await click('send');await shot('report');
 assert.match(await txt('.report'),/未答/);await click('review:1');await back();await back();
 await click('tab:3');await click('report:0');await back();
 await click('about');await click('licenses');await p.waitForFunction(()=>document.querySelector('#licenses').textContent.length>1000);await back();
 await click('tab:1');await click('paper:0');await back();await click('catalog:1');await click('paper:0');await back();
 await click('search');await p.fill('#query','print');await click('filter:1');await click('fromList:0');await back();await back();
 await click('tab:2');for(const l of ['c','py']){
  await click('lang:'+l);await click('run');await p.waitForFunction(()=>!document.querySelector('[data-a="run"]').disabled);
  console.log('lab',l,await txt('#output'));assert.match(await txt('#output'),/8/);
 }
 await click('tab:0');await click('settings');await click('theme:2');await click('size:3');await back();await click('seq');await click('grid');await shot('grid');await back();await shot('dark');await back();
 await click('exam');await click('begin');await p.evaluate(()=>{const t=Date.now();Date.now=()=>t+7200000;});
 await p.waitForSelector('.report');assert.match(await txt('.report'),/0 分/);
 console.log('Exam timeout checked');
})
