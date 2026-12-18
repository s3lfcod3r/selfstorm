// Beweist die Farb-Symbole in der echten UI: Die Tageskarten muessen SVGs mit
// unseren Farben zeigen (kein weisses Emoji) und die Seite darf darueber keine
// Konsolenfehler machen (CSP!). Netzwerk: open-meteo echt, warnungen leer.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const PW=require('./node_modules/playwright');const ROOT=path.join(__dirname,'..');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.geojson':'application/json','.png':'image/png','.ttf':'font/ttf','.webmanifest':'application/manifest+json'};
const srv=http.createServer((q,r)=>{const rel=(q.url||'/').split('?')[0]==='/'?'index.html':(q.url||'/').replace(/^\/+/,'');const fp=path.join(ROOT,rel);
 if(!fp.startsWith(ROOT)||!fs.existsSync(fp)){r.writeHead(404);r.end();return;} r.writeHead(200,{'content-type':MIME[path.extname(fp)]||'application/octet-stream'});fs.createReadStream(fp).pipe(r);});
function tage(n){const o=[];const d=new Date();d.setHours(12,0,0,0);
 for(let i=0;i<n;i++){const x=new Date(d.getTime()+i*86400000);
  o.push(x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'));}return o;}
// Gemischte Codes, damit moeglichst viele der neuen Symbole im Bild sind.
function fcTrend(){const t=tage(12);
 const a=[3,4,2,5,6,7,8,5,4,6,7,3],b=[3,4,7,5,10,7,8,12,4,6,9,3];
 return {daily:{time:t,
  temperature_2m_max_ecmwf_ifs025:a,temperature_2m_min_ecmwf_ifs025:a.map(v=>v-4),
  precipitation_sum_ecmwf_ifs025:[0,0,0,0,2,0,0,9,1,0,0,0],
  weather_code_ecmwf_ifs025:[3,1,2,45,61,71,95,51,66,80,3,48],
  precipitation_probability_max_ecmwf_ifs025:[10,8,5,12,40,15,70,22,9,14,31,20],
  temperature_2m_max_gfs_seamless:b,temperature_2m_min_gfs_seamless:b.map(v=>v-6),
  precipitation_sum_gfs_seamless:[0,0,1,0,0,0,3,6,0,0,0,0],
  weather_code_gfs_seamless:[3,1,2,45,61,71,95,51,66,80,3,48],
  precipitation_probability_max_gfs_seamless:[12,6,5,20,55,15,62,22,9,11,48,20]}};}
function fcMain(){const t=[];const d=new Date();d.setMinutes(0,0,0);
 for(let i=0;i<96;i++)t.push(new Date(d.getTime()+i*3600000).toISOString().slice(0,16));
 const n=t.length,z=k=>Array(n).fill(k);
 const day=[];for(let i=0;i<4;i++){const x=new Date(d.getTime()+i*86400000);
  day.push(x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'));}
 const hc={time:t,weather_code:z(61),cape:z(20),wind_gusts_10m:z(24),precipitation:z(0.2),
  precipitation_probability:z(35),temperature_2m:z(6),snowfall:z(0),visibility:z(20000)};
 return {hourly:hc,
  minutely_15:{time:t.slice(0,8),precipitation:z(0.1)},
  current:{time:t[0],temperature_2m:6.2,apparent_temperature:3.1,relative_humidity_2m:88,
    wind_gusts_10m:38,weather_code:61,is_day:0},
  daily:{time:day,weather_code:z(61),precipitation_sum:z(1.2),precipitation_probability_max:z(60),
    wind_gusts_10m_max:z(30),temperature_2m_max:z(8),temperature_2m_min:z(1),
    sunrise:day.map(x=>x+'T08:12'),sunset:day.map(x=>x+'T16:24')}};}
(async()=>{
 await new Promise(r=>srv.listen(8193,r));
 const b=await PW.chromium.launch();const p=await b.newPage({viewport:{width:1440,height:900}});
 const cons=[];p.on('console',m=>{if(m.type()==='error')cons.push(m.text())});
 p.on('pageerror',e=>cons.push('PAGEERROR: '+e.message));
 await p.addInitScript(() => {
   localStorage.setItem('selfstorm.locations.v1', JSON.stringify([{ name: 'Hamburg', lat: 53.55, lon: 9.99, sub: 'HH, DE' }]));
   localStorage.setItem('selfstorm.sort', 'added');});
 await p.route(() => true, r => {
   const u=r.request().url();
   if(u.startsWith('http://127.0.0.1:8193')) return r.continue();
   return r.fulfill({status:502,body:'mock: kein echtes Netz'});});
 await p.route(u=>/api\.open-meteo\.com\/v1\/forecast/.test(u),r=>
   r.fulfill({status:200,contentType:'application/json',
     body:JSON.stringify(/forecast_days=12/.test(r.request().url())?fcTrend():fcMain())}));
 await p.route(u=>/brightsky/.test(u),r=>
   r.fulfill({status:200,contentType:'application/json',body:'{"location":{"name":"Hamburg"},"alerts":[]}'}));
 await p.route(u=>/geoserver|maps\.dwd/.test(u),r=>
   r.fulfill({status:200,contentType:'application/json',body:'{"type":"FeatureCollection","features":[]}'}));
 await p.goto('http://127.0.0.1:8193/',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>document.querySelectorAll('.tr-k').length>0,null,{timeout:20000}).catch(()=>{});
 const info=await p.evaluate(()=>{
   const sec=document.querySelector('.tr-sec');
   const svg=[...(sec||document).querySelectorAll('.tr-k-s svg')];
   const nc=document.querySelector('.nowcast');
   const ncSvg=nc?nc.querySelector('.nc-i svg'):null;
   const balken=document.querySelector('.nc-svg');
   const bb=balken?balken.getBoundingClientRect():null;
   return {karten:(sec||document).querySelectorAll('.tr-k').length,
     symbole:svg.length,
     farben:svg.length?[...new Set(svg.flatMap(v=>[...v.querySelectorAll('[fill],[stroke]')].map(e=>e.getAttribute('fill')||e.getAttribute('stroke'))))].filter(c=>c&&c!=='none').join(' '):'',
     // Nowcast: eigenes SVG? kein Emoji? passt das Symbol zum AKTUELLEN Code?
     ncSvg:!!ncSvg,
     ncIstCode:(()=>{ if(!ncSvg) return null;
        const ist=ncSvg.outerHTML, a=SelfStormWx.icon(61,true), b=SelfStormWx.icon(61,false);
        if(ist===a) return 'tag'; if(ist===b) return 'nacht';
        // kleiner Diff fuer die Meldung: erste abweichende Stelle
        const ref=ist.length<=a.length?a:b; let k=0; while(k<ist.length&&ist[k]===ref[k])k++;
        return 'DIFF@'+k+' dom:'+ist.slice(Math.max(0,k-14),k+22)+' | expected:'+ref.slice(Math.max(0,k-14),k+22);
      })(),
     ncEmoji:nc?/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(nc.textContent):null,
     ncText:nc?nc.textContent.trim().slice(0,44):'',
     ncFarbe:ncSvg?/#(4a90d9|f0b429|c3d3e0|8ea6ba|eaf4fb|9fb3c2|7fd6e8|dbe6f0)/.test(ncSvg.innerHTML):null,
     // Das Balken-Diagramm daneben darf durch die Icon-Regel nicht schrumpfen
     ncBalken:bb?Math.round(bb.width)+'x'+Math.round(bb.height):'-',
     ncGestreckt:bb?(bb.width/bb.height).toFixed(1):'-'};
 });
 console.log(JSON.stringify(info,null,1));
 console.log('Konsolenfehler:',cons.length?cons.slice(0,6).join(' | '):'keine');
 const sec=await p.evaluate(()=>{const e=document.querySelector('.tr-k');if(!e)return null;const s=e.closest('.tr-sec')||e.parentElement;const r=s.getBoundingClientRect();return {x:r.x,y:r.y-34,w:Math.min(1440,r.width),h:r.height+40}});
 if(sec) await p.screenshot({path:path.join(__dirname,'img','wx-karten.png'),clip:{x:Math.max(0,sec.x),y:Math.max(0,sec.y),width:sec.w,height:sec.h}});
 // Handy-Breiche: Symbol darf die Karte nicht aufblaehen
 await p.setViewportSize({width:390,height:844});await p.waitForTimeout(600);
 const m=await p.evaluate(()=>{const k=document.querySelector('.tr-k'),s=document.querySelector('.tr-k-s svg');
   const ueber=[...document.querySelectorAll('.card,[data-trend]')].filter(e=>e.getBoundingClientRect().right>390.5).length;
   return {karte:k?(k.getBoundingClientRect().width|0):0,svg:s?(s.getBoundingClientRect().width|0)+'x'+(s.getBoundingClientRect().height|0):'-',ueberlauf:ueber}});
 console.log('Handy:',JSON.stringify(m));
 await b.close();srv.close();
})().catch(e=>{console.error('FEHLER',e.message);process.exit(1)});
