'use strict';
// 在同一隔离浏览器中切换两版 APK 的 assets，测试同源升级，不访问用户的实际数据。
// LEGACY_ASSETS 指向 1.1.0、1.2.0 或 1.3.0 的 assets，TEST_ASSETS 指向新版 assets（默认用 web）。
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const oldDir=path.resolve(process.env.LEGACY_ASSETS||path.join(__dirname,'../.work/v110/assets'));
const newDir=path.resolve(process.env.TEST_ASSETS||path.join(__dirname,'../web'));
const origin='https://appassets.androidplatform.net/';

// 比较压缩后存入 IndexedDB 的实际图片字节，排除只有缩略图占位符的情况。
async function readNotes(page){
  return page.evaluate(async()=>{
    const rows=await new Promise((resolve,reject)=>{
      const open=indexedDB.open('hnust.notes');
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result;
        try{
          const tx=db.transaction('notes','readonly');
          const query=tx.objectStore('notes').getAll();
          tx.oncomplete=()=>resolve(query.result);
          tx.onabort=()=>reject(tx.error);
        }catch(err){reject(err)}
        finally{db.close()}
      };
    });
    return Promise.all(rows.map(async row=>({
      ...row,photos:await Promise.all(row.photos.map(async photo=>({
        type:photo.type,bytes:Array.from(new Uint8Array(await photo.arrayBuffer()))
      })))
    })));
  });
}

async function test(){
  const source=dir=>fs.readFileSync(path.join(dir,'app.js'),'utf8');
  const legacyVersion=source(oldDir).match(/安卓个人练习版 (1\.[123]\.0)/)?.[1];
  assert.ok(legacyVersion,'需要旧版 1.1.0、1.2.0 或 1.3.0 的 assets');
  const version=source(newDir).match(/const APP_VERSION='(\d+\.\d+\.\d+)'/)?.[1];
  assert.ok(version&&version!==legacyVersion,'请提供新版 assets');
  const browser=await chromium.launch({channel:'chrome'});
  try{
    let dir=oldDir;
    const errors=[],loaded=new Set();
    const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
    await context.route('**/*',route=>{
      const url=route.request().url();
      if(!url.startsWith(origin))return route.abort();
      const file=path.resolve(dir,new URL(url).pathname.slice(1));
      if(!file.startsWith(dir+path.sep)||!fs.existsSync(file)){
        errors.push('Missing asset '+url);return route.abort();
      }
      loaded.add(file);
      return route.fulfill({path:file,headers:{'Cache-Control':'no-store'}});
    });
    const p=await context.newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror',err=>errors.push(String(err)));
    const click=a=>p.locator('[data-a="'+a+'"]').first().click();
    const back=()=>p.evaluate(()=>window.appBack());
    const stem=()=>p.locator('.stem').first().textContent();
    const ids=()=>p.evaluate(()=>BANK.questions.map(q=>q.id));
    const records=()=>p.evaluate(()=>{
      const prefix='hnust.mobile.1.',out={};
      for(const k of Object.keys(localStorage))if(k.startsWith(prefix))out[k.slice(prefix.length)]=JSON.parse(localStorage[k]);
      return out;
    });
    await p.goto(origin+'index.html');
    if(legacyVersion==='1.3.0'){
      // 通过旧版正常保存流程生成带公开标记的图文笔记，只模拟成功回执，绝不连接社区服务。
      await p.evaluate(()=>{
        window.community.call=async body=>{
          if(body.op!=='publish')throw Error('unexpected old-version action');
          return {ok:true};
        };
      });
    }
    const oldIds=await ids(),cases=[];
    for(const lang of ['c','py']){
      await click('lang:'+lang);await click('seq');
      const id=(await records())['pos'+lang].id;
      const answer=await p.evaluate(id=>BANK.questions.find(q=>q.id===id).answer,id);
      const wrong=answer==='A'?'B':'A',first=await stem();
      const text=lang==='c'?'C 语言图文笔记\n    printf("%d", x);':'Python 纯文字笔记\n    print(x)';
      await click('choose:'+wrong);await click('star');await click('note:new');
      await p.fill('#noteText',text);
      if(lang==='c'){
        await p.setInputFiles('#noteFile',path.join(__dirname,'../docs/HNUST.png'));
        await p.waitForSelector('.attach img');
        if(legacyVersion==='1.3.0')await p.check('#noteShare');
      }
      await click('note:save');await p.waitForSelector('.noteCopy');
      await click('next');cases.push({lang,id,first,second:await stem(),wrong,text});
      await back();
    }
    const before=await records(),notes=await readNotes(p);
    assert.equal(notes.length,2);
    for(const {lang,id,text} of cases){
      assert.equal(before.results[id].ok,false);
      assert.ok(before.stars[id]);
      assert.equal(before['pos'+lang].i,1);
      const note=notes.find(n=>n.qid===id);
      assert.equal(note.text,text);
      assert.equal(note.photos.length,lang==='c'?1:0);
      if(lang==='c')assert.ok(note.photos[0].bytes.length>0);
      if(legacyVersion==='1.3.0'&&lang==='c')assert.equal(note.share,'public');
    }

    // 仅更换静态资源，不手工写入或恢复 localStorage 和 IndexedDB。
    loaded.clear();dir=newDir;await p.reload();
    for(const f of ['app.js','bank.js','notes.js'])assert.ok(loaded.has(path.join(newDir,f)),f);
    assert.deepEqual(await ids(),oldIds,'升级后题号或顺序变化');
    const after=await records();
    for(const [k,v] of Object.entries(before))assert.deepEqual(after[k],v,'升级改变了 '+k);
    assert.deepEqual(await readNotes(p),notes,'升级改变了图文笔记');
    for(const {lang,id,first,second,wrong,text} of cases){
      await click('lang:'+lang);await click('seq');
      assert.equal(await stem(),second,'顺序练习未回到原进度 '+lang);await back();
      await click('list:wrong');await click('fromList:0');
      assert.equal(await stem(),first,'错题关联错误 '+lang);
      await p.waitForSelector('#qNotes [data-a="note:new"]');
      assert.equal(await p.locator('#feedback,.noteItem,.notePhotos img').count(),0,'重做时提前显示答案或旧笔记');
      await click('choose:'+wrong);await p.waitForSelector('.noteCopy');
      assert.equal(await p.locator('#peerNotes,.shareState,.shareChoice').count(),0,'本机版不应显示旧版互通状态');
      assert.equal(await p.locator('.noteCopy').textContent(),text);
      assert.equal(await p.locator('.notePhotos img').count(),lang==='c'?1:0);
      if(lang==='c'){
        await p.locator('.notePhotos button').click();
        await p.waitForFunction(()=>document.querySelector('.photoCanvas img')?.naturalWidth>0);
        await back();
      }
      assert.equal((await records()).results[id].tries,before.results[id].tries+1,'旧答题次数未延续');
      await back();await back();
    }
    const end=await records();
    for(const key of ['stars','posc','pospy'])assert.deepEqual(end[key],before[key],key);
    assert.deepEqual(await readNotes(p),notes,'重做错题改写了旧笔记');
    assert.deepEqual(errors,[]);
    console.log('PASS '+legacyVersion+' -> '+version+' | '+oldIds.length+' question IDs, C/Python progress, wrong answers, retries, stars, text and photo bytes, hidden notes, full-size preview');
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
