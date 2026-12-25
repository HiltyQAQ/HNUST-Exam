const bg='<defs><linearGradient id="bg" x1="0.15" x2="0.78" y1="0" y2="1"><stop stop-color="#368DFF"/><stop offset=".49" stop-color="#1A57E4"/><stop offset="1" stop-color="#082EA8"/></linearGradient><linearGradient id="yellow" x1="0.2" x2=".7" y2="1"><stop stop-color="#FFF196"/><stop offset=".8" stop-color="#FFD040"/></linearGradient></defs><rect x="-18" y="-18" width="108" height="108" fill="url(#bg)"/><path d="M-18 39Q18 26 54 -18H-18Z" fill="#98f1ff" opacity=".085"/><path d="M-18 82C10 52 68 74 90 5V90H-18Z" fill="#072a9b" opacity=".23"/><path d="M-18 88C8 57 74 82 90 24V90H-18Z" fill="#3B91FF" opacity=".21"/>';
const word='<path d="M0 0h3.55v5h3.6V0h3.55v13.7H7.15V8.2h-3.6v5.5H0ZM12.5 0h3.4l4.35 7.65V0h3.4v13.7h-3.4L15.9 6.05v7.65h-3.4ZM25.45 0h3.65v8.9q0 1.9 1.95 1.9T33 8.9V0h3.65v9q0 5-5.6 5t-5.6-5ZM49.2 0v3.1h-6a1.1 1.1 0 0 0-.3 2.15l3.1.7c2.4.55 3.5 1.8 3.5 3.9 0 2.6-1.6 3.85-4.5 3.85h-6.9v-3.15h6.45a1 1 0 0 0 .2-1.98l-3.1-.75C39.4 7.3 38.2 6.1 38.2 4s1.4-4 4.4-4ZM50.5 0h10.9v3.25h-3.6V13.7h-3.7V3.25h-3.6Z"/>';
const lettering='<g transform="translate(9.6 35.6) skewX(-9) scale(.9 1)" fill="white">'+word+'</g>';
const swoosh='<path fill="url(#yellow)" d="M14 55.7Q35 49.3 58 54Q38 53.2 21 58.6Z"/>';
const cap='<path fill="white" d="M14.5 17.8 36 9.2l21.5 8.6L36 26.6Z M22.5 23.5 36 29l13.5-5.5v5.6Q36 36.7 22.5 29.1Z"/><path fill="url(#yellow)" d="m52.1 22.4 2.9-1.2v4.6l1.6 6.2h-6.1l1.6-6.2z"/>';
function iconView(content,view='0 0 72 72'){return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+view+'">'+content+'</svg>';}
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
process.chdir(path.resolve(__dirname,'..'));
// 以 72 为桌面可视区域，四周各留 18 给启动器裁切和视差动画。
const fg=cap+lettering+swoosh;
const defs=bg.slice(0,bg.indexOf('</defs>')+7);
const tile=art=>iconView('<clipPath id="tile"><rect width="72" height="72" rx="17"/></clipPath><g clip-path="url(#tile)">'+bg+art+'</g>');
const mark=tile('<g transform="translate(36 34) scale(1.37) translate(-36 -21)">'+cap+'</g><g transform="translate(4 9) scale(.89 .87)">'+swoosh+'</g>');
const name=iconView('<g transform="translate(2.55 .35) skewX(-9)" fill="#1d53d8">'+word+'</g>','0 0 64.5 14.8');
for (const dir of ['res/drawable-xxxhdpi','res/mipmap-xxxhdpi','dist'])fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync('web/brand.svg',mark+'\n');
fs.writeFileSync('web/wordmark.svg',name+'\n');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const page=await browser.newPage();
 async function draw(svg,size,file){
   await page.setViewportSize({width:size,height:size});
   await page.setContent('<style>body{margin:0}svg{display:block;width:100%}</style>'+svg);
   await page.screenshot({path:file,omitBackground:true});
 }
 await draw(iconView(bg,'-18 -18 108 108'),432,'res/drawable-xxxhdpi/hnust_background.png');
 await draw(iconView(defs+fg,'-18 -18 108 108'),432,'res/drawable-xxxhdpi/hnust_foreground.png');
 await draw(tile(fg),192,'res/mipmap-xxxhdpi/ic_launcher.png');
 await draw(tile(fg),256,'dist/HNUST.png');
 }finally{await browser.close()}
})();
