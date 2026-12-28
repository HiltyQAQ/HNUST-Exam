'use strict';
(() => {
const $ = s=>document.querySelector(s);
const app=$('#app'), layer=$('#layer');
const APP_VERSION='1.6.0';
// 原始题库原样保留，图学自编题在应用层并入通用练习与备份。
const graphicsBank=graphicsQuestions();
const questions=window.BANK.questions.concat(graphicsBank.questions);
const papers=window.BANK.papers.concat(graphicsBank.papers);
const byId={},paperById={};
for(const q of questions)byId[q.id]=q;
for(const p of papers)for(const id of p.ids)paperById[id]=p;
const types=['单选','判断','填空','程序填空','程序改错','程序设计'];
const typeIcons=['radio','judge','edit','terminal','bug','code'];
const languages={c:'C 语言',py:'Python',eg:'工程图学'};
const names={due:'到期复习',repeat:'反复做错',low:'低难度',medium:'中难度',high:'高难度',wrong:'错题本',stars:'收藏夹',recent:'练习记录'};
const letters='ABCD';
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label=t=>t.includes('程序')?t:t+'题';
const fmt=n=>String(n).padStart(2,'0');
const progress=(n,m)=>`<div class="track"><b style="width:${100*n/(m||1)}%"></b></div>`;
const btn=(action,body,cls='',attr='')=>`<button class="${cls}" data-a="${esc(action)}" ${attr}>${body}</button>`;
const ib=(action,id,title,cls='',on=false)=>btn(action,icon(id,22,on),'ib '+cls,`aria-label="${title}"`);
const badge=(id,i=0)=>`<i class="badge tone${i}">${icon(id)}</i>`;
const empty=(ico,title,detail,act='home',text='去练习')=>`<div class="empty">${badge(ico)}<h3>${title}</h3><p>${detail}</p>${act?btn(act,text,'primary'):''}</div>`;
const titleRow=(s,extra='')=>`<div class="section"><h2>${esc(s)}</h2>${extra}</div>`;
const navIcons=['home','books','terminal','me'],navLabels=['练习','题库','实验室','我的'];
let notice;
function toast(msg){
 const t=$('#toast');t.textContent=msg;t.className='shown';
 clearTimeout(notice);notice=setTimeout(()=>t.className='',2000);
}
// 不保存账号或网络数据。不同题组的游标和作答草稿独立保存，切换科目不会覆盖。
const key='hnust.mobile.1.';
function read(k,d){try{const v=JSON.parse(localStorage.getItem(key+k));return v==null?d:v}catch{return d}}
function save(k,v){try{localStorage.setItem(key+k,JSON.stringify(v));return true}catch{toast('本机存储空间不足，进度未保存');return false}}
function drop(k){try{localStorage.removeItem(key+k)}catch{}}
const pref=read('pref',{lang:'c',size:1,theme:'auto',wrap:true});
const results=read('results',{}),stars=read('stars',{}),history=read('exams',[]);
const notes=createNotes({esc,btn,toast});
const backup=createBackup({btn,esc,byId,icon,papers});
// 只有本轮实际提交的答案才解锁笔记。内存标记不会写入旧进度，也不会由上次答题记录恢复。
const submitted=new WeakSet();
const reduceMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const scrollBehavior=()=>reduceMotion()?'auto':'smooth';
let bookQuery='',bookIds=[],searchTimer,searchVersion=0;
let notebook=[],bookId='',bookOffset=0,notebookPending=false;
let lang=pref.lang,tab=0,page='main',catalog=0,group='wrong',keyword='',session=null,modal='',viewOffset=0,filterType='',lastY=0;
let countChoice=20,minutes=30,queryLimit=40,labResult=null,runToken=0;
const courses={c:questions.filter(q=>q.lang==='c'),py:questions.filter(q=>q.lang==='py'),eg:graphicsBank.questions};
const subject=()=>courses[lang];
const subjectPapers=()=>papers.filter(p=>p.lang===lang);
const asIds=qs=>qs.map(q=>q.id);
const done=ids=>ids.reduce((n,id)=>n+Number(!!results[id]),0);
const study=createStudy({read,save,results,byId,subject,btn,shuffle});
const graphics=createGraphics({btn,ib,badge,esc,toast,read,save,done,study,header,switcher,titleRow,nav,progress,bank:graphicsBank,
 refresh:()=>{if(page==='main')render(scrollY)},
 canPractice:()=>page==='main',practice:i=>handle('paper:'+i)});
const examSizes=()=>lang==='eg'?[10,20,35]:[10,20,50];
let shownDay=study.day();
const listIds=mode=>study.ids(mode)||Object.keys(mode==='stars'?stars:results)
 .filter(id=>byId[id]&&byId[id].lang===lang&&(mode!=='wrong'||!results[id].ok))
 .sort((a,b)=>mode==='stars'?stars[b]-stars[a]:results[b].at-results[a].at);
function shuffle(list){
 for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]]}
 return list;
}
function applyPref(persist=true){
 document.documentElement.dataset.theme=pref.theme;
 document.documentElement.classList.toggle('focusMode',!!pref.focus);
 document.documentElement.style.setProperty('--zoom',[.91,1,1.16,1.32][pref.size]);
 document.documentElement.classList.toggle('nowrap',!pref.wrap);
 if(persist)save('pref',pref);
 const focus=$('[data-a="focus"]');
 if(focus)focus.outerHTML=ib('focus','focus',pref.focus?'退出专注模式':'专注模式',pref.focus?'focusOn':'');
}
function switcher(){
 return `<div class="langs" aria-label="切换科目">${Object.entries(languages).map(([k,s])=>btn('lang:'+k,s,k===lang?'active':'',`aria-pressed="${k===lang}"`)).join('')}</div>`;
}
function header(title,extra='',back=false){
 return `<header>${back?ib('back','back','返回'):''}${title?`<h1>${esc(title)}</h1>`:'<h1 class="logo"><img src="brand.svg" alt=""><img src="wordmark.svg" class="wordmark" alt="HNUST"><span>刷题</span></h1>'}<div class="tools">${extra}</div></header>`;
}
function nav(){
 return `<nav><div>${navLabels.map((l,i)=>btn('tab:'+i,(lang==='eg'&&i===2?icon('review',23)+'图学资料':icon(navIcons[i],23)+l),tab===i?'active':'')).join('')}</div></nav>`;
}
function home(){
 const qs=subject(),ids=asIds(qs),n=done(ids),len=qs.length;
 const last=read('last'+lang,null),exam=read('exam'+lang,null);
 const activity=exam||last;
 const shortcuts=[['random','shuffle','随机练习'],['exam','timer','模拟考试'],['list:wrong','wrong','错题本'],['list:stars','star','收藏夹']];
 return header('',ib('search','search','搜索题目')+ib('settings','sliders','显示设置'))+
 `<main>${switcher()}<div class="homeGrid"><div class="intro">
 <section class="hero">
 <img src="laptop.svg" alt="">
 <h2>顺序练习</h2>
 <div class="heroCount">已练 <strong>${n}</strong> / ${len} 题</div>
 ${progress(n,len)}
 ${btn('seq',(n===len?'再练一遍':read('pos'+lang,null)||n?'继续练习':'开始练习')+icon('arrow',18),'start')}
 </section>
 <div class="shortcuts">${shortcuts.map(([a,i,t],k)=>btn(a,badge(i,k)+t)).join('')}</div>
 ${study.home(lang)}
 ${activity?btn(exam?'exam':'resume',icon('clock',19)+`<span>${exam?'未交卷':'上次练到'} · ${esc(activity.title)}</span><small>${activity.i+1} / ${activity.ids.length}</small>`+icon('next',15),'resume'):''}
 </div><div class="kinds">
 ${titleRow('按题型练习',btn('topics','按知识点'+icon('next',15),'link'))}
 <section class="card rows">${types.map((t,i)=>{
  const arr=asIds(qs.filter(q=>q.type===t));
  return btn('type:'+i,`${badge(typeIcons[i],i)}<b>${label(t)}</b><small>${done(arr)} / ${arr.length}</small>${icon('next',16)}`,'row');
 }).join('')}</section></div></div></main>`+nav();
}
function tagGroups(){
 const groups=new Map();
 for(const q of subject())for(const tag of q.tags){
  if(!groups.has(tag))groups.set(tag,[]);
  groups.get(tag).push(q.id);
 }
 return Array.from(groups,([title,ids])=>({title,ids})).sort((a,b)=>b.ids.length-a.ids.length);
}
function segments(arr,val,prefix){
 return `<div class="segments">${arr.map((t,i)=>btn(prefix+':'+i,t,i===val?'active':'')).join('')}</div>`;
}
function library(){
 const items=catalog?tagGroups():subjectPapers();
 return header('题库',ib('search','search','搜索题目'))+`<main>${switcher()}
 ${segments(['原卷练习','知识点'],catalog,'catalog')}
 <div class="library">${items.map(({ids,title},i)=>{
 const n=done(ids);
 return btn('paper:'+i,`<div>${badge(catalog?'topics':'file',catalog?1:0)}<b>${esc(title.replace(/_/g,' '))}</b>${icon('next',16)}</div>
 <div class="paperMeta">${progress(n,ids.length)}<small>${n} / ${ids.length} 题</small></div>`,'card paper')
 }).join('')}</div></main>`+nav();
}
function stat(n,text){return `<div><strong>${n}</strong><small>${text}</small></div>`}
function account(){
 const ids=listIds('recent'),wrongs=listIds('wrong').length;
 const exams=history.filter(e=>e.lang===lang);
 const links=[['list:recent','clock','练习记录',ids.length],['list:wrong','wrong','错题本',wrongs],['list:stars','star','收藏夹',listIds('stars').length],['notebook','notebook','我的笔记',''],['settings','sliders','显示设置',''],['backup','update','备份与恢复','本地文件'],['checkUpdate','refresh','检测更新','当前版本 '+APP_VERSION],['about','info','关于应用','']];
 return header('我的')+`<main>${switcher()}
 <div class="card stats">${stat(ids.length,'已练题数')}${stat(ids.length?Math.round(100*(ids.length-wrongs)/ids.length)+'%':'—','最近作答正确率')}${stat(exams.length,'模考次数')}</div>
 ${study.panel(lang)}
 <div class="card rows">${links.map(([a,i,t,n],k)=>btn(a,`${badge(i,[0,2,3,1,4,0,1,5][k])}<b>${t}</b><small>${n}</small>${icon('next',16)}`,'row')).join('')}</div>
 ${titleRow('模考记录','<small>最近 20 次</small>')}
 <div class="card rows">${exams.length?exams.map(e=>btn('report:'+history.indexOf(e),`${badge('chart',1)}<b>${dateOf(e.end)} · ${e.ids.length} 题</b><em>${e.score} 分</em>${icon('next',16)}`,'row')).join(''):'<p class="hint">交卷后可以在这里查看成绩和逐题解析。</p>'}</div>
 </main>`+nav();
}
function dateOf(at){const d=new Date(at);return `${d.getMonth()+1} 月 ${d.getDate()} 日 ${fmt(d.getHours())}:${fmt(d.getMinutes())}`}
function listPage(){
 const search=page==='search';
 return header(search?'搜索题目':names[group],`<small>${languages[lang]}</small>`,true)+
 `<main>${search?`<label class="searchbox">${icon('search',20)}<input type="search" id="query" value="${esc(keyword)}" placeholder="${lang==='eg'?'输入题干、选项或考点':'输入题干、代码或知识点'}" autocomplete="off"></label>`:''}
 <div class="filters">${(lang==='eg'?['','单选']:['',...types]).map((t,i)=>btn('filter:'+i,t?label(t):'全部',t===filterType?'active':'')).join('')}</div><div id="found">${found()}</div></main>`;
}
function matched(){
 const term=keyword.toLowerCase().trim();
 const ids=page==='search'?asIds(subject()).filter(id=>{
  const q=byId[id];return [q.stem,...q.tags,...q.options,paperById[id].title].some(s=>s.toLowerCase().includes(term));
 }):listIds(group);
 return ids.filter(id=>!filterType||byId[id].type===filterType);
}
function found(){
 const ids=matched(),isSearch=page==='search';
 if(!ids.length){
 if(!filterType&&!isSearch&&group==='due')return empty('clock','今天的复习已完成','新错题明天出现。想马上重做，可以打开错题本。','list:wrong','查看错题本');
 if(!filterType&&!isSearch&&group==='repeat')return empty('repeat','暂无反复错题','同一道题累计错两次就会出现在这里。');
 const s=filterType||isSearch?['search','没有匹配的题目','试试其他关键词或题型。','']:group==='stars'?['star','还没有收藏','答题时点右上角的星标，就能在这里回看。']:group==='wrong'?['radio','暂时没有错题','答错的题会自动收录，重做答对后移出。']:['clock','还没有练习记录','完成第一题后，就可以在这里回顾了。'];
 return empty(...s);
 }
 return titleRow('共 '+ids.length+' 题',btn('fromList:0',(isSearch?'开始练习':group==='wrong'?'全部重做':'依次练习')+icon('arrow',17),'link'))+
 `<div class="card rows">${ids.slice(0,queryLimit).map((id,i)=>{
 const q=byId[id],r=results[id];
 return btn('fromList:'+i,`<div><small>${label(q.type)} · ${esc(q.tags[0]||'综合')}</small>${r?`<small class="${r.ok?'good':'bad'}">${group==='repeat'?'错 '+study.mistakes(r)+' 次':group==='due'?'待复习':r.ok?'已答对':'待复习'}</small>`:''}</div><span>${esc(q.stem.slice(0,140))}</span>`,'record')
 }).join('')}</div>${ids.length>queryLimit?btn('more','加载更多','soft full'):''}`;
}

