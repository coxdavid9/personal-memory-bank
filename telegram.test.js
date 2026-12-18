const test=require('node:test');
const assert=require('node:assert/strict');
const {createTelegram}=require('./telegram');
function fixture(){
  const calls=[], queries=[], seen=new Set(), chats=[];
  const state={testing:false,enabled_at:null};
  const db={release(){},async query(sql,args=[]){
    queries.push([sql,args]);
    if(sql.includes('INSERT INTO telegram_updates')){
      if(seen.has(args[1])) return {rowCount:0};
      seen.add(args[1]);
    }
    if(sql.includes(' AS testing')) return {rows:[state]};
    if(sql.includes('SELECT m.id')) return {rows:[{id:9,text:'example'}]};
    if(sql.includes('code=$2,expires')) state.code=args[1];
    if(sql.includes('AND code=$2')) return {rowCount:Number(state.code===args[1])};
    return {rowCount:1};
  }};
  const pool={...db,connect:async()=>db};
  const config={pool,appUrl:'https://example.org',env:{TELEGRAM_OWNER_ID:'123',TELEGRAM_BOT_TOKEN:'42:'+ 'x'.repeat(35)},
    request:async(url,opts)=>{calls.push(JSON.parse(opts.body));return {ok:!state.fail,json:async()=>({ok:true})};},
    chat:async t=>{chats.push(t);return 'response';}};
  const bridge=createTelegram(config);
  function receive(text,id=1,extra={},secret=calls[0].secret_token){
    return bridge.incoming({get:()=>secret,body:{update_id:id,message:{
      chat:{type:'private',id:123},from:{id:123},date:Date.now()/1000,text,...extra}}},{sendStatus:n=>n});
  }
  return {bridge,receive,queries,calls,chats,state,config};
}
test('missing token or owner disables integration',()=>{
  const {config}=fixture();
  assert.equal(createTelegram({...config,env:{}}),null);
  assert.equal(createTelegram({...config,env:{...config.env,TELEGRAM_OWNER_ID:'-123'}}),null);
});
test('only authenticated, direct, recent messages from the owner reach Jarvis once',async()=>{
  const {bridge,receive,chats,calls}=fixture(); await bridge.init();
  assert.equal(await receive('hi',1,{},'x'),403);
  for(const denied of [{from:{id:5}},{chat:{id:123,type:'group'}},{forward_origin:{}},{date:1},{chat:{type:'private',id:4}}])
    await receive('hi',1,denied);
  assert.deepEqual(chats,[]);
  await receive('hello');await receive('hello');
  assert.deepEqual(chats,['hello']);assert.equal(calls[1].chat_id,'123');
  assert.equal(calls[1].text,'response');
});
test('test is separate from live reminder opt-in',async()=>{
  const {bridge,receive,state,calls}=fixture();await bridge.init();
  await receive('/test');await bridge.tick();assert.equal(calls.length,2);
  state.testing=true;await bridge.tick();assert.match(calls[2].text,/enable [0-9]{6}/);
  await receive('/enable bad',2);assert.equal(bridge.enabled(),false);
  await receive('/enable '+state.code,3);assert.equal(bridge.enabled(),true);
  await receive('/pause',4);assert.equal(bridge.enabled(),false);
});
test('record unsuccessful calls separately from accepted deliveries',async()=>{
  const {bridge,state,queries}=fixture();await bridge.init();state.enabled_at=new Date();
  state.fail=true;await bridge.tick();state.fail=false;await bridge.tick();
  assert.deepEqual(queries.filter(([sql])=>sql.includes('INSERT INTO telegram_deliveries')).map(([,a])=>a[2]),[false,true]);
});

test('PostgreSQL handles opt-in, completion, retries and duplicate ticks', {skip:!process.env.TEST_WORKFLOW_DATABASE_URL},async t=>{
  const {Pool}=require('pg');
  const pool=new Pool({connectionString:process.env.TEST_WORKFLOW_DATABASE_URL,max:1});
  t.after(()=>pool.end());
  // Pin all queries to temporary tables on a dedicated test connection.
  await pool.query("CREATE TEMP TABLE memories(id bigint PRIMARY KEY, text text, due_at timestamptz, done boolean DEFAULT false)");
  const {config,state,calls}=fixture();
  const bridge=createTelegram({...config,pool:{connect:()=>pool.connect(),query:(sql,args)=>pool.query(sql.replaceAll('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE IF NOT EXISTS'),args)}});
  await bridge.init();
  const receive=(text,id)=>bridge.incoming({get:()=>calls[0].secret_token,body:{update_id:id,message:{
    chat:{type:'private',id:123},from:{id:123},date:Date.now()/1000,text}}},{sendStatus:n=>assert.equal(n,204)});
  await receive('/test',1);
  await pool.query("UPDATE telegram_channels SET test_at=now()-interval '1 second'");
  await bridge.tick();
  await receive(calls.at(-1).text.match(/\/enable [0-9]{6}/)[0],2);
  assert.ok(bridge.enabled());
  await pool.query("INSERT INTO memories VALUES(1,'completed',now(),true),(2,'due',now(),false),(3,'old',now()-interval '1 day',false)");
  state.fail=true;
  await bridge.tick();
  const first=await pool.query('SELECT * FROM telegram_deliveries');
  assert.equal(first.rows.length,1);
  assert.equal(first.rows[0].sent_at,null);
  await pool.query('UPDATE telegram_deliveries SET retry_at=now()');
  state.fail=false;
  await bridge.tick();await bridge.tick();
  const sent=await pool.query('SELECT * FROM telegram_deliveries');
  assert.equal(sent.rows.length,1);
  assert.equal(sent.rows[0].attempts,2);
  assert.ok(sent.rows[0].sent_at);
  assert.equal(calls.filter(c=>c.text?.includes('• due')).length,2);
  await receive('/pause',3);
  assert.equal(bridge.enabled(),false);
});

test('welcome recovers from a rejected reply without invoking the agent',async()=>{
 const {config,calls,chats}=fixture();
 let failed=false;
 const bot=createTelegram({...config,request:async(url,opts)=>{
  if(url.endsWith('/sendMessage')&&!failed){failed=true;return {ok:false,status:503,json:async()=>({ok:false})};}
  return config.request(url,opts);
 }});
 await bot.init();
 const status=await bot.incoming({get:()=>calls[0].secret_token,body:{update_id:22,message:{chat:{type:'private',id:123},from:{id:123},date:Date.now()/1000,text:'/start'}}},{sendStatus:n=>n});
 assert.equal(status,204);assert.equal(failed,true);assert.match(calls[1].text,/Jarvis connected/);assert.deepEqual(chats,[]);
});
