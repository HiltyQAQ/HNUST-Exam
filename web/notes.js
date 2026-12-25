'use strict';
// 笔记与旧版进度分开。每条记录把文字、图片、原题号放在同一事务内提交。
function createNotes({esc,btn,toast}) {
 const $=s=>document.querySelector(s), overlay=$('#noteLayer'), viewer=$('#photoLayer');
 let database=null, mounted=null, dialog=null, preview=null;
 const maximum=6;
 function open(){
  if(database)return database;
  database=new Promise((resolve,reject)=>{
   const request=indexedDB.open('hnust.notes',1);
   request.onupgradeneeded=()=>{
    const store=request.result.createObjectStore('notes',{keyPath:'id',autoIncrement:true});
    store.createIndex('question','qid');
   };
   request.onerror=()=>reject(request.error);
   request.onsuccess=()=>{
    const db=request.result;
    db.onversionchange=()=>{db.close();database=null};
    resolve(db);
   };
  });
  database.catch(()=>{database=null});
  return database;
 }
 async function transaction(mode,work){
  const db=await open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('notes',mode), store=tx.objectStore('notes');
   tx.onabort=()=>reject(tx.error);
   const request=work(store);
   tx.oncomplete=()=>resolve(request.result);
  });
 }
 async function questionIds(){
  // 只读题号，打开笔记列表时不加载所有原图。
  const db=await open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('notes','readonly'),ids=[];
   const keys=tx.objectStore('notes').index('question').openKeyCursor(null,'nextunique');
   keys.onsuccess=()=>{const cursor=keys.result;if(cursor){ids.push(cursor.key);cursor.continue()}};
   tx.onabort=()=>reject(tx.error);
   tx.oncomplete=()=>resolve(ids);
  });
 }
 async function search(text=''){
  const needle=text.trim().toLowerCase();
  if(!needle)return new Set(await questionIds());
  const db=await open();
  return new Promise((resolve,reject)=>{
   // 按题号逐条检索，只保留命中题号。图片不解码，同题命中后跳过后续正文。
   const tx=db.transaction('notes','readonly'),matches=new Set();
   const request=tx.objectStore('notes').index('question').openCursor();
   request.onsuccess=()=>{
    const cursor=request.result;
    if(!cursor)return;
    if(!matches.has(cursor.key)&&(cursor.value.text||'').toLowerCase().includes(needle))matches.add(cursor.key);
    cursor.continue();
   };
   tx.onabort=()=>reject(tx.error);
   tx.oncomplete=()=>resolve(matches);
  });
 }
 function fetchNotes(id){
  return transaction('readonly',store=>store.index('question').getAll(id));
 }
 const release=urls=>urls.splice(0).forEach(url=>URL.revokeObjectURL(url));
 function photoLink(blob,urls){
  const url=URL.createObjectURL(blob);urls.push(url);return url;
 }
 function stamp(ts){
  const d=new Date(ts),two=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}.${two(d.getMonth()+1)}.${two(d.getDate())}　${two(d.getHours())}:${two(d.getMinutes())}`;
 }
 function markup(){
  return '<section class="qNotes" id="qNotes" aria-label="本题笔记"></section>';
 }
 function blank(){
  return btn('note:new',icon('notebook',20)+'<b>记笔记</b><span>文字 / 图片</span>'+icon('next',15),'noteEntry');
 }
 function clear(){
  if(mounted){release(mounted.urls);mounted=null}
 }
 function entry(note,state){
  const pictures=note.photos.map((blob,i)=>{
   const src=photoLink(blob,state.urls);
   return btn('note:photo:'+note.id+':'+i,`<img loading="lazy" src="${src}" alt="查看笔记图片 ${i+1}">`,'noteThumb');
  }).join('');
  return `<article class="noteItem"><div class="noteByline"><time>${stamp(note.at)}</time>${btn('note:edit:'+note.id,icon('edit',15)+'编辑','noteEdit')}</div>
  ${note.text?`<div class="noteCopy">${esc(note.text)}</div>`:''}
  ${pictures?`<div class="notePhotos">${pictures}</div>`:''}</article>`;
 }
 function mount(qid,unlocked,exam=false){
  const target=$('#qNotes');
  if(mounted&&mounted.target===target&&mounted.qid===qid&&mounted.unlocked===unlocked)return;
  clear();
  if(!target)return;
  mounted={target,qid,unlocked,exam,urls:[],list:[]};
  // 未作答时不发起读取，不挂载旧图片、摘要或笔记数量。
  target.innerHTML=blank();
  if(unlocked)refresh(mounted);
 }
 async function refresh(state){
  if(!state||state!==mounted||!state.unlocked)return;
  const ticket=state.ticket={};
  try{
   const records=await fetchNotes(state.qid);
   if(state!==mounted||ticket!==state.ticket||!state.target.isConnected)return;
   release(state.urls);
   state.list=records.sort((a,b)=>b.at-a.at);
   state.target.classList.toggle('hasNotes',!!records.length);
   state.target.innerHTML=!records.length?blank():`<div class="noteHead">${icon('notebook',20)}<b>我的笔记</b><small>${records.length}</small>${btn('note:new',icon('plus',16)+'记笔记','noteEdit')}</div>${state.list.map(note=>entry(note,state)).join('')}`;
  }catch{
   if(state===mounted&&state.target.isConnected)state.target.innerHTML=blank()+btn('note:retry','笔记读取失败，点此重试','noteRetry');
  }
 }
 function notice(message){
  const node=overlay.querySelector('.noteError');if(node)node.textContent=message;
 }
 function editHost(record){
  if(dialog||!mounted)return;
  const d=dialog={host:mounted,record,photos:record?record.photos.slice():[],urls:[],busy:false,confirming:false};
  const title=record?'编辑笔记':'记笔记';
  overlay.innerHTML=`<div class="noteCurtain"><section role="dialog" aria-modal="true" aria-label="${title}" class="noteDialog">
  <div class="noteTitle">${icon('notebook',21)}<h2>${title}</h2>${btn('note:close',icon('close',21),'ib','aria-label="关闭笔记"')}</div>
  <div class="noteBody">
  <textarea id="noteText" aria-label="笔记内容" placeholder="写下解题思路、易错点或一段代码…" rows="5" spellcheck="false" autocapitalize="off" autocorrect="off"></textarea>
  <div id="noteAttachments"></div>
  <input id="noteFile" type="file" accept="image/*" hidden>
  <div class="noteAux">${btn('note:pick',icon('photo',19)+'添加图片','pickImage')}<small id="noteCount"></small></div>
  <div class="noteError" role="status"></div></div>
  <div class="noteActions">${record?btn('note:delete',icon('remove',17)+'删除','noteDelete'):btn('note:close','取消','plain')}${btn('note:save','保存笔记','primary')}</div>
  <div class="confirmNote" hidden></div></section></div>`;
  document.body.classList.add('noting');
  $('#noteText').value=record?record.text:'';
  $('#noteFile').addEventListener('change',async e=>{
   const file=e.target.files[0];e.target.value='';
   if(!file||dialog!==d||d.busy||d.photos.length>=maximum)return;
   busy(d,true);notice('正在处理图片…');
   try{
    const blob=await compress(file);
    if(dialog!==d)return;
    d.photos.push(blob);drawAttachments();notice('');
   }catch(err){notice(err.message||'无法读取这张图片，请换一张重试。')}
   finally{if(dialog===d)busy(d,false)}
  });
  drawAttachments();
  $('#noteText').focus({preventScroll:true});
 }
 function drawAttachments(){
  const d=dialog;
  release(d.urls);
  $('#noteAttachments').innerHTML=d.photos.map((blob,i)=>`<div class="attach">${btn('note:draft:'+i,`<img src="${photoLink(blob,d.urls)}" alt="预览图片 ${i+1}">`,'noteThumb')}${btn('note:remove:'+i,icon('close',15),'dropPhoto',`aria-label="移除图片 ${i+1}"`)}</div>`).join('');
  $('#noteCount').textContent=d.photos.length+' / '+maximum+' 张';
  $('[data-a="note:pick"]').disabled=d.photos.length===maximum;
 }
 function busy(d,value){
  d.busy=value;
  overlay.querySelectorAll('button, textarea').forEach(node=>node.disabled=value);
  if(!value)$('[data-a="note:pick"]').disabled=d.photos.length>=maximum;
 }
 async function compress(file){
  if(!file.size||file.size>24*1024*1024)throw Error('请选择 24 MB 以内的图片。');
  if(!/^image\//i.test(file.type)||/svg/i.test(file.type))throw Error('请选择 JPG、PNG 等常用图片格式。');
  const source=URL.createObjectURL(file),image=new Image();
  try{
   await new Promise((resolve,reject)=>{
    image.onload=resolve;image.onerror=()=>reject(Error('无法打开图片，建议换成 JPG 或 PNG。'));image.src=source;
   });
   const w=image.naturalWidth,h=image.naturalHeight;
   if(!w||!h||w*h>64000000)throw Error('图片尺寸过大，请裁剪后再试。');
   // 绘制后只保存像素。按长边缩小手机照片，保留手写和代码截图的细节。
   const scale=Math.min(1,1920/Math.max(w,h)),canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(scale*w));canvas.height=Math.max(1,Math.round(scale*h));
   const ctx=canvas.getContext('2d');
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));
   canvas.width=canvas.height=1;
   if(!blob)throw Error('图片处理失败，请换一张重试。');
   return blob;
  }finally{image.src='';URL.revokeObjectURL(source)}
 }
 function dirty(d){
  const before=d.record||{photos:[],text:''};
  return $('#noteText').value!==before.text||d.photos.length!==before.photos.length||d.photos.some((blob,i)=>blob!==before.photos[i]);
 }
 function ask(removing){
  dialog.confirming=true;
  const panel=$('.confirmNote');
  panel.hidden=false;
  panel.innerHTML=`<div><h3>${removing?'删除这条笔记？':'放弃未保存的修改？'}</h3><p>${removing?'这条笔记的文字和图片会一起删除。':'返回后将丢失本次编辑的内容。'}</p><div class="pair">${btn('note:keep',removing?'取消':'继续编辑','soft')}${btn(removing?'note:erase':'note:discard',removing?'确认删除':'放弃修改','errorBtn')}</div></div>`;
  panel.querySelector('button').focus({preventScroll:true});
 }
 function dismiss(){
  if(dialog)release(dialog.urls);
  dialog=null;overlay.innerHTML='';document.body.classList.remove('noting');
 }
 async function commit(removing=false){
  const d=dialog;
  // 倒计时结束时页面会自动跳转到成绩单，仍按打开编辑框时的题号提交。
  if(!d||d.busy)return;
  const record=d.record;
  const text=$('#noteText').value;
  if(!removing&&!text.trim()&&!d.photos.length){notice('请写点文字，或添加一张图片。');return}
  d.confirming=false;$('.confirmNote').hidden=true;
  busy(d,true);notice('');
  const item={qid:d.host.qid,text,photos:d.photos,at:Date.now()};
  if(record)item.id=record.id;
  try{
   await transaction('readwrite',store=>removing?store.delete(record.id):store.put(item));
   if(dialog!==d)return;
   dismiss();refresh(d.host);
   toast(removing?'笔记已删除':d.host.unlocked?'笔记已保存':d.host.exam?'已保存，交卷回顾时可查看':'已保存，作答后可查看');
  }catch(e){
   if(dialog!==d)return;
   busy(d,false);
   notice(e&&e.name==='QuotaExceededError'?'设备空间不足，笔记未保存。请释放空间后重试。':'保存失败，内容已保留在编辑框，请重试。');
  }
 }

 function showPhoto(blob){
  if(!blob||preview)return;
  const url=URL.createObjectURL(blob);
  preview=url;
  viewer.innerHTML=`<div role="dialog" class="photoScreen" aria-modal="true" aria-label="查看笔记图片"><div class="photoTop">${btn('note:unzoom','放大','magnify')}${btn('note:exit',icon('close',24),'ib','aria-label="关闭图片"')}</div>
   <div class="photoCanvas"><img alt="笔记图片" src="${url}"></div></div>`;
  document.body.classList.add('viewing');
 }
 function closePhoto(){
  URL.revokeObjectURL(preview);preview=null;viewer.innerHTML='';document.body.classList.remove('viewing');
 }
 function back(){
  if(preview){closePhoto();return true}
  if(!dialog)return false;
  if(dialog.busy)return true;
  if(dialog.confirming){dialog.confirming=false;$('.confirmNote').hidden=true}
  else if(dirty(dialog))ask(false);
  else dismiss();
  return true;
 }
 function handle(action){
  const [,act,id,pos]=action.split(':');
  if(preview){
   if(act==='exit')closePhoto();
   else if(act==='unzoom'){
    const zoom=$('.photoCanvas').classList.toggle('zoomed');
    $('.magnify').textContent=zoom?'适应屏幕':'放大';
   }
   return;
  }
  if(dialog){
   if(dialog.busy)return;
   if(dialog.confirming&&!['discard','erase','keep'].includes(act))return;
   switch(act){
   case 'save':commit();break;
   case 'delete':ask(true);break;
   case 'erase':commit(true);break;
   case 'keep':case 'close':back();break;
   case 'discard':dismiss();break;
   case 'pick':$('#noteFile').click();break;
   case 'draft':showPhoto(dialog.photos[Number(id)]);break;
   case 'remove':dialog.photos.splice(Number(id),1);drawAttachments();notice('');break;
   }
   return;
  }
  if(!mounted)return;
  if(act==='new'){editHost(null);return}
  if(!mounted.unlocked)return;
  if(act==='retry'){refresh(mounted);return}
  const record=mounted.list.find(n=>n.id===Number(id));
  if(!record)return;
  if(act==='photo')showPhoto(record.photos[Number(pos)]);
  if(act==='edit')editHost(record);
 }
 viewer.addEventListener('click',e=>{
  if(e.target.tagName==='IMG')handle('note:unzoom');
  else if(e.target.classList.contains('photoCanvas'))closePhoto();
 });
 overlay.addEventListener('click',e=>{if(e.target.classList.contains('noteCurtain'))back()});
 return {markup,mount,clear,handle,back,questionIds,search,active:()=>!!(dialog||preview)};
}
