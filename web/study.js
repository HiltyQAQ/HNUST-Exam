'use strict';
// 以手机日历日为界，跨越夏令时也不按固定 24 小时换算。
function createStudy({read,save,results,byId,subject,btn,shuffle}){
 const goals=lang=>lang==='eg'?[5,10,20,30,35]:[5,10,20,30,50];
 const levels={high:'较难',medium:'中等',low:'简单'};
 const daily=read('daily',{});
 const fmt=n=>String(n).padStart(2,'0');
 function day(offset=0,at=Date.now()){
  const d=new Date(at);
  d.setDate(d.getDate()+offset);
  return d.getFullYear()+'-'+fmt(d.getMonth()+1)+'-'+fmt(d.getDate());
 }
 const mistakes=r=>r?(r.mistakes==null?Number(!r.ok):r.mistakes):0;
 function score(old,ok,at=Date.now()){
  const r={ok,at,tries:(old&&old.tries||0)+1,mistakes:mistakes(old)+Number(!ok)};
  // 答错后先等到明天。修正错误后逐级拉长间隔，提前回看不跳过复习。
  if(!ok)return {...r,stage:0,due:day(1,at)};
  if(old&&!old.ok)return {...r,stage:1,due:day(1,at)};
  if(!old||!old.due)return r;
  if(old.due>day(0,at))return {...r,stage:old.stage,due:old.due};
  if(old.stage>=3)return r;
  const stage=(old.stage||0)+1;
  return {...r,stage,due:day([0,1,3,7][stage],at)};
 }
 function mark(ids,at=Date.now()){
  if(!ids.length)return;
  const date=day(0,at),bucket=daily[date]||(daily[date]={});
  for(const id of ids)bucket[id]=results[id].ok;
  const limit=day(-29);
  for(const key of Object.keys(daily).sort().reverse().filter((k,i)=>i>=30||k<limit))delete daily[key];
  save('daily',daily);
 }
 function due(r,today){
  return r&&(r.due?r.due<=today:!r.ok);
 }
 function ids(mode){
  const qs=subject(),today=day();
  if(mode==='due'||mode==='repeat'){
   return qs.map(q=>q.id).filter(id=>mode==='due'?due(results[id],today):mistakes(results[id])>=2)
    .sort((a,b)=>mistakes(results[b])-mistakes(results[a])||results[a].at-results[b].at);
  }
  if(levels[mode])return qs.filter(q=>tier(q)===mode).map(q=>q.id);
  return null;
 }
 function tier(q){return q.difficulty===levels.high?'high':q.difficulty===levels.medium?'medium':'low'}
 function count(lang,date){return Object.keys(daily[date]||{}).filter(id=>byId[id]&&byId[id].lang===lang).length}
 function target(lang){
  // 工程图学共 35 题，每天 5 题起步，为配套的纸笔作图留时间。
  const fallback=lang==='eg'?5:20,n=read('target'+lang,fallback);
  return goals(lang).includes(n)?n:fallback;
 }
 function plan(lang){
  const date=day(),today=daily[date]||{},goal=target(lang),remaining=goal-count(lang,date);
  const missed=ids('due'),fresh=[],past=[];
  for(const q of subject()){
   if(q.id in today||due(results[q.id],date))continue;
   (results[q.id]?past:fresh).push(q.id);
  }
  const size=Math.min(20,remaining>0?remaining:goal);
  const batch=missed.concat(shuffle(fresh),shuffle(past)).slice(0,size);
  return batch.length?batch:shuffle(subject().map(q=>q.id)).slice(0,size);
 }
 function home(lang){
  const goal=target(lang),n=count(lang,day()),dueCount=ids('due').length,complete=n>=goal;
  const ring=`<svg class="goalRing" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16"/><circle cx="20" cy="20" r="16" pathLength="100" stroke-dasharray="${Math.min(100,n*100/goal)} 100"/></svg>`;
  const hint=dueCount?'待复习 '+dueCount+' 题 · 优先安排':complete?'查看近 7 天记录':'点这里调整目标';
  return `<section class="card today${complete?' achieved':''}">
   ${btn('goal',ring+`<span><b>${complete?'已达标':'今日'} ${n} / ${goal} 题</b><small>${hint}</small></span>`,'goalInfo')}
   ${btn('today',(complete?'再练一组':'今日练习')+icon('arrow',15),'startDay')}
  </section>`;
 }
 function chart(lang){
  const weeks=Array.from({length:7},(_,i)=>day(i-6));
  const values=weeks.map(date=>count(lang,date)),top=Math.max(1,...values);
  const bars=weeks.map((date,i)=>`<div class="${i===6?'isToday':''}"><b>${values[i]}</b><div class="barSpace${values[i]?'':' noPractice'}"><i style="height:${100*values[i]/top}%"></i></div><small>${i===6?'今天':Number(date.slice(5,7))+'/'+Number(date.slice(8))}</small></div>`).join('');
  const total=values.reduce((a,b)=>a+b,0);
  return `<div class="weekTitle"><b>近 7 天</b><small>练习 ${values.filter(Boolean).length} 天 · ${total} 题</small></div><div class="weekBars">${bars}</div>`;
 }
 function panel(lang){
  const counts={low:0,medium:0,high:0};
  for(const q of subject())counts[tier(q)]++;
  const action=(key,title,n)=>btn('list:'+key,`<b>${title}</b><small>${n} 题</small>`,'drill '+key);
  return `<section class="card progressBox">${chart(lang)}
   ${btn('goal','每日目标 '+target(lang)+' 题'+icon('next',15),'link goalLink')}
   <div class="drills">${action('due','到期复习',ids('due').length)}${action('repeat','反复做错',ids('repeat').length)}</div>
   <div class="drills tiers">${['低','中','高'].map((label,i)=>{const k=Object.keys(counts)[i];return action(k,label+'难度',counts[k])}).join('')}</div>
  </section>`;
 }
 function settings(lang){
  const current=target(lang);
  return chart(lang)+`<h4>每天练几题</h4><div class="segments">${goals(lang).map(n=>btn('target:'+n,n,n===current?'active':'','aria-pressed="'+(n===current)+'"')).join('')}</div>
   <p>三门课分别计数，同一道题每天只计一次。今日练习先复习到期错题，再补新题，每组最多 20 题。</p>
   ${lang==='eg'?'<p>工程图学共 35 题。建议每天先做 5 题，再用纸笔独立画一张图。阅读教程不计入答题数。</p>':''}
   <p>错题第二天复习。答对后，分别在 1、3、7 天后再练，全部通过后结束提醒。答错会重新安排。</p>
   ${btn('list:due','查看到期题目 · '+ids('due').length+' 题','soft full')}`;
 }
 function setTarget(lang,n){return goals(lang).includes(n)&&save('target'+lang,n)}
 return {day,score,mark,ids,plan,home,panel,settings,setTarget,mistakes};
}
