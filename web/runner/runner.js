// 练习程序仅在一次性 Worker 内执行，切题或再次运行时不复用解释器。
(() => {
  // 由主页面统一读取 APK 资源，避免部分 WebView 的 Worker 请求绕开原生资源映射。
  const root = new URL('.',document.currentScript.src);
  async function resource(name) {
    const r=await fetch(new URL(name,root).href);
    if(!r.ok) throw new Error(name);
    return r.blob();
  }
  const cached={};
  function files(lang) {
    if(!cached[lang]) cached[lang]=Promise.all([
      resource(lang==='c'?'jscpp.js':'micropython.js'),
      resource('worker.js'),
      lang==='py'?resource('micropython.wasm'):null
    ]).catch(e=>{delete cached[lang];throw e});
    return cached[lang];
  }
  let active = null;
  function runCode(lang, code, stdin = '') {
    return new Promise(resolve => {
      if (!runCode.languages.includes(lang)) return resolve({output:'', error:'当前系统不支持该语言的离线运行。'});
      if (!code.trim()) return resolve({output:'', error:'请先输入代码。'});
      if (code.length > 32768 || stdin.length > 32768) return resolve({output:'', error:'代码或输入过长，请控制在 32768 个字符内。'});
      if (active) active({output:'', error:'上次运行已停止。'});
      let worker, timer, scriptUrl, wasmUrl, done=false;
      const finish = result => {
        if(done)return;
        done=true;
        clearTimeout(timer);
        if (worker) worker.terminate();
        if(scriptUrl)URL.revokeObjectURL(scriptUrl);
        if(wasmUrl)URL.revokeObjectURL(wasmUrl);
        active = null;
        resolve(result);
      };
      active = finish;
      timer = setTimeout(() => finish({output:'',error:'运行超过 5 秒，已停止。请检查循环和输入。'}), 5000);
      files(lang).then(([engine,entry,wasm])=>{
        if(done)return;
        scriptUrl=URL.createObjectURL(new Blob([engine,'\n;\n',entry],{type:'text/javascript'}));
        if(wasm)wasmUrl=URL.createObjectURL(new Blob([wasm],{type:'application/wasm'}));
        worker = new Worker(scriptUrl);
        worker.onerror = () => finish({output:'', error:'离线解释器加载失败，请更新 Android 系统 WebView 后重试。'});
        worker.onmessage = e => finish(e.data);
        worker.postMessage({lang,code,stdin,wasmUrl});
      }).catch(() => {
        finish({output:'',error:'无法启动离线解释器，请从安卓应用内运行。'});
      });
    });
  }
  runCode.languages = window.Worker ? ['c'] : [];
  if (window.WebAssembly && window.FinalizationRegistry && window.Worker) runCode.languages.push('py');
  window.runCode = runCode;
})();
