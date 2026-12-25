'use strict';
function createLearning({community:c,subject,btn,ib}){
 const tiers={high:'高',medium:'中',low:'低'};
 const group=key=>key==='fragile'||Object.prototype.hasOwnProperty.call(tiers,key);
 const $=id=>document.getElementById(id);
 function ids(mode){
  const rate=q=>{const v=c.stats(q.id);return v?v.correct/v.total:2};
  return subject().filter(q=>mode==='fragile'?c.fragile(q.id):c.level(q)===tiers[mode])
   .sort((a,b)=>rate(a)-rate(b)).map(q=>q.id);
 }
 function hint(){
  if(c.pending())return (c.enabled()?'开启待同步':'本机已关闭，线上隐藏待确认')+' · 联网后点此重试';
  if(!c.enabled())return '已关闭，不再共享笔记和统计。重新开启后恢复。';
  if(c.queued())return '有 '+c.queued()+' 道题的统计待同步，点此重试';
  return '只公开你勾选的笔记，按匿名设备统计题号和对错。';
 }
 function panel(info,failed=false){
  let rank='',detail='';
  if(failed){rank='暂时无法获取统计';detail='可继续离线练习'}
  else if(!info){rank='正在获取答题统计…'}
  else if(info.total<10||info.peers<3){
   rank=info.total<10?'再答 '+(10-info.total)+' 道不同的题参与排名':'等待更多同学参与';
   detail=info.total<10?'本科目已同步 '+info.total+' 道题':'还需 '+(3-info.peers)+' 位同学达到 10 题';
  }else{
   rank='超越 <strong>'+c.percent(info.below,info.peers)+'</strong> 的同学';
   detail='已同步正确率 '+c.percent(info.correct,info.total)+' · 其他参与者 '+info.peers+' 位';
  }
  const counts={高:0,中:0,低:0};
  let missed=0;
  for(const q of subject()){counts[c.level(q)]++;if(c.fragile(q.id))missed++}
  return (c.enabled()?`<div class="rankSummary"><div><b>${rank}</b><small>${detail}</small></div>${ib('syncStats','repeat','刷新统计')}</div>`:'')+
   `<div class="tierGrid">${Object.entries(tiers).map(([k,title])=>btn('list:'+k,'<strong>'+counts[title]+'</strong><small>'+title+'难度</small>',k)).join('')}</div>
   ${c.enabled()?btn('list:fragile',icon('wrong',18)+'<b>大家的易错题</b><small>'+(info?missed+' 题':'—')+'</small>'+icon('next',15),'missList'):''}
   <details class="rankGuide"><summary>难度和排名怎么算</summary>
   <p>每台设备每题只计最近一次作答。少于 5 人时采用题库难度。满 5 人后，正确率低于 60% 为高难度和易错题，60% 至不足 85% 为中难度，85% 及以上为低难度。</p>
   <p>按科目比较开启互通后同步的正确率。每台设备至少完成 10 道不同的题，且有 3 位其他参与者才显示排名。同分不算超越。自评题也参与，结果仅供参考。</p>
   <p>关闭互通后，联网同步会隐藏已公开笔记并停止参与统计。重新开启后恢复。卸载前请先撤回不想保留的公开笔记。</p></details>`;
 }
 function card(){
  return `<section class="card sharing">
   ${btn('toggleCommunity','<b>笔记互通</b><i aria-hidden="true"></i>','shareToggle','role="switch" aria-checked="'+c.enabled()+'"')}
   ${btn('syncPrivacy',hint(),'privacyNote','id="visibilityHint"')}
   <div id="learning">${panel()}</div></section>`;
 }
 let ticket=0;
 async function load(lang){
  const root=$('learning'),current=++ticket;
  if(!root||!c.enabled())return;
  let data;
  try{data=await c.summary(lang)}catch{}
  if(current!==ticket||!root.isConnected||!c.enabled())return;
  const open=root.querySelector('details').open;
  root.innerHTML=panel(data,!data);root.querySelector('details').open=open;
 }
 window.addEventListener('communityStatus',()=>{
  const label=$('visibilityHint');if(label)label.textContent=hint();
 });
 return {card,group,ids,load};
}
