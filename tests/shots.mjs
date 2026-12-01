import {fileURLToPath as __f} from 'node:url';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import puppeteer from 'puppeteer-core';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url)); const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const web=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/'))p+='index.html'; const f=path.join(DOCS,p); if(!fs.existsSync(f)){r.writeHead(404);r.end();return;} r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r);}).listen(8081,'127.0.0.1');
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errs=[]; 
for (const [w,h,name] of [[1366,768,'desk'],[390,720,'phone']]) {
  const pg=await b.newPage(); await pg.setViewport({width:w,height:h}); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
  await pg.goto('http://127.0.0.1:8081/artforger/',{waitUntil:'load'}); await new Promise(r=>setTimeout(r,2500));
  await pg.screenshot({path:`out/ui-${name}.png`});
  if(name==='desk'){ await pg.hover('#btn-host'); await new Promise(r=>setTimeout(r,300)); await pg.screenshot({path:'out/ui-hover.png', clip:{x:0,y:300,width:420,height:300}}); }
}
console.log('errors:', errs.length?errs.join('\n'):'none'); await b.close(); web.close(); process.exit(0);
