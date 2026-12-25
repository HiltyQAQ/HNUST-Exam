require('./common.cjs')(async({p,click,shot,layout,back,assert})=>{
 const profiles=[[320,568],[360,720],[390,844],[412,915],[640,360],[844,390],[800,1280],[1280,800]];
 let count=0;
 for(const [width,height] of profiles){
  await p.setViewportSize({width,height}); await p.reload();
  await layout('home '+width);
  if(width===320||width===800)await shot('home'+width);
  const issues=await p.evaluate(()=>{
    const errors=[];
    function run(id){const el=document.querySelector('[data-a="'+id+'"]'); if(!el)throw Error('missing '+id);el.click()}
    function check(k){
      if(document.documentElement.scrollWidth>innerWidth+1)errors.push(k);
    }
    for(const l of ['c','py']){
      run('lang:'+l);
      for(const tab of [1,2,3,0]){run('tab:'+tab);check(l+' tab'+tab)}
      for(let i=0;i<6;i++){
        run('type:'+i);check(l+' type'+i);
        run('grid');check(l+' grid'+i);window.appBack();
        run(i===5?'submit':'reveal');check(l+' feedback'+i);window.appBack();
      }
      run('exam');check(l+' mock');window.appBack();
    }
    run('lang:c');
    return errors;
  });
  assert.deepEqual(issues,[],width+': '+issues.join(' '));count+=47;
  console.log('OK',width,height);
 }
 console.log(count+' layout checks');
})
