const test=require('node:test'),assert=require('node:assert/strict');
const {intent,schedule}=require('./personal-reads');
test('Yahoo provider does not override calendar or action review',()=>{
  assert.deepEqual(intent('Read only. Use personal Yahoo calendar for 45 days and list occurrences.'),{days:45});
  assert.deepEqual(intent('Which Yahoo emails need replies?'),{mail:true});
  assert(!intent('Create a Yahoo calendar event for 2 days'));
});
test('explicit multiweek window preserves expanded recurrence and distinguishes failure',async()=>{
  const run=(n,args,fn)=>fn();
  const client={listEvents:async({start,end})=>{
    assert.equal(end-start,45*86400000);
    return [{title:'Utility',start:'2026-12-15T16:00:00Z',recurring:true}];
  }};
  assert.match(await schedule(client,45,run),/Utility \(recurring\)/);
  assert.match(await schedule({},45,run),/unavailable/);
});
