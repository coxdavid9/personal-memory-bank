const test=require('node:test'),assert=require('node:assert/strict');
const {matches,summarize}=require('./inbox-review');
test('task 117 goes through read-only inbox review',()=>{
 const prompt='Review my emails from the last 24 hours, identify anything requiring my attention, and summarize my three highest priorities. Do not send any emails.';
 assert.ok(matches(prompt));assert.ok(!matches(prompt+' Send a response.'));
 assert.ok(!matches(prompt+' Include Gmail.'));
 assert.throws(()=>summarize({email:{unavailable:true}}));
});
test('only three recent priorities, with no stale or future items',()=>{
 const now=Date.now(),open=[-1,25,1,2,3,4].map(h=>({date:new Date(now-h*3600000).toISOString(),subject:String(h),score:h}));
 const r=summarize({email:open,followups:{open},inboxSample:6},now);
 assert.deepEqual(r.actions.map(a=>a.subject),['4','3','2']);assert.match(r.text,/No emails sent/);
});
test('Amazon Prime onboarding is not a priority even if previously tracked',()=>{
 const m={subject:'Welcome to Prime Shipping!',date:new Date().toISOString(),excerpt:'Please review our benefits'};
 assert.equal(require('./followups').classify(m),undefined);
 const r=summarize({email:[m],followups:{open:[m]},inboxSample:1});
 assert.match(r.text,/^No open priorities/);assert.equal(r.actions.length,0);
});
