'use strict';
// 用同一个隔离上下文模拟覆盖升级。LEGACY_ASSETS 指向 1.4.0 APK 的 assets，
// TEST_ASSETS 可指向解包后的 1.5.0 assets，默认用当前 web 目录。
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path');
const origin='https://appassets.androidplatform.net/';
const home=origin+'index.html';
const oldDir=path.resolve(process.env.LEGACY_ASSETS||path.join(__dirname,'../.work/v140/assets'));
const newDir=path.resolve(process.env.TEST_ASSETS||path.join(__dirname,'../web'));

async function test(){
  const source=dir=>fs.readFileSync(path.join(dir,'app.js'),'utf8');
  assert.match(source(oldDir),/安卓个人练习版 1\.4\.0\b/,'需要 1.4.0 旧版资源');
  assert.match(source(newDir),/安卓个人练习版 1\.5\.0\b/,'需要 1.5.0 新版资源');
  const browser=await chromium.launch({channel:'chrome'});
  try{
    let dir=oldDir;
    const loaded=new Set(),errors=[];
    const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
    await context.route('**/*',route=>{
      const url=route.request().url();
      if(!url.startsWith(origin)){
        errors.push('外部请求 '+url);
        return route.abort();
      }
      const file=path.resolve(dir,decodeURIComponent(new URL(url).pathname.slice(1)));
      if(!file.startsWith(dir+path.sep)||!fs.existsSync(file)){
        errors.push('缺少资源 '+url);
        return route.abort();
      }
      loaded.add(file);
      return route.fulfill({path:file,headers:{'Cache-Control':'no-store'}});
    });
    await context.setOffline(true);
    const p=await context.newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>errors.push(String(e)));
    const click=a=>p.locator('[data-a="'+a+'"]').first().click();
    const back=async()=>assert.equal(await p.evaluate(()=>window.appBack()),true,'返回操作未处理');
    const stem=()=>p.locator('.stem').first().textContent();
    const ids=()=>p.evaluate(()=>BANK.questions.filter(q=>q.lang==='c'||q.lang==='py').map(q=>q.id));
    const records=()=>p.evaluate(()=>{
      const prefix='hnust.mobile.1.',out={};
      for(const key of Object.keys(localStorage)){
        if(key.startsWith(prefix))out[key.slice(prefix.length)]=JSON.parse(localStorage.getItem(key));
      }
      return out;
    });
    const notes=()=>p.evaluate(()=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('hnust.notes');
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result;
        try{
          const tx=db.transaction('notes','readonly');
          const query=tx.objectStore('notes').getAll();
          tx.oncomplete=()=>resolve(query.result);
          tx.onabort=()=>reject(tx.error);
        }catch(e){reject(e)}
        finally{db.close()}
      };
    }));

    // 所有记录都由 1.4.0 真实界面生成，不预置、新建或恢复任何存储键。
    await p.goto(home);
    const oldIds=await ids(),cases=[];
    assert.equal(oldIds.length,1833);
    assert.equal(await p.locator('[data-a="lang:eg"]').count(),0);
    for(const lang of ['c','py']){
      await click('lang:'+lang);await click('seq');
      const id=(await records())['pos'+lang].id,first=await stem();
      const answer=await p.evaluate(id=>BANK.questions.find(q=>q.id===id).answer,id);
      const wrong=answer==='A'?'B':'A';
      const note=lang==='c'?'C 语言复习：先看指针类型':'Python 复习：区分列表和元组';
      await click('choose:'+wrong);await click('star');await click('note:new');
      await p.fill('#noteText',note);await click('note:save');await p.waitForSelector('.noteCopy');
      await click('next');cases.push({lang,id,first,second:await stem(),note});
      await back();
    }
    const before=await records(),oldNotes=await notes();
    assert.equal(before.pref.lang,'py');
    assert.equal(oldNotes.length,2);
    for(const {lang,id,note} of cases){
      assert.equal(before.results[id].ok,false);
      assert.ok(before.stars[id]);
      assert.equal(before['pos'+lang].i,1);
      assert.equal(oldNotes.find(n=>n.qid===id)?.text,note);
    }

    // 仅更换资源目录，沿用同一网页、域名、localStorage 和 IndexedDB。
    loaded.clear();dir=newDir;await p.reload();
    assert.equal(p.url(),home);
    for(const name of ['index.html','app.js','bank.js','notes.js']){
      assert.ok(loaded.has(path.join(newDir,name)),'新版未加载 '+name);
    }
    assert.deepEqual(await ids(),oldIds,'原有题目 ID 或顺序变化');
    const after=await records();
    for(const [key,value] of Object.entries(before)){
      assert.deepEqual(after[key],value,'覆盖升级改变了 '+key);
    }
    assert.deepEqual(await notes(),oldNotes,'升级改变了笔记');
    for(const lang of ['c','py','eg'])await p.waitForSelector('[data-a="lang:'+lang+'"]');
    await click('lang:eg');await click('seq');
    const eg=(await records()).poseg;
    assert.ok(eg&&eg.id&&!oldIds.includes(eg.id),'工程图学应使用独立进度和题号');
    await click('choose:A');await p.waitForSelector('#feedback');await back();
    const graphics=await records();
    assert.equal(graphics.pref.lang,'eg');
    assert.ok(graphics.results[eg.id],'工程图学答题记录没有保存');
    assert.deepEqual(graphics.stars,before.stars);
    assert.deepEqual(await notes(),oldNotes,'切换学科改变了原笔记');

    // 切回原学科，检查入口实际打开的题和原记录一致，不重答或修改旧题。
    for(const {lang,id,first,second} of cases){
      await click('lang:'+lang);await click('seq');
      assert.equal(await stem(),second,'顺序进度错误 '+lang);await back();
      for(const list of ['wrong','stars']){
        await click('list:'+list);await click('fromList:0');
        assert.equal(await stem(),first,lang+' '+list+' 关联了错误题目');
        await back();await back();
      }
      const now=await records();
      assert.deepEqual(now.results[id],before.results[id],'原错题成绩变化 '+lang);
      assert.deepEqual(now['pos'+lang],before['pos'+lang],'原进度变化 '+lang);
      assert.deepEqual(now.stars,before.stars,'原收藏变化 '+lang);
      assert.deepEqual(now.poseg,graphics.poseg,'切回原学科改写了工程图学进度');
      assert.deepEqual(now.results[eg.id],graphics.results[eg.id],'切回原学科改写了工程图学成绩');
    }
    assert.deepEqual(await notes(),oldNotes);
    assert.equal(p.url(),home);
    assert.deepEqual(errors,[]);
    console.log('PASS 1.4.0 -> 1.5.0 | 1833 original IDs, offline same origin, C/Python notes, stars, mistakes, progress, independent engineering graphics answers');
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
