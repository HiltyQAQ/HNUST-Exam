require('./common.cjs')(async({p,click,assert})=>{
 await p.setViewportSize({width:320,height:610});
 const report=await p.evaluate(async()=>{
  const all=BANK.questions, ids=BANK.papers.flatMap(p=>p.ids);
  const byId=new Map(all.map(q=>[q.id,q]));
  if(ids.length!==1833||byId.size!==ids.length||new Set(ids).size!==1833||!ids.every(x=>byId.has(x)))throw Error('id mapping');
  const stat={n:0,opts:0,blanks:0,design:0,issues:[],figures:0,corrections:0};
  const btn=a=>{
    const el=document.querySelector('[data-a="'+a+'"]');
    if(!el)throw Error('missing '+a);
    el.click();
  }
  const types=['单选','判断','填空','程序填空','程序改错','程序设计'];
  const figures=all.flatMap(q=>q.images||[]);
  for(const fig of figures){
     const img=new Image();img.src=fig.src;await img.decode();if(img.naturalWidth<1)throw Error('bad image');stat.figures++;
  }
  for(const l of ['c','py']){
    btn('lang:'+l);btn('seq');
    const qs=all.filter(q=>q.lang===l).sort((a,b)=>types.indexOf(a.type)-types.indexOf(b.type));
    for(let i=0;i<qs.length;i++){
      const q=qs[i];
      if(!q.answer||!q.analysis||!q.stem)throw Error(q.id+' missing');
      if(q.options.length){
        btn('choose:'+q.answer);
        stat.opts++;
      }else if(q.blanks){
        const inputs=Array.from(document.querySelectorAll('[data-field]'));
        if(inputs.length!==q.blanks.length)throw Error(q.id+' count');
        let values=q.blanks.map(v=>v[0]);
        if(q.unordered)values.reverse();
        inputs.forEach((e,j)=>{e.value=values[j];e.dispatchEvent(new Event('input',{bubbles:true}))});
        btn('submit');stat.blanks++;
      }else{
        btn('submit');btn('grade:1');stat.design++;
      }
      if(document.querySelector('.original'))stat.corrections++;
      if(!document.querySelector('#feedback .verdict.good'))throw Error(q.id+' wrong grade');
      if(document.documentElement.scrollWidth>innerWidth+1)stat.issues.push(q.id);
      stat.n++;
      if(i<qs.length-1)btn('next');
      if(i%50===49)await new Promise(r=>setTimeout(r,0));
    }
    window.appBack();
  }
  return stat;
 });
 console.log(JSON.stringify(report));
 assert.deepEqual(report.issues,[]);
 assert.equal(report.n,1833);
})
