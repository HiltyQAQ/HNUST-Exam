'use strict';
// 从打包资源启动，验证内嵌图学、原生保存协议与旧版练习功能。浏览器不访问外网。
require('./common.cjs')(async({p,c,click,shot,layout,back,assert})=>{
 p.setDefaultTimeout(8000);
 await c.setOffline(true);
 const key='hnust.mobile.1.';
 const stored=name=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key+name);
 const goto=n=>p.selectOption('#graphicsReader select',String(n));
 const page=()=>p.inputValue('#graphicsReader select');
 const links=['guide','paper','key'];
 const count=await p.evaluate(()=>({
  sizes:Object.values(GRAPHICS_BOOKS).map(b=>b.length),
  drills:graphicsQuestions().papers.map(t=>t.ids.length),
  ids:new Set(graphicsQuestions().questions.map(q=>q.id)).size,
  images:GRAPHICS_DRILLS.filter(q=>q.svg).length
 }));
 assert.deepEqual(count,{sizes:[63,12,12],drills:[5,5,5,5,5,5,5],ids:35,images:9});
 await click('lang:eg');await shot('graphics-home');await layout('home');
 await click('eg:guide:4');await shot('graphics-guide');
 assert.equal(await page(),'4');
 await p.click('.g-copy summary');assert.ok(await p.locator('details[open]').count());
 await p.click('.g-figure');assert.ok(await p.locator('.g-figure.large').count());
 await back();assert.equal(await page(),'4');
 await goto(9);await p.locator('.stage button').last().click();await shot('graphics-demo');
 assert.equal(await p.locator('.step[style*="none"]').count(),0);
 await p.locator('.stage button').first().click();
 assert.ok(await p.locator('.step[style*="none"]').count());
 await goto(2);await p.locator('.g-copy [data-a="eg:guide:45"]').click();
 assert.equal(await page(),'45');assert.ok(!p.url().includes('#'));
 await goto(61);
 await p.evaluate(()=>{for(const [name,val] of [['dx',60],['dy',12]]){
  const e=document.getElementById(name);e.value=val;e.dispatchEvent(new Event('input'));
 }});
 assert.equal(await p.textContent('#front-q'),'主视　54 和 66');
 assert.equal(await p.textContent('#side-q'),'左视　6 和 18');
 await shot('graphics-slider');await p.click('#again');assert.equal(await p.textContent('#vx'),'54');
 await back();assert.equal(await stored('egGuide'),61);
 await p.reload();await click('eg:guide:61');await back();
 await click('eg:paper:1');await goto(3);await click('eg:key:3');
 assert.equal(await page(),'3');assert.equal(await p.textContent('.g-tools b'),'图解答案');
 await click('eg:paper:3');assert.equal(await page(),'3');await back();
 await click('tab:2');await shot('graphics-files');
 await p.evaluate(()=>{
  Object.defineProperty(navigator,'userAgent',{value:navigator.userAgent+' HNUST/Android'});
  window.saved=[];
  window.prompt=(action,k)=>{
   if(action!=='hnust:graphics')throw Error(action);
   window.saved.push(k);
   setTimeout(()=>onGraphicsResult(k==='guide'?'done':k==='paper'?'cancel':'error'),0);
   return 'ok';
  };
 });
 for(const k of links){
  await click('eg:pdf:'+k);
  await p.waitForFunction(t=>document.getElementById('toast').textContent.includes(t),
    {guide:'已保存',paper:'取消',key:'保存失败'}[k]);
 }
 assert.deepEqual(await p.evaluate(()=>window.saved),links);
 await p.setViewportSize({width:320,height:568});
 await p.emulateMedia({colorScheme:'dark'});
 await layout('resource list');
 // 检查每一页的有效图元和滚动范围，表格与放大后的图允许在局部横滑。
 await p.waitForSelector('#toast.shown',{state:'hidden'});
 for(const k of links){
  await click('eg:'+k+':1');
  const res=await p.evaluate(()=>{
   const root=document.getElementById('graphicsReader');
   const n=root.querySelector('select').options.length;
   const issues=[];let demos=0,figures=0,quizzes=0;
   for(let i=1;i<=n;i++){
    const s=root.querySelector('select');s.value=i;s.dispatchEvent(new Event('change'));
    const scroll=root.querySelector('.g-scroll');
    if(scroll.scrollWidth>scroll.clientWidth+1||root.scrollWidth>root.clientWidth+1||!root.querySelector('h1').innerText)issues.push(i);
    for(const svg of root.querySelectorAll('.g-copy figure svg')){
     const r=svg.getBoundingClientRect();if(r.width<150||r.height<1)issues.push('svg '+i);
     figures++;
    }
    demos+=root.querySelectorAll('.demo').length;quizzes+=root.querySelectorAll('details').length;
    if(root.querySelector('a,iframe,script,img'))issues.push('unexpected link '+i);
   }
   return {issues,demos,figures,quizzes};
  });
  assert.deepEqual(res.issues,[],k+' 页面溢出或内容缺失 '+res.issues);
  assert.equal(res.figures,k==='guide'?64:11);
  if(k==='guide'){
   assert.equal(res.demos,14);assert.equal(res.quizzes,58);
   await goto(36);await shot('graphics-small');
  }
  if(k==='key'){await goto(6);await shot('graphics-key')}
  await back();
 }
 await click('tab:0');await layout('dark home');await shot('graphics-dark');
 await p.setViewportSize({width:740,height:360});await layout('landscape');
 await click('tab:1');await layout('landscape library');
 await p.setViewportSize({width:390,height:844});await p.emulateMedia({colorScheme:'light'});
 await click('eg:guide:35');await click('eg:practice:3');
 assert.match(await p.innerText('.quizHead h1'),/剖视图/);await back();
 await click('paper:0');await shot('graphics-quiz');
 assert.equal(await p.locator('.g-question svg').count(),1);
 await click('choose:A');await click('star');
 await click('note:new');await p.fill('#noteText','定位要有两个方向');await click('note:save');
 await p.waitForSelector('.noteCopy');await click('eg:guide:31');assert.equal(await p.locator('[data-a^="eg:practice:"]').count(),0);await back();
 assert.ok(await p.locator('#feedback').count());assert.equal(await stored('egGuide'),31);
 await back();await click('tab:0');
 for(const name of ['wrong','stars']){
  await click('list:'+name);assert.equal(await p.locator('.record').count(),1);await back();
 }
 await click('exam');await click('number:2');await click('begin');
 assert.equal((await stored('exameg')).ids.length,35);
 await click('choose:A');await click('hand');await click('send');await p.waitForSelector('.report');
 await back();await click('lang:c');await click('exam');
 assert.equal(await p.textContent('[data-a="number:2"]'),'50 题');await back();await click('lang:eg');
 await click('tab:3');await click('backup');
 await p.evaluate(()=>{
  window.parts=[];
  window.prompt=(key,command)=>{
   if(key!=='hnust:backup')throw Error(key);
   const op=command.split(':')[0];if(op==='write')parts.push(command.slice(6));
   setTimeout(()=>onBackupResult({begin:'ready',write:'next',end:'done'}[op]),0);return 'ok';
  };
 });
 await click('backup:export');await p.waitForSelector('.backupSuccess');
 const file=await p.evaluate(()=>window.parts.join(''));
 const {records,count:notes}=JSON.parse(file.split('\n')[0]);
 assert.equal(notes,1);assert.equal(records.egGuide,31);assert.equal(records.pref.lang,'eg');
 assert.equal(records.exams[0].ids.length,35);assert.equal(records.lasteg.key,'eg-topic-1');
 await p.evaluate(()=>localStorage.clear());await p.reload();await click('tab:3');await click('backup');
 await p.setInputFiles('#backupFile',{name:'图学.hnust',mimeType:'application/octet-stream',buffer:Buffer.from(file)});
 await p.waitForSelector('[data-a="backup:confirm"]');
 await Promise.all([p.waitForEvent('load'),click('backup:confirm')]);
 for(const name of ['egGuide','pref','exams','stars','results','lasteg'])assert.deepEqual(await stored(name),records[name],name);
 console.log('PASS graphics | 87 pages, 86 figures, 14 demos, 58 prompts, sliders, PDF bridge, drills, notes, timed exam, backup round trip');
});
