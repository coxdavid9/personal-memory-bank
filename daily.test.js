const test=require('node:test'),assert=require('node:assert/strict');
const {personal}=require('./daily');
const context={capabilities:['calendar','memory','email'].map(key=>({key,enabled:true})),priorityContext:{memories:[{text:'CMA study'},{text:'Renew contract. CMA paused.'}]}};
const run=(n,a,fn)=>fn();
test('read messages with content, reply evidence and calendar errors',async()=>{
  const yahoo={isConfigured:()=>true,withInbox:fn=>fn({
    search:async q=>q.all?[7]:[],
    fetchAll:async(ids,q)=>q.bodyParts?[{uid:7,bodyParts:new Map([['1',Buffer.from('Please confirm')]])}]:[{uid:7,flags:new Set(['\\Seen']),bodyStructure:{type:'text/plain'}}],

  }),normalizeMessage:()=>({uid:7,date:'2026-12-12',messageId:'a'}),listSent:async()=>[{inReplyTo:'a',date:'2026-12-13'}]};
  const result=await personal(context,run,yahoo,{listUpcomingEvents(){throw Error()}});
  assert(result.events.unavailable);
  assert.equal(result.email[0].read,true);
  assert.equal(result.email[0].excerpt,'Please confirm');
  assert.equal(result.email[0].repliedAt,'2026-12-13');
  assert.deepEqual(result.memories,[{text:'Renew contract.'}]);
});
test('unavailable mail differs from empty seven day calendar',async()=>{
  const result=await personal(context,run,{isConfigured:()=>false},{listUpcomingEvents:({days})=>days===7?[]:null});
  assert.deepEqual(result.events,[]);
  assert(result.email.unavailable&&result.sentSample.unavailable);
});
