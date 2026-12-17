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
