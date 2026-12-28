'use strict';
// 用同一个隔离上下文模拟覆盖升级。LEGACY_ASSETS 可指向 1.4.0 或 1.5.0 的 assets。
// TEST_ASSETS 可指向解包后的新版 assets，默认用当前 web 目录。
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path');
const origin='https://appassets.androidplatform.net/';
const home=origin+'index.html';
const oldDir=path.resolve(process.env.LEGACY_ASSETS||path.join(__dirname,'../.work/v140/assets'));
const newDir=path.resolve(process.env.TEST_ASSETS||path.join(__dirname,'../web'));

async function test(){
  const source=dir=>fs.readFileSync(path.join(dir,'app.js'),'utf8');
  const legacyVersion=source(oldDir).match(/安卓个人练习版 (1\.[45]\.0)\b/)?.[1];
  assert.ok(legacyVersion,'需要 1.4.0 或 1.5.0 的旧版资源');
  const hasGraphics=legacyVersion==='1.5.0';
  const version=source(newDir).match(/const APP_VERSION='(\d+\.\d+\.\d+)'/)?.[1];
  assert.ok(version,'新版资源缺少 APP_VERSION');
  const manifest=fs.readFileSync(path.join(__dirname,'../AndroidManifest.xml'),'utf8');
  assert.equal(version,manifest.match(/android:versionName="(\d+\.\d+\.\d+)"/)?.[1],'新版版本号与清单不一致');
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

    // 所有旧记录都通过界面生成，不在测试中预置或写回存储键。
    await p.goto(home);
    const oldIds=await ids(),cases=[];
    assert.equal(oldIds.length,1833);
    assert.equal(await p.locator('[data-a="lang:eg"]').count(),hasGraphics?1:0);
    const oldGraphicsIds=hasGraphics?await p.evaluate(()=>graphicsQuestions().questions.map(q=>q.id)):[];
    if(hasGraphics)assert.equal(new Set(oldGraphicsIds).size,35);
    for(const lang of hasGraphics?['c','py','eg']:['c','py']){
      await click('lang:'+lang);await click('seq');
      const id=(await records())['pos'+lang].id,first=await stem();
      const answer=await p.evaluate(({id,lang})=>{
        const bank=lang==='eg'?graphicsQuestions():BANK;
        return bank.questions.find(q=>q.id===id).answer;
      },{id,lang});
      const wrong=answer==='A'?'B':'A';
      const note={c:'C 语言复习：先看指针类型',py:'Python 复习：区分列表和元组',eg:'工程图学复习：孔心要定位两个方向'}[lang];
      await click('choose:'+wrong);await click('star');await click('note:new');
      await p.fill('#noteText',note);await click('note:save');await p.waitForSelector('.noteCopy');
      await click('next');cases.push({lang,id,first,second:await stem(),note});
      await back();
    }
    if(hasGraphics){
      await click('eg:guide:4');
      await p.selectOption('#graphicsReader select','37');
      await back();
    }
    const before=await records(),oldNotes=await notes();
    assert.equal(before.pref.lang,hasGraphics?'eg':'py');
    assert.equal(oldNotes.length,cases.length);
    if(hasGraphics)assert.equal(before.egGuide,37);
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
    await click('lang:eg');
    if(hasGraphics){
      assert.deepEqual(await p.evaluate(()=>graphicsQuestions().questions.map(q=>q.id)),oldGraphicsIds,'工程图学题号或顺序变化');
      await click('eg:guide:37');
      assert.equal(await p.inputValue('#graphicsReader select'),'37','升级后未打开原讲义页');
      await back();
    }
    // 升级到新版后，原有学科的「我的」应可使用原生更新入口。
    await click('tab:3');
    assert.equal(await p.locator('[data-a="checkUpdate"] small').innerText(),'当前版本 '+version);
    const prompts=[];
    p.on('dialog',async d=>{
      prompts.push([d.type(),d.message(),d.defaultValue()]);
      await d.accept('ok');
    });
    await click('checkUpdate');
    assert.deepEqual(prompts,[['prompt','hnust:update','check']]);
    await click('tab:0');
    await click('seq');
    const eg=(await records()).poseg;
    assert.ok(eg&&eg.id&&!oldIds.includes(eg.id),'工程图学应使用独立进度和题号');
    // 1.5.0 已经产生图学记录，避免在核对老题之前改写其进度和成绩。
    if(hasGraphics){
      assert.deepEqual(eg,before.poseg);
      assert.equal(await stem(),cases.find(c=>c.lang==='eg').second);
    }else{
      await click('choose:A');await p.waitForSelector('#feedback');
    }
    await back();
    const graphics=await records();
    assert.equal(graphics.pref.lang,'eg');
    if(hasGraphics){
      assert.equal(graphics.egGuide,before.egGuide);
      assert.deepEqual(graphics.results,before.results,'查看讲义或检测更新改变了原成绩');
    }else assert.ok(graphics.results[eg.id],'工程图学答题记录没有保存');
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
      if(hasGraphics)assert.equal(now.egGuide,before.egGuide,'切换学科改写了讲义页码');
      assert.deepEqual(now.results,graphics.results,'切换学科改写了答题成绩');
    }
    assert.deepEqual(await notes(),oldNotes);
    assert.equal(p.url(),home);
    assert.deepEqual(errors,[]);
    console.log('PASS '+legacyVersion+' -> '+version+' | 1833 original IDs, update bridge, notes, stars, mistakes, progress, '+
      (hasGraphics?'35 engineering graphics IDs and saved guide page':'independent engineering graphics answers'));
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
