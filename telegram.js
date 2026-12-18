'use strict';
const {createHmac, timingSafeEqual, randomInt} = require('node:crypto');

function createTelegram({pool, appUrl, chat, queue, env=process.env, request=fetch}) {
  const token=env.TELEGRAM_BOT_TOKEN || '';
  const owner=env.TELEGRAM_OWNER_ID || '';
  if (!pool || !/^\d+:[\w-]{25,}$/.test(token) || !/^[1-9]\d{0,15}$/.test(owner)) return null;
  const key=token.split(':')[0]+'/'+owner;
  const secret=createHmac('sha256',token).update('jarvis/'+key).digest('hex');
  let ready=false, busy=false, active=false;
  async function api(method,body) {
    let response;
    try {response=await request('https://api.telegram.org/bot'+token+'/'+method,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
      signal:AbortSignal.timeout(12000)
    });} catch(e){
      console.warn('Telegram transport failure',method,e.name==='TimeoutError'?'timeout':'network');
      throw Error('Telegram transport failed');
    }
    const data=await response.json().catch(()=>null);
    if(!response.ok || !data?.ok){
      console.warn('Telegram API failure',method,Number(response.status)||0,Number(data?.error_code)||0);
      throw Object.assign(Error('Telegram request failed'),{delay:Number(data?.parameters?.retry_after)||0});
    }
  }
  async function send(text) {
    const chars=Array.from(String(text || 'Open Jarvis to see the result.'));
    for(let i=0;i<chars.length;i+=2000) {
      await api('sendMessage',{chat_id:owner,text:chars.slice(i,i+2000).join(''),
        protect_content:true,link_preview_options:{is_disabled:true}});
    }
  }
  async function init() {
    const url=new URL('/api/telegram/incoming',appUrl);
    if(url.protocol!=='https:') throw Error('HTTPS required');
    await pool.query(`CREATE TABLE IF NOT EXISTS telegram_channels(
      channel text PRIMARY KEY, enabled_at timestamptz, test_at timestamptz,
      code text, expires timestamptz, last_tick timestamptz);
      CREATE TABLE IF NOT EXISTS telegram_updates(
      channel text, update_id bigint, received timestamptz DEFAULT now(), PRIMARY KEY(channel,update_id));
      CREATE TABLE IF NOT EXISTS telegram_deliveries(
      channel text, memory_id bigint, due_at timestamptz, sent_at timestamptz,
      attempts int DEFAULT 0, retry_at timestamptz, PRIMARY KEY(channel,memory_id,due_at))`);
    await pool.query('INSERT INTO telegram_channels(channel) VALUES($1) ON CONFLICT DO NOTHING',[key]);
    await api('setWebhook',{url:url.href,secret_token:secret,allowed_updates:['message'],max_connections:1});
    ready=true;
  }
  async function command(text) {
    if(/^\/(start|help)(?:@\w+)?(?:\s|$)/i.test(text)){
      try{return await send('Jarvis connected. Send /test to check notifications or /status for delivery health. Use /task followed by a request for background work.');}
      catch(error){
        if(error.delay>8)throw error;
        await new Promise(resolve=>setTimeout(resolve,Math.max(750,error.delay*1000||0)));
        return send('Jarvis connected. Send /test to check notifications.');
      }
    }
    if(text.startsWith('/task ') && queue){
      await queue(text.slice(6));
      return send(require('./task-title')({prompt:text.slice(6)})+' queued'+(active?'. I’ll reply here.':'. Your answer will appear in Jarvis Chat.'));
    }
    if(text==='/test') {
      await pool.query("UPDATE telegram_channels SET test_at=now()+interval '1 minute',code=NULL,expires=NULL WHERE channel=$1",[key]);
      return send('Immediate check received. Lock your phone. A separate test is due in about a minute while Jarvis is awake.');
    }
    if(text.startsWith('/enable ')) {
      const result=await pool.query('UPDATE telegram_channels SET enabled_at=coalesce(enabled_at,now()),code=NULL,expires=NULL WHERE channel=$1 AND code=$2 AND expires>now()',[key,text.slice(8)]);
      if(result.rowCount) active=true;
      return send(result.rowCount?'Telegram reminders enabled for future due times.':'Invalid or expired check. Send /test.');
    }
    if(text==='/pause') {
      await pool.query('UPDATE telegram_channels SET enabled_at=NULL,test_at=NULL,code=NULL,expires=NULL WHERE channel=$1',[key]);
      active=false;
      return send('Telegram reminders paused.');
    }
    if(text==='/status') {
      const {rows:[r]}=await pool.query(`SELECT enabled_at,last_tick,test_at,
        (SELECT count(*) FROM telegram_deliveries WHERE channel=$1 AND sent_at IS NULL AND attempts>=5) AS failed
        FROM telegram_channels WHERE channel=$1`,[key]);
      return send('Reminders '+(r.enabled_at?'enabled':'paused')+'. Last check (UTC) '+(r.last_tick?.toISOString()||'pending')+'. Test '+(r.test_at?'pending':'idle')+'. Exhausted retries '+r.failed+'.');
    }
    if(!text || text.startsWith('/')) return send('Send text or /help. Use Jarvis for attachments.');
    const reply=await chat(text);
    return send(reply);
  }
  async function incoming(req,res) {
    const supplied=Buffer.from(req.get('X-Telegram-Bot-Api-Secret-Token')||'');
    if(supplied.length!==secret.length || !timingSafeEqual(supplied,Buffer.from(secret))) return res.sendStatus(403);
    const {message:m,update_id:id}=req.body||{};
    if(!Number.isSafeInteger(id) || m?.chat?.type!=='private' || String(m.chat.id)!==owner ||
      String(m.from?.id)!==owner || m.from.is_bot || m.forward_origin || m.via_bot ||
      !Number.isFinite(m.date) || Math.abs(Date.now()/1000-m.date)>900) return res.sendStatus(204);
    let claimed=false;
    try {
      const r=await pool.query('INSERT INTO telegram_updates(channel,update_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[key,id]);
      if(!r.rowCount) return res.sendStatus(204);
      claimed=true;
      await command((m.text||'').trim());
      return res.sendStatus(204);
    } catch {
      if(!claimed) return res.sendStatus(503);
      console.warn('Telegram action or reply failed');
      await send('Unable to confirm the result. Check Jarvis before repeating a request.').catch(()=>{});
      return res.sendStatus(204);
    }
  }
  async function tick() {
    if(!ready || busy) return;
    busy=true;
    let db;
    try {
      db=await pool.connect();
      await db.query('BEGIN');
      const {rows:[state]}=await db.query('SELECT *,test_at<=now() AS testing FROM telegram_channels WHERE channel=$1 FOR UPDATE SKIP LOCKED',[key]);
      if(!state) {await db.query('ROLLBACK');return;}
      active=!!state.enabled_at;
      await db.query('UPDATE telegram_channels SET last_tick=now() WHERE channel=$1',[key]);
      if(state.testing) {
        const code=String(randomInt(100000,1000000));
        await send('Scheduled check. Reply /enable '+code+' within 30 minutes to start reminders.');
        await db.query("UPDATE telegram_channels SET test_at=NULL,code=$2,expires=now()+interval '30 minutes' WHERE channel=$1",[key,code]);
      }
      if(active) {
        const {rows:[item]}=await db.query(`SELECT m.id,m.text FROM memories m LEFT JOIN telegram_deliveries d
          ON d.channel=$1 AND d.memory_id=m.id AND d.due_at=m.due_at
          WHERE NOT m.done AND m.due_at BETWEEN greatest($2::timestamptz,now()-interval '24 hours') AND now()
          AND d.sent_at IS NULL AND coalesce(d.attempts,0)<5 AND (d.retry_at IS NULL OR d.retry_at<=now())
          ORDER BY m.due_at,m.id LIMIT 1 FOR UPDATE OF m SKIP LOCKED`,[key,state.enabled_at]);
        if(item) {
          let accepted=false;
          try {await send('Jarvis reminder • '+String(item.text).slice(0,1000));accepted=true;}
          catch {console.warn('Telegram reminder delivery failed');}
          await db.query(`INSERT INTO telegram_deliveries(channel,memory_id,due_at,sent_at,attempts,retry_at)
            SELECT $1,id,due_at,CASE WHEN $3 THEN now() END,1,now()+interval '1 minute' FROM memories WHERE id=$2
            ON CONFLICT(channel,memory_id,due_at) DO UPDATE SET sent_at=excluded.sent_at,
            attempts=telegram_deliveries.attempts+1,retry_at=now()+interval '1 minute'*(telegram_deliveries.attempts+1)`,[key,item.id,accepted]);
        }
      }
      await db.query("DELETE FROM telegram_updates WHERE received<now()-interval '2 days'");
      await db.query('COMMIT');
    } catch {
      if(db) await db.query('ROLLBACK').catch(()=>{});
      console.warn('Telegram scheduler unavailable');
    } finally {db?.release();busy=false;}
  }
  function start() {
    async function run() {
      try {if(!ready) await init();await tick();}
      catch {console.warn('Telegram setup failed. Check bot configuration.');}
      setTimeout(run,ready?30000:300000).unref();
    }
    void run();
  }
  return {send,start,incoming,init,tick,enabled:()=>ready && active};
}
module.exports={createTelegram};
