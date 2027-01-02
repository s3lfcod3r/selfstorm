const assert=require('node:assert/strict'),{normalizeBbk}=require('../bbk.js');
const now=Date.parse('2026-09-29T12:00:00Z');
const B={id:'mow.test',i18nTitle:{de:'Test'},startDate:'2026-09-01T12:00:00Z',severity:'Minor',type:'Alert'};
assert.strictEqual(normalizeBbk([],now).length,0,'leeres Array');
const r0=normalizeBbk([B],now); assert.strictEqual(r0[0].start,B.startDate,'alter Start bleibt');
const r1=normalizeBbk([{...B,type:'Cancel',expiresDate:'2026-09-30T12:00:00Z'}],now); assert.strictEqual(r1.length,1,'Cancel morgen bleibt');
assert.strictEqual(normalizeBbk([{...B,type:'Cancel',expiresDate:'2026-09-28T12:00:00Z'}],now).length,0,'gestern entfällt');
assert.throws(()=>normalizeBbk({},now),'{} wirft');
assert.throws(()=>normalizeBbk([{}],now),'leeres Objekt wirft');
assert.throws(()=>normalizeBbk([{...B,i18nTitle:{}}],now),'fehlender Titel wirft');
assert.throws(()=>normalizeBbk([{...B,i18nTitle:null}],now),'null Titel wirft');
assert.throws(()=>normalizeBbk([{...B,i18nTitle:{de:''}}],now),'leere String wirft');
assert.throws(()=>normalizeBbk([{...B,expiresDate:'gar'}],now),'ungültig expiresDate wirft');
assert.strictEqual(normalizeBbk([{...B,expiresDate:null}],now).length,1,'null Ablauf bleibt');
assert.throws(()=>normalizeBbk([{...B,startDate:'gar'}],now),'ungültig startDate');
assert.throws(()=>normalizeBbk([{...B,type:'X'}],now),'ungültig type');
assert.throws(()=>normalizeBbk([{...B,id:''}],now),'empty id');
const sev=normalizeBbk([{...B,severity:'constructor'}],now); assert.strictEqual(sev[0].severity,'Unknown','severity Unknown');
const s1={...B,startDate:'2026-09-01T12:00:00Z',i18nTitle:{de:'A'}};
const s2={...B,id:'mow.test2',startDate:'2026-09-10T12:00:00Z',i18nTitle:{de:'B'}};
const sorted=normalizeBbk([s1,s2],now);
assert.strictEqual(sorted[0].id,'mow.test2','Sortierung absteigend');
assert.strictEqual(sorted[1].id,'mow.test','Sortierung zweiter');

const alert={...B,id:'mow.cancel',startDate:'2026-09-01T12:00:00Z',i18nTitle:{de:'Warnung'}};
const cancel={...alert,type:'Cancel',startDate:'2026-09-02T12:00:00Z',i18nTitle:{de:'Entwarnung'}};
const cancelled=normalizeBbk([alert,cancel],now);
assert.strictEqual(cancelled.length,1,'Alert und späteres Cancel werden zu einer Meldung');
assert.strictEqual(cancelled[0].type,'Cancel','späteres Cancel ersetzt den Alert');
assert.strictEqual(cancelled[0].title,'Entwarnung','Cancel bleibt als Entwarnung erhalten');

const update={...alert,type:'Update',startDate:'2026-09-03T12:00:00Z',i18nTitle:{de:'Aktualisierung'}};
const latestCancel={...cancel,startDate:'2026-09-04T12:00:00Z',i18nTitle:{de:'Neue Entwarnung'}};
const multiple=normalizeBbk([alert,latestCancel,update],now);
assert.strictEqual(multiple.length,1,'mehrere Meldungen derselben id werden reduziert');
assert.strictEqual(multiple[0].type,'Cancel','neueste Meldung ist Cancel');
assert.strictEqual(multiple[0].title,'Neue Entwarnung','neueste Meldung wird genommen');

const tieAlert={...B,id:'mow.tie',startDate:'2026-09-05T12:00:00Z',type:'Alert'};
const tieCancel={...tieAlert,type:'Cancel',i18nTitle:{de:'Entwarnung'}};
for(const pair of [[tieAlert,tieCancel],[tieCancel,tieAlert]]){
 const tied=normalizeBbk(pair,now);
 assert.strictEqual(tied.length,1,'Gleichstand wird reduziert');
 assert.strictEqual(tied[0].type,'Cancel','bei Gleichstand hat Cancel Vorrang');
}

const updated=normalizeBbk([alert,{...alert,type:'Update',startDate:'2026-09-03T12:00:00Z'}],now);
assert.strictEqual(updated.length,1,'Alert und Update derselben id werden reduziert');
assert.strictEqual(updated[0].type,'Update','neueste Aktualisierung bleibt aktiv');
const reactivated=normalizeBbk([cancel,{...alert,startDate:'2026-09-03T12:00:00Z'}],now);
assert.strictEqual(reactivated.length,1,'neuere aktive Meldung nach Cancel bleibt');
assert.strictEqual(reactivated[0].type,'Alert','Cancel unterdrückt keine spätere Warnung');
const other=normalizeBbk([alert,{...B,id:'mow.other'}],now);
assert.strictEqual(other.length,2,'andere ids bleiben unverändert');
console.log('PASS');
