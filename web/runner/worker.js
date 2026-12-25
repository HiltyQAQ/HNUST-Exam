'use strict';
self.onmessage = async ({data:{lang,code,stdin,wasmUrl}}) => {
  let output = '';
  let overflow = false;
  const write = s => {
    if (output.length + s.length > 16384) {
      overflow = true;
      throw new Error('输出过长');
    }
    output += s;
  };
  stdin = stdin.replace(/\r\n?/g,'\n');
  code = code.replace(/\r\n?/g,'\n');
  try {
    if (lang === 'c') {
      // 旧题可能省略 main 返回类型，或含有桌面端的清屏指令。
      code = code.replace(/^([ \t]*)main\s*\(/m,'$1int main(');
      code = code.replace(/\b(int|void)\s+main\s*\(\s*void\s*\)/g,'$1 main()');
      code = code.replace(/^[ \t]*#[ \t]*include[ \t]*[<"]conio\.h[>"]/gmi,'');
      code = code.replace(/\bsystem\s*\(\s*"cls"\s*\)\s*;/gi,';');
      // 以 UTF-8 字节处理中文字符串，char 保持一字节。
      const bytes = text => Array.from(new TextEncoder().encode(text), b => String.fromCharCode(b)).join('');
      const decoder = new TextDecoder();
      JSCPP.run(bytes(code), bytes(stdin), {
        limits:{char:{min:0,max:255,bytes:1}},
        stdio:{write:s => write(decoder.decode(Uint8Array.from(s, c => c.charCodeAt(0)), {stream:true}))},
        maxTimeout:3500
      });
      write(decoder.decode());
    } else if (lang === 'py') {
      const decoder = new TextDecoder();
      const bytes = new TextEncoder().encode(stdin);
      let i = 0;
      const py = await loadMicroPython({
        url:wasmUrl,
        heapsize: 4*1024*1024,
        stdin:() => i < bytes.length ? bytes[i++] : null,
        stdout:b => write(decoder.decode(b,{stream:true})),
        stderr:b => write(decoder.decode(b,{stream:true})),
        linebuffer:false
      });
      // JS 桥在 WASM 绑定处已禁用，解释器看不到宿主全局对象。
      globalThis.proxy_js_ref[0] = Object.freeze(Object.create(null));

      py.runPython([
        'import sys as _sys',
        'def input(prompt=""):',
        '    print(prompt, end="")',
        '    line = _sys.stdin.readline()',
        '    if line == "": raise EOFError("No more input")',
        '    return line.rstrip("\\n")'
      ].join('\n'));
      py.runPython(code);
      write(decoder.decode());
    }
    self.postMessage({output});
  } catch (ex) {
    let error = String(ex.message || ex);
    if (overflow) error = '输出超过 16384 个字符，已停止。';
    if (ex.type === 'SystemExit') error = '';
    if (error.includes('Time limit exceeded')) error = '运行超时，请检查循环和输入。';
    if (error.includes('EOFError: No more input') || error === 'EOF') error += '\n输入不足，请补充标准输入。';
    if (error.includes('Parsing Failure')) error = '无法解析这段代码，请检查语法或是否使用了暂不支持的语句。\n' + error;
    if (error.includes('ImportError:')) error += '\n离线版只提供部分 Python 标准库。';
    if (error.includes('fopen')) error = '离线运行不支持读取或写入外部文件。\n' + error;
    self.postMessage({output, error:error.slice(0,1800)});
  }
};
