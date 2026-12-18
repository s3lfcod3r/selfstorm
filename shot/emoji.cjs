// Zeigt, WELCHES Element im gerenderten Text ein Unicode-Emoji traegt.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const PW=require('./node_modules/playwright');const ROOT=path.join(__dirname,'..');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.ttf':'font/ttf','.webmanifest':'application/manifest+json','.ico':'image/x-icon'};
const srv=http.createServer((q,r)=>{const rel=(q.url||'/').split('?')[0]==='/'?'index.html':(q.url||'/').replace(/^\/+/,'');const fp=path.join(ROOT,rel);
 if(!fp.startsWith(ROOT)||!fs.existsSync(fp)){r.writeHead(404);r.end();return;} r.writeHead(200,{'content-type':MIME[path.extname(fp)]||'application/octet-stream','cache-control':'no-store'});fs.createReadStream(fp).pipe(r);});
function tage(n){const o=[],d=new Date();for(let i=0;i<n;i++){const x=new Date(d.getTime()+i*86400000);const p=v=>String(v).padStart(2,'0');o.push(x.getFullYear()+'-'+p(x.getMonth()+1)+'-'+p(x.getDate()));}return o;}
(async()=>{
 await new Promise(r=>srv.listen(8201,r));
 const b=await PW.chromium.launch();const p=await b.newPage({viewport:{width:1440,height:1000}});
 await p.addInitScript(()=>{localStorage.setItem('selfstorm.locations.v1',JSON.stringify([{name:'Hamburg',lat:53.55,lon:9.99,sub:'HH, DE'}]));});
 await p.route(()=>true,r=>{const u=r.request().url();if(u.startsWith('http://127.0.0.1:8201'))return r.continue();return r.fulfill({status:502,body:'mock'});});
 await p.route(u=>/api\.open-meteo\.com\/v1\/forecast/.test(u),r=>{
   const t=[];const d=new Date();d.setMinutes(0,0,0);
   for(let i=0;i<96;i++)t.push(new Date(d.getTime()+i*3600000).toISOString().slice(0,16));
   const n=t.length,z=k=>Array(n).fill(k),day=tage(4);
   if(/forecast_days=12/.test(r.request().url()))
     return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({daily:{time:tage(12),
       temperature_2m_max_ecmwf_ifs025:z(5),temperature_2m_min_ecmwf_ifs025:z(1),weather_code_ecmwf_ifs025:z(61),
       precipitation_probability_max_ecmwf_ifs025:z(60),precipitation_sum_ecmwf_ifs025:z(2),
       temperature_2m_max_gfs_seamless:z(6),temperature_2m_min_gfs_seamless:z(0),weather_code_gfs_seamless:z(61),
       precipitation_probability_max_gfs_seamless:z(60),precipitation_sum_gfs_seamless:z(2)}})});
   return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
     hourly:{time:t,weather_code:z(1),cape:z(20),wind_gusts_10m:z(70),precipitation:z(0.4),precipitation_probability:z(60),temperature_2m:z(7),snowfall:z(0),visibility:z(9000)},
     minutely_15:{time:t.slice(0,8),precipitation:z(0.4)},
     current:{time:t[0],temperature_2m:6.5,apparent_temperature:3.9,relative_humidity_2m:78,wind_gusts_10m:72,weather_code:95,is_day:1},
     daily:{time:day,weather_code:z(95),precipitation_sum:z(6),precipitation_probability_max:z(70),
       wind_gusts_10m_max:z(88),temperature_2m_max:z(12),temperature_2m_min:z(4),
       sunrise:day.map(x=>x+'T08:12'),sunset:day.map(x=>x+'T16:24')}})});
 });
 await p.route(u=>/brightsky/.test(u),r=>r.fulfill({status:200,contentType:'application/json',
   body:JSON.stringify({location:{name:'Hamburg',cell:'211'},alerts:[{event_de:'ORKANARTIGE BOEEN',severity:'severe',
     onset:new Date().toISOString(),expires:new Date(Date.now()+6e7).toISOString(),instruction_de:'Sichern.'}]})}));
 await p.route(u=>/geoserver|maps\.dwd/.test(u),r=>r.fulfill({status:200,contentType:'application/json',body:'{"type":"FeatureCollection","features":[]}'}));
 const kg=[];p.on('console',m=>{if(m.type()==='error')kg.push(m.text().slice(0,120))});
 p.on('pageerror',e=>kg.push('JS: '+e.message.slice(0,120)));
 await p.goto('http://127.0.0.1:8201/',{waitUntil:'domcontentloaded'});
 await p.waitForTimeout(6000);
 const out=await p.evaluate(()=>{
   const T=/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
   const funde=[];
   const pfad=e=>{const a=[];let x=e;while(x&&x!==document.documentElement){a.unshift(x.tagName.toLowerCase()+(x.className&&typeof x.className==='string'?'.'+x.className.trim().split(/\s+/).join('.'):''));x=x.parentElement;}return a.slice(-4).join('>')};
   // tiefste Elemente, deren eigener Text ein Emoji hat
   const walk=n=>{
     for(const k of n.childNodes){
       if(k.nodeType===3){ for(const ch of k.nodeValue) if(T.test(ch)) funde.push({cp:ch.codePointAt(0).toString(16),wo:pfad(k.parentElement),text:k.parentElement.textContent.trim().slice(0,50)}); }
       else if(k.nodeType===1&&k.tagName!=='SCRIPT'&&k.tagName!=='STYLE') walk(k);
     }};
   walk(document.body);
   // generierte Inhalte (CSS ::before/::after)
   const gen=[];
   document.querySelectorAll('*').forEach(e=>{
     for(const ps of ['::before','::after']){const c=getComputedStyle(e,ps).content||'';
       for(const ch of c) if(T.test(ch)) gen.push({cp:ch.codePointAt(0).toString(16),wo:pfad(e)+' '+ps});}});
   const nacktes=document.querySelectorAll('svg').length-document.querySelectorAll('.ui-i svg,.rchip-svg svg,.now-wx svg,.nc-i svg,svg[class]').length;
   const mess=[...document.querySelectorAll('.ui-i svg,.rchip-svg svg,.now-wx svg,.dk-gemicon svg')].map(e=>{const b=e.getBoundingClientRect();return Math.round(b.width)+'x'+Math.round(b.height);});
   const knopf=[...document.querySelectorAll('#geo,.trv-gear,.iconbtn')].map(e=>{const b=e.getBoundingClientRect();return (e.id||e.className)+':'+Math.round(b.width)+'x'+Math.round(b.height);});
   const leer=[...document.querySelectorAll('[data-ico]')].filter(e=>!e.querySelector('svg')).length;
   return {imText:funde.slice(0,14),ausCSS:gen.slice(0,4),groessen:[...new Set(mess)],
     knoepfe:knopf.slice(0,5),leereSlots:leer,svgAnz:document.querySelectorAll('svg').length};
 });
 console.log('KONSOLE:',kg.length?kg.slice(0,6).join(' || '):'sauber');
 await p.screenshot({path:'ui-zeichen.png',clip:{x:0,y:0,width:1000,height:1250}});
 console.log(JSON.stringify(out).slice(0,400));
 await b.close();srv.close();
})().catch(e=>{console.error('FEHLER',e.message);process.exit(1)});
