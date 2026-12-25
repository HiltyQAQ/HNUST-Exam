'use strict';
// 网络仅由 Android 端访问固定社区地址。网页看不到安装标识，服务端也收不到本机作答内容。
(function(){
 const key='hnust.community.1', callbacks=new Map(), groups={c:new Map(),py:new Map()};
 const ua=navigator.userAgent.includes('HNUST/Android');
 const valid=new Set(window.BANK.questions.map(q=>q.id));
 const sequence={c:0,py:0};
 const empty=()=>({on:true,dirty:false,queue:{}});
 let state=empty();
 try{
  const v=JSON.parse(localStorage.getItem(key));
  if(v&&typeof v.on==='boolean'&&v.queue&&typeof v.queue==='object'){
   state.on=v.on;state.dirty=!!v.dirty;
   for(const [id,ok] of Object.entries(v.queue)){
    if(state.on&&valid.has(id)&&typeof ok==='boolean')state.queue[id]=ok;
   }
  }
 }catch{}
 const store=()=>{try{localStorage.setItem(key,JSON.stringify(state));return true}catch{return false}};
 const enabled=()=>state.on;
 const failure=code=>Object.assign(new Error(code),{code});
 let serial=Math.floor(Math.random()*1000000000),mounted=null,batch=null,privacy=null,epoch=0;
 let retryAt=0;
 function rpc(body){
  if(!ua)return Promise.reject(failure('offline'));
  return new Promise((resolve,reject)=>{
   const id=++serial;
   const timer=setTimeout(()=>{callbacks.delete(id);reject(failure('offline'))},45000);
   callbacks.set(id,{resolve,reject,timer});
   try{
    if(window.prompt('hnust:community',JSON.stringify({id,body}))==='ok')return;
   }catch{}
   callbacks.delete(id);clearTimeout(timer);reject(failure('offline'));
  });
 }
 window.onCommunityResult=(id,status,base64)=>{
  const request=callbacks.get(id);
  if(!request)return;
  callbacks.delete(id);clearTimeout(request.timer);
  try{
   if(!status||!base64)throw Error();
   const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
   const result=JSON.parse(new TextDecoder().decode(bytes));
   if(status>=200&&status<300&&result&&!result.error)request.resolve(result);
   else request.reject(failure(result.error||'unavailable'));
  }catch{request.reject(failure('offline'))}
 };
 function notify(){window.dispatchEvent(new Event('communityStatus'))}
 // 离线关闭立即在本机生效。恢复网络后优先同步可见性，旧请求不得覆盖较新的选择。
 async function syncPrivacy(){
  if(privacy)return privacy;
  if(!state.dirty)return;
  privacy=(async()=>{
   while(state.dirty){
    const change=epoch;
    await rpc({op:'privacy',enabled:enabled()});
    if(change===epoch){state.dirty=false;store()}
   }
  })().finally(()=>{privacy=null;notify()});
  return privacy;
 }
 async function call(body){
  if(body.op==='remove')return rpc(body);
  const start=epoch;
  if(!enabled())throw failure('disabled');
  if(state.dirty)await syncPrivacy();
  if(!enabled()||start!==epoch)throw failure('disabled');
  const response=await rpc(body);
  if(start!==epoch)throw failure('disabled');
  return response;
 }
 function toggle(){
  const previous=state;
  state={on:!state.on,dirty:true,queue:{}};
  if(!store()){state=previous;return false}
  epoch++;mounted=null;retryAt=0;
  groups.c.clear();groups.py.clear();
  syncPrivacy().catch(()=>{});
  return true;
 }
 // 仅排队本次版本中开启互通后新提交的对错，不扫描或上传旧版历史。
 function flush(){
  if(batch)return batch;
  if(!enabled()||!ua||!Object.keys(state.queue).length||Date.now()<retryAt)return Promise.resolve();
  const start=epoch;
  batch=(async()=>{
   while(start===epoch&&enabled()){
    const items=Object.entries(state.queue).slice(0,100).map(([qid,ok])=>({qid,ok}));
    if(!items.length)break;
    try{
     await call({op:'record',items});
     if(start!==epoch)return;
     for(const {qid,ok} of items)if(state.queue[qid]===ok)delete state.queue[qid];
     store();
    }catch{
     retryAt=Date.now()+30000;
     break;
    }
   }
  })().finally(()=>{batch=null;notify()});
  return batch;
 }
 function record(items){
  if(!enabled()||!ua)return;
  for(const item of items)if(valid.has(item.qid)&&typeof item.ok==='boolean')state.queue[item.qid]=item.ok;
  store();flush();
  if(mounted&&items.some(i=>i.qid===mounted.qid))refresh(mounted);
 }
 const langOf=id=>id.startsWith('PY-')?'py':'c';
 function normal(value){
  return value&&Number.isSafeInteger(value.total)&&value.total>0&&Number.isSafeInteger(value.correct)
   &&value.correct>=0&&value.correct<=value.total;
 }
 function update(id,item){
  const map=groups[langOf(id)];
  if(normal(item))map.set(id,{total:item.total,correct:item.correct});else map.delete(id);
 }
 function stats(id){return enabled()?groups[langOf(id)].get(id):null}
 function level(q){
  const sample=stats(q.id);
  if(sample&&sample.total>=5)return sample.correct*100<60*sample.total?'高':sample.correct*100<85*sample.total?'中':'低';
  return q.difficulty==='较难'?'高':q.difficulty==='中等'?'中':'低';
 }
 function fragile(id){const v=stats(id);return !!(v&&v.total>=5&&v.correct*100<60*v.total)}
 const percent=(n,m)=>m?(Math.round(n*1000/m)/10)+'%':'—';
 function metric(q){
  const v=stats(q.id);
  const mark=fragile(q.id)?'<span class="missTag">易错题</span>':'';
  return '<span>'+level(q)+'难度</span>'+mark+(v&&v.total>=5?'':'<small>题库</small>');
 }
 function paint(){
  const node=document.querySelector('[data-metric]');
  if(!node)return;
  const id=node.dataset.metric,q=window.BANK.questions.find(q=>q.id===id);
  if(!q)return;
  node.innerHTML=metric(q);
  const row=document.getElementById('accuracy');
  if(!row)return;
  const v=stats(id);
  row.hidden=!v;
  if(v)row.innerHTML='<span>本题正确率 <strong>'+percent(v.correct,v.total)+'</strong></span><small>'+v.correct+' / '+v.total+' 人答对'+(v.total<5?' · 样本不足':'')+'</small>';
 }
 async function refresh(target){
  const ticket=target.ticket={};
  try{
   await flush();
   if(mounted!==target||ticket!==target.ticket)return;
   const result=await call({op:'question',qid:target.qid,offset:0});
   if(mounted!==target||ticket!==target.ticket)return;
   update(target.qid,result);paint();target.callback(result);
  }catch{if(mounted===target&&ticket===target.ticket)target.callback(null)}
 }
 function mountQuestion(qid,callback){mounted={qid,callback};refresh(mounted)}
 function clearQuestion(){mounted=null}
 async function summary(lang){
  const start=epoch,ticket=++sequence[lang];
  const current=()=>start===epoch&&enabled()&&ticket===sequence[lang];
  await flush();
  if(!current())throw failure('superseded');
  const data=await call({op:'summary',lang});
  // 点击刷新或切换科目时旧请求可能较晚返回，不能用它改写难度列表。
  if(!current())throw failure('superseded');
  if(!Array.isArray(data.questions)||![data.total,data.correct,data.below,data.peers].every(n=>Number.isSafeInteger(n)&&n>=0)
    ||data.below>data.peers||data.correct>data.total)throw failure('invalid');
  groups[lang].clear();
  for(const entry of data.questions)if(valid.has(entry.qid)&&langOf(entry.qid)===lang)update(entry.qid,entry);
  return data;
 }
 function retry(){
  if(!ua||document.hidden)return;
  if(state.dirty)syncPrivacy().catch(()=>{});
  else if(enabled())flush();
 }
 window.addEventListener('online',retry);
 document.addEventListener('visibilitychange',retry);
 window.community={enabled,toggle,call,mountQuestion,clearQuestion,summary,metric,record,level,fragile,percent,stats,
  retry:()=>{retryAt=0;retry()},pending:()=>state.dirty,queued:()=>Object.keys(state.queue).length};
 if(ua){setInterval(retry,60000);retry()}
})();
