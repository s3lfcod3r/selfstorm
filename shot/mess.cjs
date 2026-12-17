// Messen statt raten: Überlauf, Schriftgroessen und Zeilenbrueche der Tageskarten
// bei mehreren Breiten — mit echten Live-Daten der Open-Meteo-API.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const PW=require('./node_modules/playwright');
const ROOT=path.join(__dirname,'..');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.geojson':'application/json; charset=utf-8','.png':'image/png','.ttf':'font/ttf'};
const srv=http.createServer((req,res)=>{const url=decodeURIComponent((req.url||'/').split('?')[0]);const rel=url==='/'?'index.html':url.replace(/^\/+/,'');const fp=path.join(ROOT,rel);
 if(!fp.startsWith(ROOT)||!fs.existsSync(fp)||fs.statSync(fp).isDirectory()){res.writeHead(404);res.end('404');return;}
 res.writeHead(200,{'content-type':MIME[path.extname(fp)]||'application/octet-stream'});fs.createReadStream(fp).pipe(res);});
const MESS=()=>{
  const sec=document.querySelector('.tr-sec');if(!sec)return{fehler:'keine Sektion'};
  const card=sec.closest('.card'),cb=card.getBoundingClientRect(),sb=sec.getBoundingClientRect();
  const raus=[],dunn=[],zeilen=[];
  sec.querySelectorAll('.tr-k').forEach((k,i)=>{
    const kb=k.getBoundingClientRect();
    if(kb.right>cb.right+0.6||kb.left<cb.left-0.6) raus.push('K'+i+' rechts/links raus');
    k.querySelectorAll('*').forEach(e=>{
      const fs=parseFloat(getComputedStyle(e).fontSize);
      if(fs<11) dunn.push((e.className||e.tagName)+' '+fs);
      const eb=e.getBoundingClientRect();
      if(eb.right>kb.right+0.6) raus.push('K'+i+' '+(e.className||e.tagName)+' ueber die Kartenkante');
    });
    const f=k.querySelector('.tr-k-f');
    zeilen.push({t:k.querySelector('.tr-k-d').textContent,breite:Math.round(k.getBoundingClientRect().width),
      feld:f.textContent, fHoehe:Math.round(f.getBoundingClientRect().height),
      pill:k.querySelector('.tr-k-t').textContent, pillHoehe:Math.round(k.querySelector('.tr-k-t').getBoundingClientRect().height),
      wort:k.querySelector('.tr-k-w').textContent.trim(), kHoehe:Math.round(k.getBoundingClientRect().height)});
  });
  const sub=sec.querySelector('.tr-sub'),fuss=sec.querySelector('.tr-fuss');
  return{breite:Math.round(window.innerWidth),karten:zeilen.length,raus,dunn,
    kartenhoehen:[...new Set(zeilen.map(z=>z.kHoehe))],
    feldhoehen:[...new Set(zeilen.map(z=>z.fHoehe))],
    pillhoehe:[...new Set(zeilen.map(z=>z.pillHoehe))],
    beispiel:zeilen.slice(0,8),
    secBreite:Math.round(sb.width), secUeberCard: Math.round(sb.right-cb.right),
    subWorte:sub?sub.textContent.length:0, fussWorte:fuss?fuss.textContent.length:0};
};
(async()=>{
 await new Promise(r=>srv.listen(0,r));const port=srv.address().port,base=`http://127.0.0.1:${port}`;
 const b=await PW.chromium.launch();
 const p=await b.newPage({viewport:{width:1440,height:1200}});
 await p.addInitScript(()=>{localStorage.setItem('selfstorm.locations.v1',JSON.stringify([{name:'Hamburg',lat:53.55,lon:9.99,sub:'HH, DE'}]));});
 await p.goto(base+'/',{waitUntil:'load'});
 await p.waitForSelector('.card:not(.loading)',{timeout:60000});
 for(const w of [1440,1120,900,834,560,430,390,360]){
   await p.setViewportSize({width:w,height:900});await p.waitForTimeout(300);
   const m=await p.evaluate(MESS);
   console.log(JSON.stringify({breite:m.breite,karten:m.karten,raus:m.raus,dunn:m.dunn,kartenhoehe:m.kartenhoehen,feldhoehe:m.feldhoehen,pillhoehe:m.pillhoehe,secUeberCard:m.secUeberCard}));
 }
 const detail=await p.evaluate(()=>{const k=[...document.querySelectorAll('.tr-k')];return k.map(e=>({d:e.querySelector('.tr-k-d').textContent,pill:e.querySelector('.tr-k-t').textContent.replace(/\s+/g,' '),wort:e.querySelector('.tr-k-w').textContent.trim(),p:e.querySelector('.tr-k-p').textContent.trim(),f:e.querySelector('.tr-k-f').textContent}));});
 console.log('Karten (1440):');detail.forEach(x=>console.log(' ',JSON.stringify(x)));
 const sub=await p.evaluate(()=>({sub:document.querySelector('.tr-sub').textContent,fuss:document.querySelector('.tr-fuss').textContent,note:document.querySelector('.tr-note').textContent}));
 console.log('NOTE:',sub.note);console.log('SUB:',sub.sub);console.log('FUSS:',sub.fuss);
 await b.close();srv.close();
})();
