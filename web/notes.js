'use strict';
// 笔记与旧版进度分开。每条记录把文字、图片、原题号放在同一事务内提交。
function createNotes({esc,btn,toast}) {
 const $=s=>document.querySelector(s), overlay=$('#noteLayer'), viewer=$('#photoLayer');
 let database=null, mounted=null, dialog=null, preview=null;
 const maximum=6;
 const enabled=()=>!!(window.community&&window.community.enabled());
 const shareLabels={pending:'公开待确认',withdrawing:'待撤回'};
 function visibility(){
  if(!window.community||typeof window.community.pending!=='function')return enabled()?'已公开':'可见性待确认';
  if(window.community.pending())return enabled()?'公开待确认':'隐藏待确认';
  return enabled()?'已公开':'已隐藏';
 }
 window.addEventListener('communityStatus',()=>{
  if(!mounted||!mounted.unlocked)return;
  if(!enabled())clearPeers(mounted);
  else if(!mounted.peers)mountPeers(mounted);
  for(const badge of mounted.target.querySelectorAll('.shareState.published'))badge.textContent=visibility();
 });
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
  return '<section class="qNotes" id="qNotes" aria-label="本题笔记"></section><section id="peerNotes" aria-label="他人的笔记" hidden></section>';
 }
 function blank(){
  return btn('note:new',icon('notebook',20)+'<b>记笔记</b><span>文字 / 图片</span>'+icon('next',15),'noteEntry');
 }
 function clear(){
  const state=mounted;
  if(!state)return;
  mounted=null;
  release(state.urls);
  clearPeers(state);
 }
 function clearPeers(state){
  if(state.peers){
   release(state.peerUrls);
   state.peers.hidden=true;state.peers.textContent='';
   state.peers=null;state.others=[];
   state.service.clearQuestion();
  }
 }
 function entry(note,state){
  const pictures=note.photos.map((blob,i)=>{
   const src=photoLink(blob,state.urls);
   return btn('note:photo:'+note.id+':'+i,`<img loading="lazy" src="${src}" alt="查看笔记图片 ${i+1}">`,'noteThumb');
  }).join('');
  const status=note.share==='public'?visibility():shareLabels[note.share]||(window.community?'仅本机':'');
  const badge=status?'<span class="shareState '+(note.share==='public'?'published':note.share?'pending':'')+'">'+esc(status)+'</span>':'';
  return `<article class="noteItem"><div class="noteByline"><time>${stamp(note.at)}</time>${badge}${btn('note:edit:'+note.id,icon('edit',15)+'编辑','noteEdit')}</div>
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
  if(unlocked){
   refresh(mounted);
   if(enabled())mountPeers(mounted);
  }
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
 // 互通内容只存在于当前题的内存中。迟到的回包不能显示到下一题或重做页面。
 function visible(state){
  return state===mounted&&state.unlocked&&state.peers&&state.peers.isConnected&&enabled();
 }
 function mountPeers(state){
  const peers=$('#peerNotes');
  if(!peers)return;
  Object.assign(state,{peers,service:window.community,others:[],peerUrls:[],offset:0,loading:true,paging:false});
  peers.hidden=false;
  drawPeers(state);
  state.service.mountQuestion(state.qid,result=>{
   if(!visible(state))return;
   // 统计刷新也会回调，保留已展开的图片及后续页的阅读位置。
   if(state.offset||state.paging)return;
   pageResult(state,result);
  });
 }
 function pageResult(state,result){
  state.loading=false;state.paging=false;
  const rows=result&&result.notes;
  state.pageFailed=!Array.isArray(rows);
  if(!state.pageFailed){
   const seen=new Set(state.others.map(item=>item.id));
   for(const row of rows){
    if(!row||!Number.isSafeInteger(row.id)||row.id<1||seen.has(row.id))continue;
    seen.add(row.id);
    state.others.push({
     id:row.id,text:typeof row.text==='string'?row.text:'',
     likes:Number.isSafeInteger(row.likes)&&row.likes>=0?row.likes:0,liked:row.liked===true,
     photoCount:Number.isInteger(row.photoCount)&&row.photoCount>0&&row.photoCount<=maximum?row.photoCount:0
    });
   }
   state.offset+=rows.length;
   state.more=!!result.more&&rows.length>0;
  }
  drawPeers(state);
 }
 async function nextPage(state){
  if(!visible(state)||state.loading||!(state.more||state.pageFailed))return;
  state.loading=state.paging=true;drawPeers(state);
  let result=null;
  try{result=await state.service.call({op:'question',qid:state.qid,offset:state.offset})}catch{}
  if(visible(state))pageResult(state,result);
 }
 const thumbsUp='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h4v11H3zM7 10l4-5 1-3c3 0 4 2 3 5l-1 2h5a2.1 2.1 0 0 1 2 2.6l-2 7.5A2.5 2.5 0 0 1 16.5 21H7"/></svg>';
 function peerCard(row,index){
  const like=btn('note:like:'+row.id,thumbsUp+(row.liked?'已赞 ':'赞 ')+row.likes,'peerLike',
   'aria-pressed="'+row.liked+'"'+(row.voting?' disabled':''));
  let images='';
  if(row.pictures){
   images='<div class="notePhotos">'+row.pictures.map(({src},i)=>btn('note:peerPhoto:'+row.id+':'+i,
    '<img loading="lazy" src="'+src+'" alt="查看公开笔记图片 '+(i+1)+'">','noteThumb')).join('')+'</div>';
  }else if(row.photoCount){
   const label=row.fetching?'读取图片中…':row.failed?'图片加载失败，重试':'查看图片 · '+row.photoCount+' 张';
   images=btn('note:photos:'+row.id,icon('photo',18)+label,'peerPhotos',row.fetching?'disabled':'');
  }
  return '<article class="peerItem" data-peer="'+row.id+'"><div class="noteByline"><b>他人的笔记 '+(index+1)+'</b>'+like+
   '</div>'+(row.text?'<div class="peerCopy">'+esc(row.text)+'</div>':'')+images+'</article>';
 }
 function drawPeers(state){
  if(!visible(state))return;
  // 与服务端的分页顺序一致，点赞后同票时仍按笔记编号倒序。
  state.others.sort((a,b)=>b.likes-a.likes||b.id-a.id);
  let end='';
  if(state.loading)end='<div class="peerHint" role="status">正在加载笔记…</div>';
  else if(state.pageFailed)end=btn('note:more','笔记加载失败，点此重试','noteRetry');
  else if(state.more)end=btn('note:more','加载更多'+icon('down',17),'noteRetry');
  else if(!state.others.length)end='<div class="peerHint">这道题还没有其他同学公开的笔记</div>';
  state.peers.innerHTML='<div class="noteHead">'+icon('books',20)+'<b>他人的笔记</b><small>按赞数排序</small></div>'+
   state.others.map(peerCard).join('')+end;
 }
 async function vote(state,row){
  if(row.voting)return;
  row.voting=true;drawPeers(state);
  try{
   const next=await state.service.call({op:'like',id:row.id,liked:!row.liked});
   if(!visible(state))return;
   if(!Number.isSafeInteger(next.likes)||next.likes<0||typeof next.liked!=='boolean')throw Error();
   row.likes=next.likes;row.liked=next.liked;
  }catch{if(visible(state))toast('点赞未更新，请稍后重试')}
  finally{row.voting=false;drawPeers(state)}
 }
 async function peerPhotos(state,row){
  if(!row.photoCount||row.fetching||row.pictures)return;
  row.fetching=true;drawPeers(state);
  try{
   const {photos}=await state.service.call({op:'photos',id:row.id});
   if(!visible(state))return;
   // 只接收受限大小的 JPEG 数据，禁止把外部网址当图片加载。
   if(!Array.isArray(photos)||photos.length!==row.photoCount||photos.reduce((n,s)=>n+s.length,0)>600000||
    !photos.every(src=>typeof src==='string'&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(src)))throw Error();
   row.pictures=photos.map(src=>{
    const bytes=Uint8Array.from(atob(src.slice(src.indexOf(',')+1)),c=>c.charCodeAt(0));
    const blob=new Blob([bytes],{type:'image/jpeg'});
    return {src:photoLink(blob,state.peerUrls),blob};
   });
   if(!dialog&&photos.length===1)showPhoto(row.pictures[0].blob);
  }catch{row.failed=true}
  finally{row.fetching=false;drawPeers(state)}
 }

 function notice(message){
  const node=overlay.querySelector('.noteError');if(node)node.textContent=message;
 }
 // 公开由作者逐条选择。旧笔记没有 share 字段，绝不会因开启互通自动上传。
 function sharing(d){
  if(!window.community&&!(d.record&&d.record.share))return;
  const share=d.record&&d.record.share;
  d.checked=enabled()&&(share==='public'||share==='pending');
  const label=document.createElement('label');
  label.className='shareChoice';
  label.innerHTML='<input type="checkbox" id="noteShare"><span><b>公开给同学</b><small id="shareDetail"></small></span>';
  $('#noteText').after(label);
  d.choice=label.querySelector('input');
  d.choice.checked=d.checked;
  d.choice.addEventListener('change',()=>{notice('');shareDetails(d)});
  shareDetails(d);
 }
 function shareDetails(d){
  if(!d.choice)return;
  const allowed=enabled(),share=d.record&&d.record.share;
  d.choice.disabled=d.busy||!allowed;
  if(!allowed)d.choice.checked=false;
  const publish=d.choice.checked;
  let detail=allowed?'默认只保存在本机。勾选后，其他同学答题后可见。':'笔记互通已关闭，新笔记只保存在本机。';
  if(publish)detail='将公开文字和压缩后的图片，请勿包含个人信息。取消勾选并保存可撤回。';
  if(share&&!publish)detail=(allowed?'':'笔记互通已关闭。')+'保存时将联网撤回这条公开笔记，保留本机内容。';
  $('#shareDetail').textContent=detail;
  $('[data-a="note:save"]').textContent=publish?(share==='pending'?'重试公开':share==='public'?'更新公开笔记':'保存并公开'):
   share?'保存并撤回':'保存笔记';
 }
 // 公开照片使用单独的缩小副本。逐张编码，控制内存和整条笔记的传输量。
 async function smallPhoto(blob,limit){
  const src=URL.createObjectURL(blob),img=new Image(),canvas=document.createElement('canvas');
  try{
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=src});
   const w=img.naturalWidth,h=img.naturalHeight;
   let scale=Math.min(1,1280/Math.max(w,h));
   for(let step=0;step<7;step++){
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL('image/jpeg',Math.max(.62,.86-step*.07));
    if(!data.startsWith('data:image/jpeg;base64,'))throw Error();
    if(data.length<=limit)return data;
    scale*=Math.min(.87,Math.sqrt(limit/data.length)*1.04);
   }
   throw Error();
  }finally{canvas.width=canvas.height=1;img.src='';URL.revokeObjectURL(src)}
 }
 async function publishNote(item){
  const photos=[];
  let remaining=600000;
  for(const blob of item.photos){
   const copy=await smallPhoto(blob,Math.floor(remaining/(item.photos.length-photos.length)));
   remaining-=copy.length;
   photos.push(copy);
  }
  if(!enabled())throw Error();
  await window.community.call({op:'publish',qid:item.qid,key:String(item.id),text:item.text,photos});
 }
 function withdraw(item){
  return window.community.call({op:'remove',key:String(item.id)});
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
  sharing(d);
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
  shareDetails(d);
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
  return (d.choice&&d.choice.checked!==d.checked)||$('#noteText').value!==before.text||
   d.photos.length!==before.photos.length||d.photos.some((blob,i)=>blob!==before.photos[i]);
 }
 function ask(removing){
  dialog.confirming=true;
  const panel=$('.confirmNote');
  panel.hidden=false;
  panel.innerHTML=`<div><h3>${removing?'删除这条笔记？':'放弃未保存的修改？'}</h3><p>${removing?'这条笔记的文字和图片会一起删除。':'返回后将丢失本次编辑的内容。'}</p><div class="pair">${btn('note:keep',removing?'取消':'继续编辑','soft')}${btn(removing?'note:erase':'note:discard',removing?'确认删除':'放弃修改','errorBtn')}</div></div>`;
  if(removing&&dialog.record.share)panel.querySelector('p').textContent='将先联网撤回公开内容，再删除本机的文字和图片。';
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
  const publish=!!(d.choice&&d.choice.checked&&enabled());
  const item={qid:d.host.qid,text,photos:d.photos.slice(),at:Date.now()};
  if(record)item.id=record.id;
  const previouslyShared=!!(record&&record.share);
  const tooLong=publish&&text.length>4000;
  let warning='';
  try{
   if(removing){
    // 先撤回，再删除本机的唯一关联键。网络失败时仍保留原笔记和撤回能力。
    if(previouslyShared){
     notice('正在撤回公开笔记…');
     warning='无法确认撤回，已保留本机笔记。请联网后重试删除。';
     await withdraw(record);
     warning='已撤回公开内容，本机删除失败，请重试。';
    }
    await transaction('readwrite',store=>store.delete(record.id));
   }else{
    // 先原子保存本地原图及待确认状态，再按同一 ID 幂等公开或撤回。
    if(publish&&(!tooLong||previouslyShared))item.share='pending';
    else if(previouslyShared)item.share='withdrawing';
    item.id=await transaction('readwrite',store=>store.put(item));
    d.record=item;
    if(d.choice)d.checked=d.choice.checked;
    if(tooLong){
     warning='已保存到本机。公开文字限 4000 字，请缩短后重试。'+(previouslyShared?'原公开内容尚未撤回。':'');
     throw Error();
    }
    if(item.share){
     warning=publish?'已保存到本机，公开状态未确认。可重试公开，或取消勾选后保存以撤回。':
      '已保存到本机，未能确认撤回。原内容可能仍公开，请联网后重试。';
     notice(publish?'已保存到本机，正在公开…':'已保存到本机，正在撤回…');
     if(publish)await publishNote(item);
     else await withdraw(item);
     const confirmed={...item};
     if(publish)confirmed.share='public';
     else delete confirmed.share;
     await transaction('readwrite',store=>store.put(confirmed));
    }
   }
   if(dialog!==d)return;
   dismiss();refresh(d.host);
   toast(removing?'笔记已删除':publish?'笔记已保存并公开':previouslyShared?'已撤回公开，本机笔记已保存':
    d.host.unlocked?'笔记已保存':d.host.exam?'已保存，交卷回顾时可查看':'已保存，作答后可查看');
  }catch(e){
   if(dialog!==d)return;
   busy(d,false);
   if(warning){
    refresh(d.host);
    const close=overlay.querySelector('.noteActions .plain');
    if(close)close.textContent='关闭';
    if(!removing&&publish&&e&&e.code==='quota'){
     warning='已保存到本机，公开空间已满。请先撤回其他公开笔记或减少图片后重试。'+(previouslyShared?'原公开内容未更新。':'');
    }
   }
   notice(warning||(e&&e.name==='QuotaExceededError'?'设备空间不足，笔记未保存。请释放空间后重试。':'保存失败，内容已保留在编辑框，请重试。'));
   $('.noteError').scrollIntoView({block:'nearest'});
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
  if(act==='more'){nextPage(mounted);return}
  if(['like','photos','peerPhoto'].includes(act)){
   if(!visible(mounted))return;
   const row=mounted.others.find(n=>n.id===Number(id));
   if(!row)return;
   if(act==='like')vote(mounted,row);
   if(act==='photos')peerPhotos(mounted,row);
   if(act==='peerPhoto'&&row.pictures&&row.pictures[pos])showPhoto(row.pictures[pos].blob);
   return;
  }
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
 return {markup,mount,clear,handle,back,questionIds,active:()=>!!(dialog||preview)};
}
