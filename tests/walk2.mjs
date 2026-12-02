import {fileURLToPath as __f} from 'node:url';
import puppeteer from 'puppeteer-core';import http from 'http';import fs from 'fs';import path from 'path';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url));const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
http.createServer((q,s)=>{let f=path.join(DOCS,q.url.split('?')[0]);if(f.endsWith('/'))f+='index.html';if(!fs.existsSync(f)){s.writeHead(404);s.end();return}s.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(s)}).listen(8089,'127.0.0.1');
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const pg=await b.newPage();await pg.setViewport({width:900,height:600});pg.on('pageerror',e=>console.log('ERR',e.message));
await pg.goto('http://127.0.0.1:8089/artforger/?aa=0&scale=0.4&broker=127.0.0.1:9007',{waitUntil:'load'});await new Promise(r=>setTimeout(r,1500));
for(const id of [process.argv[2]]){
  await pg.evaluate(i=>window.__af.loadMap(i),id);await new Promise(r=>setTimeout(r,500));
  const info=await pg.evaluate(()=>window.__af.mapInfo&&window.__af.mapInfo());
  const floors=2;
  for(let fl=0;fl<floors;fl++){
    const a=await pg.evaluate(f=>window.__af.walkAudit(f),fl);
    const {n,step,R}=a;const free=a.free;
    // flood fill from the biggest free region start: pick the cell nearest (0,10) on fl0
    const seen=new Uint8Array(n*n);const comps=[];
    for(let s0=0;s0<n*n;s0++){ if(free[s0]!=='1'||seen[s0])continue; let q=[s0],cnt=0,cx=0,cz=0;seen[s0]=1;
      while(q.length){const c=q.pop();cnt++;const i=c%n,j=(c/n)|0;cx+=i;cz+=j;for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){const ni=i+di,nj=j+dj;if(ni<0||nj<0||ni>=n||nj>=n)continue;const k=nj*n+ni;if(free[k]==='1'&&!seen[k]){seen[k]=1;q.push(k)}}}
      comps.push({area:cnt*step*step,cx:(-R+(cx/cnt+0.5)*step).toFixed(1),cz:(-R+(cz/cnt+0.5)*step).toFixed(1)});}
    if(fl==1||id==='museum'){for(let j=0;j<n;j+=3){let row='';for(let i=0;i<n;i+=2)row+=free[j*n+i]==='1'?'.':'#';console.log(row)}}
    comps.sort((x,y)=>y.area-x.area);
    console.log(id,'floor',fl,'regions:',comps.slice(0,8).map(c=>`${c.area.toFixed(1)}m2@(${c.cx},${c.cz})`).join(' '),'total',comps.length);
  }
}
process.exit(0);
