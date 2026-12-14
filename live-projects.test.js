const test=require('node:test'),assert=require('node:assert/strict');
const {briefing,report,collect,snapshot}=require('./live-projects');
test('executive requests and project reports',()=>{
  assert(briefing('Give me my daily executive briefing'));
  assert(report('Latest GitHub updates'));
  assert(!report('what should I work on'));
});
test('partial evidence survives denied checks',async()=>{
  const s=await snapshot('clearcfo','token',async url=>url.includes('check-runs')?{ok:false,status:403}:
    {ok:true,json:async()=>url.includes('/commits?')?[{sha:'abc',commit:{message:'change',author:{}}}]:[]});
  assert.equal(s.checks.unavailable,403);
  assert.deepEqual(s.open,[]);
  assert.equal(s.commits[0].sha,'abc');
});
test('independent failures and paused project exclusion',async()=>{
  const xs=await collect((n,a,go)=>{if(a.repository.endsWith('clearcfo'))throw Error();return go()},'');
  assert.equal(xs.length,5);
  assert(xs.every(x=>x.unavailable&&!/CMA/.test(x.repository)));
});
