const test=require('node:test'),assert=require('node:assert/strict');
const {slot,instant,compose,publish}=require('./day-review');
test('Central briefing boundaries honor daylight saving and separate evenings',()=>{
 assert.equal(slot(new Date('2026-12-15T11:59Z')),null);
 assert.match(slot(new Date('2026-12-15T12:00Z')),/-day$/);
 assert.match(slot(new Date('2026-06-15T22:00Z')),/-evening$/);
 assert.equal(instant('2026-12-15T10:00:00[America/Chicago]'),Date.parse('2026-12-15T16:00Z'));
 assert.equal(instant('2026-06-15T10:00:00[America/Chicago]'),Date.parse('2026-06-15T15:00Z'));
});
test('in app review retains decisions, suppresses unrelated items and distinguishes failure',()=>{
 const result=compose({priorityContext:{calendar:{unavailable:true},email:{unavailable:true},candidates:[{domain:'market'},{domain:'memory',text:'Call back'}]}},[{label:'Signed'}],new Date('2026-12-15T23:10Z'));
 assert.match(result.content,/Evening review/);
 assert.match(result.content,/Signed/);
 assert.match(result.content,/Calendar unavailable/);
 assert.equal(result.actions.length,1);
});
test('existing scheduled review is not published again',async()=>{
 let count=0;
 await publish({query:async()=>{count++;return {rows:[{}]}}},{},new Date('2026-12-15T12:30Z'));
 assert.equal(count,1);
});
