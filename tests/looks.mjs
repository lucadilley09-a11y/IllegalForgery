import {fileURLToPath as __f} from 'node:url';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import puppeteer from 'puppeteer-core';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url)); const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const web=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/'))p+='index.html'; const f=path.join(DOCS,p); if(!fs.existsSync(f)){r.writeHead(404);r.end();return;} r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r);}).listen(8084,'127.0.0.1');
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errs=[]; const pg=await b.newPage(); await pg.setViewport({width:1100,height:900}); pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('http://127.0.0.1:8084/artforger/?aa=0&scale=0.6',{waitUntil:'load'}); await new Promise(r=>setTimeout(r,1500));
await pg.screenshot({path:'menu-look.png'});
// put 6 characters in a row in front of the camera
await pg.evaluate(()=>{ const af=window.__af; af.setMode('play'); for(let i=0;i<6;i++){ af.addFake(i); } af.place(0,11,0); });
await new Promise(r=>setTimeout(r,800)); await pg.evaluate(()=>{document.getElementById('splash-kicker').textContent='Round 2 of 4';const t=document.getElementById('splash-title');t.innerHTML="You're the <em class='guard'>Guard</em>";document.getElementById('splash-sub').textContent='Forgers: Mina, Otto, Bea';document.getElementById('splash').hidden=false;document.getElementById('roundchip').textContent='Round 2 of 4 · Guard · 4:32';document.getElementById('roundchip').hidden=false;}); await new Promise(r=>setTimeout(r,600)); await pg.screenshot({path:'chars.png'});
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); process.exit(0);
