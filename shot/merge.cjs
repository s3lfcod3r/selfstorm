// Beweist den Merge in der ECHTEN UI: zwei sich beroehrende Nebel-Portionen
// (wie der DWD sie liefert) muessen in der Warnbox als EINE Zeile mit
// durchgehendem Zeitraum erscheinen. Netzwerk wird gemockt, nur brightsky
// bekommt die zwei Portionen.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const PW=require('./node_modules/playwright');const ROOT=path.join(__dirname,'..');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.geojson':'application/json','.png':'image/png','.ttf':'font/ttf'};
const srv=http.createServer((q,r)=>{const rel=(q.url||'/').split('?')[0]==='/'?'index.html':(q.url||'/').replace(/^\/+/,'');const fp=path.join(ROOT,rel);
 if(!fp.startsWith(ROOT)||!fs.existsSync(fp)){r.writeHead(404);r.end();return;} r.writeHead(200,{'content-type':MIME[path.extname(fp)]||'application/octet-stream'});fs.createReadStream(fp).pipe(r);});
function iso(h){const d=new Date();d.setHours(h,0,0,0);const p=v=>String(v).padStart(2,'0');
 return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T'+p(d.getHours())+':00:00+01:00';}
const alerts={location:{name:'Hamburg-Wandsbek'},alerts:[
 {event_de:'NEBEL',severity:'minor',onset:iso(2),expires:iso(5),instruction_de:'Hinweis auf: moegliche starke Sichtbehinderung. Fahrverhalten anpassen.'},
 {event_de:'NEBEL',severity:'minor',onset:iso(5),expires:iso(8),instruction_de:'Hinweis auf: moegliche starke Sichtbehinderung. Fahrverhalten anpassen.'}]};
(async()=>{await new Promise(r=>srv.listen(0,r));const base=`http://127.0.0.1:${srv.address().port}`;
 const b=await PW.chromium.launch();const p=await b.newPage({viewport:{width:1120,height:1000},deviceScaleFactor:2});
 await p.addInitScript(()=>localStorage.setItem('selfstorm.locations.v1',JSON.stringify([{name:'Meinkdorf',lat:53.55,lon:9.99,sub:'HH, DE'}])));
 // Live-Wetter laeuft durch (die Sandbox hat Netz); NUR die Warnbox wird mit
// den zwei Portionen gemockt, damit der Merge an echten Daten bewiesen wird.
 await p.route(u=>/brightsky\.dev\/alerts/.test(u),r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(alerts)}));
 await p.goto(base+'/',{waitUntil:'load'});await p.waitForSelector('.card:not(.loading)',{timeout:30000});await p.waitForTimeout(800);
 const info=await p.evaluate(()=>{const d=document.querySelector('[data-warn] .dwd');if(!d)return{zeilen:0,txt:'kein Kasten'};
   return{zeilen:d.querySelectorAll('.dwd-item').length, zeit:(d.querySelector('.dwd-time')||{}).textContent||'', txt:d.innerText.replace(/\n+/g,' | ').slice(0,300)};});
 console.log('Warn-Zeilen:',info.zeilen,'(erwartet 1)');console.log('Zeitraum:',info.zeit);console.log(info.txt);
 const box=await p.$('[data-warn] .dwd'); if(box) await box.screenshot({path:path.join(__dirname,'img','merge.png')});
 const ok=info.zeilen===1; console.log(ok?'OK: Doppelung weg':'FEHLER: weiterhin doppelt');
 await b.close();srv.close();process.exit(ok?0:1);})();
