'use strict';
// 用隔离浏览器和本地模拟服务验证逐条授权、网络中断、图片压缩和题目切换。
require('./common.cjs')(async({p,click,back,assert,layout,shot})=>{
 p.setDefaultTimeout(9000);
 await p.evaluate(()=>{
  const canvas=document.createElement('canvas');
  canvas.width=720;canvas.height=600;
  const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(canvas.width,canvas.height);
  for(let i=0;i<pixels.data.length;i+=4){
   pixels.data[i]=Math.random()*255;pixels.data[i+1]=Math.random()*255;
   pixels.data[i+2]=Math.random()*255;pixels.data[i+3]=255;
  }
  ctx.putImageData(pixels,0,0);
  const photo=canvas.toDataURL('image/jpeg',.88);
  const rows=Array.from({length:7},(_,i)=>({id:10+i,text:'想法 '+i,photoCount:0,likes:8-i,liked:false}));
  rows[2].text='<b>循环的边界</b>';rows[2].photoCount=1;
  const f=window.peerTest={enabled:false,mode:'ok',events:[],fail:'',online:{},canvas};
  const data=offset=>({total:9,correct:6,notes:rows.slice(offset,offset+6),more:offset===0});
  window.community={...window.community,
   enabled:()=>f.enabled,pending:()=>!!f.pending,
   mountQuestion(qid,cb){
    f.events.push({op:'mount',qid});
    if(f.mode==='delay')f.deliver=()=>cb(data(0));
    else if(f.mode==='fail')cb(null);
    else if(f.mode==='empty')cb({notes:[],more:false});
    else cb(data(0));
   },
   clearQuestion(){f.events.push({op:'clear'})},
   async call(req){
    const {op,id,liked,key,photos=[],offset,qid}=req;
    const e={op,id,key,offset,qid,liked};
    f.events.push(e);
    if(f.fail===op){f.fail='';throw Object.assign(Error('request failed'),{code:f.code||'offline'})}
    switch(op){
     case 'question':return data(offset);
     case 'photos':return {photos:[photo]};
     case 'like':return {liked,likes:liked?11:6};
     case 'remove':delete f.online[key];return {ok:true};
     case 'publish':{
      e.photoCount=photos.length;
      e.dataSize=photos.join('').length;
      e.jpeg=photos.every(v=>v.startsWith('data:image/jpeg;base64,'));
      f.online[key]=req.text;
      return {ok:true};
     }
     default:throw Error('unexpected request');
    }
   }
  };
 });
 const loc=s=>p.locator(s).first();
 const wait=sel=>loc(sel).waitFor({state:'visible'});
 const gone=sel=>loc(sel).waitFor({state:'detached'});
 const set=fields=>p.evaluate(o=>Object.assign(window.peerTest,o)&&true,fields);
 const log=op=>p.evaluate(k=>peerTest.events.filter(e=>e.op===k),op);
 const save=async()=>{await click('note:save');await gone('#noteText')};
 const check=async()=>{await p.check('#noteShare');assert(await loc('#noteShare').isChecked())};
 const status=async value=>p.waitForFunction(s=>[...document.querySelectorAll('.shareState')].some(n=>n.textContent===s),value);
 const warning=async value=>p.waitForFunction(s=>document.querySelector('.noteError').textContent.includes(s),value);
 const count=async n=>p.waitForFunction(n=>document.querySelectorAll('.peerItem').length===n,n);
 const hidden=async()=>{
  assert.equal(await p.locator('.peerItem,.noteItem,.noteCopy,.peerCopy').count(),0);
  assert(!await loc('#peerNotes').isVisible());
 };
 const edit=()=>loc('[data-a^="note:edit:"]').click();
 // 模拟互通关闭时保存的本机旧记录，答题前不读取自己或他人的内容。
 await click('seq');await click('note:new');assert(await loc('#noteShare').isDisabled());
 await p.fill('#noteText','本机笔记');await save();await hidden();
 await set({enabled:true,mode:'delay'});await click('choose:A');await wait('.noteItem');
 assert.equal((await log('publish')).length,0);
 const qid=(await log('mount'))[0].qid;
 await click('again');await p.evaluate(()=>peerTest.deliver());await hidden();
 await click('reveal');await hidden();assert.equal((await log('mount')).length,1);
 await set({mode:'fail'});await click('grade:1');await wait('[data-a="note:more"]');
 await click('note:more');await count(6);
 assert.equal(await loc('.peerCopy').textContent(),'想法 0');
 assert.equal(await p.locator('.peerCopy b').count(),0);
 assert.equal((await log('publish')).length,0);
 await click('note:like:12');assert.equal(await loc('.peerItem').getAttribute('data-peer'),'12');
 assert.equal(await loc('.peerLike').getAttribute('aria-pressed'),'true');
 await click('note:like:12');assert.equal(await loc('.peerItem').getAttribute('data-peer'),'10');
 assert.deepEqual((await log('like')).map(e=>e.liked),[true,false]);
 await set({fail:'question'});await click('note:more');await count(6);
 await click('note:more');await count(7);
 assert.deepEqual((await log('question')).map(e=>e.offset),[0,6,6]);
 await set({fail:'photos'});await click('note:photos:12');
 assert.match(await loc('.peerPhotos').textContent(),/重试/);
 await click('note:photos:12');await wait('.photoCanvas img');await back();
 await click('note:peerPhoto:12:0');await wait('.photoCanvas img');await back();
 await p.setViewportSize({width:320,height:568});await layout('peer list');
 await loc('#peerNotes').scrollIntoViewIfNeeded();await shot('peerList');
 // 首次公开需要逐条授权。原图保留在设备，公开副本符合总大小限制。
 await edit();assert(!await loc('#noteShare').isChecked());await check();
 await p.fill('#noteText','本机笔记的公开版');
 for(let i=1;i<=6;i++){
  await p.evaluate(async()=>{
   const file=await new Promise(resolve=>peerTest.canvas.toBlob(resolve,'image/jpeg',.92));
   const files=new DataTransfer();files.items.add(new File([file],'sample.jpg',{type:'image/jpeg'}));
   const input=document.querySelector('#noteFile');input.files=files.files;
   input.dispatchEvent(new Event('change'));
  });
  await p.waitForFunction(i=>document.querySelectorAll('.attach').length===i&&!document.querySelector('[data-a="note:save"]').disabled,i);
 }
 await layout('sharing editor');await shot('peerEdit');
 await set({fail:'publish'});await click('note:save');await warning('公开状态未确认');
 await back();await gone('#noteText');await status('公开待确认');
 assert.equal(await p.locator('.noteItem').count(),1);
 assert.equal(await p.locator('.noteItem img').count(),6);
 await edit();await save();await status('已公开');
 let uploads=await log('publish');
 assert.equal(uploads.length,2);
 const last=uploads[1];
 assert.equal(last.qid,qid);assert.equal(last.key,uploads[0].key);
 assert.equal(last.photoCount,6);assert(last.jpeg&&last.dataSize>0&&last.dataSize<=600000);
 assert.equal(await p.locator('.noteItem').count(),1);
 await edit();assert(await loc('#noteShare').isChecked());
 for(let i=5;i>=0;i--)await click('note:remove:'+i);
 await p.fill('#noteText','仅更新这条公开内容');await save();await status('已公开');
 assert.deepEqual(await p.evaluate(()=>Object.values(peerTest.online)),['仅更新这条公开内容']);
 await edit();await p.uncheck('#noteShare');await set({fail:'remove'});
 await click('note:save');await warning('未能确认撤回');await back();await status('待撤回');
 await edit();await save();await status('仅本机');
 assert.deepEqual(await p.evaluate(()=>peerTest.online),{});
 // 关闭互通后仍可撤回，离线删除必须保留本地关联信息才能继续重试。
 await edit();await check();await save();await status('已公开');
 await set({enabled:false,pending:true});await p.evaluate(()=>window.dispatchEvent(new Event('communityStatus')));
 await status('隐藏待确认');assert(!await loc('#peerNotes').isVisible());
 await set({pending:false});await p.evaluate(()=>window.dispatchEvent(new Event('communityStatus')));
 await status('已隐藏');await edit();assert(await loc('#noteShare').isDisabled());
 await save();await status('仅本机');assert.deepEqual(await p.evaluate(()=>peerTest.online),{});
 await set({enabled:true,fail:'publish',code:'quota'});await edit();await check();await click('note:save');
 await warning('公开空间已满');await set({code:''});await save();await status('已公开');
 await set({enabled:false,fail:'remove'});await edit();await click('note:delete');await click('note:erase');
 await warning('已保留本机笔记');await back();await wait('.noteItem');
 await edit();await click('note:delete');await click('note:erase');await gone('.noteItem');
 assert.deepEqual(await p.evaluate(()=>peerTest.online),{});
 const published=(await log('publish')).length;
 await set({enabled:true,mode:'empty'});
 await click('again');await hidden();await click('choose:A');await wait('.peerHint');
 assert.match(await loc('.peerHint').textContent(),/没有/);
 await click('note:new');assert(!await loc('#noteShare').isChecked());await p.fill('#noteText','新笔记默认不公开');
 await save();await status('仅本机');assert.equal((await log('publish')).length,published);
 await edit();await check();await p.fill('#noteText','示'.repeat(4001));await click('note:save');await warning('4000');
 assert.equal((await log('publish')).length,published);await back();
 await p.waitForFunction(()=>document.querySelector('.noteCopy').textContent.length===4001);
 // 模考交卷后才允许请求互通内容。
 await back();await p.setViewportSize({width:390,height:844});
 const before=(await log('mount')).length;
 await set({mode:'ok'});await click('exam');await click('number:0');await click('begin');await click('choose:A');
 await hidden();assert.equal((await log('mount')).length,before);
 await click('hand');await click('send');await click('review:0');
 await count(6);assert.equal((await log('mount')).length,before+1);
 console.log('PASS shared notes, privacy, stale replies, votes, pagination, photos, withdrawal, local-only data and exams');
});
