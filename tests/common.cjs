const {chromium}=require("playwright-core"),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert');
const dir=path.resolve(__dirname,process.env.TEST_ASSETS || '../web');
const shots=path.resolve(__dirname,'../.work/qa');fs.mkdirSync(shots,{recursive:true});
const base="https://appassets.androidplatform.net/";
module.exports=async function test(fn,viewport={width:390,height:844}){
 let browser=await chromium.launch({channel:'chrome'}), errors=[];
 try {
 const c=await browser.newContext({isMobile:true,hasTouch:true,deviceScaleFactor:1,viewport});
 await c.route('**/*',route=>{
 const url=route.request().url();
 if(!url.startsWith(base))return route.abort();
 const f=path.join(dir,url.slice(base.length));
 if(!f.startsWith(dir)||!fs.existsSync(f)){errors.push('missing '+url);return route.abort()}
 return route.fulfill({path:f,headers:{'Cache-Control':'no-store'}});
 });
 const p=await c.newPage();
 p.on('pageerror',e=>{console.error(e);errors.push(String(e))});
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,220))});
 p.setDefaultTimeout(3500);
 await p.goto(base+'index.html');
 const click=a=>p.locator('[data-a="'+a+'"]').first().click();
 const shot=async name=>{await p.waitForTimeout(230);await p.screenshot({path:path.resolve(shots,name+'.png')})};
 const layout=async name=>{const sizes=await p.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth]);assert(sizes[0]<=sizes[1]+1,name+' overflow '+sizes)};
 const back=()=>p.evaluate(()=>appBack());
 await fn({p,c,click,shot,layout,back,assert});
 assert.deepEqual(errors,[]);console.log('PASS');
 }finally{await browser.close()}
}
