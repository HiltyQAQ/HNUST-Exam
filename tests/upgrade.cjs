'use strict';
// 同源升级回归测试。仅在隔离的临时浏览器上下文里生成练习记录，不读取真实用户资料。
// 旧 APK 的 assets 路径为 .work/upgrade/old/assets；TEST_ASSETS 指向新 APK 的 assets。
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path');
const origin='https://appassets.androidplatform.net/';
const legacy=path.resolve(__dirname,'../.work/upgrade/old/assets');
const next=process.env.TEST_ASSETS?path.resolve(process.env.TEST_ASSETS):path.resolve(__dirname,'../web');
const prefix='hnust.mobile.1.';

async function test(){
  assert.match(fs.readFileSync(path.join(legacy,'app.js'),'utf8'),/安卓个人练习版 1\.0\.1/);
  assert.ok(fs.existsSync(path.join(next,'index.html')));
  const browser=await chromium.launch({channel:'chrome'});
  let dir=legacy;
  const errors=[],loaded=new Set();
  try{
    const context=await browser.newContext({isMobile:true,hasTouch:true,deviceScaleFactor:1,viewport:{width:390,height:844}});
    await context.route('**/*',route=>{
      const url=route.request().url();
      if(!url.startsWith(origin))return route.abort();
      const file=path.resolve(dir,url.slice(origin.length).split('?')[0]);
      if(!file.startsWith(dir+path.sep)||!fs.existsSync(file)){
        errors.push('Missing asset '+url);
        return route.abort();
      }
      loaded.add(file);
      return route.fulfill({path:file,headers:{'Cache-Control':'no-store'}});
    });
    const p=await context.newPage();
    p.on('pageerror',err=>errors.push(String(err)));
    p.setDefaultTimeout(5000);
    const click=key=>p.locator('[data-a="'+key+'"]').first().click();
    const txt=sel=>p.locator(sel).first().textContent();
    const back=()=>p.evaluate(()=>window.appBack());
    const records=()=>p.evaluate(prefix=>{
      const out={};
      for(const k of Object.keys(localStorage))if(k.startsWith(prefix))out[k.slice(prefix.length)]=JSON.parse(localStorage.getItem(k));
      return out;
    },prefix);
    const questionIds=()=>p.evaluate(()=>BANK.questions.map(q=>q.id));
    await p.goto(origin+'index.html');
    const ids=await questionIds();
    assert.equal(ids.length,1833);
    await click('settings');await click('size:2');await click('theme:2');await click('wrap:1');await back();
    await click('seq');
    const stem=await txt('.stem');
    await click('choose:A');await click('star');await click('next');
    const second=await txt('.stem');await back();
    await click('tab:2');await p.fill('#source','int main(){ return 42; }');await p.fill('#stdin','3 7');
    await click('tab:0');await click('type:2');await p.fill('[data-field="0"]','测试草稿 37');await back();
    await click('lang:py');
    await click('exam');await click('number:0');await click('begin');await click('choose:A');
    await click('hand');await click('send');
    const report=await txt('.report');await back();
    await click('exam');await click('begin');await click('choose:B');await click('next');
    const activeStem=await txt('.stem');await back();await click('leave');await click('lang:c');
    const before=await records();
    const wrongId=Object.keys(before.stars)[0];
    assert.equal(before.results[wrongId].ok,false);
    assert.equal(before.posc.i,1);
    assert.equal(before['scratch:'+before.lastc.ids[before.lastc.i]].fields[0],'测试草稿 37');
    assert.equal(before.exams.length,1);assert.equal(before.exampy.i,1);
    assert.equal(before.exampy.answers[before.exampy.ids[0]].ch,'B');
    assert.deepEqual(before.pref,{lang:'c',size:2,theme:'dark',wrap:false});
    assert.equal(before.labc.stdin,'3 7');

    // 切换静态资源再刷新整个页面，原存储和源地址不变，不人工迁移任何键。
    loaded.clear();dir=next;await p.reload();
    assert.ok(loaded.has(path.join(next,'app.js')));
    assert.deepEqual(await questionIds(),ids,'题目 ID 或顺序发生变化');
    const after=await records();
    for(const [name,v] of Object.entries(before)){
      if(name==='pref'){
        for(const [k,value] of Object.entries(v))assert.deepEqual(after.pref[k],value,'偏好丢失 '+k);
      }else assert.deepEqual(after[name],v,'升级改变了旧记录 '+name);
    }
    assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme),'dark');
    await click('resume');assert.equal(await p.locator('[data-field="0"]').first().inputValue(),'测试草稿 37');await back();
    await click('seq');assert.equal(await txt('.stem'),second);await back();
    for(const name of ['wrong','stars']){
      await click('list:'+name);await click('fromList:0');
      assert.equal(await txt('.stem'),stem);
      assert.equal(await p.locator('#feedback').count(),0);
      await back();await back();
    }
    await click('tab:2');
    assert.equal(await p.locator('#source').inputValue(),before.labc.code);
    assert.equal(await p.locator('#stdin').inputValue(),before.labc.stdin);
    await click('tab:3');await click('lang:py');await click('report:0');
    assert.equal(await txt('.report'),report);await back();await click('tab:0');
    await click('exam');assert.equal(await txt('.stem'),activeStem);await click('prev');
    assert.equal(await p.locator('[data-a="choose:B"].selected').count(),1);
    assert.equal(await p.locator('#feedback').count(),0);
    await back();await click('leave');
    const final=await records();
    for(const name of ['results','stars','exams','labc','posc'])assert.deepEqual(final[name],before[name],name);
    assert.equal(final.exampy.deadline,before.exampy.deadline);
    assert.deepEqual(errors,[]);
    console.log('PASS 1.0.1 -> '+next+' | '+ids.length+' question IDs, '+Object.keys(before).length+' saved keys, wrong answers, stars, progress, drafts, preferences, labs, submitted and active exams');
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
