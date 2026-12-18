const test=require('node:test'),assert=require('node:assert/strict');
const {usable,monitorSuggestion}=require('./market-sentinel');
const {collectProactiveSignals}=require('./proactive-agent');
test('sentinel excludes stale, missing and undated data',()=>{
 const now=Date.now(),q={changePct:4,asOf:new Date(now).toISOString()};
 assert.ok(usable(q,now));
 for(const patch of [{changePct:null},{stale:true},{asOf:null},{asOf:new Date(now-90000000).toISOString()}])assert.ok(!usable({...q,...patch},now));
});
test('proactive alerts give a next step without a quiz',()=>{
 const item={ticker:'TEST',driver:'unclear',changePct:-4,asOf:new Date().toISOString()};
 item.suggestion=monitorSuggestion(item);
 const s=collectProactiveSignals({priorityContext:{market:{material:[item]}}})[0];
 assert.match(s.detail,/TEST down 4.0%.*Wait/);assert.doesNotMatch(s.detail,/\?/);
});
