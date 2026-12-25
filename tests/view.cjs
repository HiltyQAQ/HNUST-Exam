require('./common.cjs')(async({p,click,shot,layout,back})=>{
 await shot('home');await click('seq');await shot('first');await click('choose:A');await shot('ans');await back();
 await click('type:3');await shot('code');await back();await click('tab:1');await shot('catalog');await click('tab:2');await shot('lab');await click('tab:0');await p.setViewportSize({width:844,height:390});await shot('wide');
})
