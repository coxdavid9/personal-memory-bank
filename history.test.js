const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
test('history route returns scheduled and conversational messages in chronological order',async()=>{
 const src=fs.readFileSync(require.resolve('./server'),'utf8');
 const fn=src.slice(src.indexOf('async function getLatestAgentMessages'),src.indexOf('async function recordApprovalDecision'));
 const route=src.slice(src.indexOf("app.get('/api/agent/messages'"),src.indexOf("app.post('/api/agent/chat'"));
 const data=[{role:'assistant',content:'Morning review',actions:[{id:'example'}]},{role:'user',content:'Follow up'}];
 let handler,result;
 vm.runInNewContext(fn+route,{console,pool:{query:async()=>({rows:data.slice()})},app:{get:(path,h)=>{handler=h}}});
 await handler({},{json:r=>{result=r.messages},set:()=>{}});
 assert.deepEqual(result,[data[1],data[0]]);
});
test('startup includes current projects without overwriting user project decisions',()=>{
 const src=fs.readFileSync(require.resolve('./server'),'utf8');
 assert.match(src,/Clear Roots Bookkeeping/);
 assert.match(src,/ON CONFLICT\(name\) DO NOTHING/);
 assert.match(src,/AND EXISTS\(SELECT 1 FROM first_run\)/);
});
