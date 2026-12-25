import questionIds from './ids.js';

const utf8=new TextEncoder();
const ok={ok:true};
const pageSize=6;
const maxBody=700000;
const jpeg='data:image/jpeg;base64,';
const buckets=new Map();
class ApiError extends Error {
  constructor(status,code){super(code);this.status=status}
}
function requireValue(test,code='invalid_request',status=400){
  if(!test)throw new ApiError(status,code);
}
function reply(data,status=200){
  return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
async function digest(value){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(value)));
  return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
}

// 每个 Worker 实例只在内存中短暂计数，不将请求头或网络地址写入数据库。
function limit(key,cost,capacity){
  const minute=Math.floor(Date.now()/60000);
  const bucket=buckets.get(key);
  const used=(bucket?.minute===minute?bucket.used:0)+cost;
  requireValue(used<=capacity,'rate_limited',429);
  if(buckets.size>=4096)buckets.delete(buckets.keys().next().value);
  buckets.set(key,{minute,used});
}
async function parseBody(request){
  requireValue(/^application\/json(?:\s*;.*)?$/i.test(request.headers.get('content-type')||''),'content_type',415);
  requireValue(Number(request.headers.get('content-length')||0)<=maxBody,'too_large',413);
  requireValue(request.body,'invalid_json');
  const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,text='';
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.length;
      if(bytes>maxBody){await reader.cancel();throw new ApiError(413,'too_large')}
      text+=decoder.decode(value,{stream:true});
    }
    const data=JSON.parse(text+decoder.decode());
    requireValue(data&&typeof data==='object'&&!Array.isArray(data));
    return data;
  }catch(err){
    if(err instanceof ApiError)throw err;
    throw new ApiError(400,'invalid_json');
  }
}
function validateNote({text,photos}){
  requireValue(typeof text==='string'&&text.length<=4000&&!text.includes('\0'),'invalid_text');
  requireValue(Array.isArray(photos)&&photos.length<=6&&(text.trim()||photos.length),'invalid_note');
  let chars=0;
  for(const uri of photos){
    requireValue(typeof uri==='string'&&uri.startsWith(jpeg),'invalid_photo');
    chars+=uri.length;
    requireValue(chars<=600000,'too_large',413);
    const base64=uri.slice(jpeg.length);
    requireValue(base64.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(base64),'invalid_photo');
    const data=atob(base64);
    requireValue(data.startsWith('\xff\xd8\xff')&&data.endsWith('\xff\xd9'),'invalid_photo');
  }
  return chars;
}
const ensureDevice='INSERT INTO devices(token) VALUES(?) ON CONFLICT(token) DO NOTHING';
const enabled='SELECT enabled FROM devices WHERE token=?';
const owner='(SELECT id FROM devices WHERE token=?)';

