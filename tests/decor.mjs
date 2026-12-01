import {fileURLToPath as __f} from 'node:url';
import puppeteer from 'puppeteer-core';import http from 'http';import fs from 'fs';import path from 'path';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url));const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
http.createServer((q,s)=>{let f=path.join(DOCS,q.url.split('?')[0]);if(f.endsWith('/'))f+='index.html';if(!fs.existsSync(f)){s.writeHead(404);s.end();return}s.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(s)}).listen(8091,'127.0.0.1');
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const pg=await b.newPage();await pg.setViewport({width:900,height:600});pg.on('pageerror',e=>console.log('ERR',e.message));pg.on('console',m=>{if(m.type()==='error')console.log('CON',m.text())});
await pg.goto('http://127.0.0.1:8091/artforger/?aa=0&scale=0.6&lobbies=0'+(process.argv[2]||''),{waitUntil:'load'});await new Promise(r=>setTimeout(r,1500));
for(const id of ['museum','atrium','manor']){
  await pg.evaluate(i=>window.__af.loadMap(i),id);await new Promise(r=>setTimeout(r,600));
  console.log(id,JSON.stringify(await pg.evaluate(()=>window.__af.mapInfo())),JSON.stringify(await pg.evaluate(()=>window.__wd)));
}
process.exit(0);
