// Messen, wie viel vom 15-px-Balken je Tag gefüllt ist (Höchst- und Mindestwert
// der acht Tage) — der Balken ist nur eine Aussage, wenn er füllt.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const PW=require('./node_modules/playwright');const ROOT=path.join(__dirname,'..');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.geojson':'application/json','.png':'image/png','.ttf':'font/ttf'};
const srv=http.createServer((q,r)=>{const rel=(q.url||'/').split('?')[0]==='/'?'index.html':(q.url||'/').replace(/^\/+/,'');const fp=path.join(ROOT,rel);
 if(!fp.startsWith(ROOT)||!fs.existsSync(fp)){r.writeHead(404);r.end();return;} r.writeHead(200,{'content-type':MIME[path.extname(fp)]||'application/octet-stream'});fs.createReadStream(fp).pipe(r);});
(async()=>{await new Promise(r=>srv.listen(0,r));const base=`http://127.0.0.1:${srv.address().port}`;
 const b=await PW.chromium.launch();const p=await b.newPage({viewport:{width:1120,height:1000},deviceScaleFactor:3});
 await p.addInitScript(()=>localStorage.setItem('selfstorm.locations.v1',JSON.stringify([{name:'Hamburg',lat:53.55,lon:9.99,sub:'HH, DE'}])));
 await p.goto(base+'/',{waitUntil:'load'});await p.waitForSelector('.card:not(.loading)',{timeout:60000});await p.waitForTimeout(1000);
 const m=await p.evaluate(()=>[...document.querySelectorAll('.tr-k')].map(k=>({tag:k.querySelector('.tr-k-d').textContent,
   fill:Math.round(k.querySelector('.tr-k-ba i').getBoundingClientRect().height*10)/10,
   track:Math.round(k.querySelector('.tr-k-ba').getBoundingClientRect().height),
   oben:Math.round(k.querySelector('.tr-k-ba i').getBoundingClientRect().top-k.querySelector('.tr-k-ba').getBoundingClientRect().top)})));
 console.table(m);console.log('Achse:',await p.evaluate(()=>document.querySelector('.tr-k-ba').getAttribute('data-achse')));
 await (await p.$('.tr-sec')).screenshot({path:path.join(__dirname,'img','balken.png')});
 await b.close();srv.close();})();
