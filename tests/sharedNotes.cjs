'use strict';
// 模拟 1.3.0 旧记录，验证离线版把不同公开状态的笔记作为普通本机笔记处理。
const path=require('node:path');
require('./common.cjs')(async({p,click,back,assert})=>{
 const hidden=async()=>assert.equal(await p.locator('.noteItem,.notePhotos img,.noteCopy').count(),0);
 const count=n=>p.waitForFunction(n=>document.querySelectorAll('.noteItem').length===n,n);
 const checkLocal=async()=>assert.equal(await p.locator('#noteShare,.shareChoice,.shareState,#peerNotes').count(),0);
 const search=term=>p.evaluate(async term=>{
  // 搜索以题号去重，不能通过 getAll 将所有笔记和原图集中在内存。
  const fail=()=>{throw Error('search must iterate with a cursor')};
  const store=IDBObjectStore.prototype,index=IDBIndex.prototype;
  const one=store.getAll,two=index.getAll;
  try{
   store.getAll=index.getAll=fail;
   const result=await localNotes.search(term);
   if(!(result instanceof Set))throw Error('expected Set<qid>');
   return [...result].sort();
  }finally{store.getAll=one;index.getAll=two}
 },term);
 // 在当前浏览器的临时数据库中保存一条含真实图片的笔记，无用户文件和远程请求。
 await click('seq');await click('choose:A');await click('note:new');await checkLocal();
 await p.fill('#noteText','数组下标 PrintF("ABC")');
 await p.setInputFiles('#noteFile',path.join(__dirname,'../docs/HNUST.png'));
 await p.waitForSelector('.attach img');await click('note:save');await count(1);
 const [qid,other]=await p.evaluate(async()=>{
  const qid=JSON.parse(localStorage.getItem('hnust.mobile.1.posc')).id;
  const other=BANK.questions.find(q=>q.lang==='py').id;
  await new Promise((resolve,reject)=>{
   const req=indexedDB.open('hnust.notes');
   req.onerror=()=>reject(req.error);
   req.onsuccess=()=>{
    const db=req.result,tx=db.transaction('notes','readwrite'),store=tx.objectStore('notes');
    tx.onabort=()=>reject(tx.error);
    tx.oncomplete=()=>{db.close();resolve()};
    const first=store.openCursor();
    first.onsuccess=()=>{
     const row=first.result.value;
     first.result.update({...row,share:'public'});
     store.add({qid,text:'数组边界 printf',photos:[],at:row.at+1,share:'pending'});
     store.add({qid,text:'临时记号',photos:[],at:row.at+2,share:'withdrawing'});
     store.add({qid:other,text:'',photos:row.photos,at:row.at+3});
    };
   };
  });
  return [qid,other];
 });
 await p.addInitScript(()=>{
  window.nativeCalls=[];
  window.prompt=label=>{nativeCalls.push(label);return null};
 });
 await p.reload();
 await p.evaluate(()=>{window.localNotes=createNotes({})});
 assert.deepEqual(await search(''),[qid,other].sort());
 assert.deepEqual(await search('    '),[qid,other].sort());
 assert.deepEqual((await p.evaluate(()=>localNotes.questionIds())).sort(),[qid,other].sort());
 assert.deepEqual(await search('  PRINTf '),[qid]);
 assert.deepEqual(await search('数组'),[qid]);
 assert.deepEqual(await search('非匹配文本'),[]);
 assert.deepEqual(await search('public'),[]);
 // 错题重做保留遮挡，解锁后预览和编辑本地图片。
 await click('list:wrong');await click('fromList:0');await hidden();
 await click('reveal');await hidden();await click('grade:1');await count(3);await checkLocal();
 await p.locator('.notePhotos button').click();
 await p.waitForFunction(()=>document.querySelector('.photoCanvas img')?.naturalWidth>0);await back();
 const edit=label=>p.locator('.noteItem').filter({hasText:label}).locator('.noteEdit').click();
 await edit('ABC');await checkLocal();
 await p.fill('#noteText','仅本地修改 SIZE_T');await click('note:save');
 await p.getByText('仅本地修改 SIZE_T',{exact:true}).waitFor();
 assert.deepEqual(await search('size_t'),[qid]);assert.deepEqual(await search('ABC'),[]);
 assert.equal(await p.locator('.noteItem .notePhotos img').count(),1);
 let left=3;
 for(const label of ['数组边界','临时记号','仅本地修改']){
  await edit(label);await checkLocal();await click('note:delete');await click('note:erase');
  await count(--left);
 }
 assert.deepEqual(await search(''),[other]);
 assert.deepEqual(await p.evaluate(()=>nativeCalls),[]);
 console.log('PASS offline editing of legacy public/pending/withdrawing notes, cursor search, photo-only notes and redo');
});