async function execute(db,token,data){
  const {op,qid,id,key}=data;
  const sql=(statement,...args)=>db.prepare(statement).bind(...args);
  if(op==='question'||op==='publish')requireValue(questionIds.has(qid),'invalid_qid');
  if(op==='photos'||op==='like')requireValue(Number.isSafeInteger(id)&&id>0,'invalid_id');
  if(op==='publish'||op==='remove'){
    requireValue(typeof key==='string'&&/^[1-9]\d{0,15}$/.test(key)&&Number.isSafeInteger(Number(key)),'invalid_key');
  }
  switch(op){
    case 'record':{
      requireValue(Array.isArray(data.items)&&data.items.length>0&&data.items.length<=100,'invalid_items');
      const items={};
      for(const item of data.items){
        requireValue(questionIds.has(item?.qid),'invalid_qid');
        requireValue(typeof item.ok==='boolean','invalid_result');
        items[item.qid]=Number(item.ok);
      }
      // JSON 表只绑定一次，批量 100 题也不超过 D1 参数个数限制。
      const [,state]=await db.batch([
        sql(ensureDevice,token),sql(enabled,token),
        sql('INSERT INTO answers(device,qid,ok) SELECT d.id,j.key,j.value FROM devices d,json_each(?) j '+
            'WHERE d.token=? AND d.enabled=1 ON CONFLICT(device,qid) DO UPDATE SET ok=excluded.ok WHERE answers.ok<>excluded.ok',
            JSON.stringify(items),token)
      ]);
      requireValue(state.results[0].enabled,'disabled',403);
      return ok;
    }
    case 'question':{
      const offset=data.offset===undefined?0:data.offset;
      requireValue(Number.isSafeInteger(offset)&&offset>=0&&offset<=10000,'invalid_offset');
      const [stats,list]=await db.batch([
        sql('SELECT total,correct FROM question_totals WHERE qid=?',qid),
        sql('SELECT n.id,n.text,n.photo_count AS photoCount,n.likes,l.device IS NOT NULL AS liked '+
          'FROM notes n JOIN devices d ON d.id=n.device LEFT JOIN likes l ON l.note=n.id AND l.device='+owner+
          ' WHERE n.qid=? AND d.enabled=1 AND d.token<>? ORDER BY n.likes DESC,n.id DESC LIMIT ? OFFSET ?',
          token,qid,token,pageSize+1,offset)
      ]);
      const notes=list.results.slice(0,pageSize).map(n=>({...n,liked:!!n.liked}));
      return {...(stats.results[0]||{total:0,correct:0}),notes,more:list.results.length>pageSize};
    }
    case 'publish':{
      const chars=validateNote(data),revision=crypto.randomUUID();
      // 一批语句在一个事务内完成。只有通过可见性和容量检查的版本才能替换该条笔记的图片。
      const target='SELECT id FROM notes WHERE revision=? AND device='+owner+' AND local_key=?';
      const [,state,written,,existing]=await db.batch([
        sql(ensureDevice,token),sql(enabled,token),
        sql('INSERT INTO notes(device,local_key,qid,text,photo_count,photo_chars,revision) '+
          'SELECT d.id,?,?,?,?,?,? FROM devices d WHERE d.token=? AND d.enabled=1 '+
          'AND (SELECT COUNT(*) FROM notes WHERE device=d.id AND local_key<>?)<300 '+
          'AND (SELECT COALESCE(SUM(photo_chars),0) FROM notes WHERE device=d.id AND local_key<>?)+?<=6000000 '+
          'ON CONFLICT(device,local_key) DO UPDATE SET text=excluded.text,photo_count=excluded.photo_count,'+
          'photo_chars=excluded.photo_chars,revision=excluded.revision WHERE notes.qid=excluded.qid RETURNING id',
          key,qid,data.text,data.photos.length,chars,revision,token,key,key,chars),
        data.photos.length?
          sql('INSERT OR REPLACE INTO images(note,photos) SELECT id,? FROM ('+target+')',JSON.stringify(data.photos),revision,token,key):
          sql('DELETE FROM images WHERE note IN ('+target+')',revision,token,key),
        sql('SELECT qid FROM notes WHERE device='+owner+' AND local_key=?',token,key)
      ]);
      requireValue(state.results[0].enabled,'disabled',403);
      requireValue(!existing.results.length||existing.results[0].qid===qid,'key_conflict',409);
      requireValue(written.results.length,'quota',429);
      return ok;
    }
    case 'remove':
      await sql('DELETE FROM notes WHERE device='+owner+' AND local_key=?',token,key).run();
      return ok;
    case 'photos':{
      const row=await sql('SELECT i.photos FROM notes n JOIN devices d ON d.id=n.device LEFT JOIN images i ON i.note=n.id '+
        'WHERE n.id=? AND d.enabled=1',id).first();
      requireValue(row,'not_found',404);
      return {photos:row.photos?JSON.parse(row.photos):[]};
    }
    case 'like':{
      requireValue(typeof data.liked==='boolean','invalid_like');
      const [,,result]=await db.batch([
        sql('INSERT INTO devices(token) SELECT ? WHERE ?=1 AND EXISTS ('+
            'SELECT 1 FROM notes n JOIN devices d ON d.id=n.device WHERE n.id=? AND d.enabled=1) '+
            'ON CONFLICT(token) DO NOTHING',token,Number(data.liked),id),
        data.liked?
          sql('INSERT INTO likes(note,device) SELECT n.id,'+owner+' FROM notes n JOIN devices d ON d.id=n.device '+
              'WHERE n.id=? AND d.enabled=1 AND d.token<>? ON CONFLICT DO NOTHING',token,id,token):
          sql('DELETE FROM likes WHERE note=? AND device='+owner,id,token),
        sql('SELECT n.likes,d.token=? AS own,l.device IS NOT NULL AS liked FROM notes n JOIN devices d ON d.id=n.device '+
            'LEFT JOIN likes l ON l.note=n.id AND l.device='+owner+' WHERE n.id=? AND d.enabled=1',token,token,id)
      ]);
      const row=result.results[0];
      requireValue(row,'not_found',404);
      requireValue(!row.own,'own_note',403);
      return {likes:row.likes,liked:!!row.liked};
    }
    case 'privacy':
      requireValue(typeof data.enabled==='boolean','invalid_privacy');
      if(data.enabled){
        await sql('UPDATE devices SET enabled=1 WHERE token=? AND enabled=0',token).run();
      }else{
        await sql('INSERT INTO devices(token,enabled) VALUES(?,0) ON CONFLICT(token) DO UPDATE SET enabled=0 '+
          'WHERE devices.enabled=1',token).run();
      }
      return ok;
    case 'summary':{
      const {lang}=data;
      requireValue(lang==='c'||lang==='py','invalid_lang');
      // 列名只从已验证的科目中选择。用整数交叉相乘比较正确率，平分不计入超越人数。
      const total=lang+'_total',correct=lang+'_correct';
      const [self,rank,questions]=await db.batch([
        sql('SELECT '+total+' AS total,'+correct+' AS correct FROM devices WHERE token=?',token),
        sql('SELECT COUNT(*) AS peers,COALESCE(SUM(me.enabled=1 AND me.'+total+'>=10 AND p.'+correct+'*me.'+total+
            '<me.'+correct+'*p.'+total+'),0) AS below FROM devices p LEFT JOIN devices me ON me.token=? '+
            'WHERE p.enabled=1 AND p.token<>? AND p.'+total+'>=10',token,token),
        sql('SELECT qid,total,correct FROM question_totals WHERE qid GLOB ? AND total>0',lang==='c'?'C-*':'PY-*')
      ]);
      return {...(self.results[0]||{total:0,correct:0}),...rank.results[0],questions:questions.results};
    }
    default:throw new ApiError(400,'invalid_op');
  }
}

export default {
  async fetch(request,env){
    try{
      const path=new URL(request.url).pathname;
      if(path==='/health'&&request.method==='GET')return reply(ok);
      requireValue(path==='/v1','not_found',404);
      requireValue(request.method==='POST','method',405);
      const auth=/^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization')||'');
      requireValue(auth,'unauthorized',401);
      const token=await digest(auth[1]);
      const ip=request.headers.get('CF-Connecting-IP');
      if(ip)limit('ip:'+await digest(ip),1,1200);
      limit(token,1,180);
      const body=await parseBody(request);
      if(body.op==='privacy'&&body.enabled)limit('enable:'+token,1,4);
      if(body.op==='publish')limit('publish:'+token,1,30);
      if(body.op==='record'&&Array.isArray(body.items))limit('answers:'+token,body.items.length,2500);
      return reply(await execute(env.DB,token,body));
    }catch(err){
      // 任何错误都不回显内部 SQL、绑定参数或请求内容。
      if(err instanceof ApiError)return reply({error:err.message},err.status);
      return reply({error:'unavailable'},503);
    }
  }
};
