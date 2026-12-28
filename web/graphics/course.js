'use strict';
// 与原卷分开编号，历史记录只引用固定 ID。每个专题对应一个常规题组。
function graphicsQuestions(){
 const topics=['组合体的尺寸标注','补画三视图漏线','两视图补第三视图','剖视图','螺纹','平面的投影','读图'];
 const pages=[29,18,24,35,45,10,53];
 const questions=window.GRAPHICS_DRILLS.map(d=>({
  id:'EG-'+d.id,lang:'eg',type:'单选',stem:d.q,options:d.options,answer:'ABCD'[d.answer],
  analysis:d.why,tags:[topics[d.topic-1]],lesson:d.page,drawing:d.svg,
  difficulty:d.difficulty
 }));
 const papers=topics.map((title,i)=>({
  title,id:'eg-topic-'+(i+1),lang:'eg',page:pages[i],
  ids:questions.filter(q=>q.tags[0]===title).map(q=>q.id)
 }));
 return {questions,papers};
}

function createGraphics({btn,ib,badge,esc,toast,read,save,done,study,header,switcher,titleRow,nav,progress,bank,refresh,canPractice,practice}){
 const books=window.GRAPHICS_BOOKS;
 const titles={guide:'从零到期末',paper:'模拟卷与加练',key:'图解答案'};
 const pageNo=n=>String(n).padStart(2,'0');
 const guidePage=()=>read('egGuide',0);
 const ids=bank.questions.map(q=>q.id);
 const shortcuts=[['seq','radio','顺序练习'],['exam','timer','模拟考试'],['list:wrong','wrong','错题本'],['list:stars','star','收藏夹']];
 const jump=(page,label)=>btn('eg:guide:'+page,label+icon('next',15),'link');
 const pdfButton=k=>btn('eg:pdf:'+k,icon('update',17)+' PDF','link','aria-label="导出'+titles[k]+' PDF"');
 const search=()=>ib('search','search','搜索题目');
 const sheetButton=(k,i,label,sub)=>btn('eg:'+k+':1',badge(i,k==='key'?4:1)+`<span><b>${label}</b><small>${sub}</small></span>`,'g-sheet');
 function topics(){
  return `<div class="card g-topics">${bank.papers.map(({ids,title,page},i)=>`<div>
   ${btn('eg:guide:'+page,`<em>${pageNo(i+1)}</em><span><b>${title}</b><small>讲义第 ${page} 页</small></span>`,'g-lesson')}
   ${btn('paper:'+i,`练习 ${done(ids)}/${ids.length}`,'g-try','aria-label="'+title+' 练习"')}
  </div>`).join('')}</div>`;
 }
 function home(){
  const last=guidePage(),exam=read('exameg',null),activity=exam||read('lasteg',null);
  return header('',search()+ib('settings','sliders','显示设置'))+`<main>${switcher()}
  <div class="homeGrid"><div>
   <section class="hero g-hero">
    <img src="graphics/step.svg" alt="">
    <h2>从零学工程图学</h2>
    <div class="heroCount">${last?'上次读到第 '+last+' 页':'七个考点 · 63 页图解'}</div>
    ${progress(last,books.guide.length)}
    ${btn('eg:guide:'+(last||4),(last?'继续阅读':'从三视图开始')+icon('arrow',17),'start')}
   </section>
   <div class="shortcuts">${shortcuts.map(([a,i,t],k)=>btn(a,badge(i,k)+t)).join('')}</div>
   ${study.home('eg')}
   ${activity?btn(exam?'exam':'resume',icon('clock',19)+`<span>${exam?'未交卷':'上次练到'} · ${esc(activity.title)}</span><small>${activity.i+1} / ${activity.ids.length}</small>`+icon('next',15),'resume'):''}
   ${titleRow('纸笔作图',btn('tab:2','全部资料'+icon('next',15),'link'))}
   <div class="g-pair">${sheetButton('paper','edit','模拟卷与加练','7 题 + 4 道加练')}${sheetButton('key','review','图解答案','逐题对照评分')}</div>
  </div><div>
   ${titleRow('七个考点',btn('tab:1','已练 '+done(ids)+' / '+ids.length+' 题'+icon('next',15),'link'))}
   ${topics()}
  </div></div></main>`+nav();
 }
 function library(){
  return header('题库',search())+`<main>${switcher()}
   <section class="card g-bank"><h2>专题单选</h2><small>已练 ${done(ids)} / ${ids.length} 题</small>
    ${progress(done(ids),ids.length)}
    ${btn('seq','顺序练习','primary')}${btn('random','随机练习','soft')}
   </section>
   ${titleRow('分专题练习',btn('exam','计时模考'+icon('next',15),'link'))}
   ${topics()}</main>`+nav();
 }
 function resources(){
  const items=[['guide','review','63 页 · 14 个分步演示，58 道自测'],['paper','edit','12 页 · 90 分钟作图卷与 4 道加练'],['key','radio','12 页 · 同页图解和评分点']];
  const shortcuts=[[2,'课本与讲义对照表'],[3,'七次学习计划'],[4,'三视图入门'],[9,'跟画一块台阶座'],[61,'移动一个孔，观察三视图'],[62,'交卷前检查'],[63,'资料索引与使用范围']];
  return header('图学资料',ib('settings','sliders','显示设置'))+`<main>${switcher()}
   ${titleRow('离线学习',guidePage()?jump(guidePage(),'续读第 '+guidePage()+' 页'):'')}
   <div class="card g-files">${items.map(([k,i,desc],n)=>`<div>
    ${btn('eg:'+k+':1',badge(i,n)+`<span><b>${titles[k]}</b><small>${desc}</small></span>`,'g-lesson')}
    ${pdfButton(k)}</div>`).join('')}</div>
   <p class="g-hint">点书名直接阅读。需要打印时，点 PDF 保存到本机，建议用 A4 纸单面打印。纸笔作图请按图解答案自评。</p>
   ${titleRow('快速翻到')}
   <section class="card rows">${shortcuts.map(([n,text])=>btn('eg:guide:'+n,`<em>${pageNo(n)}</em><b>${text}</b>${icon('next',16)}`,'row g-index')).join('')}</section>
  </main>`+nav();
 }

 // 保持原题、笔记和滚动位置。阅读器在同一文档内只挂载当前页。
 const reader=document.createElement('div');
 reader.id='graphicsReader';reader.hidden=true;
 reader.setAttribute('role','dialog');reader.setAttribute('aria-modal','true');
 reader.setAttribute('aria-label','工程图学阅读器');
 document.body.appendChild(reader);
 let current='guide',number=1,previousFocus=null,exporting=false;
 const get=q=>reader.querySelector(q);
 function show(k,n){
  if(!Object.prototype.hasOwnProperty.call(books,k)||!Number.isInteger(n)||!books[k][n-1])return;
  if(reader.hidden){
   previousFocus=document.activeElement;
   document.getElementById('app').setAttribute('inert','');
   document.body.classList.add('g-open');
   reader.hidden=false;
  }
  current=k;number=n;
  if(k==='guide')save('egGuide',n);
  const list=books[k],[section,title,lead,body]=list[n-1];
  const go=(delta,label)=>btn('eg:'+k+':'+(n+delta),label,'g-flip',list[n-1+delta]?'':'disabled');
  const pair=k==='paper'?btn('eg:key:'+n,'查看图解'+icon('arrow',16),'link'):k==='key'?btn('eg:paper:'+n,'返回题面'+icon('arrow',16),'link'):'';
  const topic=k==='guide'?bank.papers.findIndex(p=>books.guide[p.page-1][0]===section):-1;
  const drill=topic>=0&&canPractice()?btn('eg:practice:'+topic,'练习本节 5 题'+icon('arrow',17),'link'):'';
  reader.innerHTML=`<div class="g-tools">${ib('eg:close','back','关闭阅读器')}<b>${titles[k]}</b>
   ${pair}${pdfButton(k)}</div>
   <div class="g-scroll"><article class="g-copy">
    <div class="g-kicker">${esc(section)}<small>${pageNo(n)} / ${list.length}</small></div>
    ${k==='guide'&&n===1?'':`<h1>${esc(title)}</h1><p class="g-lead">${esc(lead)}</p>`}
    ${body}
    <div class="g-end">${pair||drill||'<small>第一角画法 · 长度单位 mm</small>'}</div>
   </article></div>
   <div class="g-foot">${go(-1,icon('back',16)+'上一页')}
    <label>${icon('grid',17)}目录 · ${n}/${list.length}
     <select aria-label="按目录跳转">${list.map((r,i)=>`<option value="${i+1}" ${i+1===n?'selected':''}>${pageNo(i+1)}　${esc(r[1])}</option>`).join('')}</select>
    </label>${go(1,'下一页'+icon('next',16))}
   </div>`;
  get('select').onchange=e=>show(current,Number(e.target.value));
  for(const table of reader.querySelectorAll('table'))wrap(table,'g-table');
  for(const svg of reader.querySelectorAll('.g-copy figure svg')){
   const frame=wrap(svg,'g-figure');
   frame.tabIndex=0;frame.setAttribute('role','button');frame.setAttribute('aria-label','放大或还原图示');
   frame.setAttribute('aria-pressed','false');
   frame.onclick=e=>zoom(frame,e.clientX);
   frame.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();zoom(frame)}};
  }
  if(get('.g-figure'))get('.g-figure').insertAdjacentHTML('afterend','<small class="g-zoomtip">点图放大 · 滑动看细节 · 再点还原</small>');
  for(const demo of reader.querySelectorAll('.demo')){
   const choices=[...demo.querySelectorAll('.stage button')];
   function stage(index){
    choices.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
    demo.querySelectorAll('.step').forEach(g=>g.style.display=Number(g.dataset.s)<=index?'':'none');
   }
   choices.forEach((b,i)=>b.onclick=()=>stage(i));stage(0);
  }
  if(get('#dx'))setupHole();
  get('.g-tools button').focus({preventScroll:true});
 }
 function wrap(child,cls){
  const container=document.createElement('div');container.className=cls;
  child.before(container);container.appendChild(child);return container;
 }
 function zoom(frame,x){
  const ratio=x?(x-frame.getBoundingClientRect().left)/frame.clientWidth:0.5;
  const large=frame.classList.toggle('large');
  frame.setAttribute('aria-pressed',String(large));
  frame.scrollLeft=large?(frame.scrollWidth-frame.clientWidth)*ratio:0;
 }
 function setupHole(){
  const dx=get('#dx'),dy=get('#dy');
  function draw(){
   const x=Number(dx.value),y=Number(dy.value),u=(x-54)*3.5,v=(y-30)*3.5;
   get('#vx').textContent=x;get('#vy').textContent=y;
   get('#move-front').setAttribute('transform',`translate(${u} 0)`);
   get('#move-side').setAttribute('transform',`translate(${v} 0)`);
   get('#move-plan').setAttribute('transform',`translate(${u} ${v})`);
   get('#front-q').textContent=`主视　${x-6} 和 ${x+6}`;
   get('#side-q').textContent=`左视　${y-6} 和 ${y+6}`;
  }
  dx.oninput=dy.oninput=draw;get('#again').onclick=()=>{dx.value=54;dy.value=30;draw()};draw();
 }
 function close(){
  reader.hidden=true;reader.innerHTML='';
  document.body.classList.remove('g-open');
  document.getElementById('app').removeAttribute('inert');
  refresh();
  if(previousFocus&&previousFocus.isConnected)previousFocus.focus({preventScroll:true});
  previousFocus=null;
 }
 function back(){
  if(reader.hidden)return false;
  const large=get('.g-figure.large');
  if(large)zoom(large);else close();
  return true;
 }
 window.onGraphicsResult=status=>{
  exporting=false;
  toast(status==='done'?'PDF 已保存':status==='cancel'?'已取消保存':'保存失败，请检查存储空间或更换位置');
 };
 function exportPdf(k){
  if(!Object.prototype.hasOwnProperty.call(titles,k))return;
  if(exporting){toast('正在保存，请稍候');return}
  if(navigator.userAgent.includes('HNUST/Android')){
   exporting=true;
   if(window.prompt('hnust:graphics',k)!=='ok')window.onGraphicsResult('error');
  }else{
   const a=document.createElement('a');a.href='graphics/'+k+'.pdf';a.download='工程图学-'+titles[k]+'.pdf';a.click();
  }
 }
 function handle(action){
  const [,k,v]=action.split(':');
  if(k==='close')close();
  else if(k==='pdf')exportPdf(v);
  else if(k==='practice'&&canPractice()&&bank.papers[Number(v)]){
   close();practice(Number(v));
  }
  else show(k,Number(v));
 }
 return {home,library,resources,back,handle};
}
