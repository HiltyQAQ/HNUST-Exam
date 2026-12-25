// 默认只测试内存数据库。--local 仅允许访问回环地址上的临时 Wrangler，禁止远端 URL。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from './src/index.js';
import ids from './src/ids.js';

function memoryDatabase(){
  const db=new DatabaseSync(':memory:');
  const schema=readFileSync(new URL('schema.sql',import.meta.url),'utf8');
  db.exec('PRAGMA foreign_keys=ON');
  db.exec(schema);db.exec(schema);
  const binding={
    prepare(sql){
      const stmt=db.prepare(sql);
      return {bind(...values){
        return {
          first:()=>stmt.get(...values),
          run:()=>stmt.run(...values),
          all:()=>({results:stmt.all(...values)})
        };
      }};
    },
    batch(statements){
      db.exec('BEGIN');
      try{
        const out=statements.map(s=>s.all());
        db.exec('COMMIT');
        return out;
      }catch(err){db.exec('ROLLBACK');throw err}
    }
  };
  return {db,binding};
}
const local=process.argv.includes('--local');
const memory=local?null:memoryDatabase();
const run=(url,options)=>{
  const req=new Request('http://127.0.0.1:18789'+url,options);
  return local?fetch(req,{redirect:'error'}):worker.fetch(req,{DB:memory.binding});
};
const tokens=['a','b','c','d','e'].map(x=>x.repeat(64));
const [a,b,c,d,e]=tokens;
const cIds=Array.from(ids).filter(q=>q.startsWith('C-'));
const pyIds=Array.from(ids).filter(q=>q.startsWith('PY-'));
const qid=cIds[0],photo='data:image/jpeg;base64,'+readFileSync(new URL('../web/figures/C-365C20-0038-0.jpg',import.meta.url)).toString('base64');
let requests=0;
async function api(token,data,status=200,type='application/json; charset=utf-8'){
  requests++;
  const res=await run('/v1',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':type},body:JSON.stringify(data)});
  const json=await res.json();
  assert.equal(res.status,status,data.op+' '+res.status+' '+JSON.stringify(json).slice(0,120));
  assert.equal(res.headers.get('cache-control'),'no-store');
  if(status!==200)assert.deepEqual(Object.keys(json),['error']);
  for(const value of tokens)assert.ok(!JSON.stringify(json).includes(value),'Credential leaked');
  return json;
}
const question=(token,offset=0)=>api(token,{op:'question',qid,offset});
const summary=(token,lang='c')=>api(token,{op:'summary',lang});
const record=(token,items,status)=>api(token,{op:'record',items},status);
const note=(token,key,text,photos=[],status)=>api(token,{op:'publish',qid,key:String(key),text,photos},status);
const remove=(token,key)=>api(token,{op:'remove',key:String(key)});
const like=(token,id,liked,status)=>api(token,{op:'like',id,liked},status);
const photos=(token,id,status)=>api(token,{op:'photos',id},status);
const privacy=(token,enabled)=>api(token,{op:'privacy',enabled});
const answers=(pool,n,good)=>pool.slice(0,n).map((qid,i)=>({qid,ok:i<good}));
const ok={ok:true};

assert.deepEqual(await (await run('/health')).json(),ok);
assert.equal((await run('/v1')).status,405);
assert.equal((await run('/')).status,404);
await api('A'.repeat(64),{op:'question',qid},401);
await api(a,{op:'question',qid},415,'text/plain');
await api(a,{op:'question',qid:'C-FFFF00-0001'},400);
await api(a,{op:'question',qid,offset:-1},400);
await api(a,{op:'question',qid,offset:1.5},400);
await api(a,{op:'question',qid,offset:null},400);
await api(a,{op:'summary',lang:'other'},400);
await record(a,answers(cIds,101,1),400);
await record(a,[{qid,ok:1}],400);
await record(a,[{qid,ok:true},{qid:'fake',ok:true}],400);
assert.deepEqual(await question(a),{total:0,correct:0,notes:[],more:false});
assert.deepEqual(await summary(a),{total:0,correct:0,peers:0,below:0,questions:[]});
await record(a,[{qid,ok:true},{qid,ok:false}]);
assert.deepEqual(await question(a),{total:1,correct:0,notes:[],more:false});
await record(a,answers(cIds,10,7));
await record(a,answers(cIds,10,7));
await record(b,answers(cIds,10,4));
await record(c,answers(cIds,20,14));
await record(d,answers(cIds,9,0));
await record(a,answers(pyIds,100,11));
assert.deepEqual(await question(a),{total:4,correct:3,notes:[],more:false});
const {questions,...rank}=await summary(a);
assert.deepEqual(rank,{total:10,correct:7,peers:2,below:1});
assert.equal(questions.length,20);
assert.deepEqual(questions.find(x=>x.qid===qid),{qid,total:4,correct:3});
assert.equal((await summary(d)).below,0);
assert.equal((await summary(e)).peers,3);
assert.equal((await summary(e)).below,0);
const py=await summary(a,'py');
assert.equal(py.total,100);assert.equal(py.correct,11);assert.equal(py.peers,0);
assert.equal(py.questions.length,100);
assert.ok(py.questions.every(item=>item.qid.startsWith('PY-')));

await note(a,1,'   ',[],400);
await note(a,'001','invalid',[],400);
await note(a,1,'x'.repeat(4001),[],400);
await note(a,1,'',[photo.replace('jpeg','png')],400);
await note(a,1,'',[photo.slice(0,-4)],400);
await note(a,1,'',Array(7).fill(photo),400);
await note(a,1,'',['data:image/jpeg;base64,'+'a'.repeat(600000)],413);
await note(a,1,'x'.repeat(700001),[],413);
assert.deepEqual(await note(a,1,'第一条',[photo]),ok);
assert.deepEqual((await question(a)).notes,[]);
const first=(await question(b)).notes[0];
assert.deepEqual(first,{id:first.id,likes:0,liked:false,text:'第一条',photoCount:1});
assert.ok(Number.isSafeInteger(first.id)&&first.id>0);
await api(a,{op:'publish',key:'1',text:'错误题号',qid:pyIds[0],photos:[]},409);
assert.deepEqual(await photos(b,first.id),{photos:[photo]});
await like(a,first.id,true,403);
await like(b,first.id,1,400);
assert.deepEqual(await like(b,first.id,true),{liked:true,likes:1});
assert.deepEqual(await like(b,first.id,true),{liked:true,likes:1});
assert.deepEqual(await like(c,first.id,true),{liked:true,likes:2});
assert.deepEqual(await like(b,first.id,false),{liked:false,likes:1});
assert.deepEqual(await like(b,first.id,false),{liked:false,likes:1});
assert.equal((await question(c)).notes[0].liked,true);
await note(a,1,'改为纯文字');
assert.deepEqual(await photos(b,first.id),{photos:[]});
await note(a,1,'',[photo,photo]);
assert.deepEqual((await question(c)).notes,[{...first,text:'',photoCount:2,likes:1,liked:true}]);
assert.deepEqual(await photos(b,first.id),{photos:[photo,photo]});
await note(b,1,'相同本地编号的另一位同学');
await remove(b,1);
assert.equal((await question(b)).notes.length,1);
for(let i=2;i<=8;i++)await note(a,i,'Note '+i);
const page1=await question(b),page2=await question(b,6);
assert.equal(page1.more,true);assert.equal(page2.more,false);
assert.deepEqual(page1.notes.map(x=>x.text),['','Note 8','Note 7','Note 6','Note 5','Note 4']);
assert.deepEqual(page2.notes.map(x=>x.text),['Note 3','Note 2']);
assert.deepEqual(await privacy(a,false),ok);
await privacy(a,false);
assert.deepEqual(await question(b),{total:3,correct:2,notes:[],more:false});
assert.equal((await summary(b)).peers,1);
assert.deepEqual((await summary(b,'py')).questions,[]);
await record(a,[{qid,ok:false}],403);
await note(a,1,'不可覆盖',[],403);
await photos(b,first.id,404);
await like(b,first.id,true,404);
await remove(a,8);
await privacy(a,true);
assert.equal((await question(b)).total,4);
assert.equal((await question(b)).correct,3);
assert.equal((await question(b,6)).notes.length,1);
assert.equal((await summary(a,'py')).questions.length,100);
assert.deepEqual(await photos(b,first.id),{photos:[photo,photo]});
assert.deepEqual(await remove(a,1),ok);
assert.deepEqual(await remove(a,1),ok);
await photos(b,first.id,404);
await like(c,first.id,true,404);
assert.equal((await question(b)).more,false);
await privacy(e,true);
assert.deepEqual(await record(e,[{qid,ok:true}]),ok);
await privacy(e,false);
assert.equal((await question(b)).total,4);
assert.deepEqual(await remove(e,'1'),ok);
if(memory){
  // 固定测试时钟，确保两次大批量请求落在同一分钟，便于稳定复测限流。
  const now=Date.now;
  Date.now=()=>0;
  try{
    const user='f'.repeat(64);
    for(let i=0;i<25;i++)await record(user,answers(cIds,100,50));
    await record(user,[{qid,ok:false}],429);
    assert.equal((await summary(user)).correct,50);
  }finally{Date.now=now}
}
if(memory){
  const {db}=memory;
  assert.equal(db.prepare('SELECT count(*) AS n FROM images').get().n,0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM likes').get().n,0);
  assert.ok(db.prepare('SELECT token FROM devices').all().every(row=>/^[0-9a-f]{64}$/.test(row.token)&&!tokens.includes(row.token)));
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  db.close();
}
console.log('PASS '+(local?'Wrangler local D1':'SQLite memory')+', '+requests+' API assertions, '+ids.size+' allowed question IDs');
