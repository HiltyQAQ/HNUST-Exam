'use strict';
const fs=require('node:fs'),path=require('node:path');
const manifest=fs.readFileSync(path.join(__dirname,'../AndroidManifest.xml'),'utf8');
const version=manifest.match(/android:versionName="([^"]+)"/)[1];
require('./common.cjs')(async({p,click,layout,assert,shot})=>{
 await click('tab:3');
 const row=p.locator('[data-a="checkUpdate"]');
 assert.ok((await row.innerText()).includes('当前版本 '+version));
 await layout('check update');
 await shot('account');
 // 使用浏览器对话框模拟原生 WebChromeClient 的确认与拒绝。
 for(const accepted of [true,false]){
  const calls=[];
  p.once('dialog',async dialog=>{
   calls.push([dialog.type(),dialog.message(),dialog.defaultValue()]);
   if(accepted)await dialog.accept('ok');else await dialog.dismiss();
  });
  await click('checkUpdate');
  assert.deepEqual(calls,[['prompt','hnust:check-update','']]);
  assert.equal(await p.locator('#toast').textContent(),accepted?'':'请在安卓应用中检查更新');
 }
 await click('about');
 const about=await p.locator('#layer').innerText();
 assert.ok(about.includes('安卓个人练习版 '+version));
 assert.ok(about.includes('旧笔记不会自动公开，不上传答案正文'));
});
