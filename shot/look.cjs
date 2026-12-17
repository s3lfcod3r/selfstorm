// Kurzer Blick-Test: die echte Seite mit echten Live-Daten, Screenshot der
// Trend-Sektion in Desktop- und Handybreite. Nur lokal, kein CI-Bestandteil.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const PW=require('./node_modules/playwright');
const ROOT=path.join(__dirname,'..');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.geojson':'application/json; charset=utf-8','.png':'image/png','.ttf':'font/ttf'};
const srv=http.createServer((req,res)=>{const url=decodeURIComponent((req.url||'/').split('?')[0]);const rel=url==='/'?'index.html':url.replace(/^\/+/,'');const fp=path.join(ROOT,rel);
 if(!fp.startsWith(ROOT)||!fs.existsSync(fp)||fs.statSync(fp).isDirectory()){res.writeHead(404);res.end('404');return;}
 res.writeHead(200,{'content-type':MIME[path.extname(fp)]||'application/octet-stream'});fs.createReadStream(fp).pipe(res);});
(async()=>{
 await new Promise(r=>srv.listen(0,r));const port=srv.address().port,base=`http://127.0.0.1:${port}`;
 const b=await PW.chromium.launch();
 for(const [w,tag] of [[1120,'desktop'],[390,'handy']]){
  const p=await b.newPage({viewport:{width:w,height:1200},deviceScaleFactor:2});
  await p.addInitScript(()=>{localStorage.setItem('selfstorm.locations.v1',JSON.stringify([{name:'Meinkdorf',lat:53.55,lon:9.99,sub:'Freie und Hansestadt Hamburg, DE'}]));});
  await p.goto(base+'/',{waitUntil:'load'});
  await p.waitForSelector('.card:not(.loading)',{timeout:40000}).catch(()=>{});
  await p.waitForTimeout(1200);
  const sec=await p.$('.tr-sec');
  if(sec) await sec.screenshot({path:path.join(__dirname,'img','look-'+tag+'.png')});
  else console.log('keine Trend-Sektion');
  const card=await p.$('.card');
  if(card) await card.screenshot({path:path.join(__dirname,'img','ganz-'+tag+'.png')});
  await p.close();
 }
 await b.close();srv.close();console.log('fertig');
})();
