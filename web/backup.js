'use strict';
// .hnust 是 UTF-8 分行文件。首行保存结构化记录，其后每条笔记及每张 JPEG 各占一行。
// 末行校验所有行的顺序和内容。校验仅用于识别损坏，导入时还要逐字段检查类型和范围。
function createBackup({btn,esc,byId,icon,papers=window.BANK.papers}){
 const prefix='hnust.mobile.1.', MiB=1024*1024, maxFile=96*MiB, maxPhoto=8*MiB;
 const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
 const dict=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const integer=(v,max,min=0)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
 const timestamp=v=>integer(v,8640000000000000);
 const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 const string=(v,n)=>typeof v==='string'&&v.length<=n;
 const courses=['c','py','eg'],maxExams=20;
 const language=v=>courses.includes(v);
 const question=(id,lang)=>typeof id==='string'&&own(byId,id)&&(!lang||byId[id].lang===lang);
 // 由当前三科的实际题目、试卷和知识点建立白名单。工程图学没有代码实验室。
 const knownCursors={},counts={};
 const keys=new Set(['pref','results','stars','exams','daily','egGuide','labc','labpy']);
 for(const l of courses){
  const known=knownCursors[l]=new Set(['seq','random','list','today','review']);
  for(let i=0;i<(l==='eg'?1:6);i++)known.add('type'+i);
  for(const p of papers)if(p.lang===l)known.add(p.id);
  const qs=Object.values(byId).filter(q=>q.lang===l);
  counts[l]=qs.length;
  for(const q of qs)for(const tag of q.tags)known.add('tag'+tag);
  for(const k of ['target','pos','last'])keys.add(k+l);
  for(const name of known)keys.add('cursor:'+l+name);
 }
 const acceptKey=k=>keys.has(k)||(k.startsWith('scratch:')&&question(k.slice(8)));
 const $=s=>root.querySelector(s);
 const root=document.createElement('div');
 root.id='backupLayer';root.hidden=true;document.body.appendChild(root);
 let mode='closed',candidate=null,channel=null,previousFocus=null;
 class BackupError extends Error{}
 const invalid='文件格式、题号或记录内容不正确，请选择完整的本应用备份。';
 const tooLarge='数据超出本机备份限制。文件最大 96 MiB，单张图片最大 8 MiB。';
 function check(condition,message=invalid){if(!condition)throw new BackupError(message)}
 function plainMap(value,convert){
  check(dict(value));const out={};
  for(const [id,item] of Object.entries(value)){
   check(question(id));out[id]=convert(item,id);
  }
  return out;
 }
 function result(v){
  check(dict(v)&&typeof v.ok==='boolean'&&timestamp(v.at)&&integer(v.tries,1000000000,1));
  const entry={ok:v.ok,at:v.at,tries:v.tries};
  if(own(v,'stage')){check(integer(v.stage,3));entry.stage=v.stage}
  if(own(v,'due')){check(validDay(v.due));entry.due=v.due}
  if(own(v,'mistakes')){check(integer(v.mistakes,1000000000));entry.mistakes=v.mistakes}
  return entry;
 }
 function draft(v,id){
  check(dict(v));const a={checked:false};
  if(own(v,'fields')){
   check(Array.isArray(v.fields)&&byId[id].blanks&&v.fields.length<=byId[id].blanks.length);
   a.fields=v.fields.map(s=>{check(s===null||string(s,1000));return s});
  }
  for(const key of ['code','stdin'])if(own(v,key)){check(string(v[key],65536));a[key]=v[key]}
  return a;
 }
 function ids(v,lang){
  check(Array.isArray(v)&&integer(v.length,counts[lang],1)&&new Set(v).size===v.length&&v.every(id=>question(id,lang)));
  return v;
 }
 function exam(v){
  check(dict(v)&&language(v.lang)&&timestamp(v.start)&&timestamp(v.end)&&v.end>=v.start&&dict(v.answers));
  const list=ids(v.ids,v.lang),answers={};let right=0;
  check((v.lang==='eg'?[10,20,35]:[10,20,50]).includes(list.length));
  for(const id of list){
   const q=byId[id],a=v.answers[id];
   check(q.options.length&&dict(a)&&(!own(a,'ch')||typeof a.ch==='string'&&'ABCD'.slice(0,q.options.length).split('').includes(a.ch)));
   const ok=a.ch===q.answer;if(ok)right++;
   answers[id]={ch:a.ch,ok,checked:true};
  }
  return {lang:v.lang,title:'试卷回顾',ids:list,answers,end:v.end,start:v.start,right,score:Math.round(right*100/list.length),report:true};
 }
 function daily(v){
  check(dict(v)&&Object.keys(v).length<=30);const out={};
  for(const [day,items] of Object.entries(v)){
   check(validDay(day));
   out[day]=plainMap(items,value=>{check(typeof value==='boolean');return value});
  }
  return out;
 }
 function clean(k,v){
  check(acceptKey(k));
  if(k==='egGuide'){check(integer(v,63,1));return v}
  if(k==='results')return plainMap(v,result);
  if(k==='stars')return plainMap(v,t=>{check(timestamp(t));return t});
  if(k==='daily')return daily(v);
  if(k==='pref'){
   check(dict(v)&&language(v.lang)&&integer(v.size,3)&&['auto','light','dark'].includes(v.theme)&&typeof v.wrap==='boolean');
   const clean={lang:v.lang,size:v.size,theme:v.theme,wrap:v.wrap};
   if(own(v,'focus')){check(typeof v.focus==='boolean');clean.focus=v.focus}
   return clean;
  }
  if(k==='exams'){
   check(Array.isArray(v)&&v.length<=courses.length*maxExams);
   const list=v.map(exam);
   for(const lang of courses)check(list.filter(x=>x.lang===lang).length<=maxExams);
   return list;
  }
  if(k.startsWith('target')){check((k==='targeteg'?[5,10,20,30,35]:[5,10,20,30,50]).includes(v));return v}
  if(k.startsWith('cursor:')){
   const lang=courses.find(l=>k.startsWith('cursor:'+l));
   check(integer(v,counts[lang]-1));return v;
  }
  if(k.startsWith('scratch:'))return draft(v,k.slice(8));
  check(dict(v));
  if(k.startsWith('lab')){
   check(string(v.code,65536)&&string(v.stdin,65536));return {code:v.code,stdin:v.stdin};
  }
  if(k.startsWith('pos')){
   const lang=k.slice(3);
   check(question(v.id,lang)&&integer(v.i,counts[lang]-1));return {id:v.id,i:v.i};
  }
  // 只恢复已知练习入口、题号和游标。页面状态和模考会话不能由文件指定。
  const lang=k.slice(4),list=ids(v.ids,lang);
  check(knownCursors[lang].has(v.key)&&integer(v.i,list.length-1)&&string(v.title,200)&&!/[<>\x00]/.test(v.title));
  return {title:v.title,key:v.key,ids:list,i:v.i,answers:{},transient:v.transient===true};
 }
 function readLocal(){
  const records={};
  for(const name of Object.keys(localStorage)){
   if(!name.startsWith(prefix))continue;
   const k=name.slice(prefix.length);
   if(acceptKey(k))records[k]=clean(k,JSON.parse(localStorage.getItem(name)));
  }
  return records;
 }
 function openDB(){
  return new Promise((resolve,reject)=>{
   const req=indexedDB.open('hnust.notes',1);
   req.onupgradeneeded=()=>{
    const notes=req.result.createObjectStore('notes',{keyPath:'id',autoIncrement:true});
    notes.createIndex('question','qid');
   };
   req.onerror=()=>reject(req.error);
   req.onsuccess=()=>resolve(req.result);
  });
 }
 async function localNotes(){
  const db=await openDB();
  try{
   return await new Promise((resolve,reject)=>{
    const tx=db.transaction('notes','readonly'),request=tx.objectStore('notes').getAll();
    tx.oncomplete=()=>resolve(request.result);tx.onabort=()=>reject(tx.error);
   });
  }finally{db.close()}
 }
 function noteMeta(v,count){
  check(dict(v)&&question(v.qid)&&timestamp(v.at)&&string(v.text,1024*1024)&&integer(count,6)&&(v.text.trim()||count));
  return {qid:v.qid,at:v.at,text:v.text,count};
 }
 function fileData(blob,asURL=false){
  return new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);
   if(asURL)reader.readAsDataURL(blob);else reader.readAsArrayBuffer(blob);
  });
 }
 const bytes=text=>new TextEncoder().encode(text);
 async function sha(data){
  const hash=await crypto.subtle.digest('SHA-256',typeof data==='string'?bytes(data):data);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 }
 async function photo(line){
  const header='data:image/jpeg;base64,';
  check(line.startsWith(header)&&line.length<=header.length+4*Math.ceil(maxPhoto/3));
  const base=line.slice(header.length);
  check(base.length%4===0&&/^[a-zA-Z0-9+/]+={0,2}$/.test(base));
  const raw=atob(base);
  check(raw.length<=maxPhoto&&raw.startsWith('\xff\xd8\xff')&&raw.endsWith('\xff\xd9'));
  const data=new Uint8Array(raw.length);
  for(let j=0;j<raw.length;j++)data[j]=raw.charCodeAt(j);
  // 本应用保存的是长边不超过 1920 像素的 JPEG。先读帧头，避免解码异常大图。
  const view=new DataView(data.buffer);
  let frame=false;
  for(let p=2;p+8<data.length;){
   check(data[p++]===255);
   const marker=data[p++],length=view.getUint16(p);
   check(length>=2&&p+length<=data.length);
   if(marker===192||marker===194){
    check(length>=8&&integer(view.getUint16(p+3),1920,1)&&integer(view.getUint16(p+5),1920,1));
    frame=true;break;
   }
   p+=length;
  }
  check(frame);
  const blob=new Blob([data],{type:'image/jpeg'}),url=URL.createObjectURL(blob),image=new Image();
  try{
   await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url});
   check(image.naturalWidth>0&&image.naturalHeight>0&&Math.max(image.naturalWidth,image.naturalHeight)<=1920);
  }finally{image.src='';URL.revokeObjectURL(url)}
  return blob;
 }
 async function* lines(file){
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let buffer='';
  for(let offset=0;offset<file.size;offset+=256*1024){
   buffer+=decoder.decode(await fileData(file.slice(offset,offset+256*1024)),{stream:true});
   let pos;
   while((pos=buffer.indexOf('\n'))!==-1){
    check(pos>0&&pos<=12*MiB);yield buffer.slice(0,pos);buffer=buffer.slice(pos+1);
   }
   check(buffer.length<=12*MiB);
   progress('正在校验备份',Math.min(file.size,offset+256*1024),file.size);
  }
  check(buffer+decoder.decode()==='');
 }
 async function decode(file){
  check(/\.hnust$/i.test(file.name)&&file.size>0,'请选择扩展名为 .hnust 的备份文件。');
  check(file.size<=maxFile,tooLarge);
  const source=lines(file),sums=[];
  async function take(){
   const {value,done}=await source.next();check(!done);
   sums.push(await sha(value));return value;
  }
  const head=JSON.parse(await take());
  check(dict(head)&&head.format==='HNUST'&&head.version===1&&timestamp(head.created)&&dict(head.records)&&integer(head.count,20000));
  const records={},notes=[];
  for(const [k,v] of Object.entries(head.records))records[k]=clean(k,v);
  for(let i=0;i<head.count;i++){
   const raw=JSON.parse(await take());
   const {qid,at,text,count}=noteMeta(raw,raw.count),photos=[];
   for(let n=0;n<count;n++)photos.push(await photo(await take()));
   notes.push({qid,at,text,photos});
  }
  const footer=await source.next();
  check(footer.value==='SHA256 '+await sha(sums.join(''))&&(await source.next()).done,'备份校验失败，文件可能已损坏或写入不完整。');
  return {records,notes,created:head.created};
 }

 // 按键补缺。旧设备上已有的同题记录、同日进度、成绩、偏好、代码和游标优先。
 function merge(k,old,v){
  if(k==='results'||k==='stars'){
   const out={...old};
   for(const id of Object.keys(v))if(!own(old,id))out[id]=v[id];
   return out;
  }
  if(k==='daily'){
   const out=JSON.parse(JSON.stringify(old));
   for(const day of Object.keys(v).sort().reverse()){
    if(!out[day]&&Object.keys(out).length>=30)continue;
    out[day]=merge('results',out[day]||{},v[day]);
   }
   return out;
  }
  if(k==='exams'){
   const rows=old.slice();
   for(const exam of v){
    const same=rows.filter(x=>x.lang===exam.lang);
    if(same.length<maxExams&&!same.some(x=>x.start===exam.start&&x.end===exam.end))rows.push(exam);
   }
   return rows.length===old.length?old:rows.sort((a,b)=>b.end-a.end);
  }
  return old;
 }
 async function fingerprint(note){
  const hashes=[];
  for(const blob of note.photos)hashes.push(await sha(await fileData(blob)));
  return sha(JSON.stringify([note.qid,note.at,note.text,hashes]));
 }
 async function plan(data){
  const changes=[],added=[],existing=await localNotes();
  const stamps=new Set(data.notes.map(n=>n.qid+':'+n.at)),seen=new Set();
  for(const n of existing)if(stamps.has(n.qid+':'+n.at))seen.add(await fingerprint(n));
  for(const note of data.notes){
   const hash=await fingerprint(note);
   if(!seen.has(hash)){added.push(note);seen.add(hash)}
  }
  let questions=0,stars=0,exams=0;
  for(const [key,v] of Object.entries(data.records)){
   const before=localStorage.getItem(prefix+key);
   const old=before===null?null:JSON.parse(before);
   let next=v;
   if(before!==null){
    clean(key,old);
    next=merge(key,old,v);
   }
   const after=JSON.stringify(next);
   if(after===before)continue;
   if(key==='results')questions=Object.keys(next).length-Object.keys(old||{}).length;
   if(key==='stars')stars=Object.keys(next).length-Object.keys(old||{}).length;
   if(key==='exams')exams=next.length-(old||[]).length;
   changes.push({name:prefix+key,before,after});
  }
  return {changes,added,questions,stars,exams,created:data.created};
 }
 async function commit({changes,added}){
  const db=await openDB();
  try{
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('notes','readwrite'),store=tx.objectStore('notes'),written=[];
    let failure;
    tx.oncomplete=resolve;
    tx.onabort=()=>{
     // 同一批 IDB 添加会一起回滚。仅还原本次写入且仍未被其他操作修改的键。
     try{
      for(const {name,before,after} of written.reverse())if(localStorage.getItem(name)===after){
       if(before===null)localStorage.removeItem(name);else localStorage.setItem(name,before);
      }
     }finally{reject(failure||tx.error)}
    };
    try{
     let last;
     for(const n of added)last=store.add(n);
     // 在最后一个请求成功、事务仍活跃时同步写入 localStorage，失败立即中止。
     (last||store.count()).onsuccess=()=>{
      try{
       for(const item of changes){
        check(localStorage.getItem(item.name)===item.before,'本机数据刚刚发生变化，请重新选择备份。');
        localStorage.setItem(item.name,item.after);written.push(item);
       }
      }catch(err){failure=err;tx.abort()}
     };
    }catch(err){failure=err;tx.abort()}
   });
  }finally{db.close()}
 }

 // 每次等待原生层回执后再发送下一段，不能在 UTF-16 代理对中间切断。
 window.onBackupResult=status=>{
  const request=channel;
  if(!request)return;
  channel=null;clearTimeout(request.timer);
  if(status===request.expected)request.resolve();
  else request.reject(new BackupError(status==='cancel'?'已取消导出。':'写入未完成，请检查保存位置和剩余空间，重新导出。'));
 };
 function send(command,expected){
  return new Promise((resolve,reject)=>{
   channel={expected,resolve,reject};
   if(command!=='begin')channel.timer=setTimeout(()=>window.onBackupResult('error'),60000);
   let response;
   try{response=window.prompt('hnust:backup',command)}catch{}
   if(response!=='ok')window.onBackupResult('error');
  });
 }
 async function exportFile(){
  show('busy','导出备份',loading('正在整理本机记录'));
  const notes=await localNotes();
  check(notes.length<=20000,tooLarge);
  const head=JSON.stringify({format:'HNUST',version:1,created:Date.now(),records:readLocal(),count:notes.length});
  check(head.length<=12*MiB,tooLarge);
  let size=bytes(head).length+1+72;
  const parts=[head];
  for(const n of notes){
   const line=JSON.stringify(noteMeta(n,n.photos.length));
   size+=bytes(line).length+1;parts.push(line);
   for(const blob of n.photos){
    check(blob.type==='image/jpeg'&&blob.size<=maxPhoto,tooLarge);
    size+=24+4*Math.ceil(blob.size/3);parts.push(blob);
   }
   check(size<=maxFile,tooLarge);
  }
  const sums=[];let sent=0,opened=false;
  try{
   progress('请选择保存位置',0,size);
   await send('begin','ready');opened=true;
   let pending='';
   async function write(line,final=false){
    const text=pending+line+'\n';let offset=0;
    while(text.length-offset>=48000||(final&&offset<text.length)){
     let end=Math.min(text.length,offset+48000);
     if(end<text.length&&/[\ud800-\udbff]/.test(text[end-1]))end--;
     const chunk=text.slice(offset,end);
     await send('write:'+chunk,'next');
     sent+=bytes(chunk).length;offset=end;progress('正在写入文件',sent,size);
    }
    pending=text.slice(offset);
   }
   for(const part of parts){
    const line=typeof part==='string'?part:await fileData(part,true);
    sums.push(await sha(line));await write(line);
   }
   await write('SHA256 '+await sha(sums.join('')),true);
   await send('end','done');opened=false;
  }finally{
   if(opened)try{window.prompt('hnust:backup','abort')}catch{}
  }
  home('已保存备份，包含 '+notes.length+' 条笔记。请将文件妥善保管。');
 }

 function show(state,title,body){
  mode=state;root.hidden=false;document.body.classList.add('backingUp');
  root.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="backupTitle" class="backupPanel">'+
   '<div class="backupTop"><h2 id="backupTitle" tabindex="-1">'+esc(title)+'</h2>'+
   (state==='busy'?'':btn('backup:close',icon('close',21),'ib','aria-label="关闭备份窗口"'))+
   '</div><div class="backupBody">'+body+'</div></section>';
  $('#backupTitle').focus({preventScroll:true});
 }
 function home(message='',error=false){
  candidate=null;
  show('home','备份与恢复',
   (message?'<p role="status" class="'+(error?'backupError':'backupSuccess')+'">'+esc(message)+'</p>':'')+
   '<p>把学习记录存成一个 <b>.hnust</b> 文件，换手机时可从文件恢复。</p>'+
   '<div class="backupInfo"><b>C 语言、Python、工程图学</b><p>包含三科的错题、收藏、进度、复习计划、每日目标、已交卷模考、图文笔记，以及工程图学教程阅读页码、编程草稿、实验室代码和显示设置。</p></div>'+
   '<p>不含未交卷模考和旧版联网数据。文件未加密，请勿发给他人。最大 96 MiB。</p>'+
   btn('backup:export','导出到文件','primary')+btn('backup:import','选择备份文件','soft')+
   '<input type="file" hidden id="backupFile">');
  $('#backupFile').addEventListener('change',event=>{
   const file=event.target.files[0];
   if(file&&mode==='home')guard(()=>preview(file));
  });
 }
 function loading(message){return '<p role="status" id="backupStatus">'+esc(message)+'</p><progress max="100"></progress>'}
 function progress(label,done,total){
  const value=Math.floor(done*100/total);
  $('#backupStatus').textContent=label+(done?' · '+value+'%':'');$('progress').value=value;
 }
 async function preview(file){
  show('busy','检查备份',loading('正在读取文件'));
  const data=await decode(file);
  const next=await plan(data);
  if(!next.added.length&&!next.changes.length){home('这些内容已在本机，无需重复导入。');return}
  candidate=next;
  const stat=(n,label)=>'<span><b>'+n+'</b>'+label+'</span>';
  const number=next.changes.filter(item=>!['results','stars','exams'].includes(item.name.slice(prefix.length))).length;
  show('confirm','确认合并备份',
   '<p>备份时间　'+esc(new Date(next.created).toLocaleString())+'</p><div class="backupStats">'+
   stat(next.questions,'新增答题')+stat(next.stars,'新增收藏')+stat(next.added.length,'新增笔记')+stat(next.exams,'新增成绩')+'</div>'+
   '<p>另有 '+number+' 项设置、进度或草稿可补充。相同题号的记录以本机为准，已有笔记不覆盖，重复笔记跳过。每科保留最多 20 次成绩。</p>'+
   '<p>请只导入可信文件。合并完成后页面会刷新。</p><div class="backupActions">'+
   btn('backup:cancel','取消','soft')+btn('backup:confirm','确认合并','primary')+'</div>');
 }
 async function guard(work){
  try{await work()}
  catch(error){
   home(error instanceof BackupError?error.message:error&&error.name==='QuotaExceededError'?
    '本机空间不足，导入已取消，请释放空间后重试。':'无法完成操作，请检查文件是否完整、本机存储空间是否充足。',true);
  }
 }
 function close(){
  if(mode==='busy')return;
  if(mode==='done'){window.location.reload();return}
  root.hidden=true;root.innerHTML='';mode='closed';candidate=null;
  document.body.classList.remove('backingUp');
  if(previousFocus&&previousFocus.isConnected)previousFocus.focus({preventScroll:true});
 }
 function handle(action){
  if(action==='backup:close')return close();
  if(mode==='home'){
   if(action==='backup:import')$('#backupFile').click();
   if(action==='backup:export')guard(exportFile);
  }else if(mode==='confirm'){
   if(action==='backup:cancel')home();
   if(action==='backup:confirm')guard(async()=>{
    show('busy','合并备份',loading('正在写入本机，请勿退出'));
    await commit(candidate);candidate=null;
    show('done','恢复完成','<p role="status">备份已合并，正在刷新学习记录…</p>');
    setTimeout(()=>window.location.reload(),650);
   });
  }
 }
 return {
  open(){if(mode==='closed'){previousFocus=document.activeElement;home()}},
  active:()=>mode!=='closed',handle,
  back(){if(mode==='closed')return false;if(mode==='confirm')home();else close();return true}
 };
}
