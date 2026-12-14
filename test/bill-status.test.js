const test=require('node:test'),assert=require('node:assert/strict');
const {statement,card,outstanding,record}=require('../bill-status');
const e={title:'Pay water and sewer',start:'2026-12-15T10:00:00[America/Chicago]'};
test('payment confirmation uses only the current occurrence',async()=>{
 const request=statement('I paid water and sewer so they are good');
 assert.equal(request,'sewer water');
 assert.equal(statement('I paid the water & sewer bill'),request);
 assert.equal(statement('Have I paid water and sewer?'),null);
 const next={...e,start:'2027-01-15T10:00:00[America/Chicago]'};
 const db={query:async()=>({rows:[{id:card(e).id,status:'handled'}]})};
 assert.deepEqual(await outstanding(db,[e,next]),[next]);
 const run=(name,args,fn)=>fn();
 assert.match(await record(request,db,{listUpcomingEvents:async()=>[e]},run),/Marked paid/);
 assert.match(await record(request,db,{listUpcomingEvents:async()=>[e,e]},run),/Nothing was marked/);
});
