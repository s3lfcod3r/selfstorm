// Sonderfall der Trend-Leiste: Der Abruf ist kaputt (HTTP 500). Die Ampel muss
// trotzdem fertig werden - nur die Leiste fehlt. Aufruf:
//   node verify-trend-fallback.cjs   (lokaler Server auf 127.0.0.1:8899)
const { chromium } = require('playwright');
(async()=>{
  const b=await chromium.launch({args:['--no-sandbox']});
  const p=await b.newPage({viewport:{width:1280,height:900}});
  const fehler=[];
  p.on('console',m=>{ if(m.type()==='error') fehler.push(m.text().slice(0,140)); });
  p.on('pageerror',e=>fehler.push('pageerror: '+e.message.slice(0,140)));
  await p.addInitScript(()=>{ try{ localStorage.setItem('selfstorm.locations.v1',
    JSON.stringify([{name:'Hamburg',lat:53.55,lon:9.99,sub:'HH, DE'}])); }catch(e){} });
  await p.route(u=>/forecast_days=12/.test(u.toString()), r=>r.fulfill({status:500,body:'kaputt'}));
  await p.goto('http://127.0.0.1:8899/index.html',{waitUntil:'load'});
  await p.waitForSelector('.card:not(.loading)',{timeout:30000});
  const st=await p.evaluate(()=>({
    ampel:!!document.querySelector('.status-word'),
    stufe:(document.querySelector('.status-word')||{}).textContent,
    fenster:document.querySelectorAll('.ol-item').length,
    trend:!!document.querySelector('.tr-sec'),
    karte:(document.querySelector('.card')||{}).className
  }));
  console.log('BEI Trend-Ausfall:',JSON.stringify(st));
  // Der Browser meldet einen 500er selbst in der Konsole - das ist kein
  // ungefangener JavaScript-Fehler, sondern der Status der Antwort. Gezaehlt
  // werden nur echte JS-Fehler (pageerror) und Meldungen aus dem eigenen Code.
  const js = fehler.filter(t => !/Failed to load resource/.test(t));
  console.log('Netz-Statuslog (erwartet):', fehler.length-js.length, '| echte JS-Fehler:', js.length?js.join(' | '):'keine');
  const ok = st.ampel && st.fenster===3 && !st.trend && !/failed/.test(st.karte) && js.length===0;
  console.log(ok?'PASS  Ampel bleibt bei Trend-Ausfall intakt':'FAIL  Karte bei Trend-Ausfall gestoert');
  await b.close(); process.exit(ok?0:1);
})();
