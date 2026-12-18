'use strict';
const desktop=['calculator','jarvis','clearcfo','notes'];
const brief='What are my top three priorities today? Use live calendar, actionable emails and projects. Give one next action for each. Read only.';
async function routeAI(url,opts,{message,plain,primary},request=fetch,env=process.env){
  const first=plain && message.length<180 && !/analy|financial|compare|budget|forecast|delegate|report|excel/i.test(message)
    ? env.JARVIS_FAST_MODEL||primary : primary;
  const backup=first===primary?env.JARVIS_FALLBACK_MODEL||primary:primary;
  for(const model of [first,backup]){
    let res;
    try{
      res=await request(url,{...opts,signal:AbortSignal.timeout(90000),body:JSON.stringify({...JSON.parse(opts.body),model})});
    }catch(e){if(opts.retried)throw e;opts={...opts,retried:true};continue;}
    if(opts.retried || (res.status!==429 && res.status<500 && !(res.status===404&&first!==primary)))return res;
    opts={...opts,retried:true};
  }
}
const taskTitle=require('./task-title');
function delivery(n){
 const title=taskTitle(n);
 const apps={calculator:'Calculator',notes:'Notepad',jarvis:'Jarvis',clearcfo:'ClearCFO'};
 if(n.kind==='desktop')return (apps[n.prompt]||'App')+(n.status==='completed'?' opened on your home PC.':' failed to launch. Check the desktop companion.');
 if(n.status==='failed')return title+' failed. '+(n.result||'Check Jarvis Chat before retrying.');
 if(!n.via_telegram&&!n.daily)return title+' · '+n.status+'. Your answer is in Jarvis Chat.';
 const text=String(n.result||'').replace(/\*\*/g,'').trim();
 if(!text||/password|secret|access token|verification code|one.time code|private key|routing number|account number|\b\d{9,}\b/i.test(text))return title+' · Private result in Jarvis Chat.';
 return title+'\n'+text+(n.status==='approval requested'?'\nReview the approval in Jarvis Chat.':'');
}
function createJobs({pool,run,notify}){
  let working=false,ready=false;
  async function init(){
    await pool.query(`CREATE TABLE IF NOT EXISTS jarvis_jobs(
      id bigserial PRIMARY KEY, kind text NOT NULL, prompt text NOT NULL, status text DEFAULT 'queued',
      created timestamptz DEFAULT now(), started timestamptz, finished timestamptz, result text,
      daily date UNIQUE, notified boolean DEFAULT false, attempts int DEFAULT 0, retry timestamptz);
      ALTER TABLE jarvis_jobs ADD COLUMN IF NOT EXISTS via_telegram boolean NOT NULL DEFAULT false;
      CREATE TABLE IF NOT EXISTS jarvis_preferences(id int PRIMARY KEY, morning boolean DEFAULT false);
      INSERT INTO jarvis_preferences(id) VALUES(1) ON CONFLICT DO NOTHING`);
    ready=true;
  }
  async function add(kind,prompt,telegram=false){
    if(!['agent','desktop'].includes(kind)||typeof prompt!=='string'||!prompt.trim()||prompt.length>5000||
      (kind==='desktop'&&!desktop.includes(prompt)))throw Error('Invalid task');
    const {rows}=await pool.query("INSERT INTO jarvis_jobs(kind,prompt,via_telegram) VALUES($1,$2,$3) RETURNING id",[kind,prompt.trim(),telegram]);
    return rows[0].id;
  }
  async function claim(kind){
    const {rows}=await pool.query(`UPDATE jarvis_jobs SET status='running',started=now()
      WHERE id=(SELECT id FROM jarvis_jobs WHERE status='queued' AND kind=$1
      AND (kind!='desktop' OR created>now()-interval '30 minutes') ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`,[kind]);
    return rows[0];
  }
  async function finish(id,status,result,kind){
    await pool.query("UPDATE jarvis_jobs SET status=$2,result=$3,finished=now() WHERE id=$1 AND kind=$4 AND status='running'",[id,status,result,kind]);
  }
  async function tick(){
    if(!ready || working)return;
    working=true;
    try{
      await pool.query(`UPDATE jarvis_jobs SET status='failed',finished=now(),result='Interrupted or expired. Check the outcome before retrying.'
        WHERE (status='running' AND started<now()-interval '30 minutes') OR (kind='desktop' AND status='queued' AND created<now()-interval '30 minutes')`);
      await pool.query(`INSERT INTO jarvis_jobs(kind,prompt,daily) SELECT 'agent',$1,localtime_chi::date
        FROM jarvis_preferences, (SELECT now() AT TIME ZONE 'America/Chicago' AS localtime_chi) t
        WHERE morning AND extract(hour FROM localtime_chi) BETWEEN 7 AND 10 ON CONFLICT DO NOTHING`,[brief]);
      const job=await claim('agent');
      if(job){
        try{
          const result=await run(job.prompt);
          await finish(job.id,result?.waiting?'approval requested':'completed',result?.waiting?result.text:result,'agent');
         }catch(error){
          const inbox=error?.code==='INBOX_REVIEW_FAILED';
          console.warn('Background job failed',job.id,inbox?'inbox':error?.name==='TimeoutError'?'timeout':'agent');
          await finish(job.id,'failed',inbox?'Yahoo inbox review unavailable. Check the email connection and retry. No emails sent.':'Check chat and approvals before retrying.','agent');
        }
      }
      if(notify?.enabled()){
        const {rows:[n]}=await pool.query(`UPDATE jarvis_jobs SET attempts=attempts+1,retry=now()+interval '3 minutes'
          WHERE id=(SELECT id FROM jarvis_jobs WHERE finished>now()-interval '24 hours' AND NOT notified
          AND (retry IS NULL OR retry<now()) AND attempts<5 ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id,status,daily,kind,prompt,result,via_telegram`);
        if(n){
          await notify.send(delivery(n));
          await pool.query('UPDATE jarvis_jobs SET notified=true WHERE id=$1',[n.id]);
        }
      }
    }catch{console.warn('Background task check failed');}finally{working=false;}
  }
  function mount(app,origin){
    app.use('/api/jobs',(req,res,next)=>{
      res.set('Cache-Control','no-store');
      if(!ready)return res.status(503).json({error:'Task storage unavailable'});
      if(req.method!=='GET'&&(!req.is('application/json')||(req.headers.origin&&req.headers.origin!==new URL(origin).origin)))return res.sendStatus(403);
      next();
    });
    app.get('/api/jobs',async(req,res)=>{
      const {rows}=await pool.query('SELECT id,kind,prompt,status,daily,created,finished FROM jarvis_jobs ORDER BY id DESC LIMIT 40');
      const pref=await pool.query('SELECT morning FROM jarvis_preferences WHERE id=1');
      res.json({jobs:rows.map(j=>({...j,title:taskTitle(j)})),morning:pref.rows[0].morning,telegram:!!notify?.enabled()});
    });
    app.post('/api/jobs',async(req,res)=>{
      try{const id=await add(req.body.kind,req.body.prompt);res.status(202).json({id,title:taskTitle(req.body)});void tick();}
      catch{res.status(400).json({error:'Unable to queue this task.'});}
    });
    app.post('/api/jobs/morning',async(req,res)=>{
      if(typeof req.body.enabled!=='boolean')return res.sendStatus(400);
      await pool.query('UPDATE jarvis_preferences SET morning=$1 WHERE id=1',[req.body.enabled]);res.json({ok:true});
    });
    app.post('/api/jobs/cancel',async(req,res)=>{
      const r=await pool.query("UPDATE jarvis_jobs SET status='cancelled' WHERE id=$1 AND status='queued'",[req.body.id]);
      res.json({cancelled:!!r.rowCount});
    });
    app.post('/api/jobs/claim',async(req,res)=>{
      const job=await claim('desktop');res.json(job?{id:job.id,command:job.prompt}:{});
    });
    app.post('/api/jobs/finish',async(req,res)=>{
      const ok=req.body.ok===true;
      await finish(req.body.id,ok?'completed':'failed',ok?'Opened on home PC.':'Home PC could not open this app.','desktop');
      res.json({ok:true});
    });
  }
  return {init,add,tick,mount,claim,finish};
}
module.exports={delivery,createJobs,routeAI,brief};
