'use strict';
// 使用实际页面和社区模块，仅在浏览器中模拟 Android WebChromeClient。common.cjs 会拦截非本地资源。
require('./common.cjs')(async({p,click,back,layout,assert})=>{
 p.setDefaultTimeout(6500);
 const original=await p.evaluate(()=>{
  const id=BANK.questions[BANK.questions.length-1].id;
  localStorage.setItem('hnust.mobile.1.results',JSON.stringify({[id]:{ok:true,at:1,tries:1}}));
  return id;
 });
 await p.addInitScript(()=>{
  Object.defineProperty(navigator,'userAgent',{value:navigator.userAgent+' HNUST/Android'});
  const f=window.mockStats={
   requests:[],offline:sessionStorage.offline==='1',inFlight:0,rank:{total:9,correct:8,peers:3,below:0}
  };
  f.samples=lang=>{
   const qs=BANK.questions.filter(q=>q.lang===lang&&q.options.length&&q.difficulty!=='较难');
   // 少于 5 人应回退题库难度。其余样本验证 60% 和 85% 两侧的分组。
   return [[4,0],[5,2],[100,59],[5,3],[100,84],[20,17]].map(([total,correct],i)=>({qid:qs[i].id,total,correct}));
  };
  window.prompt=(label,payload)=>{
   if(label!=='hnust:community')throw Error('Unexpected native prompt: '+label);
   const packet=JSON.parse(payload),{id,body}=packet;
   if(!Number.isSafeInteger(id)||Object.keys(packet).sort().join()!=='body,id')throw Error('Invalid request envelope');
   f.requests.push(body);
   let reply;
   switch(body.op){
    case 'question':{
     const q=f.samples('c').find(q=>q.qid===body.qid);
     reply={notes:[],more:false,total:q?q.total:5,correct:q?q.correct:2};
     break;
    }
    case 'summary':reply={...f.rank,questions:f.samples(body.lang)};break;
    case 'privacy':case 'record':reply={ok:true};break;
    default:throw Error('Unexpected community operation: '+body.op);
   }
   const offline=f.offline;
   f.inFlight++;
   const respond=()=>{
    f.inFlight--;
    const data=JSON.stringify(reply);
    window.onCommunityResult(id,offline?0:200,offline?'':btoa(String.fromCharCode(...new TextEncoder().encode(data))));
   };
   if(body.op==='summary'&&f.delayNext){
    f.delayNext=false;
    reply.questions=reply.questions.map(q=>({...q,correct:q.total}));
    f.release=respond;
   }else setTimeout(respond,10);
   return 'ok';
  };
 });
 await p.reload();
 const records=()=>p.evaluate(()=>mockStats.requests.filter(r=>r.op==='record'));
 const requests=()=>p.evaluate(()=>mockStats.requests);
 const current=()=>p.locator('[data-metric]').getAttribute('data-metric');
 const waitSync=()=>p.waitForFunction(()=>!mockStats.inFlight&&!community.queued()&&!community.pending());
 const text=sel=>p.locator(sel).first().textContent();
 const waitForText=(sel,s)=>p.waitForFunction(([target,value])=>document.querySelector(target)?.textContent.includes(value),[sel,s]);
 const rank=async info=>{await p.evaluate(o=>{mockStats.rank=o},info);await click('syncStats')};
 const offline=on=>p.evaluate(v=>{mockStats.offline=v;sessionStorage.offline=v?'1':'0'},on);
 const checkRequests=async()=>{
  const ids=new Set(await p.evaluate(()=>BANK.questions.map(q=>q.id)));
  for(const req of await requests()){
   switch(req.op){
    case 'record':
     assert.deepEqual(Object.keys(req).sort(),['items','op']);
     assert(req.items.length>=1&&req.items.length<=100);
     for(const row of req.items){
      assert.deepEqual(Object.keys(row).sort(),['ok','qid']);
      assert(ids.has(row.qid));assert.equal(typeof row.ok,'boolean');
      assert.notEqual(row.qid,original,'历史数据不应补传');
     }
     break;
    case 'question':assert(ids.has(req.qid));assert.deepEqual(req,{op:'question',qid:req.qid,offset:0});break;
    case 'summary':assert(['c','py'].includes(req.lang));assert.deepEqual(req,{op:'summary',lang:req.lang});break;
    case 'privacy':assert.equal(typeof req.enabled,'boolean');assert.deepEqual(req,{op:'privacy',enabled:req.enabled});break;
    default:assert.fail('unexpected payload');
   }
  }
 };
 // 没有提交过的题目不请求共享笔记，查看答案后需完成自评才上报。
 await click('seq');
 const first=await current();
 assert.deepEqual(await requests(),[]);
 await click('reveal');assert.deepEqual(await requests(),[]);
 await click('grade:0');await p.waitForSelector('#accuracy');await waitSync();
 assert.deepEqual((await records())[0],{op:'record',items:[{qid:first,ok:false}]});
 assert.match(await text('#accuracy'),/本题正确率/);
 await click('grade:1');await waitSync();await click('grade:1');
 assert.equal((await records()).length,2);
 assert.deepEqual((await records())[1].items,[{qid:first,ok:true}]);
 await click('again');assert(!await p.locator('#accuracy').isVisible());await back();
 await click('type:2');
 const fill=await current();
 await p.fill('[data-field="0"]','只应保存在本机的填空内容');
 await click('submit');await waitSync();await back();
 assert.deepEqual((await records()).at(-1).items,[{qid:fill,ok:false}]);
 // 模考仅提交已经选择的题。先模拟一次本机写入失败，保证没有提前上报。
 const before=(await requests()).length;
 await click('exam');await click('number:0');await click('begin');
 const [q1,q2]=await p.evaluate(()=>JSON.parse(localStorage.getItem('hnust.mobile.1.examc')).ids.slice(0,2)
  .map(id=>{const q=BANK.questions.find(item=>item.id===id);return {id,answer:q.answer}}));
 await click('choose:'+q1.answer);await click('next');await click('choose:'+(q2.answer==='A'?'B':'A'));
 assert.equal((await requests()).length,before);
 await click('hand');
 await p.evaluate(()=>{
  const previous=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){
   if(key==='hnust.mobile.1.results'){
    Storage.prototype.setItem=previous;
    throw new DOMException('test','QuotaExceededError');
   }
   return previous.call(this,key,value);
  };
 });
 await click('send');assert.equal((await requests()).length,before);assert.equal(await p.locator('.report').count(),0);
 await click('hand');await click('send');await p.waitForSelector('.report');await waitSync();
 assert.deepEqual((await requests()).slice(before),[{op:'record',items:[{qid:q1.id,ok:true},{qid:q2.id,ok:false}]}]);
 await back();
 // 个人排名限同一科目至少 10 道题，其他有效参与者至少 3 人。
 await click('tab:3');await waitForText('.rankSummary','再答 1 道');
 assert.equal(await p.locator('.shareToggle').getAttribute('aria-checked'),'true');
 await rank({total:10,correct:8,peers:2,below:2});await waitForText('.rankSummary','等待更多同学');
 await rank({total:10,correct:8,peers:3,below:2});await waitForText('.rankSummary','66.7%');
 assert.match(await text('.rankSummary'),/已同步正确率 80%/);
 assert.match(await text('.missList'),/2 题/);
 await p.setViewportSize({width:320,height:568});await layout('rank panel');
 const samples=await p.evaluate(()=>mockStats.samples('c').map(({qid})=>{
  const q=BANK.questions.find(q=>q.id===qid);
  return {qid,defaultTier:q.difficulty==='中等'?'中':'低',tier:community.level(q),fragile:community.fragile(qid)};
 }));
 assert.deepEqual(samples.map(s=>s.tier),[samples[0].defaultTier,'高','高','中','中','低']);
 assert.deepEqual(samples.map(s=>s.fragile),[false,true,true,false,false,false]);
 const tiers=await p.locator('.tierGrid strong').allTextContents();
 assert.equal(tiers.map(Number).reduce((a,b)=>a+b,0),await p.evaluate(()=>BANK.questions.filter(q=>q.lang==='c').length));
 await click('list:fragile');
 assert.deepEqual(await p.locator('.recordRate').allTextContents(),['高难度 · 正确率 40% · 易错题','高难度 · 正确率 59% · 易错题']);
 await click('fromList:0');assert.equal(await current(),samples[1].qid);
 await click('choose:A');await waitForText('#accuracy','40%');await layout('accuracy panel');
 assert.match(await text('.difficulty'),/高难度.*易错题/);
 await back();await back();await waitForText('.rankSummary','66.7%');
 await click('lang:py');await waitForText('.rankSummary','66.7%');
 assert.deepEqual((await requests()).at(-1),{op:'summary',lang:'py'});
 await click('list:fragile');await click('fromList:0');assert.match(await current(),/^PY-/);
 await back();await back();await click('lang:c');await waitForText('.rankSummary','66.7%');
 // 离线同题多次提交只保留最近一次判定。模拟重启后手动重试，不补传旧版数据。
 await click('tab:0');await offline(true);await click('seq');
 const retryId=await current();
 const answer=await p.evaluate(id=>BANK.questions.find(q=>q.id===id).answer,retryId);
 await click('choose:'+(answer==='A'?'B':'A'));await waitForText('#peerNotes','加载失败');
 await click('again');await click('choose:'+answer);await waitForText('#peerNotes','加载失败');
 assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('hnust.community.1')).queue),{[retryId]:true});
 await back();await click('tab:3');await waitForText('#visibilityHint','1 道题的统计待同步');
 await waitForText('.rankSummary','可继续离线练习');await checkRequests();
 await p.reload();await click('tab:3');await waitForText('.rankSummary','可继续离线练习');
 assert.equal(await p.evaluate(()=>community.queued()),1);
 await offline(false);
 const start=(await records()).length;
 await click('syncPrivacy');await waitSync();await waitForText('.rankSummary','再答 1 道');
 assert.deepEqual((await records()).slice(start),[{op:'record',items:[{qid:retryId,ok:true}]}]);
 assert.equal(await p.evaluate(()=>community.queued()),0);
 // 关闭互通即停止读取、上报并丢弃待发送队列。隐私状态可以独立重试。
 await click('tab:0');await offline(true);await click('seq');await click('choose:A');await waitForText('#peerNotes','加载失败');
 await back();await click('tab:3');await waitForText('.rankSummary','可继续离线练习');
 await click('toggleCommunity');await waitForText('#visibilityHint','线上隐藏待确认');
 assert.equal(await p.locator('.shareToggle').getAttribute('aria-checked'),'false');
 assert.equal(await p.evaluate(()=>community.queued()),0);
 assert.equal(await p.locator('.missList,.rankSummary').count(),0);
 await p.waitForFunction(()=>!mockStats.inFlight);
 assert.deepEqual((await requests()).at(-1),{op:'privacy',enabled:false});
 const closed=(await requests()).length;
 await click('tab:0');await click('seq');await click('choose:A');
 assert(!await p.locator('#accuracy').isVisible());assert(!await p.locator('#peerNotes').isVisible());
 await back();await click('tab:3');assert.equal((await requests()).length,closed);
 await offline(false);await click('syncPrivacy');await waitSync();await waitForText('#visibilityHint','已关闭，不再共享');
 assert.deepEqual((await requests()).slice(closed),[{op:'privacy',enabled:false}]);
 await checkRequests();await p.reload();await click('tab:3');assert.deepEqual(await requests(),[]);
 assert.equal(await p.locator('.shareToggle').getAttribute('aria-checked'),'false');
 await click('toggleCommunity');await waitForText('.rankSummary','再答 1 道');
 assert.deepEqual(await requests(),[{op:'privacy',enabled:true},{op:'summary',lang:'c'}]);
 // 超过 100 道时分批发送，首批在途期间改判的题目必须再同步最新结果。
 const sequence=await p.evaluate(()=>{
  const ids=BANK.questions.filter(q=>q.lang==='c').slice(0,101).map(q=>q.id);
  community.record(ids.map(qid=>({qid,ok:false,draft:'不应进入请求'})));
  community.record([{qid:ids[0],ok:true},{qid:'UNKNOWN',ok:true},{qid:ids[1],ok:1}]);
  return ids;
 });
 await waitSync();
 const batches=await records();
 assert.deepEqual(batches.map(r=>r.items.length),[100,2]);
 assert.deepEqual(batches[1].items,[{qid:sequence[0],ok:true},{qid:sequence[100],ok:false}]);
 await checkRequests();
 // 两次刷新倒序返回时，排行榜和实际列表必须始终引用同一批最新样本。
 await p.evaluate(()=>{mockStats.delayNext=true});
 await click('syncStats');await p.waitForFunction(()=>!!mockStats.release);
 await rank({total:10,correct:8,peers:4,below:3});await waitForText('.rankSummary','75%');
 await p.evaluate(()=>mockStats.release());await waitSync();
 assert.match(await text('.rankSummary'),/75%/);
 assert.match(await text('.missList'),/2 题/);
 await click('list:fragile');
 assert.equal(await p.locator('.recordRate').count(),2,'慢请求覆盖了最新的题目统计');
 console.log('PASS minimal answer payloads, exams, tier boundaries, miss list, ranking, offline retries and sharing opt-out');
});
