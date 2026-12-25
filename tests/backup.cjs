'use strict';
// 使用真实离线页面和模拟的安卓文档选择器。测试数据只写入 Playwright 的临时浏览器。
const path=require('node:path'),{createHash}=require('node:crypto');
require('./common.cjs')(async({p,click,back,assert,layout})=>{
 p.setDefaultTimeout(10000);
 const prefix='hnust.mobile.1.';
 const show=selector=>p.locator(selector).first().waitFor({state:'visible'});
 const home=async()=>{await click('tab:3');await click('backup');await show('#backupTitle')};
 const file=async(content,name='练习记录.hnust')=>{
  const chooser=p.waitForEvent('filechooser');
  await click('backup:import');
  const input=await chooser;
  assert.equal(input.isMultiple(),false);
  assert.equal(await input.element().getAttribute('accept'),null);
  await input.setFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(content)});
 };
 const fail=async(content,name)=>{await file(content,name);await show('.backupError')};
 const storage=()=>p.evaluate(()=>({...localStorage}));
 const database=()=>p.evaluate(async()=>{
  const notes=await new Promise((resolve,reject)=>{
   const req=indexedDB.open('hnust.notes',1);
   req.onerror=()=>reject(req.error);
   req.onsuccess=()=>{
    const db=req.result;
    const get=db.transaction('notes').objectStore('notes').getAll();
    get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error);db.close();
   };
  });
  const out=[];
  for(const note of notes){
   const photos=[];
   for(const blob of note.photos)photos.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))));
   out.push({qid:note.qid,at:note.at,text:note.text,photos});
  }
  return out;
 });
 const other=await p.evaluate(()=>BANK.questions.find(q=>q.lang==='py'&&q.type==='程序设计').id);
 await click('seq');
 const id=await p.evaluate(()=>JSON.parse(localStorage['hnust.mobile.1.posc']).id);
 await click('choose:A');await click('star');
 await click('note:new');
 const note='图文笔记 😀\n<img src=x onerror="window.bad=true">';
 await p.fill('#noteText',note);
 await p.setInputFiles('#noteFile',path.join(__dirname,'../docs/HNUST.png'));
 await show('.attach img');await click('note:save');await show('.noteCopy');
 await click('next');await back();
 await click('exam');await click('number:0');await click('begin');await click('choose:B');
 await click('hand');await click('send');await show('.report');await back();
 await p.evaluate(({prefix,id,other})=>{
  const set=(k,v)=>localStorage.setItem(prefix+k,JSON.stringify(v));
  const results=JSON.parse(localStorage[prefix+'results']);
  results[id]={ok:false,tries:3,at:1750000001000,stage:0,due:'2026-12-30',mistakes:2};
  results[other]={ok:true,tries:1,at:1750000002000};
  set('results',results);set('targetc',20);set('targetpy',30);
  set('daily',{'2026-12-29':{[id]:false,[other]:true}});
  set('pref',{lang:'c',size:1,theme:'dark',wrap:true,focus:false});
  set('labpy',{code:'print("Python")\n#'+ '🎓'.repeat(16000),stdin:'7'});
  set('labc',{code:'😀'.repeat(16000),stdin:'📚'.repeat(16000)});
  set('scratch:'+other,{code:'print(3)',stdin:'',checked:false});
  set('lastpy',{title:'随机练习',key:'random',i:0,ids:[other],answers:{},transient:true});
  set('lastc',{title:'模考错题重练',key:'review',i:0,ids:[id],answers:{},transient:true});
  set('notAllowed',{data:'不导出此键'});
  localStorage.setItem('hnust.community.1','不可导出');
  window.events=[];window.chunks=[];
  window.prompt=(key,command)=>{
   if(key!=='hnust:backup')throw Error('unexpected native call');
   const kind=command.split(':',1)[0];
   window.events.push(kind);
   if(kind==='write')window.chunks.push(command.slice(6));
   const answer=window.rejectWrite&&kind==='write'?'error':window.cancel&&kind==='begin'?'cancel':
    {begin:'ready',write:'next',end:'done',abort:'cancel'}[kind];
   setTimeout(()=>window.onBackupResult(answer),0);
   return 'ok';
  };
 },{prefix,id,other});
 const before=await storage(),originalNotes=await database();
 assert.equal(originalNotes.length,1);
 await home();await layout('backup open');
 await p.evaluate(()=>window.cancel=true);await click('backup:export');await show('.backupError');
 await p.evaluate(()=>{window.cancel=false;window.rejectWrite=true});await click('backup:export');await show('.backupError');
 assert.deepEqual(await p.evaluate(()=>window.events),['begin','begin','write','abort']);
 await p.evaluate(()=>{window.events=[];window.chunks=[];window.rejectWrite=false});
 await click('backup:export');await show('.backupSuccess');
 const {events,chunks}=await p.evaluate(()=>({events:window.events,chunks:window.chunks}));
 assert.equal(events[0],'begin');assert.equal(events.at(-1),'end');assert.ok(chunks.length>=3);
 assert.ok(chunks.every(chunk=>chunk.length>0&&chunk.length<=48000&&!/[\ud800-\udbff]$/.test(chunk)));
 const content=chunks.join(''),rows=content.trimEnd().split('\n'),header=JSON.parse(rows[0]);
 assert.ok(!content.includes('不导出此键')&&!content.includes('不可导出'));
 assert.equal(header.count,1);assert.equal(header.records.exams.length,1);
 assert.deepEqual(header.records.results[id],JSON.parse(before[prefix+'results'])[id]);
 const hash=s=>createHash('sha256').update(s).digest('hex');
 function changed(fn){
  const copy=rows.slice(0,-1),meta=JSON.parse(copy[0]);
  fn(meta,copy);copy[0]=JSON.stringify(meta);
  return copy.join('\n')+'\nSHA256 '+hash(copy.map(hash).join(''))+'\n';
 }
 assert.equal(changed(()=>{}),content);
 await fail(content,'备份.txt');
 await fail(content.slice(0,-55));
 await fail(content.replace('图文笔记','替换文字'));
 await fail(changed(meta=>meta.records.evil={html:'<script>window.bad=true</script>'}));
 await fail(changed(meta=>meta.records.lastpy.ids=['__proto__']));
 await fail(changed(meta=>meta.records.results[id].tries='1'));
 await fail(changed(meta=>meta.records.pref.theme='<img src=x>'));
 await fail(changed(meta=>meta.records.exams[0].ids[0]='untrusted'));
 await fail(changed((meta,copy)=>copy[2]='data:image/jpeg;base64,AAAA'));
 assert.deepEqual(await storage(),before);assert.deepEqual(await database(),originalNotes);
 await back();
 // 只在测试上下文模拟一部已有少量本地记录的手机。
 await p.evaluate(async({prefix,id})=>{
  localStorage.clear();
  localStorage.setItem(prefix+'results',JSON.stringify({[id]:{ok:true,tries:99,at:1700000000000}}));
  localStorage.setItem(prefix+'targetc','50');
  localStorage.setItem(prefix+'daily',JSON.stringify({'2026-12-29':{[id]:true}}));
  await new Promise((resolve,reject)=>{
   const req=indexedDB.open('hnust.notes',1);
   req.onsuccess=()=>{
    const db=req.result,tx=db.transaction('notes','readwrite'),store=tx.objectStore('notes');
    store.clear();store.add({text:'手机原有笔记',qid:id,at:1700000000000,photos:[]});
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);db.close();
   };
  });
 },{prefix,id});
 await p.reload();await home();
 const target=await storage(),myNotes=await database();
 const confirm=()=>show('[data-a="backup:confirm"]');
 await file(content);await confirm();await layout('backup preview');
 await click('backup:cancel');assert.deepEqual(await storage(),target);assert.deepEqual(await database(),myNotes);
 for(const failure of ['local','indexed']){
  await file(content);await confirm();
  await p.evaluate(failure=>{
   if(failure==='local'){
    const original=Storage.prototype.setItem;let writes=0;
    Storage.prototype.setItem=function(k,v){
     if(++writes===2){Storage.prototype.setItem=original;throw new DOMException('full','QuotaExceededError')}
     return original.call(this,k,v);
    };
   }else{
    const add=IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add=function(...args){
     IDBObjectStore.prototype.add=add;
     const req=add.apply(this,args);this.transaction.abort();return req;
    };
   }
  },failure);
  await click('backup:confirm');await show('.backupError');
  assert.deepEqual(await storage(),target,failure);assert.deepEqual(await database(),myNotes,failure);
 }
 await p.setViewportSize({width:320,height:480});
 await file(content);await confirm();await layout('backup narrow');
 await Promise.all([p.waitForEvent('load'),click('backup:confirm')]);
 const merged=await storage(),notes=await database();
 assert.equal(notes.length,2);assert.deepEqual(notes[0],myNotes[0]);assert.deepEqual(notes[1],originalNotes[0]);
 const read=k=>JSON.parse(merged[prefix+k]);
 assert.equal(read('results')[id].tries,99);assert.equal(read('results')[other].ok,true);
 assert.equal(read('targetc'),50);assert.equal(read('targetpy'),30);
 assert.deepEqual(read('daily')['2026-12-29'],{[id]:true,[other]:true});
 for(const key of ['posc','stars','pref','labc','labpy','exams','scratch:'+other])assert.deepEqual(read(key),JSON.parse(before[prefix+key]),key);
 assert.equal(merged[prefix+'notAllowed'],undefined);
 await home();await file(content);await show('.backupSuccess');
 assert.deepEqual(await database(),notes);assert.deepEqual(await storage(),merged);
 await back();await click('notebook');await click('noted:0');await show('.notePhotos img');
 assert.equal(await p.locator('.noteCopy img').count(),0);assert.ok(!await p.evaluate(()=>window.bad));
 // 若另一科模考在预览时到期，应先完成合并，页面刷新后再按截止时间结算。
 await p.evaluate(()=>localStorage.clear());
 await p.reload();await click('lang:py');await click('exam');await click('number:0');await click('begin');
 await click('choose:A');await back();await click('leave');await home();
 await file(content);await confirm();
 await p.evaluate(prefix=>{
  const key=prefix+'exampy',exam=JSON.parse(localStorage[key]);
  exam.start=Date.now()-1800001;exam.deadline=Date.now()-1;
  localStorage[key]=JSON.stringify(exam);
  document.dispatchEvent(new Event('visibilitychange'));
 },prefix);
 assert.ok((await storage())[prefix+'exampy']);
 await Promise.all([p.waitForEvent('load'),click('backup:confirm')]);
 await p.waitForFunction(prefix=>!localStorage[prefix+'exampy'],prefix);
 const finished=await storage(),reports=JSON.parse(finished[prefix+'exams']);
 assert.equal(reports.length,2);assert.equal(reports[0].lang,'py');assert.equal(reports[1].lang,'c');
 assert.deepEqual(JSON.parse(finished[prefix+'results'])[id],header.records.results[id]);
 assert.deepEqual(await database(),notes);
 console.log('PASS local export, chunks, checksum, corrupt input, conflict preview, storage rollback, JPEG and duplicate import');
});
