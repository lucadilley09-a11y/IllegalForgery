import {fileURLToPath as __f} from 'node:url';
import puppeteer from 'puppeteer-core';import http from 'http';import fs from 'fs';import path from 'path';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url));const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
http.createServer((q,s)=>{let f=path.join(DOCS,q.url.split('?')[0]);if(f.endsWith('/'))f+='index.html';if(!fs.existsSync(f)){s.writeHead(404);s.end();return}s.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(s)}).listen(8090,'127.0.0.1');
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const pg=await b.newPage();await pg.setViewport({width:700,height:500});pg.on('pageerror',e=>console.log('ERR',e.message));
await pg.goto('http://127.0.0.1:8090/artforger/?aa=0&scale=0.3&floatcheck=1&broker=127.0.0.1:9007',{waitUntil:'load'});await new Promise(r=>setTimeout(r,1500));
for(const id of ['atrium','manor','museum']){
  await pg.evaluate(i=>window.__af.loadMap(i),id);await new Promise(r=>setTimeout(r,500));
  const f=await pg.evaluate(()=>window.__af.zfights());
  const agg={};for(const z of f||[]){const [ax,sg,c]=z.plane.split(':');if(ax==='1'&&(+c>4.3||+sg<0))continue;const a=z.w*z.h/4;agg[z.plane]=(agg[z.plane]||0)+a;}
const top=Object.entries(agg).sort((a,b)=>b[1]-a[1]).slice(0,14).map(([k,v])=>k+' '+v.toFixed(2)+'m2');console.log(id,(f||[]).length,top.join(' | '));const keyp=process.argv[2];if(keyp){const seen=new Set();for(const z of f.filter(z=>z.plane===keyp)){const k=z.tags+JSON.stringify([z.w,z.h,z.at]);if(!seen.has(k)){seen.add(k);console.log('  ',id,k)}}}
}
process.exit(0);
