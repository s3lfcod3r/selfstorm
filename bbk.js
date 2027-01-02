"use strict";
function normalizeBbk(data, now = Date.now()) {
    if (!Array.isArray(data)) throw new Error('data must be an array');
    const allowedSeverity = ['Minor', 'Moderate', 'Severe', 'Extreme'];
    const result = data.map(x => {
        if (typeof x !== 'object' || x === null) throw new Error('entry must be object');
        if (typeof x.id !== 'string' || x.id.length === 0) throw new Error('invalid id');
        if (!x.i18nTitle || typeof x.i18nTitle.de !== 'string' || x.i18nTitle.de.length === 0)
            throw new Error('missing German title');
        const start = Date.parse(x.startDate);
        if (Number.isNaN(start)) throw new Error('invalid startDate');
        if (!['Alert', 'Update', 'Cancel'].includes(x.type)) throw new Error('invalid type');
        let expires = null;
        let expiresTs = null;
        if (x.expiresDate !== undefined && x.expiresDate !== null) {
            expires = x.expiresDate;
            expiresTs = Date.parse(expires);
            if (Number.isNaN(expiresTs)) throw new Error('invalid expiresDate');
        }
        return { id: x.id, title: x.i18nTitle.de, type: x.type, severity: allowedSeverity.includes(x.severity) ? x.severity : 'Unknown', start: x.startDate, expires: expires };
    });
    const latestById = new Map();
    for (const item of result) {
        const previous = latestById.get(item.id);
        if (!previous) {
            latestById.set(item.id, item);
            continue;
        }
        const start = Date.parse(item.start);
        const previousStart = Date.parse(previous.start);
        if (start > previousStart ||
            (start === previousStart && item.type === 'Cancel' && previous.type !== 'Cancel')) {
            latestById.set(item.id, item);
        }
    }
    const filtered = [...latestById.values()].filter(item => {
        if (item.expires === null) return true;
        const ts = Date.parse(item.expires);
        return ts > now;
    });
    return filtered.sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
}

function renderBbk(list, items) {
  list.replaceChildren();
  if (!Array.isArray(items) || items.length === 0) {
    const li = document.createElement('li');
    li.textContent = 'Der BBK-Feed enthält derzeit keine aktuellen MoWaS-Meldungen.';
    list.append(li);
    return;
  }
  const severityMap = { Minor: 'Gering', Moderate: 'Mäßig', Severe: 'Erheblich', Extreme: 'Extrem', Unknown: 'Unbekannt' };
  const statusMap = { Cancel: 'Entwarnung', Update: 'Aktualisierung', Alert: 'Warnmeldung' };
  for (const item of items) {
    const li = document.createElement('li');
    li.className = 'bbk-item';
    const h3 = document.createElement('h3');
    h3.textContent = item.title;
    const p = document.createElement('p');
    p.className = 'bbk-meta';
    const status = statusMap[item.type] ?? item.type;
    const severity = severityMap[item.severity] ?? item.severity;
    const dateText = 'Meldung vom ' + new Date(item.start).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' });
    p.textContent = item.type==='Cancel' ? `${status} · ${dateText}` : `${status} · ${severity} · ${dateText}`;
    li.append(h3, p);
    if (item.expires && item.type !== 'Cancel') {
      const p2 = document.createElement('p');
      p2.className = 'bbk-meta';
      p2.textContent = 'Gültig bis ' + new Date(item.expires).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' });
      li.append(p2);
    }
    list.append(li);
  }
}

async function fetchBbk(fetcher=fetch){
  const r=await fetcher('bbk/mapData.json',{signal:AbortSignal.timeout(12000),cache:'no-store'});
  if(!r.ok) throw new Error('BBK HTTP '+r.status);
  return normalizeBbk(await r.json());
}

function mountBbk(root){
 const list=root.querySelector('[data-bbk-list]');
 const status=root.querySelector('[data-bbk-status]');
 const btn=root.querySelector('[data-bbk-refresh]');
 let busy=false, interval=null, lastLoad=0;
 const view=window.BbkView;
 const updateView=(items,stat)=>{ if(view&&typeof view.update==='function'){ view.update(items,stat); } };
 async function reload(){
  if(busy) return; busy=true; if(btn) btn.disabled=true;
  try{
   updateView([], 'loading');
   const items=await fetchBbk();
   if(list) renderBbk(list, items);
   if(status) status.textContent='Warngebiete werden geladen…';
   const enriched=await window.BbkGeo.loadGeometries(items);
   updateView(enriched,'ready');
   // Ortskarten oben zeigen passende BBK-Meldungen im Warnkasten (app.js).
   // Beim Erfolg wird der eigene BBK-Fehlerzustand geloescht, damit ein alter
   // Ausfall nicht weiter als Fehler angezeigt wird.
   if(typeof window!=='undefined'){ window.SelfStormBbk=enriched; window.SelfStormBbkError=false; window.dispatchEvent(new Event('selfstorm:bbk')); }
   const missing=enriched.filter(i=>i.geometryStatus!=='ready').length;
   const time=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',dateStyle:'medium',timeStyle:'short'}).format(new Date());
   if(status) status.textContent=`${items.length} Meldungen. ${missing>0?missing+' Warngebiete nicht verfügbar.':''} Abruf ${time}.`;
  } catch(err){
   if(list) list.replaceChildren();
   updateView([], 'error');
   // Auch Ortskarten duerfen nach einem Ausfall keine alte BBK-Meldung zeigen.
   // Der eigene Fehlerzustand SelfStormBbkError sagt dem Warnkasten in app.js,
   // dass BBK (nicht DWD) nicht abrufbar ist.
   if(typeof window!=='undefined'){ window.SelfStormBbk=[]; window.SelfStormBbkError=true; window.dispatchEvent(new Event('selfstorm:bbk')); }
   if(status) status.textContent='BBK-Meldungen nicht abrufbar. Bitte warnung.bund.de prüfen.';
  } finally{
   busy=false; if(btn) btn.disabled=false; lastLoad=Date.now();
  }
 }
 if(btn) btn.addEventListener('click',reload);
 interval=setInterval(()=>{ if(!document.hidden && !busy) reload(); },300000);
 document.addEventListener('visibilitychange',()=>{ if(!document.hidden && !busy && Date.now()-lastLoad>300000) reload(); });
 reload();
}
if(typeof module==='object'&&module.exports)module.exports={normalizeBbk,fetchBbk,renderBbk,mountBbk};
if(typeof document!=='undefined'){
  // Eigene Liste ist optional; ohne #bbk füttert mountBbk nur die Karten-Ansicht (BbkView).
  mountBbk(document.getElementById('bbk')||document);
}