async function openNotebook(y=0){
 if(notebookPending)return;
 const course=lang;
 notebookPending=true;
 try{
  const ids=await notes.questionIds();
  if(course!==lang||!(page==='bookDetail'||(page==='main'&&tab===3))||notes.active())return;
  bookIds=ids.filter(id=>byId[id]&&byId[id].lang===lang);
  const matches=await filterNotes(bookQuery);
  if(course!==lang||!(page==='bookDetail'||(page==='main'&&tab===3))||notes.active()||backup.active())return;
  notebook=matches;
  page='notebook';render(y);
 }catch{toast('笔记暂时无法读取，请重试')}
 finally{notebookPending=false}
}
async function filterNotes(term){
 const needle=term.toLowerCase().trim();
 if(!needle)return bookIds;
 const found=await notes.search(needle);
 return bookIds.filter(id=>{
  const q=byId[id];
  return found.has(id)||[q.stem,...q.tags].some(t=>t.toLowerCase().includes(needle));
 });
}
function searchNotebook(field){
 const version=++searchVersion;
 bookQuery=field.value;queryLimit=40;
 clearTimeout(searchTimer);
 const container=$('#noteResults');
 container.innerHTML='<p class="hint">正在查找…</p>';
 // 防止连续输入或退回上页后，较慢的旧检索结果替换当前列表。
 searchTimer=setTimeout(async()=>{
  try{
   const matches=await filterNotes(bookQuery);
   if(version!==searchVersion||!container.isConnected)return;
   notebook=matches;
   container.innerHTML=bookResults();
  }catch{if(version===searchVersion&&container.isConnected)container.innerHTML='<p class="hint">检索失败，请重试。</p>'}
 },160);
}
function bookPage(){
 const head=header('我的笔记',`<small>${languages[lang]}</small>`,true);
 if(!bookIds.length)return head+`<main>${empty('notebook','还没有笔记','在题目下方点「记笔记」，写下思路或添加图片。')}</main>`;
 return head+`<main><label class="searchbox">${icon('search',20)}<input id="bookQuery" type="search" placeholder="搜索笔记正文、题干或知识点" aria-label="搜索我的笔记" autocomplete="off" value="${esc(bookQuery)}"></label>
 <div id="noteResults" aria-live="polite">${bookResults()}</div></main>`;
}
function bookResults(){
 if(!notebook.length)return empty('search','没有匹配的笔记','换个关键词，或清空搜索框查看全部笔记。','');
 return `${titleRow('共 '+notebook.length+' 道题')}<div class="card rows">${notebook.slice(0,queryLimit).map((id,i)=>{
  const q=byId[id];
  return btn('noted:'+i,`<div><small>${label(q.type)} · ${esc(q.tags[0])}</small>${icon('notebook',17)}</div><span>${esc(q.stem.slice(0,140))}</span>`,'record');
 }).join('')}</div>${notebook.length>queryLimit?btn('moreNotes','加载更多','soft full'):''}`;
}
function bookDetail(){
 const q=byId[bookId];
 return header('笔记详情',`<small>${languages[lang]} · ${label(q.type)}</small>`,true)+
 `<main class="question bookDetail">${notes.markup()}<details class="card bookStem"><summary>查看原题</summary>${stemText(q)}
 ${(q.images||[]).map(img=>`<figure><img alt="${esc(img.label)}" src="${esc(img.src)}"></figure>`).join('')}
 ${q.template?codeBlock(q.template):''}${q.options.map((t,i)=>`<p>${letters[i]}. ${esc(t)}</p>`).join('')}</details>
 ${btn('redoNote','重新练习这道题'+icon('arrow',17),'primary full')}</main>`;
}
function cur(){return byId[session.ids[session.i]]}
function answerFor(id){return session.answers[id]||(session.answers[id]={})}
function storeScratch(id,a){
 if(!a||a.notSaved)return;
 if(a.ok!==undefined||(!a.fields&&a.code==null&&!a.stdin))drop('scratch:'+id);
 else save('scratch:'+id,{...a,checked:false});
}
function storeSession(){
 const s=session;
 if(!s||s.report)return;
 if(s.exam){save('exam'+lang,s);return}
 if(s.key==='seq')save('pos'+lang,{i:s.i,id:cur().id});
 if(s.key&&!s.transient)save('cursor:'+lang+s.key,s.i);
 const id=cur().id,a=s.answers[id];
 if(s.key&&s.key!=='seq'&&s.key!=='noteRetry')save('last'+lang,{...s,answers:a?{[id]:a}:{}});
 if(s.key)storeScratch(id,a);
}
function start(title,ids,key='',index,more={}){
 if(!ids.length){toast('暂无可练习的题目');return}
 const first=ids.findIndex(id=>!results[id]);
 const pos=index!=null?index:key?read('cursor:'+lang+key,Math.max(0,first)):Math.max(0,first);
 session={title,ids,key,i:Math.max(0,Math.min(pos,ids.length-1)),answers:{},...more};
 enterQuiz();
}
function enterQuiz(){
 if(page!=='quiz'&&page!=='report'){viewOffset=scrollY;session.source=page}
 page='quiz';close();loadScratch();storeSession();render();
}
function loadScratch(){
 if(session.exam||session.report||!session.key)return;
 const id=cur().id;
 if(!session.answers[id]){
  const saved=read('scratch:'+id,null);
  if(saved&&saved.ok===undefined)session.answers[id]={...saved,checked:false};
 }
}
function jump(i){
 if(i<0||i>=session.ids.length)return;
 const direction=i>session.i?'forward':'reverse';
 session.i=i;loadScratch();close();storeSession();render();
 if(!reduceMotion()&&$('.quiz main'))$('.quiz main').classList.add(direction);
}
function leaveQuiz(){
 storeSession();
 const source=session.source||'main';session=null;
 page=source;close();render(viewOffset);
}
// 更正同一次自评只改变判定，不重复累计答题和错误次数。
const originals=new WeakMap();
function grade(ok){
 const id=cur().id,a=answerFor(id);
 if(a.ok!==undefined&&a.ok===ok&&!a.notSaved)return;
 const old=results[id],attempt=originals.get(a)||{before:old,applied:old,at:Date.now()};
 // 离开模考后仍会自动交卷。旧练习的自评不能覆盖随后结算的同题成绩。
 if(attempt.applied!==old){toast('此题已有更新的模考记录，请点重做再答');return false}
 results[id]=study.score(attempt.before,ok,attempt.at);
 a.ok=ok;a.checked=true;submitted.add(a);
 if(!save('results',results)){
  if(old)results[cur().id]=old;else delete results[cur().id];
  a.notSaved=true;
  return;
 }
 attempt.applied=results[id];originals.set(a,attempt);
 study.mark([id],attempt.at);
 delete a.notSaved;storeSession();
 return true;
}
// 保留大小写和字符串内空格，避免误判 Python/C 的大小写和输出内容。
function norm(s){return String(s).replace(/\r\n?/g,'\n').trim()}
function checkBlanks(q,values){
 const groups=q.blanks.map(g=>g.map(norm)),v=values.map(norm);
 if(!q.unordered)return groups.every((g,i)=>g.includes(v[i]));
 function match(i,rest){
  if(i===groups.length)return rest.length===0;
  return rest.some((value,j)=>groups[i].includes(value)&&match(i+1,rest.filter((_,k)=>k!==j)));
 }
 return match(0,v);
}
function mountQuizNotes(){
 const q=cur(),a=answerFor(q.id);
 notes.mount(q.id,!session.exam&&(session.report||submitted.has(a)),!!session.exam);
}
// 仅刷新本题变化的区域，保留编辑器、滚动位置、运行输出和已加载的笔记图片。
function updateAnswer(scrollToResult=true){
 const q=cur(),a=answerFor(q.id);
 if(q.options.length)$('.options').outerHTML=options(q,a);
 if(session.exam)return;
 if(a.checked){
  document.querySelectorAll('[data-field]').forEach(f=>f.readOnly=true);
  const reveal=$('.reveal');if(reveal)reveal.remove();
 }
 const area=$('#answerArea');
 area.innerHTML=feedback(q,a);
 const last=session.i===session.ids.length-1,action=$('footer button:last-child');
 action.dataset.a=last?'finish':'next';
 action.textContent=last?'完成练习':'下一题';
 mountQuizNotes();
 if(scrollToResult){
  const f=$('#feedback');
  if(!reduceMotion())f.classList.add('arrive');
  if(f.getBoundingClientRect().top>innerHeight-215)f.scrollIntoView({block:'start',behavior:scrollBehavior()});
 }
}
function submit(showOnly=false){
 const q=cur(),a=answerFor(q.id);
 if(a.checked||session.exam||session.report)return;
 if(q.options.length){
  if(a.ch)grade(a.ch===q.answer);
  else if(showOnly)a.checked=true;
  else return;
 }
 else if(q.blanks){
  const values=q.blanks.map((_,i)=>(a.fields||[])[i]||'');
  if(!showOnly&&values.some(v=>!v.trim())){toast('还有空未填写，可点“查看答案”自评');return}
  const ok=checkBlanks(q,values);
  if(!showOnly)grade(ok);
  else a.checked=true;
 }else{
  a.checked=true;
  if(!showOnly&&a.code&&a.code.trim()!==q.template.trim())submitted.add(a);
 }
 if(a.ok===undefined)storeSession();
 updateAnswer();
}
function codeBlock(source){
 // 先转义题目，再为代码里的空位和改错标记着色。
 const text=esc(source).replace(/【\s*\d+\s*】|(?:(?:\/|#)\**\s*)(?:FOUND|SPACE|Program|End)(?:\s*\**\/?)/ig,m=>'<'+'mark>'+m+'</mark>');
 return `<pre class="code" tabindex="0">${text}</pre>`;
}
function stemText(q){
 if(q.lang==='eg')return `<div class="stem">${esc(q.stem)}</div>${q.drawing?'<div class="g-question">'+q.drawing+'</div>':''}`;
 if(q.template)return `<div class="stem">${esc(q.prompt)}</div>`;
 const lines=q.stem.split('\n');
 const i=lines.findIndex((l,i)=>i>0&&/^\s*(?:#\s*include|(?:int |void |float )?main\s*\(|(?:int|char|double|float|long)\s+\w|def\s|>>>|for\s|print\s*\(|\w+\s*=\s*[^=])/.test(l));
 if(i<0)return `<div class="stem">${esc(q.stem)}</div>`;
 const code=lines.slice(i),indent=Math.min(...code.filter(l=>l.trim()).map(l=>l.search(/\S/)));
 return `<div class="stem">${esc(lines.slice(0,i).join('\n'))}</div>`+codeBlock(code.map(l=>l.slice(indent)).join('\n'));
}
function options(q,a){
 return `<div class="options">${q.options.map((text,i)=>{
  const key=letters[i],selected=key===a.ch,correct=a.checked&&key===q.answer,wrong=a.checked&&selected&&!correct;
  return btn('choose:'+key,`<i>${key}</i><span>${esc(text)}</span>${correct||wrong?icon(correct?'check':'close',19):''}`,'option '+(correct?'correct':wrong?'incorrect':selected?'selected':''),a.checked?'disabled':`aria-pressed="${selected}"`)
 }).join('')}</div>`;
}
function blankFields(q,a){
 return `<div class="answers">${q.blanks.map((_,i)=>`<label><b>${i+1}</b><textarea rows="1" data-field="${i}" spellcheck="false" autocorrect="off" autocapitalize="off" maxlength="1000" placeholder="${q.type==='程序改错'?'输入修改后的代码行':'填写第 '+(i+1)+' 空'}" ${a.checked?'readonly':''}>${esc((a.fields||[])[i]||'')}</textarea></label>`).join('')}</div>`;
}
function reference(q){
 if(q.options.length)return `<p class="ref">${q.type==='判断'?q.options[letters.indexOf(q.answer)]:q.answer+' · '+esc(q.options[letters.indexOf(q.answer)])}</p>`;
 if(q.blanks)return `${q.unordered?'<small>顺序不限</small>':''}<div class="refLines">${q.blanks.map((g,i)=>`<div><b>${i+1}</b><div>${g.map(v=>`<code>${esc(v)}</code>`).join('<small> 或 </small>')}</div></div>`).join('')}</div>`;
 return codeBlock(q.answer);
}
function feedback(q,a){
 const pending=a.ok===undefined,manual=!session.report&&(!q.options.length||!a.ch||q.reference);
 const title=pending?'对照答案，自评本题':a.ok?'回答正确':session.report&&!a.ch?'本题未答':q.blanks?'与参考答案不一致':'回答错误';
 return `<section class="feedback card" id="feedback">
 <div class="verdict ${pending?'':a.ok?'good':'bad'}">${icon(pending?'info':a.ok?'radio':'wrong',21)}${title}${!session.report?btn('again','重做'+icon('repeat',15),'link'):''}</div>
 ${a.notSaved?'<p class="bad">本次结果未保存，原记录已保留。请释放存储空间后重做。</p>':''}
 ${q.reference?'<p class="note">原题标注的答案仅供参考，可自行调整结果。</p>':''}
 <h4>参考答案</h4>${reference(q)}
 ${manual?`<p class="note">${q.type==='程序设计'?'请核对算法、输入输出和边界条件，再选择结果。':'如有等价写法，可以手动更正结果。'}</p><div class="pair">${btn('grade:0','加入错题',a.ok===false?'errorBtn':'soft')}${btn('grade:1','我答对了',a.ok?'okBtn':'soft')}</div>`:''}
 <h4>题目解析</h4><div class="analysis">${esc(q.analysis)}</div>
 ${q.lesson?btn('eg:guide:'+q.lesson,icon('review',18)+'回看讲义 · 第 '+q.lesson+' 页'+icon('next',16),'link'):''}
 ${q.originalAnalysis?`<details class="original"><summary>核对原题库答案与解析</summary><h4>原答案</h4>${codeBlock(q.answer)}<div class="analysis">${esc(q.originalAnalysis)}</div></details>`:''}
 <div class="tags">${q.tags.map(x=>'<span>'+esc(x)+'</span>').join('')}</div></section>`;
}
function quiz(){
 const s=session,q=cur(),a=answerFor(q.id),star=!!stars[q.id],last=s.i===s.ids.length-1,judge=q.type==='程序设计';
 const tools=(s.exam?btn('hand','交卷','link'):ib('focus','focus',pref.focus?'退出专注模式':'专注模式',pref.focus?'focusOn':'')+ib('settings','text','阅读设置'))+ib('star','star',star?'取消收藏':'收藏题目',star?'gold':'',star);
 const action=!s.exam&&!a.checked&&!q.options.length?(judge?'对照答案':'提交答案'):last?(s.exam?'交卷':s.report?'查看成绩':'完成练习'):'下一题';
 const primaryAct=!s.exam&&!a.checked&&!q.options.length?'submit':last?'finish':'next';
 return `<div class="quiz">
 <div class="quizHead">${header(s.title,tools,true)}${progress(s.i+1,s.ids.length)}</div>
 <main><div class="meta"><em>${label(q.type)}</em><small class="${s.exam?'examClock':'difficulty'}">${s.exam?'<span id="time"></span>':esc(q.difficulty)}</small>${btn('grid',`<strong>${s.i+1}</strong> / ${s.ids.length} ${icon('grid',16)}`,'counter')}</div>
 <div class="question">${stemText(q)}
 ${(q.images||[]).map(img=>`<figure><figcaption>${esc(img.label)}</figcaption><img alt="${esc(img.label)}" src="${esc(img.src)}"></figure>`).join('')}
 ${q.template&&!judge?codeBlock(q.template):''}
 ${q.options.length?options(q,a):q.blanks?blankFields(q,a):editor(a.code==null?q.template:a.code,a.stdin)}
 ${q.template&&!judge?runTools(a.stdin):''}
 ${!a.checked&&!s.exam&&!judge?btn('reveal','查看答案','reveal'):''}
 <div id="answerArea">${a.checked?feedback(q,a):''}</div>
 ${notes.markup()}
 </div><div class="origin">${esc(paperById[q.id].title)} · 第 ${paperById[q.id].ids.indexOf(q.id)+1} 题</div></main>
 <footer><div>${btn('grid',icon('grid',18)+'答题卡','plain')+btn('prev','上一题','soft',s.i?'':'disabled')+btn(primaryAct,action,'primary')}</div></footer></div>`;
}

const demos={c:'#include <stdio.h>\n\nint main() {\n    int a, b;\n    scanf("%d%d", &a, &b);\n    printf("%d\\n", a + b);\n    return 0;\n}',py:'a, b = map(int, input().split())\nprint(a + b)'};
function labData(){return read('lab'+lang,{code:demos[lang],stdin:'3 5'})}
function lab(){
 const d=labData();
 return header('代码实验室',ib('resetLab','repeat','恢复示例'))+`<main>${switcher()}<div class="question lab">${editor(d.code,d.stdin)}</div></main>`+nav();
}
function editor(code,stdin){
 return `<div class="editor"><div class="editTop"><b>${languages[lang]}</b>${btn('indent','缩进','tiny')+btn('expand','展开','tiny')}</div>
 <textarea id="source" maxlength="32768" spellcheck="false" autocorrect="off" autocapitalize="off" aria-label="代码编辑器" wrap="off">${esc(code)}</textarea>
 <div class="keys">${['(',')','[',']','{','}',':',';','=','"','+','-','*','/','%','<','>'].map((x,i)=>btn('insert:'+i,x)).join('')}</div></div>${runTools(stdin)}`;
}
function runTools(stdin){
 return `<div class="run"><label>标准输入<textarea id="stdin" rows="2" maxlength="32768" spellcheck="false" autocapitalize="off" placeholder="按程序需要填写，支持多行">${esc(stdin||'')}</textarea></label>
 <div class="runLine">${btn('run',icon('play',16)+'运行代码','primary')}<small>${lang==='c'?'JSCPP':'MicroPython'} · 限时 5 秒</small></div>
 <div id="output" aria-live="polite">${page==='main'&&labResult?outputHTML(labResult):''}</div>
 <p class="note">离线试跑支持部分语法和标准库，结果仅供参考，不参与判分。</p></div>`;
}
function outputHTML(r){
 return `<h4>运行结果</h4><pre class="output">${esc(r.output||(!r.error?'程序结束，无输出。':''))}${r.error?`<span class="bad">${esc('\n'+r.error)}</span>`:''}</pre>`;
}
function programSource(){
 if($('#source'))return $('#source').value;
 const q=cur(),a=answerFor(q.id),v=q.blanks.map((_,i)=>(a.fields||[])[i]||'');
 if(v.some(x=>!x.trim()))throw Error('请先填完所有空，再试跑代码。');
 if(q.type==='程序填空')return q.template.replace(/【\s*(\d+)\s*】/g,(m,n)=>v[n-1]==null?m:v[n-1]);
 let n=0;
 const lines=q.template.split('\n');
 for(let i=0;i<lines.length-1;i++){
  if(!/FOUND/i.test(lines[i]))continue;
  while(i+1<lines.length&&!lines[i+1].trim())i++;
  if(lines[i+1]&&n<v.length)lines[i+1]=lines[i+1].match(/^\s*/)[0]+v[n++].trim();
 }
 if(n!==v.length)throw Error('原题改错标记不完整，请在实验室核对代码。');
 return lines.join('\n');
}
async function run(){
 const output=$('#output'),button=$('[data-a="run"]'),token=++runToken;
 button.disabled=true;output.textContent='正在运行…';
 let r;
 try{r=await window.runCode(lang,programSource(),$('#stdin').value)}
 catch(e){r={error:e.message}}
 if(token!==runToken||!output.isConnected)return;
 if(page==='main')labResult=r;
 output.innerHTML=outputHTML(r);button.disabled=false;
 output.scrollIntoView({block:'nearest',behavior:scrollBehavior()});
}
function settingBody(){
 return `<h4>${lang==='eg'?'讲义和答题字号':'答题字号'}</h4>${segments(['小','标准','大','特大'],pref.size,'size')}
 <p class="preview">示例　${lang==='eg'?'主视图和俯视图长对正。':'程序的输出结果是（　）。'}</p><h4>外观</h4>
 ${segments(['跟随系统','浅色','深色'],['auto','light','dark'].indexOf(pref.theme),'theme')}
 ${lang==='eg'?'':`<h4>题目代码</h4>${segments(['自动换行','左右滑动'],pref.wrap?0:1,'wrap')}`}
 <h4>专注模式</h4>${segments(['关闭','开启'],pref.focus?1:0,'focusPref')}`;
}
let gridPage=0;
const gridSize=100;
function grid(){
 const s=session;
 const start=gridSize*gridPage,end=Math.min(s.ids.length,start+gridSize);
 const cells=s.ids.slice(start,end).map((id,j)=>{
 const i=j+start;
 const a=s.answers[id],status=s.exam?(a&&a.ch?'picked':''):a&&a.checked?(a.ok===undefined?'picked':a.ok?'right':'miss'):'';
 return btn('jump:'+i,i+1,status+(i===s.i?' now':''))
 }).join('');
 const n=s.ids.filter(id=>s.exam?(s.answers[id]||{}).ch:(s.answers[id]||{}).checked).length;
 const range=s.ids.length<=gridSize?'':`<div class="rangePager">${btn('range:-1',icon('back',17)+'上一组','link',start?'':'disabled')}<b>${start+1} – ${end}</b>${btn('range:1','下一组'+icon('next',17),'link',end<s.ids.length?'':'disabled')}</div>`;
 return `<div class="legend">本轮已答 ${n} / ${s.ids.length}${s.exam?'':'<span class="good">● 正确</span><span class="bad">● 错误</span>'}</div>${range}<div class="sheetBody"><div class="grid">${cells}</div></div>${btn(s.exam?'hand':'finish',s.exam?'交卷':'结束本轮','primary full')}`;
}
function sheet(id){
 modal=id;
 let title='',body='';
 const ok=(a,t)=>`<div class="pair">${btn('dismiss','取消','soft')+btn(a,t,'primary')}</div>`;
 switch(id){
 case 'goal':title=languages[lang]+' · 每日目标';body=study.settings(lang);break;
 case 'settings':title='显示设置';body=settingBody();break;
 case 'about':title='关于应用';body=`<p>HNUST 刷题 · 安卓个人练习版 ${APP_VERSION}</p><p>C 语言和 Python 来自 HNUST 仿真平台 1.2.5，共 ${window.BANK.papers.length} 份试卷、${window.BANK.questions.length} 条题目，保留各卷重复题。题库版本 ${esc(window.BANK.version)}。</p><p>答案和解析来自原资料，部分解析仅给出复习提示。程序设计题需自行核对。</p><p>工程图学另含 ${graphicsBank.questions.length} 道原创练习、图解讲义、模拟卷与答案。仅供自测，分值与范围以课堂要求为准。</p><p>练习、讲义和代码运行可离线使用。学习记录和笔记保存在本机，可在「我的」导出备份。</p><p>启动时会自动向 GitHub 检测更新，也可点「我的 → 检测更新」。只有你选择下载后，应用才会下载安装包并校验，保存到下载文件夹。旧版安卓会让你选择保存位置。应用不会自动安装。升级请直接覆盖安装，卸载或清除应用数据会丢失本机记录。</p><p>代码运行使用 JSCPP 和 MicroPython，不能保证与课堂编译器完全一致。</p>${btn('licenses','开源许可','link')}`;break;
 case 'licenses':title='开源许可';body='<pre id="licenses">加载中…</pre>';break;
 case 'grid':title='答题卡';body=grid();break;
 case 'exam':title='模拟考试';body=`<p>${lang==='eg'?'从七个专题随机抽取单选题。纸笔作图卷请在「图学资料」中打开。':`从 ${languages[lang]} 题库随机抽取单选题和判断题，排除标记为仅供参考的题目。`}每题等分，满分 100 分。</p><h4>题数</h4>${segments(examSizes().map(n=>n+' 题'),examSizes().indexOf(countChoice),'number')}<h4>考试时间</h4>${segments(['15 分钟','30 分钟','60 分钟'],[15,30,60].indexOf(minutes),'minutes')}<p class="note">离开试卷仍会计时，到时自动交卷。交卷后可看解析。</p>${btn('begin','开始考试','primary full')}`;break;
 case 'hand':{
 const n=session.ids.filter(id=>!(session.answers[id]||{}).ch).length;
 title='确认交卷？';body=`<p>${n?'还有 '+n+' 道题未答，将按错误计分。':'全部题目已作答。'}交卷后可查看成绩与解析。</p>`+ok('send','确认交卷');break}
 case 'quit':title='暂时离开考试？';body='<p>已保存当前答案，倒计时继续。可在练习页返回考试。</p>'+ok('leave','离开');break;
 case 'resetLab':title='恢复示例？';body='<p>将覆盖当前语言的代码和标准输入。</p>'+ok('reset','恢复');break;
 case 'end':{
 const answers=Object.values(session.answers).filter(a=>a.checked),yes=answers.filter(a=>a.ok).length,no=answers.filter(a=>a.ok===false).length;
 title='本轮练习';body=`<div class="stats">${stat(yes,'答对')}${stat(no,'答错')}${stat(answers.length-yes-no,'待自评')}</div><p>本轮已查看答案 ${answers.length} / ${session.ids.length} 题。作答记录会保留在本机。</p>${no?btn('retryWrong','仅重做错题 · '+no+' 题','soft full'):''}${ok('endNow','结束本轮')}`;break}
 }
 layer.innerHTML=`<div class="scrim"><section class="sheet" role="dialog" aria-modal="true" aria-label="${title}"><div class="sheetTitle"><h2>${title}</h2>${ib('dismiss','close','关闭')}</div>${body}</section></div>`;
 document.body.classList.add('locked');
 if(id==='grid'&&$('.now'))$('.now').scrollIntoView({block:'center'});
 if(id==='licenses'){
  const pre=$('#licenses');fetch('runner/LICENSES.txt').then(r=>r.text()).then(t=>pre.textContent=t).catch(()=>pre.textContent='许可信息暂时无法加载。');
 }
}
function close(){modal='';layer.innerHTML='';document.body.classList.remove('locked')}
function beginExam(){
 const ids=shuffle(asIds(subject().filter(q=>q.options.length&&!q.reference))).slice(0,countChoice);
 start('模拟考试',ids,'',0,{exam:true,lang,start:Date.now(),deadline:Date.now()+minutes*60000});
}
function finishExam(s,visible){
 const answers={},updated={...results},end=Math.min(s.deadline,Date.now());let right=0;
 for(const id of s.ids){
  const ch=(s.answers[id]||{}).ch,ok=ch===byId[id].answer;
  answers[id]={ch,ok,checked:true};if(ok)right++;
  if(!results[id]||results[id].at<=end)updated[id]=study.score(results[id],ok,end);
 }
 const record={lang:s.lang,title:'试卷回顾',ids:s.ids,answers,end,start:s.start,right,score:Math.round(right*100/s.ids.length),report:true};
 const next=[record,...history];
 const all=next.filter(x=>x.lang===s.lang);
 if(all.length>20)next.splice(next.indexOf(all[20]),1);
 // 两份记录都写成功后再移除未交卷的原始作答。写入失败时可重试。
 if(!save('exams',next)||!save('results',updated)){
  save('exams',history);
  examRetry[s.lang]=Date.now()+30000;
  toast('成绩保存失败，已保留原试卷，请释放空间后重试');
  if(visible)close();
  return;
 }
 Object.assign(results,updated);
 study.mark(s.ids.filter(id=>answers[id].ch),end);
 history.splice(0,history.length,...next);
 delete examRetry[s.lang];
 drop('exam'+s.lang);
 if(visible){session={...record,i:0,source:s.source};page='report';close();render()}
 else{if(page==='main')render(scrollY);toast(languages[s.lang]+' 模考到时已交卷，可在“我的”查看')}
}
const examRetry={};
function tick(){
 if(backup.active())return;
 if(!document.hidden&&page==='main'&&(tab===0||tab===3)&&!modal&&study.day()!==shownDay)render(scrollY);
 for(const l of Object.keys(languages)){
  const here=page==='quiz'&&session&&session.exam&&lang===l;
  const s=here?session:read('exam'+l,null);
  if(!s)continue;
  const sec=Math.ceil((s.deadline-Date.now())/1000);
  if(sec<=0){
   if(examRetry[l]>Date.now()){
    if(here&&$('#time'))$('#time').textContent='待保存';
    continue;
   }
   finishExam(s,here);continue;
  }
  if(here&&$('#time'))$('#time').textContent=fmt(Math.floor(sec/60))+':'+fmt(sec%60);
 }
}
function report(){
 const s=session,miss=s.ids.filter(id=>!s.answers[id].ch).length;
 return header('模考成绩','',true)+`<main><section class="card report"><h3>${languages[lang]} · 模拟考试</h3><strong>${s.score}</strong> 分
 <p>${dateOf(s.end)}　用时 ${Math.floor((s.end-s.start)/60000)} 分钟</p>
 <div class="stats">${stat(s.right,'答对')+stat(s.ids.length-s.right-miss,'答错')+stat(miss,'未答')}</div>
 </section>${titleRow('逐题回顾')}<div class="grid">${s.ids.map((id,i)=>btn('review:'+i,i+1,s.answers[id].ok?'right':'miss')).join('')}</div>
 ${s.right<s.ids.length?btn('retryWrong',(miss?'重做错题和未答题':'重做错题')+' · '+(s.ids.length-s.right)+' 题','soft full'):''}
 ${btn('review:0','查看全部解析','primary full')}${btn('back','返回','soft full')}</main>`;
}

function render(y=0){
 runToken++;
 notes.clear();
 if(page==='main')shownDay=study.day();
 if(page==='main'){
  const tabs=lang==='eg'?[graphics.home,graphics.library,graphics.resources,account]:[home,library,lab,account];
  app.innerHTML=tabs[tab]();
 }
 if(page==='search'||page==='list')app.innerHTML=listPage();
 if(page==='quiz')app.innerHTML=quiz();
 if(page==='report')app.innerHTML=report();
 if(page==='notebook')app.innerHTML=bookPage();
 if(page==='bookDetail'){app.innerHTML=bookDetail();notes.mount(bookId,true)}
 if(page==='quiz')mountQuizNotes();
 document.querySelectorAll('[data-field]').forEach(fit);
 document.body.classList.toggle('reading',page==='quiz');
 window.scrollTo(0,y);
 if(page==='quiz'&&session.exam)tick();
}
function go(i=0){close();tab=i;page='main';session=null;render()}
// 下滚阅读时收起标题栏，回滚时立即恢复，模考过程始终显示交卷入口。
let lastScroll=0;
window.addEventListener('scroll',()=>{
 if(page!=='quiz'||!pref.focus||session.exam||notes.active()||modal)return;
 const y=Math.max(0,scrollY);
 if(y<60||Math.abs(y-lastScroll)>10){
  $('.quizHead').classList.toggle('tucked',y>78&&y>lastScroll);
  lastScroll=y;
 }
},{passive:true});
window.appBack=()=>{
 if(graphics.back())return true;
 if(backup.back())return true;
 if(notes.back())return true;
 if(modal){close();return true}
 if($('.editor.big')){$('.editor.big').classList.remove('big');$('[data-a="expand"]').textContent='展开';document.body.classList.remove('editing');return true}
 if(page==='quiz'&&session.report){page='report';render();return true}
 if(page==='quiz'&&session.exam){sheet('quit');return true}
 if(page==='quiz'||page==='report'){leaveQuiz();return true}
 if(page==='bookDetail'){openNotebook(bookOffset);return true}
 if(page!=='main'){page='main';render(lastY);return true}
 if(tab){go();return true}
 return false;
};
function handle(action){
 if(action.startsWith('eg:')){graphics.handle(action);return}
 if(action.startsWith('backup:')){backup.handle(action);return}
 if(backup.active())return;
 if(action.startsWith('note:')){notes.handle(action);return}
 if(notes.active())return;
 const [act,value]=action.split(':'),n=Number(value);
 const s=session,q=s&&cur();
 if(s&&s.exam&&page==='quiz'&&s.deadline<=Date.now()&&!['back','leave','dismiss'].includes(act)){
  if(act==='hand'||act==='send')delete examRetry[lang];
  tick();return;
 }
 switch(act){
 case 'back':window.appBack();break;
 case 'dismiss':close();break;
 case 'focus':case 'focusPref':{
  pref.focus=act==='focus'?!pref.focus:!!n;applyPref();
  if(act==='focusPref')sheet('settings');
  else toast(pref.focus?'已开启专注模式':'已退出专注模式');
  break}
 case 'notebook':bookQuery='';lastY=scrollY;queryLimit=40;openNotebook();break;
 case 'noted':bookId=notebook[n];bookOffset=scrollY;page='bookDetail';render();break;
 case 'moreNotes':queryLimit+=40;render(scrollY);break;
 case 'redoNote':start('笔记重练',[bookId],'noteRetry',0,{transient:true});break;
 case 'grid':gridPage=Math.floor(s.i/gridSize);sheet('grid');break;
 case 'range':gridPage+=n;sheet('grid');break;
 case 'backup':backup.open();break;
 // 启动检查、提示和下载均由安卓端处理。网页只传递用户的手动检查请求。
 case 'checkUpdate':window.prompt('hnust:update','check');break;
 case 'goal':sheet('goal');break;
 case 'target':
  if(study.setTarget(lang,n)){close();render(scrollY);toast('每日目标已设为 '+n+' 题')}
  break;
 case 'today':start('今日练习',study.plan(lang),'today',0,{transient:true});break;
 case 'retryWrong':{
  const missed=s.ids.filter(id=>s.answers[id]&&s.answers[id].ok===false);
  start(s.report?'模考错题重练':'本轮错题重练',missed,'review',0,{transient:true,source:s.source});
  break}
 case 'settings':case 'about':case 'hand':case 'resetLab':case 'licenses':sheet(act);break;
 case 'size':case 'theme':case 'wrap':
  pref[act]=act==='size'?n:act==='theme'?['auto','light','dark'][n]:!n;
  applyPref();sheet('settings');break;
 case 'home':go();break;
 case 'tab':go(n);break;
 case 'lang':pref.lang=lang=value;labResult=null;if(!examSizes().includes(countChoice))countChoice=20;save('pref',pref);render();break;
 case 'seq':{
  const ids=asIds(subject().slice().sort((a,b)=>types.indexOf(a.type)-types.indexOf(b.type)));
  const pos=read('pos'+lang,null);
  let i=pos?ids.indexOf(pos.id):0;
  if(i<0)i=0;
  if(results[ids[i]]){const next=ids.findIndex((id,j)=>j>=i&&!results[id]);i=next<0?Math.max(0,ids.findIndex(id=>!results[id])):next}
  start('顺序练习',ids,'seq',i);break}
 case 'random':start('随机练习',shuffle(asIds(subject())).slice(0,20),'random',0,{transient:true});break;
 case 'resume':{
  const last=read('last'+lang,null);
  if(last){
   const old=last.answers&&last.answers[last.ids[last.i]];
   const scratch=read('scratch:'+last.ids[last.i],null);
   start(last.title,last.ids,last.key,last.i,{transient:last.transient,answers:!scratch&&old&&!old.checked?last.answers:{}});
  }
  break}
 case 'type':start(label(types[n])+'练习',asIds(subject().filter(q=>q.type===types[n])),'type'+n);break;
 case 'topics':catalog=1;go(1);break;
 case 'catalog':catalog=n;render();break;
 case 'paper':{
 const p=(catalog&&lang!=='eg'?tagGroups():subjectPapers())[n];start(p.title,p.ids,p.id||'tag'+p.title);break}
 case 'search':case 'list':
   close();if(page==='main')lastY=scrollY;page=act;group=value||'recent';keyword='';queryLimit=40;filterType='';render();
  if(act==='search')$('#query').focus();break;
 case 'filter':filterType=types[n-1]||'';queryLimit=40;render();break;
 case 'more':queryLimit+=40;$('#found').innerHTML=found();break;
 case 'fromList':start(page==='search'?'搜索练习':names[group],matched(),'list',n,{transient:true});break;
 case 'choose':{
 const a=answerFor(q.id);if(a.checked)return;
 a.ch=value;
 if(s.exam){storeSession();updateAnswer(false)}
 else submit();
 break}
 case 'submit':submit();break;
 case 'reveal':submit(true);break;
 case 'grade':if(grade(!!n))toast(n?'已标记答对':'已加入错题本');updateAnswer(false);break;
 case 'again':s.answers[q.id]={};drop('scratch:'+q.id);storeSession();render();break;
 case 'star':{
  const previous=stars[q.id];
  if(stars[q.id])delete stars[q.id];else stars[q.id]=Date.now();
  if(!save('stars',stars)){if(previous)stars[q.id]=previous;else delete stars[q.id];break}
  const target=$('[data-a="star"]'),on=!!stars[q.id];
  target.outerHTML=ib('star','star',on?'取消收藏':'收藏题目',on?'gold':'',on);
  toast(on?'已加入收藏夹':'已取消收藏');break}
 case 'prev':jump(s.i-1);break;
 case 'next':jump(s.i+1);break;
 case 'jump':jump(n);break;
 case 'finish':if(s.exam)sheet('hand');else if(s.report){close();page='report';render()}else sheet('end');break;
 case 'endNow':{
  const last=read('last'+lang,null);
  leaveQuiz();
  if(last&&s.key===last.key&&last.title===s.title)drop('last'+lang);
  if(s.key&&s.i===s.ids.length-1)drop('cursor:'+lang+s.key);
  render(scrollY);break}
 case 'exam':{
  const saved=read('exam'+lang,null);
  if(saved){session=saved;enterQuiz()}else sheet('exam');
  break}
 case 'number':countChoice=examSizes()[n];sheet('exam');break;
 case 'minutes':minutes=[15,30,60][n];sheet('exam');break;
 case 'begin':beginExam();break;
 case 'send':finishExam(s,true);break;
 case 'report':session={...history[n],i:0,source:'main'};viewOffset=scrollY;page='report';render();break;
 case 'review':s.i=n;page='quiz';render();break;
 case 'leave':leaveQuiz();break;
 case 'run':run();break;
 case 'reset':drop('lab'+lang);labResult=null;close();render();break;
 case 'expand':{
 const big=$('.editor').classList.toggle('big');
 document.body.classList.toggle('editing',big);
 $('[data-a="expand"]').textContent=big?'收起':'展开';break}
 case 'indent':case 'insert':{
 const el=$('#source');
 const str=act==='indent'?'    ':document.querySelectorAll('.keys button')[n].textContent;
 el.setRangeText(str,el.selectionStart,el.selectionEnd,'end');el.focus();
 el.dispatchEvent(new Event('input',{bubbles:true}));break}
 }
}
function fit(el){el.style.height='auto';el.style.height=(el.scrollHeight+2)+'px'}
document.addEventListener('input',e=>{
 const f=e.target;
 if(f.id==='bookQuery'){searchNotebook(f);return}
 if(f.id==='query'){keyword=f.value;queryLimit=40;$('#found').innerHTML=found();return}
 if(f.dataset.field!==undefined){
  const a=answerFor(cur().id);a.fields=a.fields||[];a.fields[Number(f.dataset.field)]=f.value;
  fit(f);storeScratch(cur().id,a);return;
 }
 if(['source','stdin'].includes(f.id)){
  if(page==='main'){save('lab'+lang,{code:$('#source').value,stdin:$('#stdin').value});labResult=null}
  else{const a=answerFor(cur().id);a[f.id==='source'?'code':'stdin']=f.value;storeScratch(cur().id,a)}
 }
});
document.addEventListener('click',e=>{
 if(e.target.classList.contains('scrim')){close();return}
 const button=e.target.closest('button[data-a]');
 if(button&&!button.disabled)handle(button.dataset.a);
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')window.appBack();
 if(e.key==='Tab'&&e.target.id==='source'){e.preventDefault();handle('indent')}
});
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden)tick();
 else if(page==='quiz')storeSession();
});
window.addEventListener('resize',()=>document.querySelectorAll('[data-field]').forEach(fit));
applyPref(false);render();tick();setInterval(tick,1000);
})();
