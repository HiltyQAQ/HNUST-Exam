'use strict';
// 仅模拟 Android 的 prompt 回执。启动检查、下载和 APK 校验应在原生端单独验证。
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,process.env.TEST_ASSETS||'../web');
const version=fs.readFileSync(path.join(__dirname,'../AndroidManifest.xml'),'utf8')
 .match(/android:versionName="(\d+\.\d+\.\d+)"/)[1];

require('./common.cjs')(async({p,c,click,layout,back,assert})=>{
 const home=p.url(),origin=new URL(home).origin;
 const calls=[],external=[];
 let reply='ok';
 c.on('request',r=>{
  const url=new URL(r.url());
  if(url.origin!==origin && url.protocol!=='data:')external.push(r.url());
 });
 p.on('websocket',ws=>external.push(ws.url()));
 p.on('dialog',async dialog=>{
  calls.push([dialog.type(),dialog.message(),dialog.defaultValue()]);
  await dialog.accept(reply);
 });
 const app=fs.readFileSync(path.join(dir,'app.js'),'utf8');
 assert(app.includes("const APP_VERSION='"+version+"';"),'应用版本号和清单不一致');
 await c.setOffline(true);
 await p.reload();
 await p.waitForSelector('[data-a="seq"]');
 await click('tab:3');
 const row=p.locator('[data-a="checkUpdate"]');
 for(const lang of ['c','py','eg']){
  await click('lang:'+lang);
  assert.equal(await row.count(),1);
  assert.equal(await p.locator('[data-a="backup"] + [data-a="checkUpdate"] + [data-a="about"]').count(),1);
  assert.equal(await row.locator('b').innerText(),'检测更新');
  assert.equal(await row.locator('small').innerText(),'当前版本 '+version);
  assert.notEqual(await row.locator('svg path').first().getAttribute('d'),'undefined');
  await layout('update '+lang);
  await click('about');
  const about=await p.locator('#layer').innerText();
  assert(about.includes('安卓个人练习版 '+version));
  assert(about.includes('GitHub') && about.includes('不会自动安装'));
  assert.doesNotMatch(about,/完全离线/);
  await back();
  assert.deepEqual(calls,[],'网页自行触发了更新请求');
  // 成功、原生端拒绝、再次成功。每次点击都只允许传递固定的检查指令。
  for(reply of ['ok','invalid','ok']){
   await click('checkUpdate');
   assert.deepEqual(calls.splice(0),[['prompt','hnust:update','check']]);
   assert.equal(p.url(),home);
   assert.equal(await p.locator('[data-a="lang:'+lang+'"]').getAttribute('aria-pressed'),'true');
   assert.equal(await row.count(),1,'点击后离开了“我的”');
   assert.equal(await p.locator('#toast.shown').count(),0,'更新消息应由原生端统一提示');
  }
 }
 assert.deepEqual(external,[],'网页尝试访问外部网络');
 assert.deepEqual(calls,[]);
 console.log('PASS manual update | '+version+' | C, Python, graphics | one prompt per click, no web request');
},{width:340,height:740});
