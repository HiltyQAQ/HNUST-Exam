'use strict';
// 默认检查 web/。将 TEST_ASSETS 设为新版 APK 解包后的 assets 绝对路径可检验实际打包资源。
// common.cjs 在本地拦截资源请求。这里额外记录尝试访问外部的请求，包括被拦截的失败请求。
const fs=require('node:fs'),path=require('node:path');
require('./common.cjs')(async({p,c,click,back,assert})=>{
 const dir=path.resolve(__dirname,process.env.TEST_ASSETS||'../web');
 const files=fs.readdirSync(dir,{recursive:true}).map(file=>file.replaceAll('\\','/'));
 const obsolete=/(?:^|\/)(?:community(?:-source)?|learning|update(?:-source)?)\.(?:css|js|txt|json)$/i;
 assert.deepEqual(files.filter(file=>obsolete.test(file)),[],'仍有旧版社区或网页更新资源');
 for(const file of files.filter(f=>/^(?!bank\.js$)[^/]+\.(?:html|js)$/.test(f))){
  const source=fs.readFileSync(path.join(dir,file),'utf8');
  assert(!/hnust:(?:community|check-update)|\b(?:toggleCommunity|syncPrivacy|syncStats)\b|window\.community/.test(source),
   file+' 仍有社区或旧版更新接口');
 }
 const base='https://appassets.androidplatform.net/',loaded=new Set(),external=[],native=[];
 c.on('request',req=>{
  const url=req.url();
  if(url.startsWith(base))loaded.add(new URL(url).pathname.slice(1));
  else if(!url.startsWith('blob:'+base)&&!url.startsWith('data:'))external.push(req.resourceType());
 });
 p.on('websocket',()=>external.push('websocket'));
 p.on('dialog',async d=>{native.push(d.message());await d.dismiss()});
 await c.setOffline(true);
 // 模拟已有旧版互通状态的设备，确保重载不会通过 Android 的 prompt 桥恢复旧同步。
 await p.addInitScript(qid=>{
  Object.defineProperty(navigator,'userAgent',{value:navigator.userAgent+' HNUST/Android'});
  localStorage.setItem('hnust.community.1',JSON.stringify({on:true,dirty:true,queue:{[qid]:false}}));
 },await p.evaluate(()=>BANK.questions[0].id));
 const controls=async()=>{
  assert.equal(await p.locator([
   '[data-a="toggleCommunity"]','[data-a="syncStats"]','[data-a="syncPrivacy"]',
   '[data-a="list:fragile"]','#peerNotes','#noteShare','.shareChoice','.shareState','.rankSummary'
  ].join(',')).count(),0,'页面仍有社区入口');
  assert.doesNotMatch(await p.locator('body').innerText(),/发现新版本|笔记互通|公开给同学|他人的笔记|大家的易错题/);
 };
 await p.reload();
 await p.waitForSelector('[data-a="seq"]');await controls();
 assert.equal(await p.evaluate(()=>navigator.onLine),false);
 assert.equal(await p.evaluate(()=>typeof window.community),'undefined');
 await click('tab:3');await controls();
 // 入口离线可见。进入「我的」和「关于应用」均不应触发网页联网或原生更新请求。
 assert.equal(await p.locator('[data-a="checkUpdate"]').count(),1);
 await click('about');await controls();
 assert.match(await p.locator('#layer').innerText(),/离线/);await back();
 await click('tab:0');await click('seq');await controls();
 await click('choose:A');await p.waitForSelector('#feedback');await controls();
 await click('note:new');await controls();
 await p.fill('#noteText','离线运行和本机笔记');await click('note:save');
 await p.waitForSelector('.noteCopy');await controls();await back();
 await p.reload();await p.waitForSelector('[data-a="seq"]');await controls();
 await click('tab:3');await click('notebook');await click('noted:0');await p.waitForSelector('.noteCopy');
 assert.equal(await p.locator('.noteCopy').textContent(),'离线运行和本机笔记');
 await controls();await back();
 // 返回列表会异步读取 IndexedDB 的题号，列表就绪后再返回「我的」。
 await p.waitForSelector('[data-a="noted:0"]');await back();
 await click('tab:2');
 for(const [lang,input,sum] of [['c','3 5','8'],['py','7 14','21']]){
  await click('lang:'+lang);await p.fill('#stdin',input);await click('run');
  await p.waitForSelector('#output .output',{timeout:7500});
  assert.equal((await p.locator('#output .output').innerText()).trim(),sum,lang+' 离线运行失败');
  await controls();
 }
 for(const file of ['index.html','app.js','bank.js','notes.js','runner/worker.js','runner/jscpp.js','runner/micropython.js','runner/micropython.wasm']){
  assert(loaded.has(file),'未观察到本地资源 '+file);
 }
 assert.deepEqual(external,[],'检测到外部请求');
 assert.deepEqual(native,[],'检测到意外的原生接口调用');
 console.log('PASS offline '+(process.env.TEST_ASSETS?'APK assets':'web assets')+
  ' | home reload, profile, practice, notes, C/Python execution, zero external requests or native prompts');
});
