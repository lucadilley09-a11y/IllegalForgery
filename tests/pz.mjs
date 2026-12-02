import {fileURLToPath as __f} from 'node:url';
import puppeteer from 'puppeteer-core';import http from 'http';import fs from 'fs';import path from 'path';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url));const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
http.createServer((q,s)=>{let f=path.join(DOCS,q.url.split('?')[0]);if(f.endsWith('/'))f+='index.html';if(!fs.existsSync(f)){s.writeHead(404);s.end();return}s.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(s)}).listen(8092,'127.0.0.1');
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const pg=await b.newPage();await pg.setViewport({width:700,height:500});
await pg.goto('http://127.0.0.1:8092/artforger/?aa=0&scale=0.3&floatcheck=1&lobbies=0&news=0',{waitUntil:'load'});await new Promise(r=>setTimeout(r,1500));
for(const id of ['museum','atrium','manor']){
  await pg.evaluate(i=>window.__af.loadMap(i),id);await new Promise(r=>setTimeout(r,500));
  const f=await pg.evaluate(()=>window.__af.zfights()||[]);
  const g=f.filter(z=>{const [a,b]=z.tags.split(' | ');const ca=(a.match(/#(\w+)/)||[])[1],cb=(b.match(/#(\w+)/)||[])[1];return ca!==cb&&!z.additive&&!z.off;});
  const by={};for(const z of g){by[z.tags]=(by[z.tags]||0)+1}
  console.log(id,'total',f.length,'in-prop',g.length,JSON.stringify(Object.entries(by).sort((a,b)=>b[1]-a[1]).slice(0,14)));
}
process.exit(0);
